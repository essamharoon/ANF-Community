import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteStore } from '../src/sqlite-store.ts';
import { fixture } from '../examples/booking.ts';
import { approvalBinding } from '../src/core.ts';
test('successful claim and redacted audit survive process-local runtime restart',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'anf-test-'));let db=new SqliteStore(join(dir,'data.db'));
  try{
    const first=fixture({claims:db,audit:db}),input={slotId:'t1-slot-1'},cap='booking.reserveSlot',key='restart';
    first.approvals.issue('test-proof',approvalBinding(first.principal,cap,input,key));
    const req={capability:cap,input,idempotencyKey:key,credential:'writer'};
    assert.equal((await first.runtime.invoke({...req,approval:'test-proof'})).ok,true);
    assert.equal(first.count,1);db.close();db=new SqliteStore(join(dir,'data.db'));
    const next=fixture({claims:db,audit:db});
    assert.deepEqual(await next.runtime.invoke(req),{ok:true,result:{bookingId:'booking-1'},replayed:true});
    assert.equal(next.count,0);assert.ok(db.auditEvents().some(e=>e.stage==='execution_intent'));
    assert.doesNotMatch(JSON.stringify(db.auditEvents()),/test-proof|t1-slot-1|writer/);
  }finally{db.close();rmSync(dir,{recursive:true,force:true})}
});
test('pending claim remains blocked across database reopen',()=>{
  const dir=mkdtempSync(join(tmpdir(),'anf-test-'));let db=new SqliteStore(join(dir,'data.db'));
  try{assert.equal(db.acquire('key','input'),null);db.close();db=new SqliteStore(join(dir,'data.db'));assert.deepEqual(db.acquire('key','input'),{digest:'input',status:'pending',result:undefined})}
  finally{db.close();rmSync(dir,{recursive:true,force:true})}
});
