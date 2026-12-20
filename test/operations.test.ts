import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {SqliteQuota,SqliteStore,JwtIdentity,DelegatedIdentity,Grants,approvalBinding,
  defineService,setPermissions,policyDigest,run} from '../src/index.ts';
import type {RuntimeOptions} from '../src/index.ts';

const limits={tenant:3,agent:2,user:1};
const quotas={read:limits,write:limits,discover:limits};
function temp(t:import('node:test').TestContext){
  const dir=mkdtempSync(join(tmpdir(),'anf-ops-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  return join(dir,'state.db');
}
test('atomic minute quotas survive reopen and apply across identities',t=>{
  t.mock.timers.enable({apis:['Date'],now:100000});
  const path=temp(t);
  const p={tenantId:'t',agentId:'a',userId:'u',scopes:[]};
  let q=new SqliteQuota(path,quotas);
  assert.ok(q.take(p,'read'));q.close();
  q=new SqliteQuota(path,quotas);
  try{
    assert.equal(q.take({...p,agentId:'b'},'read'),false);
    assert.ok(q.take({...p,userId:'u2'},'read'));
    assert.equal(q.take({...p,userId:'u3'},'read'),false);
    assert.ok(q.take({...p,userId:'u3',agentId:'b'},'read'));
    assert.equal(q.take({...p,userId:'u4',agentId:'c'},'read'),false);
    assert.ok(q.take({...p,tenantId:'other'},'read'));
    assert.ok(q.take(p,'write'));assert.ok(q.take(p,'discover'));
    t.mock.timers.tick(60000);assert.ok(q.take(p,'read'));
  }finally{q.close()}
});
function readOptions(){
  const services=[setPermissions(defineService({id:'api',capabilities:{
    get:{description:'Read',effect:'read',fields:{},handler:()=>true}
  }}),{get:{scopes:['read']}})];
  const options:RuntimeOptions={services,hardened:true,approvedDigest:policyDigest(services),
    audit:{append:async()=>{}},identity:{verify:async()=>({tenantId:'t',agentId:'a',scopes:['read']})},
    approvals:{verifyAndConsume:async()=>false},authorize:()=>true};
  return options;
}
const req={credential:'test',capability:'api.get',input:{}};
test('missing or offline quota provider fails closed',async()=>{
  assert.throws(()=>run(readOptions()),/Quota/);
  const runtime=run({...readOptions(),quota:{take(){throw Error('offline')}}});
  assert.deepEqual(await runtime.discover('test'),[]);
  assert.deepEqual(await runtime.invoke(req),{ok:false,error:'quota_unavailable'});
});
test('read and discovery limits reject excess traffic',async()=>{
  const quota=new SqliteQuota(':memory:',quotas);
  try{
    const r=run({...readOptions(),quota});
    for(let n=0;n<3;n++){
      assert.equal((await r.discover('test')).length,n<2?1:0);
      assert.equal((await r.invoke(req)).ok,n<2);
    }
  }finally{quota.close()}
});
test('concurrency and oversized request rejection release capacity',async()=>{
  const r=run({...readOptions(),maxConcurrent:1,quota:{take:()=>true}});
  const first=r.invoke(req);
  assert.deepEqual(await r.invoke(req),{ok:false,error:'busy'});
  assert.ok((await first).ok);
  assert.deepEqual(await r.invoke({...req,input:{s:'x'.repeat(65537)}}),{ok:false,error:'request_too_large'});
  assert.ok((await r.invoke(req)).ok);
});
test('ungraceful child exit preserves pending and completed claims',t=>{
  const path=temp(t);
  const result=spawnSync(process.execPath,['--input-type=module','-e',`
    import {SqliteStore} from './src/sqlite-store.ts';
    const db=new SqliteStore(process.argv[1]);
    db.acquire('done','d');db.finish('done','done',true);
    db.acquire('pending','p');
    process.exit(77);
  `,path]);
  assert.equal(result.status,77);
  const db=new SqliteStore(path);
  try{
    assert.equal(db.acquire('done','d')?.result,true);
    assert.equal(db.acquire('pending','p')?.status,'pending');
  }finally{db.close()}
});
test('ES256 token, grant, approval, authorized write and revocation with real SQLite providers',async t=>{
  const path=temp(t);
  const pair=await generateKeyPair('ES256',{extractable:true});
  const issuer='https://issuer.example.test',audience='local';
  const jwt=new JwtIdentity({issuer,audience,jwks:{keys:[await exportJWK(pair.publicKey)]}});
  const token=await new SignJWT({scope:'write',tenant_id:'t'}).setIssuer(issuer).setAudience(audience)
    .setSubject('a').setIssuedAt().setExpirationTime('5m').setProtectedHeader({alg:'ES256',typ:'at+jwt'}).sign(pair.privateKey);
  const identity=new DelegatedIdentity(path,jwt),approvals=new Grants(path,jwt);
  const quota=new SqliteQuota(path,quotas),claims=new SqliteStore(path);
  try{
    const {credential,grantId}=await identity.issue(token,{tenantId:'t',agentId:'a',userId:'u',scopes:['write'],expiresAt:Date.now()+60000});
    let hits=0;
    const services=[setPermissions(defineService({id:'api',capabilities:{
      hold:{description:'Hold',effect:'write',fields:{id:'string'},handler:()=>++hits}
    }}),{hold:{scopes:['write'],delegatedUser:true,approval:true}})];
    const r=run({services,hardened:true,approvedDigest:policyDigest(services),identity,approvals,claims,
      audit:claims,quota,authorize:({principal,input})=>principal.userId==='u'&&input.id==='owned'});
    const capability='api.hold',input={id:'owned'},idempotencyKey='k';
    const p=await identity.verify(credential);assert.ok(p);
    const approval=approvals.approve(approvalBinding(p,capability,input,idempotencyKey));
    const request={credential,capability,input,idempotencyKey,approval};
    assert.ok((await r.invoke(request)).ok);
    assert.deepEqual(await r.invoke(request),{ok:false,error:'rate_limited'});
    identity.revoke(grantId);
    assert.deepEqual(await r.invoke(request),{ok:false,error:'unauthenticated'});
    assert.equal(hits,1);
    for(const secret of [credential,token,approval])assert.ok(!JSON.stringify(claims.auditEvents()).includes(secret));
  }finally{claims.close();quota.close();approvals.close();identity.close()}
});
