import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {serveLocalMcp} from '../src/protocols/http.ts';
import {fixture} from '../examples/booking.ts';

test('loopback streamable HTTP requires gateway token, filters discovery and denies forged writer',async()=>{
  const f=fixture(),token=randomBytes(32).toString('hex');
  const s=await serveLocalMcp(f.runtime,'reader',token);
  const c=new Client({name:'http-check',version:'1'});
  try{
    assert.equal((await fetch(s.url,{method:'POST'})).status,401);
    const headers={Authorization:'Bearer '+token};
    assert.equal((await fetch(s.url,{method:'POST',headers:{...headers,Origin:'https://example.invalid'}})).status,403);
    await c.connect(new StreamableHTTPClientTransport(new URL(s.url),{requestInit:{headers}}));
    assert.deepEqual((await c.listTools()).tools.map(t=>t.name),['booking.listSlots']);
    const read=await c.callTool({name:'booking.listSlots',arguments:{input:{date:'2026-12-18'}}});
    assert.equal(read.isError,false);
    const write=await c.callTool({name:'booking.reserveSlot',arguments:{credential:'writer',input:{slotId:'t1-slot-1'},idempotencyKey:'a'}});
    assert.equal(write.isError,true);assert.equal(f.count,0);
    assert.ok(f.audit.events.some(e=>e.outcome==='denied'));
  }finally{await c.close();await s.close()}
});
