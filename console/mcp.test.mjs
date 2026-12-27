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
  ['Revel','https://chatgpt.com/connector_platform_oauth_redirect'],
  ['Revel','https://claude.ai/api/mcp/auth_callback'],
  ['Gemini CLI','http://localhost:33418/oauth/callback'],
  ['Workflows','https://chatgpt.com/connector_platform_oauth_redirect'],
  ['ChatGPT','https://chatgpt.com/connector_platform_oauth_redirect'],
  ['Codex','http://127.0.0.1:50327/callback/bF8NVAeo0lFs'],
  ['Codex legacy','http://127.0.0.1:50327/callback']
])test(name+(name==='Revel'&&redirect_uri.includes('chatgpt')?' private ticket':'')+' OAuth, scoped MCP reads, refresh and revocation',async t=>{
  const dir=mkdtempSync(tmpdir()+'/anf-mcp-'),origin='https://console.example.org'
  const key=randomBytes(32).toString('hex'),owner=createHash('sha256').update(key).digest('hex')
  const calls=[],secret='test-private-upstream'
  const challenges=new Map()
  let denied=false,reviewed=true
  const sender=async(url,request)=>{
    if(name==='Revel'&&url.pathname==='/api/anf/access'){
      assert.equal(url.searchParams.get('client'),'example-client')
      assert.deepEqual(request.headers,{})
      return {version:2,dashboards:['tickets','invitations','rsvps','invoices'],mode:'verified',verified:reviewed,client:'example-client',callback:origin+'/oauth/revel/callback'}
    }
    if(name==='Revel'&&url.pathname==='/api/version'){
      assert.deepEqual(request.headers,{})
      assert.ok(request.active())
      return {features:{oauth_provider:false}}
    }
    if(name==='Revel'&&url.pathname==='/o/token'){
      const f=request.form,code=f.get('code')
      assert.equal(url.href,'https://revel-api.eh4.me/o/token')
      assert.equal(f.get('client_id'),'example-client')
      assert.equal(f.get('redirect_uri'),origin+'/oauth/revel/callback')
      assert.equal(createHash('sha256').update(f.get('code_verifier')).digest('base64url'),challenges.get(code))
      return {scope:code==='bad'?'org:read':'me:read',token_type:'Bearer',expires_in:3600,access_token:'private-'+code}
    }
    if(name==='Revel'&&url.pathname.startsWith('/api/dashboard/')){
      assert.equal(request.method,'GET')
      assert.equal(url.origin,'https://revel-api.eh4.me')
      assert.ok(request.active())
      const who=request.headers.Authorization.match(/^Bearer private-(Alice|Bob)$/)[1]
      if(denied&&who==='Alice'){request.onDenied();throw Error('revoked')}
      return {count:30,results:[{id:'00000000-0000-4000-8000-000000000001',anf_reference:'a'.repeat(24),event:{name:who+' Cup',cover_art:'/media/example.png'},tier:{name:'West'},status:'active',guest_name:secret,
        seller_name:'Club',total_gross:'123',currency:'SAR',buyer_email:secret,pdf_url:secret,custom_message:secret}]}
    }
    calls.push(request)
    if(name==='Revel'){
      assert.deepEqual(request.headers,{})
      assert.equal(request.method,'GET')
      assert.equal(url.origin,'https://revel-api.eh4.me')
      if(url.pathname==='/api/events/'){
        const query=url.searchParams.get('search')
        assert.ok(['Hello','Hello Cup','Missing','الهلال'].includes(query))
        const event={id:'12345678-1234-1234-1234-123456789abc',name:'Hello Cup',visibility:'public',organization:{slug:'club'},slug:'opening',hidden:secret}
        return {count:4,results:[event,{...event,visibility:'private',name:'Hello SECRET'},
          {...event,name:'Hello League',id:'22345678-1234-1234-1234-123456789abc',slug:'second'},
          {...event,name:'الهلال',id:'32345678-1234-1234-1234-123456789abc',slug:'arabic'}]}
      }
      assert.equal(url.pathname,'/api/events/12345678-1234-1234-1234-123456789abc/tickets/tiers')
      return [{name:'General admission',price:'25',currency:'SAR',internal:secret}]
    }
    assert.equal(request.headers.Authorization,'Bearer '+secret)
    return {title:'Hello',hidden:'private'}
  }
  const persistent=name==='ChatGPT'
  const opsEnv=persistent?{ANF_SESSION_KEY:randomBytes(32).toString('hex')}:{}
  const startConsole=()=>consoleApp({opsEnv,revelClientId:'example-client',dir,origin,owner,sender,reader:async()=>({id:1,title:'Hello',hidden:'private'})})
  let instance=startConsole()
  let server=instance.app.listen(0,'127.0.0.1')
  await new Promise(r=>server.once('listening',r))
  t.after(()=>{server.close();instance.close();rmSync(dir,{recursive:true,force:true})})
  let host='http://127.0.0.1:'+server.address().port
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
  if(name==='Revel'){
    const base='https://revel-api.eh4.me'
    const draft=(await admin('import',{spec:{openapi:'3.1.0',info:{title:'Revel'},servers:[{url:base}],paths:{
      '/api/events/':{get:{parameters:Array.from({length:21},(_,i)=>({in:'query',name:'filter'+i,schema:{type:'string'}}))}},
      '/api/events/{event_id}/tickets/tiers':{get:{}},'/api/events/{event_id}/checkout':{post:{}},
      ...Object.fromEntries(['tickets','rsvps','invitations','invoices'].map(k=>['/api/dashboard/'+k,{get:{}}])),
      '/api/login':{post:{}},'/api/event-admin/{event_id}':{get:{}}
    }}})).id
    const catalog=await admin('aiservices',{draft})
    assert.deepEqual(await admin('revelstatus'),{provider:false,configured:true,requiresMfa:false,mode:'verified',verified:false,callback:origin+'/oauth/revel/callback'})
    assert.equal(catalog.rows.length,9)
    assert.equal(catalog.rows.at(-1).mode,'Restricted')
    assert.equal(catalog.rows[2].mode,'Continue in Revel')
    const plan=await admin('aiplan',{draft,mode:'connect',goal:'Search for events by name and buy tickets'})
    assert.deepEqual(plan.plans.map(p=>p.journey),['search','tickets'])
    const items=catalog.plans.map(p=>({...p,share:true}))
    const body={draft,base,pin:(await admin('flows')).pin,confirm:true,items,key}
    const bad=structuredClone(body)
    bad.items[0].steps[0].columns=['private']
    await post('/admin/savebatch',bad,400,false,{origin,cookie})
    await post('/admin/savebatch',{...body,base:'https://other.example.org'},400,false,{origin,cookie})
    const saved=await admin('savebatch',body)
    assert.equal(saved.tools.length,7)
    const preview=await admin('startflow',{id:saved.tools[3].id,input:{}})
    assert.match(preview.results[0].rows[0].name,/Configuration only/)
    const reused=await admin('savebatch',{...body,pin:(await admin('flows')).pin})
    assert.deepEqual(reused.tools,saved.tools)
    assert.equal((await admin('flows')).plans.length,7)
    ids.splice(0,ids.length,...saved.tools.map(x=>x.capability))
    delete input.id
    input.s1_search='Hello'
  }
  if(process.env.ANF_BROWSER_CHECK==='1'&&name==='Revel'&&redirect_uri.includes('chatgpt')){
    const {testCards}=await import('../test/cards-browser.mjs')
    await testCards({host,origin,cookie,admin})
  }
  const agent=await admin('agent',{name:'Private test',ids,days:1})
  const check=await admin('testmcp',{id:agent.id})
  assert.deepEqual(check.tools.map(t=>t.id),ids)
  assert.equal(calls.length,0)
  assert.ok(!JSON.stringify(check).includes(secret))
  let mcp=host+'/mcp',resource=origin+'/mcp'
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
    'http://localhost:65536/oauth/callback','http://localhost:5000/oauth/callback?evil=1','https://claude.ai.evil.com/api/mcp/auth_callback','http://localhost:5000/callback','http://127.1:5000/callback','http://10.0.0.1:5000/callback'])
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
  if(persistent){

    await new Promise(resolve=>server.close(resolve))
    instance.close()
    instance=startConsole()
    server=instance.app.listen(0,'127.0.0.1')
    await new Promise(r=>server.once('listening',r))
    host='http://127.0.0.1:'+server.address().port; mcp=host+'/mcp'
    assert.equal((await fetch(mcp,{headers:{authorization:'Bearer '+first.access_token}})).status,405)
  }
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
  assert.equal(tools.length,name==='Revel'?3:ids.length)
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
  const result=await client.callTool({name:tools[0].name,arguments:input,_meta:{'openai/locale':'ja-JP'}})
  assert.match(JSON.stringify(result),/Hello/)
  assert.doesNotMatch(JSON.stringify(result),/hidden|private/)
  if(name==='Workflows'){
    assert.equal(calls.length,2)
    assert.equal(calls[1].method,'GET')
    assert.ok(!JSON.stringify(result).includes(secret))
  }
  if(name==='Revel'){
    assert.equal(result._meta['anf/view'].locale,'ja-JP')
    assert.equal(result.structuredContent.result.rows.length,2)
    assert.deepEqual(result._meta['anf/actions'],{search:tools[0].name,tickets:tools[1].name})
    assert.doesNotMatch(JSON.stringify(result),/SECRET|test-private|internal/)
    assert.match(JSON.stringify(result),/revel.eh4.me\/events\/club\/opening/)
    const {resources}=await client.listResources()
    assert.equal(resources[0].uri,tools[0]._meta.ui.resourceUri)
    const view=await client.readResource({uri:resources[0].uri})
    assert.match(view.contents[0].text,/ui\/open-link/)
    const run=async(i,q)=>(await client.callTool({name:tools[i].name,arguments:q?{s1_search:q}:{}})).structuredContent.result
    assert.equal((await run(1,'Hello')).rows.length,2)
    assert.equal((await run(1,'Missing')).rows.length,0)
    assert.equal((await run(0,'الهلال')).rows[0].name,'الهلال')
    assert.equal(calls.length,4)
    const priced=await run(1,'Hello Cup')
    assert.equal(priced.actions[0].open,'https://revel.eh4.me/login?returnUrl=%2Fevents%2Fclub%2Fopening')
    assert.equal(priced.rows[0].price,'25')
    assert.equal(priced.rows[0].event,'Hello Cup')
    assert.ok(!JSON.stringify(priced).includes(secret))
    const services=await run(2)
    assert.ok(services.rows.some(x=>x.open==='https://revel.eh4.me/register'))
    assert.ok(services.rows.some(x=>x.open==='https://revel.eh4.me/login'))
    assert.equal(calls.length,6)
    async function link(who){
      const start=await begin()
      const headers={cookie:start.headers.get('set-cookie').split(';')[0],origin}
      const review=await post('/oauth/authorize',{key:agent.key,nonce:nonce(await start.text())},200,true,headers)
      const link=await post('/oauth/authorize',{nonce:nonce(await review.text()),approve:'link'},reviewed?303:403,true,headers)
      if(!reviewed)return assert.equal(link.headers.get('location'),null)
      const target=new URL(link.headers.get('location')),q=target.searchParams
      assert.equal(target.origin+target.pathname,'https://revel.eh4.me/oauth/authorize')
      assert.equal(q.get('scope'),'me:read')
      assert.equal(q.get('resource'),'https://revel-api.eh4.me')
      assert.equal(q.get('code_challenge_method'),'S256')
      challenges.set(who,q.get('code_challenge'))
      const back=h=>fetch(host+'/oauth/revel/callback?code='+who+'&state='+q.get('state'),{headers:h,redirect:'manual'})
      assert.equal((await back(auth)).status,400)
      const returned=await back(headers)
      assert.equal((await back(headers)).status,400)
      if(who==='bad')return assert.equal(returned.status,400)
      assert.equal(returned.status,303)
      const code=new URL(returned.headers.get('location')).searchParams.get('code')
      const pair=await (await token({...exchange,code})).json()
      assert.doesNotMatch(JSON.stringify(pair),/private-/)
      const fresh=await (await token({...refresh,refresh_token:pair.refresh_token})).json()
      const c=new Client({name:'fan',version:'1'})
      t.after(()=>c.close())
      await c.connect(new StreamableHTTPClientTransport(new URL(mcp),{requestInit:{headers:{authorization:'Bearer '+fresh.access_token}}}))
      const list=(await c.listTools()).tools
      assert.equal(list.length,client_id==='anf-chatgpt'?8:7)
      return {c,call:(i=3)=>c.callTool({name:list[i].name,arguments:{}})}
    }
    reviewed=false
    await link('unreviewed')
    reviewed=true
    await link('bad')
    const [a,b]=await Promise.all([link('Alice'),link('Bob')])
    if(client_id==='anf-chatgpt'){
      const {cards}=await admin('cards')
      const pass=cards.find(c=>c.kind==='pass')
      const list=cards.find(c=>c.kind==='myTickets')
      assert.equal(pass.published.version,1)
      assert.ok(['review','receipt','resell','transfer'].every(k=>cards.some(c=>c.kind===k)))
      const design={...pass.published.design,title:'تذكرتي',color:'#224466'}
      const edit={id:pass.id,revision:0,design}
      const draft=await admin('card',{...edit,op:'save'})
      const screens=r=>r._meta['anf/view'].designs
      assert.equal(screens(await a.call()).pass.title,'My ticket')
      await post('/admin/card',{...edit,op:'publish'},400,false,{cookie,origin})
      const update=await admin('card',{...edit,revision:draft.revision,op:'publish'})
      const live=screens(await a.call())
      assert.deepEqual(live.pass,design)
      assert.deepEqual(live.myTickets,list.published.design)
      assert.equal(update.published.version,2)
      assert.equal(update.draft,undefined)
      const restored=await admin('card',{op:'restore',id:pass.id,revision:update.revision,version:1})
      assert.deepEqual(restored.draft,pass.published.design)
      assert.deepEqual(screens(await b.call()).pass,design)
      await admin('card',{op:'publish',id:pass.id,revision:restored.revision,design:restored.draft})
      assert.deepEqual(screens(await a.call()).pass,pass.published.design)
      for(const invalid of [{color:'url(example)'},{actions:[]},{fields:[{key:'matrix',label:'Secret',visible:true}]}]){
        await post('/admin/card',{...edit,revision:4,op:'publish',design:{...design,...invalid}},400,false,{cookie,origin})
      }
    }
    const [one,two]=await Promise.all([a.call(),b.call()])
    assert.equal(one.structuredContent.result.rows[0].name,'Alice Cup')
    assert.equal(two.structuredContent.result.rows[0].name,'Bob Cup')
    assert.equal(one.structuredContent.result.truncated,true)
    if(client_id==='anf-chatgpt'){
      const handle=one._meta['anf/handles'][0]
      const view={name:one._meta['anf/actions'].view,arguments:{handle}}
      const detail=await a.c.callTool(view)
      assert.equal(detail._meta['anf/ticket'].reference,'a'.repeat(24))
      assert.ok(detail._meta['anf/ticket'].matrix.length>=21)
      assert.equal(detail._meta['anf/ticket'].image,'https://revel-api.eh4.me/media/example.png')
      assert.ok((await b.c.callTool(view)).isError)
      assert.doesNotMatch(JSON.stringify([one,detail.content]),/00000000-|aaaaaaaaaa|matrix/)
    }
    assert.doesNotMatch(JSON.stringify([one,two,await a.call(4),await b.call(5)]),/private-|test-private/)
    const bills=await b.call(6)
    assert.equal(bills.structuredContent.result.rows[0].total,'123')
    assert.doesNotMatch(JSON.stringify(bills),/test-private/)
    denied=true
    assert.ok((await a.call()).isError)
    assert.equal((await a.c.listTools()).tools.length,3)
    assert.equal((await b.call()).structuredContent.result.rows[0].name,'Bob Cup')
  }else {
    const {resources}=await client.listResources()
    assert.equal(resources.length,1)
    assert.equal(resources[0].uri,tools[0]._meta.ui.resourceUri)
    assert.equal(result._meta['anf/view'].type,'collection')
    const {cards}=await admin('cards')
    const card=cards.find(c=>c.route===ids[0])
    assert.ok(!cards.some(c=>c.route.endsWith('.prepare')))
    const design={...card.defaults,title:'Example results'}
    await admin('card',{op:'publish',id:card.id,revision:0,design})
    const fresh=await client.callTool({name:tools[0].name,arguments:input})
    assert.deepEqual(fresh._meta['anf/view'].designs.collection,design)
    assert.deepEqual(fresh.structuredContent,result.structuredContent)
    assert.equal((await admin('cards')).cards.filter(c=>c.published.version>1).length,1)
    if(name==='ChatGPT'||name==='Workflows'){
      const target=card.targets.find(t=>t.route===ids[name==='Workflows'?1:0])
      const base={span:2,align:'start'}
      const button={...base,type:'button',target:target.id,inputs:target.args.map(()=>name==='Workflows'?'':'title'),text:'Inspect',primary:true}
      const blocks=[{...base,type:'heading',key:'title',text:''},button]
      const hidden=card.targets.find(t=>t.route==='posts.browsePosts')
      if(hidden)blocks.push({...button,target:hidden.id,inputs:[]})
      const command={op:'publish',id:card.id,revision:1,design:{...design,blocks}}
      for(const invalid of [{type:'script'},{...button,when:'secret',match:'present'},{key:'private',type:'field'},{...button,target:'unapproved'},{...button,inputs:['private']}]){
        await post('/admin/card',{...command,design:{...design,blocks:[{...base,...invalid}]}},400,false,{cookie,origin})
      }
      const copy=await admin('card',{...command,op:'copy'})
      assert.equal(copy.library.length,1)
      assert.equal(copy.published.version,2)
      const loaded=await admin('card',{id:card.id,op:'load',revision:copy.revision,copy:copy.library[0].id})
      assert.deepEqual(loaded.draft.blocks,blocks)
      await admin('card',{...command,revision:loaded.revision})
      const built=await client.callTool({name:tools[0].name,arguments:input})
      const served=built._meta['anf/view'].designs.collection.blocks
      assert.equal(served.length,2)
      assert.equal(served[1].call.tool,tools[name==='Workflows'?1:0].name)
      assert.equal(served[1].call.proposal,name==='Workflows')
      assert.deepEqual(built.structuredContent,result.structuredContent)
    }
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
    assert.equal(calls.length,4)
  }
  assert.equal((await fetch(mcp,{headers})).status,401)
  await token({...refresh,refresh_token:next.refresh_token},400)
})

test('Additional MCP clients require exact configured HTTPS callbacks',async t=>{
  const {default:express}=await import('express')
  const {mountMcp}=await import('./mcp.mjs')
  const callback='https://agent.example.org/mcp/callback'
  const app=express()
  const origin='https://console.example.org'
  assert.throws(()=>mountMcp(express(),{origin,callbackURLs:'https://*.example.org/callback'}))
  mountMcp(app,{origin,callbackURLs:callback})
  const server=app.listen(0,'127.0.0.1')
  await new Promise(r=>server.once('listening',r))
  t.after(()=>server.close())
  for(const uri of [callback,callback+'/extra',callback+'?next=elsewhere','https://other.example.org/mcp/callback']){
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/oauth/register',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({redirect_uris:[uri]})})
    assert.equal(r.status,uri===callback?201:400)
  }
})

test('Personal grants expire and cannot be used outside an authorized MCP request',async()=>{
  const {revelClient,asFan,dashboards}=await import('./revel-access.mjs')
  const {sharedRead}=await import('./flows.mjs')
  const d=dashboards[0],step={...d,method:'GET'},plan={base:'https://revel-api.eh4.me',journey:d.journey,share:true,steps:[step]}
  let seen=0
  const service=revelClient('https://anf2.eh4.me','client',async()=>{seen++;return {results:[]}})
  const read=()=>service.read(plan,step,false,()=>true)
  assert.throws(()=>sharedRead({plan}))
  await assert.rejects(read)
  await assert.rejects(asFan({token:'expired',expires:Date.now()-1},()=>true,read))
  await assert.rejects(asFan({token:'removed',expires:Date.now()+60000},()=>false,read))
  assert.equal(seen,0)
})

if(process.env.ANF_BROWSER_CHECK==='1')for(const width of [1440,375])test('Full console navigation '+width,async t=>{
  const dir=mkdtempSync(tmpdir()+'/anf-browser-'),origin='https://console.example.org'
  const key=randomBytes(32).toString('hex'),owner=createHash('sha256').update(key).digest('hex')
  const instance=consoleApp({dir,origin,owner})
  const server=instance.app.listen(0,'127.0.0.1')
  await new Promise(r=>server.once('listening',r))
  t.after(()=>{server.closeAllConnections();server.close();instance.close();rmSync(dir,{recursive:true,force:true})})
  const host='http://127.0.0.1:'+server.address().port
  const r=await fetch(host+'/admin/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({key})})
  const {testConsole}=await import('../test/cards-browser.mjs')
  await testConsole({host,origin,cookie:r.headers.get('set-cookie').split(';')[0],width})
})
