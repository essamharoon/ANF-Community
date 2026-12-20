import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHybrid,remoteClient,defineService,setPermissions,policyDigest,SqliteStore} from '../src/index.ts';
async function host(t:import('node:test').TestContext){
  let hits=0,quota=100,access=true;
  const store=new SqliteStore(':memory:');
  const services=[setPermissions(defineService({id:'shop',capabilities:{
    hold:{description:'Hold one',effect:'write',fields:{item:'string'},handler:()=>++hits}
  }}),{hold:{scopes:['hold'],delegatedUser:true,approval:true}})];
  const opts={services,identity:{verify:async(token:string)=>token==='writer'?
    {tenantId:'org',userId:'buyer',agentId:'assistant',scopes:['hold']}:null},
    authorize:()=>access,quota:{take:()=>--quota>=0},audit:store,claims:store,
    approvals:{verifyAndConsume:async(token:string)=>token==='approved'}};
  assert.throws(()=>createHybrid({...opts,hardened:false}),/digest/);
  const {app,runtime}=createHybrid({...opts,approvedDigest:policyDigest(services)});
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{server.close();await once(server,'close');store.close()});
  const addr=server.address();assert.ok(addr&&typeof addr==='object');
  const url='http://127.0.0.1:'+addr.port;
  const req={capability:'shop.hold',input:{item:'one'},credential:'writer',approval:'approved',idempotencyKey:'key'};
  return {runtime,client:remoteClient(url),url,req,get hits(){return hits},revoke(){access=false},limit(){quota=1}};
}
test('same discovery, local write, remote retry and revocation',async t=>{
  const f=await host(t);
  assert.deepEqual(await f.client.discover('writer'),await f.runtime.discover('writer'));
  assert.deepEqual(await f.runtime.invoke(f.req),{ok:true,result:1});
  assert.deepEqual(await f.client.invoke(f.req),{ok:true,result:1,replayed:true});
  f.revoke();
  assert.deepEqual(await f.client.invoke(f.req),{ok:false,error:'denied'});
  assert.equal(f.hits,1);
});
test('local and remote requests share one budget',async t=>{
  const f=await host(t);f.limit();
  await f.runtime.discover('writer');
  assert.deepEqual(await f.client.invoke(f.req),{ok:false,error:'rate_limited'});
  assert.equal(f.hits,0);
});
test('reject wrong token, missing approval and unsafe origin',async t=>{
  const f=await host(t);
  await assert.rejects(f.client.discover('invalid'),/unauthenticated/);
  assert.throws(()=>remoteClient('http://example.test'),/HTTPS/);
  assert.deepEqual(await f.client.invoke({...f.req,approval:undefined}),{ok:false,error:'approval_required'});
  assert.equal(f.hits,0);
});
test('gateway rejects impersonation, oversized JSON and malformed bodies',async t=>{
  const f=await host(t);
  for(const [body,status] of [[JSON.stringify(f.req),400],['{',400],[JSON.stringify({value:'x'.repeat(65537)}),413]] as const){
    const res=await fetch(f.url+'/v1/invoke',{method:'POST',headers:{authorization:'Bearer writer','content-type':'application/json'},body});
    assert.equal(res.status,status);assert.equal(res.headers.get('cache-control'),'no-store');
    assert.ok(!(await res.text()).includes('writer'));
  }
  assert.equal(f.hits,0);
});

test('gateway includes retry guidance and browser isolation headers',async t=>{
  const f=await host(t);f.limit();
  await f.runtime.discover('writer');
  const result=await fetch(f.url+'/v1/capabilities',{headers:{authorization:'Bearer writer'}});
  assert.equal(result.status,429);
  const retry=Number(result.headers.get('retry-after'));
  assert.ok(retry>=1&&retry<=60);
  assert.equal(result.headers.get('cross-origin-resource-policy'),'same-origin');
  assert.match(result.headers.get('content-security-policy')||'',/frame-ancestors 'none'/);
});
test('remote client rejects non-JSON and oversized envelopes from a test host',async t=>{
  const {createServer}=await import('node:http');
  let big=false;
  const server=createServer((_,res)=>{
    res.setHeader('Content-Type',big?'application/json':'text/html');
    if(big){res.write('{"ok":true,"items":[],"extra":"');res.write('x'.repeat(4194305));res.end('"}')}
    else res.end('{"ok":true,"items":[]}');
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const addr=server.address();assert.ok(addr&&typeof addr==='object');
  const c=remoteClient('http://127.0.0.1:'+addr.port);
  await assert.rejects(c.discover('local'),/Invalid gateway response/);
  big=true;
  await assert.rejects(c.discover('local'),/Invalid gateway response/);
});
