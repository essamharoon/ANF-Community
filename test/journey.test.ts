import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {journey} from '../examples/journey.ts';
import {openBookings} from '../examples/durable.ts';
import {approvalBinding} from '../src/core.ts';
import {DemoIdentity} from '../src/demo-providers.ts';
import {Memory,negotiate} from '../src/modules.ts';
const p={agentId:'a',tenantId:'t',userId:'u',scopes:['booking:read','booking:write','sandbox:pay','booking:negotiate']};
test('signed JWT, delegation, MCP negotiation + booking, A2A retry after reopen, revocation',async()=>{
  const result=await journey();assert.equal(result.bookings,1);
});
test('memory isolation, expiry and erasure',async()=>{
  const db=new DatabaseSync(':memory:');
  try{
    const m=new Memory(db);m.put(p,'k','a',5000);
    for(const changed of [{userId:'other'},{agentId:'other'},{tenantId:'other'}])assert.equal(m.get({...p,...changed},'k'),undefined);
    m.forget(p,'k');assert.equal(m.get(p,'k'),undefined);
    m.put(p,'k','short',1);await new Promise(r=>setTimeout(r,10));assert.equal(m.get(p,'k'),undefined);
  }finally{db.close()}
});
test('negotiation bounds reject invalid minor units',()=>{
  assert.throws(()=>negotiate(1.5,1,2));assert.deepEqual(negotiate(12000,8000,10000),{accepted:true,amount:10000});
});
test('grant scope intersection, replay guard, rejected sandbox payment rolls back booking',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'anf-rollback-')),file=join(dir,'data.db');
  const identity=new DemoIdentity();identity.add('agent',p);
  const app=openBookings(file,identity);
  try{
    app.grants.delegate({...p,scopes:['booking:read']},Date.now()+60000);
    assert.equal((await app.runtime.discover('agent')).length,2);
    app.grants.delegate(p,Date.now()+60000);
    const quote=await app.runtime.invoke({capability:'appointments.quote',credential:'agent',input:{slot:'morning',bid:'9500'},idempotencyKey:'q'});
    assert.ok(quote.ok);const offerId=(quote.result as {offerId:string}).offerId;
    const input={slot:'morning',amount:'9500',offerId},capability='appointments.reserve',idempotencyKey='denied';
    const binding=approvalBinding(p,capability,input,idempotencyKey),approval=app.grants.approve(binding);
    assert.equal(await app.grants.verifyAndConsume(approval,'wrong'),false);
    const result=await app.runtime.invoke({input,capability,idempotencyKey,approval,credential:'agent'});
    assert.equal(result.ok,false);assert.equal(await app.grants.verifyAndConsume(approval,binding),false);
    const db=new DatabaseSync(file);
    try{assert.equal(db.prepare('SELECT consumed FROM offers WHERE id=?').get(offerId)?.consumed,0);for(const table of ['reservations','sandbox_ledger','outcomes','memory'])assert.equal(db.prepare('SELECT COUNT(*) n FROM '+table).get()?.n,0)}finally{db.close()}
  }finally{app.close();rmSync(dir,{recursive:true,force:true})}
});
