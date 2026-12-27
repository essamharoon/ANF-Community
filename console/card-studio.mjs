import {cardLanguages} from './public/card-renderer.js'
import {revelSections} from './revel-cards.mjs'
import {destinations,layoutOptions,layout,bindActions} from './card-layout.mjs'
import {randomUUID,createHash} from 'node:crypto'
import {check} from './connectors.mjs'

// Only approved read routes have a card. Nested screens belong to their parent
// route and cannot be rebound to a different service, action or credential.
const screens={
  search:['Event search',['image','start','venue','city'],{details:'Event details',tickets:'Compare tickets'}],
  details:['Event details',['image','start','address','end'],{tickets:'Compare tickets'}],
  tickets:['Ticket selection',['image','start','venue','city'],{quote:'Review free reservation'}],
  review:['Booking confirmation',['image'],{edit:'Edit selection'}],
  receipt:['Booking receipt',['start'],{}],
  myTickets:['My Tickets',['start','tier'],{view:'View Ticket',resell:'Resell',transfer:'Transfer'}],
  pass:['View Ticket',['image','number'],{back:'Back to My Tickets'}],
  resell:['Resell',['price'],{submit:'Submit',cancel:'Cancel',done:'Done'}],
  transfer:['Transfer',['email'],{submit:'Submit',cancel:'Cancel',done:'Done'}]
}
const nested={tickets:['review','receipt'],myTickets:['pass','resell','transfer']}
const labels={image:'Event artwork',number:'Ticket no.',price:'Resale price (SAR)',email:'Recipient email',start:'Start time',end:'End time',tier:'Category'}
const optional=new Set(['details','tickets','resell','transfer','view'])
function definitions(live,route,targets){
  if(route.proposal)return []
  const source=(route.flow?live.flows:live.apps).find(x=>x.id===route.app)
  if(!source)return []
  const op=route.flow?source.steps.at(-1):source.ops.find(o=>o.name===route.name)
  const type=route.journey||'collection'
  const scope=createHash('sha256').update(JSON.stringify([source.base,route.id,route.app,type,op.path,op.columns])).digest('hex')
  return [type,...(nested[type]||[])].map(kind=>{
    const generic=kind==='collection'
    const [name,keys,buttons]=screens[kind]||[route.title,generic?op.columns:op.columns.filter(k=>['start','tier','address','city','venue'].includes(k)),{}]
    const fields=keys.map(key=>({key,label:generic?key.replaceAll('_',' '):labels[key]||key[0].toUpperCase()+key.slice(1),visible:true}))
    const actions=Object.entries(buttons).map(([key,label])=>({key,label,visible:true}))
    const title=kind===type?route.title:({pass:'My ticket',review:'Review reservation',receipt:'Reservation confirmed'})[kind]||name
    const sections=generic?[
      {key:'filterRows',label:'Search displayed results',initial:false},
      {key:'showActions',label:'Show custom action buttons',initial:true}
    ]:revelSections(kind)
    return {sections,...layoutOptions(kind,op,source,targets),id:scope+':'+kind,kind,provider:route.journey?'Revel':new URL(source.base).host,name,route:route.id,
      editableLabels:generic?keys:keys.filter(k=>['number','price','email'].includes(k)),
      fixed:keys.filter(k=>['price','email'].includes(k)&&!generic),optional:Object.keys(buttons).filter(k=>optional.has(k)),
      defaults:{...Object.fromEntries(sections.map(x=>[x.key,x.initial])),title,color:'#006b53',spacing:'standard',fields,actions}}
  })
}
function validate(spec,input){
  const label=s=>{
    check(typeof s==='string'&&s.trim()&&s.length<=160&&!/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(s),'Use a short, non-empty label.')
    return s.trim()
  }
  check(input&&typeof input.color==='string'&&/^#[a-f0-9]{6}$/i.test(input.color)&&['compact','standard','airy'].includes(input.spacing),'Check the card appearance.')
  function items(key){
    const source=spec.defaults[key],list=input[key]
    check(Array.isArray(list)&&list.length===source.length&&new Set(list.map(v=>v?.key)).size===source.length)
    return list.map((v,i)=>{
      const original=source.find(f=>f.key===v?.key)
      check(original&&typeof v.visible==='boolean'&&(spec.kind==='collection'||original===source[i]),'Check approved bindings.')
      const field=key==='fields'
      check(v.visible||(field?!spec.fixed.includes(v.key):spec.optional.includes(v.key)),'Required card control.')
      return {key:v.key,label:field&&!spec.editableLabels.includes(v.key)?original.label:label(v.label),visible:v.visible}
    })
  }
  if(spec.kind==='template'&&input.blocks!==undefined)check(Array.isArray(input.blocks)&&input.blocks.every(b=>['text','heading','badge','space','divider'].includes(b.type)),'Use static blocks before binding a source.')
  const fields=items('fields')
  check(spec.kind!=='collection'||fields.some(f=>f.visible),'Show at least one field.')
  const sections={}
  for(const {key} of spec.sections){
    check(input[key]===undefined||typeof input[key]==='boolean','Invalid section visibility.')
    sections[key]=input[key]??spec.defaults[key]
  }
  const language=cardLanguages().tag(input.language)
  check(input.language===undefined||input.language===''||language,'Use a language code such as fr or zh-TW, or leave it blank for automatic selection.')
  return {...(language?{language}:{}),...sections,...layout(spec,input.blocks,label),title:label(input.title),color:input.color,spacing:input.spacing,fields,actions:items('actions')}
}
const scratch={id:'standalone',route:'unbound',kind:'template',provider:'Unbound designs',name:'Blank canvas',
  sections:[],bindings:[],targets:[],fixed:[],optional:[],editableLabels:[],locked:false,artwork:false,
  defaults:{title:'Untitled card',color:'#006b53',spacing:'standard',fields:[],actions:[],blocks:[]}}
export function cardStudio({translator,current,read,save,tx,log,action}){
  const key=id=>'card:'+id
  const record=spec=>read(key(spec.id),{revision:0,history:[{version:1,at:null,design:spec.defaults}]})
  function catalog(){
    const live=current(),targets=destinations(live)
    return live.extra.flatMap(route=>definitions(live,route,targets))
  }
  function summary(spec){
    const {revision,history,draft,variants=[],library=[]}=record(spec)
    return {...spec,revision,draft,variants,published:history[0],versions:history.map(({version,at,design})=>({version,at,title:design.title})),
      library:library.map(({id,design})=>({id,title:design.title}))}
  }
  action('cards',async({previewLanguage,design,source}={})=>{
    if(previewLanguage){
      const locale=cardLanguages().tag(previewLanguage)
      check(locale&&design,'Invalid preview language.')
      const spec=source===scratch.id?scratch:catalog().find(c=>c.id===source)
      check(spec,'Choose a card to preview.')
      const view=await translator.localize({locale,designs:{[spec.kind]:design}},spec.provider)
      return {packs:view.packs||{}}
    }
    return {cards:catalog().map(summary),scratch:summary(scratch),defaultLanguage:translator?.defaultLanguage,translation:translator?.enabled}
  })
  action('card',({id,revision,op,design,version,copy,variant,title,template},res)=>tx(()=>{
    const spec=id===scratch.id?scratch:catalog().find(c=>c.id===id)
    check(spec,'Card mapping changed. Reload Card Studio.')
    const state=record(spec)
    check(revision===state.revision,'Another edit was saved. Reload Card Studio before continuing.')
    check(['create','deletevariant','save','publish','restore','discard','copy','load','remove'].includes(op))
    state.library??=[]
    state.variants??=[]
    const selected=state.variants.find(x=>x.id===variant)
    if(variant!==undefined)check(selected&&['save','publish','deletevariant','copy'].includes(op),'Choose a saved design.')
    if(spec===scratch)check(op==='create'||selected&&['save','deletevariant'].includes(op),'Bind a data source before publishing.')
    if(op==='create'){
      check(state.variants.length<20,'This source already has 20 designs.')
      const clean=validate(spec,{...spec.defaults,title,blocks:undefined})
      check(!state.variants.some(x=>x.design.title===clean.title),'Choose another card name.')
      clean.blocks=spec.locked?[{type:'native',span:2,align:'start'}]:[]
      if(template){
        const base=record(scratch).variants?.find(x=>x.id===template)?.design
        check(base?.blocks?.length&&spec!==scratch,'Choose a saved template with content.')
        const blocks=[...base.blocks,...clean.blocks]
        Object.assign(clean,validate(spec,{...clean,language:base.language,color:base.color,spacing:base.spacing,blocks}))
      }
      state.variants.push({id:randomUUID(),design:clean})
    }
    if(op==='deletevariant'){
      check(selected,'Choose a saved design.')
      state.variants=state.variants.filter(x=>x!==selected)
    }
    if(selected&&['save','publish'].includes(op))selected.design=validate(spec,design)
    if(op==='copy'){
      check(state.library.length<20,'This source already has 20 saved cards.')
      state.library.push({id:randomUUID(),design:validate(spec,design)})
    }
    if(op==='remove'||op==='load'){
      const index=state.library.findIndex(c=>c.id===copy)
      check(index!==-1,'Saved card unavailable.')
      if(op==='load')state.draft=validate(spec,state.library[index].design)
      else state.library.splice(index,1)
    }
    if(op==='restore')state.draft=validate(spec,state.history.find(h=>h.version===version)?.design)
    if(op==='save'&&!selected)state.draft=validate(spec,design)
    if(op==='publish'){
      state.history.unshift({version:state.history[0].version+1,at:Date.now(),design:validate(spec,design)})
      state.history.length=Math.min(20,state.history.length)
    }
    if(op==='publish'&&!selected||op==='discard')delete state.draft
    state.revision++
    save(key(id),state)
    log(res?.locals?.member?'Team '+res.locals.member.id:'Owner','Card '+op+' · '+spec.name,'success',id)
    return summary(spec)
  }))
  return (route,tools=new Map())=>{
    const live=current()
    return Object.fromEntries(definitions(live,route,destinations(live)).map(spec=>
      [spec.kind,bindActions(record(spec).history[0].design,spec,tools)]))
  }
}
