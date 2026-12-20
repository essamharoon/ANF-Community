import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcpServer} from '../src/protocols/mcp.ts';
import {catalog,providers} from './catalog.ts';
import {run,approvalBinding,MemoryClaims} from '../src/core.ts';
import assert from 'node:assert/strict';
const f=await catalog();
const client=new Client({name:'demo',version:'1'}),server=createMcpServer(f.runtime,'reader');
const [a,b]=InMemoryTransport.createLinkedPair();
await server.connect(a);await client.connect(b);
try{
  for(const [index,query] of ['أبغى أشحن طرد','Find a flight','أبغى أستأجر سيارة'].entries()){
    const response=await client.callTool({name:'registry.search',arguments:{input:{query,country:'SA'}}});
    const [{text}]=response.content as {text:string}[];
    const {result}=JSON.parse(text);
    assert.equal(result.length,1);
    const {domain,id}=result[0],provider=providers[index];
    assert.equal(domain,provider.record.domain);
    console.log(query,domain,id);
    const runtime=run({...f,services:[provider.sdk],claims:new MemoryClaims()});
    const req={capability:id,input:{offer:'sample'},idempotencyKey:'demo-'+index};
    assert.deepEqual(await runtime.invoke({...req,credential:'reader'}),{ok:false,error:'denied'});
    assert.deepEqual(await runtime.invoke({...req,credential:'buyer'}),{ok:false,error:'approval_required'});
    const approval='mock-'+index;
    f.approvals.issue(approval,approvalBinding(f.principal,id,req.input,req.idempotencyKey));
    assert.equal((await runtime.invoke({...req,credential:'buyer',approval})).ok,true);
    console.log('Reader denied, approval required, simulated booking passed');
  }
}finally{await client.close();await server.close()}
