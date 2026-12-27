import {createHash} from 'node:crypto'
import {check} from './connectors.mjs'

const special={
  review:['event','tier','quantity','start','currency'],
  receipt:['event','tier','quantity','start','reference','status'],
  pass:['name','tier','number','reference','start','image'],
  resell:[],transfer:[]
}
const sourceOf=(live,r)=>(r.flow?live.flows:live.apps).find(x=>x.id===r.app)
export function destinations(live){
  const byOrigin=new Map()
  for(const route of live.extra){
    if(route.journey?.startsWith('my'))continue
    const source=sourceOf(live,route)
    if(!source)continue
    const origin=new URL(source.base).origin
    const args=route.args.map(a=>({name:a.name,label:a.label||a.name}))
    const signature=[source.base,route.id,route.app,route.proposal,args,route.flow?
      source.steps.map(s=>[s.method,s.path,s.columns]):source.ops.find(o=>o.name===route.name)?.path]
    const id=createHash('sha256').update(JSON.stringify(signature)).digest('hex')
    if(!byOrigin.has(origin))byOrigin.set(origin,[])
    byOrigin.get(origin).push({id,route:route.id,title:route.title,proposal:!!route.proposal,args})
  }
  return byOrigin
}
export function layoutOptions(kind,op,source,targets){
  const fields=special[kind]||[...new Set([...op.columns,...(['details','tickets','search'].includes(kind)?['image']:[]),
    ...(kind==='tickets'?['start','venue','city']:[])])]
  const locked=['review','receipt','pass','resell','transfer','tickets','myTickets'].includes(kind)
  return {bindings:fields,locked,targets:locked||kind.startsWith('my')?[]:targets.get(new URL(source.base).origin)||[],
    artwork:['details','tickets','search','pass'].includes(kind)}
}
export function layout(spec,blocks,label){
  if(blocks===undefined)return {}
  check(Array.isArray(blocks)&&blocks.length>0&&blocks.length<=24,'Add between 1 and 24 blocks.')
  const native=blocks.filter(b=>b?.type==='native').length
  check(native<=1&&(!spec.locked||native===1),'Keep one protected service block.')
  check(blocks.some(b=>!['divider','space'].includes(b?.type)),'Add a content block.')
  const result=blocks.map(b=>{
    check(b&&[1,2].includes(b.span)&&['start','center','end'].includes(b.align),'Invalid block layout.')
    const {type,span,align}=b
    const base={type,span,align}
    if(b.when){
      check(type!=='native'&&spec.bindings.includes(b.when)&&['present','empty','equals'].includes(b.match),'Invalid visibility condition.')
      Object.assign(base,{when:b.when,match:b.match})
      if(b.match==='equals')base.expected=label(b.expected)
    }
    if(['native','divider','space'].includes(type))return {...base,span:2}
    if(type==='image'){
      check(spec.artwork,'Choose an approved image source.')
      return {...base,key:'image'}
    }
    if(type==='button'){
      const target=spec.targets.find(t=>t.id===b.target)
      check(target&&Array.isArray(b.inputs)&&b.inputs.length===target.args.length,'Select an approved action and map its inputs.')
      const inputs=target.args.map((a,i)=>{
        const key=b.inputs[i]
        check(key===''||spec.bindings.includes(key),'Choose an approved input field.')
        return key
      })
      return {...base,text:label(b.text),target:target.id,inputs,primary:b.primary===true}
    }
    check(['heading','text','badge','field','date','number'].includes(type),'Unknown block.')
    check(spec.bindings.includes(b.key)||(['heading','text','badge'].includes(type)&&b.key===''),'Choose an approved field.')
    return {...base,key:b.key,text:b.key&&!b.text?'':label(b.text)}
  })
  return {blocks:result}
}

// Resolve references afresh on every result. Only tools in this user's
// current grant are addressable. A removed or remapped target disappears.
export function bindActions(design,spec,tools){
  if(!design.blocks)return design
  return {...design,blocks:design.blocks.flatMap(block=>{
    if(block.type!=='button')return [block]
    const target=spec.targets.find(t=>t.id===block.target)
    const tool=target&&tools.get(target.route)
    if(!tool)return []
    return [{...block,call:{tool,title:target.title,args:target.args,proposal:target.proposal}}]
  })}
}
