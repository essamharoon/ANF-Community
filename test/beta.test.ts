import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {onboardingPlan,inspectOpenApi,fromPlan,inspectService,run,approvalBinding,Grants,
 DelegatedIdentity,JwtIdentity,createMcpServer,renderDashboard,type Json} from '../src/index.ts';
import {stock} from '../examples/warehouse.ts';

const consent={agentId:'worker',tenantId:'shop',userId:'alice',scopes:['hold'],expiresAt:Date.now()+60000};
const issuer={verify:async(token:string)=>token.startsWith('ok')?{agentId:'worker',tenantId:'shop',scopes:['hold','read']}:null};
const input={bin:'A',body:{until:'2030-02-01',lines:[{sku:'AA',quantity:1}]}};
const capability='warehouse.holdStock';
function fixture(){
 const {config}=onboardingPlan(stock);
 config.service='warehouse';
 Object.assign(config.operations[2],{enabled:true,scopes:['hold']});
 const seen:Json[]=[];
 const service=fromPlan(stock,config,{holdStock:(params,ctx)=>{
   assert.deepEqual({...params},{bin:'A'});seen.push(ctx.body!);return ctx.principal.userId!;
 }});
 const identity=new DelegatedIdentity(':memory:',issuer),approvals=new Grants(':memory:',issuer);
 const runtime=run({services:[service],identity,approvals,audit:{append:async()=>{}}});
 return {runtime,identity,approvals,service,seen,close:()=>{identity.close();approvals.close()}};
}
test('persisted grants separate simultaneous users, bind exact credential and revoke independently',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'anf-delegate-')),file=join(dir,'db');
 let d=new DelegatedIdentity(file,issuer);
 t.after(()=>{d.close();rmSync(dir,{recursive:true})});
 const a=await d.issue('ok1',consent),b=await d.issue('ok1',{...consent,userId:'bob'});
 d.close();d=new DelegatedIdentity(file,issuer);
 assert.deepEqual((await d.verify(a.credential))?.scopes,['hold']);
 assert.equal(await d.verify(a.credential.replace('ok1','ok2')),null);
 assert.equal(await d.verify('ok1'),null);
 assert.ok(d.revoke(a.grantId));assert.equal(await d.verify(a.credential),null);
 assert.equal((await d.verify(b.credential))?.userId,'bob');
});
test('rejects excess scopes, tenant and agent substitution, invalid issuer and excess TTL',async t=>{
 const d=new DelegatedIdentity(':memory:',issuer);t.after(()=>d.close());
 for(const change of [{agentId:'other'},{tenantId:'other'},{scopes:['admin']},{expiresAt:0},{expiresAt:Date.now()+999999}])
  await assert.rejects(d.issue('ok',{...consent,...change}));
 await assert.rejects(d.issue('invalid',consent));
});
test('existing consent expires even while issuer remains valid',async t=>{
 t.mock.timers.enable({apis:['Date'],now:Date.now()});
 const d=new DelegatedIdentity(':memory:',issuer);t.after(()=>d.close());
 const a=await d.issue('ok',{...consent,expiresAt:Date.now()+10});
 t.mock.timers.tick(10);assert.equal(await d.verify(a.credential),null);
});
test('rotating pinned ES256 keys invalidates sessions tied to retired signer',async t=>{
 const key=await generateKeyPair('ES256'),next=await generateKeyPair('ES256');
 const pub=await exportJWK(key.publicKey),replacement=await exportJWK(next.publicKey);
 const jwt=new JwtIdentity({issuer:'id',audience:'anf',jwks:{keys:[pub]}});
 const d=new DelegatedIdentity(':memory:',jwt);t.after(()=>d.close());
 const token=await new SignJWT({tenant_id:'shop',scope:'hold'}).setSubject('worker').setAudience('anf').setIssuer('id')
 .setExpirationTime('2m').setIssuedAt().setProtectedHeader({alg:'ES256',typ:'at+jwt'}).sign(key.privateKey);
 const a=await d.issue(token,consent);
 assert.throws(()=>jwt.replaceKeys({keys:[]}));
 assert.ok(await d.verify(a.credential));jwt.replaceKeys({keys:[replacement]});
 assert.equal(await d.verify(a.credential),null);
});
test('nested action bound to user, grant, content and idempotency across MCP and direct invocation',async t=>{
 const f=fixture();t.after(f.close);
 assert.ok((await inspectService(f.service)).passed);
 const {credential}=await f.identity.issue('ok',consent);
 const p=(await f.identity.verify(credential))!;
 const approval=f.approvals.approve(approvalBinding(p,capability,input,'k'));
 const req={credential,capability,input,approval,idempotencyKey:'k'};
 for(const userId of ['bob','alice']){
  const alt=await f.identity.issue('ok',{...consent,userId});
  assert.deepEqual(await f.runtime.invoke({...req,credential:alt.credential}),{ok:false,error:'approval_required'});
 }
 const changed=structuredClone(req);changed.input.body.lines[0].quantity=2;
 assert.deepEqual(await f.runtime.invoke(changed),{ok:false,error:'approval_required'});
 const server=createMcpServer(f.runtime,credential),client=new Client({name:'beta',version:'1'});
 const [a,b]=InMemoryTransport.createLinkedPair();
 try{
  await server.connect(a);await client.connect(b);
  const tools=await client.listTools();
  assert.match(JSON.stringify(tools.tools[0].inputSchema),/quantity/);
  const result=await client.callTool({name:capability,arguments:{approval,idempotencyKey:'k',input:{
   bin:'A',body:{lines:[{quantity:1,sku:'AA'}],until:'2030-02-01'}}}});
  assert.equal(result.isError,false);
  assert.deepEqual(await f.runtime.invoke(req),{ok:true,result:'alice',replayed:true});
  assert.deepEqual(await f.runtime.invoke(changed),{ok:false,error:'idempotency_conflict'});
  f.identity.revoke(p.grantId!);assert.deepEqual((await client.listTools()).tools,[]);
  assert.deepEqual(await f.runtime.invoke(req),{ok:false,error:'unauthenticated'});
  const renewed=await f.identity.issue('ok',consent);
  assert.deepEqual(await f.runtime.invoke({...req,credential:renewed.credential}),{ok:false,error:'idempotency_conflict'});
  assert.deepEqual(f.seen,[input.body]);
 }finally{await client.close();await server.close()}
});
test('bad nested dates, missing keys, unexpected keys, oversized arrays and unsafe integers rejected',async t=>{
 const f=fixture();t.after(f.close);
 const {credential}=await f.identity.issue('ok',consent);
 const line=input.body.lines[0];
 for(const change of [{until:'2029-02-29'},{lines:[{sku:'x'}]},{lines:[{...line,unknown:true}]},
  {lines:Array(9).fill(line)},{lines:[{...line,quantity:2**53}]},{lines:[{...line,fragile:'false'}]}]){
   assert.deepEqual(await f.runtime.invoke({credential,capability,input:{...input,body:{...input.body,...change}}}),{ok:false,error:'invalid_input'});
 }
 assert.equal(f.seen.length,0);
});
test('unresolved, remote, cyclic and constrained schemas remain in manual review',()=>{
 for(const bad of [{$ref:'#/components/schemas/Line'},{$ref:'#/components/schemas/no'},{$ref:'https://example.test'}, {type:'integer',minimum:1}]){
  const spec=structuredClone(stock);Object.assign(spec.components.schemas,{Line:bad});
  assert.ok(inspectOpenApi(spec).skipped.includes('post /bins/{bin}/holds'));
 }
});
test('offline dashboard escapes provider input and rejects changed route mappings',async()=>{
 const {config}=onboardingPlan(stock);
 config.profiles.push({...config.profiles[0],platform:'</script><script>alert(1)</script>'});
 assert.ok(!(await renderDashboard(stock,config)).includes('<script>alert'));
 config.operations[0].path='/other';
 await assert.rejects(renderDashboard(stock,config));
});
