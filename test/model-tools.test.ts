import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {bindModelTools,modelFormats,modelToolCatalog,defineService,setPermissions,createHybrid,policyDigest,remoteClient} from '../src/index.ts'

test('Portable read contracts for model providers, with actual discovery and dispatch',async t=>{
  let active=true,hits=0
  const services=[setPermissions(defineService({id:'warehouse',capabilities:{
    stock:{description:'Warehouse stock',effect:'read',fields:{sku:'string'},handler:({sku})=>{hits++;return {sku,quantity:0}}},
    balance:{description:'Other scope',effect:'read',fields:{},handler:()=>1}
  }}),{stock:{scopes:['view']},balance:{scopes:['finance']}})]
  const {app,runtime}=createHybrid({services,approvedDigest:policyDigest(services),
    identity:{verify:async key=>key==='agent-secret'&&active?{agentId:'clerk',tenantId:'store',scopes:['view']}:null},
    authorize:()=>true,quota:{take:()=>true},audit:{append:async()=>{}},approvals:{verifyAndConsume:async()=>false}})
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();server.closeAllConnections()})
  const addr=server.address();assert.ok(addr&&typeof addr==='object')
  const host='http://127.0.0.1:'+addr.port
  assert.equal((await fetch(host+'/v1/tools/openai')).status,401)
  const client=remoteClient(host)
  for(const format of modelFormats){
    const bound=await bindModelTools(client,'agent-secret',format)
    const res=await fetch(host+'/v1/tools/'+format,{headers:{authorization:'Bearer agent-secret'}})
    assert.equal(res.status,200)
    assert.deepEqual((await res.json() as {tools:unknown}).tools,bound.tools)
    assert.equal(bound.bindings.length,1)
    assert.doesNotMatch(JSON.stringify(bound),/agent-secret|finance|balance/)
    const name=bound.bindings[0].name
    assert.match(name,/^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/)
    const input={sku:'SKU-1'},args=JSON.stringify(input)
    const calls={
      openai:{type:'function_call',call_id:'item',name,arguments:args},
      chat:{type:'function',id:'item',function:{name,arguments:args}},
      anthropic:{type:'tool_use',id:'item',name,input},
      gemini:{functionCall:{id:'item',name,args:input}}
    }
    const result={ok:true,result:{sku:'SKU-1',quantity:0}}
    const content=JSON.stringify(result)
    const expected={
      openai:{type:'function_call_output',call_id:'item',output:content},
      chat:{role:'tool',tool_call_id:'item',content},
      anthropic:{type:'tool_result',tool_use_id:'item',content,is_error:false},
      gemini:{functionResponse:{name,id:'item',response:result}}
    }
    assert.deepEqual(await bound.execute(calls[format]),expected[format])
    await assert.rejects(bound.execute({type:'other'}))
  }
  const session=await bindModelTools(runtime,'agent-secret','openai')
  const request={name:session.bindings[0].name,type:'function_call',call_id:'a',arguments:'{"sku":"A"}'}
  for(const args of ['[]','bad json','{}','{"sku":123}','{"sku":"A","credential":"user"}'])
    await assert.rejects(session.execute({...request,arguments:args}))
  await assert.rejects(session.execute({...request,name:'other'}))
  active=false
  assert.match(JSON.stringify(await session.execute(request)),/unauthenticated/)
  assert.equal(hits,4)
})
test('Writes, secret arguments and unselected tools stay out of model definitions',()=>{
  const d={id:'inventory.info',effect:'read' as const,fields:{},description:'Inventory'}
  for(const format of modelFormats){
    const {bindings}=modelToolCatalog([d,{...d,id:'x.pay',effect:'write'},{...d,id:'x.token',fields:{credential:'string'}},{...d,id:'x.secret',fields:{client_secret:'string'}}],format)
    assert.deepEqual(bindings.map(x=>x.capability),[d.id])
    assert.deepEqual(modelToolCatalog([d],format,[]).tools,[])
  }
  const batch=Array.from({length:65},(_,i)=>({...d,id:'service.action'+i}))
  assert.throws(()=>modelToolCatalog(batch,'openai'),/64/)
})
