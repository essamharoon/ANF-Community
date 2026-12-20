import {request} from 'node:https'
import {Resolver} from 'node:dns/promises'
import {isIPv4} from 'node:net'
import {createHash} from 'node:crypto'
import {defineService,setPermissions} from '../src/core.ts'

import {inspectOpenApi} from '../src/openapi.ts'
import {applyDesign} from './public/views.js'

export function inventory(doc) {
  if(!/^3[.][01][.]\d+$/.test(doc?.openapi)||!doc.paths||typeof doc.paths!=='object'||Array.isArray(doc.paths))throw Error('Expected an OpenAPI 3.0 or 3.1 JSON file')
  const rows=[]
  let supported=new Set()
  try{supported=new Set(inspectOpenApi(doc).operations.map(o=>o.method+' '+o.path))}catch{}
  for(const [path,group] of Object.entries(doc.paths)){
    if(!path.startsWith('/')||path.length>320||!group||typeof group!=='object')throw Error('Invalid API path')
    for(const method of ['get','post','put','patch','delete','head','options','trace']){
      if(!Object.hasOwn(group,method))continue
      const o=group[method]
      if(!o||typeof o!=='object'||rows.length>=3000)throw Error('Invalid or oversized operation list')
      rows.push({path,method:method.toUpperCase(),title:String(o.summary||o.operationId||method).slice(0,110),supported:supported.has(method+' '+path)})
    }
  }
  if(!rows.length)throw Error('No operations found')
  return {title:String(doc.info?.title||'Imported application').slice(0,70),version:String(doc.info?.version||doc.openapi).slice(0,45),rows}
}
const check=(v,message='Invalid connector configuration')=>{if(!v)throw Object.assign(Error(message),{safe:true})}
const segment=s=>typeof s==='string'&&/^[a-zA-Z0-9_~-][a-zA-Z0-9_.~-]{0,99}$/.test(s)
const identifier=s=>typeof s==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(s)&&!Object.hasOwn(Object.prototype,s)&&s!=='prototype'
const field=s=>typeof s==='string'&&s.length<128&&s.split('.').every(identifier)
const sensitive=/(?:passw|secret|token|cookie|authorization|api[_-]?key|credential|signature|privatekey|session)/i
export function baseURL(s){
  check(typeof s==='string'&&s.length<350&&/^https:\/\/[a-zA-Z0-9.-]+(\/[a-zA-Z0-9_~./-]*)?$/.test(s),'Use a public HTTPS base URL without credentials, port, query or fragment')
  const [host,...parts]=s.slice(8).replace(/\/$/,'').split('/')
  const name=host.toLowerCase()
  check(parts.every(segment)&&host.length<254&&host.split('.').every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(x))
    &&/\.[a-z]{2,63}$/.test(name)&&!/(^|\.)(anf\.eh4\.me|internal|localhost|local|test|lan|home|arpa|invalid|onion|example)$/.test(name),'Choose a public external API hostname and a fixed base path')
  return 'https://'+[name,...parts].join('/')
}
export function publicAddress(ip){
  if(!isIPv4(ip)||ip==='168.63.129.16')return false
  const [a,b,c]=ip.split('.').map(Number)
  return a>0&&a<224&&a!==10&&a!==127&&!(a===100&&b>=64&&b<=127)&&!(a===169&&b===254)&&
    !(a===172&&b>=16&&b<=31)&&!(a===192&&(b===168||b===0||b===88&&c===99))&&
    !(a===198&&(b===18||b===19||b===51&&c===100))&&!(a===203&&b===0&&c===113)
}
// Resolve each invocation independently. Connect to that exact public IPv4,
// retaining the approved hostname for both TLS certificate checks and Host.
export const publicJSON=(url,active)=>sendJSON(url,{active})
export async function sendJSON(url,{headers={},method='GET',body,active=()=>true}={}){
  check(url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&!url.hash)
  const payload=body===undefined?null:Buffer.from(JSON.stringify(body))
  const resolver=new Resolver({timeout:1600,tries:2})
  const signal=AbortSignal.timeout(9000)
  signal.addEventListener('abort',()=>resolver.cancel(),{once:true})
  const answers=await resolver.resolve4(url.hostname+'.')
  check(answers.length&&answers.every(publicAddress))
  signal.throwIfAborted()
  check(await active(),'Authorization changed')
  return new Promise((resolve,reject)=>{
    const req=request({method,hostname:answers[0],servername:url.hostname,agent:false,signal,maxHeaderSize:16384,
      path:url.pathname+url.search,headers:{...headers,...(payload?{'Content-Type':'application/json','Content-Length':payload.length}:{}),Host:url.hostname,Accept:'application/json','Accept-Encoding':'identity','User-Agent':'ANF-Public-Reader/1'}},res=>{
      const chunks=[]
      let size=0
      res.on('error',reject)
      if(!(res.statusCode===200||method==='POST'&&res.statusCode===201)||!/^application\/(?:[\w.-]+\+)?json\s*(?:;|$)/i.test(res.headers['content-type']||'')||
          !['identity',undefined].includes(res.headers['content-encoding'])||Number(res.headers['content-length'])>524288){
        res.destroy(Error('Unexpected response'));return
      }
      res.on('data',buf=>{size+=buf.length;if(size>524288)res.destroy(Error('Response too large'));else chunks.push(buf)})
      res.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString()))}catch(e){reject(e)}})
    })
    req.on('error',reject)
    req.end(payload)
  })
}
export function describe(spec,row){
  const path=row.path,g=spec.paths[path],op=g.get
  if(row.method!=='GET')return {blocked:'Only GET is supported'}
  const auth=Object.hasOwn(op,'security')?op.security:spec.security
  if(auth!==undefined&&(!Array.isArray(auth)||auth.length))return {blocked:'Requires security review'}
  if(g.$ref||op.$ref||op.requestBody||op.callbacks||op.servers||g.servers||op.deprecated)return {blocked:'Custom route or request'}
  const parts=path==='/'?[]:path.slice(1).replace(/\/$/,'').split('/')
  const params=[]
  for(const s of parts){
    if(segment(s))continue
    if(!s.startsWith('{')||!s.endsWith('}')||!identifier(s.slice(1,-1)))return {blocked:'Unsupported path'}
    params.push(s.slice(1,-1))
  }
  const args=[]
  for(const list of [g.parameters,op.parameters]){
    if(list===undefined)continue
    if(!Array.isArray(list)||list.length>12)return {blocked:'Check parameters'}
    for(const p of list){
      if(!identifier(p?.name)||sensitive.test(p.name)||/^(url|uri|redirect|callback|destination|proxy|endpoint|host|target)$/i.test(p.name)||!['query','path'].includes(p.in)||p.$ref||p.content||
          args.some(a=>a.name===p.name)||!['string','integer','boolean','number'].includes(p.schema?.type)||
          (p.in==='path'&&(!params.includes(p.name)||p.required!==true)))return {blocked:'Unsupported parameters'}
      args.push({name:p.name,in:p.in,type:p.schema.type,required:p.required===true})
    }
  }
  if(params.some(k=>!args.some(a=>a.name===k&&a.in==='path'))||args.length>12)return {blocked:'Check path fields'}
  const schema=op.responses?.['200']?.content?.['application/json']?.schema
  const resolve=obj=>{
    const ref=obj?.$ref
    if(!ref)return obj
    if(typeof ref!=='string'||!ref.startsWith('#/components/schemas/'))return
    const key=ref.slice('#/components/schemas/'.length)
    if(identifier(key))return spec.components?.schemas?.[key]
  }
  const top=resolve(schema)
  const data=top?.type==='array'?resolve(top.items):top
  const suggestions=[]
  const props=data?.properties
  if(props&&typeof props==='object'&&!Array.isArray(props)){
    for(const key in props){
      if(suggestions.length>=16)break
      if(identifier(key)&&!sensitive.test(key)&&['string','integer','boolean','number'].includes(resolve(props[key])?.type))suggestions.push(key)
    }
  }
  return {args,suggestions}
}
export function prepareDraft(spec,data){
  data.rows=data.rows.map(r=>({...r,...describe(spec,r)}))
  try{data.base=baseURL(spec.servers?.[0]?.url)}catch{data.base=''}
  check(Buffer.byteLength(JSON.stringify(data))<3500000,'Operation inventory too large')
  data.eligible=data.rows.filter(r=>r.args).length
}
export function proposal(draft,{base,service,ops},previous){
  check(draft&&Array.isArray(ops)&&ops.length<=12,'Choose up to 12 operations')
  if(!ops.length){check(previous,'Choose an operation');return null}
  check(typeof service==='string'&&/^[a-z][a-z0-9-]{1,35}$/.test(service)&&service!=='revel'&&(!previous||previous.service===service),'Use a unique lowercase application ID with 2–36 letters, digits or hyphens')
  const seen=new Set(),paths=new Set()
  const mapped=ops.map(v=>{
    const r=draft.rows.find(x=>x.path===v.path&&x.method==='GET')
    check(r?.args&&!paths.has(r.path),'Choose a supported GET operation only once')
    paths.add(r.path)
    check(identifier(v.name)&&/^[a-z][a-zA-Z0-9]{0,39}$/.test(v.name)&&!seen.has(v.name),'Use unique action IDs such as listProducts')
    seen.add(v.name)
    check(typeof v.label==='string'&&v.label.trim()&&v.label.length<=70&&!/[\x00-\x1f]/.test(v.label),'Provide a short display name')
    check(v.root===''||field(v.root)&&!sensitive.test(v.root),'Use a dotted property for the result collection or leave it blank')
    check(Array.isArray(v.columns)&&v.columns.length&&v.columns.length<=8&&v.columns.every(k=>field(k)&&!sensitive.test(k))&&new Set(v.columns).size===v.columns.length,'Choose 1–8 unique public fields, such as name and city.name')
    check(['cards','table'].includes(v.layout)&&typeof v.color==='string'&&/^#[0-9a-f]{6}$/i.test(v.color),'Choose a layout and color')
    const args=r.args.filter(a=>a.required||Array.isArray(v.optional)&&v.optional.includes(a.name))
    return {path:r.path,name:v.name,label:v.label.trim(),args,root:v.root,columns:v.columns,layout:v.layout,color:v.color}
  })
  return {id:draft.id,title:draft.title,base:baseURL(base),service,ops:mapped}
}
const pick=(obj,path)=>path.split('.').reduce((p,k)=>p&&typeof p==='object'&&Object.hasOwn(p,k)?p[k]:undefined,obj)
export function projectResult(data,op){
  const value=op.root?pick(data,op.root):data
  const list=Array.isArray(value)?value:[value]
  const rows=list.slice(0,50).map(item=>{
    check(item&&typeof item==='object'&&!Array.isArray(item))
    const out={}
    for(const col of op.columns){
      const x=pick(item,col)
      if(x===undefined||x===null)continue
      check(['string','number','boolean'].includes(typeof x))
      out[col]=typeof x==='string'?x.slice(0,500):x
    }
    check(Object.keys(out).length)
    return out
  })
  return {rows,truncated:list.length>50,presentation:{title:op.label,columns:op.columns,layout:op.layout,color:op.color}}
}
export function target(app,op,input){
  const query=new URLSearchParams()
  let path=op.path
  for(const a of op.args){
    const x=input[a.name]
    check(typeof x==='string'&&x.length<=160&&!/[\x00-\x1f]/.test(x)&&!x.includes('://'))
    if(a.type==='integer')check(/^-?\d{1,15}$/.test(x))
    if(a.type==='number')check(/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(x)&&Number.isFinite(Number(x)))
    if(a.type==='boolean')check(['true','false'].includes(x))
    if(a.in==='body')continue
    if(a.in==='query')query.set(a.name,x)
    else{
      check(segment(x))
      path=path.replaceAll('{'+a.name+'}',x)
    }
  }
  check(!path.includes('{')&&!path.includes('}'))
  const url=new URL(baseURL(app.base)+path)
  url.search=query.toString()
  return url
}
export function routesFor(app){
  return app.ops.map(op=>({id:app.service+'.'+op.name,name:op.name,title:op.label,scope:app.service+':'+op.name+':read',
    app:app.id,service:app.service,path:op.path,args:op.args,fields:Object.fromEntries(op.args.map(a=>[a.name,'string']))}))
}
export function compile(app,reader,designs=()=>({}),guard=()=>{}){
  const capabilities={},rules={}
  for(const [i,r] of routesFor(app).entries()){
    const op=app.ops[i]
    capabilities[r.name]={fields:r.fields,effect:'read',description:op.label,handler:async (input,ctx)=>{
      const projected=projectResult(await reader(target(app,op,input)),op)
      guard(projected.rows,ctx?.principal.agentId,'connector output')
      return applyDesign(projected,designs()[r.id])
    }}
    rules[r.name]={scopes:[r.scope]}
  }
  return {...setPermissions(defineService({id:app.service,capabilities}),rules),
    planDigest:createHash('sha256').update(JSON.stringify(app)).digest('hex')}
}

export {identifier,sensitive,field,check}
