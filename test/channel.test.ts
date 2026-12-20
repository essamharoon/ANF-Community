import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Resolver} from 'node:dns/promises'
import {exportSPKI,generateKeyPair} from 'jose'
import {planChannel,describeChannel,verifyChannel,endorseChannel} from '../src/channel.ts'
import {crawlChannels,fetchChannel} from '../src/channel-index.ts'

const read=(file:string)=>JSON.parse(readFileSync('examples/'+file+'.json','utf8'))
const spec=read('box-office'),selection=read('channel')
const {channel}=planChannel(spec,selection)
const issuer='organizer.example.org'
test('only explicitly selected public GETs can enter a channel',()=>{
  assert.deepEqual(channel.tools,['boxoffice.prices'])
  for(const reads of [[],['buy'],['prices','prices'],['unlisted']]){
    assert.throws(()=>planChannel(spec,{...selection,reads}))
  }
  const {profile,config}=planChannel(spec,selection)
  config.operations[0].scopes=['admin']
  assert.throws(()=>describeChannel(profile,config))
  for(const domain of ['127.0.0.1','host.example.org/path','name@host.org','host.org:80']){
    assert.throws(()=>planChannel(spec,{...selection,profile:{...profile,domain}}))
  }
})

test('issuer key, event, seller, exact tools, lifetime and revocation constrain discovery',async t=>{
  const keys=await generateKeyPair('EdDSA')
  const source={issuer,domain:channel.domain,publicKey:await exportSPKI(keys.publicKey),revoked:[] as string[],scope:channel.scope}
  const doc={channel,endorsement:await endorseChannel(channel,issuer,keys.privateKey)}
  const grant=await verifyChannel(source,doc)
  assert.equal(grant.endpoint,'https://tickets.example.org/mcp')
  for(const change of [{domain:'copy.example.org'},{issuer:'another.org'},{scope:'Another Cup'},
    {publicKey:await exportSPKI((await generateKeyPair('EdDSA')).publicKey)},{revoked:[grant.grant]}]){
    await assert.rejects(verifyChannel({...source,...change},doc))
  }
  await assert.rejects(verifyChannel(source,{...doc,channel:{...channel,tools:['boxoffice.buy']}}))
  await assert.rejects(verifyChannel(source,{...doc,endpoint:'https://copy.example.org'}))
  const index=await crawlChannels([source,{...source,domain:'copy.example.org'}],async()=>doc)
  assert.deepEqual(index.rejected,['copy.example.org'])
  assert.deepEqual(index.search('football'),[grant])
  assert.deepEqual(index.search('تذاكر'),[grant])
  assert.deepEqual(index.search('hotel'),[])
  t.mock.timers.enable({apis:['Date'],now:(grant.expires+1)*1000})
  assert.deepEqual(index.search('*'),[])
  await assert.rejects(verifyChannel(source,doc))
})

test('mixed DNS answers and private targets are rejected before connecting',async t=>{
  const answers=['93.184.216.34','127.0.0.1']
  t.mock.method(Resolver.prototype,'resolve4',async()=>answers)
  for(const ip of ['127.0.0.1','10.1.2.3','169.254.169.254','192.168.1.1','::1']){
    answers[1]=ip
    await assert.rejects(fetchChannel(channel.domain),/Public addresses/)
  }
})
