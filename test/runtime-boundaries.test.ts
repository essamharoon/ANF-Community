import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {defineService,policyDigest,run,setPermissions, type ClaimStore} from '../src/core.ts'
import {createHybrid} from '../src/hybrid.ts'

test('Hardened writes recheck current authorization after waiting for approval',async()=>{
  let allowed=true,calls=0,pending=false
  const services=[setPermissions(defineService({id:'records',capabilities:{
    update:{description:'Fixture',effect:'write',fields:{},handler(){calls++;return true}}
  }}),{update:{delegatedUser:true,approval:true,scopes:['records:write']}})]
  const claims:ClaimStore={
    acquire(){assert.ok(!pending);pending=true;return null},
    release(){pending=false},
    finish(){assert.fail('No write may complete')}
  }
  const engine=run({services,approvedDigest:policyDigest(services),claims,
    identity:{async verify(){return {agentId:'worker',tenantId:'a',userId:'owner',scopes:['records:write']}}},
    quota:{take:()=>true},audit:{async append(){}},
    authorize:()=>allowed,approvals:{async verifyAndConsume(){allowed=false;return true}}
  })
  const out=await engine.invoke({credential:'fixture',capability:'records.update',input:{},idempotencyKey:'test',approval:'fixture'})
  assert.deepEqual(out,{ok:false,error:'denied'})
  assert.equal(calls,0)
  assert.equal(pending,false)
})
test('Gateway separates browser sessions from bearer credentials before identity checks',async t=>{
  let verified=0
  const services=[setPermissions(defineService({id:'records',capabilities:{
    list:{description:'Fixture',effect:'read',fields:{},handler(){return true}}
  }}),{list:{scopes:['records:read']}})]
  const {app}=createHybrid({services,approvedDigest:policyDigest(services),
    identity:{async verify(){verified++;return null}},authorize:()=>false,approvals:{async verifyAndConsume(){return false}},quota:{take:()=>true},audit:{async append(){}}})
  const server=app.listen(0,'127.0.0.1')
  t.after(()=>{server.closeAllConnections();server.close()})
  await once(server,'listening')
  const addr=server.address()
  assert.ok(addr&&typeof addr==='object')
  for(const [k,v] of [['cookie','browser=fixture'],['origin','https://client.example.org']] as const){
    const r:Response=await fetch('http://127.0.0.1:'+addr.port+'/v1/capabilities',{headers:{authorization:'Bearer fixture',[k]:v}})
    assert.equal(r.status,400)
    assert.equal(r.headers.get('cache-control'),'no-store')
  }
  assert.equal(verified,0)
})
