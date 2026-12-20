import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {consoleApp} from './server.mjs'
import {publicAddress,baseURL,publicJSON,projectResult,describe,target} from './connectors.mjs'
import {defaults} from './public/views.js'
import {example} from './public/studio.js'
import {DatabaseSync} from 'node:sqlite'

test('Only fixed public destinations, typed arguments and explicitly selected scalar results',()=>{
  for(const ip of ['127.0.0.1','::1','0.0.0.0','100.100.100.200','169.254.169.254','172.31.0.2','192.168.1.4','10.1.2.3','203.0.113.10','224.0.0.1'])assert.equal(publicAddress(ip),false)
  assert.equal(publicAddress('93.184.216.34'),true)
  for(const base of ['https://127.0.0.1','https://[::1]','https://localhost','http://example.org','https://foo.example.org/?id=1','https://me:pw@example.org','https://example.org:8080','https://console.anf.eh4.me','https://example.org/..'])assert.throws(()=>baseURL(base))
  const op={path:'/cities/{city}',args:[{name:'city',in:'path',type:'string'},{name:'term',in:'query',type:'string'}]}
  const app={base:'https://example.org/v2'}
  for(const city of ['..','a/b','a?b','%2e'])assert.throws(()=>target(app,op,{city,term:'one'}))
  const u=target(app,op,{city:'riyadh',term:'events & culture'})
  assert.equal(u.href,'https://example.org/v2/cities/riyadh?term=events+%26+culture')
  const m={columns:['venue.name','capacity'],root:'data.items'}
  const items=Array(55).fill({venue:{name:'A',internal:true},capacity:12,private:true})
  const out=projectResult({data:{items}},m)
  assert.equal(out.rows.length,50)
  assert.equal(out.truncated,true)
  assert.deepEqual(out.rows[0],{'venue.name':'A',capacity:12})
  assert.throws(()=>projectResult({data:{items:[{capacity:{hidden:'no'}}]}},m))
  const row={method:'GET',path:'/entry'}
  for(const get of [{security:[{bearer:[]}]},{parameters:[{in:'header',name:'x'}]},{requestBody:{}},{servers:[{}]},{$ref:'other'}])
    assert.ok(describe({paths:{'/entry':{get}}},row).blocked)
  assert.ok(describe({security:[{oauth:[]}],paths:{'/entry':{get:{}}}},row).blocked)
})

async function exercise(real){
  const dir=mkdtempSync(tmpdir()+'/anf-apps-')
  let instance,server,host,cookie='',count=0
  const key=randomUUID(),owner=createHash('sha256').update(key).digest('hex')
  const reader=async url=>{
    assert.equal(url.href,'https://jsonplaceholder.typicode.com/posts/1')
    count++
    if(real)return publicJSON(url)
    return {id:1,title:'Example',userId:177,internal:true}
  }
  const start=async()=>{
    instance=consoleApp({dir,owner,reader})
    server=instance.app.listen(0,'127.0.0.1')
    await new Promise(r=>server.once('listening',r))
    host='http://127.0.0.1:'+server.address().port
  }
  const stop=()=>{server.close();instance.close();server=null}
  const admin=async(path,body={},status=200)=>{
    const r=await fetch(host+'/admin/'+path,{method:'POST',headers:{cookie,origin:'https://console.anf.eh4.me','content-type':'application/json'},body:JSON.stringify(body)})
    if(path==='login')cookie=r.headers.get('set-cookie').split(';')[0]
    const data=await r.json()
    assert.equal(r.status,status,path+' '+(data.error||''))
    return data
  }
  const agent=(token,body)=>fetch(host+'/v1/'+(body?'invoke':'capabilities'),{headers:{authorization:'Bearer '+token,'content-type':'application/json'},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined})
  try{
    await start()
    await admin('login',{key})
    const empty=await admin('state')
    assert.deepEqual(empty.routes,[])
    assert.equal(empty.revelEnabled,false)
    assert.equal((await agent('unknown')).status,401)
    await admin('connect',{},400)
    const spec=structuredClone(example)
    spec.paths['/protected']={get:{security:[{oauth:[]}]}}
    spec.paths['/change']={post:{}}
    const {id}=await admin('import',{spec})
    const op={path:'/posts/{id}',name:'findPost',label:'Find post',root:'',columns:['title','id'],layout:'table',color:'#008855'}
    const config={id,service:'posts',base:spec.servers[0].url,confirm:true,ops:[op]}
    const call={capability:'posts.findPost',input:{id:'1'}}
    const scope={name:'Reader',ids:[call.capability],days:1}
    const review=async (approve=true)=>{
      const r=(await admin('state')).requests[0]
      await admin('review',{id:r.id,approve,pin:r.pin})
    }
    await admin('agent',scope,400)
    for(const path of ['/change','/protected','/unknown'])await admin('propose',{...config,ops:[{...op,path}]},400)
    await admin('propose',{...config,base:'https://localhost'},400)
    await admin('propose',{...config,ops:[{...op,columns:['token']}]},400)
    await admin('propose',config)
    await review(false)
    assert.equal((await admin('run',call)).ok,false)
    const pending=await admin('propose',config)
    await admin('review',{id:pending.id,pin:'stale',approve:true},400)
    await admin('remove',{id},400)
    assert.equal((await admin('run',call)).ok,false)
    assert.equal(count,0)
    await review()
    const token=(await admin('agent',scope)).key
    assert.deepEqual((await (await agent(token)).json()).items.map(x=>x.id),['posts.findPost'])
    assert.equal((await agent(token,{...call,capability:'revel.listEvents'})).status,403)
    assert.equal((await agent(token,{...call,input:{id:'abc'}})).status,500)
    assert.equal(count,0)
    const res=await (await agent(token,call)).json()
    assert.equal(res.ok,true,'Public JSON read failed')
    assert.deepEqual(Object.keys(res.result.rows[0]),['title','id'])
    assert.equal(res.result.rows[0].id,1)
    assert.equal(res.result.presentation.layout,'table')
    assert.equal(count,1)
    const view=defaults(op),pin=(await admin('state')).pin
    const edit={id:call.capability,view,pin}
    await admin('design',{...edit,pin:'stale'},400)
    await admin('design',{...edit,view:{...view,fields:[view.fields[0],{key:'internal',format:'text',label:'Bad'}]}},400)
    view.title='Articles'
    view.layout='list'
    view.fields.reverse()
    await admin('design',edit)
    await admin('tools',{ids:['revel.listEvents'],format:'chat'},400)
    for(const format of ['openai','chat','anthropic','gemini']){
      const catalog=await admin('tools',{ids:[call.capability],format})
      assert.deepEqual(catalog.bindings.map(x=>x.capability),[call.capability])
      assert.doesNotMatch(JSON.stringify(catalog),/internal|userId|revel/)
    }
    await admin('pause')
    stop();await start()
    assert.equal((await (await agent(token)).json()).items.length,1)
    const saved=(await admin('state')).designs[call.capability]
    assert.deepEqual(saved.columns,['id','title'])
    if(!real){
      const output=(await (await agent(token,call)).json()).result
      assert.equal(output.presentation.title,'Articles')
      assert.equal(output.presentation.layout,'list')
      assert.deepEqual(output.rows,[{title:'Example',id:1}])
      assert.doesNotMatch(output.text,/internal|userId/)
    }
    await admin('propose',{...config,ops:[{...op,columns:['id']}]})
    await review()
    assert.equal((await agent(token,call)).status,401)
    assert.deepEqual((await admin('state')).designs,{})
    const replacement=(await admin('agent',scope)).key
    await admin('propose',{id,ops:[],confirm:true})
    await review()
    assert.equal((await agent(replacement)).status,401)
    assert.equal((await admin('run',call)).ok,false)
    await admin('remove',{id})
    assert.equal((await admin('state')).published.length,0)
    stop()
    const db=new DatabaseSync(dir+'/admin.db')
    db.prepare('UPDATE state SET v=? WHERE k=?').run(JSON.stringify({apps:[],pin:'wrong'}),'directory')
    db.close()
    assert.throws(()=>consoleApp({dir,owner,reader}),/unapproved policy digest/)
  }finally{if(server)stop();rmSync(dir,{recursive:true,force:true})}
}
test('Owner publication, scoped invocation, restart, review rejection, replacement, unpublish and policy pinning',()=>exercise(false))
test('Public sample through an isolated console and a scoped agent',{skip:process.env.CHECK_SAMPLE!=='1'},()=>exercise(true))

test('sibling API needs explicit review and cannot point back to either ANF service',async()=>{
  const {destinationPolicy}=await import('./resilience.mjs')
  const state=new Map()
  const reserved=['https://anf2.eh4.me','https://gw.eh4.me']
  const policy=destinationPolicy(undefined,{protectedOwner:true,read:k=>state.get(k)??null,
    save:(k,v)=>state.set(k,v),log:()=>{},initial:[],reserved})
  for(const origin of reserved)assert.throws(()=>policy.change({origin,allow:true}))
  const origin='https://revel-api.eh4.me'
  assert.equal(policy.allows(origin),false)
  policy.change({origin,allow:true})
  assert.equal(policy.allows(origin+'/api/events/'),true)
  assert.equal(policy.allows('https://other.eh4.me'),false)
})
