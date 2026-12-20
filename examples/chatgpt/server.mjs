import express from 'express'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {Server} from '@modelcontextprotocol/sdk/server/index.js'
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {CallToolRequestSchema,ListToolsRequestSchema,ListResourcesRequestSchema,ReadResourceRequestSchema} from '@modelcontextprotocol/sdk/types.js'
import {z} from 'zod'
import {sandbox,query} from './rooms.mjs'
import example from './call.json' with {type:'json'}

const file=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const widget=file('widget.html')
const uri='ui://anf/rooms-v1.html'
const resource={uri,name:'Riyadh meeting rooms',mimeType:'text/html;profile=mcp-app'}
const tool={name:'find_rooms',description:'Find one-hour meeting rooms in Riyadh on 2027-01-12. Times are local. No reservations.',
  annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false,idempotentHint:true},
  inputSchema:z.toJSONSchema(query),_meta:{ui:{resourceUri:uri},'openai/outputTemplate':uri}}
function mcp(execute){
  const server=new Server({name:'anf-rooms',version:'1.0.0'},{capabilities:{tools:{},resources:{}}})
  server.setRequestHandler(ListToolsRequestSchema,async()=>({tools:[tool]}))
  server.setRequestHandler(ListResourcesRequestSchema,async()=>({resources:[resource]}))
  server.setRequestHandler(ReadResourceRequestSchema,async({params})=>{
    if(params.uri!==uri)throw Error('Resource unavailable')
    return {contents:[{...resource,text:widget,_meta:{ui:{prefersBorder:true,csp:{connectDomains:[],resourceDomains:[]}}}}]}
  })
  server.setRequestHandler(CallToolRequestSchema,async({params})=>{
    try {
      const outcome=await execute({name:params.name,arguments:params.arguments})
      if(outcome.ok)return {structuredContent:outcome.result,content:[{type:'text',text:JSON.stringify(outcome.result)}]}
    }catch{/* Do not return raw errors or arguments to the host. */}
    return {isError:true,content:[{type:'text',text:'Room search unavailable for this request.'}]}
  })
  return server
}

export async function connect(base){
  const client=new Client({name:'anf-local-preview',version:'1.0.0'})
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',base)))
  return client
}

export function start(port=4177){
  const execute=sandbox()
  const app=express()
  app.disable('x-powered-by')
  app.use((req,res,next)=>{
    const host='127.0.0.1:'+req.socket.localPort
    res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'})
    if(req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host))return res.sendStatus(403)
    next()
  })
  app.use(express.json({limit:'16kb'}))
  app.post('/mcp',async(req,res)=>{
    const server=mcp(execute)
    const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true})
    res.on('close',()=>void server.close())
    await server.connect(transport)
    await transport.handleRequest(req,res,req.body)
  })
  app.all('/mcp',(_req,res)=>res.set('Allow','POST').sendStatus(405))
  app.get('/',(_req,res)=>res.set('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-src 'self'; connect-src 'self'; base-uri 'none'").type('html').send(file('preview.html')))
  app.get('/call.json',(_req,res)=>res.json(example))
  app.post('/preview',async(req,res)=>{
    if(!req.is('application/json'))return res.sendStatus(415)
    const args=query.safeParse(req.body)
    if(!args.success)return res.sendStatus(400)
    const client=await connect('http://127.0.0.1:'+req.socket.localPort)
    try{
      const {tools}=await client.listTools()
      const view=tools.find(t=>t.name===example.name)?._meta?.ui?.resourceUri
      if(view!==uri)return res.sendStatus(502)
      const result=await client.callTool({name:example.name,arguments:args.data})
      if(result.isError)return res.sendStatus(403)
      const {contents}=await client.readResource({uri:view})
      res.json({html:contents[0].text,result})
    }finally{await client.close()}
  })
  app.use((_err,_req,res,_next)=>{if(!res.headersSent)res.sendStatus(400)})
  return app.listen(port,'127.0.0.1')
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  start().on('listening',()=>console.log('ANF room demo at http://127.0.0.1:4177/ · MCP at /mcp'))
}
