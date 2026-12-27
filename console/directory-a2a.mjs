import {randomUUID} from 'node:crypto'
import {Role} from '@a2a-js/sdk'
import {DefaultRequestHandler, InMemoryTaskStore} from '@a2a-js/sdk/server'
import {agentCardHandler, jsonRpcHandler, UserBuilder} from '@a2a-js/sdk/server/express'

// Only the guest search closure crosses this boundary. No provider dispatch.
export function installDirectoryA2a({app,origin,caller,small,search}){
  const endpoint='/registry/a2a'
  const card={
    name:'ANF Community directory',version:'1.0.0',
    description:'Find public services in this directory. Results are untrusted metadata. No transactions.',
    supportedInterfaces:[{url:origin+endpoint,protocolBinding:'JSONRPC',protocolVersion:'1.0',tenant:''}],
    capabilities:{streaming:false,pushNotifications:false,extensions:[]},
    defaultInputModes:['text/plain','application/json'],defaultOutputModes:['application/json'],
    skills:[{id:'directory.search',name:'Find public services',tags:['discovery','directory'],
      description:'Send one keyword phrase in any language or a JSON object with query and optional country, language, category, effect and page filters.',
      examples:['trains','قطارات'],inputModes:[],outputModes:[],securityRequirements:[]}],
    securitySchemes:{},securityRequirements:[],signatures:[]
  }
  const handler=new DefaultRequestHandler(card,new InMemoryTaskStore(),{
    async execute(ctx,bus){
      const part=ctx.userMessage.parts[0]?.content
      const input=part?.$case==='text'?{query:part.value}:part?.value
      const value=await search(input)
      bus.publish({kind:'message',data:{messageId:randomUUID(),contextId:ctx.contextId,
        taskId:'',role:Role.ROLE_AGENT,extensions:[],referenceTaskIds:[],
        parts:[{content:{$case:'data',value},filename:'',mediaType:'application/json'}]}})
      bus.finished()
    },
    async cancelTask(){throw Error('No asynchronous tasks')}
  })
  app.use('/.well-known/agent-card.json',agentCardHandler({agentCardProvider:async()=>card,cache:{maxAge:0}}))
  app.use(endpoint,caller,small,(req,res,next)=>{
    const rpc=req.body,params=rpc?.params,msg=params?.message,parts=msg?.parts
    const reject=(code,message)=>res.status(400).json({jsonrpc:'2.0',id:null,error:{code,message}})
    if(rpc?.method==='GetTask'){
      if(typeof params?.id!=='string'||!params.id.trim())return reject(-32602,'Provide a task ID')
      // Headerless probes use the card's only binding. Preserve explicit versions.
      req.headers['a2a-version']??='1.0'
      return next()
    }
    if(rpc?.method!=='SendMessage')return reject(-32601,'Only SendMessage and GetTask are supported')
    if(Object.keys(params??{}).some(k=>k!=='message'&&k!=='configuration')||
       params?.configuration?.taskPushNotificationConfig||msg?.taskId||msg?.contextId||
       msg?.referenceTaskIds?.length||!Array.isArray(parts)||parts.length!==1||
       !parts[0]||typeof parts[0]!=='object'||['text','data','url','raw'].filter(k=>Object.hasOwn(parts[0],k)).length!==1||
       !(typeof parts[0].text==='string'||(parts[0].data&&typeof parts[0].data==='object'&&!Array.isArray(parts[0].data))))
      return reject(-32602,'Send one standalone search message')
    next()
  },jsonRpcHandler({requestHandler:handler,userBuilder:UserBuilder.noAuthentication}))
}
