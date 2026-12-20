// Single-replica Community console. First boot must be explicitly authorized.
import {existsSync, readdirSync, lstatSync, accessSync, constants} from 'node:fs'
import {consoleApp} from '../console/server.mjs'

process.umask(0o077)
const {ANF_CONSOLE_ORIGIN:origin, ADMIN_DIGEST:owner, ANF_INITIALIZE, ANF_REVEL}=process.env
if(!origin || !origin.startsWith('https://') || new URL(origin).origin!==origin)
  throw Error('Set ANF_CONSOLE_ORIGIN to the exact public HTTPS origin without a trailing slash')
if(!/^[a-f0-9]{64}$/.test(owner??''))throw Error('Set ADMIN_DIGEST to the lowercase SHA-256 digest of a random owner key')
const dir='/data',paths=[dir,'/vault','/snapshots']
for(const path of paths){
  if(!lstatSync(path).isDirectory())throw Error('Expected a storage directory at '+path)
  accessSync(path,constants.R_OK|constants.W_OK|constants.X_OK)
}
if(!existsSync(dir+'/admin.db')){
  if(ANF_INITIALIZE!=='1'||paths.some(path=>readdirSync(path).length))
    throw Error('Missing workspace. Check all three mounts. Only use ANF_INITIALIZE=1 on empty volumes for a new install.')
  const first=consoleApp({dir,owner,origin,protectedOwner:true,revelEnabled:ANF_REVEL==='1'})
  first.close()
}else if(!lstatSync(dir+'/admin.db').isFile()||!existsSync(dir+'/evidence.pem')||!existsSync('/vault/backup.key')){
  throw Error('Existing workspace is incomplete. Check the data and vault mounts before restarting.')
}
process.env.DATA_DIR=dir
process.env.LOCAL_PROXY='1'
await import('../console/boot.mjs')
