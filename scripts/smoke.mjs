// Operator-run checks for the public ANF console. No credentials, owner
// operations or provider execution. Never follow a provider URL or redirect.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const [base,query,expected]=process.argv.slice(2)
assert.ok(base,'Supply a console HTTPS origin, optionally followed by a directory query and expected service ID')
const origin=new URL(base)
assert.ok(origin.protocol==='https:'&&origin.origin===base,'Supply the exact HTTPS origin without a trailing slash')
async function read(path,body,headers={}){
  const r=await fetch(base+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:body?{'content-type':'application/json',...headers}:headers,body:body?JSON.stringify(body):undefined})
  assert.ok(r.ok,path+' HTTP '+r.status)
  return r.json()
}
const ready=await read('/health/ready')
assert.ok(ready.ok&&ready.backupVerified,'Managed runtime or local backup verification unavailable')
assert.equal((await read('/.well-known/oauth-protected-resource/mcp')).resource,base+'/mcp')
assert.equal((await read('/.well-known/oauth-authorization-server')).issuer,base)
console.log('PASS readiness, verified local backup and MCP OAuth origin')
if(query){
  const doc=await read('/.well-known/anf.json')
  assert.equal(doc.execution,false)
  assert.equal(doc.search,base+'/registry/v1/search')
  assert.equal(doc.mcp,base+'/registry/mcp')
  const ids=items=>items.map(x=>x.id).sort()
  const rest=ids((await read('/registry/v1/search',{query})).result.items)
  assert.ok(expected?rest.includes(expected):rest.length>0,'Expected a matching service on the first page')
  const client=new Client({name:'anf-release-check',version:'1.0.0'})
  try{
    await client.connect(new StreamableHTTPClientTransport(new URL(doc.mcp),{requestInit:{redirect:'error'}}),{timeout:12000})
    const response=await client.callTool({name:'search_services',arguments:{query}},undefined,{timeout:12000})
    assert.deepEqual(ids(response.structuredContent.items),rest)
  }finally{await client.close()}
  console.log('PASS REST and public MCP directory agreement')
  if(doc.agentCard){
    assert.equal(doc.agentCard,base+'/.well-known/agent-card.json')
    const card=await read('/.well-known/agent-card.json')
    assert.ok(card.supportedInterfaces.some(i=>i.url===base+'/registry/a2a'))
    const answer=await read('/registry/a2a',{jsonrpc:'2.0',id:1,method:'SendMessage',params:{
      message:{role:'ROLE_USER',messageId:randomUUID(),parts:[{data:{query}}]}}},{'A2A-Version':'1.0'})
    assert.deepEqual(ids(answer.result.message.parts[0].data.result.items),rest)
    const task=await read('/registry/a2a',{jsonrpc:'2.0',id:2,method:'GetTask',params:{id:randomUUID()}},{'A2A-Version':'1.0'})
    assert.equal(task.id,2)
    assert.equal(task.error?.code,-32001)
    console.log('PASS advertised A2A directory agreement and unknown task response')
  }
}
