import express from 'express';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { Role, type AgentCard } from '@a2a-js/sdk';
import { DefaultRequestHandler, InMemoryTaskStore, type AgentExecutor } from '@a2a-js/sdk/server';
import { jsonRpcHandler, agentCardHandler, UserBuilder } from '@a2a-js/sdk/server/express';
import type { run } from '../core.ts';
type Runtime=ReturnType<typeof run>;

/** Loopback-only, session-bound A2A 1.0 JSON-RPC spike. The host supplies the
 * synthetic identity; a randomly generated bearer protects the loopback session.
 * No public deployment, task continuations or external OIDC yet. */
export type AgentSession={url:string,card:AgentCard,token:string,close:()=>Promise<void>};
export async function startA2aServer(runtime:Runtime, credential:string):Promise<AgentSession> {
  const app=express();
  const token=randomBytes(32).toString('hex');
  const authHeader='Bearer '+token;
  app.use((req,res,next)=>{
    res.setHeader('Cache-Control','no-store');
    const header=req.get('authorization');
    if (!header || Buffer.byteLength(header)!==Buffer.byteLength(authHeader) ||
        !timingSafeEqual(Buffer.from(header),Buffer.from(authHeader))) {
      res.status(401).json({error:'unauthenticated'});return;
    }
    next();
  });
  app.use(express.json({limit:'32kb'}));
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  const security={schemes:{bearer:{list:[]}}};
  const card:AgentCard={
    name:'ANF session-bound agent',description:'Local structured capability invocation',version:'1.0.0-rc.4',
    supportedInterfaces:[{url:url+'/a2a',protocolBinding:'JSONRPC',protocolVersion:'1.0',tenant:''}],
    provider:undefined,capabilities:{streaming:false,pushNotifications:false,extensions:[]},
    securitySchemes:{bearer:{scheme:{$case:'httpAuthSecurityScheme',value:{description:'Local session token',scheme:'Bearer',bearerFormat:'opaque'}}}},
    securityRequirements:[security],defaultInputModes:['application/json'],defaultOutputModes:['application/json'],
    skills:(await runtime.discover(credential)).map(cap=>({id:cap.id,name:cap.id,description:cap.description,tags:['anf'],examples:[],inputModes:['application/json'],outputModes:['application/json'],securityRequirements:[security]})),signatures:[]
  };
  const executor:AgentExecutor={
    async execute(ctx,bus){
      const part=ctx.userMessage.parts[0];
      const data=part?.content?.$case==='data'?part.content.value:null;
      const outcome= data && typeof data==='object' && typeof data.capability==='string'?
        await runtime.invoke({capability:data.capability,input:data.input,credential,
          idempotencyKey:typeof data.idempotencyKey==='string'?data.idempotencyKey:undefined,
          approval:typeof data.approval==='string'?data.approval:undefined}):{ok:false,error:'invalid_input'};
      bus.publish({kind:'message',data:{messageId:randomUUID(),contextId:ctx.contextId,taskId:'',role:Role.ROLE_AGENT,
        parts:[{content:{$case:'data',value:outcome},metadata:undefined,filename:'',mediaType:'application/json'}],
        metadata:undefined,extensions:[],referenceTaskIds:[]}});
      bus.finished();
    },
    async cancelTask(){throw Error('Task cancellation unsupported')}
  };
  const handler=new DefaultRequestHandler(card,new InMemoryTaskStore(),executor);
  app.use('/.well-known/agent-card.json',agentCardHandler({agentCardProvider:async()=>{const permitted=new Set((await runtime.discover(credential)).map(c=>c.id));return {...card,skills:card.skills.filter(s=>permitted.has(s.id))}},cache:{maxAge:0}}));
  app.post('/a2a',(req,res,next)=>{
    if(req.body?.method!=='SendMessage'||req.body?.params?.message?.taskId||req.body?.params?.message?.contextId||req.body?.params?.message?.referenceTaskIds?.length||req.body?.params?.configuration?.taskPushNotificationConfig||req.body?.params?.tenant){
      res.status(400).json({jsonrpc:'2.0',id:req.body?.id??null,error:{code:-32602,message:'Only standalone SendMessage supported'}});return;
    }
    next();
  });
  app.use('/a2a',jsonRpcHandler({requestHandler:handler,userBuilder:UserBuilder.noAuthentication}));
  return {url,card,token,close:()=>new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()))};
}
