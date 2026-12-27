import test from 'node:test'
import assert from 'node:assert/strict'
import {reservationEngine,bookingActions as actions,bookingTools} from './booking.mjs'
import {revelClient} from './revel-access.mjs'
import {presentation,html} from './chat-ui.mjs'
import {runInNewContext} from 'node:vm'

const selection={event:'M01',tier:'General',quantity:'2',currency:'SAR'}
function setup(patch={},confirmProvider){
  const claims=new Map(),events=[],requests=[]
  const provider=async(fan,action,input)=>{
    requests.push(action)
    if(action==='quote')return {...input,quantity:2,quote:'random_example_provider_quote',start:'2027-01-01T00:00:00Z',
      totalMinor:0,expires:Date.now()+30000,payment:'free',...patch}
    if(confirmProvider)return confirmProvider(input)
    return {quote:input.quote,totalMinor:0,quantity:2,reference:'ABC',status:'confirmed'}
  }
  const run=reservationEngine({claims:{
    acquire(id,digest){if(claims.has(id))return claims.get(id);claims.set(id,{digest,status:'pending'})},
    release(id){claims.delete(id)},finish(id,status){claims.get(id).status=status}
  },ready:()=>true,provider,quota:{take:()=>true},audit:{append:e=>events.push(e)}})
  const ctx={agentId:'agent',valid:()=>true,fan:{booking:true,token:'private-fan'}}
  const quote=()=>run(ctx,actions.quote,selection)
  const confirm=(confirmation,c=ctx)=>run(c,actions.confirm,{confirmation})
  return {run,ctx,quote,confirm,events,requests}
}
test('An exact one-use free quote is isolated to this grant and agent, including concurrent confirmations',async()=>{
  const {ctx,quote,confirm,events,requests}=setup()
  const result=await quote()
  assert.equal(result.structuredContent.result.kind,'review')
  const proof=result._meta['anf/confirmation']
  assert.ok(!JSON.stringify(result.structuredContent).includes(proof))
  assert.equal((await confirm(proof,{...ctx,fan:{...ctx.fan}})).isError,true)
  assert.equal((await confirm(proof,{...ctx,agentId:'other'})).isError,true)
  assert.equal((await confirm(proof,{...ctx,valid:()=>false})).isError,true)
  const pair=await Promise.all([confirm(proof),confirm(proof)])
  assert.equal(pair.filter(x=>x.structuredContent?.result.kind==='receipt').length,1)
  assert.deepEqual(requests,['quote','confirm'])
  assert.equal((await confirm(proof)).isError,true)
  assert.ok(events.some(e=>e.stage==='execution_intent'))
  assert.ok(!JSON.stringify(events).includes(proof))
  assert.ok(bookingTools.every(t=>t._meta.ui.visibility.join()==='app'))
})
test('Deny stale, changed or paid offers and read-only grants',async()=>{
  for(const patch of [{totalMinor:1},{expires:0},{tier:'VIP'},{event:'Other'},{quantity:5},{currency:'USD'},{payment:'offline'}]){
    assert.equal((await setup(patch).quote()).isError,true)
  }
  const {ctx,quote,requests}=setup()
  ctx.fan.booking=false
  assert.equal((await quote()).isError,true)
  assert.deepEqual(requests,[])
})
test('Provider approval and a new explicit scope are both mandatory',async()=>{
  const origin='https://console.example.org'
  let freeBooking=false,granted='me:read'
  const client=revelClient(origin,'agent',async(url,req)=>{
    if(url.pathname==='/api/anf/access')return {client:'agent',callback:origin+'/oauth/revel/callback',allowed:true,mode:'verified',version:2,verified:true,dashboards:['tickets'],freeBooking}
    if(url.pathname==='/o/token')return {token_type:'Bearer',scope:granted,expires_in:90,access_token:'private'}
    assert.equal(url.pathname,'/api/anf/reservations/confirm')
    assert.deepEqual(req.body,{quote:'only-quote'})
    assert.equal(req.headers['Idempotency-Key'],'unique')
    return {ok:true}
  })
  const params=['x','y',()=>true,['tickets']]
  await assert.rejects(client.authorize(...params,true))
  freeBooking=true
  assert.equal(new URL(await client.authorize(...params,true)).searchParams.get('scope'),'me:read tickets:book')
  await assert.rejects(client.exchange(...params,true))
  const read=await client.exchange(...params)
  await assert.rejects(client.reservation(read,'confirm',{},()=>true))
  granted+=' tickets:book'
  const fan=await client.exchange(...params,true)
  await client.reservation(fan,'confirm',{quote:'only-quote',idempotencyKey:'unique'},()=>true)
  freeBooking=false
  await assert.rejects(client.reservation(fan,'confirm',{},()=>true))
})
test('Embedded selection → review → confirmation → receipt uses host tool calls only',async()=>{
  const element=()=>({children:[],append(child){this.children.push(child)},replaceChildren(){this.children=[]}})
  const main=element(),form=element(),info=element(),messages=[]
  const parent={postMessage:m=>messages.push(m)}
  let emit
  runInNewContext(html.split('<script>')[1].split('</script>')[0],{
    parent,window:{addEventListener:(n,f)=>emit=data=>f({source:parent,data:{jsonrpc:'2.0',...data}})},
    document:{querySelector:n=>n==='main'?main:form,getElementById:()=>info,createElement:element}
  })
  const nodes=e=>[e,...e.children.flatMap(nodes)]
  const find=text=>nodes(main).find(n=>n.textContent===text)
  const result={rows:[{name:'General',event:'M01',price:'0.00',price_type:'fixed',currency:'SAR',can_purchase:true}]}
  emit({method:'ui/notifications/tool-result',params:{structuredContent:{result},_meta:presentation({journey:'tickets'},result,actions)}})
  find('+').onclick()
  assert.ok(find('2 tickets'))
  find('Review free reservation').onclick()
  const {quote,confirm}=setup()
  assert.equal(messages.at(-1).params.arguments.quantity,'2')
  emit({id:messages.at(-1).id,result:await quote()})
  find('Confirm free reservation').onclick()
  const req=messages.at(-1)
  emit({id:req.id,result:await confirm(req.params.arguments.confirmation)})
  assert.ok(find('Reservation confirmed'))
  assert.ok(find('ABC'))
  assert.equal(messages.filter(m=>m.method==='tools/call').length,2)
  assert.ok(!messages.some(m=>m.method==='ui/open-link'))
  for(const status of ['active','cancelled']){
    emit({method:'ui/notifications/tool-result',params:{structuredContent:{result},_meta:presentation({journey:'tickets'},result,{...actions,myTickets:'mine'})}})
    find('Review free reservation').onclick()
    emit({id:messages.at(-1).id,result:await quote()})
    find('Confirm free reservation').onclick()
    const last=messages.at(-1)
    emit({id:last.id,error:{code:-1}})
    assert.equal(messages.at(-1).params.name,'mine')
    emit({id:messages.at(-1).id,result:{structuredContent:{result:{kind:'personal',rows:[{name:'M01',tier:'General',start:'2027-01-01T00:00:00+00:00',status}]}}}})
    assert.equal(!!find('Active ticket'),status==='active')
    assert.equal(messages.at(-1).params.name,'mine')
    assert.ok(!find('Confirm free reservation'))
  }
  const access={access:'anf_booking_access'}
  emit({method:'ui/notifications/tool-result',params:{structuredContent:{result},_meta:presentation({journey:'tickets'},result,access)}})
  assert.ok(!find('Review free reservation'))
  find('Connect for free reservations').onclick()
  assert.equal(messages.at(-1).params.name,access.access)
  emit({id:messages.at(-1).id,result:{isError:true,_meta:{'mcp/www_authenticate':['Bearer']}}})
  assert.match(info.textContent,/Nothing reserved/)
  assert.ok(!find('Confirm free reservation'))
  const paid={rows:[{...result.rows[0],limit:1,price:'25.00',open:'https://revel.eh4.me/events/club/opening'}]}
  emit({method:'ui/notifications/tool-result',params:{structuredContent:{result:paid},_meta:presentation({journey:'tickets'},paid,actions)}})
  assert.equal(find('+').disabled,true)
  assert.ok(!find('Review free reservation'))
  find('Buy tickets on Revel ↗').onclick()
  assert.equal(messages.at(-1).method,'ui/open-link')
  assert.equal(messages.at(-1).params.url,paid.rows[0].open)
  const demoStart=messages.length
  const tickets={kind:'personal',rows:[{name:'M15',status:'active'},{name:'M01',status:'cancelled'}]}
  const showTickets=design=>emit({method:'ui/notifications/tool-result',params:{structuredContent:{result:tickets},
    _meta:presentation({journey:'myTickets'},tickets,{search:'events'},{myTickets:design})}})
  showTickets({})
  assert.equal(form.hidden,true)
  assert.ok(!find('Demo actions')&&!find('Resell')&&!find('Transfer'))
  showTickets({showSearch:true,showDemo:true,actions:['resell','transfer'].map(key=>({key,visible:false}))})
  assert.equal(form.hidden,false)
  assert.ok(!find('Demo actions'))
  showTickets({showDemo:true})
  for(const action of ['Resell','Transfer']){
    assert.equal(nodes(main).filter(n=>n.textContent===action).length,1)
    find(action).onclick()
    find('Cancel').onclick()
    find(action).onclick()
    const input=nodes(main).find(n=>n.placeholder)
    input.value=action==='Resell'?'-2':'bad'
    find('Submit').onclick()
    assert.ok(find('Submit'))
    input.value=action==='Resell'?'75.25':'guest@example.com'
    find('Submit').onclick()
    assert.ok(find(action==='Resell'?'Resale price · SAR 75.25':'Recipient · guest@example.com'))
    assert.ok(find(action==='Resell'?'Demo listing created':'Demo transfer completed'))
    find('Done').onclick()
    assert.ok(find('active'))
  }
  assert.equal(messages.length,demoStart)
  const other={presentation:{columns:['city']},rows:[{city:'Riyadh',unselected:'hidden'}]}
  emit({method:'ui/notifications/tool-result',params:{structuredContent:{result:other},_meta:presentation({title:'Locations'},other,{})}})
  assert.ok(find('Riyadh')&&!find('hidden'))
})

import express from 'express'
import {once} from 'node:events'
import {randomBytes,createHash} from 'node:crypto'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {mountMcp,fanProfile,fanPermissions} from './mcp.mjs'

test('ChatGPT OAuth with a simulated provider gates app calls on a displayed offer and live permissions',async t=>{
  const app=express(),origin='https://console.example.org',key='anf_'+randomBytes(32).toString('base64url')
  const hash=(s,enc='hex')=>createHash('sha256').update(s).digest(enc)
  const flows=['tickets','myTickets'].map(journey=>({id:journey,title:journey,journey,inputs:[],share:true,
    base:'https://revel-api.eh4.me',auth:'none',steps:[{method:'GET',auth:'none'}]}))
  const ids=flows.map(f=>'flow-'+f.id+'.run')
  const agent={id:'agent',name:'Booking',permissions:JSON.stringify(ids),expires:Date.now()+600000}
  const extra=['myInvoices','custom'].map(journey=>({...flows[0],journey,id:journey}))
  agent.permissions=JSON.stringify([...ids,'flow-myInvoices.run','flow-custom.run','owner.read'])
  assert.deepEqual(JSON.parse(fanPermissions(agent,[...flows,...extra]).permissions),ids)
  assert.equal(fanPermissions(undefined,flows),undefined)
  const {run,requests}=setup()
  const runtime={async discovery(){return {items:ids.map(id=>({id,effect:'read'}))}},
    async invoke(){return {ok:true,result:{rows:[{name:'General',event:'M01',price:'0.00',price_type:'fixed',currency:'SAR',can_purchase:true}]}}}}
  mountMcp(app,{origin,bookingAgent:'agent',reserve:run,current:()=>({flows,apps:[],runtime}),
    allows:()=>true,healthy:()=>true,proofs:new Map(),agent:d=>d===fanProfile?fanPermissions(agent,flows):d===hash(key)?agent:null,
    revel:{enabled:true,active:f=>!!f?.token,authorize:state=>'https://provider.example.org/?state='+state,
      exchange:(code,v,valid,keys,booking)=>({booking,token:'example'})}})
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const base='http://127.0.0.1:'+server.address().port
  const verifier=randomBytes(32).toString('base64url')
  const profile={client_id:'anf-chatgpt',redirect_uri:'https://chatgpt.com/connector_platform_oauth_redirect',resource:origin+'/mcp'}
  async function begin(scope){
    const start=await fetch(base+'/oauth/authorize?'+new URLSearchParams({...profile,state:'state',response_type:'code',
      scope,code_challenge_method:'S256',code_challenge:hash(verifier,'base64url')}))
    assert.equal(start.status,200,await start.clone().text())
    const headers={origin,cookie:start.headers.get('set-cookie').split(';')[0]}
    const post=(path,data)=>fetch(base+path,{headers,method:'POST',body:new URLSearchParams(data),redirect:'manual'})
    const nonce=html=>html.match(/name="nonce" value="([^"]+)"/)[1]
    const review=await start.text()
    assert.match(review,/Sign in with Revel/)
    assert.doesNotMatch(review,/name="key"/)
    return {headers,post,nonce,review}
  }
  async function readOnly(approve){
    const {review,post,nonce}=await begin('anf.read')
    assert.doesNotMatch(review,/value="book"/)
    assert.match(review,/separate permission/)
    return post('/oauth/authorize',{nonce:nonce(review),approve})
  }
  const dev=await readOnly('developer')
  assert.match(await dev.text(),/name="key"/)
  const login=await readOnly('link')
  assert.equal(login.status,303)
  assert.equal(new URL(login.headers.get('location')).origin,'https://provider.example.org')
  assert.equal((await readOnly('book')).status,400)
  const redirectRead=await readOnly('yes')
  const readCode=new URL(redirectRead.headers.get('location')).searchParams.get('code')
  const readGrant=await (await fetch(base+'/oauth/token',{method:'POST',body:new URLSearchParams({
    ...profile,code:readCode,code_verifier:verifier,grant_type:'authorization_code'})})).json()
  assert.equal(readGrant.scope,'anf.read')
  const reader=new Client({name:'read-test',version:'1'})
  await reader.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{authorization:'Bearer '+readGrant.access_token}}}))
  t.after(()=>reader.close())
  const readTools=(await reader.listTools()).tools
  assert.equal(readTools.length,4)
  for(const name of Object.values(actions)){
    const item=readTools.find(t=>t.name===name)
    assert.equal(item._meta['openai/widgetAccessible'],true)
    assert.deepEqual(item._meta.ui.visibility,['app'])
  }
  const access=readTools.find(x=>x.name==='anf_booking_access')
  assert.deepEqual(access._meta.securitySchemes,[{type:'oauth2',scopes:['anf.read','anf.book']}])
  const challenge=await reader.callTool({name:access.name,arguments:{}})
  assert.equal(challenge.isError,true)
  const bearer=challenge._meta['mcp/www_authenticate'][0]
  assert.ok(bearer.includes(origin+'/.well-known/oauth-protected-resource/mcp'))
  assert.match(bearer,/scope="anf.read anf.book", error="insufficient_scope", error_description="/)
  assert.ok((await reader.callTool({name:actions.quote,arguments:selection})).isError)
  assert.ok((await reader.callTool({name:actions.confirm,arguments:{confirmation:'invalid'}})).isError)
  const readResult=await reader.callTool({name:readTools[0].name,arguments:{}})
  assert.equal(readResult._meta['anf/actions'].access,access.name)
  assert.equal(readResult._meta['anf/actions'].confirm,undefined)
  assert.deepEqual(requests,[])
  const {review,post,nonce,headers}=await begin('anf.book anf.read')
  assert.match(review,/value="book"/)
  const link=await post('/oauth/authorize',{nonce:nonce(review),approve:'book'})
  const state=new URL(link.headers.get('location')).searchParams.get('state')
  const redirect=await fetch(base+'/oauth/revel/callback?code=example&state='+state,{headers,redirect:'manual'})
  const code=new URL(redirect.headers.get('location')).searchParams.get('code')
  const grant=await (await post('/oauth/token',{...profile,code,code_verifier:verifier,grant_type:'authorization_code'})).json()
  assert.equal(grant.scope,'anf.read anf.book')
  const client=new Client({name:'test',version:'1'})
  await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{authorization:'Bearer '+grant.access_token}}}))
  t.after(()=>client.close())
  const list=(await client.listTools()).tools
  assert.equal(list.length,6)
  const call=(name,args)=>client.callTool({name,arguments:args})
  assert.match((await call(access.name,{})).content[0].text,/access is active/)
  assert.ok((await call(actions.quote,selection)).isError)
  await call(list[0].name,{})
  assert.ok((await call(actions.quote,{...selection,event:'Another'})).isError)
  const quote=await call(actions.quote,selection)
  const args={confirmation:quote._meta['anf/confirmation']}
  assert.equal((await call(actions.confirm,args)).structuredContent.result.kind,'receipt')
  assert.ok((await call(actions.confirm,args)).isError)
  agent.permissions=JSON.stringify(ids.slice(0,1))
  assert.ok((await call(actions.quote,selection)).isError)
  assert.deepEqual(requests,['quote','confirm'])
})

test('lost response and mismatched receipts cannot turn into a second dispatch or a receipt',async()=>{
  for(const reply of [()=>{throw Error('Lost after dispatch')},input=>({quote:input.quote,status:'confirmed',totalMinor:1,quantity:2,reference:'wrong'}),
    input=>({quote:input.quote,status:'confirmed',totalMinor:0,quantity:1,reference:'wrong'}),
    ()=>({quote:'different',status:'confirmed',totalMinor:0,quantity:2,reference:'wrong'})]){
    const {quote,confirm,requests}=setup({},reply)
    const proof=(await quote())._meta['anf/confirmation']
    assert.equal((await confirm(proof)).isError,true)
    assert.equal((await confirm(proof)).isError,true)
    assert.deepEqual(requests,['quote','confirm'])
  }
})

test('Japanese embedded booking translates controls but preserves API bindings and proof',async()=>{
  const element=()=>({children:[],append(child){this.children.push(child)},replaceChildren(){this.children=[]}})
  const main=element(),form=element(),header=element(),info=element(),messages=[]
  const parent={postMessage:m=>messages.push(m)}
  let emit
  runInNewContext(html.split('<script>')[1].split('</script>')[0],{
    parent,window:{addEventListener:(_,f)=>emit=data=>f({source:parent,data:{jsonrpc:'2.0',...data}})},
    document:{querySelector:n=>({main,form,header})[n],getElementById:()=>info,createElement:element}
  })
  const nodes=e=>[e,...e.children.flatMap(nodes)]
  const find=text=>nodes(main).find(n=>n.textContent===text)
  const result={rows:[{name:'General',event:'M01',price:'0.00',price_type:'fixed',currency:'SAR',can_purchase:true}]}
  const meta=presentation({journey:'tickets',title:'Ticket options by event name'},result,actions,{},'ja-JP')
  emit({method:'ui/notifications/tool-result',params:{structuredContent:{result},_meta:meta}})
  assert.equal(header.textContent,'チケットの選択')
  find('+').onclick()
  assert.ok(find('2枚'))
  find('無料予約の内容を確認').onclick()
  assert.deepEqual({...messages.at(-1).params.arguments},selection)
  const {quote,confirm}=setup()
  const review=await quote()
  emit({id:messages.at(-1).id,result:review})
  find('無料予約を確定').onclick()
  const req=messages.at(-1)
  assert.equal(req.params.arguments.confirmation,review._meta['anf/confirmation'])
  emit({id:req.id,result:await confirm(req.params.arguments.confirmation)})
  assert.ok(find('予約が確定しました')&&find('ABC'))
})
