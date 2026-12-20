import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Reputation,reputationService} from '../src/reputation.ts';
import {run,approvalBinding} from '../src/core.ts';
import {DemoApprovals,DemoAudit,DemoIdentity} from '../src/demo-providers.ts';
import {openBookings} from '../examples/durable.ts';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const p={tenantId:'org',agentId:'agent',userId:'u',scopes:['reputation:read','booking:negotiate','booking:write','sandbox:pay']};
test('no percentage for sparse history, service failures excluded and retries counted once',()=>{
 const db=new DatabaseSync(':memory:');try{
  const h=new Reputation(db);
  for(let i=0;i<4;i++)h.observe(p,'b'+i,'completed');
  assert.equal(h.observe(p,'b0','completed'),false);
  h.observe(p,'s','service_error');h.observe(p,'a','unavailable');
  assert.equal(h.summary(p).completionPercent,null);
  h.observe(p,'m','terms_mismatch');assert.equal(h.observe(p,'m','terms_mismatch'),false);
  assert.equal(h.summary(p).completionPercent,80);assert.equal(h.summary(p).excluded,2);
  for(const change of [{userId:'x'},{tenantId:'x'},{agentId:'x'}])assert.equal(h.summary({...p,...change}).eligible,0);
 }finally{db.close()}
});
test('no implicit access or agent write capability',async()=>{
 const db=new DatabaseSync(':memory:');try{
  const identity=new DemoIdentity();identity.add('blocked',{...p,scopes:[]});identity.add('ok',p);
  const r=run({services:[reputationService(new Reputation(db))],identity,approvals:new DemoApprovals(),audit:new DemoAudit()});
  assert.deepEqual(await r.discover('blocked'),[]);
  assert.deepEqual((await r.discover('ok')).map(c=>c.id),['reputation.summary']);
  assert.deepEqual(await r.invoke({credential:'ok',capability:'reputation.observe',input:{}}),{ok:false,error:'denied'});
 }finally{db.close()}
});
test('migration runs once and historical failures have no inferred blame',()=>{
 const db=new DatabaseSync(':memory:');try{
  db.exec('CREATE TABLE outcomes(booking TEXT PRIMARY KEY,owner TEXT,success INTEGER)');
  for(const i of [0,1])db.prepare('INSERT INTO outcomes VALUES(?,?,?)').run(String(i),JSON.stringify(['org','agent','u']),i);
  new Reputation(db);const s=new Reputation(db).summary(p);
  assert.equal(s.successful,1);assert.equal(s.mismatches,0);assert.equal(s.excluded,1);
 }finally{db.close()}
});
test('live terms mismatch counted once across distinct retries, unknown offers ignored',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'anf-rep-')),identity=new DemoIdentity();identity.add('agent',p);
 const app=openBookings(join(dir,'db'),identity);
 try{
  app.grants.delegate(p,Date.now()+60000);
  const q=await app.runtime.invoke({credential:'agent',capability:'appointments.quote',input:{slot:'morning',bid:'8000'},idempotencyKey:'q'});
  assert.ok(q.ok);const offerId=(q.result as {offerId:string}).offerId;
  for(const key of ['one','two','three']){
    const input={offerId:key==='three'?'unknown':offerId,slot:'morning',amount:'8100'},capability='appointments.reserve';
    const approval=app.grants.approve(approvalBinding(p,capability,input,key));
    const r=await app.runtime.invoke({credential:'agent',capability,input,approval,idempotencyKey:key});
    assert.deepEqual(r,{ok:true,result:{booked:false,reason:'invalid_offer'}});
  }
  const s=await app.runtime.invoke({credential:'agent',capability:'reputation.summary',input:{}});
  assert.ok(s.ok);assert.equal((s.result as {mismatches:number}).mismatches,1);
 }finally{app.close();rmSync(dir,{recursive:true,force:true})}
});
