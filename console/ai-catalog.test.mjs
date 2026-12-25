import test from 'node:test'
import assert from 'node:assert/strict'
import {discoverModels} from './ai-catalog.mjs'
import {providerConfig} from './assistant.mjs'

const apiKey='provider-test-key'
const config=provider=>providerConfig({ANF_AI_PROVIDER:provider,ANF_AI_MODEL:'test',ANF_AI_KEY:apiKey,
  ANF_AI_HOST:provider==='azure'?'example.openai.azure.com':''})
for(const [provider,base,param] of [
  ['openai','https://api.openai.com/v1/models','after'],
  ['claude','https://api.anthropic.com/v1/models','after_id'],
  ['gemini','https://generativelanguage.googleapis.com/v1beta/models','pageToken']
])test(provider+' pagination stays on provider and filters non-chat models',async()=>{
  let calls=0
  const rows=await discoverModels(config(provider),{},async(url,opts)=>{
    const u=new URL(url)
    assert.equal(u.origin+u.pathname,base)
    assert.equal(opts.redirect,'error')
    assert.equal(opts.method,'GET')
    assert.equal(u.searchParams.get(param),calls?'a/b +c':null)
    assert.equal(url.includes(apiKey),false)
    assert.equal(opts.headers[({openai:'Authorization',gemini:'x-goog-api-key',claude:'x-api-key'})[provider]],provider==='openai'?'Bearer '+apiKey:apiKey)
    const id=calls++?'z':'a'
    return Response.json(provider==='gemini'?{models:[{name:'models/'+id,supportedGenerationMethods:['generateContent']},
      {name:'models/bad',supportedGenerationMethods:['embedContent']}],nextPageToken:calls===1?'a/b +c':null}:
      {data:[{id},{id:'whisper-1'},{id:'retired',lifecycle:'retired'}],has_more:calls===1,last_id:'a/b +c'})
  })
  assert.deepEqual(rows,[{id:'a'},{id:'z'}])
})

test('OpenRouter uses account-filtered catalog, Ollama uses installed tags without authentication',async()=>{
  const router=await discoverModels(config('openrouter'),{},async(url,opts)=>{
    assert.equal(url,'https://openrouter.ai/api/v1/models/user')
    assert.equal(opts.headers.Authorization,'Bearer '+apiKey)
    return Response.json({data:[{id:'maker/chat:free',context_length:32000,pricing:{prompt:'0.000001',completion:'0.000002'}},
      {id:'maker/other',architecture:{output_modalities:['image']}}]})
  })
  assert.deepEqual(router,[{id:'maker/chat:free',context:32000,usdPerMillion:[1,2]}])
  assert.deepEqual(await discoverModels(config('ollama'),{},async(url,opts)=>{
    assert.equal(url,'http://127.0.0.1:11434/api/tags')
    assert.deepEqual(opts.headers,{})
    return Response.json({models:[{name:'chat:8b'}]})
  }),[{id:'chat:8b'}])
})

test('Azure uses management identity only, returns deployment names and rejects unsafe continuation URLs',async()=>{
  const uuid='00000000-0000-0000-0000-000000000001'
  const env={ANF_AZURE_CLIENT_ID:uuid,ANF_AZURE_TENANT_ID:uuid,ANF_AZURE_SUBSCRIPTION_ID:uuid,
    ANF_AZURE_CLIENT_SECRET:'test-secret',ANF_AZURE_RESOURCE_GROUP:'group',ANF_AZURE_ACCOUNT:'example'}
  const base='https://management.azure.com/subscriptions/'+uuid+'/resourceGroups/group/providers/Microsoft.CognitiveServices/accounts/example/deployments'
  let next=base+'?page=2',calls=0
  const send=async(url,opts)=>{
    calls++
    assert.equal(opts.redirect,'error')
    assert.ok(!JSON.stringify(opts).includes(apiKey))
    if(opts.method==='POST'){
      assert.equal(url,'https://login.microsoftonline.com/'+uuid+'/oauth2/v2.0/token')
      assert.equal(new URLSearchParams(opts.body).get('client_secret'),'test-secret')
      return Response.json({access_token:'test-arm'})
    }
    assert.equal(opts.headers.Authorization,'Bearer test-arm')
    assert.ok(url.startsWith(base+'?'))
    if(url.endsWith('page=2'))return Response.json({value:[{name:'second'}]})
    return Response.json({value:[{name:'first',properties:{model:{name:'gpt-6.2-sol'}}},
      {name:'vectors',properties:{model:{name:'text-embedding-3-small'}}}],nextLink:next})
  }
  await assert.rejects(discoverModels(config('azure'),{},send))
  assert.equal(calls,0)
  assert.deepEqual(await discoverModels(config('azure'),env,send),[{id:'first'},{id:'second'}])
  next='https://evil.example/other'
  await assert.rejects(discoverModels(config('azure'),env,send))
  assert.equal(calls,5)
})

test('Reject repeating pagination cursors',async()=>{
  let n=0
  await assert.rejects(discoverModels(config('openai'),{},async()=>{
    n++
    return Response.json({data:[],has_more:true,last_id:'repeat'})
  }))
  assert.equal(n,2)
})
