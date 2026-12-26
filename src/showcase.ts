import express,{type Express,type RequestHandler} from 'express'
import {randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {once} from 'node:events'
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {Role,type AgentCard} from '@a2a-js/sdk'
import {DefaultRequestHandler,InMemoryTaskStore,type AgentExecutor} from '@a2a-js/sdk/server'
import {jsonRpcHandler,agentCardHandler,UserBuilder} from '@a2a-js/sdk/server/express'
import {defineService,setPermissions,run,type AuditSink} from './core.ts'
import {createMcpServer} from './protocols/mcp.ts'
import {SqliteQuota,type Quota} from './quota.ts'

const scenarios=[
  ['tickets','Ticketing','Compare ticket categories','football tickets تذاكر مباريات','North stand · SAR 85','Family section · SAR 120'],
  ['rooms','Hospitality','Compare hotel rooms for two','hotel rooms hotels فندق غرف','Garden room · breakfast included · SAR 540','City room · room only · SAR 410'],
  ['clinics','Healthcare','Find public clinic opening hours','clinic hours عيادة مستشفى','Family clinic · 08:00–16:00','Dental clinic · 10:00–18:00'],
  ['shop','Retail','Check reusable bottle stock','water bottle inventory متجر مخزون','Steel 750 ml · 8 in stock · SAR 69','Glass 500 ml · 3 in stock · SAR 45'],
  ['appointments','Appointment booking','Preview a service appointment','appointment booking موعد حجز','Consultation · 10:30 · 30 min','Consultation · 14:00 · 30 min']
] as const
const cities=['Riyadh','Jeddah'] as const
export const demoSkills=scenarios.map(([name,sector,description,keywords])=>({id:'preview.'+name,sector,description,keywords}))
export function previewService(){
  return setPermissions(defineService({id:'preview',capabilities:Object.fromEntries(scenarios.map(
    ([name,sector,description,,first,second])=>[name,{effect:'read' as const,description,fields:{city:'string' as const},
      handler:({city}:{[key:string]:string})=>{
        if(!cities.some(c=>c===city))throw Error('Select a sample city')
        return {sector,city,synthetic:true,booked:false,options:(city===cities[0]?[first,second]:[second]).map((label,i)=>({id:name+'-'+city+'-'+i,label}))}
      }}]))}),Object.fromEntries(scenarios.map(([name])=>[name,{scopes:['preview:read']}])))
}
const approvedDigest='bff9949c02ae4effb75dc786b49f275fd87e1631695b7304ea008db1390aa6fb'
export function mountShowcase(app:Express,origin:string,quota:Quota,audit:AuditSink,cardPrefix=''){
  const token=randomUUID()
  const runtime=run({services:[previewService()],approvedDigest,quota,audit,
    identity:{async verify(key){return key===token?{agentId:'sample-guest',tenantId:'isolated-examples',scopes:['preview:read']}:null}},
    approvals:{async verifyAndConsume(){return false}},
    authorize:({effect,capability,principal,input})=>effect==='read'&&principal.tenantId==='isolated-examples'&&
      demoSkills.some(s=>s.id===capability)&&cities.some(city=>city===input.city)})
  const card:AgentCard={provider:undefined,name:'ANF Community examples',description:'Synthetic read-only examples. Send one data part with capability and input.city (Riyadh or Jeddah).',version:'1.0.0-rc.4',
    supportedInterfaces:[{url:origin+'/demo/a2a',protocolBinding:'JSONRPC',protocolVersion:'1.0',tenant:''}],
    capabilities:{streaming:false,pushNotifications:false,extensions:[]},securitySchemes:{},securityRequirements:[],
    defaultInputModes:['application/json'],defaultOutputModes:['application/json'],
    skills:demoSkills.map(s=>({id:s.id,name:s.sector,description:s.description,tags:['synthetic',s.sector],examples:[],inputModes:['application/json'],outputModes:['application/json'],securityRequirements:[]})),signatures:[]}
  const executor:AgentExecutor={async execute(ctx,bus){
    const part=ctx.userMessage.parts[0]?.content
    const d=part?.$case==='data'?part.value:null
    const outcome=d&&typeof d==='object'&&typeof d.capability==='string'&&demoSkills.some(s=>s.id===d.capability)
      ?await runtime.invoke({credential:token,capability:d.capability,input:d.input}):{ok:false,error:'invalid_input'}
    bus.publish({kind:'message',data:{messageId:randomUUID(),contextId:ctx.contextId,taskId:'',role:Role.ROLE_AGENT,
      parts:[{content:{$case:'data',value:outcome},metadata:undefined,filename:'',mediaType:'application/json'}],
      metadata:undefined,extensions:[],referenceTaskIds:[]}})
    bus.finished()
  },async cancelTask(){throw Error('No persistent tasks')}}
  const check:RequestHandler=(req,res,next)=>{
    if((req.headers.origin&&req.headers.origin!==origin)||req.headers.authorization||req.headers['sec-fetch-site']==='cross-site'||!req.is('application/json')||req.originalUrl.includes('?')){res.sendStatus(403);return}
    next()
  }
  const body=express.json({limit:8192,inflate:false})
  const allowed=async()=>new Set((await runtime.discover(token)).map(x=>x.id))
  app.use(cardPrefix+'/.well-known/agent-card.json',agentCardHandler({agentCardProvider:async()=>{
    const visible=await allowed()
    return {...card,skills:card.skills.filter(s=>visible.has(s.id))}
  },cache:{maxAge:0}}))
  app.use('/demo/a2a',check,body,(req,res,next)=>{
    const b=req.body,p=b?.params,m=p?.message
    if(req.method!=='POST'||req.path!=='/'||b?.method!=='SendMessage'||p?.tenant||p?.configuration?.taskPushNotificationConfig||m?.taskId||m?.contextId||
      m?.referenceTaskIds?.length||!Array.isArray(m?.parts)||m.parts.length!==1||!m.parts[0]?.data||m.role!=='ROLE_USER'){
      res.status(400).json({jsonrpc:'2.0',id:b?.id??null,error:{code:-32602,message:'Use a standalone user data message'}});return
    }
    next()
  },jsonRpcHandler({requestHandler:new DefaultRequestHandler(card,new InMemoryTaskStore(),executor),userBuilder:UserBuilder.noAuthentication}))
  app.post('/demo/mcp',check,body,async(req,res)=>{
    if(!req.body||Array.isArray(req.body)){res.sendStatus(400);return}
    const server=createMcpServer(runtime,token,new Map(),'org.anf/examples')
    const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true})
    res.once('close',()=>{void server.close()})
    await server.connect(transport)
    await transport.handleRequest(req,res,req.body)
  })
  app.all('/demo/mcp',(_,res)=>res.set('Allow','POST').sendStatus(405))
  app.get('/demo/skills',async(_,res)=>{
    const ids=await allowed()
    res.json(demoSkills.filter(s=>ids.has(s.id)))
  })
  app.post('/demo/read',check,body,async(req,res)=>{
    const d=req.body
    if(!d||Object.keys(d).length!==2||!demoSkills.some(s=>s.id===d.capability)||typeof d.city!=='string'){res.sendStatus(400);return}
    const out=await runtime.invoke({credential:token,capability:d.capability,input:{city:d.city}})
    res.status(out.ok?200:out.error==='rate_limited'?429:403).json(out)
  })
  app.use('/demo',express.static(fileURLToPath(new URL('./showcase/',import.meta.url)),{index:'index.html'}))
}
export async function startShowcase(){
  const app=express(),origin='http://127.0.0.1:4178'
  app.disable('x-powered-by')
  app.use((req,res,next)=>{
    if(req.headers.host!=='127.0.0.1:4178'){res.sendStatus(403);return}
    res.set({'Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
    next()
  })
  const limits={agent:180,user:90,tenant:300}
  const quota=new SqliteQuota(':memory:',{read:limits,discover:limits,write:limits})
  const audit:string[]=[]
  mountShowcase(app,origin,quota,{async append(e){if(audit.length>=100)audit.shift();audit.push(e.requestId+' '+e.stage)}})
  app.get('/',(_,res)=>res.redirect('/demo/'))
  const server=app.listen(4178,'127.0.0.1')
  await once(server,'listening')
  server.once('close',()=>quota.close())
  console.log('Open '+origin+'/demo/ · Synthetic examples only · Ctrl+C to stop')
}
