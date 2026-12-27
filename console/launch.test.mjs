import {test} from 'node:test'
import assert from 'node:assert/strict'
import {launchReport} from './launch.mjs'
import {httpStats} from './resilience.mjs'
import {EventEmitter} from 'node:events'

const baseline={health:{backup:{verified:123},auditOK:true,checked:120},session:{mfa:true,rotated:true},protectedOwner:true,
  ready:true,restricted:true,blocked:0,uncertain:0,pending:0,https:true,demo:false,issuer:false,traffic:{errors:0}}
test('Routing health cannot silently approve launch or hide optional delegation',()=>{
  const report=launchReport({...baseline,revision:'other',session:{...baseline.session,key:'not-for-export'}})
  assert.equal(report.automatedChecksPassed,true)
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
