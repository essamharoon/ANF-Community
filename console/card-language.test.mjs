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
    assert.equal(header.textContent,language==='en'?'Search':(language||'pt-BR')+' Search')
  }
  assert.deepEqual(calls.map(c=>c.target),['pt-BR','fr'])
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

test('only the fixed private Compose translator can receive cleartext requests',async()=>{
  const {localRequest}=await import('./card-language.mjs')
  const url=new URL('http://anf-translator:5000/translate')
  const signal=AbortSignal.timeout(1000)
  const body={headers:{},payload:Buffer.from('test')}
  for(const address of ['127.0.0.1','169.254.169.254','8.8.8.8'])
    await assert.rejects(localRequest(url,signal,body,async()=>({address})),/Private/)
  await assert.rejects(localRequest(new URL('/other',url),signal,body),/Invalid/)
  const result=await localRequest(url,signal,body,async()=>({address:'172.22.0.3'}),(options,accept)=>({
    on(){},end(payload){assert.equal(payload,body.payload);accept(options)}
  }))
  assert.equal(result.hostname,'172.22.0.3')
  assert.equal(result.port,5000)
  assert.equal(result.path,'/translate')
})

test('private worker never gets external credentials and reuses common controls between designs',async()=>{
  const calls=[]
  const t=cardTranslator({ANF_CARD_TRANSLATE_URL:'http://anf-translator:5000/translate',ANF_CARD_TRANSLATE_KEY:'external'},async(...args)=>{
    assert.equal(JSON.parse(args[2].payload).api_key,undefined)
    return mock(calls)(...args)
  })
  for(const title of ['Books','Store']){
    const v=await t.localize({locale:'fr-CA',designs:{collection:{title}}})
    assert.equal(v.packs['fr-CA'].Search,'fr Search')
    assert.equal(v.packs['fr-CA'][title],'fr '+title)
  }
  assert.equal(calls.length,3)
})

test('event cards request only their controls and keep the provider name intact',async()=>{
  const calls=[]
  const t=cardTranslator({ANF_CARD_TRANSLATE_URL:'http://anf-translator:5000/translate'},mock(calls))
  const title='Search Example events by name'
  const v=await t.localize({locale:'ar',designs:{search:{title,actions:[{label:'Compare tickets'}]}}},'Example')
  assert.ok(calls.every(c=>c.q.length<=24))
  assert.ok(calls.flatMap(c=>c.q).every(s=>!s.includes('Example')&&!s.includes('Confirm free reservation')))
  assert.equal(v.packs.ar[title],'البحث عن الفعاليات بالاسم · Example')
  assert.equal(v.packs.ar['Compare tickets'],'مقارنة أسعار التذاكر')
})

test('quantities never enter translation, even when the provider drops placeholders',async()=>{
  const calls=[]
  const t=cardTranslator(endpoint,mock(calls))
  const v=await t.localize({locale:'es',designs:{tickets:{title:'Tickets'}}})
  assert.ok(!calls.flatMap(c=>c.q).some(s=>s.includes('{n}')))
  assert.equal(v.packs.es['{n} ticket'],'es Number of tickets · {n}')
  assert.equal(v.packs.es['Limit · {n} tickets per person'],'Máximo de entradas por persona · {n}')
  assert.equal(v.packs.es['Connect for free reservations'],'Inicia sesión para reservar entradas gratuitas')
})

test('shared booking terminology avoids ambiguous machine translations across providers',async()=>{
  const calls=[],t=cardTranslator(endpoint,mock(calls))
  for(const brand of ['Example','City']){
    const title='Search '+brand+' events by name'
    const view=await t.localize({locale:'ar-SA',designs:{tickets:{title,actions:[{label:'Custom text'}]}}},brand)
    const pack=view.packs['ar-SA']
    assert.equal(pack[title],'البحث عن الفعاليات بالاسم · '+brand)
    assert.equal(pack['Connect for free reservations'],'سجّل الدخول لحجز تذاكر مجانية')
    assert.equal(pack['{n} tickets'],'عدد التذاكر · {n}')
    assert.equal(pack['Custom text'],'ar Custom text')
  }
  assert.ok(!calls.flatMap(c=>c.q).includes('Sign in to book free tickets'))
})

test('host locales select regional and legacy model codes without changing card locale',async()=>{
  for(const [locale,target] of Object.entries({
    'pt-BR':'pt-BR','pt-PT':'pt','zh-HK':'zh-Hant','zh-Hans-TW':'zh-Hans',
    'zh-TW':'zh-Hant','zh-SG':'zh-Hans','fil-PH':'tl','tl':'tl','no-NO':'nb',
    'nb-NO':'nb','iw-IL':'he','hi-IN':'hi','ko-KR':'ko','tr-TR':'tr'
  })){
    const calls=[],t=cardTranslator(endpoint,mock(calls))
    const view=await t.localize({locale,designs:{collection:{title:'Custom text'}}})
    assert.equal(calls[0].target,target,locale)
    assert.equal(view.packs[Intl.getCanonicalLocales(locale)[0]]['Custom text'],target+' Custom text')
  }
})
