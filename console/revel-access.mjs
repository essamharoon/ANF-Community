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
export const asFan=(grant,valid,invoke)=>context.run({grant,valid},invoke)
export function revelClient(origin,client_id,send=sendJSON){
  const enabled=!!(origin.startsWith('https://')&&/^[\w.-]{1,200}$/.test(client_id||''))
  const redirect_uri=origin+callbackPath
  const active=grant=>enabled&&!!grant?.token&&grant.expires>Date.now()
  function authorize(state,code_challenge){
    check(enabled)
    return consent+'?'+new URLSearchParams({client_id,redirect_uri,state,response_type:'code',scope:'me:read',
      resource:api,code_challenge,code_challenge_method:'S256'})
  }
  async function exchange(code,code_verifier,valid){
    check(enabled&&valid())
    const now=Date.now()
    const data=await send(new URL(api+'/o/token'),{method:'POST',active:valid,headers:{},
      form:new URLSearchParams({client_id,redirect_uri,code,code_verifier,grant_type:'authorization_code'})})
    check(valid()&&typeof data.access_token==='string'&&/^[A-Za-z0-9._~+/-]{1,4096}=*$/.test(data.access_token)&&
      /^Bearer$/i.test(data.token_type)&&data.scope==='me:read'&&Number.isSafeInteger(data.expires_in)&&data.expires_in>0)
    return {token:data.access_token,expires:now+1000*Math.min(3600,data.expires_in)}
  }
  async function read(plan,step,owner,allowed){
    const d=personal(plan.journey)
    check(enabled&&plan.base===api&&step.path===d.path&&step.method==='GET'&&!plan.write&&allowed())
    if(owner)return projectResult([{name:'Configuration only. Connect through MCP and sign in to Revel to test.',open:d.open}],step)
    const {grant,valid}=context.getStore()||{}
    const live=()=>active(grant)&&valid()&&allowed()
    check(live())
    const data=await send(new URL(api+d.path),{method:'GET',headers:{Authorization:'Bearer '+grant.token},
      active:live,onDenied:()=>{grant.token=null}})
    check(live()&&Array.isArray(data.results))
    const rows=data.results.map(r=>d.key==='invoices'?
      {name:r.seller_name,status:r.status,total:r.total_gross,currency:r.currency,open:d.open}:
      {name:r.event.name,start:r.event.start,status:r.status,tier:r.tier?.name,open:d.open})
    const out=projectResult(rows,{...step,columns:d.columns,root:''})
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
    return {provider:data.features.oauth_provider,configured:enabled,callback:redirect_uri}
  }
  return {enabled,active,authorize,exchange,read,status}
}
