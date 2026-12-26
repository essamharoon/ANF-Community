import test from 'node:test'
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {inventory,journeys,buildJourney,runJourney} from './revel-journeys.mjs'
import {html} from './revel-cards.mjs'
import {resolveStep} from './flow-schema.mjs'
import {installAssistant} from './assistant.mjs'

const base='https://revel-api.eh4.me'
const draft={base,id:'source',rows:['/api/events/','/api/events/{event_id}','/api/events/{event_id}/tickets/tiers',
  '/api/organizations/','/api/auth/login','/api/event-admin/{event_id}/tickets'].map(path=>({method:'GET',path,title:'Example'}))}
const event={id:'ba217603-379d-4eaf-af68-f85cfbc5070c',name:'Saudi Arabia vs Palestine',slug:'opening',organization:{slug:'club'},visibility:'public'}
const planFor=journey=>buildJourney(draft,{...journeys(draft).find(p=>p.journey===journey),share:true},base)
const first=(plan,search,send)=>runJourney(plan,plan.steps[0],resolveStep(plan,plan.steps[0],{s1_search:search},[]),send)

test('All imported routes are reviewed, templates only target the intended deployment',()=>{
  const result=inventory(draft,()=>false)
  assert.equal(result.rows.length,draft.rows.length)
  assert.equal(result.plans.length,5)
  assert.equal(result.rows.at(-1).mode,'Restricted')
  assert.equal(journeys({...draft,base:base+'.example.org'}).length,0)
  assert.equal(journeys({...draft,base:'',source:base+'/api/openapi.json'}).length,5)
  assert.throws(()=>buildJourney(draft,{...result.plans[0],share:true,propose:true},base))
  assert.ok(result.links.every(x=>new URL(x.open).origin==='https://revel.eh4.me'))
})

test('Event titles are filtered across pages, duplicate IDs collapse, private rows and continuation URLs stay out',async()=>{
  const plan=planFor('details')
  const calls=[]
  const result=await first(plan,'saudi',async url=>{
    calls.push(url.href)
    assert.equal(url.origin,base)
    assert.equal(url.searchParams.get('page'),String(calls.length))
    return {count:21,next:'https://untrusted.example.org',results:calls.length===1?
      [{...event,name:'Other',description:'Saudi'},{...event,visibility:'private'},{...event,slug:'../../admin'}]:[event,event]}
  })
  assert.equal(calls.length,2)
  assert.equal(result.rows.length,1)
  const step=plan.steps[1],request=resolveStep(plan,step,{},[result])
  request.event=result.rows[0]
  assert.equal(request.url.href,base+'/api/events/'+event.id)
  const info=await runJourney(plan,step,request,async()=>({...event,address:'Venue',phone:'secret'}))
  assert.equal(info.rows[0].address,'Venue')
  assert.ok(!JSON.stringify(info).includes('secret'))
  await assert.rejects(runJourney(plan,step,request,async()=>({...event,visibility:'private'})))
  let n=0
  const limited=await first(plan,'Saudi',async()=>{n++;return {count:999,results:[event]}})
  assert.equal(n,5)
  assert.ok(limited.truncated)
})

test('Organization search only returns reviewed fields',async()=>{
  const result=await first(planFor('organizations'),'club',async url=>{
    assert.equal(url.pathname,'/api/organizations/')
    return {results:[{name:'Club',slug:'club',visibility:'public',city:{name:'Riyadh'},hidden:'secret'}]}
  })
  assert.deepEqual(result.rows,[{name:'Club',city:'Riyadh',open:'https://revel.eh4.me/organizations?search=Club'}])
})

test('A model cannot omit the name lookup, add arbitrary paths or change the public credential policy',async()=>{
  const actions={}
  let reply={steps:[{id:3,fields:['price'],inputs:[]}],issues:[]}
  installAssistant({action:(k,fn)=>actions[k]=fn,read:(k,d)=>k==='drafts'?[draft]:d,active:()=>true,diagnostics:()=>[],log:()=>{},
    env:{ANF_AI_PROVIDER:'openai',ANF_AI_MODEL:'test',ANF_AI_KEY:'test-only'},
    send:async(url,opts)=>{
      assert.doesNotMatch(opts.body,/event-admin|revel-api.eh4.me/)
      return Response.json({choices:[{message:{content:JSON.stringify(reply)}}]})
    }})
  const req={draft:draft.id,mode:'connect',goal:'Buy tickets',ai:true,confirm:true}
  const run=opts=>actions.aiplan({...req,...opts},{locals:{sid:'owner'}})
  assert.deepEqual((await run()).plans.map(p=>p.journey),['search','tickets'])
  reply={steps:[{id:80,fields:[],inputs:[]}],issues:[]}
  await assert.rejects(run())
  const all=await run({ai:false,goal:'All services'})
  assert.ok(all.plans.length===5&&all.plans.every(p=>p.auth==='none'&&!p.write))
})

test('Card host receives explicit tool calls and trusted navigation only',()=>{
  const messages=[]
  const element=()=>({children:[],append(child){this.children.push(child)},replaceChildren(){this.children=[]}})
  const list=element(),form=element(),info=element(),parent={postMessage:x=>messages.push(x)}
  let emit
  const doc={querySelector:s=>s==='main'?list:form,getElementById:()=>info,createElement:element}
  runInNewContext(html.split('<script>')[1].split('</script>')[0],{document:doc,URL,parent,
    window:{addEventListener:(name,f)=>emit=data=>f({source:parent,data:{...data,jsonrpc:'2.0'}})}})
  assert.equal(messages[0].method,'ui/initialize')
  emit({id:1,result:{}})
  emit({method:'ui/notifications/tool-result',params:{_meta:{'anf/actions':{tickets:'approved'}},
    structuredContent:{result:{kind:'events',rows:[{...event,open:'https://revel.eh4.me/events/club/opening'},{name:'unsafe',open:'https://untrusted.example.org'}]}}}})
  assert.equal(list.children[1].children.length,1)
  const buttons=list.children[0].children.filter(x=>x.onclick)
  buttons[0].onclick()
  assert.equal(messages.at(-1).params.name,'approved')
  assert.equal(messages.at(-1).params.arguments.s1_search,event.name)
  buttons[1].onclick()
  assert.equal(messages.at(-1).method,'ui/open-link')
})

test('Ticket picker carries trusted public artwork and the tighter event or tier limit',async()=>{
  const plan=planFor('tickets')
  const result=await first(plan,'Saudi',async()=>({results:[{...event,cover_art:'/media/anf27/fixtures/m01.png',max_tickets_per_user:1}]}))
  const step=plan.steps[1],request=resolveStep(plan,step,{},[result])
  request.event=result.rows[0]
  const tiers=await runJourney(plan,step,request,async()=>[{name:'General Admission',max_tickets_per_user:3}])
  assert.equal(tiers.rows[0].limit,1)
  assert.equal(tiers.rows[0].image,base+'/media/anf27/fixtures/m01.png')
  const external=await first(plan,'Saudi',async()=>({results:[{...event,cover_art:'https://untrusted.example/image.png'}]}))
  assert.equal(external.rows[0].image,undefined)
})
