import test from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {randomUUID} from 'node:crypto';

test('CLI probe exposes one read-only MCP tool over stdio with fresh receipts', {timeout:15000},async()=>{
 const client=new Client({name:'probe-test',version:'1'});
 try{
  await client.connect(new StdioClientTransport({command:process.execPath,args:['src/cli.ts','probe']}));
  assert.deepEqual((await client.listTools()).tools.map(t=>t.name),['anf.echo']);
  const challenge=randomUUID();
  async function check(){
   const reply=await client.callTool({name:'anf.echo',arguments:{input:{challenge}}});
   const result=JSON.parse((reply.content as {text:string}[])[0].text).result;
   assert.equal(result.challenge,challenge);assert.match(result.receipt,/^[a-f0-9-]{36}$/);
   return result.receipt;
  }
  assert.notEqual(await check(),await check());
  assert.equal((await client.callTool({name:'anf.write',arguments:{input:{}}})).isError,true);
 }finally{await client.close()}
});
