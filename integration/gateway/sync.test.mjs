import express from 'express'
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {randomBytes,createHash,randomUUID} from 'node:crypto'
import {createServer} from 'node:http'
import {consoleApp} from '../../console/server.mjs'
import {totp} from '../../console/security.mjs'
import {openStore} from '../../scripts/gateway/store.mjs'
import {linkedGateway} from '../../scripts/gateway/linked.mjs'
import {service} from '../../scripts/gateway/cloud-run.mjs'
import {publisher,syncMode} from '../../scripts/gateway/sync.mjs'

const url=process.env.ANF_TEST_POSTGRES_URL
const origin='https://console.example.org',base='https://api.example.org'
const env=()=>({ANF_SYNC:'console',ANF_SYNC_KEY:randomBytes(32).toString('hex'),ANF_DATABASE_PROVIDER:'postgresql',
  DATABASE_URL:url,ANF_GATEWAY_ORIGIN:'https://gateway.example.org:8080'})
async function listen(t,app){
  const server=createServer(app).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  return 'http://127.0.0.1:'+server.address().port
}
function seed(s){
  const bits=s.split('').map(c=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5,'0')).join('')
  return Buffer.from(bits.match(/.{8}/g).map(v=>parseInt(v,2)))
}
async function start(t,settings,protectedOwner=false){
  const dir=mkdtempSync(tmpdir()+'/anf-linked-'),key=randomBytes(32).toString('hex')
  const owner=createHash('sha256').update(key).digest('hex')
  const c=consoleApp({dir,owner,syncEnv:settings,origin,protectedOwner})
  t.after(async()=>{await c.sync.close();c.close();rmSync(dir,{recursive:true,force:true})})
  await c.sync.start()
  const host=await listen(t,c.app)
  let cookie=''
  const post=async(name,body={},expected=200)=>{
    const res=await fetch(host+'/admin/'+name,{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body)})
    const data=await res.json()
    assert.equal(res.status,expected,name+' '+(data.error||''))
    if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0]
    return data
  }
  await post('login',{key})
  return {c,key,post,host}
}
async function replica(t,settings,extra={}){
  const store=await openStore(settings)
  t.after(()=>store.close())
  const gateway=linkedGateway(settings,store,24,{reader:async()=>({name:'Example',hidden:'private'}),...extra})
  const host=await listen(t,express().use(gateway.app))
  async function call(token,capability){
    const res=await fetch(host+'/v1/'+(capability?'invoke':'capabilities'),{
      headers:{Authorization:'Bearer '+token,'content-type':'application/json'},
      method:capability?'POST':'GET',body:capability?JSON.stringify({capability,input:{}}):undefined})
    return {status:res.status,...await res.json()}
  }
  return {call,store,gateway}
}
test('linked mode requires PostgreSQL and renders a reference to the sync secret',()=>{
  assert.throws(()=>syncMode({ANF_SYNC:'console'}))
  const def=service({...env(),ANF_DB_SECRET:'pg',ANF_SYNC_SECRET:'link',ANF_IMAGE:'registry/app@sha256:'+'a'.repeat(64),ANF_SERVICE_ACCOUNT:'gw@example.org'})
  const vars=def.spec.template.spec.containers[0].env
  assert.equal(vars.find(v=>v.name==='ANF_SYNC_KEY').valueFrom.secretKeyRef.name,'link')
  assert.ok(!vars.some(v=>['ANF_HOST_MODULE','ANF_APPROVED_DIGEST'].includes(v.name)))
})
test('console approvals, MFA, grants, replacement, blocklist and revocation propagate to independent gateways',{skip:!url},async t=>{
  const settings=env()
  const {post,key,host}=await start(t,settings,true)
  const a=await replica(t,settings),b=await replica(t,settings)
  const {seed:s}=await post('enroll',{key})
  const {recovery}=await post('enable',{code:totp(seed(s),Math.floor(Date.now()/30000))})
  const proof=()=>({key,code:recovery.shift()})
  const change=allow=>post('change',{op:'origin',id:randomUUID(),confirm:true,data:{origin:base,allow},...proof()})
  await change(true)
  assert.equal((await post('state')).gatewayOrigin,'https://gateway.example.org')
  const {id}=await post('import',{spec:{openapi:'3.1.0',paths:{'/items':{get:{}}}}})
  const op={name:'list',path:'/items',label:'List',root:'',columns:['name'],layout:'cards',color:'#09694d'}
  const propose=()=>post('propose',{id,service:'catalog',base,confirm:true,ops:[op]})
  async function publish(){
    const r=(await post('state')).requests[0]
    await post('review',{id:r.id,pin:r.pin,approve:true,...proof()})
  }
  const issue=()=>post('agent',{name:'Agent',days:1,ids:['catalog.list'],...proof()})
  await propose()
  assert.equal((await a.call(key)).status,401)
  await publish()
  const first=await issue()
  assert.equal((await fetch(host+'/v1/capabilities',{headers:{Authorization:'Bearer '+first.key}})).status,404)
  for(const gw of [a,b]){
    assert.deepEqual((await gw.call(first.key)).items.map(x=>x.id),['catalog.list'])
    assert.deepEqual((await gw.call(first.key,'catalog.list')).result.rows,[{name:'Example'}])
    assert.equal((await gw.call(first.key,'catalog.other')).status,403)
    assert.equal((await gw.call(key)).status,401)
  }
  op.label='New label'
  await propose()
  assert.equal((await a.call(first.key)).items[0].description,'List')
  await publish()
  assert.equal((await b.call(first.key)).status,401)
  const second=await issue()
  assert.equal((await a.call(second.key)).items[0].description,'New label')
  await change(false)
  assert.equal((await b.call(second.key,'catalog.list')).status,401)
  await change(true)
  assert.equal((await b.call(second.key,'catalog.list')).status,200)
  await post('revoke',{id:second.id})
  assert.equal((await a.call(second.key)).status,401)
  assert.equal((await b.call(second.key)).status,401)
})
test('shared authenticated reads, encrypted payload, expiry and tamper rejection',{skip:!url},async t=>{
  const settings=env()
  const {post,key,c}=await start(t,settings)
  const secret='example-upstream-credential'
  const {id:draft}=await post('import',{spec:{openapi:'3.1.0',components:{securitySchemes:{desk:{type:'http',scheme:'bearer'}}},security:[{desk:[]}],paths:{'/items':{get:{}}}}})
  const {id}=await post('saveflow',{draft,base,share:true,title:'List',secret,key,confirm:true,pin:(await post('flows')).pin,
    steps:[{method:'GET',path:'/items',bindings:[],label:'Items',columns:['name'],root:''}]})
  const cap='flow-'+id+'.run'
  const agent=await post('agent',{name:'Shared reader',days:1,ids:[cap]})
  const {call,store}=await replica(t,settings,{send:async(url,options)=>{
    assert.equal(options.headers.Authorization,'Bearer '+secret)
    return {name:'Shared'}
  }})
  assert.deepEqual((await call(agent.key,cap)).result.rows,[{name:'Shared'}])
  const wrong=await replica(t,env())
  assert.equal((await wrong.call(agent.key)).status,503)
  const channel=createHash('sha256').update('anf-sync-v1/channel/'+settings.ANF_SYNC_KEY).digest('hex')
  const [{payload}]=await store.syncQuery('SELECT payload FROM anf_console_sync WHERE channel=$1',[channel])
  for(const value of [key,secret,agent.key,base])assert.ok(!payload.includes(value))
  await c.sync.close()
  await store.syncQuery("UPDATE anf_console_sync SET valid_until=now()-interval '1 minute' WHERE channel=$1",[channel])
  assert.equal((await call(agent.key)).status,503)
  await store.syncQuery("UPDATE anf_console_sync SET revision='wrong',valid_until=now()+interval '1 minute' WHERE channel=$1",[channel])
  assert.equal((await call(agent.key)).status,503)
})
test('withdrawal during edits, recovery from rejected edits and publisher fencing',{skip:!url},async t=>{
  const settings=env()
  function owner(id){
    const p=publisher(settings,id,async()=>({apps:[],shared:[],agents:[]}))
    t.after(()=>p.close())
    return p
  }
  const original=owner('a')
  await original.start()
  const {call}=await replica(t,settings)
  await assert.rejects(original.change(async()=>{
    assert.equal((await call('unknown')).status,503)
    throw Error('rejected')
  }),/rejected/)
  assert.ok(original.healthy())
  await assert.rejects(owner('b').start(),/another workspace/)
  assert.equal((await call('unknown')).status,401)
  await owner('a').start()
  let ran=false
  await assert.rejects(original.change(()=>{ran=true}),/ownership/)
  assert.equal(ran,false)
  assert.equal((await call('unknown')).status,401)
})
