import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {Readable} from 'node:stream'
import {outbound} from './outbound.mjs'
import {discover,readDocument} from './discover.mjs'

const site='https://store.example.org',api='https://catalog.example.net'
const address='93.184.216.34',proxy='172.23.4.5'
function fixture({env={COOLIFY_RESOURCE_UUID:'app'},mode='timeout',proxyMode='success',proxies=[proxy],answers=[address]}={}){
  const attempts=[],sent=[],queries=[]
  const resolver={resolve4:async name=>{
    queries.push(name)
    return name.includes('.example.')?answers:proxies
  }}
  function connect(options,callback){
    attempts.push(options)
    const req=new EventEmitter(),socket=new EventEmitter()
    const route=options.hostname===address?mode:proxyMode
    req.destroy=err=>{
      req.destroyed=true
      if(err)req.emit('error',err)
      req.emit('close')
    }
    req.end=payload=>{
      sent.push({options,payload})
      if(route==='lost')return req.destroy(Object.assign(Error('lost after sending'),{syscall:'connect',code:'ETIMEDOUT'}))
      const body=options.servername==='store.example.org'?JSON.stringify({apiUrl:api}):
        JSON.stringify({openapi:'3.0.3',paths:{'/products':{get:{summary:'List'}}}})
      const res=Readable.from([Buffer.from(body)])
      res.headers={'content-type':'application/json'}
      res.statusCode=route==='denied'?403:200
      callback(res)
    }
    queueMicrotask(()=>{
      socket.connecting=true
      req.emit('socket',socket)
      if(route==='timeout')return
      if(route==='refused')return req.destroy(Object.assign(Error('refused'),{code:'ECONNREFUSED'}))
      if(route==='kernel')return req.destroy(Object.assign(Error('timeout'),{code:'ETIMEDOUT',syscall:'connect'}))
      socket.emit('connect')
      if(route==='cert')return req.destroy(Object.assign(Error('certificate'),{code:'ERR_TLS_CERT_ALTNAME_INVALID'}))
      socket.authorized=true
      socket.emit('secureConnect')
    })
    return req
  }
  const network={env,resolver,connect,connectMs:10}
  const call=(opts={})=>outbound(new URL(api+'/products?id=7'),AbortSignal.timeout(1000),opts,network)
  const read=(url,signal)=>readDocument(url,signal,network)
  return {call,read,attempts,queries,sent}
}
test('website and advertised API independently fall back to the trusted Coolify network',async()=>{
  const f=fixture()
  const result=await discover(site,{read:f.read,allowed:()=>true})
  assert.equal(result.source,api+'/openapi.json')
  assert.deepEqual(f.attempts.map(x=>x.hostname),[address,proxy,address,proxy])
  assert.equal(f.sent.length,2)
  for(const [i,host] of ['store.example.org','catalog.example.net'].entries()){
    const {options}=f.sent[i]
    assert.equal(options.headers.Host,host)
    assert.equal(options.servername,host)
    assert.equal(options.rejectUnauthorized,true)
    assert.equal(options.headers.Authorization,undefined)
  }
})
test('only pre-connect timeouts permit a second route, with at most one body sent',async()=>{
  const headers={Authorization:'Bearer fixture','Idempotency-Key':'single'}
  const payload=Buffer.from('{"approved":true}'),opts={method:'POST',headers,payload}
  for(const mode of ['timeout','kernel']){
    const f=fixture({mode,env:{ANF_COOLIFY_PROXY:'private-router'}})
    await f.call(opts)
    assert.deepEqual(f.queries,['catalog.example.net.','private-router.'])
    assert.equal(f.sent.length,1)
    const [r]=f.sent
    assert.equal(r.options.hostname,proxy)
    assert.equal(r.options.headers.Authorization,headers.Authorization)
    assert.equal(r.options.headers['Idempotency-Key'],'single')
    assert.equal(r.options.path,'/products?id=7')
    assert.deepEqual(r.payload,payload)
  }
  for(const mode of ['lost','success','denied','cert','refused']){
    const f=fixture({mode})
    if(mode==='success'||mode==='denied')assert.equal((await f.call(opts)).statusCode,mode==='success'?200:403)
    else await assert.rejects(f.call(opts))
    assert.equal(f.attempts.length,1)
    assert.equal(f.sent.length,['cert','refused'].includes(mode)?0:1)
  }
})
test('fallback is off outside Coolify, can be disabled and checks both DNS boundaries',async()=>{
  for(const env of [{},{COOLIFY_URL:site,ANF_COOLIFY_PROXY:'off'}]){
    const f=fixture({env,mode:'kernel'})
    await assert.rejects(f.call(),/timeout/)
    assert.equal(f.attempts.length,1)
  }
  for(const proxies of [[],['127.0.0.1'],[proxy,address],['169.254.169.254']]){
    const f=fixture({mode:'kernel',proxies})
    await assert.rejects(f.call(),/private network addresses/)
    assert.equal(f.attempts.length,1)
    assert.equal(f.sent.length,0)
  }
  const mixed=fixture({answers:[address,proxy]})
  await assert.rejects(mixed.call(),/Public address/)
  assert.equal(mixed.attempts.length,0)
  const blocked=fixture({env:{ANF_COOLIFY_PROXY:'http://other.org'}})
  await assert.rejects(blocked.call(),/network alias/)
  assert.equal(blocked.queries.length,0)
})
test('revocation during timeout or TLS blocks submission and diagnostics distinguish routing errors',async()=>{
  for(const limit of [1,2]){
    const f=fixture()
    let checks=0
    await assert.rejects(f.call({active:async()=>++checks<=limit}),/Authorization changed/)
    assert.equal(f.sent.length,0)
  }
  const f=fixture({mode:'kernel',proxies:[]})
  await assert.rejects(discover(site,{read:f.read,allowed:()=>true}),/Coolify proxy/)
})
test('a proxy certificate failure sends no credentials and attempts no further route',async()=>{
  const f=fixture({mode:'kernel',proxyMode:'cert'})
  await assert.rejects(f.call({headers:{Authorization:'Bearer fixture'}}),/TLS certificate/)
  assert.equal(f.sent.length,0)
  assert.equal(f.attempts.length,2)
})
