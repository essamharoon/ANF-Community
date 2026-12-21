import {baseURL,describe,field,identifier,check,sensitive,target} from './connectors.mjs'
import {randomUUID} from 'node:crypto'

// Retain a small declarative subset. Never keep spec defaults, examples or credentials.
function scheme(doc,op){
  const list=Object.hasOwn(op,'security')?op.security:doc.security
  if(list===undefined||Array.isArray(list)&&!list.length)return 'none'
  check(Array.isArray(list)&&list.length===1&&list[0]&&typeof list[0]==='object'&&!Array.isArray(list[0]))
  const names=Object.keys(list[0])
  check(names.length===1&&identifier(names[0])&&Array.isArray(list[0][names[0]])&&!list[0][names[0]].length)
  const s=doc.components?.securitySchemes?.[names[0]]
  if(s?.type==='http'&&s.scheme?.toLowerCase()==='bearer')return 'bearer'
  if(s?.type==='apiKey'&&s.in==='header'&&s.name?.toLowerCase()==='x-api-key')return 'apiKey'
  throw Error('Unsupported security requirement')
}
const safe=k=>identifier(k)&&!sensitive.test(k)&&!/^(url|uri|redirect|callback|destination|proxy|endpoint|host|target|approval|idempotencykey)$/i.test(k)
function parameter(name,location,s,required){
  check(safe(name)&&['boolean','integer','number','string'].includes(s?.type)&&
    !s.$ref&&!s.oneOf&&!s.anyOf&&!s.allOf&&!s.pattern&&!s.readOnly&&!s.writeOnly&&!s.exclusiveMinimum&&!s.exclusiveMaximum&&
    (!s.format||['date','email','int32','int64','float','double','uuid'].includes(s.format)))
  const a={name,in:location,type:s.type,required:!!required}
  if(s.format)a.format=s.format
  if(s.enum!==undefined){
    check(Array.isArray(s.enum)&&s.enum.length&&s.enum.length<=40&&s.enum.every(v=>typeof v===(s.type==='integer'?'number':s.type)&&String(v).length<=120&&String(v).length))
    a.options=s.enum.map(String)
  }
  for(const k of ['minimum','maximum','minLength','maxLength']){
    if(s[k]!==undefined){check(Number.isFinite(s[k]));a[k]=s[k]}
  }
  return a
}
export function flowOperation(doc,row){
  try{
    const {path,method}=row
    if(!['GET','POST','PUT','DELETE'].includes(method))return
    const group=doc.paths[path],op=group[method.toLowerCase()],auth=scheme(doc,op)
    const {requestBody,...other}=op
    const responses={'200':op.responses?.['200']??(method!=='GET'?op.responses?.['201']:undefined)}
    const source={...group,get:{...other,security:[],responses}}
    const mapped=describe({paths:{[path]:source},components:doc.components},{path,method:'GET'})
    check(mapped.args&&!op.$ref)
    const params=[...(group.parameters||[]),...(op.parameters||[])]
    const args=params.map(p=>parameter(p.name,p.in,p.schema,p.required))
    let object
    if(method!=='GET')check(auth!=='none')
    if(method!=='GET'&&requestBody){
      check(auth!=='none'&&requestBody?.content?.['application/json']&&!requestBody.$ref)
      object=requestBody.content['application/json'].schema
      if(object?.$ref){
        const id=object.$ref.slice('#/components/schemas/'.length)
        check(object.$ref==='#/components/schemas/'+id&&identifier(id))
        object=doc.components?.schemas?.[id]
      }
      check(object?.type==='object'&&object.properties&&!object.oneOf&&!object.anyOf&&!object.allOf&&!object.$ref)
      const required=object.required??[]
      check(Array.isArray(required)&&required.every(x=>Object.hasOwn(object.properties,x)))
      for(const [name,s] of Object.entries(object.properties))args.push(parameter(name,'body',s,required.includes(name)))
    }else check(!requestBody)
    check(args.length<=12&&new Set(args.map(a=>a.name)).size===args.length)
    const noContent=method!=='GET'&&!responses['200']&&!!op.responses?.['204']
    const hints=describe({paths:{[path]:source},components:doc.components},{path,method:'GET'},true)
    return {auth,args,suggestions:noContent?['status']:hints.suggestions??mapped.suggestions,
      collection:hints.collection,noContent,noBody:method!=='GET'&&!requestBody}
  }catch{return undefined}
}
function caption(s){
  check(typeof s==='string'&&s.trim()&&s.length<=70&&!/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(s),'Provide a short label')
  return s.trim()
}
const validField=k=>field(k)&&!sensitive.test(k)
export function planFlow(draft,body){
  const base=baseURL(body.base)
  check(draft&&Array.isArray(body.steps)&&body.steps.length>0&&body.steps.length<=4&&body.confirm===true,'Review one to four steps')
  const steps=[],inputs=[]
  let auth='none'
  for(const [i,step] of body.steps.entries()){
    const row=draft.rows.find(r=>r.path===step.path&&r.method===step.method)
    check(row?.flow,'Choose a supported operation')
    const op=row.flow
    if(op.auth!=='none'){
      check(auth==='none'||auth===op.auth,'Use one authentication scheme per workflow')
      auth=op.auth
    }
    check(row.method==='GET'||i===body.steps.length-1,'A write must be the last step')
    const args=[]
    for(const a of op.args){
      const link=step.bindings?.find(b=>b.name===a.name)
      if(!link){check(!a.required,'Map every required input');continue}
      if(link.from==='form'){
        const key='s'+(i+1)+'_'+a.name
        inputs.push({...a,key,label:caption(link.label),step:i})
        args.push({...a,key})
      }else{
        check(Number.isInteger(link.from)&&steps[link.from]?.columns.includes(link.column),'Use a selected field from an earlier step')
        args.push({...a,from:link.from,column:link.column})
      }
    }
    const columns=step.columns
    check(Array.isArray(columns)&&columns.length&&columns.length<=8&&columns.every(validField)&&new Set(columns).size===columns.length,'Choose 1–8 unique, non-sensitive result fields')
    check(step.root===''||validField(step.root),'Check the collection path')
    steps.push({method:row.method,...(op.noBody?{noBody:true}:{}),...(op.noContent?{noContent:true}:{}),path:row.path,args,auth:op.auth,root:step.root,columns,label:caption(step.label),layout:'table',color:'#09694d'})
  }
  check(inputs.length<=20,'Use at most 20 form inputs')
  const write=steps.at(-1).method!=='GET'
  if(body.propose===true)check(write&&draft.id!=='sandbox'&&auth!=='none','Only authenticated writes support agent proposals')
  check(!write||!body.share,'Writes are for the workspace owner only')
  return {id:randomUUID(),draft:draft.id,title:caption(body.title),inputs,steps,base,auth,write,...(body.propose===true?{propose:true}:{}),share:body.share===true}
}
export function validateValue(a,x){
  check(typeof x==='string'&&x.trim()&&x.length<=160&&!/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(x)&&!x.includes('://'),'Invalid field value')
  if(a.options)check(a.options.includes(x),'Choose a listed value')
  if(a.type==='boolean'){check(['true','false'].includes(x));return x==='true'}
  if(a.type==='integer'||a.type==='number'){
    check(/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(x))
    const n=Number(x)
    check(Number.isFinite(n)&&(a.type!=='integer'||Number.isSafeInteger(n)&&/^-?\d+$/.test(x))&&n>=(a.minimum??-Infinity)&&n<=(a.maximum??Infinity),'Number outside allowed range')
    return n
  }
  check(x.length>=(a.minLength??0)&&x.length<=(a.maxLength??160))
  if(a.format==='date')check(/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x)
  if(a.format==='email')check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x))
  if(a.format==='uuid')check(/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x))
  return x
}
export function resolveStep(plan,op,input,results){
  const values={},body={}
  for(const a of op.args){
    const prior=results[a.from]
    if(!a.key)check(prior?.rows.length===1&&!prior.truncated,'A linked step must return exactly one record')
    const raw=a.key?input[a.key]:prior.rows[0][a.column]
    check(raw!==undefined&&raw!==null,'A mapped field is missing')
    const x=String(raw)
    const typed=validateValue(a,x)
    values[a.name]=x
    if(a.in==='body')body[a.name]=typed
  }
  const url=target(plan,op,values)
  return {url,body,values}
}

// This source exists only in the designer and never enters the network transport.
export const sandbox={id:'sandbox',base:'https://inventory.example.org',title:'Inventory · Local simulation',rows:[
  {method:'GET',path:'/products/{sku}',title:'Find a product',flow:{auth:'none',args:[
    {name:'sku',in:'path',type:'string',required:true,options:['BAG-10','MUG-20']}
  ],suggestions:['productId','name','stock']}},
  {method:'POST',path:'/reservations',title:'Reserve stock',flow:{auth:'none',args:[
    {name:'productId',in:'body',type:'string',required:true},
    {name:'quantity',in:'body',type:'integer',required:true,minimum:1,maximum:5}
  ],suggestions:['reference','quantity','status']}}
]}
