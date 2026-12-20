// Local development launcher only. Never accepts a key on the command line.
import {homedir,tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {createHash,randomBytes} from 'node:crypto'
import {mkdirSync,mkdtempSync,rmSync,existsSync,lstatSync,readFileSync,writeFileSync} from 'node:fs'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {createInterface} from 'node:readline/promises'

process.umask(0o077)
if(process.versions.node.split('.')[0]!=='24')throw Error('Select Node.js 24 before starting ANF Community.')
if(process.argv.length>3||process.argv[2]&&process.argv[2]!=='--check')throw Error('Use npm run community or npm run community:check')
const {consoleApp}=await import('../console/server.mjs')
const digest=value=>createHash('sha256').update(value).digest('hex')
const origin='http://localhost:8080'
const temporary=process.argv[2]==='--check'
const dir=temporary?mkdtempSync(join(tmpdir(),'anf-verify-')):resolve(process.env.ANF_HOME||join(homedir(),'.anf','community'))
const marker=join(dir,'owner.sha256')
const key=()=>randomBytes(32).toString('base64url')
async function ownerDigest(){
  mkdirSync(dir,{recursive:true,mode:0o700})
  const folder=lstatSync(dir)
  if(!folder.isDirectory()||(process.platform!=='win32'&&((folder.mode&0o077)||folder.uid!==process.getuid())))throw Error('Choose a private ANF_HOME directory owned by your account with mode 0700.')
  if(existsSync(marker)){
    if(!lstatSync(marker).isFile())throw Error('Invalid local owner configuration')
    return readFileSync(marker,'utf8').trim()
  }
  if(existsSync(join(dir,'admin.db')))throw Error('Existing workspace has no launcher configuration. Use its original startup method.')
  if(!process.stdout.isTTY||!process.stdin.isTTY)throw Error('First launch requires a private interactive terminal. For automation use npm run community:check.')
  const secret=key()
  const prompt=createInterface({input:process.stdin,output:process.stdout})
  try{
    console.log('Keep this key private. Store it in a password manager before continuing.')
    console.log('Console access key  '+secret)
    await prompt.question('Press Enter after saving the key. ')
  }finally{prompt.close()}
  const owner=digest(secret)
  writeFileSync(marker,owner+'\n',{mode:0o600,flag:'wx',flush:true})
  return owner
}
async function start(){
  const secret=temporary?key():null
  const instance=consoleApp({dir,origin,updateEnv:temporary?undefined:process.env,owner:temporary?digest(secret):await ownerDigest()})
  const server=instance.app.listen(temporary?0:8080,'127.0.0.1')
  const close=async()=>{
    instance.drain()
    server.closeIdleConnections()
    await new Promise(done=>server.close(done))
    await instance.settle()
    instance.close()
    if(process.connected)process.disconnect()
  }
  try{
    await once(server,'listening')
    if(temporary){
      const base='http://127.0.0.1:'+server.address().port
      const post=(path,data={},cookie='')=>fetch(base+'/admin/'+path,{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(data)})
      assert.equal((await fetch(base+'/health/ready')).status,200)
      assert.equal((await post('state')).status,401)
      assert.equal((await fetch(base+'/v1/capabilities')).status,401)
      const login=await post('login',{key:secret})
      assert.equal(login.status,200)
      const cookie=login.headers.get('set-cookie').split(';')[0]
      assert.equal((await (await post('state',{},cookie)).json()).enabled.length,0)
      assert.equal((await (await post('evidence',{},cookie)).json()).valid,true)
      await post('logout',{},cookie)
      assert.equal((await post('state',{},cookie)).status,401)
      console.log('ANF Community check passed. Local server, sign-in, anonymous denial, signed history and logout verified.')
      return
    }
    console.log('Open '+origin+' in your browser. Press Ctrl+C to stop.')
    let closing=false
    const stop=()=>{if(!closing){closing=true;void close()}}
    process.on('SIGINT',stop)
    process.on('SIGTERM',stop)
  }catch(err){
    if(!temporary)await close()
    throw err
  }finally{if(temporary)await close()}
}
try{await start()}finally{if(temporary)rmSync(dir,{recursive:true,force:true})}
