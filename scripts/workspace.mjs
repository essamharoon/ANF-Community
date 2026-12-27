// Prepare an isolated Compose project. Never deploy or print credentials.
import {mkdirSync,writeFileSync} from 'node:fs'
import {randomBytes,createHash} from 'node:crypto'
import {resolve,join} from 'node:path'
const [slug,origin,folder,...roles]=process.argv.slice(2)
if(!/^[a-z][a-z0-9-]{2,39}$/.test(slug||'')||!folder||!origin?.startsWith('https://')||new URL(origin).origin!==origin)
  throw Error('Usage: node scripts/workspace.mjs organization https://console.example.org NEW_PRIVATE_DIRECTORY [editor=name viewer=name]')
const ids=new Set(),keys={}
function credential(id){
  const raw=randomBytes(32).toString('hex')
  keys[id]=raw
  return createHash('sha256').update(raw).digest('hex')
}
const team=roles.map(pair=>{
  const [role,id]=pair.split('=')
  if(!/^(viewer|editor)=[a-z][a-z0-9_-]{1,39}$/.test(pair)||id==='owner'||ids.has(id)||ids.size>=100)throw Error('Invalid member')
  ids.add(id)
  return {role,id,digest:credential(id)}
})
const dir=resolve(folder)
if(dir.startsWith(resolve('.')+'/'))throw Error('Store credentials outside the checkout')
mkdirSync(dir,{mode:0o700})
const save=(file,text)=>writeFileSync(join(dir,file),text+'\n',{flag:'wx',mode:0o600})
const env=['COMPOSE_PROJECT_NAME=anf-'+slug,'ANF_CONSOLE_ORIGIN='+origin,'ADMIN_DIGEST='+credential('owner'),
  'ANF_BACKUP_S3_PREFIX=anf/'+slug,'ANF_INITIALIZE=0',"ANF_CARD_TEAM='"+JSON.stringify(team)+"'"]
save('workspace.env',env.join('\n'))
save('initial-keys.json',JSON.stringify(keys,null,2))
console.log('Prepared an isolated project. Secure initial-keys.json separately and review workspace.env before initialization.')
