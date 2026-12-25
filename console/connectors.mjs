import {outbound} from './outbound.mjs'
export {publicAddress} from './outbound.mjs'
import {createHash} from 'node:crypto'
import {defineService,setPermissions} from '../src/core.ts'

import {inspectOpenApi} from '../src/openapi.ts'
import {applyDesign,relatedRead} from './public/views.js'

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
export const publicJSON=(url,active)=>sendJSON(url,{active})
export async function sendJSON(url,{headers={},method='GET',body,form,onDenied,active=()=>true}={}){
  check(url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&!url.hash)
  const payload=form?Buffer.from(form.toString()):body===undefined?null:Buffer.from(JSON.stringify(body))
  const res=await outbound(url,AbortSignal.timeout(9000),{method,payload,active,
    headers:{...headers,...(payload?{'Content-Type':form?'application/x-www-form-urlencoded':'application/json','Content-Length':payload.length}:{}),
      Accept:'application/json','User-Agent':'ANF-Public-Reader/1'}})
  return new Promise((resolve,reject)=>{
    const chunks=[]
    let size=0
    res.on('error',reject)
    if(method!=='GET'&&res.statusCode===204){
      res.resume()
      resolve({status:204})
      return
    }
    if(res.statusCode===401||res.statusCode===403)onDenied?.()
    if(!(res.statusCode===200||['POST','PUT'].includes(method)&&res.statusCode===201)||!/^application\/(?:[\w.-]+\+)?json\s*(?:;|$)/i.test(res.headers['content-type']||'')||
        !['identity',undefined].includes(res.headers['content-encoding'])||Number(res.headers['content-length'])>524288){
      res.destroy(Error('Unexpected response'));return
    }
    res.on('data',buf=>{size+=buf.length;if(size>524288)res.destroy(Error('Response too large'));else chunks.push(buf)})
    res.on('end',()=>{try{resolve(JSON.parse(Buffer.concat(chunks).toString()))}catch(e){reject(e)}})
  })
}
// An empty OpenAPI alternative permits anonymous access. A provider naming
// convention can only offer a review, never authorize an anonymous read.
function reviewHint(spec,auth){
  if(!Array.isArray(auth)||!auth.every(x=>x&&typeof x==='object'&&!Array.isArray(x)))return
  if(auth.some(x=>!Object.keys(x).length))return 'OpenAPI lists an anonymous alternative.'
  if(auth.length!==1||Object.keys(auth[0]).length!==1)return
  const [key]=Object.keys(auth[0]),scheme=spec.components?.securitySchemes?.[key]
  if(identifier(key)&&/^optional[-_]?(auth(entication)?|bearer(token)?)$/i.test(key)&&
    Array.isArray(auth[0][key])&&!auth[0][key].length&&scheme?.type==='http'&&scheme.scheme?.toLowerCase()==='bearer')
    return 'The API declares bearer authentication ('+key+'). Its name suggests optional access. Verify anonymous use with the provider.'
}
function scalar(schema){
  const choices=schema?.anyOf??schema?.oneOf
  const types=Array.isArray(choices)?choices.map(x=>x?.type):schema?.type
  return Array.isArray(types)&&types.length===2&&types.includes('null')?types.find(t=>t!=='null'):schema?.type
}
export function describe(spec,row,studio=false){
  const path=row.path,g=spec.paths[path],op=g.get
  if(row.method!=='GET')return {blocked:'Only GET is supported'}
  const auth=Object.hasOwn(op,'security')?op.security:spec.security
  const review=studio&&reviewHint(spec,auth)
  if(!review&&auth!==undefined&&(!Array.isArray(auth)||auth.length))return {blocked:'Requires security review',reason:'Authentication is declared. Use Workflows if available or ask the provider for a documented public read.'}
  const reason=g.$ref||op.$ref?'Resolve the route reference into an inline operation.':
    op.requestBody?'Use a GET without a request body.':op.callbacks?'Choose a read without callbacks.':
    op.servers||g.servers?'Use a route that inherits the approved base URL.':op.deprecated?'Choose the current replacement for this deprecated operation.':''
  if(reason)return {blocked:'Custom route or request',reason}
  const parts=path==='/'?[]:path.slice(1).replace(/\/$/,'').split('/')
  const params=[]
  for(const s of parts){
    if(segment(s))continue
    if(!s.startsWith('{')||!s.endsWith('}')||!identifier(s.slice(1,-1)))return {blocked:'Unsupported path'}
    params.push(s.slice(1,-1))
  }
  const args=[],omitted=[],names=new Set()
  for(const list of [g.parameters,op.parameters]){
    if(list===undefined)continue
    if(!Array.isArray(list)||list.length>(studio?100:12))return {blocked:'Check parameters',reason:'Provide a parameter list with at most 100 entries per level.'}
    for(const p of list){
      const invalid=p?.$ref?'Resolve the parameter reference inline.':
        !identifier(p?.name)?'Use simple named parameters starting with a letter.':
        names.has(p.name)?'Give the duplicate parameter '+p.name+' a unique name.':
        !['query','path'].includes(p.in)?'Use a query or path input for '+p.name+'. Use Workflows for supported credentials.':
        p.required!==undefined&&typeof p.required!=='boolean'?'Set required to true or false for '+p.name+'.':
        p.in==='path'&&(!params.includes(p.name)||p.required!==true)?'Mark '+p.name+' as required and match its path placeholder.':''
      if(invalid)return {blocked:'Unsupported parameters',reason:invalid}
      names.add(p.name)
      const type=studio?scalar(p.schema):p.schema?.type
      if(sensitive.test(p.name)||/^(url|uri|redirect|callback|destination|proxy|endpoint|host|target)$/i.test(p.name)||p.content||
          !['string','integer','boolean','number'].includes(type)){
        if(studio&&p.in==='query'&&!p.required){omitted.push(p.name);continue}
        return {blocked:'Unsupported parameters',reason:'Parameter '+p.name+' requires a public scalar value. Remove sensitive, routing or complex inputs from the public API.'}
      }
      args.push({name:p.name,in:p.in,type,required:p.required===true})
    }
  }
  const missing=params.find(k=>!args.some(a=>a.name===k&&a.in==='path'))
  if(missing)return {blocked:'Check path fields',reason:'Declare a required path parameter for '+missing+'.'}
  if((studio?args.filter(a=>a.required):args).length>12)return {blocked:'Too many required inputs',reason:'Provide a read with at most 12 required inputs.'}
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
  // Suggest a collection only for a single unambiguous array of objects.
  const arrays=studio&&top?.type==='object'?Object.entries(top.properties||{}).filter(([key,value])=>
    identifier(key)&&!sensitive.test(key)&&resolve(value)?.type==='array'&&resolve(resolve(value).items)?.properties):[]
  const collection=arrays.length===1?arrays[0][0]:undefined
  const props=collection?resolve(resolve(arrays[0][1]).items).properties:data?.properties
  if(props&&typeof props==='object'&&!Array.isArray(props)){
    for(const key in props){
      if(suggestions.length>=16)break
      if(identifier(key)&&!sensitive.test(key)&&['string','integer','boolean','number'].includes(scalar(resolve(props[key]))))suggestions.push(key)
    }
  }
  return {args,suggestions,...(collection?{collection}:{}),...(review?{review}:{}),...(omitted.length?{omitted}:{})}
}
export function prepareDraft(spec,data){
  data.rows=data.rows.map(r=>({...r,...describe(spec,r,true)}))
  try{data.base=baseURL(spec.servers?.[0]?.url)}catch{data.base=''}
  check(Buffer.byteLength(JSON.stringify(data))<3500000,'Operation inventory too large')
  data.eligible=data.rows.filter(r=>r.args&&!r.review).length
  data.reviewCount=data.rows.filter(r=>r.review).length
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
    check(!r.review||v.anonymous===true,'Confirm that anonymous access is permitted for this read.')
    const selected=v.optional===undefined?[]:v.optional
    check(Array.isArray(selected)&&selected.length<=12&&new Set(selected).size===selected.length&&
      selected.every(k=>r.args.some(a=>!a.required&&a.name===k)),'Select up to 12 supported inputs.')
    const args=r.args.filter(a=>a.required||selected.includes(a.name))
    check(args.length<=12,'Select at most 12 inputs including required fields.')
    const columns=[...v.columns]
    const relation=relatedRead(v),extra={}
    if(relation){
      check(!(v.prices&&v.related),'Choose one related operation.')
      const {path,source,root,fields,output}=relation
      const lookup=draft.rows.find(x=>x.path===path&&x.method==='GET')
      const required=lookup?.args?.filter(a=>a.required)
      check((v.related||v.prices).confirm===true&&lookup!==r&&required?.length===1&&
        (required[0].in==='path'||(!v.prices&&required[0].in==='query')),
        'Confirm a separate public GET with one required path or query input.')
      check(columns.includes(source)&&columns.length<8&&identifier(output)&&!sensitive.test(output)&&!columns.includes(output),
        'Select a visible source field and a new output name. Leave one of eight fields free.')
      check(Array.isArray(fields)&&fields.length>0&&fields.length<=8&&new Set(fields).size===fields.length&&
        [...fields,...(root===''?[]:[root])].every(k=>field(k)&&!sensitive.test(k)),
        'Choose 1–8 unique public related fields and check the collection path.')
      if(v.prices)extra.prices={path,source,root,amount:fields[0],currency:fields[1],args:required}
      else extra.related={path,source,root,fields,output,args:required}
      columns.push(output)
    }
    return {...(r.review||relation?{anonymous:true}:{}),...extra,path:r.path,name:v.name,label:v.label.trim(),args,root:v.root,columns,layout:v.layout,color:v.color}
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
// The same projected rows and approved reader are used by Test API and the gateways.
export async function readResult(data,app,op,reader){
  const lookup=relatedRead(op)
  if(!lookup)return projectResult(data,op)
  const result=projectResult(data,{...op,columns:op.columns.slice(0,-1)})
  result.presentation.columns=op.columns
  result.truncated ||= result.rows.length>5
  result.rows=result.rows.slice(0,5)
  const urls=result.rows.map(row=>{
    const id=row[lookup.source]
    check(typeof id==='string'&&id.trim()||Number.isSafeInteger(id),'Choose a visible string or integer ID for the related read.')
    return target(app,lookup,{[lookup.args[0].name]:String(id)}).href
  })
  const formatted=new Map()
  await Promise.all([...new Set(urls)].map(async url=>{
    const payload=await reader(new URL(url))
    const items=lookup.root?pick(payload,lookup.root):payload
    check(Array.isArray(items)||items&&typeof items==='object','Check the related collection path.')
    const values=new Set()
    for(const item of Array.isArray(items)?items:[items]){
      const parts=lookup.fields.map(key=>pick(item,key))
      if(parts.some(x=>x==null||typeof x==='string'&&!x.trim()))continue
      check(parts.every(x=>['string','number','boolean'].includes(typeof x)),'Choose scalar related fields.')
      if(op.prices){
        check(/^\d{1,16}(?:\.\d{1,8})?$/.test(String(parts[0]))&&typeof parts[1]==='string'&&/^[a-z]{3}$/i.test(parts[1]),
          'Expected a decimal amount and a three-letter currency.')
        parts[1]=parts[1].toUpperCase()
      }
      values.add(parts.join(' '))
      if(values.size>8)break
    }
    const text=[...values].slice(0,8).join(', ')+(values.size>8?' …':'')
    formatted.set(url,text.length>500?text.slice(0,499)+'…':text)
  }))
  result.rows.forEach((row,i)=>{row[lookup.output]=formatted.get(urls[i])||'Unavailable'})
  return result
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
      const projected=await readResult(await reader(target(app,op,input)),app,op,reader)
      guard(projected.rows,ctx?.principal.agentId,'connector output')
      return applyDesign(projected,designs()[r.id])
    }}
    rules[r.name]={scopes:[r.scope]}
  }
  return {...setPermissions(defineService({id:app.service,capabilities}),rules),
    planDigest:createHash('sha256').update(JSON.stringify(app)).digest('hex')}
}

export {identifier,sensitive,field,check}
