import test from 'node:test';
import assert from 'node:assert/strict';
import {defineService,setPermissions,policyDigest,run,MemoryClaims,type RuntimeOptions} from '../src/core.ts';
import {SqliteStore} from '../src/sqlite-store.ts';
import {DemoIdentity} from '../src/demo-providers.ts';
import {onboardingPlan,fromPlan} from '../src/onboarding.ts';
import {stock} from '../examples/warehouse.ts';

function setup(write=false){
  let hits=0;
  const service=defineService({id:'stock',capabilities:{
    item:{description:'Item',effect:write?'write':'read',fields:{id:'string'},handler:({id})=>({id,n:++hits})}
  }});
  const services=[setPermissions(service,{item:{scopes:['stock'],delegatedUser:write,approval:write}})];
  const options:RuntimeOptions={quota:{take:()=>true},services,hardened:true,approvedDigest:policyDigest(services),
    identity:{verify:async()=>({tenantId:'one',agentId:'agent',userId:'owner',scopes:['stock']})},
    audit:{append:async()=>{}},approvals:{verifyAndConsume:async token=>token==='approved'},
    authorize:({input,principal})=>input.id===principal.tenantId};
  const req={credential:'user',capability:'stock.item',input:{id:'one'},idempotencyKey:'k',approval:'approved'};
  return {options,req,service,get hits(){return hits}};
}
test('production cannot disable pin by passing false',()=>{
  const original=process.env.NODE_ENV;
  try{
    process.env.NODE_ENV='production';
    assert.throws(()=>run({...setup().options,hardened:false,approvedDigest:undefined}),/digest/);
  }finally{if(original===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=original}
});
test('changed plan scope invalidates approval while specification stays unchanged',()=>{
  const {config}=onboardingPlan(stock);
  const op=config.operations[0];op.enabled=true;op.scopes=['stock'];
  const bind=()=>fromPlan(stock,config,{listInventory:()=>[]});
  const before=policyDigest([bind()]);
  op.scopes=['different'];
  assert.throws(()=>run({...setup().options,services:[bind()],approvedDigest:before}),/digest/);
});
test('warehouse with nested body schemas starts under approved digest',()=>{
  const {config}=onboardingPlan(stock);
  const op=config.operations.find(o=>o.id==='holdStock')!;op.enabled=true;op.scopes=['stock'];
  const services=[fromPlan(stock,config,{holdStock:()=>true})];
  const claims=new SqliteStore(':memory:');
  try{run({...setup().options,services,approvedDigest:policyDigest(services),claims})}finally{claims.close()}
});
test('reject missing authorization and demo identity',()=>{
  const {options}=setup();
  assert.throws(()=>run({...options,authorize:undefined}),/provider/);
  assert.throws(()=>run({...options,identity:new DemoIdentity()}),/Demo/);
});
test('write requires store, approval, delegation and nonempty scopes even with matching pin',()=>{
  const {options,service}=setup(true);
  assert.throws(()=>run(options),/providers/);
  assert.throws(()=>run({...options,claims:new MemoryClaims()}),/providers/);
  for(const rule of [{scopes:[]},{scopes:['stock'],approval:true},{scopes:['stock'],delegatedUser:true}]){
    const services=[setPermissions(service,{item:rule})];
    assert.throws(()=>run({...options,services,approvedDigest:policyDigest(services)}),/scopes|Delegation/);
  }
});
test('reject malformed principal during discovery and execution',async()=>{
  const f=setup();
  const runtime=run({...f.options,identity:{verify:async()=>({agentId:'a',tenantId:' ',scopes:['stock']})}});
  assert.deepEqual(await runtime.discover('user'),[]);
  assert.deepEqual(await runtime.invoke(f.req),{ok:false,error:'unauthenticated'});
  assert.equal(f.hits,0);
});
test('object denial and authorization outage stop handlers',async()=>{
  const f=setup(); f.req.input.id='two';
  assert.deepEqual(await run(f.options).invoke(f.req),{ok:false,error:'denied'});
  const unavailable=run({...f.options,authorize:()=>{throw Error('internal')}});
  assert.deepEqual(await unavailable.invoke(f.req),{ok:false,error:'authorization_unavailable'});
  assert.equal(f.hits,0);
});
test('authorization and caller cannot alter the checked input',async()=>{
  const f=setup();
  const runtime=run({...f.options,authorize:({input})=>{input.id='other';return true}});
  const task=runtime.invoke(f.req);f.req.input.id='other';
  assert.deepEqual(await task,{ok:true,result:{id:'one',n:1}});
});
test('revoked access denies cached results and prevents re-execution',async()=>{
  const f=setup(true),claims=new SqliteStore(':memory:');let active=true;
  try{
    const runtime=run({...f.options,claims,authorize:()=>active});
    assert.equal((await runtime.invoke(f.req)).ok,true);
    active=false;
    assert.deepEqual(await runtime.invoke(f.req),{ok:false,error:'denied'});
    assert.equal(f.hits,1);
  }finally{claims.close()}
});
