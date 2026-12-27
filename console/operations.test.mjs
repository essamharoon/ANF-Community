import {createServer} from 'node:https'
import {getCACertificates,setDefaultCACertificates} from 'node:tls'
import {execFileSync} from 'node:child_process'
import {once} from 'node:events'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {consoleApp} from './server.mjs'
import {snapshot} from './recovery.mjs'
import {incidents} from './incidents.mjs'
import {offsite,recoverRemote} from './offsite.mjs'

function memory(){
  const map=new Map()
  return {read:(k,d)=>map.get(k)??d,save:(k,v)=>map.set(k,v)}
}
test('private storage probe, encrypted upload, independent readback and offline restore',async t=>{
  const dir=mkdtempSync(tmpdir()+'/anf-recovery-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  consoleApp({dir,owner:'a'.repeat(64)}).close()
  const db=new DatabaseSync(dir+'/admin.db')
  const fingerprint=JSON.parse(db.prepare('SELECT v FROM evidence_head').get().v).fingerprint
  const ops={key:dir+'/backup.key',folder:dir+'/snapshots'}
  db.exec("INSERT INTO sessions(id,expires) VALUES('old',100); INSERT INTO state VALUES('alertState','{}')")
  const snap=await snapshot(db,ops.folder,ops.key,fingerprint)
  db.close()
  const env={ANF_BACKUP_S3_ENDPOINT:'https://storage.example.org',ANF_BACKUP_S3_REGION:'demo',
    ANF_BACKUP_S3_BUCKET:'private-test',ANF_BACKUP_S3_ACCESS_KEY_ID:'example',ANF_BACKUP_S3_SECRET_ACCESS_KEY:'fake'}
  // Exercise the real SDK against an isolated, path-style HTTPS fixture.
  const key=dir+'/tls.key',cert=dir+'/tls.crt'
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,
    '-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'})
  const trusted=getCACertificates()
  setDefaultCACertificates([...trusted,readFileSync(cert,'utf8')])
  t.after(()=>setDefaultCACertificates(trusted))
  let bytes,privateBucket=false
  const server=createServer({key:readFileSync(key),cert:readFileSync(cert)},async(req,res)=>{
    const path=req.url.split('?')[0]
    const signed=req.headers.authorization?.startsWith('AWS4-HMAC-SHA256')
    if(!signed){res.writeHead(privateBucket?403:200);return res.end()}
    if(path==='/private-test/anf/privacy-probe.enc'){req.resume();return res.end()}
    assert.equal(path,'/private-test/anf/'+snap.sha256+'.enc')
    if(req.method==='PUT'){
      assert.equal(req.headers['if-none-match'],'*')
      const chunks=[]
      for await(const chunk of req)chunks.push(chunk)
      bytes=Buffer.concat(chunks)
      return res.end()
    }
    res.end(bytes)
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  env.ANF_BACKUP_S3_ENDPOINT='https://127.0.0.1:'+server.address().port
  const start=()=>offsite({...memory(),env,ops,fingerprint})
  const blocked=start()
  await blocked.tick(snap)
  assert.equal(blocked.status().state,'failed')
  assert.equal(bytes,undefined)
  privateBucket=true
  const mirror=start()
  await mirror.tick(snap)
  assert.equal(mirror.status().state,'verified')
  assert.equal(bytes.toString('ascii',0,4),'ANF1')
  const recover=dest=>recoverRemote(env,ops.key,dir+dest,'b'.repeat(64),snap.sha256,fingerprint)
  await recover('/fresh')
  const copy=new DatabaseSync(dir+'/fresh/admin.db')
  assert.equal(copy.prepare('SELECT count(*) n FROM sessions').get().n,0)
  assert.equal(copy.prepare("SELECT v FROM state WHERE k='alertState'").get(),undefined)
  assert.equal(JSON.parse(copy.prepare("SELECT v FROM state WHERE k='owner'").get().v),'b'.repeat(64))
  copy.close()
  await assert.rejects(recover('/fresh'))
  bytes[20]^=1
  await assert.rejects(recover('/corrupt'))
  assert.equal(existsSync(dir+'/corrupt'),false)
})
test('incident delivery retries, deduplicates, recovers and conceals webhook',async()=>{
  const handlers={},received=[]
  let now=100000
  const service=incidents({...memory(),env:{ANF_ALERT_WEBHOOK_URL:'https://example.org/private-token'},
    origin:'https://example.org',gate(){},log(){},action:(k,v)=>handlers[k]=v,now:()=>now,
    send:async(u,f,e)=>{received.push(e.status);if(received.length===1)throw Error()}})
  const data={ready:true,auditOK:true,traffic:{errors:3}}
  await service.tick(data)
  await service.tick(data)
  now+=300001
  await service.tick(data)
  await service.tick({...data,traffic:{errors:0}})
  await handlers.alerttest()
  assert.equal(service.status().tested,true)
  await assert.rejects(handlers.alerttest())
  assert.deepEqual(received,['OPEN','OPEN','RECOVERED','TEST'])
  assert.ok(!JSON.stringify(service.status()).includes('private-token'))
  assert.throws(()=>handlers.alerts({events:['unknown']}))
  handlers.alerts({events:[],thresholds:service.status().config.thresholds})
  await service.tick(data)
  assert.equal(received.length,4)
  assert.equal(service.status().tested,false)
})
