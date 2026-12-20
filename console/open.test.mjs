import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {randomUUID,createHash} from 'node:crypto'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {ClientFactory} from '@a2a-js/sdk/client'
import {Role} from '@a2a-js/sdk'
import {consoleApp} from './server.mjs'
import {demoSkills} from '../src/showcase.ts'
test('public discovery, ARD paging and all five scenarios over web, MCP and A2A',async t=>{
 const owner=createHash('sha256').update(randomUUID()).digest('hex'),dir=mkdtempSync(tmpdir()+'/anf-open-')
 const server=createServer().listen(0,'127.0.0.1')
 await once(server,'listening')
 const s=consoleApp({owner,dir,directoryDemo:true,revelEnabled:true,origin:'http://localhost:'+server.address().port})
 server.on('request',s.app)
 t.after(()=>{server.close();s.close();rmSync(dir,{recursive:true,force:true})})
 const origin='http://127.0.0.1:'+server.address().port
 const get=path=>fetch(origin+path).then(r=>r.json())
 const post=async(path,body,status=200)=>{
   const r=await fetch(origin+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
   assert.equal(r.status,status,path)
   return status===200?r.json():null
 }
 const cat=await get('/.well-known/ai-catalog.json')
 assert.deepEqual(cat,await get('/.well-known/ard.json'))
 assert.equal(cat.entries.length,4)
 const q={query:{text:'*',filter:{type:['application/mcp-server-card+json']}},pageSize:1}
 const first=await post('/search',q)
 assert.ok(first.pageToken)
 const last=await post('/search',{...q,pageToken:first.pageToken})
 assert.notEqual(first.results[0].identifier,last.results[0].identifier)
 await post('/search',{...q,pageToken:'invalid'},400)
 await post('/search',{query:{text:'*',filter:{'$..raw':['x']}}},400)
 assert.ok((await post('/search',{query:{text:'تذاكر'}})).results.some(x=>x.identifier.endsWith('revel:web')))
 await post('/demo/read',{capability:'preview.shop',city:'Riyadh',token:'x'},400)
 await post('/demo/read',{capability:'preview.shop',city:'Other'},403)
 await post('/demo/a2a',{method:'GetTask'},400)
 await post('/admin/release',{mode:'undo'},403)
 const peer=await new ClientFactory().createFromUrl(origin)
 const mcp=new Client({name:'anf-test',version:'1'})
 await mcp.connect(new StreamableHTTPClientTransport(new URL(origin+'/demo/mcp')))
 t.after(()=>mcp.close())
 assert.equal((await mcp.listTools()).tools.length,5)
 for(const {id:capability} of demoSkills){
   const input={city:'Riyadh'}
   const web=await post('/demo/read',{capability,...input})
   assert.equal(web.result.booked,false)
   const m=await mcp.callTool({name:capability,arguments:{input}})
   assert.deepEqual(m.structuredContent.result,web.result)
   const reply=await peer.sendMessage({tenant:'',configuration:undefined,metadata:{},message:{messageId:randomUUID(),contextId:'',taskId:'',role:Role.ROLE_USER,metadata:undefined,extensions:[],referenceTaskIds:[],parts:[{content:{$case:'data',value:{capability,input}},metadata:undefined,mediaType:'application/json',filename:''}]}})
   assert.deepEqual(reply.parts[0].content.value.result,web.result)
 }
 assert.ok((await mcp.callTool({name:'booking.write',arguments:{input:{}}})).isError)
})
