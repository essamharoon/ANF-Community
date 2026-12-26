import test from 'node:test'
import assert from 'node:assert/strict'
import {accessMode,permitsAccess} from './access-mode.mjs'
import {asFan,dashboards,revelClient,shareable} from './revel-access.mjs'
import {flowRoutes,sharedRead} from './flows.mjs'

const origin='https://console.example.org',base='https://revel-api.eh4.me'
const registration={client:'manual-client',callback:origin+'/oauth/revel/callback'}
const verified={...registration,mode:'verified',version:2,dashboards:['tickets'],verified:true}
const yes=()=>true
test('public operations carry no account authority',async()=>{
  assert.ok(permitsAccess('public'))
  assert.equal(permitsAccess('public',registration,verified),false)
  let count=0
  const api=revelClient(origin,registration.client,async()=>{count++},'public')
  assert.equal(api.enabled,false)
  await assert.rejects(api.authorize('state','challenge',yes,['tickets']))
  await assert.rejects(api.exchange('code','verifier',yes,['tickets']))
  assert.equal(count,0)
  for(const bad of ['',null,'owner','Verified',' verified'])assert.throws(()=>accessMode(bad))
})
test('verified binds the exact client and HTTPS callback. Private also needs explicit approval',()=>{
  assert.ok(permitsAccess('verified',registration,verified))
  for(const change of [{allowed:false},{verified:'true'},{verified:false},{client:'other'},{callback:registration.callback+'/'},{version:1},{mode:'public'}])
    assert.equal(permitsAccess('verified',registration,{...verified,...change}),false)
  assert.equal(permitsAccess('private',registration,verified),false)
  const restricted={...verified,mode:'private'}
  assert.equal(permitsAccess('private',registration,restricted),false)
  assert.ok(permitsAccess('private',registration,{...restricted,allowed:true}))
})
test('copied client, refusal, policy mismatch and unavailable provider never reach the token endpoint',async()=>{
  for(const [host,response] of [['https://copy.example',verified],[origin,{verified:false}],[origin,null],[origin,{...verified,mode:'private'}]]){
    const requests=[]
    const api=revelClient(host,registration.client,async(url,opt)=>{
      requests.push(url.pathname)
      assert.deepEqual(opt.headers,{})
      if(!response)throw Error('unavailable')
      return response
    })
    await assert.rejects(api.authorize('state','challenge',yes,['tickets']))
    await assert.rejects(api.exchange('code','verifier',yes,['tickets']))
    assert.deepEqual(requests,['/api/anf/access','/api/anf/access'])
  }
})
test('recheck approval on each personal read and never send bearer to policy service',async()=>{
  let approved=true,reads=0
  const api=revelClient(origin,registration.client,async(url,opt)=>{
    if(url.pathname==='/api/anf/access'){
      assert.deepEqual(opt.headers,{})
      return {...verified,verified:approved}
    }
    assert.equal(url.pathname,dashboards[0].path)
    assert.equal(opt.headers.Authorization,'Bearer fixture')
    reads++
    return {results:[]}
  })
  const step={...dashboards[0],method:'GET'},plan={base,journey:step.journey}
  const run=()=>asFan({expires:Date.now()+60000,token:'fixture',keys:['tickets']},yes,()=>api.read(plan,step,false,yes))
  await run()
  approved=false
  await assert.rejects(run)
  assert.equal(reads,1)
})
test('shared Revel workflows never reuse an owner credential on MCP or a synced gateway',()=>{
  for(const auth of ['bearer','apiKey']){
    const plan={base,share:true,auth,steps:[{auth,method:'GET'}]}
    assert.equal(shareable(plan),false)
    assert.deepEqual(flowRoutes([plan]),[])
    assert.throws(()=>sharedRead({plan,credential:'fixture'}))
    assert.ok(shareable({...plan,share:false}))
    assert.ok(shareable({...plan,base:'https://other.example'}))
  }
})
test('private mode needs a provider pin even when the fan has an active session',async()=>{
  let allowed=false
  const api=revelClient(origin,registration.client,async()=>({...verified,mode:'private',allowed}),'private')
  await assert.rejects(api.authorize('state','challenge',yes,['tickets']))
  allowed=true
  const link=new URL(await api.authorize('state','challenge',yes,['tickets']))
  assert.equal(link.searchParams.get('redirect_uri'),registration.callback)
  assert.equal(link.searchParams.get('scope'),'me:read')
  assert.equal(link.searchParams.get('code_challenge_method'),'S256')
  allowed=false
  await assert.rejects(api.exchange('code','verifier',yes,['tickets']))
})
test('public discovery remains usable when registration is missing or the provider check is offline',async()=>{
  for(const mode of ['public','verified','private']){
    const client=revelClient(origin,'',async url=>{
      assert.equal(url.pathname,'/api/version')
      return {features:{oauth_provider:true}}
    },mode)
    const status=await client.status({requireOrigin(){},allows:yes})
    assert.equal(status.verified,false)
    assert.equal(status.configured,false)
    assert.equal(status.mode,mode)
    const plan={base,share:true,auth:'none',inputs:[],steps:[{auth:'none',method:'GET'}]}
    assert.equal(flowRoutes([plan]).length,1)
  }
})
test('no older policy or unapproved dashboard can authorize a fan',async()=>{
  for(const policy of [{...verified,version:1},{...verified,dashboards:[]},{...verified,dashboards:['profile']},verified]){
    const requests=[]
    const api=revelClient(origin,registration.client,async url=>{requests.push(url.pathname);return policy})
    await assert.rejects(api.authorize('state','challenge',yes,['invoices']))
    await assert.rejects(api.exchange('code','verifier',yes,['invoices']))
    assert.deepEqual(requests,['/api/anf/access','/api/anf/access'])
  }
})
test('dashboard approval cannot broaden the set bound at consent',async()=>{
  const api=revelClient(origin,registration.client,async()=>assert.fail('unexpected network'))
  const step={...dashboards[0],method:'GET'},plan={base,journey:step.journey}
  await assert.rejects(asFan({keys:['invoices'],expires:Date.now()+60000,token:'fixture'},yes,()=>api.read(plan,step,false,yes)))
})
test('loss of required owner MFA suspends existing grants and blocks new links',async()=>{
  let ready=true
  const api=revelClient(origin,registration.client,async()=>{ready=false;return verified},'verified',()=>ready)
  const grant={token:'fixture',expires:Date.now()+60000,keys:['tickets']}
  assert.equal(api.active(grant),true)
  await assert.rejects(api.authorize('state','challenge',yes,['tickets']))
  assert.equal(api.active(grant),false)
  assert.equal(api.enabled,false)
  await assert.rejects(api.exchange('code','verifier',yes,['tickets']))
})
