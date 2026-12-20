import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ClientFactory } from '@a2a-js/sdk/client';
import { Role } from '@a2a-js/sdk';
import { fixture } from './booking.ts';
import { createMcpServer } from '../src/protocols/mcp.ts';
import { startA2aServer } from '../src/protocols/a2a.ts';
import { approvalBinding } from '../src/core.ts';
const f=fixture(),server=createMcpServer(f.runtime,'writer'),client=new Client({name:'demo-client',version:'1.0.0'});
const [a,b]=InMemoryTransport.createLinkedPair();
await server.connect(a);await client.connect(b);
const a2a=await startA2aServer(f.runtime,'writer');
try{
  const peer=await new ClientFactory().createFromAgentCard(a2a.card);
  const capability='booking.reserveSlot',input={slotId:'t1-slot-1'},idempotencyKey='protocol-demo';
  console.log('MCP handshake and tools:',(await client.listTools()).tools.map(x=>x.name));
  console.log('A2A agent card skills:',a2a.card.skills.map(x=>x.id));
  f.approvals.issue('local-demo-approval',approvalBinding(f.principal,capability,input,idempotencyKey));
  const result=await client.callTool({name:capability,arguments:{input,idempotencyKey,approval:'local-demo-approval'}});
  console.log('MCP write:',result.content);
  const reply=await peer.sendMessage({tenant:'',configuration:undefined,metadata:{},message:{messageId:randomUUID(),contextId:'',taskId:'',role:Role.ROLE_USER,metadata:undefined,extensions:[],referenceTaskIds:[],parts:[{content:{$case:'data',value:{capability,input,idempotencyKey}},metadata:undefined,mediaType:'application/json',filename:''}]}},{serviceParameters:{Authorization:'Bearer '+a2a.token}});
  console.log('A2A retry:', 'parts' in reply?reply.parts[0].content:reply);
  console.log('Bookings:',f.count);
}finally{await client.close();await server.close();await a2a.close()}
