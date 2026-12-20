import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openBookings} from '../examples/durable.ts';
import {DemoIdentity} from '../src/demo-providers.ts';
import {approvalBinding,type Input} from '../src/core.ts';

function setup(){
  const dir=mkdtempSync(join(tmpdir(),'anf-pref-')),file=join(dir,'app.db');
  const identity=new DemoIdentity();
  const p={tenantId:'shop',agentId:'assistant',userId:'alice',scopes:['memory:read','memory:write','memory:delete']};
  identity.add('session',p);
  let app=openBookings(file,identity);
  function grant(userId:string,scopes=p.scopes){app.grants.delegate({...p,userId,scopes},Date.now()+60000)}
  grant(p.userId);
  const invoke=(capability:string,input:Input,key=randomUUID(),approved=true)=>app.runtime.invoke({
    capability,input,credential:'session',idempotencyKey:key,
    approval:approved?app.grants.approve(approvalBinding(p,capability,input,key)):undefined
  });
  const recall=(name='time')=>app.runtime.invoke({capability:'memory.recall',input:{name},credential:'session'});
  return {grant,invoke,recall,get app(){return app},reopen(){app.close();app=openBookings(file,identity)},close(){app.close();rmSync(dir,{recursive:true,force:true})}};
}
const input={name:'time',value:'morning'};
test('preferences survive restart and stay isolated across delegation changes',async()=>{
  const f=setup();
  try{
    assert.deepEqual(await f.invoke('memory.remember',input),{ok:true,result:{saved:true}});
    f.reopen();f.grant('bob');
    assert.deepEqual(await f.recall(),{ok:true,result:{value:null}});
    f.grant('alice');
    assert.deepEqual(await f.recall(),{ok:true,result:{value:'morning'}});
    assert.doesNotMatch(JSON.stringify(f.app.store.auditEvents()),/morning|alice|bob/);
  }finally{f.close()}
});
test('old write retry cannot restore a deleted preference',async()=>{
  const f=setup(),key=randomUUID();
  try{
    await f.invoke('memory.remember',input,key);
    assert.deepEqual(await f.invoke('memory.forget',{name:'time'}),{ok:true,result:{forgotten:true}});
    f.reopen();
    assert.deepEqual(await f.invoke('memory.remember',input,key,false),{ok:true,result:{saved:true},replayed:true});
    assert.deepEqual(await f.recall(),{ok:true,result:{value:null}});
  }finally{f.close()}
});
test('approval, discovery filtering, deletion permission and value allowlist',async()=>{
  const f=setup();
  try{
    assert.deepEqual(await f.invoke('memory.remember',input,randomUUID(),false),{ok:false,error:'approval_required'});
    assert.deepEqual(await f.invoke('memory.remember',{...input,value:'invalid'}),{ok:true,result:{saved:false}});
    assert.deepEqual(await f.invoke('memory.remember',{...input,name:'lastBooking'}),{ok:true,result:{saved:false}});
    f.grant('alice',['memory:read']);
    assert.deepEqual((await f.app.runtime.discover('session')).map(c=>c.id),['memory.recall']);
    assert.deepEqual(await f.invoke('memory.forget',{name:'time'}),{ok:false,error:'denied'});
  }finally{f.close()}
});
