// The MCP component receives a one-use review handle. The provider quote and
// bearer never reach the model or the component. Only zero-cost orders qualify.
import {randomBytes,createHash} from 'node:crypto'
import {run,approvalBinding} from '../src/core.ts'
import {check} from './connectors.mjs'

const nonce=()=>randomBytes(32).toString('base64url')
const hash=s=>createHash('sha256').update(s).digest('hex')
const fields={event:'string',tier:'string',quantity:'string',currency:'string'}
const scope='anf.book'
export const bookingActions={quote:'anf_quote_free',confirm:'anf_confirm_free'}
export const bookingTools=Object.entries(bookingActions).map(([kind,name])=>({
  name,description:kind==='quote'?'Review a free ticket selection':'Confirm the displayed free reservation once',
  annotations:{readOnlyHint:kind==='quote',destructiveHint:false,openWorldHint:true,idempotentHint:false},
  securitySchemes:[{type:'oauth2',scopes:['anf.read',scope]}],
  _meta:{'openai/widgetAccessible':true,ui:{visibility:['app']},'openai/visibility':'private',securitySchemes:[{type:'oauth2',scopes:['anf.read',scope]}]},
  inputSchema:{type:'object',additionalProperties:false,required:kind==='quote'?Object.keys(fields):['confirmation'],
    properties:kind==='quote'?Object.fromEntries(Object.keys(fields).map(k=>[k,{type:'string'}])):{confirmation:{type:'string'}}}
}))
const response=(result,meta={})=>({structuredContent:{result},_meta:meta,content:[{type:'text',text:result.message}]})
const unavailable={isError:true,content:[{type:'text',text:'No confirmation available. Check My tickets before trying again.'}]}

export function reservationEngine({claims,quota,audit,ready,provider}){
  const reviews=new WeakMap()
  return async function invoke({fan,agentId,valid},name,args){
    try{
      const live=()=>valid()&&ready()&&fan?.booking===true
      check(live())
      const write=name===bookingActions.confirm
      check(write||name===bookingActions.quote)
      const previous=reviews.get(fan)
      let input=args,approval,key,expected
      if(write){
        check(previous&&previous.expires>Date.now()&&Object.keys(args).length===1&&
          typeof args.confirmation==='string'&&hash(args.confirmation)===previous.proof&&previous.agentId===agentId)
        reviews.delete(fan)
        input=previous.input
        approval=args.confirmation
        key=previous.key
        expected=previous.binding
      }else reviews.delete(fan)
      const principal={agentId,tenantId:'anf-staging',userId:hash(fan.token),scopes:[scope]}
      const credential=nonce()
      const service={id:'reservation',capabilities:{
        quote:{fields,effect:'read',description:'Review free admission',async handler(selection){
          check(/^[1-6]$/.test(selection.quantity)&&/^[A-Z]{3}$/.test(selection.currency))
          const q=await provider(fan,'quote',selection,live)
          check(live()&&q?.event===selection.event&&q.tier===selection.tier&&q.quantity===Number(selection.quantity)&&
            q.currency===selection.currency&&q.totalMinor===0&&q.payment==='free'&&
            typeof q.start==='string'&&Number.isFinite(Date.parse(q.start))&&typeof q.quote==='string'&&
            /^[\w-]{24,160}$/.test(q.quote)&&Number.isSafeInteger(q.expires)&&q.expires>Date.now())
          return {quote:q.quote,start:q.start,expires:q.expires}
        }},
        confirm:{fields:{...fields,quote:'string',start:'string'},effect:'write',description:'Reserve free admission',async handler(order,ctx){
          check(live()&&previous.expires>Date.now())
          const receipt=await provider(fan,'confirm',{...order,idempotencyKey:ctx.idempotencyKey},live)
          check(live()&&receipt?.status==='confirmed'&&receipt.totalMinor===0&&receipt.quantity===Number(order.quantity)&&
            receipt.quote===order.quote&&typeof receipt.reference==='string'&&/^[\w-]{1,80}$/.test(receipt.reference))
          return {event:order.event,tier:order.tier,start:order.start,quantity:order.quantity,reference:receipt.reference,status:'Confirmed'}
        }}
      }}
      const services=[{service,rules:{quote:{scopes:[scope],delegatedUser:true},confirm:{scopes:[scope],delegatedUser:true,approval:true}}}]
      const runtime=run({services,approvedDigest:'7091a663df90db8b281cf5cf9e4adf301c44c410df589510cc271ede77b8105d',quota,claims,audit,
        identity:{verify:async value=>value===credential&&live()?principal:null},
        authorize:()=>live(),approvals:{async verifyAndConsume(code,binding){
          const match=write&&binding===expected&&code===approval&&previous.expires>Date.now()&&live()
          expected=null
          return match
        }}})
      const result=await runtime.invoke({capability:write?'reservation.confirm':'reservation.quote',
        input,credential,approval,idempotencyKey:key})
      check(live()&&result.ok&&!result.replayed)
      if(write)return response({kind:'receipt',rows:[result.result],message:'Revel confirmed your free reservation.'})
      const {quote,start,expires}=result.result
      const proof=nonce(),order={...input,quote,start}
      key=hash(quote)
      reviews.set(fan,{agentId,key,input:order,proof:hash(proof),expires:Math.min(expires,Date.now()+120000),
        binding:approvalBinding(principal,'reservation.confirm',order,key)})
      return response({kind:'review',rows:[{...input,start}],message:'Review your selection. No tickets have been issued.'},
        {'anf/confirmation':proof})
    }catch{return unavailable}
  }
}
