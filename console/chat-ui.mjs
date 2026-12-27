// One trusted view for projected ANF reads. No provider HTML, URLs or scripts are evaluated.
export const uri='ui://anf/journeys-v7.html'
export const resource={uri,name:'ANF interactive results',mimeType:'text/html;profile=mcp-app',
  _meta:{'openai/widgetCSP':{connect_domains:[],resource_domains:['https://revel-api.eh4.me']},ui:{prefersBorder:true,csp:{connectDomains:[],resourceDomains:['https://revel-api.eh4.me']}}}}
export const viewMeta={ui:{resourceUri:uri},'openai/outputTemplate':uri,'openai/widgetAccessible':true}

export function presentation(route,result,actions){
  const columns=result.presentation?.columns
  const fields=Array.isArray(columns)?columns.filter(x=>typeof x==='string').slice(0,40):[]
  return {'anf/actions':actions,'anf/view':{version:2,title:route.title,fields,
    type:route.journey||'collection',truncated:!!result.truncated}}
}

// Serialized into the sandbox. All authority stays with the host and server.
function mount(){
  const list=document.querySelector('main'),info=document.getElementById('info')
  const form=document.querySelector('form'),heading=document.querySelector('header')
  let opening=false,seq=0,waiting=0,actions={},current,committing=false,order,checking=false
  function notify(method,params,request=false){
    parent.postMessage({jsonrpc:'2.0',method,params,...(request?{id:++seq}:{})},'*')
  }
  function call(name,args={},write=false){
    if(!name||waiting||committing)return
    committing=write
    info.textContent=write?'Confirming with Revel…':'Checking availability…'
    notify('tools/call',{name,arguments:args},true)
    waiting=seq
    if(typeof window.setTimeout==='function'){
      const id=seq
      window.setTimeout(()=>{if(waiting===id)failed()},25000)
    }
  }
  function reconcile(data){
    checking=false
    const result=data?.structuredContent?.result
    const tickets=result?.kind==='personal'&&Array.isArray(result.rows)?result.rows.filter(t=>
      t.name===order?.event&&t.tier===order.tier&&t.status==='active'&&Date.parse(t.start)===Date.parse(order.start)):[]
    list.replaceChildren()
    info.textContent=tickets.length?'Revel lists an active ticket for this selection. Check My tickets for details.':
      'We could not verify this reservation. Check My tickets in Revel before booking again.'
    if(tickets.length){
      const card=add(list,'article','')
      add(card,'strong','Active ticket','success')
      add(card,'h2',order.event)
      add(card,'div',order.tier)
    }
    button(list,'View My tickets on Revel',()=>notify('ui/open-link',{url:'https://revel.eh4.me/dashboard/tickets'},true))
    myTickets()
    order=undefined
  }
  function failed(){
    waiting=0
    if(opening){
      opening=false
      info.textContent='Ticket unavailable. Refresh My tickets and try again.'
      return
    }
    if(checking)return reconcile()
    if(committing){
      committing=false
      list.replaceChildren()
      if(!actions.myTickets||!order)return reconcile()
      checking=true
      call(actions.myTickets)
      info.textContent='Checking My tickets with Revel…'
      return
    }
    info.textContent='Request unavailable. Check your access or try again.'
  }
  function lookup(name,value){if(value.trim())call(name,{s1_search:value.trim()})}
  form.onsubmit=e=>{e.preventDefault();lookup(actions.search,form.querySelector('input').value)}
  function add(el,tag,value,cls){
    const node=document.createElement(tag)
    node.textContent=value
    if(cls)node.className=cls
    el.append(node)
    return node
  }
  function button(el,label,fn,cls='secondary'){
    const b=add(el,'button',label,cls)
    b.onclick=fn
    return b
  }
  function myTickets(){
    if(actions.myTickets)button(list,'My tickets',()=>call(actions.myTickets))
  }
  function showPass(ticket){
    const bits=ticket?.matrix
    if(!Array.isArray(bits)||bits.length<21||bits.length>177||!bits.every(r=>r.length===bits.length&&/^[01]+$/.test(r)))return failed()
    opening=false
    heading.textContent='My ticket'
    form.hidden=true
    list.replaceChildren()
    info.textContent='Keep this QR code private.'
    const card=add(list,'article','','pass')
    cover(card,ticket)
    add(card,'h2',ticket.name)
    add(card,'div',ticket.tier+' · '+new Date(ticket.start).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Riyadh'})+' Riyadh time')
    if(ticket.reference)add(card,'small','Booking reference')
    if(ticket.reference)add(card,'code',ticket.reference)
    if(ticket.number)add(card,'strong','Ticket no. '+ticket.number)
    const canvas=add(card,'canvas','Ticket QR code','qr')
    canvas.width=canvas.height=(bits.length+8)*8
    canvas.setAttribute('role','img')
    canvas.setAttribute('aria-label','Ticket QR code')
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='white'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.fillStyle='black'
    bits.forEach((line,y)=>[...line].forEach((bit,x)=>{if(bit==='1')ctx.fillRect((x+4)*8,(y+4)*8,8,8)}))
    button(card,'Back to My Tickets',()=>render(current))
  }
  // Simulations are local. Never submit form values to the host or a provider.
  function ticketDemo(card){
    const area=add(card,'div','','demo')
    function show(){
      area.replaceChildren()
      add(area,'small','Demo actions')
      const buttons=add(area,'div','','pair')
      for(const action of ['Resell','Transfer'])button(buttons,action,()=>preview(action))
    }
    function preview(action){
      area.replaceChildren()
      const resale=action==='Resell'
      add(area,'strong',action+' · Demo')
      const label=add(area,'label',resale?'Resale price (SAR)':'Recipient email')
      const field=add(label,'input','')
      field.type=resale?'text':'email'
      field.inputMode=resale?'decimal':'email'
      field.autocomplete='off'
      field.maxLength=resale?10:254
      field.placeholder=resale?'50.00':'guest@example.com'
      const hint=add(area,'small',resale?'Simulation only. No listing will be published.':'Use a sample email. No message or ticket will be sent.')
      const buttons=add(area,'div','','pair')
      button(buttons,'Cancel',show)
      const submit=button(buttons,'Submit',()=>{
        const value=field.value.trim()
        if(resale?!/^\d{1,7}(?:\.\d{1,2})?$/.test(value):
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)||field.validity?.valid===false){
          hint.textContent=resale?'Enter a nonnegative price with up to two decimals.':'Enter a valid email address.'
          field.focus?.()
          return
        }
        area.replaceChildren()
        add(area,'strong',resale?'Demo listing created':'Demo transfer completed')
        add(area,'div',resale?'Resale price · SAR '+Number(value).toFixed(2):'Recipient · '+value)
        add(area,'div',resale?'Nothing published. Your ticket remains active.':'Nothing sent. Your ticket remains active.')
        button(area,'Done',show)
      },'primary')
      field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submit.click()}}
      field.focus?.()
    }
    show()
  }
  function money(price,n,currency){
    const [whole,part='']=String(price).split('.')
    const v=String(BigInt(whole+part)*BigInt(n)).padStart(part.length+1,'0')
    return (part?v.slice(0,-part.length)+'.'+v.slice(-part.length):v)+' '+currency
  }
  function cover(card,row){
    if(typeof row?.image!=='string'||!/^https:\/\/revel-api\.eh4\.me\/media\/(?:[\w-]+\/)*[\w.-]+\.(png|jpe?g|webp)$/i.test(row.image))return
    const img=add(card,'img','','cover')
    img.alt=row.event||row.name
    img.referrerPolicy='no-referrer'
    img.onerror=()=>img.remove()
    img.src=row.image
  }
  function checkout(card,row,label){
    if(!/^https:\/\/revel\.eh4\.me\/events\/[\w-]+\/[\w-]+$/.test(row.open))return
    button(card,label,()=>notify('ui/open-link',{url:row.open},true),'secondary')
  }
  function choose(card,row){
    if(row.price_type!=='fixed'||row.can_purchase!==true||!/^\d{1,12}(\.\d{1,6})?$/.test(String(row.price))||
       !/^[A-Z]{3}$/.test(row.currency)||!row.name||!row.event){
      add(card,'small','Availability or price needs confirmation.')
      checkout(card,row,'Check tickets on Revel')
      return
    }
    const max=Number.isSafeInteger(row.limit)&&row.limit>0?Math.min(6,row.limit):6
    if(row.limit)add(card,'small','Limit · '+row.limit+' ticket'+(row.limit===1?'':'s')+' per person')
    let n=1
    const group=add(card,'div','','stepper')
    const less=button(group,'−',()=>change(-1))
    const count=add(group,'span','')
    const more=button(group,'+',()=>change(1))
    const total=add(card,'strong','')
    function change(delta){
      n=Math.min(max,Math.max(1,n+delta))
      less.disabled=n===1
      more.disabled=n===max
      count.textContent=n+' ticket'+(n===1?'':'s')
      total.textContent='Subtotal · '+money(row.price,n,row.currency)
    }
    change(0)
    if(!Number(row.price)&&actions.quote&&actions.confirm){
      button(card,'Review free reservation',()=>call(actions.quote,{event:row.event,tier:row.name,quantity:String(n),currency:row.currency}),'primary')
    }else if(!Number(row.price)&&actions.access){
      button(card,'Connect for free reservations',()=>call(actions.access),'primary')
    }
    if(row.open)checkout(card,row,Number(row.price)?'Buy tickets on Revel ↗':'Get tickets on Revel ↗')
  }
  function render(data){
    const result=data?.structuredContent?.result
    const view=data?._meta?.['anf/view']||{}
    if(!Array.isArray(result?.rows))return failed()
    if(data._meta?.['anf/actions'])actions=data._meta['anf/actions']
    else if(!['review','receipt'].includes(result.kind))actions={}
    form.hidden=!actions.search
    list.replaceChildren()
    heading.textContent=view.title||'Revel'
    info.textContent=(result.message||(result.rows.length?'':'No results.'))+(result.truncated?' Showing partial results.':'')
    if(result.kind==='review'){
      const row=result.rows[0],proof=data._meta?.['anf/confirmation']
      if(!current||!row||!proof||!actions.confirm)return failed()
      const card=add(list,'article','')
      cover(card,current.structuredContent.result.rows.find(r=>r.event===row.event&&r.name===row.tier))
      add(card,'small','REVIEW RESERVATION')
      add(card,'h2',row.event)
      add(card,'div',row.start)
      add(card,'div',row.quantity+' × '+row.tier)
      add(card,'strong','Total · 0 '+row.currency)
      add(card,'small','No payment required. Confirm only if the details match.')
      button(card,'Confirm free reservation',()=>{
        if(waiting||committing)return
        list.replaceChildren()
        order=row
        call(actions.confirm,{confirmation:proof},true)
      },'primary')
      button(card,'Edit selection',()=>{if(!waiting)render(current)})
      return
    }
    current=data
    if(result.kind==='receipt')add(list,'strong','Reservation confirmed','success')
    const generic=view.type==='collection'
    for(const [index,row] of result.rows.slice(0,50).entries()){
      const card=add(list,'article','')
      if(generic){
        for(const k of view.fields?.length?view.fields:Object.keys(row).slice(0,40)){
          if(!Object.hasOwn(row,k)||!['number','boolean','string'].includes(typeof row[k]))continue
          add(card,'small',k.replaceAll('_',' '))
          add(card,'div',String(row[k]))
        }
        continue
      }
      cover(card,row)
      add(card,'h2',row.event||row.name||'Revel')
      if(row.name&&row.event)add(card,'strong',row.name,'tier')
      if(row.start)add(card,'div',Number.isFinite(Date.parse(row.start))?new Date(row.start).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Riyadh'})+' Riyadh time':row.start)
      if(row.city||row.venue)add(card,'div',[row.venue,row.city].filter(Boolean).join(' · '))
      for(const k of ['address','status','tier','reference'])if(row[k])add(card,'div',row[k])
      if(view.type==='myTickets'&&row.status==='active'){
        const handle=data._meta?.['anf/handles']?.[index]
        if(actions.view&&handle)button(card,'View Ticket',()=>{
          if(waiting||committing)return
          opening=true
          call(actions.view,{handle})
          info.textContent='Verifying your ticket…'
        },'primary')
        ticketDemo(card)
      }
      if(result.kind==='receipt')add(card,'strong','Tickets issued · '+row.quantity)
      if(row.total!=null)add(card,'strong',row.total+' '+row.currency)
      if(row.end)add(card,'small','Ends '+row.end)
      if(row.waitlist_open)add(card,'small','Waitlist open')
      if(row.requires_ticket)add(card,'small','Ticket required')
      if(row.rsvp_before)add(card,'small','RSVP before '+row.rsvp_before)
      if(row.is_full)add(card,'small','Full')
      if(row.price!=null){
        add(card,'div',row.price+' '+row.currency+(row.price_type==='fixed'?' each':' · variable or unconfirmed price'))
        if(view.type==='tickets')choose(card,row)
      }
      if(row.name&&row.name.length<=160){
        for(const [id,label] of [['details','Event details'],['tickets','Compare tickets']]){
          if(actions[id]&&(result.kind==='events'&&row.id||view.type==='details'&&id==='tickets'))
            button(card,label,()=>lookup(actions[id],row.name))
        }
      }
      // Only offer an explicit fallback link, never launch a browser on render.
      if(row.open&&(!view.type||['services','organizations'].includes(view.type))){
        try{
          const u=new URL(row.open)
          if(u.origin==='https://revel.eh4.me'&&!u.username&&!u.password&&!u.hash&&
            (!u.search||u.pathname==='/organizations'&&u.search.startsWith('?search=')))
            button(card,'Open in Revel',()=>notify('ui/open-link',{url:u.href},true))
        }catch{}
      }
    }
    if(view.type!=='myTickets')myTickets()
  }
  window.addEventListener('message',e=>{
    if(e.source!==parent||e.data?.jsonrpc!=='2.0')return
    const d=e.data
    if(d.id===1&&d.result)notify('ui/notifications/initialized',{})
    if(d.method==='ui/notifications/tool-result'&&!waiting&&!committing)render(d.params)
    if(waiting&&d.id===waiting){
      if(opening){
        waiting=0
        if(d.error||d.result?.isError)return failed()
        return showPass(d.result?._meta?.['anf/ticket'])
      }
      if(checking){
        waiting=0
        return reconcile(d.error||d.result?.isError?undefined:d.result)
      }
      if(committing&&(d.error||d.result?.isError||d.result?.structuredContent?.result?.kind!=='receipt'))return failed()
      if(!committing&&actions.access&&d.result?._meta?.['mcp/www_authenticate']){
        waiting=0
        info.textContent='Approve booking access in ANF and Revel, then refresh ticket options. Nothing reserved.'
        return
      }
      if(!committing&&actions.access&&!d.error&&!d.result?.isError&&d.result?.content?.[0]?.text&&!d.result?.structuredContent){
        waiting=0
        info.textContent=d.result.content[0].text
        return
      }
      if(d.error||d.result?.isError||!d.result?.structuredContent){
        const review=!committing&&actions.quote
        failed()
        if(review)info.textContent=d.error?'ChatGPT could not reach this action. Refresh the ANF connection.':d.result?.content?.[0]?.text==='Refresh ticket options before reviewing.'?'Refresh ticket options and check the quantity.':'Review unavailable. Check My tickets or open Revel. No booking submitted.'
        return
      }
      waiting=0
      committing=false
      render(d.result)
    }
  })
  if(typeof ResizeObserver==='function')new ResizeObserver(()=>notify('ui/notifications/size-changed',
    {height:document.body.scrollHeight})).observe(document.body)
  notify('ui/initialize',{appInfo:{name:'ANF journeys',version:'2.0.0'},appCapabilities:{},protocolVersion:'2026-01-26'},true)
}
export const html=`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><style>
*{box-sizing:border-box}body{color-scheme:light dark;margin:0;padding:0;font:15px/1.45 system-ui;color:light-dark(#132f2a,#edf9f4)}
/* Keep the outer inset inside the embed even when the host resets body spacing. */
.journey{padding:16px;display:flow-root}
header{font-size:19px;font-weight:680}main{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-items:start}
article{min-width:0;grid-template-columns:minmax(0,1fr);border-radius:18px;padding:18px;border:1px solid #71978c66;display:grid;gap:9px;overflow-wrap:anywhere;background:#71a8930b}
h2{font-size:17px;margin:0}small,p{opacity:.8}form,.stepper{display:flex;align-items:center;gap:10px;justify-content:space-between;margin-top:10px}
input,button{font:inherit;min-height:42px;border:1px solid #71978c88;background:transparent;color:inherit;border-radius:11px;padding:9px 13px}
input{flex:1;min-width:0}button{cursor:pointer;font-weight:600}button:hover{background:#7fb99c25}button:disabled{opacity:.4;cursor:default}
.primary,button.primary:hover{background:#006b53;color:white}.success{grid-column:1/-1;background:#58be9226;border-radius:12px;padding:12px}
main>button{justify-self:start}.cover{display:block;width:100%;max-height:310px;object-fit:contain;border-radius:11px;background:#101a24}
article>*{min-width:0;max-width:100%}.tier{border-top:1px dashed #71978c80;padding-top:12px;font-size:17px}
.pass .qr{width:min(100%,296px);height:auto;justify-self:center;image-rendering:pixelated}
.pass code{font-size:15px;letter-spacing:.02em}.demo label{display:grid;gap:6px}.demo input{width:100%}
.demo{display:grid;gap:8px;border-top:1px solid #71978c55;margin-top:4px;padding-top:12px}
.demo small{font-weight:600}.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.pair button{min-width:0;padding-inline:6px}.stepper{margin:0;display:grid;grid-template-columns:44px minmax(0,1fr) 44px;text-align:center;font-variant-numeric:tabular-nums}
article button{min-height:44px}article button.primary{font-size:16px}h2{font-size:clamp(18px,3vw,22px);line-height:1.22;text-wrap:balance}
@media(max-width:420px){.journey{padding:12px}article{padding:12px}form,.stepper{gap:6px}}
[hidden]{display:none}</style><body dir="auto"><div class="journey"><header>ANF</header><form hidden><input required maxlength="160" aria-label="Event name" placeholder="Event or team name"><button class="primary">Search</button></form><p id="info" role="status"></p><main></main></div><script>(${mount.toString()})()</script></body></html>`
