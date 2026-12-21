import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {consoleApp} from './server.mjs'
import {example} from './public/studio.js'

for(const [name,redirect_uri] of [
  ['Workflows','https://chatgpt.com/connector_platform_oauth_redirect'],
  ['ChatGPT','https://chatgpt.com/connector_platform_oauth_redirect'],
  ['Codex','http://127.0.0.1:50327/callback/bF8NVAeo0lFs'],
  ['Codex legacy','http://127.0.0.1:50327/callback']
])test(name+' OAuth, scoped MCP reads, refresh and revocation',async t=>{
  const dir=mkdtempSync(tmpdir()+'/anf-mcp-'),origin='https://console.example.org'
  const key=randomBytes(32).toString('hex'),owner=createHash('sha256').update(key).digest('hex')
  const calls=[],secret='test-private-upstream'
  const sender=async(url,request)=>{
    calls.push(request)
    assert.equal(request.headers.Authorization,'Bearer '+secret)
    return {title:'Hello',hidden:'private'}
  }
  const instance=consoleApp({dir,origin,owner,sender,reader:async()=>({id:1,title:'Hello',hidden:'private'})})
  const server=instance.app.listen(0,'127.0.0.1')
  await new Promise(r=>server.once('listening',r))
  t.after(()=>{server.close();instance.close();rmSync(dir,{recursive:true,force:true})})
  const host='http://127.0.0.1:'+server.address().port
  let cookie=''
  const post=async(path,body,status=200,form=false,headers={})=>{
    const r=await fetch(host+path,{method:'POST',redirect:'manual',headers:{...headers,...(form?{}:{'content-type':'application/json'})},
      body:form?new URLSearchParams(body):JSON.stringify(body)})
    if(r.status!==status)assert.fail(path+' '+r.status+' '+r.statusText)
    return r
  }
  async function admin(name,body={}){
    const r=await post('/admin/'+name,body,200,false,{origin,cookie})
    if(name==='login')cookie=r.headers.get('set-cookie').split(';')[0]
    return r.json()
  }
  await admin('login',{key})
  const {id}=await admin('import',{spec:example})
  const op={path:'/posts/{id}',name:'findPost',label:'Find post',root:'',columns:['title'],layout:'table',color:'#008855'}
  const config={id,service:'posts',base:example.servers[0].url,confirm:true,ops:[op]}
  const input={id:'1'}
  await admin('testapi',{...config,input})
  const other={...op,path:'/posts',name:'browsePosts',label:'Browse posts'}
  await admin('propose',{...config,ops:[op,other]})
  const request=(await admin('state')).requests[0]
  await admin('review',{id:request.id,pin:request.pin,approve:true})
  assert.equal((await admin('state')).published[0].ops.length,2)
  const ids=[config.service+'.'+op.name]
  if(name==='Workflows'){
    const draft=await admin('import',{spec:{openapi:'3.1.0',info:{title:'Private'},
      components:{securitySchemes:{access:{type:'http',scheme:'bearer'}}},security:[{access:[]}],
      paths:{'/api/me/attendee-name-sharing':{get:{},put:{requestBody:{content:{'application/json':{schema:{
        type:'object',properties:{enabled:{type:'boolean'}},required:['enabled']}}}}}}}}})
    ids.length=0
    for(const method of ['GET','PUT']){
      const step={method,path:'/api/me/attendee-name-sharing',label:'Sharing',root:'',columns:['title'],
        bindings:method==='GET'?[]:[{name:'enabled',from:'form',label:'Enabled'}]}
      const plan=await admin('saveflow',{draft:draft.id,steps:[step],title:method+' Sharing',secret,key,
        confirm:true,share:method==='GET',propose:method==='PUT',pin:(await admin('flows')).pin,base:config.base})
      ids.push('flow-'+plan.id+(method==='GET'?'.run':'.prepare'))
    }
  }
  const agent=await admin('agent',{name:'Private test',ids,days:1})
  const check=await admin('testmcp',{id:agent.id})
  assert.deepEqual(check.tools.map(t=>t.id),ids)
  assert.equal(calls.length,0)
  assert.ok(!JSON.stringify(check).includes(secret))
  const mcp=host+'/mcp',resource=origin+'/mcp'
  const challenge=await fetch(mcp)
  assert.equal(challenge.status,401)
  assert.ok(challenge.headers.get('www-authenticate').includes(origin+'/.well-known/oauth-protected-resource/mcp'))
  assert.equal((await (await fetch(host+'/.well-known/oauth-protected-resource/mcp')).json()).resource,resource)
  const issuer=await (await fetch(host+'/.well-known/oauth-authorization-server')).json()
  assert.equal(issuer.issuer,origin)
  for(const uri of ['http://127.0.0.1:0/callback','http://127.0.0.1:65536/callback',
    'http://127.0.0.1:5000/callback?next=x','http://127.0.0.1:5000/callback#x',
    'http://127.0.0.1:5000/callback/../callback','http://127.0.0.1:5000/callback/%2F',
    'http://127.0.0.1:5000@evil.example/callback','http://127.0.0.1.evil.example:5000/callback',
    'http://localhost:5000/callback','http://127.1:5000/callback','http://10.0.0.1:5000/callback'])
    await post('/oauth/register',{redirect_uris:[uri]},400)
  await post('/oauth/register',{redirect_uris:[redirect_uri,redirect_uri]},400)
  await post('/oauth/register',{redirect_uris:[redirect_uri+'.evil']},400)
  const {client_id}=await (await post('/oauth/register',{redirect_uris:[redirect_uri]},201)).json()
  const code_verifier=randomBytes(32).toString('base64url')
  const code_challenge=createHash('sha256').update(code_verifier).digest('base64url')
  const query={client_id,redirect_uri,resource,code_challenge,code_challenge_method:'S256',state:'random-state',response_type:'code',scope:'anf.read'}
  const begin=q=>fetch(host+'/oauth/authorize?'+new URLSearchParams({...query,...q}))
  for(const q of [{resource:origin},{redirect_uri:'https://example.com'},{code_challenge_method:'plain'},{scope:'write'}])
    assert.equal((await begin(q)).status,400)
  assert.equal((await begin({redirect_uri:'http://127.0.0.1:5000/callback/different'})).status,400)
  const start=await begin()
  assert.equal(start.status,200)
  assert.ok(start.headers.get('content-security-policy').endsWith(' '+redirect_uri))
  const auth={cookie:start.headers.get('set-cookie').split(';')[0],origin}
  const nonce=html=>html.match(/name="nonce" value="([^"]+)"/)[1]
  const credentials={nonce:nonce(await start.text()),key:agent.key}
  await post('/oauth/authorize',credentials,400,true,{...auth,origin:'https://example.com'})
  await post('/oauth/authorize',credentials,400,true,{origin})
  const review=await (await post('/oauth/authorize',credentials,200,true,auth)).text()
  assert.ok(ids.every(id=>review.includes(id))&&!review.includes(agent.key)&&!review.includes(secret))
  const allow={nonce:nonce(review),approve:'yes'}
  const approved=await post('/oauth/authorize',allow,303,true,auth)
  await post('/oauth/authorize',allow,400,true,auth)
  const url=new URL(approved.headers.get('location'))
  assert.equal(url.origin+url.pathname,redirect_uri)
  assert.equal(url.searchParams.get('iss'),origin)
  assert.equal(url.searchParams.get('state'),query.state)
  const exchange={grant_type:'authorization_code',code:url.searchParams.get('code'),client_id,redirect_uri,resource,code_verifier}
  const token=(body,status)=>post('/oauth/token',body,status,true)
  await token({...exchange,code_verifier:'x'.repeat(43)},400)
  await token({...exchange,resource:origin},400)
  const otherClient=client_id==='anf-chatgpt'?'other':'anf-chatgpt'
  await token({...exchange,client_id:otherClient},400)
  await token({...exchange,redirect_uri:'http://127.0.0.1:50328/callback'},400)
  const first=await (await token(exchange)).json()
  await token(exchange,400)
  const refresh={client_id,resource,grant_type:'refresh_token',refresh_token:first.refresh_token}
  await token({...refresh,client_id:otherClient},400)
  const next=await (await token(refresh)).json()
  await token(refresh,400)
  const headers={authorization:'Bearer '+next.access_token}
  assert.equal((await fetch(mcp,{headers:{authorization:'Bearer '+first.access_token}})).status,401)
  assert.equal((await fetch(host+'/v1/capabilities',{headers})).status,401)
  assert.equal((await fetch(mcp,{headers:{...headers,cookie}})).status,403)
  const client=new Client({name:'test',version:'1'})
  t.after(()=>client.close())
  await client.connect(new StreamableHTTPClientTransport(new URL(mcp),{requestInit:{headers}}))
  const {tools}=await client.listTools()
  assert.equal(tools.length,ids.length)
  if(name==='Workflows'){
    assert.doesNotMatch(JSON.stringify(tools),/test-private-upstream|commit/)
    assert.equal(tools[1].annotations.readOnlyHint,false)
    assert.equal((await client.callTool({name:tools[1].name,arguments:{s1_enabled:'invalid'}})).isError,true)
    const proposed=await client.callTool({name:tools[1].name,arguments:{s1_enabled:'true'}})
    const proposal=proposed.structuredContent.result.reference
    const [draft]=await admin('suggestions')
    assert.equal(draft.id,proposal)
    const {review}=await admin('startflow',{id:draft.plan,proposal,input:{s1_enabled:'false'}})
    assert.deepEqual(review.body,{enabled:true})
    assert.equal(review.method,'PUT')
    assert.equal(calls.length,0)
    await post('/admin/commitflow',{id:review.id,confirm:true},400,false,{cookie,origin})
    assert.equal(calls.length,0)
    assert.ok((await admin('commitflow',{id:review.id,confirm:true,key})).ok)
    assert.equal(calls.length,1)
    assert.equal(calls[0].method,'PUT')
    assert.deepEqual(calls[0].body,{enabled:true})
    await post('/admin/commitflow',{id:review.id,confirm:true,key},400,false,{cookie,origin})
    assert.equal(calls.length,1)
    assert.deepEqual(await admin('suggestions'),[])
    delete input.id
  }
  assert.equal(tools[0].annotations.readOnlyHint,true)
  assert.deepEqual(tools[0].inputSchema.required,Object.keys(input))
  assert.equal((await client.callTool({name:'unknown',arguments:{}})).isError,true)
  const result=await client.callTool({name:tools[0].name,arguments:input})
  assert.match(JSON.stringify(result),/Hello/)
  assert.doesNotMatch(JSON.stringify(result),/hidden|private/)
  if(name==='Workflows'){
    assert.equal(calls.length,2)
    assert.equal(calls[1].method,'GET')
    assert.ok(!JSON.stringify(result).includes(secret))
  }
  let pendingReview
  if(name==='Workflows'){
    const draft=await client.callTool({name:tools[1].name,arguments:{s1_enabled:'false'}})
    const proposal=draft.structuredContent.result.reference
    const [{plan}]=await admin('suggestions')
    pendingReview=(await admin('startflow',{id:plan,proposal})).review
  }
  await admin('revoke',{id:agent.id})
  if(pendingReview){
    await post('/admin/commitflow',{id:pendingReview.id,confirm:true,key},400,false,{cookie,origin})
    assert.equal(calls.length,2)
  }
  assert.equal((await fetch(mcp,{headers})).status,401)
  await token({...refresh,refresh_token:next.refresh_token},400)
})
