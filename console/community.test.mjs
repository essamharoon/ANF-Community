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
