import test from 'node:test'
import assert from 'node:assert/strict'
import {Readable} from 'node:stream'
import {EventEmitter,once} from 'node:events'
import {createHash,randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {discover,readDocument} from './discover.mjs'
import {consoleApp} from './server.mjs'

const site='https://shop.example.org',api='https://catalog.example.net'
const spec={openapi:'3.1.0',servers:[{url:api}],info:{title:'Catalog',version:'5'},paths:{
  '/products':{get:{summary:'Products'}},
  '/account':{get:{summary:'Account',security:[{OptionalAuth:[]}]}},
  '/checkout':{post:{summary:'Checkout'}}}}
const document={text:JSON.stringify(spec)}
const allowed=()=>true
function pages(entries,calls=[]){
  return async url=>{
    calls.push(url.href)
    if(!entries[url.href])throw Error('Absent')
    return entries[url.href]
  }
}
test('service descriptions, direct JSON and different public runtime configuration names',async()=>{
  const source=api+'/schema.json'
  for(const hint of [
    {link:'<'+source+'>; rel="service-desc"',text:''},
    {text:'<link rel="service-desc" href="'+source+'">'},
    {text:'<meta name="openapi" content="'+source+'">'},
    {text:'<script>window.settings={"openapiUrl":"'+source+'"}</script>'}
  ]){
    const result=await discover(site,{allowed,read:pages({[site+'/']:hint,[source]:document})})
    assert.equal(result.source,source)
  }
  for(const k of ['PUBLIC_API_URL','apiBaseUrl','NEXT_PUBLIC_API_BASE_URL']){
    const read=pages({[site+'/']:{text:JSON.stringify({[k]:api})},[api+'/api/openapi.json']:document})
    assert.equal((await discover('shop.example.org',{read,allowed})).source,api+'/api/openapi.json')
  }
  assert.deepEqual((await discover(source,{allowed,read:pages({[source]:document})})).spec,spec)
})
test('redirects and every hint respect restrictions, secrets and unsafe schemes stay out',async()=>{
  for(const bad of ['http://example.org','127.0.0.1','https://[::1]','https://a:b@example.org','example.org:444','example.org/?token=1','localhost','']){
    let count=0
    await assert.rejects(discover(bad,{allowed,read:()=>{count++}}))
    assert.equal(count,0)
  }
  const calls=[]
  const read=pages({[site+'/']:{redirect:'/home'},[site+'/home']:{text:'<link rel="service-desc" href="https://127.0.0.1/metadata"><meta name="api-url" content="'+api+'">'},
    [site+'/openapi.json']:{redirect:api+'/openapi.json'},[site+'/swagger.json']:document},calls)
  assert.equal((await discover(site,{read,allowed:url=>url.origin===site})).source,site+'/swagger.json')
  assert.ok(calls.every(href=>new URL(href).origin===site))
  await assert.rejects(discover(site,{read:pages({[site+'/']:{redirect:'/'}}),allowed}),/upload/)
})
test('public IPv4 pinning with TLS hostname, mixed DNS rejection, size and media type limits',async()=>{
  const url=new URL(site+'/openapi.json')
  let sent
  const connect=(options,callback)=>{
    sent=options
    const req=new EventEmitter()
    queueMicrotask(()=>{
      const socket=Object.assign(new EventEmitter(),{authorized:true})
      req.emit("socket",socket)
      socket.emit("secureConnect")
    })
    req.end=()=>{
      const response=Readable.from([Buffer.from(document.text)])
      response.statusCode=200
      response.headers=headers
      callback(response)
    }
    return req
  }
  const resolver={resolve4:async()=>['93.184.216.34','10.0.0.1']}
  const get=()=>readDocument(url,AbortSignal.timeout(1000),{resolver,connect})
  let headers={'content-type':'application/json'}
  await assert.rejects(get(),/Public address/)
  assert.equal(sent,undefined)
  resolver.resolve4=async()=>['93.184.216.34']
  assert.equal((await get()).text,document.text)
  assert.equal(sent.hostname,'93.184.216.34')
  assert.equal(sent.servername,url.hostname)
  assert.equal(sent.headers.Host,url.hostname)
  assert.ok(!sent.headers.Cookie&&!sent.headers.Authorization)
  headers={'content-type':'application/json','content-length':'3000001'}
  await assert.rejects(get())
  headers={'content-type':'image/png'}
  await assert.rejects(get())
})
test('authenticated discovery imports only a draft, preserves review and JSON fallback',async t=>{
  const dir=mkdtempSync(tmpdir()+'/anf-discovery-'),key=randomUUID(),origin='https://console.example.org'
  const calls=[]
  const discoveryReader=pages({[site+'/']:{text:JSON.stringify({apiUrl:api})},[api+'/openapi.json']:document},calls)
  const c=consoleApp({dir,owner:createHash('sha256').update(key).digest('hex'),origin,protectedOwner:true,discoveryReader})
  const server=c.app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();c.close();rmSync(dir,{recursive:true,force:true})})
  let cookie=''
  async function post(route,body={},expected=200){
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/admin/'+route,{
      method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body)})
    if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
    const result=await r.json()
    assert.equal(r.status,expected,route+' '+(result.error||''))
    return result
  }
  await post('discover',{url:site},401)
  await post('login',{key})
  await post('discover',{url:origin},400)
  assert.equal(calls.length,0)
  const {id}=await post('discover',{url:site})
  const state=await post('state')
  assert.equal(state.drafts[0].source,api+'/openapi.json')
  assert.equal(state.drafts[0].count,3)
  assert.equal(state.drafts[0].eligible,1)
  assert.equal(state.revelEnabled,false)
  assert.equal(state.published.length+state.enabled.length+state.requests.length+state.agents.length,0)
  assert.deepEqual(calls,[site+'/',api+'/openapi.json'])
  assert.equal((await post('spec',{id})).find(row=>row.path==='/account').blocked,'Requires security review')
  const denied=await post('propose',{id,base:api,service:'catalog',confirm:true,ops:[
    {path:'/products',name:'products',label:'Catalog',columns:['name'],layout:'cards',root:'',color:'#345678'}]},400)
  assert.match(denied.error,/Approve the exact HTTPS origin/)
  await post('discover',{url:'https://unknown.example.org'},400)
  await post('import',{spec})
  assert.equal((await post('state')).drafts.length,2)
})
test('same-site metadata directory, request budget and oversize descriptions',async()=>{
  const source=site+'/.well-known/openapi.json'
  const read=pages({[site+'/']:{text:'<link rel="service-desc" href="/.well-known/openapi.json">'},[source]:document})
  assert.equal((await discover(site,{read,allowed})).source,source)
  const calls=[]
  const hints=Array.from({length:20},(_,i)=>'<link rel="service-desc" href="/schema'+i+'.json">').join('')
  await assert.rejects(discover(site,{allowed,read:pages({[site+'/']:{text:hints+'{"apiUrl":"'+api+'"}'}},calls)}))
  assert.ok(calls.length<=9)
  await assert.rejects(discover(site,{allowed,read:async()=>({text:document.text+' '.repeat(3000000)})}))
})
