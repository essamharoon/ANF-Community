import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto'

// Single-writer console. Persist only issued grants, never pending consent,
// authorization codes, one-use offers or ticket handles.
export function grantStore(db,hex,binding){
  const table='oauth_grants'
  if(!hex){
    if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))db.exec('DELETE FROM oauth_grants')
    return
  }
  if(!/^[a-f0-9]{64}$/.test(hex))throw Error('ANF_SESSION_KEY must be 32 random bytes encoded as lowercase hex')
  const key=Buffer.from(hex,'hex')
  db.exec('CREATE TABLE IF NOT EXISTS oauth_grants(refresh TEXT PRIMARY KEY,expires INTEGER NOT NULL,sealed BLOB NOT NULL)')
  const aad=id=>Buffer.from(JSON.stringify(['anf-grant-v1',binding,id]))
  const remove=id=>db.prepare('DELETE FROM oauth_grants WHERE refresh=?').run(id)
  const clean=()=>db.prepare('DELETE FROM oauth_grants WHERE expires<=?').run(Date.now())
  function save(id,value){
    clean()
    const iv=randomBytes(12)
    const cipher=createCipheriv('aes-256-gcm',key,iv)
    cipher.setAAD(aad(id))
    const data=cipher.update(JSON.stringify(value),'utf8')
    const sealed=Buffer.concat([iv,data,cipher.final(),cipher.getAuthTag()])
    db.prepare('INSERT INTO oauth_grants VALUES(?,?,?)').run(id,value.expires,sealed)
  }
  function load(){
    clean()
    const rows=[]
    for(const {refresh,sealed} of db.prepare('SELECT refresh,sealed FROM oauth_grants').all()){
      try{
        const cipher=createDecipheriv('aes-256-gcm',key,sealed.subarray(0,12))
        cipher.setAAD(aad(refresh))
        cipher.setAuthTag(sealed.subarray(-16))
        const v=JSON.parse(Buffer.concat([cipher.update(sealed.subarray(12,-16)),cipher.final()]).toString())
        if(v.expires>Date.now()&&rows.length<1024){rows.push([refresh,v]);continue}
      }catch{/* Rotation or a changed workspace invalidates the grant. */}
      remove(refresh)
    }
    return rows
  }
  return {save,load,remove,clean}
}
