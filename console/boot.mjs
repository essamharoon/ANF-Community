// Only run the two reviewed builds packaged with this installation.
// The data volume stores a slot preference, never a path, executable or download URL.
import {fork} from 'node:child_process'
import {readFileSync,writeFileSync,renameSync,cpSync,symlinkSync,mkdtempSync,rmSync,existsSync} from 'node:fs'
import {tmpdir,homedir} from 'node:os'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID,createHash} from 'node:crypto'
process.umask(0o077)
const root=fileURLToPath(new URL('../',import.meta.url))
const local=process.argv[2]==='--local'
const dir=local?resolve(process.env.ANF_HOME||join(homedir(),'.anf','community')):process.env.DATA_DIR||'/data'
const cfg=JSON.parse(readFileSync(join(root,'console/channel.json'),'utf8'))
const marker=join(dir,'console-slot.json')
const stamp=createHash('sha256').update(JSON.stringify(cfg)).update(process.env.REVISION||'local').digest('hex')
const slots=[{path:root,version:cfg.version}]
if(cfg.previous&&process.env.ANF_SYNC!=='console'){
  const prior=mkdtempSync(join(tmpdir(),'anf-previous-'))
  process.on('exit',()=>rmSync(prior,{recursive:true,force:true}))
  for(const name of ['console','src','scripts','package.json'])if(existsSync(join(root,name)))
    cpSync(join(root,name),join(prior,name),{recursive:true})
  symlinkSync(join(root,'node_modules'),join(prior,'node_modules'),'dir')
  for(const [file,body] of Object.entries(cfg.previous.files)){
    if(!/^(console|src)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(m?js|ts|css|html)$/.test(file)||typeof body!=='string')throw Error('Invalid release delta')
    writeFileSync(join(prior,file),body)
  }
  // Preserve a shared supervisor and the same database schema across the pair.
  for(const file of ['console/public/console.js','console/open.mjs','console/directory.mjs','src/protocols/mcp.ts','src/protocols/a2a.ts','src/showcase.ts']){
    const path=join(prior,file)
    if(existsSync(path))writeFileSync(path,readFileSync(path,'utf8').replaceAll(cfg.version,cfg.previous.version))
  }
  slots.push({path:prior,version:cfg.previous.version})
}
let selected=0
if(existsSync(marker)){
  const saved=JSON.parse(readFileSync(marker,'utf8'))
  if(saved.stamp===stamp&&saved.index===1&&slots[1])selected=1
}
let child,closing=false
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{closing=true;child?.kill('SIGTERM')})
function start(index,trial=false){
  const target=slots[index],rollback=slots[1-index]
  let accepted=false,change=false,failed=false
  const channel={current:target.version,update:index===1?rollback.version:null,undo:index===0&&rollback?rollback.version:null}
  child=fork(join(target.path,local?'scripts/community.mjs':'console/server.mjs'),[],{execArgv:[],env:{...process.env,ANF_SLOT:JSON.stringify(channel)},stdio:['inherit','inherit','inherit','ipc']})
  const running=child
  function stopChild(){
    running.kill('SIGTERM')
    const deadline=setTimeout(()=>running.kill('SIGKILL'),32000)
    deadline.unref()
    running.once('exit',()=>clearTimeout(deadline))
  }
  const limit=trial?setTimeout(()=>{failed=true;stopChild()},90000):null
  function accept(){
    if(trial){
      const tmp=marker+'.'+randomUUID()
      writeFileSync(tmp,JSON.stringify({stamp,index}),{flag:'wx',flush:true})
      renameSync(tmp,marker)
    }
    clearTimeout(limit)
    selected=index;accepted=true
    running.send('ready')
  }
  running.on('message',m=>{
    if(closing||failed)return
    if(m==='healthy'&&!accepted)accept()
    if(m==='switch'&&accepted&&rollback&&!change){
      change=true
      stopChild()
    }
  })
  running.once('exit',(code,signal)=>{
    clearTimeout(limit)
    if(closing)return
    if(change)return start(1-index,true)
    if(trial&&!accepted){console.warn('Readiness failed. Restoring last working console.');return start(selected)}
    process.exitCode=code??(signal?1:0)
  })
}
start(selected)
