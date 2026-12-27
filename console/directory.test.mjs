import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {createHash,randomUUID} from 'node:crypto'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {consoleApp} from './server.mjs'
const origin='https://console.anf.eh4.me'
const provider={name:'Railway',version:1,domain:'rail.anf-demo.org',protocol:'mcp',countries:['SA'],languages:['ar','en'],auth:'oauth2',visibility:'private',category:'transit',
 services:[{id:'rail.find',ar:'قطارات',en:'Find trains',effect:'read',keywords:['trains','rail','قطار'],approval:false,delegation:false}]}
test('DNS review, durable private and public records, MCP, withdrawal and session boundaries',async t=>{
  const dir=mkdtempSync(tmpdir()+'/anf-reg-'),key=randomUUID(),owner=createHash('sha256').update(key).digest('hex')
  let records=[],instance,host,server,cookie
  async function start(directoryA2a=false){
    instance=consoleApp({dir,owner,directoryA2a,resolveTxt:async h=>{assert.equal(h,'_anf.rail.anf-demo.org');return records}})
    server=instance.app.listen(0,'127.0.0.1');await once(server,'listening')
    host='http://127.0.0.1:'+server.address().port
    cookie=''
  }
  const stop=()=>{instance.drain();server.closeAllConnections();server.close();instance.close()}
  t.after(()=>{stop();rmSync(dir,{recursive:true,force:true})})
  await start()
  const send=async(path,body={},headers={},status=200)=>{
    const r=await fetch(host+path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)})
    assert.equal(r.status,status,path)
    if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
    return r.json()
  }
  const admin=(path,body,status)=>send('/admin/'+path,body,{origin,cookie},status)
  const search=async(data={})=>(await send('/registry/v1/search',{query:'*',...data})).result
  await admin('registry',{},401)
  await admin('login',{key})
  await send('/registry/v1/search',{query:'*',tenantId:'private'},{},400)
  await send('/registry/v1/search',{query:'*'},{cookie},400)
  const data=await (await fetch(host+'/.well-known/anf.json')).json()
  assert.equal(data.mcp,origin+'/registry/mcp')
  const catalog=async()=>JSON.stringify(await (await fetch(host+'/.well-known/ard.json')).json())
  const cardPath='/.well-known/agent-card.json'
  assert.equal((await fetch(host+cardPath)).status,401)
  stop();await start(true)
  await admin('login',{key})
  const card=await (await fetch(host+cardPath)).json()
  assert.deepEqual(card.skills.map(x=>x.id),['directory.search'])
  assert.equal(card.supportedInterfaces[0].url,origin+'/registry/a2a')
  const rpc=part=>({jsonrpc:'2.0',id:1,method:'SendMessage',params:{
    message:{role:'ROLE_USER',messageId:randomUUID(),parts:[part]}}})
  const ask=async part=>{
    const reply=await send('/registry/a2a',rpc(part),{'A2A-Version':'1.0'})
    assert.ok(reply.result?.message,JSON.stringify(reply))
    return reply.result.message.parts[0].data
  }
  await send('/registry/a2a',rpc({text:'*'}),{cookie},400)
  const task={jsonrpc:'2.0',id:42,method:'GetTask',params:{id:randomUUID()}}
  for(const headers of [{},{'A2A-Version':'1.0'}]){
    const reply=await send('/registry/a2a',task,headers)
    assert.equal(reply.error?.code,-32001,JSON.stringify(reply))
    assert.equal(reply.id,42)
  }
  await send('/registry/a2a',task,{cookie},400)
  await send('/registry/a2a',{...task,params:{}},{},400)
  await send('/registry/a2a',{...task,method:'CancelTask'},{},400)
  assert.equal((await ask({data:{query:'*',capability:'rail.find'}})).error,'invalid_query')
  const a=await admin('registrystart',{record:provider})
  assert.equal((await search()).total,0)
  await admin('registrypublish',{id:a.id,confirm:true},400)
  records=[[a.txt]]
  await admin('registrypublish',{id:a.id,confirm:true})
  assert.equal((await search()).total,0)
  assert.ok(!(await catalog()).includes(provider.domain))
  assert.equal((await admin('registrysearch',{query:'قطار'})).result.total,1)
  await admin('registrypublish',{id:a.id,confirm:true},400)
  assert.equal((await ask({text:'*'})).result.total,0)
  await admin('registrystart',{record:{...provider,mcpPath:'/unreviewed'}},400)
  await admin('registrystart',{record:{...provider,mcpPath:'/registry/mcp'}},400)
  const b=await admin('registrystart',{record:{...provider,visibility:'public'}})
  await admin('registrypublish',{id:b.id,confirm:true},400)
  records=[[b.txt.slice(0,4),b.txt.slice(4)]]
  await admin('registrypublish',{id:b.id,confirm:true})
  stop();await start(true)
  assert.ok((await catalog()).includes(provider.domain))
  const results=await search({query:'find trainS',language:'ar',country:'SA'})
  assert.equal(results.total,1)
  assert.deepEqual((await ask({text:'قطار'})).result,results)
  assert.deepEqual((await ask({data:{query:'trains',country:'SA'}})).result,results)
  assert.equal(results.items[0].endpoint,'https://rail.anf-demo.org/mcp')
  assert.equal(results.items[0].verification,'dns-txt')
  assert.ok(!JSON.stringify(results).includes(b.id))
  const client=new Client({name:'directory-test',version:'1'})
  await client.connect(new StreamableHTTPClientTransport(new URL(host+'/registry/mcp')))
  try{
    assert.deepEqual((await client.listTools()).tools.map(t=>t.name),['search_services'])
    const call=()=>client.callTool({name:'search_services',arguments:{query:'القطارات'}})
    assert.deepEqual((await call()).structuredContent,results)
    assert.equal((await client.callTool({name:'rail.find',arguments:{}})).isError,true)
    await admin('login',{key})
    await admin('registryremove',{id:b.id})
    assert.equal((await call()).structuredContent.total,0)
    assert.equal((await ask({text:'*'})).result.total,0)
    assert.ok(!(await catalog()).includes(provider.domain))
    const c=await admin('registrystart',{record:{...provider,auth:'none',mcpPath:'/registry/mcp',visibility:'public'}})
    records=[[c.txt]]
    await admin('registrypublish',{id:c.id,confirm:true})
    assert.equal((await ask({text:'*'})).result.items[0].endpoint,'https://rail.anf-demo.org/registry/mcp')
    assert.ok((await catalog()).includes('https://rail.anf-demo.org/registry/mcp'))
  }finally{await client.close()}
})
test('new workspaces hide the operator example and managed publication needs MFA',async t=>{
  const dir=mkdtempSync(tmpdir()+'/anf-reg-'),key=randomUUID(),owner=createHash('sha256').update(key).digest('hex')
  const s=consoleApp({dir,owner,protectedOwner:true,revelEnabled:true})
  const server=s.app.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>{server.close();s.close();rmSync(dir,{recursive:true,force:true})})
  const base='http://127.0.0.1:'+server.address().port
  const post=(path,body,h={})=>fetch(base+path,{method:'POST',body:JSON.stringify(body),headers:{'content-type':'application/json',...h}})
  assert.equal((await (await post('/registry/v1/search',{query:'*'})).json()).result.total,0)
  const cookie=(await post('/admin/login',{key},{origin})).headers.get('set-cookie').split(';')[0]
  const res=await post('/admin/registrypublish',{confirm:true},{origin,cookie})
  assert.equal(res.status,400)
  assert.match((await res.json()).error,/MFA/)
})
test('the optional Revel example matches customer keywords and exposes only its website',async t=>{
  const dir=mkdtempSync(tmpdir()+'/anf-reg-'),owner=createHash('sha256').update(randomUUID()).digest('hex')
  const s=consoleApp({dir,owner,revelEnabled:true,directoryDemo:true,directoryA2a:true})
  const server=s.app.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>{server.close();s.close();rmSync(dir,{recursive:true,force:true})})
  const host='http://127.0.0.1:'+server.address().port
  const get=async path=>(await fetch(host+path)).json()
  const cards=(await get('/.well-known/ai-catalog.json')).entries.filter(e=>e.type==='application/a2a-agent-card+json')
  assert.equal(cards.length,2)
  for(const prefix of ['','/demo']){
    const path=prefix+'/.well-known/agent-card.json'
    assert.ok(cards.some(c=>c.url===origin+path))
    assert.equal((await get(path)).supportedInterfaces[0].url,origin+(prefix||'/registry')+'/a2a')
  }
  for(const query of ['tickets','تذاكر','matches']){
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/registry/v1/search',{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify({query,country:'SA'})})
    const {result}=await res.json()
    assert.equal(result.total,1)
    assert.equal(result.items[0].verification,'operator-demo')
    assert.equal(result.items[0].endpoint,'https://revel.eh4.me/')
  }
})

test('hosted listings use the console gateway and accept localized descriptions without English or Arabic',async t=>{
  const dir=mkdtempSync(tmpdir()+'/anf-locales-'),key=randomUUID(),owner=createHash('sha256').update(key).digest('hex')
  let proof=''
  const s=consoleApp({dir,owner,directoryA2a:true,resolveTxt:async()=>[[proof]]})
  const server=s.app.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>{server.close();s.close();rmSync(dir,{recursive:true,force:true})})
  const host='http://127.0.0.1:'+server.address().port
  let cookie=''
  const post=async(path,body,status=200)=>{
    const headers={'content-type':'application/json',...(path.startsWith('/admin/')?{origin,cookie}:{})}
    const r=await fetch(host+path,{method:'POST',headers,body:JSON.stringify(body)})
    assert.equal(r.status,status,path)
    if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
    return r.json()
  }
  await post('/admin/login',{key})
  const descriptions={fr:'Billets de train','zh-Hant':'搜尋火車票',ja:'鉄道の予約',hi:'रेलवे टिकट',th:'จองตั๋วรถไฟ',fil:'Tren sa Maynila','pt-BR':'Passagens de trem'}
  const record={...provider,visibility:'public',hosted:true,languages:['fil','pt-br'],services:[{
    id:'rail.find',effect:'read',approval:false,delegation:false,keywords:['rail'],descriptions
  }]}
  for(const patch of [{hosted:'https://attacker.invalid'},{auth:'none'},{mcpPath:'/mcp'},{languages:['bad tag']}])
    await post('/admin/registrystart',{record:{...record,...patch}},400)
  const challenge=await post('/admin/registrystart',{record})
  proof=challenge.txt
  await post('/admin/registrypublish',{id:challenge.id,confirm:true})
  for(const query of ['billets','搜尋火車票','鉄道','टिकट','รถไฟ','Maynila','passagens']){
    const {result}=await post('/registry/v1/search',{query})
    assert.equal(result.total,1,query)
    assert.equal(result.items[0].endpoint,origin+'/mcp')
    assert.deepEqual(result.items[0].descriptions,descriptions)
    assert.ok(JSON.stringify(await post('/search',{query:{text:query}})).includes('rail.find'),query)
  }
  for(const language of ['fil','pt','pt-BR'])
    assert.equal((await post('/registry/v1/search',{query:'*',language})).result.total,1)
  assert.equal((await post('/registry/v1/search',{query:'*',language:'ja'})).result.total,0)
})
