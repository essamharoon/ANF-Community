import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ClientFactory } from '@a2a-js/sdk/client';
import { Role } from '@a2a-js/sdk';
import { fixture } from '../examples/booking.ts';
import { createMcpServer } from '../src/protocols/mcp.ts';
import { startA2aServer } from '../src/protocols/a2a.ts';
import { approvalBinding } from '../src/core.ts';

async function mcp(f:ReturnType<typeof fixture>,credential:string){
  const server=createMcpServer(f.runtime,credential);
  const client=new Client({name:'anf-test-client',version:'1.0.0'});
  const [a,b]=InMemoryTransport.createLinkedPair();
  await server.connect(a); await client.connect(b);
  return {client,close:async()=>{await client.close();await server.close()}};
}
async function a2a(f:ReturnType<typeof fixture>,credential:string){
  const server=await startA2aServer(f.runtime,credential);
  const client=await new ClientFactory().createFromAgentCard(server.card);
  const call=async(payload:unknown)=>{
    const reply=await client.sendMessage({tenant:'',configuration:undefined,metadata:{},message:{
      messageId:randomUUID(),contextId:'',taskId:'',role:Role.ROLE_USER,parts:[{content:{$case:'data',value:payload},filename:'',mediaType:'application/json',metadata:undefined}],metadata:undefined,extensions:[],referenceTaskIds:[]
    }},{serviceParameters:{Authorization:'Bearer '+server.token}});
    assert.ok('parts' in reply);const part=reply.parts[0].content;assert.ok(part?.$case==='data');return part.value;
  };
  return {...server,call};
}
function parse(result:unknown){const r=result as {content:{type:string;text:string}[]};return JSON.parse(r.content[0].text)}
test('MCP SDK client handshake, discovery, read and forbidden write',async()=>{
  const f=fixture(),s=await mcp(f,'reader');
  try {
    assert.deepEqual((await s.client.listTools()).tools.map(t=>t.name),['booking.listSlots']);
    const a=await s.client.callTool({name:'booking.listSlots',arguments:{input:{date:'2026-12-18'}}});
    assert.equal(parse(a).ok,true);
    const denied=await s.client.callTool({name:'booking.reserveSlot',arguments:{input:{slotId:'t1-slot-1'},idempotencyKey:'x'}});
    assert.deepEqual(parse(denied),{ok:false,error:'denied'});assert.equal(f.count,0);
  } finally {await s.close()}
});
test('real MCP stdio process serves authenticated demo read capability',async()=>{
  const client=new Client({name:'stdio-test',version:'1.0.0'});
  try{
    await client.connect(new StdioClientTransport({command:process.execPath,args:['examples/mcp-stdio.ts']}));
    assert.deepEqual((await client.listTools()).tools.map(t=>t.name),['booking.listSlots']);
    assert.equal(parse(await client.callTool({name:'booking.listSlots',arguments:{input:{date:'2026-12-18'}}})).ok,true);
  }finally{await client.close()}
});
test('A2A actual HTTP transport authenticates discovery and denies write',async()=>{
  const f=fixture(),s=await a2a(f,'reader');
  try{
    assert.equal((await fetch(s.url+'/.well-known/agent-card.json')).status,401);
    const r=await fetch(s.url+'/.well-known/agent-card.json',{headers:{Authorization:'Bearer '+s.token,'A2A-Version':'1.0'}});
    assert.equal(r.status,200);
    assert.deepEqual((await r.json()).skills.map((x:{id:string})=>x.id),['booking.listSlots']);
    assert.equal((await s.call({capability:'booking.listSlots',input:{date:'2026-12-18'}})).ok,true);
    assert.deepEqual(await s.call({capability:'booking.reserveSlot',input:{slotId:'t1-slot-1'},idempotencyKey:'x'}),{ok:false,error:'denied'});
    assert.equal(f.count,0);
  }finally{await s.close()}
});
test('MCP and A2A SDKs share protected write and cross-protocol deduplication',async()=>{
  const f=fixture(),m=await mcp(f,'writer'),a=await a2a(f,'writer');
  const input={slotId:'t1-slot-1'},cap='booking.reserveSlot',key='wire-test';
  try{
    const request={capability:cap,input,idempotencyKey:key};
    assert.deepEqual(await a.call(request),{ok:false,error:'approval_required'});
    f.approvals.issue('demo-only',approvalBinding(f.principal,cap,input,key));
    const r=await m.client.callTool({name:cap,arguments:{input,idempotencyKey:key,approval:'demo-only'}});
    assert.deepEqual(parse(r),{ok:true,result:{bookingId:'booking-1'}});
    assert.deepEqual(await a.call(request),{ok:true,result:{bookingId:'booking-1'},replayed:true});
    assert.equal(f.count,1);
    assert.doesNotMatch(JSON.stringify(f.audit.events),/demo-only|Bearer/);
  }finally{await m.close();await a.close()}
});
