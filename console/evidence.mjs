import {createHash,generateKeyPairSync,createPublicKey,sign,verify} from 'node:crypto'
import {readFileSync,existsSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const hash=s=>createHash('sha256').update(s).digest('hex')
const next=(prior,r)=>hash(JSON.stringify([prior,r.id,r.at,r.actor,r.action,r.result,r.ref]))
const statement=({id,root,fingerprint})=>Buffer.from(JSON.stringify(['ANF-evidence-v1',id,root,fingerprint]))
// Iterate over a SQLite snapshot without retaining the full audit in memory.
function verifyRows(data,fingerprint,rows){
  try{
    if(!fingerprint||fingerprint!==hash(data.publicKey)||data.fingerprint!==fingerprint)return false
    let root='',id=0
    for(const row of rows){
      if(Object.keys(row).sort().join(',')!=='action,actor,at,id,ref,result'||!Number.isSafeInteger(row.id)||row.id<=id)return false
      root=next(root,row);id=row.id
    }
    return root===data.root&&id===data.id&&verify(null,statement(data),data.publicKey,Buffer.from(data.signature,'base64'))
  }catch{return false}
}
export function verifyExport(data,fingerprint){
  return Array.isArray(data?.rows)&&verifyRows(data,fingerprint,data.rows)
}
export function verifyDatabase(db,fingerprint){
  const head=JSON.parse(db.prepare('SELECT v FROM evidence_head WHERE k=1').get()?.v||'null')
  if(!head||!verifyRows(head,fingerprint,db.prepare('SELECT * FROM audit ORDER BY id').iterate()))throw Error('Audit integrity check failed')
  return head
}
export function evidence(db,path){
  db.exec('CREATE TABLE IF NOT EXISTS evidence_head(k INTEGER PRIMARY KEY CHECK(k=1),v TEXT NOT NULL)')
  const get=()=>JSON.parse(db.prepare('SELECT v FROM evidence_head WHERE k=1').get()?.v||'null')
  if(existsSync(path)&&!get())throw Error('Missing audit head')
  if(!existsSync(path)){
    if(get())throw Error('Missing audit signing key')
    const key=generateKeyPairSync('ed25519').privateKey.export({type:'pkcs8',format:'pem'})
    writeFileSync(path,key,{mode:0o600,flag:'wx',flush:true})
  }
  const key=readFileSync(path)
  const publicKey=createPublicKey(key).export({type:'spki',format:'pem'})
  const fingerprint=hash(publicKey)
  const seal=(id,root)=>{
    const head={id,root,publicKey,fingerprint}
    const signature=sign(null,statement(head),key).toString('base64')
    db.prepare('INSERT OR REPLACE INTO evidence_head VALUES(1,?)').run(JSON.stringify({...head,signature}))
  }
  const all=()=>db.prepare('SELECT * FROM audit ORDER BY id').all()
  if(!get()){
    let id=0,root=''
    for(const r of db.prepare('SELECT * FROM audit ORDER BY id').iterate()){root=next(root,r);id=r.id}
    seal(id,root)
  }
  function report(){
    const data={...get(),rows:all()}
    return {...data,valid:verifyExport(data,fingerprint)}
  }
  const inspect=()=>verifyDatabase(db,fingerprint)
  inspect()
  function append(actor,action,result='success',ref=''){
    db.exec('SAVEPOINT append_evidence')
    try{
      const prev=get()
      if(!prev||prev.fingerprint!==fingerprint||!verify(null,statement(prev),publicKey,Buffer.from(prev.signature,'base64'))||
          (db.prepare('SELECT max(id) AS id FROM audit').get().id??0)!==prev.id)throw Error('Audit head mismatch')
      const at=Date.now()
      const row=db.prepare('INSERT INTO audit(at,actor,action,result,ref) VALUES(?,?,?,?,?) RETURNING *').get(at,actor,action,result,ref)
      seal(row.id,next(prev.root,row))
      db.exec('RELEASE append_evidence')
    }catch(err){db.exec('ROLLBACK TO append_evidence; RELEASE append_evidence');throw err}
  }
  return {append,report,fingerprint,inspect}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const valid=verifyExport(JSON.parse(readFileSync(process.argv[2],'utf8')),process.argv[3])
  console.log(valid?'Verified ANF evidence':'Evidence check failed')
  if(!valid)process.exitCode=1
}
