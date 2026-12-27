import {test} from 'node:test'
import assert from 'node:assert/strict'
import {launchReport} from './launch.mjs'
import {httpStats} from './resilience.mjs'
import {EventEmitter} from 'node:events'

const baseline={remote:{state:'verified',last:{sha256:'test',checked:Date.now()}},notifications:{tested:true},
  health:{backup:{verified:123,sha256:'test'},auditOK:true,checked:120},session:{mfa:true,rotated:true},protectedOwner:true,
  ready:true,restricted:true,blocked:0,uncertain:0,pending:0,https:true,demo:false,issuer:false,traffic:{errors:0}}
test('Routing health cannot silently approve launch or hide optional delegation',()=>{
  const report=launchReport({...baseline,revision:'other',session:{...baseline.session,key:'not-for-export'}})
  assert.equal(report.automatedChecksPassed,true)
  assert.deepEqual(launchReport({...baseline,remote:undefined,notifications:undefined}).blockers,['offsite','alerts'])
  assert.deepEqual(launchReport({...baseline,remote:{state:'verified',last:{sha256:'old',checked:Date.now()}}}).blockers,['offsite'])
  assert.equal(report.delegation,'disabled')
  assert.equal(report.revision,null)
  assert.ok(report.externalReview.length)
  assert.doesNotMatch(JSON.stringify(report),/not-for-export/)
  assert.deepEqual(launchReport({...baseline,delegationRequired:true}).blockers,['issuer'])
  assert.deepEqual(launchReport({...baseline,issuer:true,delegationRequired:true}).blockers,[])
  assert.deepEqual(launchReport({...baseline,session:{rotated:false,mfa:true},demo:true,pending:1,https:false,
    traffic:{errors:1},blocked:1}).blockers,['bootstrap','destinations','reconcile','errors','https','demo'])
})
test('MCP and OAuth traffic are counted separately without retaining payloads',()=>{
  const stats=httpStats()
  for(const path of ['/mcp','/oauth/token','/admin/state','/v1/invoke','/health/live']){
    const res=new EventEmitter()
    res.statusCode=path==='/mcp'?401:200
    stats.record({path},res,()=>res.emit('finish'))
  }
  const r=stats.totals()
  assert.equal(r.total,5)
  for(const k of ['mcp','oauth','admin','gateway','other','denied'])assert.equal(r[k],1)
})
test('independent outage monitor retries a failed notification and announces recovery once',async()=>{
  const {watcher}=await import('../scripts/watch-ready.mjs')
  const events=[]
  let up=false
  const tick=watcher('https://test.example.org',async e=>{
    events.push(e.status)
    if(events.length===1)throw Error()
  },async()=>{if(!up)throw Error();return Response.json({ok:true,backupVerified:true})})
  await tick()
  await assert.rejects(tick())
  await tick();await tick()
  up=true
  await tick();await tick()
  assert.deepEqual(events,['OPEN','OPEN','RECOVERED'])
})
test('release evidence cannot substitute test results for production or reads for transactions',async()=>{
  const {gaps,required}=await import('../scripts/release-review.mjs')
  const report=launchReport({...baseline,origin:'https://console.example.org',revision:'a'.repeat(40)})
  const review={scope:'read',origin:report.origin,revision:report.revision,evidence:Object.fromEntries(required.map(k=>[k,
    {date:report.at,reviewer:'operator',reference:'TEST-123',outcome:'pass'}]))}
  assert.deepEqual(gaps(report,review),['production deployment'])
  report.environment='production'
  assert.deepEqual(gaps(report,review),[])
  assert.deepEqual(gaps(report,{...review,scope:'transaction'}),['receipts','duplicates','reconciliation','reversal'])
  assert.ok(gaps(report,review,Date.now()+7200000).includes('fresh readiness export'))
  assert.ok(gaps({...report,blockers:['backup']},review).length)
})
