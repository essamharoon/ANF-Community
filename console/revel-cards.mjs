// Self-contained MCP App. The host mediates scoped lookups and navigation.
// All values are rendered as text. A host mediates every external navigation.
export const uri='ui://anf/revel-journeys-v1.html'
export const resource={uri,name:'Revel journeys',mimeType:'text/html;profile=mcp-app'}
export const html=`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
*{box-sizing:border-box}body{margin:0;font:15px/1.45 system-ui;color:light-dark(#172d29,#eefffb);color-scheme:light dark}
header{font-weight:650;padding:.65rem 0}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,215px),1fr));gap:10px}
article{border:1px solid #70978e60;border-radius:15px;padding:16px;display:flex;flex-direction:column;gap:7px}
h2{font-size:17px;margin:0;overflow-wrap:anywhere}p{margin:0 0 12px;opacity:.85}small{opacity:.8}
button{font:inherit;font-weight:600;border:0;padding:10px;border-radius:9px;cursor:pointer;color:white;background:#08664e;margin-top:auto}
form{display:flex;gap:8px;margin-bottom:12px}input{min-width:0;flex:1;border:1px solid #70978e80;border-radius:9px;padding:10px;font:inherit}
[hidden]{display:none}button.secondary{margin:0;background:transparent;color:inherit;border:1px solid #70978e80}
</style><header>Revel</header><form hidden><input required maxlength="160" aria-label="Event name" placeholder="Event or team name"><button>Search</button></form><p id="info" role="status"></p><main></main>
<script>
let seq=0,waiting=0,actions={}
const notify=(method,params,request=false)=>parent.postMessage({jsonrpc:'2.0',method,params,...(request?{id:++seq}:{})},'*')
const list=document.querySelector('main'),info=document.getElementById('info')
const form=document.querySelector('form')
function lookup(name,value){
  if(!name||!value.trim())return
  info.textContent='Checking Revel…'
  notify('tools/call',{name,arguments:{s1_search:value.trim()}},true)
  waiting=seq
}
form.onsubmit=e=>{e.preventDefault();lookup(actions.search,form.querySelector('input').value)}
function add(el,tag,value){
  const node=document.createElement(tag)
  node.textContent=value
  el.append(node)
  return node
}
function render(data){
  const result=data?.structuredContent?.result
  actions=data?._meta?.['anf/actions']||{}
  form.hidden=!actions.search
  if(!Array.isArray(result?.rows))return
  list.replaceChildren()
  info.textContent=result.message||'Continue in Revel with your own account.'
  const rows=result.rows.length?result.rows:result.open?[{name:'Check ticket options',open:result.open}]:[]
  for(const row of [...rows.slice(0,50),...(result.actions||[])]){
    const card=add(list,'article','')
    add(card,'h2',row.name||row.event||'Revel')
    if(row.event)add(card,'small',row.event)
    if(row.start)add(card,'div',row.start+' '+(row.timezone||''))
    if(row.status)add(card,'strong',row.status)
    if(row.tier)add(card,'div',row.tier)
    if(row.total!=null)add(card,'div',row.total+' '+(row.currency||''))
    if(row.city||row.venue)add(card,'div',[row.venue,row.city].filter(Boolean).join(' · '))
    if(row.address)add(card,'div',row.address)
    if(row.end)add(card,'small','Ends '+row.end)
    if(row.requires_ticket)add(card,'small','Ticket required')
    if(row.waitlist_open)add(card,'small','Waitlist open')
    if(row.rsvp_before)add(card,'small','RSVP before '+row.rsvp_before)
    if(row.price!=null)add(card,'strong',row.price+' '+(row.currency||''))
    if(row.is_full===true||row.can_purchase===false)add(card,'small','Check availability with Revel')
    if(result.kind==='events'&&row.id&&row.name.length<=160){
      for(const [id,label] of [['details','Event details'],['tickets','Compare tickets']]){
        if(!actions[id])continue
        const b=add(card,'button',label)
        b.className='secondary'
        b.onclick=()=>lookup(actions[id],row.name)
      }
    }
    try{
      const u=new URL(row.open)
      if(u.origin==='https://revel.eh4.me'&&!u.username&&!u.password&&!u.hash&&(!u.search||u.pathname==='/organizations'&&u.search.startsWith('?search=')||['/login','/register'].includes(u.pathname)&&/^%2Fevents%2F[\\w-]+%2F[\\w-]+$/.test(u.search.slice('?returnUrl='.length))&&u.search.startsWith('?returnUrl=')))
        add(card,'button',result.kind==='personal'?'Open in Revel':row.start||row.event?'View event in Revel':row.name||'Open in Revel').onclick=()=>notify('ui/open-link',{url:u.href},true)
    }catch{}
  }
}
window.addEventListener('message',e=>{
  if(e.source!==parent||e.data?.jsonrpc!=='2.0')return
  const d=e.data
  if(d.id===1&&d.result)notify('ui/notifications/initialized',{})
  if(d.method==='ui/notifications/tool-result'){waiting=0;render(d.params)}
  if(waiting&&d.id===waiting){
    waiting=0
    if(d.result?.structuredContent)render(d.result)
    else info.textContent='Lookup unavailable. Ask in chat or open Revel.'
  }
  if(d.error)info.textContent='Use the Revel link in the chat to continue.'
})
notify('ui/initialize',{appInfo:{name:'Revel journeys',version:'1.0.0'},appCapabilities:{},protocolVersion:'2026-01-26'},true)
</script></html>`
