import test from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {runInNewContext} from 'node:vm'
import {cardTranslator} from './card-language.mjs'
import {html,presentation} from './chat-ui.mjs'
import {cardLanguages} from './public/card-renderer.js'

const endpoint={ANF_CARD_TRANSLATE_URL:'https://example.org/translate'}
const mock=calls=>async(url,signal,{payload})=>{
  const {q,target}=JSON.parse(payload)
  calls.push({q,target})
  const translatedText=q.map(s=>s==='Library'?'المكتبة':s==='Book title'?'عنوان الكتاب':target+' '+s)
  return Object.assign(Readable.from([Buffer.from(JSON.stringify({translatedText}))]),{statusCode:200})
}

function widget(){
  const el=()=>({children:[],append(child){this.children.push(child)},replaceChildren(){this.children=[]}})
  const main=el(),form=el(),header=el(),info=el(),parent={postMessage(){}},doc={}
  let emit
  runInNewContext(html.split('<script>')[1].split('</script>')[0],{
    parent,window:{openai:{locale:'ja'},addEventListener:(_,f)=>emit=params=>f({source:parent,data:{jsonrpc:'2.0',method:'ui/notifications/tool-result',params}})},
    document:{documentElement:doc,querySelector:n=>({main,form,header})[n],getElementById:()=>info,createElement:el}
  })
  return {main,header,doc,emit}
}
test('ChatGPT regional locale translates generic labels and preserves field data, cached without runtime content',async()=>{
  const calls=[],t=cardTranslator(endpoint,mock(calls))
  const result={rows:[{book:'Library',ref:'private-17'}]}
  const designs={collection:{title:'Library',fields:[{key:'book',label:'Book title'}]}}
  const meta=presentation({title:'Catalog'},result,{},designs,'ar-SA')
  const view=meta['anf/view']
  await Promise.all([t.localize(view),t.localize({...view})])
  assert.equal(calls.length,1)
  assert.equal(calls[0].target,'ar')
  assert.ok(!calls[0].q.includes('private-17')&&!calls[0].q.includes('book'))
  const {header,main,doc,emit}=widget()
  emit({_meta:meta,structuredContent:{result}})
  assert.equal(doc.lang,'ar-SA')
  assert.equal(doc.dir,'rtl')
  assert.equal(header.textContent,'المكتبة')
  assert.deepEqual(main.children[0].children.map(c=>c.textContent),['عنوان الكتاب','Library'])
})
test('explicit card then ANF default take priority, even when translation is offline',async()=>{
  const {header,doc,emit}=widget()
  const result={rows:[]},calls=[]
  const t=cardTranslator({...endpoint,ANF_CARD_LANGUAGE:'pt-br'},mock(calls))
  for(const language of ['en','', 'fr']){
    const designs={collection:{title:'Search',language}}
    const meta=presentation({title:'Search'},result,{},designs,'ja-JP')
    await t.localize(meta['anf/view'])
    emit({_meta:meta,structuredContent:{result}})
    assert.equal(doc.lang,language||'pt-BR')
    assert.equal(header.textContent,language==='en'?'Search':(language||'pt')+' Search')
  }
  assert.deepEqual(calls.map(c=>c.target),['pt','fr'])
  const meta=presentation({title:'Search'},result,{}, {collection:{title:'Search',language:'fr'}},'ja')
  await cardTranslator(endpoint,async()=>{throw Error()}).localize(meta['anf/view'])
  emit({_meta:meta,structuredContent:{result}})
  assert.equal(header.textContent,'Search')
  assert.equal(doc.lang,'fr')
  assert.throws(()=>cardTranslator({ANF_CARD_LANGUAGE:'not valid'}))
})
test('language tags accept scripts and arbitrary regions, device translation only requests authored text',async t=>{
  const {tag,device}=cardLanguages()
  assert.equal(tag('zh-hant-tw'),'zh-Hant-TW')
  assert.equal(tag('invalid!'),'')
  const sent=[]
  const original=globalThis.Translator
  t.after(()=>{if(original)globalThis.Translator=original;else delete globalThis.Translator})
  globalThis.Translator={availability:async()=>'available',create:async()=>({translate:async s=>{sent.push(s);return 'it '+s}})}
  const packs=await device('it',{test:{title:'My store',blocks:[{text:'Order',key:'hidden',expected:'private'}]}})
  assert.equal(packs.it.Order,'it Order')
  assert.ok(!sent.includes('hidden')&&!sent.includes('private'))
})
