import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {configs,host} from '../examples/ui/host.ts';
import {approvalBinding} from '../src/core.ts';
import {mime} from '../src/ui.ts';
test('registry + MCP resources for three independent provider configs',async()=>{
 const f=await host();
 const client=new Client({name:'viewer',version:'1'}),server=f.server('fan');
 const [a,b]=InMemoryTransport.createLinkedPair();
 await server.connect(a);await client.connect(b);
 try{
  const tools=(await client.listTools()).tools;
  assert.equal((await client.listResources()).resources.length,3);
  for(const p of configs){
   const uri='ui://'+p.service+'/app.html';
   const r=await f.runtime.invoke({capability:'registry.search',credential:'fan',input:{query:p.ar,country:'SA'}});
   assert.ok(r.ok&&JSON.stringify(r.result).includes(uri));
   assert.deepEqual(tools.find(t=>t.name===p.service+'.browse')?._meta?.ui,{resourceUri:uri});
   const [item]=(await client.readResource({uri})).contents;
   assert.equal(item.mimeType,mime);assert.ok('text' in item&&String(item.text).includes(p.title));
  }
 }finally{await client.close();await server.close()}
});
test('resource reads filter by identity',async()=>{
 const f=await host(),client=new Client({name:'viewer',version:'1'}),server=f.server('reader');
 const [a,b]=InMemoryTransport.createLinkedPair();
 await server.connect(a);await client.connect(b);
 try{
  assert.deepEqual((await client.listResources()).resources,[]);
  await assert.rejects(client.readResource({uri:'ui://arena/app.html'}));
 }finally{await client.close();await server.close()}
});
test('fourth provider via config alone, no HTML injection or external redirect',async()=>{
 const config={...configs[1],domain:'lessons.example.test',service:'lessons',fallback:'https://lessons.example.test/app',title:'</script><script>alert(1)</script>'};
 await host([config]);
 await assert.rejects(host([{...config,fallback:'https://other.example.test'}]));
 await assert.rejects(host([{...config,html:'untrusted'}]));
 await assert.rejects(host([{...config,choices:[config.choices[0],config.choices[0]]}]));
});
test('each action requires approval and validates the quote',async()=>{
 const f=await host();
 for(const p of configs){
  const capability=p.service+'.reserve',option=p.choices[0].id;
  for(const price of ['0',String(p.choices[0].price)]){
   const input={option,price},idempotencyKey=p.service+price;
   const req={capability,credential:'fan',input,idempotencyKey};
   assert.deepEqual(await f.runtime.invoke(req),{ok:false,error:'approval_required'});
   f.approvals.issue('demo',approvalBinding(f.buyer,capability,input,idempotencyKey));
   assert.deepEqual(await f.runtime.invoke({...req,approval:'demo'}),{ok:true,result:{option,price,reserved:price!=='0'}});
  }
 }
});
