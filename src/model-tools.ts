import {contentRisk} from './guardrails.ts'
import {createHash} from 'node:crypto'
import type {run} from './core.ts'

export const modelFormats=['openai','chat','anthropic','gemini'] as const
export type ModelFormat=typeof modelFormats[number]
type Client=Pick<ReturnType<typeof run>,'discover'|'invoke'>
type Items=Awaited<ReturnType<Client['discover']>>
type Row=Record<string,unknown>
function record(value:unknown):Row{
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Expected a tool call object')
  return value as Row
}
function text(v:unknown):string{
  if(typeof v!=='string'||!v.length||v.length>512||/[\u0000-\u001f]/.test(v))throw Error('Invalid tool identifier')
  return v
}
const safe=(k:string)=>/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(k)&&
  !/^(?:constructor|prototype)$/i.test(k)&&
  !/(?:credential|approval|idempotency[_-]?key|authorization|passw|secret|token|api[_-]?key|cookie|signature|session|private[_-]?key)/i.test(k)
function nameFor(id:string){
  const base=id.replace(/[^a-zA-Z0-9_]/g,'_').slice(0,46)
  return 'anf_'+base+'_'+createHash('sha256').update(id).digest('hex').slice(0,12)
}
// Feed this function only the current principal's discovery output. Never
// expose a write approval, identity, or opaque request body to the model.
export function modelToolCatalog(items:Items,format:ModelFormat,only?:readonly string[]){
  if(!modelFormats.includes(format))throw Error('Unknown model format')
  const bindings:{name:string;capability:string;fields:string[]}[]=[]
  const definitions:Row[]=[]
  const names=new Set<string>()
  for(const cap of items){
    if(only&&!only.includes(cap.id))continue
    const fields=Object.keys(cap.fields)
    if(cap.effect!=='read'||cap.bodySchema||fields.some(k=>!safe(k))||fields.length>64)continue
    if(bindings.length>=64)throw Error('Select at most 64 read tools')
    const name=nameFor(cap.id)
    if(names.has(name))throw Error('Duplicate model tool')
    names.add(name)
    const description=(cap.description||cap.id).slice(0,512)
    if(contentRisk(description))continue
    const parameters={type:'object',properties:Object.fromEntries(fields.map(k=>[k,{type:'string',...(cap.fields[k]==='date'?{description:'YYYY-MM-DD'}:{})}])),required:fields,additionalProperties:false}
    bindings.push({name,capability:cap.id,fields})
    if(format==='openai')definitions.push({type:'function',name,description,parameters,strict:true})
    if(format==='chat')definitions.push({type:'function',function:{name,description,parameters,strict:true}})
    if(format==='anthropic')definitions.push({name,description,input_schema:parameters})
    if(format==='gemini')definitions.push({name,description,...(fields.length?{parametersJsonSchema:parameters}:{})})
  }
  const tools=format==='gemini'&&definitions.length?[{functionDeclarations:definitions}]:definitions
  return {tools,bindings}
}
function decode(format:ModelFormat,call:unknown){
  const c=record(call)
  if(format==='gemini'){
    const f=record(c.functionCall)
    return {id:f.id===undefined?undefined:text(f.id),name:text(f.name),input:record(f.args===undefined?{}:f.args)}
  }
  if(format==='anthropic'&&c.type==='tool_use')return {id:text(c.id),name:text(c.name),input:record(c.input)}
  if((format==='openai'&&c.type==='function_call')||(format==='chat'&&c.type==='function')){
    const f=format==='chat'?record(c.function):c
    if(typeof f.arguments!=='string'||f.arguments.length>32768)throw Error('Invalid tool arguments')
    let input:unknown
    try{input=JSON.parse(f.arguments)}catch{throw Error('Invalid tool arguments')}
    return {id:text(format==='chat'?c.id:c.call_id),name:text(f.name),input:record(input)}
  }
  throw Error('Unexpected model message')
}
// A trusted server binds a short-lived tool set for a single principal.
// This module makes no requests to a model provider. Send only "tools" to it.
export async function bindModelTools(client:Client,credential:string,format:ModelFormat,only?:readonly string[]){
  const {tools,bindings}=modelToolCatalog(await client.discover(credential),format,only)
  const allowed=new Map(bindings.map(b=>[b.name,b] as const))
  async function execute(call:unknown){
    const {id,name,input}=decode(format,call)
    const bound=allowed.get(name)
    if(!bound)throw Error('Tool unavailable')
    if(Object.keys(input).length!==bound.fields.length||bound.fields.some(k=>!Object.hasOwn(input,k)||
      typeof input[k]!=='string'||!(input[k] as string).length||(input[k] as string).length>200))throw Error('Invalid tool arguments')
    if(contentRisk(input))throw Error('Untrusted tool input')
    const outcome=await client.invoke({credential,capability:bound.capability,input})
    if(outcome.ok&&contentRisk(outcome.result))throw Error('Untrusted tool output')
    const result=outcome.ok?{ok:true,result:outcome.result}:{ok:false,error:outcome.error}
    const content=JSON.stringify(result)
    if(Buffer.byteLength(content)>1024*1024)throw Error('Tool result too large')
    if(format==='openai')return {type:'function_call_output',call_id:id,output:content}
    if(format==='chat')return {role:'tool',tool_call_id:id,content}
    if(format==='anthropic')return {type:'tool_result',tool_use_id:id,content,is_error:!outcome.ok}
    return {functionResponse:{name,...(id?{id}:{}),response:result}}
  }
  return {tools,bindings:structuredClone(bindings),execute}
}
