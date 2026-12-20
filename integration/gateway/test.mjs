import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {tmpdir} from 'node:os'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {setTimeout as delay} from 'node:timers/promises'
import {policyDigest} from '../../src/core.ts'
import {config} from '../../scripts/gateway/config.mjs'
import {openStore} from '../../scripts/gateway/store.mjs'
import {service} from '../../scripts/gateway/cloud-run.mjs'
import {services} from './fixture.mjs'

const url=process.env.ANF_TEST_POSTGRES_URL
const base={ANF_HOST_MODULE:fileURLToPath(new URL('./fixture.mjs',import.meta.url)),ANF_APPROVED_DIGEST:policyDigest(services)}
test('SQLite default, configuration guards and secret-free Cloud Run rendering',()=>{
  assert.equal(config({}).provider,'sqlite')
  assert.throws(()=>config({ANF_AUTOSCALING:'true'}))
  assert.throws(()=>config({ANF_DATABASE_PROVIDER:'mysql'}))
  assert.throws(()=>config({ANF_MAX_CONCURRENT:'0'}))
  assert.throws(()=>config({ANF_MIN_REPLICAS:'3',ANF_MAX_REPLICAS:'2',ANF_AUTOSCALING:'true',ANF_DATABASE_PROVIDER:'postgresql'}))
  const def=service({...base,ANF_DATABASE_PROVIDER:'postgresql',DATABASE_URL:'sensitive',ANF_IMAGE:'example.org/x@sha256:'+'a'.repeat(64),
    ANF_AUTOSCALING:'true',ANF_MIN_REPLICAS:'0',ANF_MAX_REPLICAS:'4',ANF_SERVICE_ACCOUNT:'gateway@example.org',ANF_DB_SECRET:'db'})
  assert.equal(def.spec.template.metadata.annotations['autoscaling.knative.dev/maxScale'],'4')
  assert.equal(def.spec.template.metadata.annotations['autoscaling.knative.dev/minScale'],'0')
  assert.equal(def.spec.template.spec.containerConcurrency,24)
  assert.ok(!JSON.stringify(def).includes('sensitive'))
})
async function waitFor(check){
  for(let i=0;i<200;i++){if(await check())return;await delay(100)}
  throw Error('Timed out')
}
async function start(t,env){
  const portFinder=createServer().listen(0,'127.0.0.1')
  await once(portFinder,'listening')
  const port=portFinder.address().port
  await new Promise(resolve=>portFinder.close(resolve))
  const child=spawn(process.execPath,['scripts/gateway/main.mjs'],{env:{...env,PORT:String(port),NODE_ENV:'production'},stdio:['ignore','pipe','inherit']})
  let count=0
  child.stdout.on('data',chunk=>{count+=(String(chunk).match(/Agent gateway ready/g)||[]).length})
  const stop=async()=>{
    if(child.exitCode!==null||child.signalCode)return
    const exited=once(child,'exit')
    child.kill()
    await exited
  }
  t.after(stop)
  const host='http://127.0.0.1:'+port
  await waitFor(async()=>{if(child.exitCode!==null)throw Error('Gateway exited');return count>0 && (await fetch(host+'/health/ready')).ok})
  return {stop,count:()=>count,pid:child.pid,async invoke(token,name,extra={}){
    const res=await fetch(host+'/v1/invoke',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},
      body:JSON.stringify({capability:'fixture.'+name,input:{},...extra})})
    return {status:res.status,body:await res.json()}
  }}
}
async function setup(t,provider,extra={}){
  const dir=mkdtempSync(tmpdir()+'/anf-gw-')
  const env={...base,ANF_DATABASE_PROVIDER:provider,ANF_SQLITE_FILE:dir+'/gateway.db',TEST_COUNT:dir+'/calls',
    ANF_WRITES_PER_TENANT_PER_MINUTE:'20',ANF_WRITES_PER_AGENT_PER_MINUTE:'20',ANF_WRITES_PER_USER_PER_MINUTE:'20',...extra}
  if(provider==='postgresql'){env.DATABASE_URL=url;env.ANF_SQLITE_FILE='/missing/should-never-open.db'}
  const store=await openStore(env)
  t.after(async()=>{await store.close();rmSync(dir,{recursive:true,force:true})})
  const principal={agentId:'a',userId:'u',tenantId:randomUUID(),scopes:['read','write'],expires:Date.now()+120000}
  const {token,id}=await store.issue(principal)
  return {env,store,token,id,principal}
}
for(const provider of ['sqlite','postgresql']){
  test(provider+' shared grants, write replay, one-use approval, revocation and restart',{skip:provider==='postgresql'&&!url},async t=>{
    const {env,store,token,id}=await setup(t,provider)
    const a=await start(t,env),b=provider==='sqlite'?a:await start(t,env)
    assert.equal((await a.invoke(token,'read')).status,200)
    const key=randomUUID()
    const approval=await store.approve({id,capability:'fixture.write',input:{},idempotencyKey:key,expires:Date.now()+60000})
    const args={idempotencyKey:key,approval:approval.token}
    const pair=await Promise.all([a.invoke(token,'write',args),b.invoke(token,'write',args)])
    assert.deepEqual(pair.map(x=>x.status).sort(),[200,409])
    await a.stop()
    const c=await start(t,env)
    assert.equal((await c.invoke(token,'write',args)).body.replayed,true)
    assert.equal(readFileSync(env.TEST_COUNT,'utf8'),'1')
    assert.equal((await c.invoke(token,'write',{...args,idempotencyKey:randomUUID()})).status,403)
    assert.ok(await store.revoke(id))
    assert.equal((await c.invoke(token,'read')).status,401)
    if(b!==a)assert.equal((await b.invoke(token,'read')).status,401)
  })
}
test('PostgreSQL replicas share one atomic quota',{skip:!url},async t=>{
  const {env,token}=await setup(t,'postgresql',{ANF_READS_PER_AGENT_PER_MINUTE:'3'})
  const [a,b]=await Promise.all([start(t,env),start(t,env)])
  if(Date.now()%60000>55000)await delay(5100)
  const results=await Promise.all(Array.from({length:10},(_,i)=>(i%2?a:b).invoke(token,'read')))
  assert.equal(results.filter(x=>x.status===200).length,3)
  assert.equal(results.filter(x=>x.status===429).length,7)
})
test('PostgreSQL local workers scale 1 to 2 to 1 and stay available',{skip:!url||process.platform!=='linux'},async t=>{
  const {env,token}=await setup(t,'postgresql',{ANF_AUTOSCALING:'true',ANF_MAX_CONCURRENT:'1',ANF_MAX_REPLICAS:'2',ANF_SCALE_DOWN_SECONDS:'5'})
  const worker=await start(t,env)
  const slow=worker.invoke(token,'slow')
  await waitFor(()=>worker.count()===2)
  assert.equal((await slow).status,200)
  const children=()=>execFileSync('ps',['--ppid',String(worker.pid),'-o','pid='],{encoding:'utf8'}).trim().split(/\s+/).filter(Boolean).length
  assert.equal(children(),2)
  await waitFor(()=>children()===1)
  assert.equal((await worker.invoke(token,'read')).status,200)
})

test('no silent fallback for incomplete provider selection',async()=>{
  assert.throws(()=>config({DATABASE_URL:'postgresql://example.test/db'}))
  await assert.rejects(openStore({...base,ANF_DATABASE_PROVIDER:'postgresql'}),/DATABASE_URL/)
  await assert.rejects(openStore({...base,ANF_SQLITE_FILE:':memory:'}),/persistent/)
})
for(const provider of ['sqlite','postgresql']){
  test(provider+' approval binding, single consumption, policy isolation and uncertain outcomes',{skip:provider==='postgresql'&&!url},async t=>{
    const {env,store,id,token}=await setup(t,provider)
    const other=await openStore({...env,ANF_APPROVED_DIGEST:'0'.repeat(64)})
    t.after(()=>other.close())
    assert.equal(await other.identity.verify(token),null)
    const p=await store.identity.verify(token)
    const {approvalBinding}=await import('../../src/core.ts')
    const args={id,capability:'fixture.write',input:{},idempotencyKey:randomUUID(),expires:Date.now()+60000}
    const approval=await store.approve(args)
    const binding=approvalBinding(p,args.capability,args.input,args.idempotencyKey)
    const take=()=>store.approvals.verifyAndConsume(approval.token,binding)
    assert.equal(await store.approvals.verifyAndConsume(approval.token,binding+'wrong'),false)
    const results=await Promise.all([take(),take()])
    assert.equal(results.filter(Boolean).length,1)
    const scope=randomUUID()
    assert.equal(await store.claims.acquire(scope,'digest'),null)
    await store.claims.finish(scope,'uncertain')
    assert.equal((await store.claims.acquire(scope,'digest')).status,'uncertain')
  })
}
