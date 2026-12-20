import cluster from 'node:cluster'
import express from 'express'
import {isAbsolute} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHybrid} from '../../src/hybrid.ts'
import {policyDigest} from '../../src/core.ts'
import {config} from './config.mjs'
import {openStore} from './store.mjs'
import {supervise} from './workers.mjs'

process.umask(0o077)
async function main(){
  const action=process.argv[2]||'serve'
  if(['issue','revoke','approve'].includes(action)){
    let input=''
    for await(const chunk of process.stdin)input+=chunk
    const store=await openStore()
    try{
      const data=JSON.parse(input)
      const result=await store[action](action==='revoke'?data.id:data)
      console.log(JSON.stringify(result))
    }finally{await store.close()}
    return
  }
  const cfg=config()
  if(action==='serve' && cfg.auto && cfg.scaler==='local' && cluster.isPrimary)
    return supervise(cluster,cfg)
  const {ANF_HOST_MODULE:file,ANF_APPROVED_DIGEST:pin,PORT='8080',ANF_BIND='127.0.0.1'}=process.env
  if(!file||!isAbsolute(file))throw Error('Missing host module')
  const {services,authorize,close}=await import(pathToFileURL(file).href)
  if(action==='digest'){console.log(policyDigest(services));await close?.();return}
  if(action!=='serve'||!['127.0.0.1','0.0.0.0'].includes(ANF_BIND)||!/^\d+$/.test(PORT)||+PORT<1||+PORT>65535 ||
    typeof authorize!=='function'||policyDigest(services)!==pin)throw Error('Invalid host configuration')
  const store=await openStore()
  const gateway=createHybrid({services,approvedDigest:pin,maxConcurrent:cfg.concurrency,
    identity:store.identity,quota:store.quota,audit:store.audit,claims:store.claims,approvals:store.approvals,
    authorize:async request=>await store.active(request.principal) && await authorize(request)})
  const app=express()
  app.disable('x-powered-by')
  let stopping=false,active=0
  app.get('/health/ready',async(_,res)=>{
    try{await store.ready();res.sendStatus(stopping?503:200)}catch{res.sendStatus(503)}
  })
  if(cluster.isWorker){
    const report=()=>{if(process.connected)process.send({type:'load',active})}
    const monitor=setInterval(report,200)
    monitor.unref()
    app.use('/v1',(req,res,next)=>{
      active++
      res.once('close',()=>{active--})
      next()
    })
  }
  app.use(gateway.app)
  const server=app.listen(+PORT,ANF_BIND,()=>console.log('Agent gateway ready'))
  server.headersTimeout=10000
  server.requestTimeout=20000
  server.setTimeout(45000,s=>s.destroy())
  function shutdown(){
    if(stopping)return
    stopping=true
    setTimeout(()=>process.exit(1),30000).unref()
    server.close(async()=>{
      await store.close()
      await close?.()
      if(cluster.isWorker && process.connected)process.disconnect()
    })
  }
  process.once('SIGTERM',shutdown)
  process.once('SIGINT',shutdown)
}
main().catch(()=>{
  console.error('Gateway startup or command failed. Check the provider, database, policy pin, host module and scaling settings.')
  process.exit(1)
})
