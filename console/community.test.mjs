import {test} from 'node:test'
import assert from 'node:assert/strict'
import {examples} from './public/builder.js'
import {applyDesign,layouts,renderView,validateDesign} from './public/views.js'
import {inventory,prepareDraft,proposal,compile,target} from './connectors.mjs'

test('Unrelated application schemas use the same connector, scoped handler and display path',async()=>{
 for(const [i,{op,rows,view}] of examples.entries()){
   const spec={openapi:'3.1.0',info:{title:op.label},paths:{'/items/':{get:{parameters:[
     {name:'latitude',in:'query',required:true,schema:{type:'number'}}
   ]}}}}
   const d=inventory(spec)
   prepareDraft(spec,d)
   const app=proposal({...d,id:'fixture'+i},{base:'https://api.example.org',service:'source'+i,
     ops:[{...op,layout:'cards',path:'/items/',name:'search',root:'data.items'}]})
   const read=async url=>{
     assert.equal(url.href,'https://api.example.org/items/?latitude=-23.094')
     return {data:{items:rows.map(r=>({...r,privateField:'never expose'}))}}
   }
   const id=app.service+'.search'
   const service=compile(app,read,()=>({[id]:view}))
   const result=await service.service.capabilities.search.handler({latitude:'-23.094'})
   assert.deepEqual(result.rows,rows)
   assert.doesNotMatch(JSON.stringify(result),/never expose/)
   assert.ok(result.text)
   assert.match(renderView(result),view.locale==='ar'?/dir="rtl"/:/dir="ltr"/)
   for(const layout of layouts)assert.ok(renderView({...result,presentation:{...result.presentation,layout}}))
   for(const latitude of ['1.2.3','1e999','NaN','?a',' 4'])assert.throws(()=>target(app,app.ops[0],{latitude}))
   assert.throws(()=>proposal({...d,id:'fixture'+i},{base:app.base,service:app.service,ops:[{...app.ops[0],root:'session.private'}]}))
 }
})
test('Presentation accepts only approved fields, escaped text and a fixed set of styles',()=>{
 const {view,op}=examples[0]
 const rows=[{product:'<script>alert(1)</script>',price:0,stock:false}]
 for(const layout of layouts){
   const output=applyDesign({rows,presentation:op},{...view,layout,title:'<b>Header</b>'})
   const html=renderView(output)
   assert.doesNotMatch(html,/<script>|<b>Header/)
   assert.match(html,/&lt;script&gt;/)
   assert.match(html,/false/)
   assert.match(html,/\$0\.00/)
 }
 for(const patch of [{layout:'html'},{color:'red'},{fields:view.fields.slice(1)},{fields:view.fields.map(()=>view.fields[0])},{direction:'javascript'},{locale:'x'}])
   assert.throws(()=>validateDesign({...view,...patch},op.columns))
})

test('A reviewed price GET uses visible IDs, limits requests and preserves zero and multiple currencies',async()=>{
 const list='/products',path='/products/{sku}/offers'
 const group={type:'array',items:{type:'object',properties:{code:{type:'string'},title:{type:'string'},token:{type:'string'}}}}
 const schema={type:'object',properties:{entries:group}}
 const spec={openapi:'3.1.0',paths:{
   [list]:{get:{responses:{200:{content:{'application/json':{schema}}}}}},
   [path]:{get:{parameters:[{in:'path',name:'sku',required:true,schema:{type:'string'}}]}},
   '/staff':{get:{security:[{Staff:[]}]}}
 }}
 const draft=inventory(spec)
 prepareDraft(spec,draft)
 assert.equal(draft.rows[0].collection,'entries')
 assert.deepEqual(draft.rows[0].suggestions,['code','title'])
 const prices={path,source:'code',root:'offers',amount:'cost',currency:'unit',confirm:true}
 const map=details=>proposal({...draft,id:'fixture'},{service:'catalog',base:'https://catalog.example.org',
   ops:[{path:list,name:'browse',label:'Browse',root:'entries',layout:'cards',color:'#111111',columns:['title','code'],prices:details}]})
 for(const patch of [{confirm:false},{source:'internal'},{path:'/staff'},{path:'https://other.example.org'},{amount:'token'}])
   assert.throws(()=>map({...prices,...patch}))
 const app=map(prices)
 assert.equal(app.ops[0].anonymous,true)
 const calls=[]
 let ids=['A','A','B','C','D','E']
 const service=compile(app,async url=>{
   assert.equal(url.origin,app.base)
   calls.push(url.pathname)
   if(url.pathname===list)return {entries:ids.map(code=>({title:'Item',code,internal:1}))}
   return {offers:url.pathname.includes('/B/')?[]:[{cost:'0.00',unit:'eur',private:1},{cost:15,unit:'USD'}]}
 })
 const invoke=()=>service.service.capabilities.browse.handler({})
 const out=await invoke()
 assert.equal(out.truncated,true)
 assert.equal(out.rows.length,5)
 assert.equal(calls.length,5)
 assert.deepEqual(out.rows[0],{title:'Item',code:'A',price:'0.00 EUR, 15 USD'})
 assert.equal(out.rows[2].price,'Unavailable')
 ids=['../escape']
 await assert.rejects(invoke())
 assert.equal(calls.length,6)
 schema.properties.other=group
 const ambiguous=inventory(spec)
 prepareDraft(spec,ambiguous)
 assert.equal(ambiguous.rows[0].collection,undefined)
})

test('Related GETs project reviewed fields from a library schedule by path or query',async()=>{
 for(const location of ['path','query']){
   const path=location==='path'?'/hours/{branch}':'/hours'
   const parameter={name:'branch',required:true,in:location,schema:{type:'string'}}
   const spec={openapi:'3.1.0',paths:{
     '/libraries':{get:{}},[path]:{get:{parameters:[parameter]}},
     '/restricted':{get:{parameters:[parameter],security:[{Staff:[]}]}},
     '/write':{post:{parameters:[parameter]}}
   }}
   const draft=inventory(spec)
   prepareDraft(spec,draft)
   const related={path,source:'branch.code',root:'schedule',fields:['day','opening.time'],output:'hours',confirm:true}
   const map=patch=>proposal({...draft,id:'libraries'},{service:'library',base:'https://libraries.example.org',ops:[
     {path:'/libraries',name:'find',label:'Find',columns:['name','branch.code'],root:'',layout:'table',color:'#123456',
      related:{...related,...patch}}]})
   for(const bad of [{path:'/restricted'},{path:'/write'},{path:'/libraries'},{confirm:false},{fields:['session']},
     {fields:['day','day']},{output:'name'},{output:'constructor'},{source:'hidden'},{fields:[]},{root:'token'}])
     assert.throws(()=>map(bad))
   const app=map({})
   assert.equal(app.ops[0].anonymous,true)
   const calls=[]
   const service=compile(app,async url=>{
     calls.push(url.href)
     if(url.pathname==='/libraries')return [{name:'Central',branch:{code:'L1'}}]
     return {schedule:[{day:'Mon',opening:{time:'09:00'},private:'hidden'},{day:'Tue',opening:{time:'08:00'}}]}
   })
   const result=await service.service.capabilities.find.handler({})
   assert.deepEqual(result.rows,[{name:'Central','branch.code':'L1',hours:'Mon 09:00, Tue 08:00'}])
   assert.deepEqual(calls,[app.base+'/libraries',app.base+(location==='path'?'/hours/L1':'/hours?branch=L1')])
 }
})
