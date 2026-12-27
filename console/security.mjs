import {createCipheriv,createDecipheriv,createHash,createHmac,hkdfSync,randomBytes,timingSafeEqual} from 'node:crypto'
import {cardTeam} from './team.mjs'
import {isIP} from 'node:net'

const sha=s=>createHash('sha256').update(s).digest('hex')
const equal=(a,b)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
const minutes=60000, lifetime=480*minutes, idle=30*minutes
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export function base32(bytes){
  let bits=0,buffer=0,result=''
  for(const b of bytes){
    buffer=(buffer<<8)|b
    bits+=8
    while(bits>=5){bits-=5;result+=alphabet[(buffer>>>bits)&31]}
  }
  if(bits)result+=alphabet[(buffer<<(5-bits))&31]
  return result
}
// RFC 6238, default authenticator settings. Validate a single use per time step.
export function totp(seed,step,digits=6){
  const t=Buffer.alloc(8)
  t.writeBigUInt64BE(BigInt(step))
  const mac=createHmac('sha1',seed).update(t).digest()
  return String((mac.readUInt32BE(mac[19]&15)&0x7fffffff)%10**digits).padStart(digits,'0')
}
function match(seed,value,last){
  const now=Math.floor(Date.now()/30000)
  if(!/^\d{6}$/.test(value))return -1
  for(const step of [now,now-1,now+1])if(step>last&&equal(totp(seed,step),value))return step
  return -1
}
// Owner keys are random 256-bit credentials. Their stored digests cannot open the seed.
const factorKey=(key,salt)=>hkdfSync('sha256',key,salt,'ANF/owner/totp/v1',32)
function wrap(seed,key){
  const salt=randomBytes(16),iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',factorKey(key,salt),iv)
  const data=Buffer.concat([cipher.update(seed),cipher.final()])
  return Buffer.concat([salt,iv,cipher.getAuthTag(),data]).toString('base64url')
}
function unwrap(wrapped,key){
  const raw=Buffer.from(wrapped,'base64url')
  const dec=createDecipheriv('aes-256-gcm',factorKey(key,raw.subarray(0,16)),raw.subarray(16,28))
  dec.setAuthTag(raw.subarray(28,44))
  return Buffer.concat([dec.update(raw.subarray(44)),dec.final()])
}
export function traffic(proxy,scale=1){
  const buckets=new Map()
  let minute=-1,total=0
  return (req,res,next)=>{
    const health=req.path==='/health/live'||req.path==='/health/ready'
    const now=Math.floor(Date.now()/minutes)
    if(now!==minute){minute=now;total=0;buckets.clear()}
    const last=String(req.headers['x-forwarded-for']||'').split(',').at(-1).trim()
    const ip=proxy&&isIP(last)?last:req.socket.remoteAddress
    const login=/^\/admin\/(?:login|rotate|enroll|replacefactor|enable|disable|commitflow|saveflow|savebatch|aimodel|rotateflow|deleteflow|change|inspect)\/?$/i.test(req.path)
    const access=/^\/admin\/(?:alerts|alerttest|agent|review|discover|release|deployrelease|checkupdates|registrydemo|registrystart|registrypublish|registryremove)\/?$/i.test(req.path)
    const k=(health?'h':login?'s':access?'a':'r')+ip
    const count=(buckets.get(k)||0)+1
    if((!health&&++total>3600*scale)||count>(health?180:login||access?10:360)){
      res.set('Retry-After',String(60-Math.floor(Date.now()/1000)%60))
      return res.status(429).json({error:'Rate limit reached. Retry in one minute.'})
    }
    buckets.set(k,count)
    next()
  }
}
export function security({teamSetting,onOwnerLogin,db,read,save,log,tx,owner,ok,origin,protectedOwner}){
  if(!db.prepare("PRAGMA table_info(sessions)").all().some(c=>c.name==='seen')){
    db.exec('ALTER TABLE sessions ADD COLUMN seen INTEGER NOT NULL DEFAULT 0')
    db.prepare('UPDATE sessions SET seen=expires-?').run(lifetime)
  }
  const team=cardTeam(teamSetting,log)
  const pending=new Map()
  const valid=key=>typeof key==='string'&&key.length<256&&equal(sha(key.trim()),read('owner',owner))
  const factor=()=>read('factor')
  const verify=({key,code})=>{
    if(!valid(key))return false
    const f=factor()
    if(!f)return true
    if(typeof code!=='string'||code.length>80)return false
    const value=code.trim()
    const step=match(unwrap(f.sealed,key.trim()),value,f.last)
    if(step>=0)f.last=step
    else{
      const i=f.recovery.indexOf(sha(value))
      if(i===-1)return false
      f.recovery.splice(i,1)
      log('Owner','Used one recovery code')
    }
    save('factor',f)
    return true
  }
  const removeExpired=()=>{
    db.prepare('DELETE FROM sessions WHERE expires<=? OR seen<=?').run(Date.now(),Date.now()-idle)
    for(const [id,p] of pending)if(p.until<Date.now())pending.delete(id)
  }
  const open=res=>{
    const sid=randomBytes(32).toString('base64url')
    removeExpired()
    db.prepare('INSERT INTO sessions(id,expires,seen) VALUES(?,?,?)').run(sha(sid),Date.now()+lifetime,Date.now())
    db.exec('DELETE FROM sessions WHERE id NOT IN (SELECT id FROM sessions ORDER BY rowid DESC LIMIT 8)')
    res.set('Set-Cookie','__Host-anf='+sid+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800')
  }
  const refresh=res=>{db.exec('DELETE FROM sessions');team.clear();pending.clear();open(res)}
  const active=id=>!!db.prepare('SELECT 1 FROM sessions WHERE id=? AND expires>? AND seen>?').get(id,Date.now(),Date.now()-idle)
  const guard=(req,res,next)=>{
    if(req.method!=='POST'||req.headersDistinct.origin?.length!==1||req.headersDistinct['content-type']?.length!==1||
      req.headers.authorization!==undefined||req.headers['sec-fetch-site']==='cross-site'||req.headers.origin!==origin||!req.is('application/json')||req.originalUrl.includes('?')||!/^\/[a-z]+$/.test(req.path))return res.status(403).json({error:'Invalid request'})
    if(req.path==='/login')return next()
    if((req.headers.cookie||'').split(';').filter(pair=>pair.trim().startsWith('__Host-anf=')).length!==1)return res.status(401).json({error:'Sign in to continue'})
    const id=sha((req.headers.cookie||'').match(/(?:^|;\s*)__Host-anf=([\w-]{43})(?:;|$)/)?.[1]||'')
    res.locals.member=team.session(id)
    if(!res.locals.member&&!active(id))return res.status(401).json({error:'Sign in to continue'})
    res.locals.sid=id
    next()
  }
  const authenticate=(req,res,next)=>{
    if(!req.body||Array.isArray(req.body)||typeof req.body!=='object')return res.status(400).json({error:'Invalid request'})
    if(req.path==='/login'){
      if(team.login(req.body.key,res))return res.json({ok:true})
      const accepted=tx(()=>{
        if(!verify(req.body)){log('Anonymous','Console login','denied');return false}
        onOwnerLogin?.()
        open(res);log('Owner','Console login');return true
      })
      if(!accepted)return res.status(401).json({error:'Check the access key and, if enabled, a fresh authenticator or recovery code.'})
      return res.json({ok:true})
    }
    if(res.locals.member)return team.authorize(req,res,next)
    if(!active(res.locals.sid))return res.status(401).json({error:'Sign in to continue'})
    db.prepare('UPDATE sessions SET seen=? WHERE id=?').run(Date.now(),res.locals.sid)
    next()
  }
  const requireProof=body=>ok(verify(body),'Check your key and use a fresh authenticator or recovery code.')
  function install(action){
    action('logout',(_,res)=>{
      pending.delete(res.locals.sid)
      db.prepare('DELETE FROM sessions WHERE id=?').run(res.locals.sid)
      res.set('Set-Cookie','__Host-anf=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0')
    })
    action('endothers',(_,res)=>tx(()=>{
      pending.clear()
      db.prepare('DELETE FROM sessions WHERE id<>?').run(res.locals.sid)
      team.clear()
      log('Owner','Closed other sessions')
    }))
    action('rotate',(body,res)=>tx(()=>{
      requireProof(body)
      const next=randomBytes(32).toString('base64url'),f=factor()
      if(f)save('factor',{...f,sealed:wrap(unwrap(f.sealed,body.key.trim()),next)})
      save('owner',sha(next));refresh(res);log('Owner','Rotated access key')
      return {key:next}
    }))
    function pair({key},res,replacing){
      removeExpired()
      const seed=randomBytes(20)
      pending.set(res.locals.sid,{seed,replacing,sealed:wrap(seed,key.trim()),until:Date.now()+10*minutes})
      log('Owner',replacing?'Started authenticator replacement':'Started authenticator setup')
      return {seed:base32(seed)}
    }
    action('enroll',(body,res)=>{
      ok(!factor()&&valid(body.key),'Check your current owner key and enrollment status.')
      return pair(body,res,false)
    })
    action('replacefactor',(body,res)=>tx(()=>{
      ok(!!factor())
      requireProof(body)
      return pair(body,res,true)
    }))
    action('enable',({code},res)=>tx(()=>{
      const item=pending.get(res.locals.sid)
      ok(item?.until>Date.now()&&item.replacing===!!factor(),'Start authenticator setup again.')
      const last=match(item.seed,String(code||'').trim(),-1)
      ok(last>=0,'Enter the current six-digit code.')
      const recovery=Array.from({length:8},()=>randomBytes(16).toString('hex'))
      save('factor',{sealed:item.sealed,last,recovery:recovery.map(sha)})
      refresh(res);log('Owner',item.replacing?'Replaced authenticator':'Enabled authenticator')
      return {recovery}
    }))
    action('disable',(body,res)=>tx(()=>{
      ok(!protectedOwner||body.confirm===true,'Confirm disabling two-step verification.')
      ok(!!factor());requireProof(body)
      save('factor',null);refresh(res);log('Owner','Disabled authenticator')
    }))
  }
  const status=()=>{
    const f=factor()
    return {mfa:!!f,recovery:f?.recovery.length||0,rotated:!!read('owner'),sessions:db.prepare('SELECT count(*) AS n FROM sessions WHERE expires>? AND seen>?').get(Date.now(),Date.now()-idle).n}
  }
  return {guard,authenticate,install,status,active,requireProof}
}
