import {cardTranslator} from './card-language.mjs'
import {incidents} from './incidents.mjs'
import {offsite} from './offsite.mjs'
import {launchReport} from './launch.mjs'
import {cardStudio} from './card-studio.mjs'
import {reservationEngine} from './booking.mjs'
import {revelClient} from './revel-access.mjs'
import {installAssistant} from './assistant.mjs'
import {grantStore} from './grants.mjs'
import {mountMcp,fanProfile,fanPermissions} from './mcp.mjs'
import {discover} from './discover.mjs'
import {publisher,syncMode} from '../scripts/gateway/sync.mjs'
import {deployment} from './deployment.mjs'
import {releases} from './updates.mjs'
import {community} from './community.mjs'
import {operations} from './operations.mjs'
import {federation} from './federation.mjs'
import {evidence} from './evidence.mjs'
import {workflows,flowRoutes} from './flows.mjs'
import {flowOperation} from './flow-schema.mjs'
import {dirname,join} from 'node:path'
import {security,traffic} from './security.mjs'
import {resilience,destinationPolicy,httpStats} from './resilience.mjs'
import {existsSync,statfsSync,rmSync} from 'node:fs'
import {policyDigest} from '../src/core.ts'
import {modelToolCatalog,modelFormats} from '../src/model-tools.ts'
import {validateDesign,relatedRead} from './public/views.js'
import {inventory,prepareDraft,proposal,target,readResult,routesFor,compile,publicJSON} from './connectors.mjs'
import express from 'express'
import {randomBytes,randomUUID,createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {DatabaseSync} from 'node:sqlite'
import {createHybrid} from '../src/hybrid.ts'
import {SqliteQuota} from '../src/quota.ts'
import {installDirectory} from './directory.mjs'
import {catalog,policy,routes,proxyRead} from './revel.mjs'

const approvedDigest='3bab202259df2ffc947460ac068d3f043edeea07e2ef49ff509dbc299ee6d526'
const staging='https://console.anf.eh4.me'
const hash=s=>createHash('sha256').update(s).digest('hex')
const secret=()=>randomBytes(32).toString('base64url')
const names=routes.map(r=>r.id)
const ok=(cond,message='Invalid input')=>{if(!cond)throw Object.assign(Error(message),{safe:true})}
const validate=ids=>{ok(Array.isArray(ids)&&ids.every(id=>names.includes(id)));return [...new Set(ids)]}
const title=s=>{ok(typeof s==='string'&&s.trim()&&s.length<=70&&!/[\x00-\x1f]/.test(s));return s.trim()}

export function consoleApp({opsEnv={},delegationRequired=false,revelMode=process.env.ANF_REVEL_MODE??'verified',revelClientId=process.env.ANF_REVEL_CLIENT_ID,dir,owner,aiEnv,aiTransport,syncEnv,updateEnv,updateTransport,discoveryReader,onOwnerLogin,resolveTxt,directoryA2a=false,directoryDemo=false,transport=fetch,reader=publicJSON,ops=null,sender,proxy=false,protectedOwner=proxy,allowedOrigins,revelEnabled=false,origin=staging}){
  const stats=httpStats()
  const site=new URL(origin)
  if(site.origin!==origin||!(site.protocol==='https:'||site.protocol==='http:'&&site.hostname==='localhost'))throw Error('Use an exact HTTPS console origin or HTTP localhost')
  const builtin=revelEnabled?routes:[]
  if(!/^[0-9a-f]{64}$/.test(owner))throw Error('Missing owner credential digest')
  if(ops&&!existsSync(dir+'/admin.db'))throw Error('Refusing to bootstrap a missing console database')
  const db=new DatabaseSync(dir+'/admin.db')
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS state(k TEXT PRIMARY KEY,v TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,at INTEGER,actor TEXT,action TEXT,result TEXT,ref TEXT);
    CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY,expires INTEGER);
    CREATE TABLE IF NOT EXISTS agents(id TEXT PRIMARY KEY,name TEXT,digest TEXT UNIQUE,permissions TEXT,expires INTEGER,revoked INTEGER);`)
  const read=(k,d=null)=>{const row=db.prepare('SELECT v FROM state WHERE k=?').get(k);return row?JSON.parse(row.v):d}
  const save=(k,v)=>db.prepare('INSERT OR REPLACE INTO state VALUES(?,?)').run(k,JSON.stringify(v))
  const chain=evidence(db,join(dir,'evidence.pem'))
  const log=chain.append
  const tx=f=>{db.exec('BEGIN IMMEDIATE');try{const v=f();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}
  const config=()=>revelEnabled?read('settings',{enabled:[],connected:false,count:0}):{enabled:[],connected:false,count:0}
  const theme=()=>read('theme',!revelEnabled?{headline:'Collection',color:'#09694d',cta:'View details'}:{headline:'AFC Asian Cup Saudi Arabia 2027',color:'#6331b7',cta:'View match'})
  const revel=revelEnabled?catalog(transport):null,playKey=secret()
  const recovery=resilience({db,ops,read,save,chain,log})
  const auth=security({teamSetting:opsEnv.ANF_CARD_TEAM,onOwnerLogin,db,read,save,log,tx,owner,ok,origin,protectedOwner})
  const gate=()=>{
    if(protectedOwner)ok(auth.status().mfa,'Set up MFA in Settings before managing access or connecting external workflows.')
  }
  const secureChange=body=>{
    gate()
    if(protectedOwner||auth.status().mfa)auth.requireProof(body)
  }
  const safeReader=async url=>{
    destinations.requireOrigin(url)
    const data=await reader(url,()=>destinations.allows(url))
    destinations.requireOrigin(url)
    return data
  }
  const monitor=secret()
  const baseline=revelEnabled?approvedDigest:'4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'
  const base=revelEnabled?policy(revel.handlers,theme):[]
  const designs=()=>read('designs',{})
  if(policyDigest(base)!==baseline)throw Error('Revel policy mismatch')
  const services=(apps,flows=live.flows)=>[...base,...apps.map(a=>compile(a,safeReader,designs,records.guard)),...flows.map(flow.compile)]
  const restored=read('directory',{apps:[],pin:baseline})
  const linked=syncEnv&&syncMode(syncEnv)
  const gatewayOrigin=linked?(syncEnv.ANF_PUBLIC_GATEWAY||syncEnv.ANF_GATEWAY_ORIGIN)?.replace(/:8080\/?$/,'').replace(/\/$/,''):null
  if(linked&&(!gatewayOrigin?.startsWith('https://')||new URL(gatewayOrigin).origin!==gatewayOrigin||gatewayOrigin.includes(',')||gatewayOrigin===origin))
    throw Error('Configure a distinct HTTPS gateway origin')
  const destinations=destinationPolicy(allowedOrigins,{protectedOwner,read,save,log,
    reserved:[origin,gatewayOrigin].filter(Boolean),
    initial:[...restored.apps,...(restored.flows||[]).filter(f=>f.draft!=='sandbox')]})
  let live
  const enabled=()=>[...config().enabled,...live.extra.map(x=>x.id)]
  const scopes=ids=>{
    const allow=new Set(enabled())
    return [...builtin,...live.extra].filter(r=>allow.has(r.id)&&ids.includes(r.id)).flatMap(r=>r.app?[r.scope]:[r.scope,'allow:'+r.name])
  }
  const access=federation({db,read,save,log,tx,scopes,enabled})
  const records=operations({db,log,tx,current:()=>live})
  function allowed(p,id){
    if(p.grantId&&!access.allows(p,id))return false
    if(p.tenantId!=='anf-staging'||!enabled().includes(id))return false
    if(p.agentId==='Health monitor')return id==='revel.listEvents'
    if(p.agentId==='Playground')return true
    const a=db.prepare('SELECT permissions FROM agents WHERE id=? AND expires>? AND revoked IS NULL').get(p.agentId,Date.now())
    return !!a&&JSON.parse(a.permissions).includes(id)
  }
  const fans=revelClient(origin,revelClientId,sender,revelMode,()=>!protectedOwner||auth.status().mfa)
  const flow=workflows({revel:fans,db,read,log,auth,records,gate,destinations,canWrite:()=>healthy&&!shutting&&recovery.ready(),send:sender,current:()=>live,allowed,
    keyFile:join(ops?dirname(ops.key):dir,'workflows.key'),
    replace(flows,vault,remove){
      ok(!read('requests',[]).some(r=>r.status==='Pending'),'Complete the pending publication review first')
      const directory={apps:live.apps,flows,pin:policyDigest(services(live.apps,flows))}
      const next=build(directory)
      tx(()=>{
        if(remove)revokeGrants([remove])
        save('directory',directory);save('flowsecrets',vault)
        log('Owner',!remove?'Saved workflow':flows.length<live.flows.length?'Removed workflow':'Rotated workflow key','success',remove||flows.at(-1).id)
      })
      live=next
    }
  })
  const proofs=new Map()
  const bookingAgent=process.env.ANF_REVEL_FREE_AGENT
  const agent=digest=>digest===fanProfile?
    fanPermissions(db.prepare("SELECT id,permissions,expires FROM agents WHERE id=? AND revoked IS NULL AND expires>?").get(bookingAgent,Date.now()),live.flows):
    db.prepare("SELECT id,name,permissions,expires FROM agents WHERE digest=? AND revoked IS NULL AND expires>?").get(digest,Date.now())
  const identity={async verify(c){
    if(c.startsWith('delegated_'))return access.verify(c)
    const grant=flow.verify(c)
    if(grant)return grant
    if(c===monitor)return {tenantId:'anf-staging',agentId:'Health monitor',scopes:scopes(['revel.listEvents'])}
    if(c===playKey)return {tenantId:'anf-staging',agentId:'Playground',scopes:scopes(enabled())}
    const a=agent(proofs.get(c)??hash(c))
    return a?{tenantId:'anf-staging',agentId:a.id,scopes:scopes(JSON.parse(a.permissions))}:null
  }}
  const scale=Number(opsEnv.ANF_READ_CAPACITY||1)
  if(!Number.isInteger(scale)||scale<1||scale>10)throw Error('ANF_READ_CAPACITY must be 1–10')
  const counters=new SqliteQuota(dir+'/quota.db',{discover:{tenant:300,agent:60,user:30},read:{tenant:600*scale,agent:90*scale,user:60},write:{tenant:1,agent:1,user:1}})
  const quota={take:(p,kind)=>kind==='write'&&p.agentId!=='Workflow owner'?false:counters.take(p,kind),close:()=>counters.close()}
  function build({apps,pin,flows=[]}){
    const current={apps,pin,flows,extra:[...apps.flatMap(routesFor),...flowRoutes(flows)]}
    // An unconfigured workspace has no gateway, even for a previously issued key.
    if(!apps.length&&!base.length&&!flows.length){
      if(pin!==baseline)throw Error('Missing or unapproved policy digest')
      return Object.assign(current,{app:(_req,res)=>res.status(401).json({ok:false,error:'unauthenticated'}),
        runtime:{invoke:async()=>({ok:false,error:'denied'}),discover:async()=>[]}})
    }
    const engine=createHybrid({services:services(apps,flows),approvedDigest:pin,identity,quota,maxConcurrent:24,
      audit:{async append(e){
        if(!['received','authorized'].includes(e.stage)){
          log(e.agentId||'Anonymous',e.capability,e.outcome||e.stage,e.requestId)
          records.observe(e)
        }
      }},
      approvals:flow.approvals,claims:flow.claims,
      authorize:({principal:p,capability:id,effect,input})=>{
        if(live!==current||!(flow.permits(p,id,effect)||effect==='read'&&allowed(p,id)))return false
        try{records.guard(input,p.agentId,'request');return true}catch{return false}
      }
    })
    return Object.assign(current,engine)
  }
  live=build(restored)
  const sync=linked?publisher(syncEnv,chain.fingerprint,async()=>{
    const apps=live.apps.filter(app=>destinations.allows(app.base))
    const shared=await flow.sharedReads()
    const issued=db.prepare('SELECT id,digest,permissions,expires FROM agents WHERE revoked IS NULL AND expires>?').all(Date.now())
    return {apps,shared,designs:designs(),revel:revelEnabled?{enabled:config().enabled,theme:theme()}:null,
      agents:issued.map(a=>({id:a.id,digest:a.digest,expires:a.expires,scopes:scopes(JSON.parse(a.permissions))}))}
  }):null
  const syncedActions=new Set(['review','agent','revoke','design','saveflow','savebatch','rotateflow','deleteflow','pause','connect','theme'])
  const moduleQuota=new SqliteQuota(dir+'/modules-quota.db',{discover:{tenant:300,agent:60,user:30},read:{tenant:600*scale,agent:90*scale,user:60},write:{tenant:40,agent:30,user:30}})
  const modules=community({db,read,save,log,tx,auth,flow,quota:moduleQuota,ops:records,federation:access,evidence:chain,destinations})
  const app=express()
  app.disable('x-powered-by')
  app.disable('etag')
  app.set('json escape',true)
  app.enable('case sensitive routing')
  app.enable('strict routing')
  let shutting=false,testing,lastCheck=0,upstream='idle',healthy=true
  const auditSummary=()=>db.prepare("SELECT count(*) AS n FROM audit WHERE result IN ('denied','failed','unauthenticated','rate_limited') AND at>=?").get(Date.now()-86400000).n
  db.exec('CREATE INDEX IF NOT EXISTS audit_time ON audit(at)')
  const canReadRevel=()=>config().connected&&config().enabled.includes('revel.listEvents')
  const probe=async()=>{
    if(testing)return testing
    if(!canReadRevel()){upstream='idle';lastCheck=Date.now();return}
    testing=(async()=>{
      const r=await live.runtime.invoke({credential:monitor,capability:'revel.listEvents',input:{query:'*'}})
      upstream=r.ok&&r.result.count===51?'healthy':'unavailable'
      lastCheck=Date.now()
    })().catch(()=>{upstream='unavailable';lastCheck=Date.now()}).finally(()=>{testing=null})
    return testing
  }
  const maintain=async()=>{
    if(shutting)return
    try{
      const space=statfsSync(dir)
      if(space.bavail*space.bsize<64*1024*1024)throw Error('Low disk')
      db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now())
      grants?.clean()
      flow.clean();access.clean()
      healthy=true
      if(!lastCheck||Date.now()-lastCheck>=150000)await probe()
      if(!shutting)await recovery.maintain()
    }catch{healthy=false;console.warn('Maintenance failed')}
    if(!shutting&&ops)await remote.tick(recovery.current())
    if(!shutting)try{await alerts.tick(diagnostics())}catch{console.warn('Incident check failed')}
  }
  const ready=()=>!shutting&&(!sync||sync.healthy())&&healthy&&recovery.ready()&&(!canReadRevel()||upstream==='healthy'&&Date.now()-lastCheck<420000)
  const currentBackup=recovery.current
  const diagnostics=()=>{
    const health=recovery.status(),session=auth.status(),traffic=stats.totals()
    const uncertain=db.prepare("SELECT count(*) n FROM operations WHERE status='uncertain'").get().n
    const pending=db.prepare("SELECT count(*) n FROM operations WHERE status='dispatching'").get().n
    const destinationsBlocked=[...live.apps,...live.flows.filter(f=>f.draft!=='sandbox')].filter(a=>!destinations.allows(a.base)).length
    const launch=launchReport({origin,environment:opsEnv.ANF_ENVIRONMENT,remote:remote.status(),notifications:alerts.status(),traffic,health,session,protectedOwner,ready:ready(),restricted:destinations.restricted,
      blocked:destinationsBlocked,uncertain,pending,issuer:!!read('issuer'),delegationRequired,https:site.protocol==='https:',
      demo:revelEnabled&&directoryDemo,revision:updateEnv?.SOURCE_COMMIT||process.env.REVISION})
    return {offsite:remote.status(),traffic,...health,uncertain,pending,unresolved:launch.blockers,launch,protectedOwner,ready:ready(),
      destinationsBlocked,restricted:destinations.restricted,destinationCount:destinations.status().origins.length}
  }
  const report=()=>({...auth.status(),protectedOwner,...recovery.status(),revel:canReadRevel()?upstream:'idle',
    lastCheck,healthy,failed:auditSummary(),ready:ready()})
  app.use((req,res,next)=>{
    res.set({'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'"+(revelEnabled||live.extra.some(r=>r.journey)?" https://revel-api.eh4.me":"")+"; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Cache-Control':'no-store','Strict-Transport-Security':'max-age=31536000'})
    res.set('Permissions-Policy','camera=(), microphone=(), geolocation=()')
    next()
  })
  app.use(stats.record)
  app.use(traffic(proxy,scale))
  const reserve=bookingAgent&&reservationEngine({claims:flow.claims,quota:counters,provider:fans.reservation,
    ready:()=>healthy&&!shutting&&recovery.ready()&&auth.status().mfa,
    audit:{async append(e){log(e.agentId||'Anonymous',e.capability,e.outcome||e.stage,e.requestId)}}})
  const grants=grantStore(db,opsEnv.ANF_SESSION_KEY,[origin,chain.fingerprint,bookingAgent,revelClientId,revelMode,process.env.ANF_MCP_REDIRECT_URIS])
  const translator=cardTranslator(opsEnv)
  const testMcp=mountMcp(app,{grants,translator,publishedCards:(route,tools)=>publishedCards(route,tools),bookingAgent,reserve,revel:fans,origin,agent,proofs,suggest:flow.suggest,current:()=>live,allows:base=>destinations.allows(base),healthy:()=>healthy&&!shutting&&recovery.ready()&&(!sync||sync.healthy())})
  app.get('/health/ready',(_,res)=>{
    const ok=ready()
    res.status(ok?200:503).json({ok,...(sync?{service:'console',version:releaseStatus().current,commit:updateEnv?.SOURCE_COMMIT}:{}),backupVerified:(currentBackup()?.at??0)>Date.now()-26*3600000})
  })
  app.get('/health/live',(_,res)=>res.json({ok:true,service:'anf-console',connected:config().connected,build:process.env.REVISION||'local'}))
  const small=express.json({limit:16384,inflate:false}),cardBody=express.json({limit:'64kb',inflate:false}),large=express.json({limit:'4mb',inflate:false})
  app.use('/admin',auth.guard,(req,res,next)=>(req.path==='/import'?large:['/card','/cards'].includes(req.path)?cardBody:small)(req,res,next),auth.authenticate)
  const action=(path,fn)=>app.post('/admin/'+path,async(req,res)=>{
    try{
      if(path==='card'&&req.body?.op==='publish'){
        gate()
        ok(healthy&&!shutting&&recovery.ready(),'Verify storage and recovery before publishing cards.')
      }
      if(path==='change'&&['issuer','origin'].includes(req.body?.op))gate()
      const shared=sync&&(syncedActions.has(path)||path==='change'&&req.body?.op==='origin')
      const data=shared?await sync.change(()=>{
        ok(auth.active(res.locals.sid),'Sign in again')
        return fn(req.body,res)
      }):await fn(req.body,res)
      res.json(data??{ok:true})}
    catch(e){
      if(path==='connect') {
        const reason=/^(Revel HTTP \d{3}|Outside approved series|Unexpected artwork|Expected 51 distinct matches|Reviewed API route missing|Revel response too large|Invalid API path|Invalid or oversized operation list)$/.test(e.message)?e.message:e.cause?.code||e.code||e.name
        console.warn('Console problem',String(reason).slice(0,70))
      }
      log('Owner',path,'failed');res.status(e.safe?400:502).json({error:e.safe?e.message:'Unable to complete '+path+'. Check the service and retry.'})}
  })
  const releaseStatus=releases({action,secureChange,auth,tx,ok,log,ready,ops,currentBackup,linked:!!sync})
  const updates=deployment({env:updateEnv||{ANF_UPDATE_CHECK:'false'},transport:updateTransport,action,ok,auth,
    secureChange,ready,backup:recovery.backup,log,current:releaseStatus().current,linked:!!sync&&!!ops&&protectedOwner})
  const remote=offsite({env:opsEnv,ops,read,save,fingerprint:chain.fingerprint})
  const alerts=incidents({origin,env:opsEnv,read,save,action,gate,log})
  let interval
  if(ops){
    void maintain()
    interval=setInterval(maintain,60000)
    interval.unref()
  }
  const publishedCards=cardStudio({translator,current:()=>live,action,tx,read,save,log})
  installDirectory({app,directoryA2a,action,read,save,tx,secureChange,auth,log,quota:moduleQuota,origin,ok,small,resolveTxt,demoEnabled:()=>directoryDemo&&revelEnabled})
  auth.install(action)
  flow.install(action)
  action('revelstatus',()=>fans.status(destinations))
  installAssistant({linked:fans.enabled,action,read,save,tx,isOwnerKey:value=>hash(value.trim())===read('owner',owner),prove:body=>{gate();auth.requireProof(body)},
    profileKey:join(ops?dirname(ops.key):dir,'ai-models.key'),active:auth.active,log,env:aiEnv,send:aiTransport,
    diagnostics:draft=>{
      const issues=[]
      if(protectedOwner&&!auth.status().mfa)issues.push('mfa')
      if(sync&&!sync.healthy())issues.push('sync')
      if(read('requests',[]).some(r=>r.status==='Pending'))issues.push('pending')
      if(draft){
        if(!draft.base)issues.push('noBase')
        else if(!destinations.allows(draft.base))issues.push('origin')
        if(!draft.workflowCount)issues.push('unsupported')
      }
      return issues
    }})
  action('testmcp',async({id},res)=>{
    const row=db.prepare('SELECT digest FROM agents WHERE id=? AND revoked IS NULL AND expires>?').get(id,Date.now())
    ok(row,'Choose an active agent.')
    const result=await testMcp(row.digest)
    ok(auth.active(res.locals.sid),'Sign in again.')
    return result
  })
  modules.install(action)
  action('readiness',()=>diagnostics())
  let lastInspect=0
  action('inspect',async()=>{
    ok(Date.now()-lastInspect>30000,'Wait 30 seconds between integrity checks.')
    lastInspect=Date.now()
    await recovery.maintain(true)
    return diagnostics()
  })
  access.install(app,moduleQuota)
  action('health',async()=>{
    if(Date.now()-lastCheck>30000)await probe()
    return report()
  })
  const agents=()=>db.prepare('SELECT id,name,permissions,expires,revoked FROM agents ORDER BY rowid DESC').all().map(a=>({...a,permissions:JSON.parse(a.permissions)}))
  const history=(limit,before=Number.MAX_SAFE_INTEGER)=>db.prepare('SELECT * FROM audit WHERE id<? ORDER BY id DESC LIMIT ?').all(before,limit)
  action('state',()=>({alerts:alerts.status(),offsite:remote.status(),gatewayOrigin,syncHealthy:sync?.healthy(),release:{...releaseStatus(),updates:updates.status()},revelEnabled,pin:live.pin,designs:designs(),security:report(),settings:config(),theme:theme(),routes:[...builtin,...live.extra],enabled:enabled(),published:live.apps,agents:agents(),audit:history(80),drafts:read('drafts',[]).map(({rows,...d})=>({...d,count:rows.length})),requests:read('requests',[]),
    totals:db.prepare("SELECT result,count(*) AS n FROM audit WHERE at>=? AND actor NOT IN ('Owner','Health monitor') AND instr(action,'.')>0 GROUP BY result").all(Date.now()-86400000)}))
  action('audit',({before})=>{ok(Number.isSafeInteger(before));return history(100,before)})
  action('connect',async(_,res)=>{
    ok(revelEnabled,'Revel is disabled')
    const prev=config(), data=await revel.connect()
    ok(auth.active(res.locals.sid),'Sign in again')
    ok(JSON.stringify(prev)===JSON.stringify(config()),'Settings changed. Refresh and retry.')
    const settings={...prev,connected:true,count:data.count,sample:data.sample,synced:Date.now(),version:data.version,operations:data.rows.length}
    tx(()=>{save('spec',data.rows);save('settings',settings);log('Owner',prev.connected?'Synced Revel':'Connected Revel')})
    if(ops)void probe()
    return settings
  })
  action('pause',()=>{tx(()=>{revokeGrants(names);save('settings',{...config(),connected:false,enabled:[]});save('requests',read('requests',[]).map(r=>!r.connector&&r.status==='Pending'?{...r,status:'Expired'}:r));log('Owner','Paused Revel')})})
  action('spec',({id})=>{if(id==='revel'&&revelEnabled)return read('spec',[]);const draft=read('drafts',[]).find(d=>d.id===id);ok(draft);return draft.rows})
  function importDraft(spec,name,source){
    let data
    try{
      data=inventory(spec)
      for(const row of data.rows)row.flow=flowOperation(spec,row)
      prepareDraft(spec,data)
      data.workflowCount=data.rows.filter(r=>r.flow).length
    }catch{ok(false,'Use a valid OpenAPI 3.0 or 3.1 JSON file with up to 3,000 operations.')}
    if(source)data.source=source
    data.title=title(name||data.title)
    const drafts=read('drafts',[]);ok(drafts.length<20,'Remove a draft before importing another.')
    data.id=randomUUID();data.created=Date.now()
    tx(()=>{save('drafts',[data,...drafts]);log('Owner','Imported '+data.title)})
    return {id:data.id}
  }
  action('import',({spec,name})=>importDraft(spec,name))
  let discovering=false
  action('discover',async({url},res)=>{
    ok(!discovering,'Wait for the current discovery to finish.')
    ok(read('drafts',[]).length<20,'Remove a draft before importing another.')
    discovering=true
    try{
      const result=await discover(url,{allowed:destinations.canDiscover,read:discoveryReader})
      ok(auth.active(res.locals.sid),'Sign in again')
      return importDraft(result.spec,undefined,result.source)
    }finally{discovering=false}
  })
  action('remove',({id})=>{const drafts=read('drafts',[]);ok(drafts.some(x=>x.id===id));ok(!live.flows.some(f=>f.draft===id),'Remove associated workflows first');ok(!live.apps.some(x=>x.id===id)&&!read('requests',[]).some(r=>r.connector===id&&r.status==='Pending'),'Unpublish or reject the pending review first');save('drafts',drafts.filter(d=>d.id!==id));log('Owner','Removed draft')})
  function replaceApp(id,candidate){
    const apps=live.apps.filter(a=>a.id!==id)
    if(candidate){
      ok(!apps.some(a=>a.service===candidate.service),'This application ID is taken')
      apps.push(candidate)
    }
    return apps
  }
  // Keep only short-lived fingerprints. Test inputs and responses stay out of storage.
  const tested=new Map()
  const testKey=(sid,app,op)=>createHash('sha256').update(JSON.stringify([sid,app.id,app.service,app.base,op])).digest('hex')
  let previewBusy=false
  action('testapi',async(body,res)=>{
    gate()
    ok(!previewBusy,'Wait for the current API test to finish.')
    ok(body.confirm===true&&body.ops?.length===1,'Review one public read before testing.')
    const draft=read('drafts',[]).find(d=>d.id===body.id)
    const app=proposal(draft,body,live.apps.find(a=>a.id===body.id))
    const [op]=app.ops,input=body.input
    destinations.requireOrigin(app.base)
    ok(input&&typeof input==='object'&&!Array.isArray(input)&&Object.keys(input).length===op.args.length&&
      op.args.every(a=>Object.hasOwn(input,a.name)),'Provide only the selected inputs.')
    let url
    try{url=target(app,op,input);records.guard(input,'Owner','test inputs')}
    catch{ok(false,'Check each sample value against its type. Use short public values without URLs or sensitive content.')}
    ok(moduleQuota.take({tenantId:'console',agentId:'API test',userId:'Owner'},'read'),'API test limit reached. Wait a minute.')
    previewBusy=true
    const key=testKey(res.locals.sid,app,op)
    tested.delete(key)
    try{
      let data,result
      try{data=await safeReader(url)}
      catch(error){
        if(error.safe)throw error
        ok(false,'Anonymous GET failed. Check access, connectivity and a JSON response under 512 KiB. Use Workflows if credentials are required.')
      }
      ok(auth.active(res.locals.sid),'Sign in again')
      try{
        result=await readResult(data,app,op,safeReader)
        records.guard(result.rows,'Owner','test output')
      }
      catch(error){
        if(relatedRead(op))ok(false,'Check both GETs, the source field, collection paths and related fields. Both reads must allow anonymous access.')
        ok(false,'Check the collection path and select public scalar fields. Empty objects, nested values and unsafe content cannot be displayed.')}
      ok(auth.active(res.locals.sid),'Sign in again')
      destinations.requireOrigin(app.base)
      const output=relatedRead(op)?.output
      if(output)ok(result.rows.slice(0,3).some(row=>row[output]!=='Unavailable'),'No related data found. Check the selected fields or use a sample with matching records.')
      ok(result.rows.length,'No results. Try a different sample or filter before requesting publication.')
      if(op.anonymous){
        if(tested.size>=128)tested.delete(tested.keys().next().value)
        tested.set(key,Date.now()+15*60_000)
      }
      log('Owner','Tested anonymous GET','success',draft.id)
      return {...result,rows:result.rows.slice(0,3),truncated:false}
    }finally{previewBusy=false}
  })
  action('propose',(body,res)=>{
    const list=read('requests',[])
    ok(!list.some(r=>r.status==='Pending'),'Finish the pending review first')
    const d=read('drafts',[]).find(a=>a.id===body.id)
    ok(d&&body.confirm===true,'Confirm the selected public reads')
    const previous=live.apps.find(a=>a.id===d.id)
    const next=proposal(d,body,previous)
    if(next)destinations.requireOrigin(next.base)
    for(const op of next?.ops||[])if(op.anonymous)
      ok(tested.get(testKey(res.locals.sid,next,op))>Date.now(),'Run Test API on this exact anonymous mapping in the last 15 minutes.')
    ok(JSON.stringify(next)!==JSON.stringify(previous),'No mapping changes')
    const apps=replaceApp(d.id,next)
    const r={id:randomUUID(),connector:d.id,title:d.title,previous:previous||null,next,
      before:previous?routesFor(previous).map(r=>r.id):[],enabled:next?routesFor(next).map(r=>r.id):[],
      priorPin:live.pin,pin:policyDigest(services(apps)),at:Date.now(),status:'Pending'}
    tx(()=>{save('requests',[r,...list.slice(0,99)]);log('Owner','Requested connector review · '+d.title,'pending',r.id)})
    return {id:r.id}
  })
  function revokeGrants(removed){
    for(const a of agents()){
      const keep=a.permissions.filter(k=>!removed.includes(k))
      if(keep.length!==a.permissions.length)db.prepare('UPDATE agents SET permissions=?, revoked=coalesce(revoked,?) WHERE id=?').run(JSON.stringify(keep),keep.length?null:Date.now(),a.id)
    }
  }
  function reviewApp(r,all,approve,pin){
    ok(pin===r.pin&&live.pin===r.priorPin,'Review changed. Refresh first.')
    const apps=replaceApp(r.connector,r.next)
    const next=approve?build({apps,pin,flows:live.flows}):null
    r.status=approve?'Published':'Rejected'
    tx(()=>{
      if(approve){
        // An existing key must never follow a replacement mapping.
        revokeGrants(r.before)
        const views=designs()
        for(const id of r.before)delete views[id]
        save('designs',views)
        save('directory',{apps,pin,flows:live.flows})
      }
      save('requests',all)
      log('Owner',(approve?(r.next?'Published':'Unpublished'):'Rejected')+' · '+r.title,approve?'success':'rejected',r.id)
    })
    if(next)live=next
  }
  action('request',({enabled})=>{
    ok(config().connected,'Connect Revel first')
    const list=read('requests',[]);ok(!list.some(r=>r.status==='Pending'),'Review the existing request first')
    const ids=validate(enabled);ok(names.some(id=>ids.includes(id)!==config().enabled.includes(id)),'Choose a change first')
    const r={id:randomUUID(),before:config().enabled,enabled:ids,at:Date.now(),status:'Pending'}
    tx(()=>{save('requests',[r,...list.slice(0,99)]);log('Owner','Requested policy review','pending',r.id)})
    return r
  })
  action('review',body=>{
    const {id,approve,pin}=body
    const all=read('requests',[]),r=all.find(v=>v.id===id)
    ok(typeof approve==='boolean'&&r?.status==='Pending','No pending change')
    if(approve&&(!r.connector||r.next)){
      if(r.connector)destinations.requireOrigin(r.next.base)
      secureChange(body)
    }
    if(r.connector)return reviewApp(r,all,approve,pin)
    ok(config().connected,'Connect Revel first')
    ok(JSON.stringify(r.before)===JSON.stringify(config().enabled),'Policy changed')
    r.status=approve?'Published':'Rejected'
    tx(()=>{if(approve){revokeGrants(config().enabled.filter(id=>!r.enabled.includes(id)));save('settings',{...config(),enabled:validate(r.enabled)})}save('requests',all);log('Owner',r.status+' policy',approve?'success':'rejected',r.id)})
    if(ops&&approve)void probe()
  })
  action('agent',body=>{
    const {name,ids,days}=body
    secureChange(body)
    ok(Array.isArray(ids))
    const permissions=[...new Set(ids)],label=title(name)
    ok([1,7,30].includes(days)&&permissions.length>0&&permissions.every(id=>enabled().includes(id)))
    const token='anf_'+secret(),id=randomUUID()
    tx(()=>{db.prepare('INSERT INTO agents VALUES(?,?,?,?,?,NULL)').run(id,label,hash(token),JSON.stringify(permissions),Date.now()+days*86400000);log('Owner','Created agent · '+label,'success',id)})
    return {id,key:token}
  })
  action('revoke',({id})=>{tx(()=>{ok(db.prepare('UPDATE agents SET revoked=? WHERE id=? AND revoked IS NULL').run(Date.now(),id).changes);log('Owner','Revoked agent','success',id)})})
  action('theme',({headline,color,cta})=>{
    ok(/^#[0-9a-f]{6}$/i.test(color)&&cta.length<=28)
    save('theme',{headline:title(headline),color,cta:title(cta)});log('Owner','Updated match cards')
  })
  action('design',({id,view,pin})=>{
    const route=live.extra.find(r=>r.id===id)
    ok(route&&!route.flow&&pin===live.pin,'Mapping changed. Reload the builder.')
    const op=live.apps.find(a=>a.id===route.app).ops.find(o=>o.name===route.name)
    const views=designs()
    if(view===null)delete views[id]
    else views[id]=validateDesign(view,op.columns)
    tx(()=>{save('designs',views);log('Owner','Updated result view','success',id)})
    return {views}
  })
  action('tools',async({format,ids})=>{
    ok(modelFormats.includes(format)&&Array.isArray(ids)&&ids.length&&ids.length<=64&&ids.every(id=>enabled().includes(id)),'Choose 1–64 published reads')
    return modelToolCatalog(await live.runtime.discover(playKey),format,ids)
  })
  action('run',async({capability,input})=>{
    const result=await live.runtime.invoke({credential:playKey,capability,input})
    return result
  })
  app.use('/admin',(_,res)=>res.sendStatus(404))
  app.use(express.static(fileURLToPath(new URL('public/',import.meta.url)),{etag:false,cacheControl:false}))
  if(sync)app.use('/v1',(req,res,next)=>req.headers.authorization?.startsWith('Bearer delegated_')
    ?next():res.status(404).json({error:'use_gateway'}))
  app.use((req,res,next)=>live.app(req,res,next))
  app.use((err,_req,res,_next)=>{
    const code=err.type==='entity.too.large'?413:err.type==='entity.parse.failed'?400:err.status===415?415:503
    res.status(code).json({error:code===503?'Service unavailable':'Invalid request or file too large'})
  })
  return {app,maintain,sync,drain:()=>{shutting=true;clearInterval(interval)},close:()=>{updates.close();clearInterval(interval);quota.close();moduleQuota.close();db.close()},
    settle:()=>Promise.allSettled([testing,recovery.settle(),remote.settle(),alerts.settle()])}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  process.umask(0o077)
  const local=process.env.LOCAL_PROXY==='1'
  const instance=consoleApp({dir:process.env.DATA_DIR||'/data',owner:process.env.ADMIN_DIGEST,
    syncEnv:process.env,updateEnv:process.env,delegationRequired:process.env.ANF_REQUIRE_DELEGATION==='1',
    onOwnerLogin:local?()=>rmSync('/vault/initial-console-key',{force:true}):undefined,transport:local?proxyRead:fetch,
    allowedOrigins:process.env.ANF_ALLOWED_ORIGINS,origin:process.env.ANF_CONSOLE_ORIGIN||(local?staging:'http://localhost:8080'),
    opsEnv:process.env,revelEnabled:process.env.ANF_REVEL==='1',directoryA2a:process.env.ANF_DIRECTORY_A2A==='1',directoryDemo:process.env.ANF_DIRECTORY_DEMO==='1',proxy:local,ops:local?{folder:'/snapshots',key:'/vault/backup.key'}:null})
  await instance.sync?.start()
  const server=instance.app.listen(8080,local?'0.0.0.0':'127.0.0.1',()=>console.log('Console ready'))
  server.headersTimeout=10000
  server.requestTimeout=20000
  server.keepAliveTimeout=5000
  server.maxRequestsPerSocket=500
  server.setTimeout(45000,s=>s.destroy())
  let stopping=false
  function stop(){
    if(stopping)return
    stopping=true;instance.drain()
    setTimeout(()=>process.exit(1),30000).unref()
    server.close(async()=>{await instance.settle();await instance.sync?.close();instance.close()})
  }
  process.on('SIGTERM',stop)
  process.on('SIGINT',stop)
}
