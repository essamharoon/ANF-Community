import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {connect,start} from './server.mjs'
import example from './call.json' with {type:'json'}
import {sandbox} from './rooms.mjs'

test('ChatGPT relay and MCP HTTP return identical read-only room cards',async t=>{
  const server=start(0)
  t.after(()=>server.close())
  await once(server,'listening')
  const base='http://127.0.0.1:'+server.address().port
  const client=await connect(base)
  t.after(()=>client.close())
  const {tools}=await client.listTools()
  assert.deepEqual(tools.map(t=>t.name),['find_rooms'])
  assert.equal(tools[0].annotations.readOnlyHint,true)
  const {resources}=await client.listResources()
  assert.equal(resources.length,1)
  assert.equal(resources[0].uri,tools[0]._meta.ui.resourceUri)
  const {contents}=await client.readResource({uri:resources[0].uri})
  assert.equal(contents[0].mimeType,'text/html;profile=mcp-app')
  assert.match(contents[0].text,/ui\/notifications\/tool-result/)
  await assert.rejects(client.readResource({uri:'ui://anf/unlisted'}))
  const relay=sandbox()
  const {result}=await relay(example)
  const live=await client.callTool(example)
  assert.deepEqual(result,live.structuredContent)
  assert.deepEqual(result,JSON.parse(live.content[0].text))
  assert.deepEqual(result.rooms.map(r=>[r.room,r.start,r.sar]),[['Sidr','14:30',120],['Oasis','15:00',180]])
  const changed=patch=>({...example,arguments:{...example.arguments,...patch}})
  assert.deepEqual((await client.callTool(changed({minimumSeats:11}))).structuredContent.rooms,[])
  assert.deepEqual((await client.callTool(changed({after:'14:30'}))).structuredContent.rooms.map(r=>r.room),['Oasis'])
  for(const call of [{...example,name:'book_room'},changed({tenant:'admin'}),changed({city:'Jeddah'}),
    changed({date:'2027-02-31'}),changed({after:'24:00'}),changed({minimumSeats:-1})]){
    const denied=await client.callTool(call)
    assert.equal(denied.isError,true)
    assert.equal(denied.structuredContent,undefined)
  }
  assert.equal((await fetch(base+'/mcp',{method:'POST',headers:{origin:'https://other.invalid'}})).status,403)
})
