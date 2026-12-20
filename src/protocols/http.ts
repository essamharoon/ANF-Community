import express from 'express';
import {once} from 'node:events';
import {timingSafeEqual} from 'node:crypto';
import type {AddressInfo} from 'node:net';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {createMcpServer} from './mcp.ts';
import type {run} from '../core.ts';

// Local federation demo. One independently authenticated gateway per host-bound identity.
export async function serveLocalMcp(runtime:ReturnType<typeof run>,credential:string,secret:string){
  if(!/^[a-f0-9]{64}$/.test(secret)) throw Error('Expected a random 32-byte hex token');
  const expected=Buffer.from('Bearer '+secret);
  const app=express();
  app.disable('x-powered-by');
  app.use((req,res,next)=>{
    if(req.headers.origin||!['127.0.0.1','localhost'].includes(req.hostname)){res.sendStatus(403);return}
    const actual=Buffer.from(req.headers.authorization??'');
    if(actual.length!==expected.length||!timingSafeEqual(actual,expected)){res.sendStatus(401);return}
    next();
  });
  app.post('/mcp',express.json({limit:'32kb'}),async(req,res)=>{
    const server=createMcpServer(runtime,credential);
    const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
    res.once('close',()=>{void server.close()});
    try{await server.connect(transport);await transport.handleRequest(req,res,req.body)}
    catch{if(!res.headersSent)res.sendStatus(500);else res.end()}
  });
  app.all('/mcp',(_,res)=>{res.set('Allow','POST').sendStatus(405)});
  const listener=app.listen(0,'127.0.0.1');await once(listener,'listening');
  const url='http://127.0.0.1:'+(listener.address() as AddressInfo).port+'/mcp';
  return {url,close:()=>new Promise<void>((resolve,reject)=>listener.close(e=>e?reject(e):resolve()))};
}
