import {compare,httpsOrigin,json,latest,options,sha} from './github.mjs'

export function deployment({env,transport,action,ok,auth,secureChange,ready,backup,log,current,linked}){
  const config=options(env)
  const commit=env.SOURCE_COMMIT
  const controller=linked&&env.ANF_UPDATER_ORIGIN&&httpsOrigin(env.ANF_UPDATER_ORIGIN)
  const key=env.ANF_UPDATER_KEY
  const configured=!!controller&&/^[a-zA-Z0-9_-]{43,128}$/.test(key||'')&&sha(commit)
  let last={},checking,busy=false,timer
  async function check(){
    if(checking)return checking
    if(last.checked>Date.now()-60000)return
    checking=(async()=>{
      try{
        const version=await latest(config.channel,transport)
        last={latest:version,newer:!!version&&compare(version,current)>0}
      }catch{last={failed:true}}
      last.checked=Date.now()
    })().finally(()=>{checking=null})
    return checking
  }
  if(config.automatic){
    void check()
    timer=setInterval(check,parseInt(config.interval)*3600000)
    timer.unref()
  }
  const call=(path,body)=>json(controller+'/'+path,{method:'POST',headers:{
    authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(body)},transport)
  action('checkupdates',async()=>{await check();return last})
  action('deployment',async()=>{
    ok(configured,'Updater unavailable')
    const result=await call('status',{})
    return {phase:result.phase,gateway:result.gateway,previous:result.previous,active:result.active,
      matching:result.commit===commit&&result.version===current}
  })
  action('deployrelease',async(body,res)=>{
    ok(configured&&!busy&&ready()&&auth.status().mfa&&body.confirm===true&&body.from===commit,'Refresh and verify deployment readiness and MFA.')
    const rollback=body.mode==='rollback'
    ok(rollback?sha(body.to):body.mode==='update'&&last.newer&&last.latest===body.to,'Check release details again.')
    secureChange(body)
    busy=true
    try{
      await backup()
      ok(ready()&&auth.active(res.locals.sid),'Check the verified backup and sign in again.')
      log('Owner','Coolify '+body.mode+' requested','approved',commit+' to '+body.to)
      const result=await call('deploy',{mode:body.mode,from:commit,to:body.to,version:current})
      ok(result.accepted===true,'Check Coolify and updater status before retrying.')
      return {accepted:true}
    }finally{busy=false}
  })
  return {close:()=>clearInterval(timer),status:()=>({...config,...last,configured,linked,commit:sha(commit)?commit:null})}
}
