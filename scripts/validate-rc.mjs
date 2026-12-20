// Offline acceptance checks. Run after npm run build, against the built SDK.
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {generateKeyPair,exportJWK,SignJWT} from 'jose'
import {SqliteQuota,SqliteStore,JwtIdentity,run,defineService,setPermissions,policyDigest,approvalBinding} from '../dist/index.js'

const pkg=JSON.parse(readFileSync('package.json','utf8'))
const lock=JSON.parse(readFileSync('package-lock.json','utf8'))
assert.equal(pkg.name,'@anf-community/sdk')
assert.equal(pkg.private,undefined)
assert.deepEqual(pkg.publishConfig,{access:'public',tag:'next'})
assert.equal(lock.version,pkg.version)
assert.equal(lock.packages[''].version,pkg.version)
assert.match(pkg.version,/^1\.0\.0-rc\.\d+$/)
for(const adapter of ['mcp','a2a'])assert.ok(readFileSync('dist/protocols/'+adapter+'.js','utf8').includes(pkg.version))
const dir=mkdtempSync(join(tmpdir(),'anf-rc-'))
const file=join(dir,'state.db')
const limits={agent:5000,user:5000,tenant:5000}
const quota=new SqliteQuota(file,{read:limits,write:limits,discover:limits})
let ledger=new SqliteStore(file)
const report={version:pkg.version,commit:process.env.GITHUB_SHA??'local',node:process.version,environment:'single-runner synthetic',productionApproved:false}
try{
  const issuer='https://issuer.example.test',audience='anf-rc'
  const identityKeys=async()=>{
    const {publicKey,privateKey}=await generateKeyPair('ES256',{extractable:true})
    const jwks={keys:[await exportJWK(publicKey)]}
    const issue=(sub,tenant_id,scope)=>new SignJWT({tenant_id,scope}).setIssuedAt().setSubject(sub)
      .setIssuer(issuer).setAudience(audience).setExpirationTime('5m')
      .setProtectedHeader({typ:'at+jwt',alg:'ES256'}).sign(privateKey)
    return {jwks,issue}
  }
  const first=await identityKeys(),second=await identityKeys()
  const identity=new JwtIdentity({issuer,audience,jwks:first.jwks})
  const reader=await first.issue('reader','blue','read')
  const other=await first.issue('reader','green','read')
  const noScope=await first.issue('other','blue','list')
  let reads=0,revoked=false
  const services=[setPermissions(defineService({id:'catalog',capabilities:{
    get:{effect:'read',description:'Synthetic catalog',fields:{resource:'string'},
      async handler({resource},{principal}){
        assert.equal(principal.tenantId,'blue')
        reads++
        await delay(3)
        if(resource==='offline')throw Error('Synthetic upstream unavailable')
        return {resource}
      }}
  }}),{get:{scopes:['read']}})]
  // The fixture is constructed entirely by this test. Real providers require an independently reviewed pin.
  const client=run({identity,quota,audit:ledger,services,approvedDigest:policyDigest(services),
    authorize:({principal,input})=>!revoked&&principal.tenantId==='blue'&&['owned','offline'].includes(input.resource),
    approvals:{verifyAndConsume:async()=>false}})
  const invoke=(credential,resource='owned')=>client.invoke({capability:'catalog.get',credential,input:{resource}})
  const cases=[[reader,'owned','ok'],[other,'owned','denied'],[noScope,'owned','denied'],
    [reader,'restricted','denied'],[reader,'offline','execution_failed'],['','owned','unauthenticated']]
  const timings=[],counts={}
  const start=performance.now()
  for(let wave=0;wave<60;wave++){
    if(wave===50)revoked=true
    await Promise.all(Array.from({length:24},async(_,i)=>{
      const [credential,resource,expected]=cases[i%cases.length]
      const t=performance.now(),response=await invoke(credential,resource)
      timings.push(performance.now()-t)
      const status=response.ok?'ok':response.error
      assert.equal(status,revoked&&credential===reader?'denied':expected)
      if(response.ok)assert.deepEqual(response.result,{resource:'owned'})
      else assert.equal(response.result,undefined)
      counts[status]=(counts[status]??0)+1
    }))
  }
  assert.equal(reads,400)
  assert.deepEqual(counts,{ok:200,denied:800,execution_failed:200,unauthenticated:240})
  const events=ledger.auditEvents()
  assert.equal(new Set(events.filter(e=>['outcome','decision'].includes(e.stage)).map(e=>e.requestId)).size,1440)
  assert.ok(!JSON.stringify(events).includes(reader))
  timings.sort((a,b)=>a-b)
  const percentile=p=>Number(timings[Math.ceil(p*timings.length)-1].toFixed(2))
  report.mixed={workers:24,waves:60,requests:timings.length,counts,handlerCalls:reads,revokedBeforeWave:51,
    p95ms:percentile(.95),p99ms:percentile(.99),elapsedMs:Math.round(performance.now()-start)}
  revoked=false
  identity.replaceKeys(second.jwks)
  assert.equal((await invoke(reader)).error,'unauthenticated')
  assert.ok((await invoke(await second.issue('reader','blue','read'))).ok)
  report.rotation='old signing key rejected and new key accepted'

  // A separate fixture supplies a delegated principal and one-use approvals.
  const principal={agentId:'desk',tenantId:'blue',userId:'sample',grantId:'g1',scopes:['reserve']}
  const credential=randomUUID()
  let mutations=0,consumed=0
  const grants=new Map()
  const writes=[setPermissions(defineService({id:'desk',capabilities:{
    reserve:{effect:'write',fields:{room:'string'},description:'Synthetic reservation',async handler({room}){
      mutations++
      await delay(10)
      if(room==='uncertain')throw Error('Simulated loss of acknowledgment')
      return {room}
    }}
  }}),{reserve:{scopes:['reserve'],approval:true,delegatedUser:true}})]
  const reopen=()=>run({services:writes,approvedDigest:policyDigest(writes),quota,audit:ledger,claims:ledger,
    identity:{verify:async supplied=>supplied===credential?principal:null},
    authorize:({principal,input})=>principal.tenantId==='blue'&&['Sidr','uncertain'].includes(input.room),
    approvals:{async verifyAndConsume(token,binding){
      if(grants.get(token)!==binding)return false
      grants.delete(token);consumed++;return true
    }}})
  const approved=room=>{
    const req={credential,capability:'desk.reserve',input:{room},idempotencyKey:randomUUID(),approval:randomUUID()}
    grants.set(req.approval,approvalBinding(principal,req.capability,req.input,req.idempotencyKey))
    return req
  }
  const ok=approved('Sidr'),lost=approved('uncertain')
  let writer=reopen()
  assert.equal((await writer.invoke({...ok,approval:undefined})).error,'approval_required')
  const race=await Promise.all(Array.from({length:32},()=>writer.invoke(ok)))
  assert.equal(race.filter(r=>r.ok&&!r.replayed).length,1)
  assert.ok(race.every(r=>r.ok||r.error==='in_progress'))
  assert.equal((await writer.invoke(lost)).error,'outcome_uncertain')
  ledger.close()
  ledger=new SqliteStore(file)
  writer=reopen()
  assert.equal((await writer.invoke(ok)).replayed,true)
  assert.equal((await writer.invoke({...ok,input:lost.input})).error,'idempotency_conflict')
  assert.equal((await writer.invoke(lost)).error,'outcome_uncertain')
  assert.equal(mutations,2)
  assert.equal(consumed,2)
  const evidence=JSON.stringify(ledger.auditEvents())
  for(const secret of [credential,ok.approval,lost.approval])assert.ok(!evidence.includes(secret))
  report.writes={concurrentDuplicates:32,confirmedEffects:1,uncertainEffects:1,
    retriesAfterReopen:2,additionalEffects:0,conflictingReplay:'blocked',rawApprovalsInAudit:false}
  console.log(JSON.stringify(report))
}finally{
  ledger.close()
  quota.close()
  rmSync(dir,{recursive:true,force:true})
}
