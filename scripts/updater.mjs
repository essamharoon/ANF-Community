// Run independently of the application being replaced. Only this process holds Coolify credentials.
import {readFileSync,writeFileSync,existsSync,renameSync} from 'node:fs'
import {timingSafeEqual} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import express from 'express'
import {repo,sha,compare,options,json,httpsOrigin,resolveRelease} from '../console/github.mjs'

function requireState(condition){if(!condition)throw Error('Deployment precondition failed')}
const pending=['deploying','rolling back']
export function updater(env,filename,transport=fetch,now=Date.now){
  const uuid=env.ANF_COOLIFY_APP_UUID
  const token=env.ANF_COOLIFY_TOKEN
  const {channel}=options(env)
  const root=httpsOrigin(env.ANF_COOLIFY_ORIGIN)+'/api/v1'
  const consoleUrl=httpsOrigin(env.ANF_CONSOLE_ORIGIN),gatewayUrl=httpsOrigin(env.ANF_GATEWAY_ORIGIN)
  requireState(token&&/^[a-zA-Z0-9_-]{6,100}$/.test(uuid||'')&&consoleUrl!==gatewayUrl)
  const api=(path,body)=>json(root+path,{method:body?'PATCH':'GET',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)},transport)
  const resource='/applications/'+uuid
  const state=existsSync(filename)?JSON.parse(readFileSync(filename,'utf8')):{phase:'idle',uuid}
  requireState(state.uuid===uuid)
  function save(change){
    const updated={...state,...change}
    writeFileSync(filename+'.tmp',JSON.stringify(updated),{mode:0o600,flush:true})
    renameSync(filename+'.tmp',filename)
    Object.assign(state,updated)
  }
  async function project(){
    const app=await api(resource)
    requireState(app.uuid===uuid&&app.build_pack==='dockercompose'&&app.git_branch==='main'&&
      [repo,'https://github.com/'+repo,'https://github.com/'+repo+'.git'].includes(app.git_repository)&&
      app.docker_compose_location?.replace(/^\//,'')==='docker-compose.synced.yaml')
    return app.git_commit_sha||'HEAD'
  }
  async function inspect(){
    const [c,g]=await Promise.all([consoleUrl,gatewayUrl].map(origin=>
      json(origin+'/health/ready',{cache:'no-store'},transport).catch(()=>null)))
    const matched=c?.ok&&g?.ok&&c.service==='console'&&g.service==='gateway'&&
      c.version&&c.version===g.version&&sha(c.commit)&&c.commit===g.commit
    return {gateway:g?.version||null,commit:matched?c.commit:null,version:matched?c.version:null}
  }
  async function status(){
    const health=await inspect()
    return {...health,phase:state.phase,active:pending.includes(state.phase)||busy,
      previous:state.phase==='updated'&&state.target.commit===health.commit?state.previous:null}
  }
  async function launch(target,previous,rollback){
    requireState(sha(target.commit)&&sha(previous.commit)&&target.commit!==previous.commit)
    save({phase:rollback?'rolling back':'deploying',target,previous,started:now(),finished:null})
    // Record intent before the network call. A timeout can still mean Coolify accepted it.
    const reply=await api(resource,{git_commit_sha:target.commit,instant_deploy:true})
    requireState(reply.uuid===uuid)
    return {accepted:true}
  }
  let busy=false
  async function deploy({from,version,to,mode}){
    requireState(!busy&&!pending.includes(state.phase)&&sha(from))
    busy=true
    try{
      const health=await inspect()
      requireState(health.commit===from&&health.version===version)
      const previous={version,commit:from}
      let target
      if(mode==='rollback'){
        requireState(state.phase==='updated'&&state.target.commit===from&&state.previous.commit===to)
        target=state.previous
      }else{
        requireState(mode==='update'&&typeof to==='string'&&compare(to,version)>0)
        target=await resolveRelease(to,channel,transport)
      }
      const pin=await project()
      requireState(pin==='HEAD'||pin===from)
      const history=await api('/deployments/applications/'+uuid+'?take=5')
      requireState(history.deployments.length&&history.deployments.every(d=>['finished','failed','cancelled'].includes(d.status)))
      return await launch(target,previous,mode==='rollback')
    }finally{busy=false}
  }
  async function tick(){
    if(busy||!pending.includes(state.phase))return
    busy=true
    try{
      const {target,previous,started,phase}=state
      const rollback=phase==='rolling back'
      const health=await inspect()
      const pin=await project()
      if(pin!==target.commit){
        if(now()-started>60000)save({phase:'check Coolify pin'})
        return
      }
      const [last]=(await api('/deployments/applications/'+uuid+'?take=1')).deployments
      if(!last||last.commit!==target.commit||!['finished','failed','cancelled'].includes(last.status)){
        if(now()-started>3600000)save({phase:'check Coolify deployment'})
        return
      }
      if(last.status==='finished'){
        if(health.commit===target.commit&&health.version===target.version){
          save({phase:rollback?'rolled back':'updated'})
          return
        }
        if(!state.finished)save({finished:now()})
        if(now()-state.finished<180000)return
      }
      if(rollback)return save({phase:'rollback failed'})
      await launch(previous,target,true)
    }finally{busy=false}
  }
  return {deploy,status,tick}
}

export function listener(controller,key){
  requireState(/^[a-zA-Z0-9_-]{43,128}$/.test(key||''))
  const expected=Buffer.from('Bearer '+key)
  const app=express()
  app.disable('x-powered-by')
  app.get('/health/ready',(_,res)=>res.json({ok:true}))
  app.use((req,res,next)=>{
    const value=Buffer.from(req.headers.authorization||'')
    if(value.length!==expected.length||!timingSafeEqual(value,expected))return res.sendStatus(401)
    next()
  },express.json({limit:1024,inflate:false}))
  for(const method of ['status','deploy'])app.post('/'+method,async(req,res)=>{
    try{res.json(await controller[method](req.body))}
    catch{res.status(409).json({accepted:false})}
  })
  app.use((_err,_req,res,_next)=>res.sendStatus(400))
  return app
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const env=process.env
  const control=updater(env,'/data/deployment.json')
  listener(control,env.ANF_UPDATER_KEY).listen(8080,'0.0.0.0')
  setInterval(()=>control.tick().catch(()=>console.warn('Unable to verify deployment. Check Coolify.')),15000)
}
