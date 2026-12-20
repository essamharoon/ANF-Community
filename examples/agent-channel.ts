// Synthetic, local demonstration. The organizer and seller are separate parties in deployment.
import {once} from 'node:events'
import {createServer} from 'node:http'
import type {AddressInfo} from 'node:net'
import {randomUUID} from 'node:crypto'
import {generateKeyPair,exportSPKI} from 'jose'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {planChannel,agentChannel,endorseChannel,channelDirectory,type ChannelSource} from '../src/index.ts'
import assert from 'node:assert/strict'

import {readFileSync} from 'node:fs'
const read=(name:string)=>JSON.parse(readFileSync(new URL(name,import.meta.url),'utf8'))
const spec=read('box-office.json')
const {config,profile,channel}=planChannel(spec,read('channel.json'))
const stay=process.argv.includes('--serve')
const {publicKey,privateKey}=await generateKeyPair('EdDSA')
const source:ChannelSource={domain:channel.domain,issuer:'organizer.example.org',scope:profile.scope,
  publicKey:await exportSPKI(publicKey),revoked:[]}
const endorsement=await endorseChannel(channel,source.issuer,privateKey)
const credential=randomUUID()
const app=agentChannel({spec,config,profile,credential,endorsement:()=>endorsement,
  handlers:{prices:()=>({currency:'SAR',price:85,booked:false})},
  providers:{
    identity:{verify:async token=>token===credential?{tenantId:'demo',agentId:'guest',scopes:['channel:public']}:null},
    audit:{append:async()=>{}},approvals:{verifyAndConsume:async()=>false}
  }
})
// Local stand-in for the seller's TLS ingress. Never deploy this fixture.
const http=createServer((req,res)=>{
  if(req.headers.host!=='127.0.0.1:'+(http.address() as AddressInfo).port||req.headers.origin){
    res.writeHead(403).end();return
  }
  req.headers.host=profile.domain
  app(req,res)
})
http.listen(stay?4180:0,'127.0.0.1')
await once(http,'listening')
const origin='http://127.0.0.1:'+(http.address() as AddressInfo).port
const fake={...source,domain:'copy.example.org'}
const directory=channelDirectory(()=>[source,fake],async domain=>{
  const doc=await (await fetch(origin+'/.well-known/anf.json')).json() as {channel:{domain:string}}
  doc.channel.domain=domain
  return doc
})
const search=new Client({name:'finder',version:'1'})
const seller=new Client({name:'shopper',version:'1'})
let ready=false
try{
  for(const path of ['ard.json','ai-catalog.json','mcp-server-card.json']){
    const response=await fetch(origin+'/.well-known/'+path)
    assert.equal(response.status,200)
    await response.json()
  }
  const [a,b]=InMemoryTransport.createLinkedPair()
  await directory.connect(a)
  await search.connect(b)
  const find=async()=> (await search.callTool({name:'search_channels',arguments:{query:'تذاكر'}})).structuredContent as
    {channels:{endpoint:string,grant:string,tools:string[]}[],unavailable:number}
  const results=await find()
  assert.equal(results.channels.length,1)
  assert.equal(results.unavailable,1)
  const match=results.channels[0]
  assert.equal(match.endpoint,'https://tickets.example.org/mcp')
  console.log('Found',match.endpoint,'for',profile.scope,'and excluded the copy.')
  await seller.connect(new StreamableHTTPClientTransport(new URL(origin+new URL(match.endpoint).pathname)))
  assert.deepEqual((await seller.listTools()).tools.map(t=>t.name),['boxoffice.prices'])
  assert.deepEqual(match.tools,['boxoffice.prices'])
  const reply=await seller.callTool({name:match.tools[0],arguments:{input:{}}})
  assert.deepEqual(reply.structuredContent,{ok:true,result:{currency:'SAR',price:85,booked:false}})
  console.log('Public price',reply.structuredContent)
  assert.equal((await seller.callTool({name:'boxoffice.buy',arguments:{input:{}}})).isError,true)
  if(stay){
    console.log('Agent Channel running at',origin+'/mcp')
    console.log('Inspect',origin+'/.well-known/anf.json','or press Ctrl+C to stop.')
    ready=true
  }else{
    source.revoked.push(match.grant)
    assert.deepEqual((await find()).channels,[])
    console.log('Purchase denied. After revocation, zero search results.')
  }
}finally{
  await Promise.allSettled([seller.close(),search.close(),directory.close()])
  if(!ready){http.close();http.closeAllConnections()}
}
