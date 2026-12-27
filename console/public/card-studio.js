import {blockEditor,editorCSS} from './block-editor.js'
import {mount,css,markup} from './card-renderer.js'

// Preview with public fixture art and fictional values. No MCP host, account
// information, usable QR codes or provider requests for personal data.
function sample(spec,designs){
  const {kind}=spec
  const name='M15 | Oman vs Saudi Arabia | Group A'
  const start='2027-12-28T19:30:00+03:00',tier='General Admission'
  const image='https://revel-api.eh4.me/media/anf27/fixtures/m15-frame-9eb48fed4b97.png'
  const details={name,start,venue:'Kingdom Arena',city:'Riyadh',image}
  const order={event:name,start,tier,quantity:1,currency:'SAR'}
  const demo=['resell','transfer'].includes(kind)?kind:null
  const type=demo?'myTickets':kind
  const row={
    search:{...details,id:'example'},details:{name,start,image,address:'Riyadh',end:'21:30'},
    tickets:{...details,event:name,name:tier,price:'0.00',currency:'SAR',price_type:'fixed',can_purchase:true,limit:1,open:'https://revel.eh4.me/events/demo/m15'},
    review:{...order,name:tier,image},receipt:{...order,status:'Confirmed',reference:'DEMO-0015'},
    myTickets:{name,start,tier,status:'active'},services:{name:'Profile',open:'https://revel.eh4.me/account/profile'},
    organizations:{name:'Sample organization',city:'Riyadh',open:'https://revel.eh4.me/organizations'},
    myInvoices:{name:'Sample invoice',status:'Paid',total:50,currency:'SAR'},
    collection:Object.fromEntries(spec.defaults.fields.map((f,i)=>[f.key,'Sample value '+(i+1)]))
  }[type]||{name,start,status:'Active'}
  const pass=kind==='pass'?{...details,tier,reference:'DEMO-0015',number:'SAMPLE-15',
    matrix:Array.from({length:21},(_,i)=>Array.from({length:21},(_,j)=>Number((i*j+i+j)%7<3)).join(''))}:null
  const actions=type==='collection'?{}:{search:'search',details:'details',tickets:'tickets',view:'view',myTickets:'myTickets',quote:'quote',confirm:'confirm'}
  const data={structuredContent:{result:{kind:type==='search'?'events':type,rows:[row]}},
    _meta:{'anf/actions':actions,'anf/view':{type,designs,fields:spec.defaults.fields.map(f=>f.key)},'anf/confirmation':'sample','anf/handles':['sample']}}
  return {data,designs,pass,demo}
}

export async function mountCards(node,{api,esc:e,toast,role='owner'}){
  const {cards}=await api('cards')
  if(!cards.length){
    node.innerHTML='<section class="panel pad stack"><h2>No shared cards yet</h2><p>Publish a read operation or share a read workflow. Its card will appear here automatically.</p><div class="row"><a href="#importer" class="btn primary">Connect an API</a><a href="#workflows" class="btn">Workflows</a></div></section>'
    return
  }
  const providers=[...new Set(cards.map(c=>c.provider))].sort()
  let card=cards.find(c=>c.kind==='myTickets')||cards[0],draft,phone=true
  const get=s=>node.querySelector(s)
  const saved=()=>card.draft||card.published.design
  const dirty=()=>JSON.stringify(draft)!==JSON.stringify(saved())
  function open(next){
    card=next
    draft=structuredClone(saved())
    draw()
  }
  function draw(){
    const list=cards.filter(c=>c.provider===card.provider)
    const opt=(v,text,on)=>`<option value="${e(v)}" ${on?'selected':''}>${e(text)}</option>`
    const input=(key,value,name)=>`<input data-prop="${key}" aria-label="${e(name)}" value="${e(value)}" maxlength="160" required>`
    function rows(group){
      return draft[group].map(({key,label,visible},i)=>{
        const field=group==='fields'
        const toggle=field?!card.fixed.includes(key):card.optional.includes(key)
        const edit=!field||card.editableLabels.includes(key)
        return `<div class="cs-binding">
          ${toggle?`<input type="checkbox" aria-label="Show ${e(key)}" data-prop="${group}.${i}.visible" ${visible?'checked':''}>`:''}
          <div>${edit?`<small>${e(key)}</small>${input(group+'.'+i+'.label',label,key+' label')}`:`<span>${e(label)}</span>`}</div>
          ${field&&card.kind==='collection'&&i?`<button class="plain" aria-label="Move ${e(key)} up" data-up="${i}">↑</button>`:''}
        </div>`
      }).join('')
    }
    node.innerHTML=`<div class="panel pad cs-select">
      <label>Service provider<select id="csProvider">${providers.map(p=>opt(p,p,p===card.provider)).join('')}</select></label>
      <label>Card · ${list.length}<select id="csCard">${list.map(c=>opt(c.id,c.name+(c.draft?' · Draft':''),c===card)).join('')}</select></label>
      <div class="row"><button id="csNew">＋ New card</button><button data-op="save">Save draft</button><button class="primary" data-op="publish">Publish</button></div>
    </div>
    <div class="cs-grid">
      <section class="panel pad stack">
        <div class="apart"><h2>${e(card.name)}</h2><span class="cs-live">Live · v${card.published.version}</span></div>
        <small id="csStatus" role="status"></small>
        <label>Heading${input('title',draft.title,'Heading')}</label>
        ${['showSearch','showDemo'].filter(key=>key in card.defaults).map(key=>`
          <label class="row check"><input type="checkbox" data-prop="${key}" ${(draft[key]??card.defaults[key])?'checked':''}>
          ${key==='showSearch'?'Show event search':'Show demo actions'}</label>`).join('')}
        <div id="csBlocks" class="stack tight"></div>
        <details><summary>Appearance</summary>
        <div class="cs-style"><label>Accent<input type="color" data-prop="color" value="${e(draft.color)}"></label>
        <label>Spacing<select data-prop="spacing">${['compact','standard','airy'].map(s=>opt(s,s[0].toUpperCase()+s.slice(1),draft.spacing===s)).join('')}</select></label></div>
        </details>
        <details><summary>Service settings</summary>
        ${draft.fields.length?`<div><h3>Data fields</h3>${rows('fields')}</div>`:''}
        ${draft.actions.length?`<div><h3>Actions</h3>${rows('actions')}</div>`:''}
        <small>Only approved fields and actions are available. Access rules and required confirmation steps stay in place.</small>
        </details>
        <details><summary>Saved cards · ${card.library.length}</summary>
          <small>Keep reusable copies for this source. One design is live at a time.</small>
          <button data-op="copy">Save a copy</button>
          ${card.library.map(c=>`<div class="apart"><strong>${e(c.title)}</strong><div class="row"><button data-op="load" data-copy="${c.id}">Load</button><button data-op="remove" data-copy="${c.id}">Remove</button></div></div>`).join('')}
        </details>
        <details><summary>Version history</summary><div class="stack tight">
        ${card.versions.map(v=>`<div class="apart"><small>v${v.version} · ${e(v.title)} · ${v.at?new Date(v.at).toLocaleString():'Original'}</small><button data-op="restore" data-version="${v.version}">Load as draft</button></div>`).join('')}
        </div></details>
        <small>Source · <code>${e(card.route)}</code></small>
        <button data-op="discard">Discard edits</button>
      </section>
      <section class="cs-stage panel">
        <div class="apart"><h3>Canvas</h3><div class="row"><button id="csMode">Preview</button><button id="csPhone" aria-pressed="${phone}">Phone</button><button id="csWide" aria-pressed="${!phone}">Wide</button></div></div>
        <small>Sample data · No live actions</small>
        <div id="csCanvas"></div>
      </section>
    </div>`
    if(role!=='owner')node.querySelectorAll('[data-op]').forEach(b=>{
      if(role!=='editor'||b.dataset.op!=='save')b.hidden=true
    })
    const canvas=get('#csCanvas'),shadow=canvas.attachShadow({mode:'open'})
    const editor=blockEditor({el:get('#csBlocks'),canvas,shadow,spec:card,draft,preview,esc:e,toast})
    function preview(){
      get('#csStatus').textContent=dirty()?'Unsaved changes':card.draft?'Saved draft · Only visible in the console':'Viewing published version'
      get('[data-op=discard]').disabled=!dirty()&&!card.draft
      canvas.classList.toggle('cs-phone',phone)
      const designs=Object.fromEntries(cards.filter(c=>c.route===card.route).map(c=>[c.kind,c===card?draft:c.published.design]))
      shadow.innerHTML='<style>'+css.replace('body{',':host{').replace('@media(max-width:420px)','@container (max-width:420px)')+':host{color-scheme:light;container-type:inline-size}header{overflow-wrap:anywhere}'+editorCSS+'</style>'+markup
      get('#csMode').textContent=editor.editing?'Preview':'Edit'
      mount(shadow,{...sample(card,designs),edit:draft,targets:card.targets,interactive:!editor.editing})
      editor.decorate()
      shadow.querySelectorAll('button,input').forEach(el=>{
        if(editor.editing||!el.closest('.cell.button'))el.disabled=true
      })
    }
    preview()
    function select(next){
      if(!dirty()||confirm('Discard unsaved edits and switch cards?'))open(next)
      else draw()
    }
    get('#csProvider').onchange=ev=>select(cards.find(c=>c.provider===ev.target.value))
    get('#csCard').onchange=ev=>select(cards.find(c=>c.id===ev.target.value))
    node.oninput=({target:t})=>{
      if(!t.dataset.prop)return
      const [k,i,f]=t.dataset.prop.split('.')
      if(f)draft[k][i][f]=f==='visible'?t.checked:t.value
      else draft[k]=t.type==='checkbox'?t.checked:t.value
      if(card.kind==='myTickets'&&k==='actions'&&f==='visible'&&draft.actions[i].key!=='view'){
        draft.showDemo=draft.actions.some(a=>a.key!=='view'&&a.visible)
        get('[data-prop="showDemo"]').checked=draft.showDemo
      }
      if(k==='showDemo'&&t.checked&&draft.actions.every(a=>a.key==='view'||!a.visible)){
        draft.actions.forEach((a,index)=>{
          if(!['resell','transfer'].includes(a.key))return
          a.visible=true
          get('[data-prop="actions.'+index+'.visible"]').checked=true
        })
      }
      preview()
    }
    node.onclick=async({target})=>{
      const b=target.closest('button')
      if(!b)return
      if(b.id==='csMode'){
        editor.toggle()
        return
      }
      if(b.id==='csNew'){
        const name=prompt('New card for '+card.provider+' · '+card.name+'. Your published version stays live until you publish this design.','Untitled card')
        if(!name?.trim())return
        if((dirty()||card.draft)&&!confirm('Start a new design here? Save a copy first if you want to reuse these edits.'))return
        draft=structuredClone(card.defaults)
        draft.title=name.trim().slice(0,160)
        draft.blocks=card.locked?[{type:'native',span:2,align:'start'}]:[]
        draw()
        return
      }
      if(b.id==='csPhone'||b.id==='csWide'){
        phone=b.id==='csPhone'
        get('#csPhone').setAttribute('aria-pressed',phone)
        get('#csWide').setAttribute('aria-pressed',!phone)
        return preview()
      }
      if(b.dataset.up){
        const i=Number(b.dataset.up)
        draft.fields.splice(i-1,0,...draft.fields.splice(i,1))
        return draw()
      }
      const op=b.dataset.op
      if(!op)return
      if(['publish','save','copy'].includes(op)&&draft.blocks?.some(b=>b.type==='button'&&!card.targets.some(t=>t.id===b.target)))return toast('Choose an API action for each button.')
      if(op==='publish'&&!confirm('Publish “'+draft.title+'” for '+card.provider+' · '+card.name+'? New results will use this design.'))return
      if(op==='remove'&&!confirm('Remove this saved copy? Your published version stays live.'))return
      if(['discard','restore','load'].includes(op)&&(dirty()||card.draft)&&!confirm('Replace your current draft and edits?'))return
      node.inert=true
      try{
        const result=await api('card',{op,id:card.id,revision:card.revision,version:Number(b.dataset.version),copy:b.dataset.copy,design:draft})
        Object.assign(card,{draft:undefined},result)
        if(['copy','remove'].includes(op))draw()
        else open(card)
        toast({copy:'Copy saved',load:'Loaded as draft',remove:'Copy removed',save:'Draft saved',discard:'Edits discarded',restore:'Version loaded as draft',publish:'Card published · v'+card.published.version}[op])
      }catch(err){toast(err.message)}
      finally{node.inert=false}
    }
  }
  open(card)
}
