import express from 'express'
import {randomUUID} from 'node:crypto'
import {SignJWT, jwtVerify, importSPKI} from 'jose'
import {z} from 'zod'
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {fromPlan, onboardingPlan, parsePlan} from './onboarding.ts'
import {run, type Capability, type RuntimeOptions} from './core.ts'
import {createMcpServer} from './protocols/mcp.ts'
import {aiCatalog} from './discovery.ts'

const label=z.string().trim().min(1).max(120).regex(/^[^<>\p{C}]+$/u)
export const channelDomain=z.string().max(253).regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/)
const profileSchema=z.strictObject({domain:channelDomain,name:label,description:label,scope:label})
const descriptor=profileSchema.extend({
  version:z.literal(1),tools:z.array(z.string().max(120).regex(/^[a-z][a-z0-9-]*\.[a-z][a-zA-Z0-9]*$/)).min(1).max(50)
}).refine(d=>new Set(d.tools).size===d.tools.length)
export type ChannelDescriptor=z.infer<typeof descriptor>
type Profile=Omit<ChannelDescriptor,'tools'|'version'>

// Explicit selection only. Never infer that a GET is safe to publish.
export function planChannel(spec:unknown,selection:unknown){
  const {service,reads,profile}=z.strictObject({
    service:z.string(),reads:z.array(z.string()).min(1).max(50),
    profile:profileSchema
  }).parse(selection)
  const {config,manualSchemaReview}=onboardingPlan(spec)
  config.service=service
  for(const id of reads){
    const op=config.operations.find(o=>o.id===id)
    if(!op||op.enabled||op.method!=='get')throw Error('Review public GET selection')
    op.enabled=true
    op.scopes=['channel:public']
  }
  return {profile,config,channel:describeChannel(profile,config),manualSchemaReview,published:false}
}

export function describeChannel(profile:Profile,config:unknown){
  const plan=parsePlan(config)
  const tools=plan.operations.filter(op=>op.enabled).map(op=>{
    if(op.method!=='get'||op.effect!=='read'||op.approval||op.delegatedUser||
       op.scopes.length!==1||op.scopes[0]!=='channel:public')throw Error('Only reviewed public GET operations allowed')
    return plan.service+'.'+op.id
  })
  return descriptor.parse({...profile,version:1,tools:tools.sort()})
}

const audience='anf:public-channel:v1'
// Run in the issuer's environment after independent review. Never send the key to the seller.
export async function endorseChannel(channel:ChannelDescriptor,issuer:string,key:CryptoKey){
  return new SignJWT({channel:descriptor.parse(channel)})
    .setProtectedHeader({alg:'EdDSA',typ:'anf-channel+jwt'})
    .setAudience(audience).setIssuer(channelDomain.parse(issuer)).setSubject(channel.domain)
    .setJti(randomUUID()).setIssuedAt().setExpirationTime('24h').sign(key)
}
export const channelSource=z.strictObject({
  domain:channelDomain,issuer:channelDomain,scope:label,publicKey:z.string().max(1024),
  revoked:z.array(z.uuid()).max(10000)
})
export type ChannelSource=z.infer<typeof channelSource>
export async function verifyChannel(source:ChannelSource,document:unknown){
  const pin=channelSource.parse(source)
  const {channel,endorsement}=z.strictObject({channel:descriptor,endorsement:z.string().max(20000)}).parse(document)
  const key=await importSPKI(pin.publicKey,'EdDSA')
  const {payload}=await jwtVerify(endorsement,key,{algorithms:['EdDSA'],typ:'anf-channel+jwt',
    issuer:pin.issuer,subject:pin.domain,audience,maxTokenAge:'24h',requiredClaims:['exp','jti']})
  const id=z.uuid().parse(payload.jti)
  if(channel.domain!==pin.domain||channel.scope!==pin.scope||pin.revoked.includes(id)||
    JSON.stringify(descriptor.parse(payload.channel))!==JSON.stringify(channel))throw Error('Channel endorsement rejected')
  return {...channel,issuer:pin.issuer,grant:id,expires:Math.min(payload.exp!,payload.iat!+86400),
    endpoint:'https://'+pin.domain+'/mcp'}
}

type Options={
  spec:unknown,config:unknown,profile:Profile,handlers:Record<string,Capability['handler']>,
  credential:string,endorsement:()=>string,providers:Omit<RuntimeOptions,'services'>
}
// Mount on a dedicated origin behind the application's TLS and ingress controls.
export function agentChannel(options:Options){
  const {credential}=options
  const channel=describeChannel(options.profile,options.config)
  const service=fromPlan(options.spec,options.config,options.handlers)
  const runtime=run({...options.providers,services:[service]})
  const origin='https://'+channel.domain
  const catalog=aiCatalog([{identifier:'urn:air:'+channel.domain+':mcp',type:'application/mcp-server-card+json',
    displayName:channel.name,description:channel.description,tags:[channel.scope],
    representativeQueries:[channel.description],url:origin+'/.well-known/mcp-server-card.json'}])
  const app=express()
  app.disable('x-powered-by')
  app.use((req,res,next)=>{
    if(req.headers.host!==channel.domain||(req.headers.origin&&req.headers.origin!==origin)){
      res.sendStatus(403);return
    }
    res.set('Cache-Control','no-store')
    next()
  })
  app.get('/.well-known/anf.json',(_,res)=>res.json({channel,endorsement:options.endorsement()}))
  app.get(['/.well-known/ai-catalog.json','/.well-known/ard.json'],(_,res)=>res.json(catalog))
  app.get('/.well-known/mcp-server-card.json',(_,res)=>res.json({
    name:channel.name,description:channel.description,remotes:[{type:'streamable-http',url:origin+'/mcp'}]
  }))
  app.post('/mcp',express.json({limit:'64kb'}),async(req,res)=>{
    if(!req.body||Array.isArray(req.body)){res.sendStatus(400);return}
    const server=createMcpServer(runtime,credential)
    const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true})
    res.once('close',()=>{void server.close()})
    await server.connect(transport)
    await transport.handleRequest(req,res,req.body)
  })
  app.all('/mcp',(_,res)=>res.set('Allow','POST').sendStatus(405))
  return app
}
