import {randomBytes,randomUUID,createHash,createPublicKey} from 'node:crypto'
import {createLocalJWKSet,jwtVerify} from 'jose'
import express from 'express'
import {defineService,setPermissions} from '../src/core.ts'
import {createHybrid} from '../src/hybrid.ts'
import {check,baseURL} from './connectors.mjs'
const hash=s=>createHash('sha256').update(s).digest('hex')
const validateText=s=>typeof s==='string'&&/^[!-~]{1,220}$/.test(s)
const token=()=>randomBytes(32).toString('base64url')

export function personalService(handler){
  return setPermissions(defineService({id:'memory',capabilities:{
    recall:{description:'Read an explicitly consented preference on this grant',fields:{name:'string'},effect:'read',handler}
  }}),{recall:{scopes:['memory:read'],delegatedUser:true}})
}

// ANF is a resource server. The client owns the sign-in flow and must request
// explicit user consent at the configured issuer for every delegated capability.
export function federation({db,read,save,tx,log,scopes,enabled}){
  db.exec('CREATE TABLE IF NOT EXISTS federated(id TEXT PRIMARY KEY,digest TEXT UNIQUE,agent TEXT,subject TEXT,permissions TEXT,expires INTEGER,issuerVersion TEXT)')
  db.exec(`CREATE TABLE IF NOT EXISTS used_access(id TEXT PRIMARY KEY,expires INTEGER);
    CREATE TABLE IF NOT EXISTS consented(grant_id TEXT,name TEXT,value TEXT,expires INTEGER,PRIMARY KEY(grant_id,name));
    CREATE TRIGGER IF NOT EXISTS forget_grant AFTER DELETE ON federated BEGIN
      DELETE FROM consented WHERE grant_id=OLD.id;
    END;`)
  const challenges=new Map()
  const config=()=>read('issuer')
  const agent=id=>db.prepare('SELECT id,permissions,expires FROM agents WHERE id=? AND revoked IS NULL AND expires>?').get(id,Date.now())
  function configure({issuer,client,audience,keys,agentId}){
    check(agent(agentId)&&validateText(client)&&validateText(audience)&&issuer===baseURL(issuer)&&client!==audience,'Check issuer, active agent, client ID and distinct API audience')
    check(Array.isArray(keys)&&keys.length&&keys.length<=5&&new Set(keys.map(k=>k.kid)).size===keys.length)
    const jwks={keys:keys.map(k=>{
      check(k?.kty==='EC'&&k.crv==='P-256'&&!('d' in k)&&validateText(k.kid)&&(!k.alg||k.alg==='ES256')&&(!k.use||k.use==='sig')&&
        [k.x,k.y].every(x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x)),'Use public ES256 signing keys with distinct key IDs')
      const pub={kty:k.kty,crv:k.crv,kid:k.kid,x:k.x,y:k.y,alg:'ES256',use:'sig'}
      createPublicKey({key:pub,format:'jwk'})
      return pub
    })}
    reset()
    save('issuer',{issuer,client,audience,jwks,agentId,version:randomUUID()})
  }
  function reset(){save('issuer',null);db.exec('DELETE FROM federated');challenges.clear()}
  function revoke(id){check(db.prepare('DELETE FROM federated WHERE id=?').run(id).changes)}
  function clean(){
    db.prepare('DELETE FROM federated WHERE expires<=? OR agent IN (SELECT id FROM agents WHERE revoked IS NOT NULL OR expires<=?)').run(Date.now(),Date.now())
    db.prepare('DELETE FROM used_access WHERE expires<=?').run(Date.now())
    db.prepare('DELETE FROM consented WHERE expires<=?').run(Date.now())
    db.prepare('DELETE FROM memory WHERE expires<=?').run(Date.now())
    for(const [k,c] of challenges)if(c.until<=Date.now())challenges.delete(k)
  }
  function status(){
    clean()
    const c=config()
    return {issuer:c&&{issuer:c.issuer,client:c.client,audience:c.audience,agentId:c.agentId,kids:c.jwks.keys.map(k=>k.kid)},
      grants:db.prepare('SELECT id,agent,subject,permissions,expires,(SELECT COUNT(*) FROM consented WHERE grant_id=federated.id) AS preferenceCount FROM federated ORDER BY expires DESC').all()}
  }
  function resolve(row){
    const c=config(),a=agent(row.agent)
    if(!a||row.expires<=Date.now()||!c||c.version!==row.issuerVersion||a.id!==c.agentId)return null
    const ids=JSON.parse(row.permissions).filter(k=>JSON.parse(a.permissions).includes(k)&&enabled().includes(k))
    return ids.length?{tenantId:'anf-staging',agentId:a.id,userId:row.subject,grantId:row.id,scopes:scopes(ids)}:null
  }
  function verify(credential){
    const row=db.prepare('SELECT * FROM federated WHERE digest=?').get(hash(credential))
    return row?resolve(row):null
  }
  function allows(p,id){
    const row=db.prepare('SELECT * FROM federated WHERE id=?').get(p.grantId)
    return !!(row&&row.agent===p.agentId&&row.subject===p.userId&&JSON.parse(row.permissions).includes(id)&&resolve(row))
  }
  function preference(p,name){
    const row=db.prepare('SELECT * FROM federated WHERE id=?').get(p.grantId)
    if(!row||row.agent!==p.agentId||row.subject!==p.userId||!resolve(row))return
    return db.prepare('SELECT value FROM consented WHERE grant_id=? AND name=? AND expires>?').get(p.grantId,name,Date.now())
  }
  function install(app,quota){
    const personal=createHybrid({
      services:[personalService(({name},{principal})=>{
        const row=preference(principal,name)
        check(row)
        return {value:row.value}
      })],
      approvedDigest:'72d101ba79461ee45a6710b8c20d6993281c081cc7b71b948bfc948a0c690d67',quota,
      identity:{async verify(credential){
        const p=verify(credential)
        if(!p||!db.prepare('SELECT 1 FROM consented WHERE grant_id=? AND expires>?').get(p.grantId,Date.now()))return null
        return {...p,scopes:['memory:read']}
      }},
      authorize:({principal,input,capability})=>capability==='memory.recall'&&!!preference(principal,input.name),
      audit:{async append(e){
        if(!['received','authorized'].includes(e.stage))log(e.agentId||'Anonymous','Preferences · '+e.capability,e.outcome||e.stage,e.requestId)
      }}
    })
    app.use('/personal',personal.app)
    const router=express.Router()
    router.use(express.json({limit:'24kb',inflate:false}))
    router.use((req,res,next)=>{
      const c=config()
      const bearer=/^Bearer (anf_[\w-]{43})$/.exec(req.headers.authorization||'')?.[1]
      const a=c&&bearer&&db.prepare('SELECT id FROM agents WHERE digest=?').get(hash(bearer))
      if(req.headersDistinct.authorization?.length!==1||req.headers.origin!==undefined||!a||a.id!==c.agentId||!agent(a.id)||!req.is('application/json')||req.originalUrl.includes('?'))return res.status(401).json({error:'unauthenticated'})
      res.locals.config=c
      next()
    })
    router.post('/challenge',(_,res)=>{
      clean()
      if(challenges.size>=100)return res.status(429).json({error:'busy'})
      const nonce=token()
      challenges.set(nonce,{until:Date.now()+300000,version:res.locals.config.version})
      res.json({nonce,expiresIn:300})
    })
    router.post('/exchange',async(req,res)=>{
      try{
        const {nonce,idToken,accessToken}=req.body
        const c=res.locals.config,item=challenges.get(nonce)
        challenges.delete(nonce)
        check(item&&item.version===c.version&&item.until>Date.now())
        const keys=createLocalJWKSet(c.jwks)
        const opts={algorithms:['ES256'],issuer:c.issuer,maxTokenAge:'15m',requiredClaims:['iss','aud','sub','iat','exp']}
        const {payload:user,protectedHeader:h}=await jwtVerify(idToken,keys,{...opts,audience:c.client})
        const {payload:access}=await jwtVerify(accessToken,keys,{...opts,audience:c.audience,typ:'at+jwt'})
        check(!h.typ||h.typ.toLowerCase()==='jwt')
        check(user.nonce===nonce&&user.aud===c.client&&(user.azp===undefined||user.azp===c.client)&&user.sub===access.sub&&validateText(user.sub))
        if(user.at_hash!==undefined)check(user.at_hash===createHash('sha256').update(accessToken).digest().subarray(0,16).toString('base64url'))
        check(access.tenant_id==='anf-staging'&&access.client_id===c.client&&validateText(access.jti)&&access.aud===c.audience)
        check(typeof access.scope==='string'&&access.scope.split(' ').includes('anf.delegate')&&Array.isArray(access.anf_permissions))
        const preferences=access.anf_preferences??{}
        check(typeof preferences==='object'&&!Array.isArray(preferences))
        if(Object.keys(preferences).length)check(access.scope.split(' ').includes('anf.memory'))
        const a=agent(c.agentId)
        check(a&&c.version===config()?.version&&item.until>Date.now())
        const ids=JSON.parse(a.permissions).filter(k=>access.anf_permissions.includes(k)&&enabled().includes(k))
        const expires=Math.min(a.expires,user.exp*1000,access.exp*1000,(user.iat+900)*1000,(access.iat+900)*1000,Date.now()+900000)
        check(ids.length&&Number.isSafeInteger(expires)&&expires>Date.now())
        const subject=hash(JSON.stringify([c.issuer,user.sub])),id=randomUUID(),credential='delegated_'+token()
        tx(()=>{
          // A second login cannot re-use an exchanged token, even after local revocation.
          db.prepare('INSERT INTO used_access VALUES(?,?)').run(hash(JSON.stringify([c.issuer,access.jti])),Math.min(access.exp,access.iat+900)*1000)
          const schema=read('preferenceSchema',[])
          for(const [name,value] of Object.entries(preferences)){
            const f=schema.find(x=>x.name===name)
            check(f&&f.values.includes(value))
            db.prepare('INSERT INTO consented VALUES(?,?,?,?)').run(id,name,value,Math.min(expires,Date.now()+f.minutes*60000))
          }
          db.prepare('INSERT INTO federated VALUES(?,?,?,?,?,?,?)').run(id,hash(credential),a.id,subject,JSON.stringify(ids),expires,c.version)
          log(a.id,'User delegation','authenticated',id)
        })
        res.json({id,credential,expires,permissions:ids,preferences:Object.keys(preferences)})
      }catch{log('System','User delegation','denied');res.status(403).json({error:'delegation_denied'})}
    })
    app.use('/delegation',router)
  }
  return {install,configure,reset,revoke,verify,allows,status,clean}
}
