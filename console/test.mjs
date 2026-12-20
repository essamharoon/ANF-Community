import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {consoleApp} from './server.mjs'
import {routes,api} from './revel.mjs'

const games=Array.from({length:51},(_,i)=>({id:randomUUID(),slug:'afc-2027-m'+String(i+1).padStart(2,'0'),name:'M'+String(i+1).padStart(2,'0')+' | Saudi Arabia vs Palestine',organization:{slug:'anf-asian-cup-2027'},event_series:{slug:'afc-2027'},visibility:'public',status:'open',venue:{name:'Stadium'},city:{name:'Riyadh'},cover_art:'/media/anf27/fixtures/demo.png',start:'2027-12-23T17:00:00Z'}))
const spec={openapi:'3.1.0',info:{title:'Sample'},paths:Object.fromEntries(routes.map(r=>[r.path,{get:{operationId:r.name}}]))}
async function mock(url,opts){
  assert.ok(url.startsWith(api));assert.equal(opts.redirect,'error')
  if(url===api+'openapi.json')return Response.json(spec)
  if(url.startsWith(api+'events/?'))return Response.json({results:games,count:51})
  const g=games.find(e=>url.includes(e.id))
  assert.ok(g)
  return Response.json(url.endsWith('/tickets/tiers')?[{name:'General Admission',price:'0.00',currency:'SAR',can_purchase:true,payment_method:'free'}]:g)
}
const key=randomUUID(), owner=createHash('sha256').update(key).digest('hex')
const ids=routes.map(r=>r.id)
test('Owner session, origin, deny-by-default, reviewed reads, scoped agent, revocation and durable settings',async()=>{
  const dir=mkdtempSync(tmpdir()+'/anf-')
  let instance,server,host,cookie=''
  const start=async()=>{
    instance=consoleApp({dir,owner,revelEnabled:true,transport:mock})
    server=instance.app.listen(0,'127.0.0.1')
    await new Promise(r=>server.once('listening',r))
    host='http://127.0.0.1:'+server.address().port
  }
  const stop=()=>{server.close();instance.close()}
  await start()
  const post=async(path,body={},origin='https://console.anf.eh4.me')=>fetch(host+'/admin/'+path,{method:'POST',headers:{'Content-Type':'application/json',origin,cookie},body:JSON.stringify(body)})
  const good=async(path,b)=>{const r=await post(path,b);assert.equal(r.status,200,path);return r.json()}
  const discover=k=>fetch(host+'/v1/capabilities',{headers:{authorization:'Bearer '+k}})
  try{
    assert.equal((await post('state')).status,401)
    assert.equal((await post('login',{key},'https://example.org')).status,403)
    assert.equal((await post('login',{key:'wrong'})).status,401)
    const r=await post('login',{key})
    assert.match(r.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict/)
    cookie=r.headers.get('set-cookie').split(';')[0]
    assert.equal((await good('connect')).count,51)
    const call=(capability,input)=>good('run',{capability,input})
    assert.equal((await call(ids[0],{query:'*'})).ok,false)
    const req=await good('request',{enabled:ids})
    assert.equal((await call(ids[0],{query:'*'})).ok,false)
    await good('review',{id:req.id,approve:true})
    assert.equal((await post('review',{id:req.id,approve:true})).status,400)
    assert.equal((await call(ids[0],{query:'*'})).result.count,51)
    assert.equal((await call(ids[2],{eventId:games[0].id})).result.tiers[0].listed,true)
    assert.equal((await call(ids[1],{eventId:randomUUID()})).ok,false)
    assert.equal((await call('revel.issueCompTicket',{})).ok,false)
    assert.equal((await post('request',{enabled:['revel.issueCompTicket']})).status,400)
    const agent=await good('agent',{name:'Probe',ids:[ids[0]],days:1})
    assert.deepEqual((await (await discover(agent.key)).json()).items.map(x=>x.id),[ids[0]])
    const invoke=async(capability,input)=>fetch(host+'/v1/invoke',{method:'POST',headers:{authorization:'Bearer '+agent.key,'content-type':'application/json'},body:JSON.stringify({capability,input})})
    assert.equal((await invoke(ids[2],{eventId:games[0].id})).status,403)
    assert.equal((await invoke(ids[0],{query:'M01'})).status,200)
    await good('revoke',{id:agent.id})
    assert.equal((await discover(agent.key)).status,401)
    await good('import',{spec})
    assert.equal((await good('state')).drafts.length,1)
    await good('theme',{color:'#080808',cta:'Visit',headline:'Cup'})
    stop();await start()
    const state=await good('state')
    assert.equal(state.theme.cta,'Visit')
    assert.equal(state.settings.count,51)
    assert.ok(!JSON.stringify(state).includes(agent.key))
    assert.equal((await discover(agent.key)).status,401)
    await good('pause')
    assert.equal((await call(ids[0],{query:'*'})).ok,false)
    await good('logout')
    assert.equal((await post('state')).status,401)
  }finally{stop();rmSync(dir,{recursive:true,force:true})}
})
