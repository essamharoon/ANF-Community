import {mime,type View} from '../ui.ts';
import {ListResourcesRequestSchema,ReadResourceRequestSchema} from '@modelcontextprotocol/sdk/types.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { run } from '../core.ts';
type Runtime = ReturnType<typeof run>;

/** A session-bound MCP server. Credential is injected by the trusted host,
 * never taken from tool arguments. Production remote auth is not implemented. */
export function createMcpServer(runtime: Runtime, credential: string, views:ReadonlyMap<string,View>=new Map(),serverName='anf') {
  const server = new Server({name:serverName,version:'1.0.0-rc.3'}, {capabilities:{tools:{},resources:{}}});
  async function visible(){
    return (await runtime.discover(credential)).flatMap(c=>{
      const view=views.get(c.id);
      return view?[view]:[];
    });
  }
  server.setRequestHandler(ListResourcesRequestSchema,async()=>({
    resources:(await visible()).map(v=>({name:v.spec.resource,uri:v.spec.resource,mimeType:mime}))
  }));
  server.setRequestHandler(ReadResourceRequestSchema,async({params})=>{
    const view=(await visible()).find(v=>v.spec.resource===params.uri);
    if(!view)throw Error('Resource unavailable');
    return {contents:[{uri:params.uri,mimeType:mime,text:view.html}]};
  });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: (await runtime.discover(credential)).map(cap => ({
      ...(views.has(cap.id)?{_meta:{ui:{resourceUri:views.get(cap.id)!.spec.resource}}}:{}),
      name: cap.id, description: cap.description,
      annotations:{readOnlyHint:cap.effect==='read',destructiveHint:cap.effect==='write'},
      inputSchema: {
        type:'object' as const,
        properties: {
          input:{type:'object',properties:{...Object.fromEntries(Object.entries(cap.fields).map(([k,v])=>[k,{type:'string',...(v==='date'?{format:'date'}:{})}])),...(cap.bodySchema?{body:cap.bodySchema}:{})},required:[...Object.keys(cap.fields),...(cap.bodySchema?['body']:[])],additionalProperties:false},
          ...(cap.effect==='write'?{idempotencyKey:{type:'string'},approval:{type:'string',description:'Synthetic demo approval only'}}:{})
        },
        required:cap.effect==='write'?['input','idempotencyKey']:['input'],
        additionalProperties:false
      }
    }))
  }));
  server.setRequestHandler(CallToolRequestSchema, async ({params}) => {
    const args=params.arguments??{};
    const outcome=await runtime.invoke({
      capability:params.name,input:args.input,credential,
      approval:typeof args.approval==='string'?args.approval:undefined,
      idempotencyKey:typeof args.idempotencyKey==='string'?args.idempotencyKey:undefined
    });
    return {structuredContent:{...outcome},content:[{type:'text' as const,text:JSON.stringify(outcome)}],isError:!outcome.ok};
  });
  return server;
}
