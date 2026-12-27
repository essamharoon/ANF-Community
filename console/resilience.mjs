import {statSync} from 'node:fs'
import {join} from 'node:path'
import {snapshot,verifySnapshot} from './recovery.mjs'
import {baseURL,check} from './connectors.mjs'

const minute=60000
const stamp=file=>{
  const s=statSync(file,{bigint:true})
  if(!s.isFile())throw Error('Unexpected file type')
  return [s.dev,s.ino,s.size,s.ctimeNs,s.mtimeNs].join('-')
}
export function resilience({db,ops,read,save,chain,log}){
  let job,checked=0,verified=0,signature='',incident='',auditOK=true
  const path=last=>join(ops.folder,'anf-'+last.at+'.enc')
  const version=last=>[last.at,last.sha256,stamp(path(last)),stamp(ops.key)].join(':')
  function current(){
    if(!ops||!verified||!auditOK||incident)return null
    const last=read('backup')
    try{
      const now=Date.now()
      if(last&&verified<=now&&now-verified<20*minute&&last.at<=now&&now-last.at<26*60*minute&&signature===version(last))return {...last,verified}
    }catch{}
    return null
  }
  function inspect(){
    try{chain.inspect();checked=Date.now();auditOK=true}
    catch{auditOK=false;throw Error('Signed audit validation failed')}
  }
  async function cycle(force,fresh=false){
    try{
      if(force||!auditOK||!checked||Date.now()-checked>=15*minute)inspect()
      if(!ops){incident='';return}
      let last=read('backup')
      if(last?.sha256){
        if(last.at>Date.now())throw Error('Invalid backup time')
        if(force||!current()||Date.now()-verified>=15*minute){
          const before=version(last)
          await verifySnapshot(path(last),ops.key,last.sha256,chain.fingerprint)
          if(before!==version(last))throw Error('Changed during verification')
          signature=before
          verified=Date.now()
        }
        if(!fresh&&Date.now()-last.at<24*60*minute){
          if(incident)log('System','Snapshot verification restored')
          incident=''
          return
        }
      }
      // Replace pre-checksum snapshots with a fresh, sealed baseline.
      const {at,bytes,sha256}=await snapshot(db,ops.folder,ops.key,chain.fingerprint)
      last={at,bytes,sha256}
      await verifySnapshot(path(last),ops.key,sha256,chain.fingerprint)
      signature=version(last)
      save('backup',last)
      verified=Date.now()
      incident=''
      log('System','Encrypted backup verified')
      console.log('Snapshot verified')
    }catch{
      const reason=auditOK?'backup':'audit'
      if(incident!==reason){
        console.warn(reason==='backup'?'Snapshot failed':'Audit verification failed')
        if(auditOK)try{log('System','Snapshot verification','failed')}catch{auditOK=false}
      }
      incident=reason
      verified=0
    }
  }
  function maintain(force=false){
    if(!job)job=cycle(force).finally(()=>{job=undefined})
    return job
  }
  const ready=()=>auditOK&&!incident&&(!ops||!!current())
  async function backup(){
    while(job)await job
    job=cycle(true,true).finally(()=>{job=undefined})
    await job
    if(!current())throw Error('Backup unavailable')
  }
  return {current,backup,maintain,ready,inspect,settle:()=>job,
    status:()=>({auditOK,checked,incident,copying:!!job,backup:current(),configured:!!ops})}
}

// Administrative deployment configuration. A blank list permits no external apps.
export function destinationPolicy(config,{protectedOwner,read,save,log,initial,reserved=[]}){
  const self=new Set(reserved.map(value=>new URL(value).hostname))
  const exact=raw=>{
    const value=baseURL(raw.trim())
    check(!self.has(new URL(value).hostname),'Choose a separate API host from this console and gateway.')
    check(new URL(value).origin===value,'Require exact HTTPS origins')
    return value
  }
  const fixed=config===undefined?null:[...new Set(config.split(',').filter(Boolean).map(exact))]
  const managed=!fixed&&protectedOwner
  if(managed&&read('approvedOrigins')===null){
    const pinned=[...new Set(initial.map(a=>exact(new URL(a.base).origin)))]
    save('approvedOrigins',pinned)
    log('System','Initialized approved API origins','success',String(pinned.length))
  }
  const list=()=>fixed??(managed?read('approvedOrigins',[]):[])
  const restricted=!!fixed||managed
  const allows=value=>!self.has(new URL(value).hostname)&&(!restricted||list().includes(new URL(value).origin))
  const requireOrigin=value=>check(allows(value),'Approve the exact HTTPS origin under Security or check the deployment allowlist.')
  function checkOrigin({origin,allow}={}){
    check(managed,'Approved origins are controlled by the deployment.')
    check(typeof origin==='string'&&typeof allow==='boolean')
    const input=origin.trim().replace(/^https:\/\//i,'')
    check(/^[a-z0-9.-]+\/?$/i.test(input),'Enter a public API hostname or HTTPS origin without a path, port, credentials, query or fragment.')
    const host=exact('https://'+input),prior=list()
    if(allow){
      check(!prior.includes(host),'This API origin is already approved. You can return to the API importer.')
      check(prior.length<80,'Remove an approval before adding more than 80 origins.')
    }else check(prior.includes(host),'This API origin is no longer approved. Refresh the list.')
    return {origin:host,allow}
  }
  function change(data){
    const {origin:host,allow}=checkOrigin(data),prior=list()
    save('approvedOrigins',allow?[...prior,host]:prior.filter(x=>x!==host))
    log('Owner',allow?'Approved API origin':'Blocked API origin','success',host)
  }
  // Public descriptions can be reviewed before a managed workspace grants API access.
  const canDiscover=url=>!self.has(url.hostname)&&(!fixed||fixed.includes(url.origin))
  return {allows,canDiscover,requireOrigin,restricted,checkOrigin,change,status:()=>({managed,restricted,origins:list()})}
}

// Aggregate only bounded counters. Never retain request content, IPs, credentials or URLs.
export function httpStats(){
  const started=Date.now(),series=new Map()
  const empty=()=>({total:0,limited:0,errors:0,denied:0,slow:0,admin:0,gateway:0,delegation:0,mcp:0,oauth:0,other:0})
  function record(req,res,next){
    const at=performance.now()
    const group=req.path==='/mcp'?'mcp':req.path.startsWith('/oauth/')?'oauth':req.path.startsWith('/admin/')?'admin':/^\/(personal\/)?v1\//.test(req.path)?'gateway':req.path.startsWith('/delegation/')?'delegation':'other'
    res.once('finish',()=>{
      const bucket=Math.floor(Date.now()/minute)
      if(!series.has(bucket))series.set(bucket,empty())
      const s=series.get(bucket)
      s.total++;s[group]++
      if(res.statusCode===429)s.limited++
      if(res.statusCode>=500)s.errors++
      if([401,403].includes(res.statusCode))s.denied++
      if(performance.now()-at>1000)s.slow++
      for(const k of series.keys())if(k<=bucket-15||k>bucket)series.delete(k)
    })
    next()
  }
  function totals(){
    const out=empty()
    const now=Math.floor(Date.now()/minute)
    for(const [k,row] of series)if(k<=now&&k>now-15)for(const field of Object.keys(out))out[field]+=row[field]
    return {started,...out}
  }
  return {record,totals}
}
