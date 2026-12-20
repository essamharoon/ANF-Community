import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,randomBytes} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync,readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {consoleApp} from './server.mjs'
import {base32,totp} from './security.mjs'
import {snapshot,restore} from './recovery.mjs'
import {example} from './public/studio.js'

const hash=s=>createHash('sha256').update(s).digest('hex')
const tmp=()=>mkdtempSync(tmpdir()+'/anf-check-')
const origin='https://console.anf.eh4.me'
function seed(x){
  const bits=x.split('').map(c=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5,'0')).join('')
  return Buffer.from(bits.match(/.{8}/g).map(v=>parseInt(v,2)))
}
async function start(dir,key,opts={}){
  const instance=consoleApp({dir,owner:hash(key),...opts})
  const server=instance.app.listen(0,'127.0.0.1')
  await new Promise(r=>server.once('listening',r))
  const host='http://127.0.0.1:'+server.address().port
  let cookie=''
  const post=async (name,body={},status=200,session=cookie)=>{
    const res=await fetch(host+'/admin/'+name,{method:'POST',headers:{origin,'content-type':'application/json',cookie:session},body:JSON.stringify(body)})
    assert.equal(res.status,status,name)
    if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0]
    return res.json()
  }
  return {instance,post,host,cookie:()=>cookie,close:async()=>{
    if(!server.listening)return
    instance.drain();server.close();await instance.settle();instance.close()
  }}
}

test('Authenticator standard vectors and manual base32 pairing',()=>{
  const key=Buffer.from('12345678901234567890')
  assert.equal(base32(Buffer.from('foobar')),'MZXW6YTBOI')
  for(const [time,value] of [[59,'94287082'],[1111111109,'07081804'],[1234567890,'89005924'],[2000000000,'69279037']])
    assert.equal(totp(key,Math.trunc(time/30),8),value)
})
test('Owner sign-in, pairing proof, replays, rekey, recovery, session revocation and idle limit',async()=>{
  const dir=tmp(), key=randomBytes(32).toString('base64url'),a=await start(dir,key)
  try{
    const p=a.post
    await p('login',{key})
    const previous=a.cookie()
    await p('login',{key})
    await p('endothers')
    await p('state',{},401,previous)
    const {seed:s}=await p('enroll',{key})
    const code=totp(seed(s),Math.floor(Date.now()/30000))
    await p('enable',{code:'invalid'},400)
    const cipher=await p('enable',{code})
    assert.equal(cipher.recovery.length,8)
    const state=await p('state')
    assert.ok(state.security.mfa)
    for(const x of [key,s,...cipher.recovery])assert.ok(!JSON.stringify(state).includes(x))
    await p('login',{key},401)
    await p('login',{key,code},401)
    await p('login',{key,code:cipher.recovery[0]})
    await p('login',{key,code:cipher.recovery[0]},401)
    const {key:next}=await p('rotate',{key,code:cipher.recovery[1]})
    assert.equal((await p('state')).security.recovery,6)
    const db=new DatabaseSync(dir+'/admin.db')
    db.exec('UPDATE sessions SET seen=0')
    db.close()
    await p('state',{},401)
    await a.close()
    const b=await start(dir,key)
    try{
      await b.post('login',{key,code:cipher.recovery[2]},401)
      await b.post('login',{key:next,code:cipher.recovery[2]})
      await b.post('disable',{key:next},400)
      await b.post('disable',{key:next,code:cipher.recovery[3]})
      assert.equal((await b.post('state')).security.mfa,false)
    }finally{await b.close()}
  }finally{await a.close();rmSync(dir,{recursive:true,force:true})}
})
test('Session guard precedes parsing, requests are bounded and login limits work',async()=>{
  const dir=tmp(), key='fixture',a=await start(dir,key)
  try{
    await a.post('import',{text:'z'.repeat(50000)},401)
    await a.post('login',{key})
    await a.post('theme',{text:'x'.repeat(20000)},413)
    let rejected=false
    for(let n=0;n<22;n++){
      const res=await fetch(a.host+'/admin/login',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{"key":"wrong"}'})
      if(res.status===429){
        assert.ok(Number(res.headers.get('Retry-After'))>0)
        rejected=true
        break
      }
      assert.equal(res.status,401)
    }
    assert.ok(rejected)
  }finally{await a.close();rmSync(dir,{recursive:true,force:true})}
})
test('Automated encrypted backup, integrity check, offline recovery and no prior agent or owner access',async()=>{
  const dir=tmp(),key='fixture',vault=dir+'/vault',folder=dir+'/snapshots',dest=dir+'/recovered'
  mkdirSync(vault)
  const ops={key:vault+'/backup.key',folder}
  const a=await start(dir,key)
  try{
    await a.post('login',{key})
    const session=a.cookie()
    await a.post('theme',{color:'#005555',cta:'Read',headline:'Test data'})
    const {id}=await a.post('import',{spec:example})
    const op={name:'post',path:'/posts/{id}',root:'',columns:['id'],label:'Read',layout:'cards',color:'#099966'}
    await a.post('propose',{id,confirm:true,ops:[op],service:'demo',base:example.servers[0].url})
    const request=(await a.post('state')).requests[0]
    await a.post('review',{id:request.id,pin:request.pin,approve:true})
    const agent=await a.post('agent',{name:'Before recovery',ids:['demo.post'],days:1})
    await a.close()
    const b=await start(dir,key,{ops})
    try{
      await b.instance.maintain()
      const ready=await (await fetch(b.host+'/health/ready')).json()
      assert.deepEqual(ready,{ok:true,backupVerified:true})
      const file=folder+'/'+readdirSync(folder)[0]
      const data=readFileSync(file)
      assert.ok(!data.includes(Buffer.from('Test data')))
      data[data.length-1]^=1
      writeFileSync(dir+'/corrupt',data)
      await assert.rejects(restore(dir+'/corrupt',ops.key,dir+'/corrupt-test',hash('new')))
      await assert.rejects(restore(file,ops.key,dir,hash('new')))
      await restore(file,ops.key,dest,hash('new'))
      const c=await start(dest,'fixture')
      try{
        await c.post('state',{},401,session)
        await c.post('login',{key},401)
        await c.post('login',{key:'new'})
        const state=await c.post('state')
        assert.equal(state.theme.headline,'Test data')
        assert.deepEqual(state.enabled,[])
        assert.equal(state.published.length,0)
        assert.ok(state.agents[0].revoked)
        assert.equal((await fetch(c.host+'/v1/capabilities',{headers:{Authorization:'Bearer '+agent.key}})).status,401)
      }finally{await c.close()}
      const db=new DatabaseSync(dir+'/admin.db')
      try{for(let i=0;i<8;i++)await snapshot(db,folder,ops.key)}finally{db.close()}
      assert.equal(readdirSync(folder).length,7)
    }finally{await b.close()}
  }finally{await a.close();rmSync(dir,{recursive:true,force:true})}
})
test('Controlled burst through the actual HTTP gateway, no upstream writes',async()=>{
  const dir=tmp(),key='fixture',a=await start(dir,key,{reader:async()=>({id:1})})
  try{
    await a.post('login',{key})
    const {id}=await a.post('import',{spec:example})
    await a.post('propose',{id,service:'load',base:example.servers[0].url,confirm:true,ops:[{name:'post',path:'/posts/{id}',root:'',columns:['id'],label:'Read',layout:'cards',color:'#099966'}]})
    const {id:rid,pin}=(await a.post('state')).requests[0]
    await a.post('review',{id:rid,approve:true,pin})
    const {key:token}=await a.post('agent',{name:'Local load fixture',ids:['load.post'],days:1})
    const timings=[],statuses={}
    const startTime=performance.now()
    for(let b=0;b<12;b++)await Promise.all(Array.from({length:10},async()=>{
      const at=performance.now()
      const r=await fetch(a.host+'/v1/invoke',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({capability:'load.post',input:{id:'1'}})})
      const v=await r.json()
      if(r.status===200)assert.equal(v.result.rows[0].id,1)
      else assert.equal(v.error,'rate_limited')
      statuses[r.status]=(statuses[r.status]||0)+1
      timings.push(performance.now()-at)
    }))
    assert.equal(timings.length,120)
    assert.ok(statuses[200]>=90)
    timings.sort((a,b)=>a-b)
    console.log('HTTP burst fixture',JSON.stringify({statuses,ms:Math.round(performance.now()-startTime),p95ms:Math.ceil(timings[113])}))
  }finally{await a.close();rmSync(dir,{recursive:true,force:true})}
})

test('Readiness reports a failed Revel read without disclosing upstream details',async()=>{
  const dir=tmp()
  const initial=consoleApp({dir,owner:hash('dev')});initial.close()
  const db=new DatabaseSync(dir+'/admin.db')
  db.prepare('INSERT INTO state VALUES(?,?)').run('settings',JSON.stringify({connected:true,count:51,enabled:['revel.listEvents']}))
  db.close()
  const a=await start(dir,'dev',{revelEnabled:true,transport:async()=>{throw Error('private upstream detail')}})
  try{
    await a.instance.maintain()
    const check=await fetch(a.host+'/health/ready')
    assert.equal(check.status,503)
    assert.deepEqual(await check.json(),{ok:false,backupVerified:false})
    assert.equal((await fetch(a.host+'/health/live')).status,200)
    await a.post('login',{key:'dev'})
    assert.equal((await a.post('state')).security.revel,'unavailable')
    await a.post('pause')
    assert.equal((await fetch(a.host+'/health/ready')).status,200)
  }finally{await a.close();rmSync(dir,{recursive:true,force:true})}
})

test('Verified backup and write readiness fail closed on a changed file, wrong key or edited history',async()=>{
  const dir=tmp(),vault=dir+'/vault',folder=dir+'/snapshots',ops={key:vault+'/backup.key',folder}
  mkdirSync(vault)
  const init=consoleApp({dir,owner:hash('fixture')})
  init.close()
  const a=await start(dir,'fixture',{ops})
  try{
    await a.instance.maintain()
    await a.post('login',{key:'fixture'})
    const readiness=()=>fetch(a.host+'/health/ready')
    const report=await a.post('readiness')
    assert.ok(report.ready&&report.backup.verified)
    const file=folder+'/anf-'+report.backup.at+'.enc',saved=readFileSync(file)
    writeFileSync(file,'damaged')
    assert.equal((await readiness()).status,503)
    await a.instance.maintain()
    assert.equal((await a.post('readiness')).incident,'backup')
    assert.equal((await fetch(a.host+'/health/live')).status,200)
    writeFileSync(file,saved)
    await a.instance.maintain()
    assert.equal((await readiness()).status,200)
    const original=readFileSync(ops.key)
    writeFileSync(ops.key,randomBytes(32))
    await a.instance.maintain()
    assert.equal((await readiness()).status,503)
    writeFileSync(ops.key,original)
    await a.instance.maintain()
    assert.equal((await readiness()).status,200)
    const db=new DatabaseSync(dir+'/admin.db')
    db.exec("UPDATE audit SET action='changed' WHERE id=1")
    db.close()
    const incident=await a.post('inspect')
    assert.equal(incident.auditOK,false)
    assert.equal(incident.ready,false)
    assert.equal((await readiness()).status,503)
  }finally{await a.close();rmSync(dir,{recursive:true,force:true})}
})

test('Managed workspace requires MFA and fresh proof for publication and credential issuance',async()=>{
  const dir=tmp(),key='fixture',a=await start(dir,key,{protectedOwner:true,allowedOrigins:example.servers[0].url})
  try{
    await a.post('login',{key})
    const before=a.cookie()
    const {id}=await a.post('import',{spec:example})
    const mapping={id,confirm:true,service:'demo',base:example.servers[0].url,ops:[
      {name:'read',path:'/posts/{id}',root:'',columns:['id'],label:'Read',layout:'cards',color:'#099966'}]}
    await a.post('propose',{...mapping,base:'https://other.example.org'},400)
    await a.post('propose',mapping)
    const req=(await a.post('state')).requests[0]
    const approval={id:req.id,pin:req.pin,approve:true,key}
    await a.post('review',approval,400)
    const {seed:s}=await a.post('enroll',{key})
    const {recovery}=await a.post('enable',{code:totp(seed(s),Math.floor(Date.now()/30000))})
    await a.post('readiness',{},401,before)
    await a.post('review',approval,400)
    await a.post('review',{...approval,code:recovery[0]})
    const agent={name:'demo',days:1,ids:['demo.read'],key}
    await a.post('agent',agent,400)
    await a.post('agent',{...agent,code:recovery[0]},400)
    await a.post('agent',{...agent,code:recovery[1]})
    await a.post('disable',{key,code:recovery[2]},400)
    assert.equal((await a.post('state')).security.mfa,true)
    await a.post('readiness',{},401,a.cookie()+'; '+a.cookie())
  }finally{await a.close();rmSync(dir,{recursive:true,force:true})}
})

test('MFA-managed outbound approval blocks an existing published connector immediately when withdrawn',async()=>{
 const dir=tmp(),key='fixture'
 let calls=0
 const a=await start(dir,key,{protectedOwner:true,reader:async()=>{calls++;return {id:1}}})
 try{
   const post=a.post
   await post('login',{key})
   const {seed:s}=await post('enroll',{key})
   const {recovery}=await post('enable',{code:totp(seed(s),Math.floor(Date.now()/30000))})
   const base=example.servers[0].url
   const grant=(origin,allow,code,status=200)=>post('change',{op:'origin',id:crypto.randomUUID(),key,code,confirm:true,data:{origin,allow}},status)
   const {id}=await post('import',{spec:example})
   const proposal={id,service:'desk',base,confirm:true,ops:[{name:'read',path:'/posts/{id}',root:'',columns:['id'],label:'Read',layout:'cards',color:'#099966'}]}
   await post('propose',proposal,400)
   await grant(base+'/unreviewed',true,recovery[0],400)
   const hostname=new URL(base).hostname
   const preview=(origin,allow=true,status=200)=>post('checkorigin',{origin,allow},status)
   for(const invalid of ['http://'+hostname,hostname+'/api',hostname+':443','user@'+hostname,hostname+'?q',hostname+'#fragment','127.0.0.1','https://console.anf.eh4.me']){
     assert.ok((await preview(invalid,true,400)).error)
   }
   assert.deepEqual(await preview(' '+hostname.toUpperCase()+'/ '),{origin:base,allow:true})
   await post('propose',proposal,400)
   await grant(hostname,true,recovery[1])
   assert.match((await preview(base,true,400)).error,/already approved/)
   assert.deepEqual(await preview(base,false),{origin:base,allow:false})
   await post('propose',proposal)
   const req=(await post('state')).requests[0]
   await post('review',{id:req.id,pin:req.pin,approve:true,key,code:recovery[2]})
   const read=()=>post('run',{capability:'desk.read',input:{id:'1'}})
   assert.ok((await read()).ok)
   await grant(base,false,'',400)
   assert.deepEqual((await post('community')).network.origins,[base])
   await grant(base,false,recovery[3])
   assert.match((await preview(base,false,400)).error,/no longer approved/)
   assert.equal((await read()).ok,false)
   assert.equal(calls,1)
   assert.equal((await post('readiness')).destinationsBlocked,1)
 }finally{await a.close();rmSync(dir,{recursive:true,force:true})}
})

test('Only successful owner sign-in releases the initial key copy',async()=>{
  const dir=tmp(),key=randomBytes(32).toString('hex')
  let removed=false
  const app=await start(dir,key,{origin,onOwnerLogin:()=>{removed=true}})
  try{
    await app.post('login',{key:'wrong'},401)
    assert.equal(removed,false)
    await app.post('login',{key})
    assert.equal(removed,true)
    await app.post('login',{key})
  }finally{
    await app.close()
    rmSync(dir,{recursive:true,force:true})
  }
})
test('managed replacement keeps MFA active until new proof, revokes old recovery codes and sessions',async()=>{
  const dir=tmp(),key=randomBytes(32).toString('hex'),a=await start(dir,key,{protectedOwner:true})
  try{
    const p=a.post
    await p('login',{key})
    const pair=async s=>p('enable',{code:totp(seed(s),Math.floor(Date.now()/30000))})
    const first=await pair((await p('enroll',{key})).seed)
    await p('replacefactor',{key},400)
    await p('replacefactor',{key:'wrong',code:first.recovery[0]},400)
    const next=await p('replacefactor',{key,code:first.recovery[0]})
    await p('enable',{code:'bad'},400)
    assert.ok((await p('state')).security.mfa)
    const old=a.cookie()
    const second=await pair(next.seed)
    await p('state',{},401,old)
    await p('login',{key,code:first.recovery[1]},401)
    await p('login',{key,code:second.recovery[0]})
  }finally{await a.close();rmSync(dir,{recursive:true,force:true})}
})
test('hosted owner can confirm disable, sign in and enable MFA again with a new secret',async()=>{
  const dir=tmp(),key=randomBytes(32).toString('hex'),a=await start(dir,key,{protectedOwner:true})
  try{
    const p=a.post
    async function enroll(){
      const {seed:s}=await p('enroll',{key})
      return p('enable',{code:totp(seed(s),Math.floor(Date.now()/30000))})
    }
    await p('login',{key})
    const old=await enroll(),prior=a.cookie()
    await p('disable',{key,confirm:true},400)
    await p('disable',{key,code:old.recovery[0],confirm:true})
    await p('state',{},401,prior)
    await p('login',{key})
    assert.equal((await p('state')).security.mfa,false)
    await p('agent',{name:'blocked',days:1,ids:[],key},400)
    await enroll()
    assert.ok((await p('state')).security.mfa)
    await p('login',{key,code:old.recovery[1]},401)
  }finally{await a.close();rmSync(dir,{recursive:true,force:true})}
})

test('Anonymous review binds a credential-free projection to the session, draft, base and selected scalar inputs',async()=>{
  const dir=tmp(),key='fixture',base='https://catalog.example.org',calls=[]
  const a=await start(dir,key,{allowedOrigins:base,reader:async url=>{
    calls.push(url.href)
    return {items:[1,2,3,4].map(id=>({id,title:'Item',internal:'hidden'}))}
  }})
  try{
    const post=a.post
    await post('login',{key})
    const parameters=Array.from({length:20},(_,i)=>({name:'filter'+i,in:'query',required:i===0,
      schema:{anyOf:[{type:'integer'},{type:'null'}]}}))
    parameters.push({name:'tags',in:'query',schema:{type:'array'}})
    const spec={openapi:'3.1.0',components:{securitySchemes:{OptionalBearer:{type:'http',scheme:'bearer'}}},
      security:[{OptionalBearer:[]}],paths:{
        '/list':{get:{parameters}},'/alternative':{get:{security:[{}, {OAuth:['read']}]}},
        '/restricted':{get:{security:[{Bearer:[]}]}},'/complex':{get:{parameters:[{...parameters.at(-1),required:true}]}},
        '/many':{get:{parameters:parameters.slice(0,13).map(p=>({...p,required:true}))}}}}
    const {id}=await post('import',{spec})
    const [list,alt,restricted,complex,many]=await post('spec',{id})
    assert.equal(list.args.length,20)
    assert.deepEqual(list.omitted,['tags'])
    assert.ok(list.review&&alt.review&&restricted.blocked&&complex.blocked&&many.blocked)
    const op={name:'list',label:'Browse',path:'/list',optional:['filter17'],root:'items',columns:['title'],color:'#008855',layout:'cards',anonymous:true}
    const body={id,service:'catalog',base,confirm:true,ops:[op],input:{filter0:'1',filter17:'22'}}
    for(const patch of [{anonymous:false},{path:'/restricted'},{optional:['tags']},{optional:parameters.slice(1,13).map(p=>p.name)}])
      await post('testapi',{...body,ops:[{...op,...patch}]},400)
    for(const patch of [{base:'https://other.example.org'},{confirm:false},{input:{...body.input,extra:'1'}},{input:{filter17:'22'}}])
      await post('testapi',{...body,...patch},400)
    await post('propose',body,400)
    assert.equal(calls.length,0)
    const preview=await post('testapi',body)
    assert.deepEqual(preview.rows,Array(3).fill({title:'Item'}))
    assert.deepEqual(calls,[base+'/list?filter0=1&filter17=22'])
    assert.deepEqual((await post('state')).requests,[])
    await post('propose',{...body,ops:[{...op,columns:['id']}]},400)
    await post('propose',{...body,base:base+'/v2'},400)
    await post('login',{key})
    await post('propose',body,400)
    await post('testapi',body)
    await post('propose',body)
    const [request]=(await post('state')).requests
    assert.equal(request.next.ops[0].anonymous,true)
    assert.equal(request.status,'Pending')
    assert.ok(!JSON.stringify(request).includes('hidden'))
  }finally{await a.close();rmSync(dir,{recursive:true,force:true})}
})
