import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {JwtIdentity} from '../src/jwt-identity.ts';
import {approvalBinding} from '../src/core.ts';
import {openBookings} from './durable.ts';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcpServer} from '../src/protocols/mcp.ts';
import {startA2aServer} from '../src/protocols/a2a.ts';
import {ClientFactory} from '@a2a-js/sdk/client';
import {Role} from '@a2a-js/sdk';
import {randomUUID} from 'node:crypto';

export async function journey(){
  const keys=await generateKeyPair('ES256',{extractable:true});
  const issuer='https://local-issuer.example.test',audience='anf-bookings';
  const jwt=new JwtIdentity({issuer,audience,jwks:{keys:[{...await exportJWK(keys.publicKey),kid:'alpha'}]}});
  const p={agentId:'agent',tenantId:'tenant',userId:'user',scopes:['booking:read','booking:write','sandbox:pay','booking:negotiate','reputation:read','memory:read','memory:write','sandbox:read']};
  const token=await new SignJWT({tenant_id:p.tenantId,scope:p.scopes.join(' ')}).setSubject(p.agentId).setIssuer(issuer).setAudience(audience).setProtectedHeader({alg:'ES256',typ:'at+jwt',kid:'alpha'}).setIssuedAt().setExpirationTime('5m').sign(keys.privateKey);
  const dir=mkdtempSync(join(tmpdir(),'anf-journey-')),file=join(dir,'app.db');
  let app=openBookings(file,jwt);
  try{
    app.grants.delegate(p,Date.now()+120000);
    const mcp=createMcpServer(app.runtime,token),client=new Client({name:'journey',version:'1.0.0'});
    const [a,b]=InMemoryTransport.createLinkedPair();
    const capability='appointments.reserve',input={slot:'morning',amount:'8000',offerId:''},idempotencyKey='first';
    let bookingId:string;
    try{
      await mcp.connect(a);await client.connect(b);
      assert.equal((await client.listTools()).tools.length,8);
      const call=async(name:string,args:Record<string,unknown>)=>{
        const result=await client.callTool({name,arguments:args});
        const part=(result.content as {text:string}[])[0];return JSON.parse(part.text);
      };
      const preference={name:'time',value:'morning'};
      const prefApproval=app.grants.approve(approvalBinding(p,'memory.remember',preference,'pref'));
      assert.equal((await call('memory.remember',{input:preference,idempotencyKey:'pref',approval:prefApproval})).result.saved,true);
      const offer=await call('appointments.quote',{input:{slot:'morning',bid:'7000'},idempotencyKey:'offer-1'});
      assert.equal(offer.result.decision,'counter');assert.equal(offer.result.amount,8000);input.offerId=offer.result.offerId;
      const approval=app.grants.approve(approvalBinding(p,capability,input,idempotencyKey));
      const booking=await call(capability,{input,idempotencyKey,approval});
      assert.equal(booking.result.booked,true);bookingId=booking.result.id;
    }finally{await client.close();await mcp.close()}
    app.close();app=openBookings(file,jwt);
    const server=await startA2aServer(app.runtime,token);
    try{
      const peer=await new ClientFactory().createFromAgentCard(server.card);
      const send=async(value:unknown)=>{
        const r=await peer.sendMessage({tenant:'',metadata:{},configuration:undefined,message:{messageId:randomUUID(),role:Role.ROLE_USER,taskId:'',contextId:'',extensions:[],referenceTaskIds:[],metadata:undefined,parts:[{content:{$case:'data',value},metadata:undefined,mediaType:'application/json',filename:''}]}},{serviceParameters:{Authorization:'Bearer '+server.token}});
        assert.ok('parts' in r);const data=r.parts[0].content;assert.ok(data?.$case==='data');return data.value;
      };
      const replay=await send({capability,input,idempotencyKey});
      assert.equal(replay.replayed,true);assert.equal(replay.result.id,bookingId);
      const status=await send({capability:'appointments.status',input:{}});
      assert.equal(status.result.lastBooking,bookingId);assert.equal(status.result.successful,1);assert.equal(status.result.bookings.length,1);
      assert.deepEqual((await send({capability:'appointments.availability',input:{}})).result.slots,['afternoon']);
      const reputation=(await send({capability:'reputation.summary',input:{}})).result;
      assert.equal(reputation.successful,1);assert.equal(reputation.eligible,1);assert.equal(reputation.completionPercent,null);
      assert.equal((await send({capability:'memory.recall',input:{name:'time'}})).result.value,'morning');
      assert.equal((await send({capability:'payments.status',input:{receipt:replay.result.receipt}})).result.state,'captured');
      app.grants.revoke(p.tenantId,p.agentId);
      assert.equal((await send({capability:'appointments.status',input:{}})).ok,false);
      const card=await fetch(server.url+'/.well-known/agent-card.json',{headers:{Authorization:'Bearer '+server.token,'A2A-Version':'1.0'}});
      assert.deepEqual((await card.json()).skills??[],[]);
      const events=app.store.auditEvents();
      assert.doesNotMatch(JSON.stringify(events),/Bearer|morning|eyJ/);
      return {reputation,bookings:status.result.bookings.length,amount:replay.result.amount,replayed:true,revoked:true,auditEvents:events.length};
    }finally{await server.close()}
  }finally{app.close();rmSync(dir,{recursive:true,force:true})}
}
if(import.meta.main)console.log(await journey());
