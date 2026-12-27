import {verifyDatabase} from './evidence.mjs'
import {DatabaseSync,backup} from 'node:sqlite'
import {createHash,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'
import {createReadStream,createWriteStream} from 'node:fs'
import {mkdir,mkdtemp,readFile,writeFile,unlink,stat,open,appendFile,rename,readdir,rm,copyFile,constants} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {fileURLToPath} from 'node:url'

const MAGIC=Buffer.from('ANF1')
const opts={mode:0o600,flag:'wx'}
export async function secretFile(path,allowCreate){
  try{
    const key=await readFile(path)
    if(key.length!==32)throw Error('Invalid recovery key')
    return key
  }catch(e){
    if(!allowCreate||e.code!=='ENOENT')throw e
    const key=randomBytes(32)
    await writeFile(path,key,{...opts,flush:true})
    return key
  }
}
async function encrypt(src,dst,key){
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(MAGIC)
  await writeFile(dst,Buffer.concat([MAGIC,iv]),opts)
  await pipeline(createReadStream(src),cipher,createWriteStream(dst,{flags:'a'}))
  await appendFile(dst,cipher.getAuthTag(),{flush:true})
}
async function decrypt(src,dst,key,fingerprint){
  const size=(await stat(src)).size
  if(size<=32)throw Error('Invalid snapshot')
  const header=Buffer.alloc(16),tag=Buffer.alloc(16)
  const fd=await open(src,'r')
  try{
    await fd.read(header,0,16,0);await fd.read(tag,0,16,size-16)
  }finally{await fd.close()}
  if(!header.subarray(0,4).equals(MAGIC))throw Error('Invalid snapshot header')
  const dec=createDecipheriv('aes-256-gcm',key,header.subarray(4))
  dec.setAAD(MAGIC);dec.setAuthTag(tag)
  await pipeline(createReadStream(src,{start:16,end:size-17}),dec,createWriteStream(dst,{flags:'wx',mode:0o600}))
  const db=new DatabaseSync(dst)
  try{
    if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok')throw Error('Invalid snapshot database')
    for(const name of ['sessions','agents','state','audit'])db.prepare('SELECT 1 FROM '+name+' LIMIT 1').get()
    if(fingerprint)verifyDatabase(db,fingerprint)
  }finally{db.close()}
}
export async function checksum(file){
  const h=createHash('sha256')
  for await(const data of createReadStream(file))h.update(data)
  return h.digest('hex')
}
export async function verifySnapshot(file,keypath,expected,fingerprint){
  if(!fingerprint||!expected||await checksum(file)!==expected)throw Error('Snapshot mismatch')
  const work=await mkdtemp(join(tmpdir(),'anf-check-'))
  try{
    await decrypt(file,join(work,'verified.db'),await secretFile(keypath,false),fingerprint)
  }finally{await rm(work,{recursive:true,force:true})}
}
export async function snapshot(db,folder,keypath,fingerprint){
  await mkdir(folder,{recursive:true,mode:0o700})
  const names=(await readdir(folder)).filter(n=>/^anf-\d{13}\.enc$/.test(n)).sort()
  const key=await secretFile(keypath,!names.length&&!db.prepare("SELECT 1 FROM state WHERE k='backup'").get())
  const work=await mkdtemp(join(tmpdir(),'anf-backup-'))
  const at=Date.now(),file=join(folder,'anf-'+at+'.enc')
  const temp=file+'.'+randomBytes(12).toString('hex')
  try{
    const plain=join(work,'admin.db')
    await backup(db,plain,{rate:128})
    await encrypt(plain,temp,key)
    await unlink(plain)
    await decrypt(temp,join(work,'verified.db'),key,fingerprint)
    const sha256=await checksum(temp)
    await rename(temp,file)
    for(const name of names.slice(0,-6))await unlink(join(folder,name))
    return {file,at,sha256,bytes:(await stat(file)).size}
  }finally{
    await rm(work,{recursive:true,force:true})
    await rm(temp,{force:true})
  }
}
// Offline only. A restored workspace cannot trust a historical identity or permission.
export async function restore(file,keypath,destination,digest,fingerprint){
  if(!/^[a-f0-9]{64}$/.test(digest||''))throw Error('Provide a fresh recovery owner digest')
  const key=await secretFile(keypath,false)
  await mkdir(destination,{mode:0o700})
  const tmp=await mkdtemp(join(destination,'restore-'))
  const plain=join(tmp,'copy.db')
  try{
    await decrypt(file,plain,key,fingerprint)
    const db=new DatabaseSync(plain)
    try{
      db.exec('PRAGMA journal_mode=DELETE; BEGIN IMMEDIATE; DELETE FROM sessions;')
      db.prepare("UPDATE agents SET revoked=coalesce(revoked,?),permissions='[]'").run(Date.now())
      const save=(k,v)=>db.prepare('INSERT OR REPLACE INTO state VALUES(?,?)').run(k,JSON.stringify(v))
      const table=name=>db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name)
      if(table('evidence_head')){
        const checkpoint=JSON.parse(db.prepare('SELECT v FROM evidence_head WHERE k=1').get().v)
        verifyDatabase(db,fingerprint||checkpoint.fingerprint)
        save('priorEvidence',checkpoint)
        db.exec('DROP TABLE evidence_head')
      }
      if(table('oauth_grants'))db.exec('DELETE FROM oauth_grants')
      if(table('federated'))db.exec('DELETE FROM federated')
      if(table('memory'))db.exec('DELETE FROM memory')
      if(table('offers'))db.exec("UPDATE quotes SET status='withdrawn' WHERE status='open'")
      save('issuer',null)
      save('approvedOrigins',[])
      save('owner',digest);save('factor',null)
      save('settings',{enabled:[],connected:false,count:0})
      db.exec("DELETE FROM state WHERE k IN ('directory','serviceRegistry','alertHistory','alertProof','alertSettings','alertState','offsite','backup','flowsecrets','designs')")
      save('hideDirectoryDemo',true)
      const list=JSON.parse(db.prepare("SELECT v FROM state WHERE k='requests'").get()?.v||'[]')
      save('requests',list.map(x=>x.status==='Pending'?{...x,status:'Expired'}:x))
      db.prepare("INSERT INTO audit(at,actor,action,result,ref) VALUES(?,'System','Offline recovery · access reset','success','')").run(Date.now())
      db.exec('COMMIT')
    }finally{db.close()}
    await copyFile(plain,join(destination,'admin.db'),constants.COPYFILE_EXCL)
  }finally{await rm(tmp,{recursive:true,force:true})}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  process.umask(0o077)
  if(process.argv.length!==5)throw Error('Expected snapshot, key file and new directory')
  await restore(process.argv[2],process.argv[3],process.argv[4],process.env.NEW_OWNER_DIGEST,process.env.ANF_EVIDENCE_FINGERPRINT)
  console.log('Restored into a new directory with all agent grants disabled. Enroll MFA and review policies before use.')
}
