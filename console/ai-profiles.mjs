import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'
import {secretFile} from './recovery.mjs'
import {check} from './connectors.mjs'

// Keep these settings local to the owner console, separate from gateway sync.
export function profiles({action,read,save,tx,log,active,prove,profileKey,isOwnerKey},configure,server){
  const serverProfile=server?.provider&&{provider:server.provider,managed:true,
    host:['ollama','azure'].includes(server.provider)?new URL(server.url).hostname:''}
  const list=()=>read('aiProfiles',[])
  const summary=({id,provider,model,host})=>({id,provider,model,host})
  const aad=p=>Buffer.from(JSON.stringify(summary(p)))
  const status=()=>({
    provider:server?.provider||null,model:server?.model||null,invalid:!!server?.invalid,
    profiles:list().map(summary)
  })
  action('aistatus',status)
  action('aimodel',async(body,res)=>{
    const {model,remove,reuse}=body
    let {provider,host='',apiKey=''}=body
    if(remove!==undefined){
      check(list().some(p=>p.id===remove),'Select a saved model.')
      prove(body)
      tx(()=>{
        save('aiProfiles',list().filter(p=>p.id!==remove))
        log('Owner','Removed AI model','success')
      })
      return status()
    }
    let managed=false
    if(reuse!==undefined){
      const source=reuse==='server'?serverProfile:list().find(p=>p.id===reuse)
      check(source&&!apiKey&&!provider&&!host,'Choose a saved model without overriding its provider.')
      const config=await resolve(reuse)
      check(config?.provider,'Server configuration changed.')
      managed=source.managed===true
      provider=source.provider
      host=source.host
      apiKey=config.key||''
    }
    check([provider,model,host,apiKey].every(s=>typeof s==='string')&&
      (!host||provider==='azure'||provider==='ollama')&&host.length<=255&&
      (provider!=='ollama'||!apiKey)&&!/[\s]/.test(host)&&
      !/^(?:sk-|anf_|ghp_|AIza|AKIA)/i.test(model)&&model!==apiKey&&apiKey!==body.key&&!isOwnerKey(apiKey)&&!/^anf_/i.test(apiKey),
      'Check provider, model ID and credential fields.')
    const config=configure({ANF_AI_PROVIDER:provider,ANF_AI_MODEL:model,ANF_AI_HOST:host,ANF_AI_KEY:apiKey})
    check(config?.provider,'Check the provider, model ID, host and API key.')
    prove(body)
    const profile={id:randomUUID(),provider,model,host}
    if(managed)profile.managed=true
    else if(config.key){
      const iv=randomBytes(12)
      const cipher=createCipheriv('aes-256-gcm',await secretFile(profileKey,true),iv)
      cipher.setAAD(aad(profile))
      profile.sealed=Buffer.concat([iv,cipher.update(config.key),cipher.final(),cipher.getAuthTag()]).toString('base64')
    }
    check(active(res.locals.sid),'Sign in again.')
    tx(()=>{
      const rows=list()
      check(reuse===undefined||reuse==='server'||rows.some(p=>p.id===reuse),'The source model was removed.')
      check(rows.length<12,'Remove a saved model before adding another.')
      check(!rows.some(p=>p.provider===provider&&p.model===model&&p.host===host),'Remove this model before replacing its key.')
      save('aiProfiles',[...rows,profile])
      log('Owner','Added AI model','success',provider)
    })
    return {...status(),added:profile.id}
  })
  async function resolve(id){
    if(id===undefined||id==='server')return server
    const p=list().find(row=>row.id===id)
    check(p,'Select an available model.')
    let key
    if(p.managed){
      check(serverProfile&&serverProfile.provider===p.provider&&serverProfile.host===p.host&&!p.sealed,
        'Server settings changed. Select a new model.')
      key=server.key
    }
    if(p.sealed){
      try{
        const bytes=Buffer.from(p.sealed,'base64')
        const cipher=createDecipheriv('aes-256-gcm',await secretFile(profileKey,false),bytes.subarray(0,12))
        cipher.setAAD(aad(p))
        cipher.setAuthTag(bytes.subarray(-16))
        key=Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString()
      }catch{check(false,'Cannot unlock this model. Restore the vault or remove and add the model again.')}
    }
    check(list().some(row=>row.id===id),'Select an available model.')
    return configure({ANF_AI_PROVIDER:p.provider,ANF_AI_MODEL:p.model,ANF_AI_HOST:p.host,ANF_AI_KEY:key})
  }
  return resolve
}
