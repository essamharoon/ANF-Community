// Single replica. Only the default Compose recipe opts in to automatic setup.
import {existsSync, readdirSync, lstatSync, accessSync, constants, readFileSync, writeFileSync} from 'node:fs'
import {initialKey} from './initial-key.mjs'
import {createHash} from 'node:crypto'
import {consoleOrigin} from './coolify-origin.mjs'
import {consoleApp} from '../console/server.mjs'

process.umask(0o077)
const auto=process.argv[2]==='--auto'
const origin=consoleOrigin(process.env)
process.env.ANF_CONSOLE_ORIGIN=origin
const dir='/data',paths=[dir,'/vault','/snapshots']
const mounts=new Set(readFileSync('/proc/self/mountinfo','utf8').split('\n').map(line=>line.split(' ')[4]))
for(const path of paths){
  if(!lstatSync(path).isDirectory() || !mounts.has(path))throw Error('Missing persistent mount at '+path)
  accessSync(path,constants.R_OK|constants.W_OK|constants.X_OK)
}
const fresh=!existsSync(dir+'/admin.db')
if(fresh){
  if((!auto && process.env.ANF_INITIALIZE!=='1') || paths.some(path=>readdirSync(path).length))
    throw Error('Missing workspace. Check all three mounts. Setup requires empty volumes.')
}else if(!lstatSync(dir+'/admin.db').isFile()||!existsSync(dir+'/evidence.pem')||!existsSync('/vault/backup.key')){
  throw Error('Existing workspace is incomplete. Check the data and vault mounts before restarting.')
}

const digestFile='/vault/console.digest', marker='/data/console.digest'
let owner=process.env.ADMIN_DIGEST
if(fresh && auto){
  const key=initialKey(process.env.ANF_CONSOLE_ACCESS_KEY)
  owner=createHash('sha256').update(key).digest('hex')
  const options={flag:'wx',mode:0o600,flush:true}
  writeFileSync(digestFile,owner,options)
  writeFileSync(marker,owner,options)
  writeFileSync('/vault/initial-console-key',key,options)
}else if(!fresh && (existsSync(marker)||existsSync(digestFile))){
  if(!existsSync(marker)||!existsSync(digestFile)||readFileSync(marker,'utf8')!==readFileSync(digestFile,'utf8'))
    throw Error('Data and vault do not match. Restore the original volumes.')
  owner=readFileSync(digestFile,'utf8')
}else if(!fresh && !owner){
  throw Error('Existing manual workspace. Use docker-compose.manual.yaml with the original ADMIN_DIGEST and volumes.')
}
if(!/^[a-f0-9]{64}$/.test(owner??''))throw Error('Invalid console credential digest')
delete process.env.ANF_CONSOLE_ACCESS_KEY
delete process.env.SERVICE_PASSWORD_64_ANFCONSOLE
process.env.ADMIN_DIGEST=owner
if(fresh){
  const first=consoleApp({dir,owner,origin,protectedOwner:true,revelEnabled:process.env.ANF_REVEL==='1'})
  first.close()
}
if(existsSync('/vault/initial-console-key'))console.log('First sign-in: check Coolify Environment Variables for SERVICE_PASSWORD_64_ANFCONSOLE or run anf-key in the console terminal.')
process.env.DATA_DIR=dir
process.env.LOCAL_PROXY='1'
await import('../console/boot.mjs')
