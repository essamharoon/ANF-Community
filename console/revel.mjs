import {get as httpsGet} from 'node:https'
import {defineService,setPermissions} from '../src/core.ts'
import {inventory} from './connectors.mjs'

export const api='https://revel-api.eh4.me/api/'
const org='anf-asian-cup-2027', series='afc-2027'
export const web='https://revel.eh4.me/events/'+org+'/'
export const routes=[
  ['listEvents','Search matches','/api/events/','events:read',{query:'string'}],
  ['getEvent','Match details','/api/events/{event_id}','events:read',{eventId:'string'}],
  ['listTiers','Ticket options','/api/events/{event_id}/tickets/tiers','tickets:read',{eventId:'string'}]
].map(([name,title,path,scope,fields])=>({name,id:'revel.'+name,title,path,scope,fields}))
// Coolify connects its TLS proxy to the service network. Preserve the API's
// certificate name, SNI and Host. No plaintext fallback or redirects.
export function proxyRead(url,options){
  const target=new URL(url)
  if(!url.startsWith(api)||target.origin!==new URL(api).origin||!target.pathname.startsWith('/api/'))throw Error('Invalid upstream')
  return new Promise((resolve,reject)=>{
    const req=httpsGet({
      hostname:'coolify-proxy',servername:target.hostname,path:target.pathname+target.search,
      headers:{Host:target.hostname,Accept:'application/json'},signal:options.signal
    },response=>{
      const data=[]
      let n=0
      response.on('error',reject)
      response.on('data',chunk=>{
        n+=chunk.length
        if(n>4000000)response.destroy(new Error('Revel response too large'))
        else data.push(chunk)
      })
      response.on('end',()=>resolve({ok:response.statusCode===200,status:response.statusCode,headers:new Headers({'content-type':response.headers['content-type']||''}),arrayBuffer:async()=>Buffer.concat(data)}))
    })
    req.on('error',reject)
  })
}
export function catalog(transport=fetch){
  let index,at=0,loading
  async function get(path,max=4000000){
    const r=await transport(api+path,{redirect:'error',signal:AbortSignal.timeout(20000),headers:{Accept:'application/json'}})
    if(!r.ok||!r.headers.get('content-type')?.includes('application/json'))throw Error('Revel HTTP '+r.status)
    const bytes=await r.arrayBuffer()
    if(bytes.byteLength>max)throw Error('Revel response too large')
    return JSON.parse(new TextDecoder().decode(bytes))
  }
  function project(e){
    if(!/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(e.id)||!/^afc-2027-m(0[1-9]|[1-4]\d|5[01])$/.test(e.slug)||
      e.visibility!=='public'||e.organization?.slug!==org||e.event_series?.slug!==series||typeof e.name!=='string'||!Number.isFinite(Date.parse(e.start)))throw Error('Outside approved series')
    const image=new URL(e.cover_art,api)
    if(!image.href.startsWith(api.replace('/api/','/media/anf27/fixtures/'))||image.search||image.hash)throw Error('Unexpected artwork')
    return {eventId:e.id,slug:e.slug,title:e.name.slice(0,155),start:e.start,venue:String(e.venue?.name||'').slice(0,140),
      city:String(e.city?.name||'').slice(0,60),image:image.href,url:web+e.slug,status:e.status}
  }
  async function list(force=false){
    if(!force&&index&&Date.now()-at<60000)return index
    if(!loading)loading=(async()=>{
      const q=await get('events/?organization_slug='+org+'&page_size=100')
      const data=q.results.map(project).sort((a,b)=>a.slug.localeCompare(b.slug))
      if(q.count!==51||data.length!==51||new Set(data.map(e=>e.slug)).size!==51||new Set(data.map(e=>e.eventId)).size!==51)throw Error('Expected 51 distinct matches')
      index=data;at=Date.now();return data
    })().finally(()=>{loading=null})
    return loading
  }
  async function one(eventId){
    const known=(await list()).find(e=>e.eventId===eventId)
    if(!known)throw Error('Outside approved series')
    const fresh=project(await get('events/'+known.eventId))
    if(fresh.eventId!==eventId||fresh.slug!==known.slug)throw Error('Event changed')
    return fresh
  }
  async function connect(){
    const spec=inventory(await get('openapi.json'))
    for(const r of routes)if(!spec.rows.some(x=>x.path===r.path&&x.method==='GET'))throw Error('Reviewed API route missing')
    const matches=await list(true)
    return {...spec,count:matches.length,sample:matches[0].eventId}
  }
  const handlers={
    async listEvents({query}){
      const q=query.trim().toLowerCase()
      const matches=(await list()).filter(x=>q==='*'||[x.title,x.venue,x.city,x.slug].join(' ').toLowerCase().includes(q))
      return {count:matches.length,matches}
    },
    async getEvent({eventId}){return one(eventId)},
    async listTiers({eventId}){
      const event=await one(eventId)
      const tiers=await get('events/'+event.eventId+'/tickets/tiers')
      if(!Array.isArray(tiers)||tiers.length>50)throw Error('Invalid offer response')
      return {event,tiers:tiers.map(t=>({name:String(t.name).slice(0,120),currency:t.currency,price:String(t.price),method:t.payment_method,
        listed:t.can_purchase===true&&!t.sales_paused,ends:t.sales_end_at??null})),confirmation:'Sign in to Revel to confirm eligibility and book.'}
    }
  }
  return {connect,handlers}
}
export function policy(handlers,presentation){
  const caps={},rules={}
  for(const r of routes){
    caps[r.name]={effect:'read',fields:r.fields,description:r.title+' · AFC Asian Cup staging',handler:async input=>({...await handlers[r.name](input),presentation:presentation()})}
    rules[r.name]={scopes:[r.scope,'allow:'+r.name]}
  }
  return [setPermissions(defineService({id:'revel',capabilities:caps}),rules)]
}
