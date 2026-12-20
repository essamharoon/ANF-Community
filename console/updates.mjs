import {readFileSync} from 'node:fs'
const config=JSON.parse(readFileSync(new URL('./channel.json',import.meta.url),'utf8'))
export function releases({action,secureChange,auth,tx,ok,log,ready,ops,currentBackup,linked=false,notify=process.send?.bind(process),channel=process.env.ANF_SLOT?JSON.parse(process.env.ANF_SLOT):null}){
  const versions=channel||{current:config.version,update:null,undo:null}
  let available=false,switching=false
  if(channel&&notify){
    const timer=setInterval(()=>{
      if(ready()){clearInterval(timer);notify('healthy')}
    },600)
    timer.unref()
    process.once('message',m=>{if(m==='ready')available=true})
    process.channel?.unref()
  }
  const status=()=>({...versions,revision:(process.env.SOURCE_COMMIT||process.env.REVISION)?.slice(0,8)||'local',managed:!!channel,available:!linked&&available&&!switching})
  action('release',(body,res)=>{
    ok(!linked&&available&&!switching&&notify&&ready(),'Release switching is unavailable.')
    const {mode,from,to}=body
    ok((mode==='update'||mode==='undo')&&from===versions.current&&to&&to===versions[mode]&&body.confirm===true,'Refresh the release details before continuing.')
    if(ops)ok(currentBackup()?.at>Date.now()-26*3600000,'Wait for a verified backup before switching.')
    if(!auth.status().mfa)auth.requireProof(body)
    secureChange(body)
    tx(()=>log('Owner','Console '+mode+' requested','approved',from+' to '+to))
    switching=true
    res.once('finish',()=>notify('switch'))
    res.once('close',()=>{if(!res.writableFinished)switching=false})
    return {accepted:true,target:to}
  })
  return status
}
