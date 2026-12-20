import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair,exportJWK,SignJWT } from 'jose';
import { JwtIdentity } from '../src/jwt-identity.ts';
import { fixture } from '../examples/booking.ts';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer } from '../src/protocols/mcp.ts';
test('cryptographic access-token verification, issuer/audience/expiry and signature enforced',async()=>{
  const {publicKey,privateKey}=await generateKeyPair('ES256',{extractable:true});
  const config={issuer:'https://issuer.example.test',audience:'anf-test',jwks:{keys:[{...await exportJWK(publicKey),kid:'test'}]}};
  const identity=new JwtIdentity(config);
  async function token(issuer=config.issuer,aud=config.audience,exp='5m',key=privateKey){
    return new SignJWT({tenant_id:'tenant-1',scope:'booking:read booking:write',delegated_user_id:'unverified'}).setProtectedHeader({alg:'ES256',typ:'at+jwt',kid:'test'}).setIssuer(issuer).setAudience(aud).setSubject('signed-agent').setIssuedAt().setExpirationTime(exp).sign(key);
  }
  const valid=await token();
  assert.deepEqual(await identity.verify(valid),{agentId:'signed-agent',tenantId:'tenant-1',scopes:['booking:read','booking:write']});
  assert.equal(await identity.verify(await token('https://wrong.example.test')),null);
  assert.equal(await identity.verify(await token(config.issuer,'wrong')),null);
  assert.equal(await identity.verify(await token(config.issuer,config.audience,'-1m')),null);
  const wrong=await generateKeyPair('ES256');
  assert.equal(await identity.verify(await token(config.issuer,config.audience,'5m',wrong.privateKey)),null);
  const f=fixture({identity});
  const server=createMcpServer(f.runtime,valid),client=new Client({name:'jwt-client',version:'1.0.0'});
  const [a,b]=InMemoryTransport.createLinkedPair();
  try{
    await server.connect(a);await client.connect(b);
    assert.deepEqual((await client.listTools()).tools.map(t=>t.name),['booking.listSlots']);
    const result=await client.callTool({name:'booking.listSlots',arguments:{input:{date:'2026-12-18'}}});
    assert.equal(result.isError,false);
    const denied=await f.runtime.invoke({capability:'booking.reserveSlot',input:{slotId:'t1-slot-1'},credential:valid,idempotencyKey:'jwt'});
    assert.deepEqual(denied,{ok:false,error:'denied'});
  }finally{await client.close();await server.close()}
});
