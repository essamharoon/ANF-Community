import test from 'node:test';
import assert from 'node:assert/strict';
import {bindOpenApi,inspectOpenApi,provider,selectionRequest,selectionService,Registry} from '../src/index.ts';
import {DemoIdentity,DemoAudit,DemoApprovals} from '../src/demo-providers.ts';
import {configs} from '../examples/ui/host.ts';
const spec={openapi:'3.0.3',paths:{'/items/{id}':{get:{operationId:'lookup',parameters:[
  {in:'path',name:'id',required:true,schema:{type:'string'}}]}},
  '/update':{post:{operationId:'update'}},'/skip':{post:{operationId:'skip',requestBody:{}}}}};
const binding={path:'/items/{id}',method:'get',rule:{scopes:['lookup']},handler:()=>true,effect:'read' as const};
test('OpenAPI requires explicit handler bindings and reports unsupported bodies',()=>{
 const plan=inspectOpenApi(spec);
 assert.deepEqual(plan.skipped,['post /skip']);
 const s=bindOpenApi('inventory',spec,{lookup:binding});
 assert.deepEqual(Object.keys(s.service.capabilities),['lookup']);
 assert.deepEqual(s.service.capabilities.lookup.fields,{id:'string'});
 assert.throws(()=>bindOpenApi('inventory',spec,{lookup:{...binding,path:'/different'}}));
 assert.throws(()=>bindOpenApi('inventory',spec,{update:{...binding,method:'post',path:'/update'}}));
 assert.throws(()=>bindOpenApi('inventory',spec,{update:{...binding,method:'post',path:'/update',effect:'write'}}));
});
test('standalone provider, DNS enrollment, selection approval, quote drift and retries',async()=>{
 const config=structuredClone(configs[1]);
 const identity=new DemoIdentity(),approvals=new DemoApprovals(),audit=new DemoAudit();
 const principal={agentId:'agent',tenantId:'shop',userId:'user',scopes:['drive:read','drive:write']};
 identity.add('token',principal);
 let calls=0;
 const inventory=structuredClone(config.choices);
 const service=selectionService(config,{list:async()=>inventory,commit:async r=>{
  assert.equal(r.principal.userId,'user');calls++;return {accepted:true};
 }});
 const app=provider({identity,approvals,audit},{service,config,capability:'browse'});
 assert.ok(app.preview.includes(config.title));
 const dns=new Map<string,string>();
 const catalog=new Registry(async name=>[dns.get(name)??'']);
 const proof=catalog.enroll('shop',app.record);dns.set(proof.host,proof.txt);await proof.publish();
 const req=selectionRequest(config,'mini',principal);
 assert.deepEqual(await req.submit(app.runtime,'token','bad'),{ok:false,error:'approval_required'});
 approvals.issue('one',req.binding);
 assert.ok((await req.submit(app.runtime,'token','one')).ok);
 assert.ok((await req.submit(app.runtime,'token','one')).ok);
 assert.equal(calls,1);
 const stale=selectionRequest(config,'mini',principal);
 inventory[0].price++;
 approvals.issue('two',stale.binding);
 assert.deepEqual(await stale.submit(app.runtime,'token','two'),{ok:true,result:{accepted:false,reason:'unavailable_or_changed'}});
 assert.equal(calls,1);
});
