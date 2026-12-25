import {check} from './connectors.mjs'

const day=86400000
const recommended='gpt-6.2-sol'
const unavailable='Model discovery failed. Check the connection or enter an ID manually.'
const denied='Provider denied discovery. Check the key and model listing permissions.'
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const nonChat=/(?:^|[\/:._-])(?:embedding[s]?|embed|moderation|whisper|transcribe|tts|dall-e|sora|realtime|image|audio|rerank|video)(?:$|[\/:._-])/i

// Only return allowlisted catalog fields. Never relay provider error bodies.
function reader(send){
  const signal=AbortSignal.timeout(18000)
  let remaining=12*1024*1024
  return async(url,headers,body)=>{
    const response=await send(url,{method:body?'POST':'GET',headers,body,signal,redirect:'error'})
    if(!response.ok){
      await response.body?.cancel()
      check(![401,403].includes(response.status),denied)
      check(response.status!==429,'Provider rate limit reached. Try again later.')
      throw Error()
    }
    const chunks=[]
    for await(const chunk of response.body){
      remaining-=chunk.length
      if(remaining<0)throw Error()
      chunks.push(chunk)
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  }
}

async function azure(host,env,get){
  const {ANF_AZURE_TENANT_ID:tenant,ANF_AZURE_CLIENT_ID:client,ANF_AZURE_CLIENT_SECRET:secret,
    ANF_AZURE_SUBSCRIPTION_ID:subscription,ANF_AZURE_RESOURCE_GROUP:group,ANF_AZURE_ACCOUNT:account}=env
  check([tenant,client,subscription].every(x=>uuid.test(x))&&secret&&group&&/^[\w.()-]{1,90}$/.test(group)&&
    account&&host===account+'.openai.azure.com','Configure Azure discovery for this account in Coolify or enter a deployment name manually.')
  const token=await get('https://login.microsoftonline.com/'+tenant+'/oauth2/v2.0/token',
    {'Content-Type':'application/x-www-form-urlencoded'},new URLSearchParams({
      client_id:client,client_secret:secret,scope:'https://management.azure.com/.default',grant_type:'client_credentials'
    }).toString())
  if(typeof token.access_token!=='string'||!token.access_token)throw Error()
  return {url:'https://management.azure.com/subscriptions/'+subscription+'/resourceGroups/'+group+
    '/providers/Microsoft.CognitiveServices/accounts/'+account+'/deployments?api-version=2024-10-01',
    headers:{Authorization:'Bearer '+token.access_token}}
}
function normalize(provider,row,key){
  const azure=provider==='azure',gemini=provider==='gemini'
  const id=azure||provider==='ollama'?row.name:gemini?row.name?.replace(/^models\//,''):row.id
  if(typeof id!=='string'||!/^[-a-zA-Z0-9.:_/]{1,100}$/.test(id)||/^(?:sk-|anf_|ghp_|AIza|AKIA)/i.test(id)||
      (key&&id.includes(key)))return
  const kind=azure?row.properties?.model?.name:id
  const methods=row.supportedGenerationMethods,outputs=row.architecture?.output_modalities
  if(nonChat.test(kind)||row.lifecycle==='retired'||(gemini&&Array.isArray(methods)&&!methods.includes('generateContent'))||
    (Array.isArray(outputs)&&!outputs.includes('text'))||
    (azure&&row.properties?.provisioningState&&row.properties.provisioningState!=='Succeeded'))return
  const item={id}
  if(provider==='openai'&&id===recommended)item.recommended=true
  if(row.lifecycle==='deprecated'||row.deprecated===true)item.deprecated=true
  const context=row.context_length??row.inputTokenLimit??row.max_input_tokens
  if(Number.isSafeInteger(context)&&context>0)item.context=context
  if(provider==='openrouter'){
    const cost=[row.pricing?.prompt,row.pricing?.completion]
    if(cost.every(x=>typeof x==='string'&&x.trim()&&Number.isFinite(Number(x))&&Number(x)>=0&&Number(x)<100))
      item.usdPerMillion=cost.map(x=>Number((Number(x)*1e6).toFixed(6)))
  }
  return item
}

export async function discoverModels(config,env,send){
  const {provider,key}=config,origin=new URL(config.url).origin,get=reader(send)
  const paths={openai:'/v1/models',claude:'/v1/models?limit=100',openrouter:'/api/v1/models/user',
    gemini:'/v1beta/models?pageSize=100',ollama:'/api/tags'}
  let url=origin+paths[provider],headers={}
  if(provider==='azure')({url,headers}=await azure(new URL(config.url).hostname,env,get))
  else if(provider==='claude')headers={'x-api-key':key,'anthropic-version':'2023-06-01'}
  else if(provider==='gemini')headers={'x-goog-api-key':key}
  else if(provider!=='ollama')headers.Authorization='Bearer '+key
  const start=new URL(url),seen=new Set(),models=new Map()
  while(url){
    if(seen.size>=30||seen.has(url))throw Error()
    seen.add(url)
    const page=await get(url,headers)
    const rows=provider==='azure'?page.value:['gemini','ollama'].includes(provider)?page.models:page.data
    if(!Array.isArray(rows))throw Error()
    for(const row of rows){
      const item=normalize(provider,row,key)
      if(item)models.set(item.id,item)
      if(models.size>10000)throw Error()
    }
    url=null
    if(provider==='azure'&&page.nextLink){
      const next=new URL(page.nextLink)
      if(next.origin!==start.origin||next.pathname!==start.pathname||next.username||next.password||next.hash)throw Error()
      url=next.href
    }else if((provider==='gemini'&&page.nextPageToken)||(['claude','openai'].includes(provider)&&page.has_more)){
      const cursor=provider==='gemini'?page.nextPageToken:page.last_id
      if(typeof cursor!=='string'||!cursor||cursor.length>4096)throw Error()
      const next=new URL(start)
      next.searchParams.set(({claude:'after_id',openai:'after',gemini:'pageToken'})[provider],cursor)
      url=next.href
    }
  }
  return [...models.values()].sort((a,b)=>Number(!!b.recommended)-Number(!!a.recommended)||a.id.localeCompare(b.id))
}

export function installCatalog({action,active,send=fetch,env=process.env,isOwnerKey},configure,resolve){
  const cache=new Map()
  let running=0,count=0,until=0
  action('aimodels',async(body,res)=>{
    const {profile,provider,apiKey='',host=''}=body
    const saved=profile!==undefined
    check(!saved||typeof profile==='string'&&profile.length>0&&!apiKey&&!provider&&!host,'Choose a single credential source.')
    check([host,apiKey].every(s=>typeof s==='string')&&host.length<=255&&!/^anf_/i.test(apiKey)&&!isOwnerKey(apiKey)&&
      (saved||typeof provider==='string'&&(!host||['azure','ollama'].includes(provider))&&(provider!=='ollama'||!apiKey)),
      'Use a provider key only. Never enter an ANF key.')
    const config=saved?await resolve(profile):configure({ANF_AI_PROVIDER:provider,ANF_AI_MODEL:'catalog',ANF_AI_HOST:host,ANF_AI_KEY:apiKey})
    check(config?.provider&&active(res.locals.sid),'Check the provider credentials and hostname.')
    const prev=cache.get(profile)
    if(prev&&body.refresh!==true&&Date.now()-prev.checkedAt<day)return prev
    if(Date.now()>until){count=0;until=Date.now()+60000}
    check(running<3&&count<20,'Wait before refreshing the model list.')
    running++;count++
    try{
      const models=await discoverModels(config,env,send)
      check(active(res.locals.sid),'Sign in again.')
      if(saved)await resolve(profile)
      if(prev){
        const ids=new Set(prev.models.map(x=>x.id))
        for(const model of models)if(!ids.has(model.id))model.new=true
      }
      const result={models,checkedAt:Date.now(),missing:saved&&!models.some(m=>m.id===config.model)}
      if(saved){
        if(cache.size>=16&&!prev)cache.delete(cache.keys().next().value)
        cache.set(profile,result)
      }
      return result
    }catch(err){if(err.safe)throw err;check(false,unavailable)}
    finally{running--}
  })
}
