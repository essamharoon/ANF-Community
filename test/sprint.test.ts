import test from 'node:test';
import assert from 'node:assert/strict';
import {onboardingPlan,fromPlan,negotiateClient,supportedVersions,inspectService,defineService,setPermissions,inspectOpenApi,run} from '../src/index.ts';
const profile={platform:'future',revision:'2',transports:['future','mcp','a2a'],ui:true,components:['selector','other'],links:true};
const view={version:1 as const,components:['selector' as const],fallback:'https://demo.test/app',resource:'ui://demo/app.html'};
test('prefers a shared MCP revision and tolerates unrelated features',()=>{
 const m=negotiateClient({...profile,versions:{mcp:['unknown',supportedVersions.mcp[0]]}},view);
 assert.equal(m.display,'embedded');assert.equal(m.version,supportedVersions.mcp[0]);
});
test('incompatible MCP falls through to A2A 1.0, then unsupported',()=>{
 const versions={mcp:['unknown'],a2a:['1.0']};
 assert.deepEqual(negotiateClient({...profile,versions},view),{transport:'a2a',version:'1.0',display:'link',url:view.fallback});
 assert.equal(negotiateClient({...profile,versions:{...versions,a2a:[]}},view).transport,null);
 assert.equal(negotiateClient({...profile,versions:1},view).transport,null);
});
const schema={type:'object',properties:{day:{type:'string',format:'date'}},required:['day'],additionalProperties:false};
const spec={openapi:'3.1.0',paths:{'/reserve':{post:{operationId:'reserve',requestBody:{required:true,content:{'application/json':{schema}}}}}}};
function fixture(){
 const {config}=onboardingPlan(spec);
 const op=config.operations[0];op.enabled=true;op.scopes=['reservation:write'];
 return config;
}
test('strict flat body accepted, incomplete or open schemas go to review',()=>{
 assert.deepEqual(inspectOpenApi(spec).operations[0].fields,{day:'date'});
 for(const change of [{required:[]},{properties:{day:{type:'object'}}},{additionalProperties:true}]){
  const copy=structuredClone(spec);
  Object.assign(copy.paths['/reserve'].post.requestBody.content['application/json'].schema,change);
  assert.deepEqual(inspectOpenApi(copy).skipped,['post /reserve']);
 }
});
test('requires explicit enablement, handler, unchanged spec and protections',()=>{
 const handlers={reserve:()=>true};
 assert.throws(()=>fromPlan(spec,onboardingPlan(spec).config,handlers),/No operations/);
 assert.throws(()=>fromPlan(spec,fixture(),{}),/Review/);
 assert.throws(()=>fromPlan({...spec,security:[]},fixture(),handlers),/changed/);
 for(const change of [{effect:'read'},{delegatedUser:false},{approval:false},{scopes:[]},{path:'/elsewhere'}]){
  const c=fixture();Object.assign(c.operations[0],change);assert.throws(()=>fromPlan(spec,c,handlers));
 }
});
test('Inspector uses isolated handlers and reports unsafe policy',async()=>{
 let calls=0;
 const secured=fromPlan(spec,fixture(),{reserve:()=>++calls});
 const r=await inspectService(secured,[profile],view);
 assert.ok(r.passed);assert.equal(calls,0);
 const unsafe=setPermissions(defineService(secured.service),{reserve:{scopes:[]}});
 assert.equal((await inspectService(unsafe)).passed,false);assert.equal(calls,0);
 assert.equal((await inspectService(secured,[{}])).passed,false);
});
test('real binding denies malformed dates before any handler',async()=>{
 let calls=0;
 const service=fromPlan(spec,fixture(),{reserve:()=>++calls});
 const runtime=run({services:[service],audit:{append:async()=>{}},identity:{verify:async()=>({tenantId:'t',userId:'u',agentId:'a',scopes:['reservation:write']})},approvals:{verifyAndConsume:async()=>false}});
 assert.deepEqual(await runtime.invoke({capability:'example.reserve',credential:'local',input:{day:'2027-02-31'}}),{ok:false,error:'invalid_input'});
 assert.equal(calls,0);
});

import {provider,selectionService} from '../src/index.ts';
import {configs} from '../examples/ui/host.ts';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
test('same provider across capability changes and revoked access',async()=>{
 const config=configs[1];
 let authorized=true;
 const service=selectionService(config,{list:async()=>config.choices,commit:async()=>{throw Error('Unexpected write')}});
 const app=provider({
   identity:{verify:async()=>authorized?{agentId:'client',tenantId:'demo',scopes:['drive:read']}:null},
   approvals:{verifyAndConsume:async()=>false},audit:{append:async()=>{}}
 },{service,capability:'browse',config});
 for(const ui of [false,true]){
   const connection=app.connect('fixture',{...profile,ui,components:['news','selector']});
   assert.ok('server' in connection);
   const server=connection.server;
   assert.ok(server);
   const client=new Client({name:'profile-test',version:'1'});
   const [a,b]=InMemoryTransport.createLinkedPair();
   try{
     await server.connect(a);await client.connect(b);
     assert.equal(connection.mode.display,ui?'embedded':'link');
     const tools=(await client.listTools()).tools;
     assert.deepEqual(tools.map(t=>t.name),['drive.browse']);
     assert.equal(!!tools[0]._meta?.ui,ui);
     const resources=(await client.listResources()).resources;
     assert.equal(resources.length,ui?1:0);
     if(ui){
       authorized=false;
       assert.deepEqual((await client.listResources()).resources,[]);
       await assert.rejects(client.readResource({uri:resources[0].uri}));
     }
   }finally{await client.close();await server.close()}
 }
});
