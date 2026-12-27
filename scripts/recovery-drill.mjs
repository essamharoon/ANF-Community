// CI-only fixture. The public test key must never protect real data.
import {mkdtempSync,rmSync,writeFileSync,copyFileSync,appendFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import {consoleApp} from '../console/server.mjs'
import {snapshot,verifySnapshot,restore} from '../console/recovery.mjs'

const dir=mkdtempSync(tmpdir()+'/anf-drill-')
try{
  const key=dir+'/test.key',file='synthetic.enc'
  writeFileSync(key,Buffer.alloc(32,17),{mode:0o600})
  if(process.argv[2]==='create'){
    consoleApp({dir,owner:'a'.repeat(64)}).close()
    const db=new DatabaseSync(dir+'/admin.db')
    db.exec("INSERT INTO sessions(id,expires) VALUES('synthetic',100)")
    const fingerprint=JSON.parse(db.prepare('SELECT v FROM evidence_head').get().v).fingerprint
    const copy=await snapshot(db,dir+'/snapshots',key,fingerprint)
    db.close()
    copyFileSync(copy.file,file)
    appendFileSync(process.env.GITHUB_OUTPUT,'sha='+copy.sha256+'\nfingerprint='+fingerprint+'\n')
  }else{
    const {SHA,FINGERPRINT}=process.env
    await verifySnapshot(file,key,SHA,FINGERPRINT)
    await restore(file,key,dir+'/new','b'.repeat(64),FINGERPRINT)
    const db=new DatabaseSync(dir+'/new/admin.db',{readOnly:true})
    assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n,0)
    assert.equal(JSON.parse(db.prepare("SELECT v FROM state WHERE k='owner'").get().v),'b'.repeat(64))
    assert.equal(JSON.parse(db.prepare("SELECT v FROM state WHERE k='priorEvidence'").get().v).fingerprint,FINGERPRINT)
    db.close()
    console.log('PASS independent restore, access reset and prior audit checkpoint')
  }
}finally{rmSync(dir,{recursive:true,force:true})}
