// Run on a separate host. A failed delivery leaves the transition pending.
import {deliver} from '../console/incidents.mjs'
import {fileURLToPath} from 'node:url'
import {setTimeout as sleep} from 'node:timers/promises'

export function watcher(origin,notify,request=fetch){
  if(new URL(origin).origin!==origin||!origin.startsWith('https://'))throw Error('Use a console HTTPS origin')
  let down=false,failures=0
  return async()=>{
    let healthy=false
    try{
      const res=await request(origin+'/health/ready',{signal:AbortSignal.timeout(8000),redirect:'error'})
      const body=await res.json()
      healthy=res.ok&&body.ok===true&&body.backupVerified===true
    }catch{}
    failures=healthy?0:failures+1
    if((!healthy&&failures>=2&&!down)||(healthy&&down)){
      await notify({origin,status:healthy?'RECOVERED':'OPEN',incidents:['runtime'],at:Date.now()})
      down=!healthy
    }
    return healthy
  }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const url=new URL(process.env.ANF_ALERT_WEBHOOK_URL)
  const format=process.env.ANF_ALERT_FORMAT||'json'
  if(url.protocol!=='https:'||url.username||url.password||url.hash||url.port||!['json','discord','slack'].includes(format))throw Error('Check alert destination')
  const tick=watcher(process.argv[2],event=>deliver(url,format,event))
  for(;;){
    try{console.log(new Date().toISOString(),await tick()?'ready':'unavailable')}
    catch{console.warn('Monitor delivery failed')}
    await sleep(60000)
  }
}
