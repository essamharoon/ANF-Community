import {createHash} from 'node:crypto'
import {outbound} from './outbound.mjs'
import {check} from './connectors.mjs'

const labels={offsite:'Offsite backup failed',runtime:'Service unavailable',backup:'Backup verification failed',audit:'Audit verification failed',
  uncertain:'External submission needs reconciliation',errors:'Server errors',denied:'Access denials',limited:'Rate limiting'}
const defaults={errors:3,denied:25,limited:50}
const validFormat=s=>['json','slack','discord'].includes(s)
function settings(input){
  check(Array.isArray(input?.events)&&input.events.length<=Object.keys(labels).length&&input.events.every(k=>Object.hasOwn(labels,k)),'Choose supported incident types.')
  const thresholds={}
  for(const k of Object.keys(defaults)){
    const n=Number(input.thresholds?.[k])
    check(Number.isSafeInteger(n)&&n>=1&&n<=100000,'Use thresholds between 1 and 100000.')
    thresholds[k]=n
  }
  return {events:[...new Set(input.events)],thresholds}
}
export async function deliver(url,format,event){
  const text='ANF · '+event.status+' · '+event.incidents.map(k=>labels[k]||'Test notification').join(', ')+' · '+event.origin
  const payload=Buffer.from(JSON.stringify(format==='slack'?{text}:format==='discord'?{content:text,allowed_mentions:{parse:[]}}:event))
  const response=await outbound(url,AbortSignal.timeout(8000),{method:'POST',payload,headers:{
    'Content-Type':'application/json','Content-Length':payload.length,'User-Agent':'ANF-Incidents/1'}})
  response.on('error',()=>{})
  response.destroy()
  if(response.statusCode<200||response.statusCode>=300)throw Error('Delivery rejected')
}

export function incidents({origin,env={},read,save,action,gate,log,send=deliver,now=Date.now}){
  const format=env.ANF_ALERT_FORMAT||'json'
  const initial={events:Object.keys(labels),thresholds:{...defaults}}
  for(const k of Object.keys(defaults)){
    const threshold=env['ANF_ALERT_'+k.toUpperCase()]
    if(threshold)initial.thresholds[k]=Number(threshold)
  }
  settings(initial)
  let url
  if(env.ANF_ALERT_WEBHOOK_URL){
    try{
      const u=new URL(env.ANF_ALERT_WEBHOOK_URL)
      if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&validFormat(format))url=u
    }catch{}
  }
  const config=()=>read('alertSettings',initial)
  const history=()=>read('alertHistory',[])
  const state=()=>read('alertState',{active:[],pending:[],retry:0})
  const target=url&&createHash('sha256').update(JSON.stringify([origin,url.href,format])).digest('hex')
  function tested(){
    const proof=read('alertProof')
    return !!target&&proof?.target===target&&proof.at<=now()&&now()-proof.at<30*86400000&&
      ['runtime','audit','backup','offsite','uncertain','errors'].every(k=>config().events.includes(k))
  }
  const status=()=>({tested:tested(),labels,config:config(),active:state().active,history:history(),channel:url?format:env.ANF_ALERT_WEBHOOK_URL?'invalid':'console'})
  let job,lastTest=0
  function record(event,delivery){
    save('alertHistory',[{...event,delivery},...history().filter(e=>e.at!==event.at||e.status!==event.status)].slice(0,30))
  }
  action('alerts',body=>{
    gate()
    save('alertSettings',body.reset===true?initial:settings(body))
    log('Owner','Updated incident settings')
    return status()
  })
  action('alerttest',async()=>{
    gate()
    check(url,'Configure an HTTPS webhook in the deployment first.')
    check(now()-lastTest>=60000,'Wait one minute between test notifications.')
    lastTest=now()
    const event={origin,status:'TEST',incidents:['test'],at:now()}
    try{await send(url,format,event)}catch{
      save('alertProof',null)
      record(event,'failed')
      check(false,'Delivery failed. Check the endpoint and format.')
    }
    record(event,'accepted')
    save('alertProof',{target,at:event.at})
    log('Owner','Sent incident notification test')
    return status()
  })
  async function cycle(data){
    const {events,thresholds}=config()
    const conditions={offsite:['invalid','failed'].includes(data.offsite?.state),runtime:!data.ready,backup:data.configured&&!data.backup,audit:!data.auditOK,uncertain:data.uncertain>0}
    for(const k of Object.keys(defaults))conditions[k]=data.traffic[k]>=thresholds[k]
    const live=events.filter(k=>conditions[k])
    const s=state()
    for(const [type,list] of [['OPEN',live.filter(k=>!s.active.includes(k))],['RECOVERED',s.active.filter(k=>!live.includes(k)&&events.includes(k))]]){
      if(!list.length)continue
      const event={origin,status:type,incidents:list,at:now()}
      record(event,url?'pending':'console')
      if(url)s.pending.push(event)
    }
    s.pending=s.pending.slice(-30)
    if(JSON.stringify(live)!==JSON.stringify(s.active)){
      s.active=live
      save('alertState',s)
    }
    if(!url||!s.pending.length||now()<s.retry)return
    for(const event of s.pending.slice(0,3)){
      try{await send(url,format,event)}catch{
        s.retry=now()+300000
        save('alertProof',null)
        record(event,'failed')
        save('alertState',s)
        return
      }
      record(event,'accepted')
      s.pending.shift()
      s.retry=0
      save('alertState',s)
    }
  }
  return {status,settle:()=>job,tick:data=>job??=cycle(data).finally(()=>{job=undefined})}
}
