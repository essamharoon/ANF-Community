import {accessMode,permitsAccess} from './access-mode.mjs'
import {AsyncLocalStorage} from 'node:async_hooks'
import {check,projectResult,sendJSON} from './connectors.mjs'

const api='https://revel-api.eh4.me', site='https://revel.eh4.me'
export const consent=site+'/oauth/authorize'
export const callbackPath='/oauth/revel/callback'
export const dashboards=[
  ['myTickets','tickets','My tickets',['name','start','tier','status','open']],
  ['myRsvps','rsvps','My RSVPs',['name','start','status','open']],
  ['myInvitations','invitations','My invitations',['name','start','open']],
  ['myInvoices','invoices','My invoice totals',['name','status','total','currency','open']]
].map(([journey,key,title,columns])=>({journey,key,title,columns,path:'/api/dashboard/'+key,
  open:site+(key==='invoices'?'/account/':'/dashboard/')+key}))
export const personal=id=>dashboards.find(d=>d.journey===id)

// Only the current authenticated MCP invocation can supply this context.
// Never derive a fan or destination from tool inputs, owner secrets or an agent key.
const context=new AsyncLocalStorage()
export const asFan=(grant,valid,invoke,onTickets)=>context.run({grant,valid,onTickets},invoke)
// A saved owner credential must never become a fan's delegated access.
export function shareable(plan){
  if(!plan.share&&!plan.propose)return true
  if(new URL(plan.base).origin!==api)return true
  return !plan.write&&plan.auth==='none'&&plan.steps.every(s=>
    s.method==='GET'&&s.auth==='none')
}
export function revelClient(origin,client_id,send=sendJSON,mode='verified',ownerReady=()=>true){
  accessMode(mode)
  const enabled=mode!=='public'&&origin.startsWith('https://')&&new URL(origin).origin===origin&&
    typeof client_id==='string'&&/^[\w.-]{1,200}$/.test(client_id)
  const redirect_uri=origin+callbackPath
  const active=grant=>enabled&&ownerReady()&&!!grant?.token&&grant.expires>Date.now()
  const installation={client:client_id,callback:redirect_uri}
  async function approved(valid,keys=[],booking=false){
    if(!enabled||!ownerReady()||!valid())return false
    const url=new URL(api+'/api/anf/access')
    url.searchParams.set('client',client_id)
    const decision=await send(url,{method:'GET',headers:{},active:valid})
    const list=decision?.dashboards
    // Accept only a bounded provider policy. A v1 approval did not bind data access.
    return (!booking||decision?.freeBooking===true&&decision.allowed===true)&&ownerReady()&&valid()&&permitsAccess(mode,installation,decision)&&Array.isArray(list)&&
      list.length>0&&list.length<=dashboards.length&&new Set(list).size===list.length&&
      list.every(k=>dashboards.some(d=>d.key===k))&&keys.every(k=>list.includes(k))
  }
  async function authorize(state,code_challenge,valid,keys,booking=false){
    check(Array.isArray(keys)&&keys.length&&await approved(valid,keys,booking))
    return consent+'?'+new URLSearchParams({client_id,redirect_uri,state,response_type:'code',scope:booking?'me:read tickets:book':'me:read',
      resource:api,code_challenge,code_challenge_method:'S256'})
  }
  async function exchange(code,code_verifier,valid,keys,booking=false){
    check(Array.isArray(keys)&&keys.length&&await approved(valid,keys,booking))
    const now=Date.now()
    const data=await send(new URL(api+'/o/token'),{method:'POST',active:valid,headers:{},
      form:new URLSearchParams({client_id,redirect_uri,code,code_verifier,grant_type:'authorization_code'})})
    check(ownerReady()&&valid()&&typeof data.access_token==='string'&&/^[A-Za-z0-9._~+/-]{1,4096}=*$/.test(data.access_token)&&
      /^Bearer$/i.test(data.token_type)&&(booking?['me:read tickets:book','tickets:book me:read'].includes(data.scope):data.scope==='me:read')&&Number.isSafeInteger(data.expires_in)&&data.expires_in>0)
    return {booking,keys:[...keys],token:data.access_token,expires:now+1000*Math.min(3600,data.expires_in)}
  }
  async function read(plan,step,owner,allowed){
    const d=personal(plan.journey)
    check(enabled&&plan.base===api&&step.path===d.path&&step.method==='GET'&&!plan.write&&allowed())
    if(owner)return projectResult([{name:'Configuration only. Connect through MCP and sign in to Revel to test.',open:d.open}],step)
    const {grant,valid,onTickets}=context.getStore()||{}
    const live=()=>active(grant)&&valid()&&allowed()
    check(live()&&grant.keys?.includes(d.key)&&await approved(live,[d.key]))
    const headers={Authorization:'Bearer '+grant.token}
    if(d.key==='tickets'&&onTickets)headers['X-ANF-Ticket-View']='1'
    const data=await send(new URL(api+d.path),{method:'GET',headers,
      active:live,onDenied:()=>{grant.token=null;grant.invalidate?.()}})
    check(live()&&Array.isArray(data.results))
    const rows=data.results.map(r=>d.key==='invoices'?
      {name:r.seller_name,status:r.status,total:r.total_gross,currency:r.currency,open:d.open}:
      {name:r.event.name,start:r.event.start,status:r.status,tier:r.tier?.name,open:d.open})
    const out=projectResult(rows,{...step,columns:d.columns,root:''})
    if(d.key==='tickets'&&onTickets)onTickets(data.results.slice(0,out.rows.length))
    out.truncated ||= !!data.next||data.count>rows.length
    return {...out,kind:'personal',message:out.truncated?'First results only. Continue in Revel for the full list.':
      rows.length?'Showing Revel’s default dashboard results. Manage records in Revel.':'No records returned by Revel.',actions:[{name:'Open '+d.title,open:d.open}]}
  }
  async function status(destinations){
    const url=new URL(api+'/api/version')
    destinations.requireOrigin(url)
    const valid=()=>destinations.allows(url)
    const data=await send(url,{method:'GET',headers:{},active:valid})
    check(valid()&&typeof data.features?.oauth_provider==='boolean','Revel did not report an OAuth status.')
    const provider=data.features.oauth_provider
    let verified=false
    if(provider&&enabled){
      try{verified=await approved(valid)}catch{/* missing policy endpoint denies access */}
    }
    return {provider,configured:enabled,callback:redirect_uri,mode,verified,requiresMfa:enabled&&!ownerReady()}
  }
  async function reservation(fan,operation,input,valid){
    const live=()=>valid()&&fan.booking===true&&active(fan)&&fan.keys.includes('tickets')
    check(['quote','confirm'].includes(operation)&&live()&&await approved(live,['tickets'],true)&&live())
    const headers={Authorization:'Bearer '+fan.token}
    const url=new URL(api+'/api/anf/reservations/'+operation)
    const options={headers,active:live,onDenied:()=>{fan.token=null;fan.invalidate?.()}}
    if(operation==='quote'){
      url.search=new URLSearchParams(input)
      return send(url,{...options,method:'GET'})
    }
    headers['Idempotency-Key']=input.idempotencyKey
    return send(url,{...options,method:'POST',body:{quote:input.quote}})
  }
  return {reservation,get enabled(){return enabled&&ownerReady()},active,authorize,exchange,read,status}
}
