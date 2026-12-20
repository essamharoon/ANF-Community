import {provider, Registry, selectionService, selectionRequest, MemoryClaims} from '@anf-community/sdk';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {writeFileSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const config=JSON.parse(readFileSync(new URL('./ui/drive.json',import.meta.url),'utf8'));
const user={agentId:'demo',tenantId:'demo',userId:'demo',scopes:['drive:read','drive:write','registry:read']};
const dns=new Map(),directory=new Registry(async host=>[dns.get(host)]);
const audit=[],proofs=new Map();
const service=selectionService(config,{
  list:async()=>config.choices,
  commit:async({option})=>({simulated:true,option})
});
const app=provider({
  directory,claims:new MemoryClaims(),
  identity:{verify:async token=>token==='local'?user:null},
  approvals:{verifyAndConsume:async(proof,binding)=>proofs.get(proof)===binding&&proofs.delete(proof)},
  audit:{append:async e=>{audit.push(e)}}
},{service,capability:'browse',config});
const challenge=directory.enroll(user.tenantId,app.record);
dns.set(challenge.host,challenge.txt);
await challenge.publish();
const client=new Client({name:'local-demo',version:'1'});
const [a,b]=InMemoryTransport.createLinkedPair(),server=app.mcp('local');
await server.connect(a);await client.connect(b);
try{
  const search=await client.callTool({name:'registry.search',arguments:{input:{query:'rent a car',country:'SA'}}});
  const [match]=JSON.parse(search.content[0].text).result;
  assert.equal(match.id,'drive.browse');
  const [page]=(await client.readResource({uri:match.ui.resource})).contents;
  assert.ok(page.text.includes(config.title));
  writeFileSync('ANF-preview.html',page.text);
  const request=selectionRequest(config,'mini',user);
  assert.equal((await request.submit(app.runtime,'local','missing')).error,'approval_required');
  proofs.set('demo-only',request.binding);
  assert.equal((await request.submit(app.runtime,'local','demo-only')).result.simulated,true);
  console.log('PASS: registry search, MCP view, denied missing approval, simulated approved selection. Open ANF-preview.html');
}finally{await client.close();await server.close()}
