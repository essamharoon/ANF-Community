import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {SandboxPayments} from '../src/payments.ts';
import {openBookings} from '../examples/durable.ts';
import {DemoIdentity} from '../src/demo-providers.ts';
import {approvalBinding,type Input} from '../src/core.ts';
const p={agentId:'a',tenantId:'t',userId:'u',scopes:['booking:negotiate','booking:write','sandbox:pay','sandbox:read','sandbox:refund']};
test('only held payments can be voided; void and capture are mutually exclusive',()=>{
  const db=new DatabaseSync(':memory:');try{
    const l=new SandboxPayments(db,9000),id=l.hold(p,'b',9000);
    assert.equal(l.refund(p,id),false);assert.equal(l.void(p,id),true);
    assert.equal(l.void(p,id),false);assert.equal(l.capture(p,id),false);
    assert.equal(l.get(p,id)?.state,'voided');
  }finally{db.close()}
});
test('no cross-owner status, capture, void or refund; journal records each transition once',()=>{
  const db=new DatabaseSync(':memory:');try{
    const l=new SandboxPayments(db,9000),id=l.hold(p,'b',8000);
    const others=[{...p,tenantId:'x'},{...p,userId:'x'},{...p,agentId:'x'}];
    for(const o of others){assert.equal(l.get(o,id),null);assert.equal(l.capture(o,id),false);assert.equal(l.void(o,id),false)}
    assert.equal(l.capture(p,id),true);assert.equal(l.capture(p,id),false);assert.equal(l.void(p,id),false);
    for(const o of others)assert.equal(l.refund(o,id),false);
    assert.equal(l.refund(p,id),true);assert.equal(l.refund(p,id),false);
    assert.deepEqual(db.prepare('SELECT state FROM payment_events ORDER BY seq').all().map(x=>x.state),['held','captured','refunded']);
  }finally{db.close()}
});
test('invalid amounts, excessive holds and duplicate booking ids fail',()=>{
  const db=new DatabaseSync(':memory:');try{
    const l=new SandboxPayments(db,9000);
    for(const n of [0,-1,1.5,NaN,Infinity,9001])assert.throws(()=>l.hold(p,'b',n));
    l.hold(p,'b',1);assert.throws(()=>l.hold(p,'b',1));
  }finally{db.close()}
});
test('alpha.3 ledger migration preserves existing captures',()=>{
  const db=new DatabaseSync(':memory:');try{
    db.exec('CREATE TABLE sandbox_ledger(receipt TEXT PRIMARY KEY,booking TEXT UNIQUE,owner TEXT,amount INTEGER)');
    db.prepare('INSERT INTO sandbox_ledger VALUES(?,?,?,?)').run('old','b',JSON.stringify(['t','a','u']),8000);
    const l=new SandboxPayments(db,9000);assert.equal(l.get(p,'old')?.state,'captured');
    assert.equal(l.refund(p,'old'),true);
  }finally{db.close()}
});
test('end-to-end refund requires scope, exact amount and approval; retry survives restart',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'anf-pay-')),file=join(dir,'app.db');
  const identity=new DemoIdentity();identity.add('agent',p);
  let app=openBookings(file,identity);
  const invoke=(capability:string,input:Input,idempotencyKey:string,approved=true)=>app.runtime.invoke({
    capability,input,idempotencyKey,credential:'agent',approval:approved?app.grants.approve(approvalBinding(p,capability,input,idempotencyKey)):undefined});
  try{
    app.grants.delegate(p,Date.now()+60000);
    const q=await invoke('appointments.quote',{slot:'morning',bid:'8000'},'q',false);assert.ok(q.ok);
    const offerId=(q.result as {offerId:string}).offerId;
    const b=await invoke('appointments.reserve',{slot:'morning',amount:'8000',offerId},'b');assert.ok(b.ok);
    const receipt=(b.result as {receipt:string}).receipt;
    const input={receipt,amount:'8000'},cap='payments.refund';
    app.grants.delegate({...p,scopes:['sandbox:read']},Date.now()+60000);
    assert.deepEqual(await invoke(cap,input,'deny'),{ok:false,error:'denied'});
    app.grants.delegate(p,Date.now()+60000);
    assert.deepEqual(await invoke(cap,input,'r',false),{ok:false,error:'approval_required'});
    assert.deepEqual(await invoke(cap,{receipt,amount:'7999'},'wrong'),{ok:true,result:{refunded:false}});
    const r=await invoke(cap,input,'r');assert.deepEqual(r,{ok:true,result:{refunded:true,receipt,amount:8000}});
    app.close();app=openBookings(file,identity);
    assert.deepEqual(await invoke(cap,input,'r',false),{...r,replayed:true});
    assert.deepEqual(await invoke(cap,input,'again'),{ok:true,result:{refunded:false}});
    const status=await invoke('payments.status',{receipt},'read',false);assert.ok(status.ok);
    assert.equal((status.result as {state:string}).state,'refunded');
    const db=new DatabaseSync(file);
    try{assert.equal(db.prepare("SELECT COUNT(*) n FROM payment_events WHERE state='refunded'").get()?.n,1)}finally{db.close()}
  }finally{app.close();rmSync(dir,{recursive:true,force:true})}
});
