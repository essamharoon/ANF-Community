import {reviewedTerm} from './card-terms.mjs'
import {cardLanguages} from './public/card-renderer.js'
import {request} from 'node:http'
import {lookup} from 'node:dns/promises'
import {outbound} from './outbound.mjs'

const {ja,tag,labels}=cardLanguages()

// The host uses BCP 47 tags. Keep that tag for formatting and translate only
// the model identifier. Intl canonicalizes tl to fil, and legacy iw to he.
function modelCode(lang){
  if(lang.language==='zh')return lang.maximize().script==='Hant'?'zh-Hant':'zh-Hans'
  if(lang.language==='pt'&&lang.region==='BR')return 'pt-BR'
  if(lang.language==='fil')return 'tl'
  if(lang.language==='no')return 'nb'
  return lang.language
}

// Translate complete, unambiguous UI phrases. Inject quantities only in the
// renderer, since a translation model may rewrite or remove a placeholder.
const quantities=new Map([
  ['{n} ticket','Number of tickets'],['{n} tickets','Number of tickets'],
  ['Limit · {n} ticket per person','Maximum tickets per person'],
  ['Limit · {n} tickets per person','Maximum tickets per person']
])
const prompts=new Map([
  ['Connect for free reservations','Sign in to book free tickets'],
  ['Compare tickets','Compare ticket prices'],
  ['Event information by name','Event details'],
  ['Search events by name','Search for events by name']
])

// Only this fixed Compose peer may use cleartext. Resolve once and pin the
// private IPv4 address. Do not forward a remote translator key or follow redirects.
const sibling='http://anf-translator:5000/translate'
export async function localRequest(url,signal,{payload,headers},resolve=lookup,connect=request){
  if(url.href!==sibling)throw Error('Invalid translation service')
  const {address}=await resolve('anf-translator',{family:4})
  const [a,b]=address.split('.').map(Number)
  if(!(a===10||a===172&&b>=16&&b<=31||a===192&&b===168))throw Error('Private translation network required')
  return new Promise((accept,reject)=>{
    const req=connect({hostname:address,port:5000,path:'/translate',method:'POST',signal,agent:false,headers},accept)
    req.on('error',reject)
    req.end(payload)
  })
}

// A deployment can opt in to a trusted LibreTranslate-compatible server.
// Cache by exact copy and target. A failed translation never retries a tool.
export function cardTranslator(env={},send){
  const defaultLanguage=tag(env.ANF_CARD_LANGUAGE)
  if(env.ANF_CARD_LANGUAGE?.trim()&&!defaultLanguage)throw Error('Invalid ANF_CARD_LANGUAGE')
  const endpoint=env.ANF_CARD_TRANSLATE_URL
  const local=endpoint===sibling
  send??=local?localRequest:outbound
  const cache=new Map()
  let running=0
  async function translate(target,q){
    const key=JSON.stringify([target,q])
    const hit=cache.get(key)
    if(hit&&hit.until>Date.now())return hit.work
    if(running>=4)return {}
    if(cache.size>=64)cache.delete(cache.keys().next().value)
    const entry={until:Date.now()+3600000}
    cache.set(key,entry)
    running++
    entry.work=(async()=>{
      try{
        const payload=Buffer.from(JSON.stringify({source:'en',target,q,format:'text',api_key:local?undefined:env.ANF_CARD_TRANSLATE_KEY||undefined}))
        const res=await send(new URL(endpoint),AbortSignal.timeout(local?18000:2500),{method:'POST',payload,
          headers:{Accept:'application/json','Content-Type':'application/json','Content-Length':payload.length}})
        if(res.statusCode!==200){res.destroy();throw Error()}
        let size=0
        const chunks=[]
        for await(const chunk of res){
          if((size+=chunk.length)>65536)throw Error()
          chunks.push(chunk)
        }
        const {translatedText:out}=JSON.parse(Buffer.concat(chunks))
        if(!Array.isArray(out)||out.length!==q.length)throw Error()
        return Object.fromEntries(q.map((s,i)=>[s,out[i]]).filter(([s,t])=>typeof t==='string'&&t.trim()&&
          t.length<=600&&!/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(t)&&(!s.includes('{n}')||t.split('{n}').length===2))
          .map(([s,t])=>[s,s.match(/^\s*/)[0]+t.trim()+s.match(/\s*$/)[0]]))
      }catch{entry.until=Date.now()+30000;return {}}
      finally{running--}
    })()
    return entry.work
  }
  async function localize(view,brand){
    const {designs,locale}=view
    if(defaultLanguage)view.defaultLanguage=defaultLanguage
    if(!endpoint)return view
    const packs={}
    const groups=new Map()
    for(const [key,d] of Object.entries(designs)){
      const code=tag(d.language)||defaultLanguage||tag(locale)
      if(!code||new Intl.Locale(code).language==='en')continue
      if(!groups.has(code))groups.set(code,{})
      groups.get(code)[key]=d
    }
    await Promise.all([...groups].map(async([code,group])=>{
      const lang=new Intl.Locale(code)
      const target=modelCode(lang)
      const base=target==='ja'?ja:{}
      const original=labels(group).filter(s=>!Object.hasOwn(base,s)).slice(0,220)
      if(!original.length)return
      // Keep the provider name out of machine translation. Preserve it as a separate attribution.
      const unbranded=original.map(s=>{
        if(!brand||!s.includes(brand))return s
        return s.replaceAll(brand+'’s','').replaceAll(brand,'').replace(/ +/g,' ')
          .replace(/ (on|in|with|by)(?= *[.↗…]| *$)/g,'').trim()
      })
      const prepared=unbranded.map(s=>quantities.get(s)||prompts.get(s)||s)
      const common=[],custom=[],translated=Object.create(null)
      prepared.forEach((text,i)=>{
        const reviewed=reviewedTerm(lang.language,text)
        if(reviewed)translated[text]=reviewed
        else if(text)(Object.hasOwn(ja,original[i])?common:custom).push(text)
      })
      const batches=[]
      for(const list of local?[common,custom]:[[...common,...custom]]){
        const unique=[...new Set(list)]
        for(let i=0;i<unique.length;i+=24)batches.push(unique.slice(i,i+24))
      }
      // Keep cold calls bounded and reuse identical batches across designs.
      let finished=false,timer
      async function next(){
        while(!finished&&batches.length)Object.assign(translated,await translate(target,batches.shift()))
      }
      try{
        await Promise.race([Promise.all([next(),next()]),new Promise(resolve=>{
          timer=setTimeout(resolve,local?14500:2500)
        })])
      }finally{finished=true;clearTimeout(timer)}
      const result=Object.fromEntries(original.flatMap((s,i)=>{
        const key=prepared[i]
        if(!Object.hasOwn(translated,key))return []
        const value=translated[key]
        if(quantities.has(s))return [[s,value+' · {n}']]
        return [[s,unbranded[i]===s?value:value+' · '+brand]]
      }))
      if(Object.keys(result).length)packs[code]={...base,...result}
    }))
    if(Object.keys(packs).length)view.packs=packs
    return view
  }
  return {defaultLanguage,enabled:!!endpoint,localize}
}
