import test from 'node:test'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs'
import {randomUUID,createHash} from 'node:crypto'
import {tmpdir} from 'node:os'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
test('managed releases require fresh proof, undo and update restart with persistent data',{timeout:55000},async t=>{
 const home=mkdtempSync(tmpdir()+'/switch-example-')
 const key=randomUUID()
 writeFileSync(home+'/owner.sha256',createHash('sha256').update(key).digest('hex'))
 const channel=JSON.parse(readFileSync('console/channel.json','utf8'))
 const {version,previous}=channel
 const base='http://127.0.0.1:8080',origin='http://localhost:8080'
 let cookie='',proc
 function start(){
   proc=spawn(process.execPath,['console/boot.mjs','--local'],{env:{...process.env,ANF_HOME:home},stdio:['ignore','ignore','inherit']})
 }
 async function stop(){
   if(proc.exitCode===null&&proc.signalCode===null){const exit=once(proc,'exit');proc.kill('SIGINT');await exit}
 }
 t.after(async()=>{await stop();rmSync(home,{recursive:true,force:true})})
 const post=async(route,body={},code=200)=>{
   const r=await fetch(base+'/admin/'+route,{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify(body),signal:AbortSignal.timeout(1500)})
   assert.equal(r.status,code,route)
   if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
   return r.json()
 }
 async function ready(target){
   for(let i=0;i<75;i++){
     await wait(180)
     if(proc.exitCode!==null)throw Error('Launcher stopped')
     try{
       if(!cookie)await post('login',{key})
       const state=await post('state')
       if(state.release.current===target&&state.release.available)return state
     }catch{}
   }
   throw Error('Release not ready '+target)
 }
 start()
 const first=await ready(version)
 assert.equal(first.release.undo,previous.version)
 const undo={mode:'undo',confirm:true,from:version,to:previous.version}
 await post('release',{...undo,key:'incorrect'},400)
 await post('release',{...undo,key,to:'unknown'},400)
 await post('release',{...undo,key,confirm:false},400)
 await post('theme',{headline:'Release fixture',color:'#004422',cta:'Inspect'})
 await post('release',{...undo,key})
 const prior=await ready(previous.version)
 assert.equal(prior.release.update,version)
 const serverVersion=async()=> (await (await fetch(base+'/registry/mcp/server-card')).json()).version
 assert.equal(await serverVersion(),previous.version)
 assert.ok(JSON.stringify(prior).includes('Release fixture'))
 const ui=()=>fetch(base+'/directory.js').then(r=>r.text())
 assert.ok(!(await ui()).includes('previewCatalog'))
 await stop()
 start()
 await ready(previous.version)
 await post('release',{mode:'update',from:previous.version,to:version,confirm:true,key})
 assert.ok(JSON.stringify(await ready(version)).includes('Release fixture'))
 assert.ok((await ui()).includes('previewCatalog'))
 assert.equal(await serverVersion(),version)
 assert.equal((await post('evidence')).valid,true)
})
