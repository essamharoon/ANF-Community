import {blockEditor,editorCSS} from './block-editor.js'
import {cardLanguages,mount,css,markup} from './card-renderer.js'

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
    template:{},collection:Object.fromEntries(spec.defaults.fields.map((f,i)=>[f.key,'Sample value '+(i+1)]))
  }[type]||{name,start,status:'Active'}
  const pass=kind==='pass'?{...details,tier,reference:'DEMO-0015',number:'SAMPLE-15',
    matrix:Array.from({length:21},(_,i)=>Array.from({length:21},(_,j)=>Number((i*j+i+j)%7<3)).join(''))}:null
  const actions=['template','collection'].includes(type)?{}:{search:'search',details:'details',tickets:'tickets',view:'view',myTickets:'myTickets',quote:'quote',confirm:'confirm'}
  const data={structuredContent:{result:{kind:type==='search'?'events':type,rows:[row]}},
    _meta:{'anf/actions':actions,'anf/view':{type,designs,fields:spec.defaults.fields.map(f=>f.key)},'anf/confirmation':'sample','anf/handles':['sample']}}
  return {data,designs,pass,demo}
}

export async function mountCards(node,{api,esc:e,toast,role='owner'}){
  const {cards,scratch,defaultLanguage,translation}=await api('cards')
  const {tag,device}=cardLanguages()
  const browser=tag(navigator.language)||'en'
  cards.push(scratch)
  const providers=[...new Set(cards.map(c=>c.provider))].sort()
  let card=cards.find(c=>c.kind==='myTickets')||cards[0],draft,variant,phone=true,locale='',custom=''
  const get=s=>node.querySelector(s)
  const saved=()=>variant?.design||card.draft||card.published.design
  const dirty=()=>JSON.stringify(draft)!==JSON.stringify(saved())
  function open(next,selected){
    variant=selected
    card=next
    draft=structuredClone(saved())
    draw()
  }
  function draw(){
    const standalone=card.kind==='template'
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
      <label>Card · ${list.reduce((n,c)=>n+1+c.variants.length,0)}<select id="csCard">${list.map(c=>opt(c.id,c.name+(c.draft?' · Draft':''),c===card&&!variant)+c.variants.map(v=>opt(v.id,'↳ '+v.design.title,v===variant)).join('')).join('')}</select></label>
      <div class="row"><button id="csNew" ${role==='viewer'?'hidden':''}>＋ New card</button><button data-op="save">Save draft</button><button class="primary" data-op="publish">Publish</button></div>
    </div>
    <section class="panel pad stack" id="csCreate" hidden>
      <h2>Create a new card</h2>
      <div class="cs-style"><label>Card name<input id="csName" maxlength="160" placeholder="e.g. Order summary"></label>
      <label>Data source<select id="csSource">${cards.map(c=>opt(c.id,c.provider+' · '+c.name+' · '+c.route,c===card)).join('')}</select></label></div>
      ${scratch.variants.some(x=>x.design.blocks.length)?`<label>Start from<select id="csTemplate"><option value="">Blank canvas</option>${scratch.variants.filter(x=>x.design.blocks.length).map(x=>opt(x.id,x.design.title,false)).join('')}</select></label>`:''}
      <small>A new design is saved separately. The selected source keeps its current live card until you publish.</small>
      <div class="row"><button id="csCancel">Cancel</button><button id="csCreateSave" class="primary">Create card</button></div>
      <small id="csCreateError" role="alert"></small>
    </section>
    ${standalone?`<div class="panel pad stack"><b>Unbound design</b><small>Create a card here before connecting a service. After saving, choose New card, select an approved data source and pick the saved design under Start from.</small><a href="#importer">Connect an API</a></div>`:''}
    <div class="cs-grid" ${standalone&&!variant?'hidden':''}>
      <section class="panel pad stack">
        <div class="apart"><h2>${e(variant?.design.title||card.name)}</h2><span class="cs-live">${standalone?'Unbound':variant?'Source · v'+card.published.version:'Live · v'+card.published.version}</span></div>
        <small id="csStatus" role="status"></small>
        <label>Heading${input('title',draft.title,'Heading')}</label>
        <label>Card language<input data-prop="language" value="${e(draft.language||'')}" placeholder="${e(defaultLanguage||'Automatic · ChatGPT language')}" maxlength="64"></label>
        <small>Leave blank to follow ${e(defaultLanguage?'ANF ('+defaultLanguage+')':'ChatGPT')}. Enter a language code such as fr or ar to override.</small>
        ${card.sections.map(({key,label,initial})=>`
          <label class="row check"><input type="checkbox" data-prop="${e(key)}" ${(draft[key]??initial)?'checked':''}>${e(label)}</label>`).join('')}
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
        ${variant?'<button data-op="deletevariant">Delete saved design</button>':''}
      </section>
      <section class="cs-stage panel">
        <div class="apart"><h3>Canvas</h3><div class="row"><button id="csMode">Preview</button><button id="csPhone" aria-pressed="${phone}">Phone</button><button id="csWide" aria-pressed="${!phone}">Wide</button></div></div>
        <div class="apart"><small>Sample data · No live actions</small><label>Preview language<select id="csLanguage">${opt('','Browser · '+browser,!locale)}${opt('en','English',locale==='en')}${opt('ja','日本語',locale==='ja')}${opt('custom','Other…',locale==='custom')}</select></label>
        <label id="csOther" ${locale==='custom'?'':'hidden'}>Language code<input maxlength="64" value="${e(custom)}" placeholder="pt-BR"></label></div>
        <small id="csLocale" role="status"></small>
        <div id="csCanvas"></div>
      </section>
    </div>`
    if(standalone){
      get('[data-op=publish]').hidden=true
      get('[data-op=save]').hidden=!variant
      get('[data-op=copy]').closest('details').hidden=true
      get('[data-op=restore]').closest('details').hidden=true
    }
    if(role!=='owner')node.querySelectorAll('[data-op]').forEach(b=>{
      if(role!=='editor'||b.dataset.op!=='save')b.hidden=true
    })
    if(variant)node.querySelectorAll('[data-op=load],[data-op=restore]').forEach(b=>b.hidden=true)
    const canvas=get('#csCanvas'),shadow=canvas.attachShadow({mode:'open'})
    const editor=blockEditor({el:get('#csBlocks'),canvas,shadow,spec:card,draft,preview,esc:e,toast})
    let timer,seq=0
    function preview(packs=null){
      clearTimeout(timer)
      const rev=++seq
      const hint=locale==='custom'?tag(custom):locale||browser
      const language=tag(draft.language)||defaultLanguage||hint||browser
      const locked=!!(draft.language||defaultLanguage)
      get('#csLanguage').disabled=locked
      get('#csOther').hidden=locked||locale!=='custom'
      const status=get('#csLocale')
      const invalid=draft.language&&!tag(draft.language)||!locked&&!hint
      status.textContent=invalid?'Enter a valid language code.':(locked?'ANF · ':'Preview · ')+language
      if(!invalid&&!/^en(-|$)/.test(language)&&!packs){
        timer=setTimeout(async()=>{
          let result={}
          try{
            if(translation)result=(await api('cards',{previewLanguage:language,design:draft,source:card.id})).packs
            if(!result[language])result=await device(language,{[card.kind]:draft})
          }catch{}
          if(rev!==seq||!canvas.isConnected)return
          if(result[language])preview(result)
          else if(!/^ja(-|$)/.test(language))status.textContent+=' · Translation unavailable. Showing source labels.'
        },450)
      }
      get('#csStatus').textContent=dirty()?'Unsaved changes':variant?(!standalone&&JSON.stringify(card.published.design)===JSON.stringify(variant.design)?'Live · v'+card.published.version:'Saved design · '+card.name):card.draft?'Saved draft · Only visible in the console':'Viewing published version'
      get('[data-op=discard]').disabled=!dirty()&&(!!variant||!card.draft)
      canvas.classList.toggle('cs-phone',phone)
      const designs=Object.fromEntries(cards.filter(c=>c.route===card.route).map(c=>[c.kind,c===card?draft:c.published.design]))
      shadow.innerHTML='<style>'+css.replace('body{',':host{').replace('@media(max-width:420px)','@container (max-width:420px)')+':host{color-scheme:light;container-type:inline-size}header{overflow-wrap:anywhere}'+editorCSS+'</style>'+markup
      get('#csMode').textContent=editor.editing?'Preview':'Edit'
      mount(shadow,{...sample(card,designs),locale:hint,defaultLanguage,packs,edit:draft,targets:card.targets,interactive:!editor.editing})
      editor.decorate()
      shadow.querySelectorAll('button,input').forEach(el=>{
        if(editor.editing||!el.closest('.cell.button')&&!(draft.filterRows&&el.closest('form')))el.disabled=true
      })
    }
    preview()
    function select(next,v){
      if(!dirty()||confirm('Discard unsaved edits and switch cards?'))open(next,v)
      else draw()
    }
    get('#csProvider').onchange=ev=>select(cards.find(c=>c.provider===ev.target.value))
    get('#csOther input').oninput=ev=>{custom=ev.target.value;preview()}
    get('#csLanguage').onchange=ev=>{locale=ev.target.value;preview()}
    get('#csCard').onchange=ev=>{
      const id=ev.target.value
      const source=cards.find(c=>c.id===id||c.variants.some(v=>v.id===id))
      select(source,source.variants.find(v=>v.id===id))
    }
    node.oninput=({target:t})=>{
      if(!t.dataset.prop)return
      const [k,i,f]=t.dataset.prop.split('.')
      if(f)draft[k][i][f]=f==='visible'?t.checked:t.value
      else if(k==='language'&&!t.value.trim())delete draft.language
      else draft[k]=t.type==='checkbox'?t.checked:t.value
      for(const section of card.sections){
        if(!section.actions)continue
        const group=draft.actions.filter(a=>section.actions.includes(a.key))
        if(k==='actions'&&f==='visible'&&group.includes(draft.actions[i])){
          draft[section.key]=group.some(a=>a.visible)
          get('[data-prop="'+section.key+'"]').checked=draft[section.key]
        }
        if(k===section.key&&t.checked&&!group.some(a=>a.visible)){
          for(const a of group){
            a.visible=true
            get('[data-prop="actions.'+draft.actions.indexOf(a)+'.visible"]').checked=true
          }
        }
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
        get('#csCreate').hidden=false
        get('#csName').focus()
        return
      }
      if(b.id==='csCancel'){get('#csCreate').hidden=true;return}
      if(b.id==='csCreateSave'){
        const source=cards.find(c=>c.id===get('#csSource').value)
        const title=get('#csName').value.trim()
        if(!title){get('#csCreateError').textContent='Enter a card name.';return}
        if(dirty()&&!confirm('Discard unsaved edits and create a new card?'))return
        node.inert=true
        try{
          const result=await api('card',{id:source.id,revision:source.revision,op:'create',title,template:source===scratch?undefined:get('#csTemplate')?.value})
          Object.assign(source,result)
          open(source,source.variants.at(-1))
          toast('Card created')
        }catch(err){get('#csCreateError').textContent=err.message}
        finally{node.inert=false}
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
      if(op==='deletevariant'&&!confirm('Delete this saved design? The published card will stay live.'))return
      if(variant&&op==='discard'){if(confirm('Discard unsaved changes?'))open(card,variant);return}
      if(op==='remove'&&!confirm('Remove this saved copy? Your published version stays live.'))return
      if(['discard','restore','load'].includes(op)&&(dirty()||card.draft)&&!confirm('Replace your current draft and edits?'))return
      node.inert=true
      try{
        const result=await api('card',{op,id:card.id,revision:card.revision,version:Number(b.dataset.version),copy:b.dataset.copy,variant:op==='remove'?undefined:variant?.id,design:draft})
        Object.assign(card,{draft:undefined},result)
        variant=card.variants.find(v=>v.id===variant?.id)
        if(['copy','remove'].includes(op))draw()
        else open(card,variant)
        toast({deletevariant:'Design deleted',copy:'Copy saved',load:'Loaded as draft',remove:'Copy removed',save:'Draft saved',discard:'Edits discarded',restore:'Version loaded as draft',publish:'Card published · v'+card.published.version}[op])
      }catch(err){toast(err.message)}
      finally{node.inert=false}
    }
  }
  open(card)
}
