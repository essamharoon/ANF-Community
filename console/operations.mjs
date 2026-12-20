import {Reputation} from '../src/reputation.ts'
import {check} from './connectors.mjs'
import {contentRisk} from '../src/guardrails.ts'

export function operations({db,log,tx,current}){
  const reputation=new Reputation(db)
  db.exec("CREATE TABLE IF NOT EXISTS operations(id TEXT PRIMARY KEY,at INTEGER,plan TEXT,title TEXT,base TEXT,path TEXT,status TEXT,parent TEXT,proof TEXT);CREATE TABLE IF NOT EXISTS subjects(id TEXT PRIMARY KEY,kind TEXT,label TEXT)")
  // An interrupted dispatch is never automatically repeated.
  db.exec("UPDATE operations SET status='uncertain' WHERE status='dispatching'")
  const get=id=>db.prepare('SELECT * FROM operations WHERE id=?').get(id)
  function link(plan,parent){
    if(!parent)return null
    const original=get(parent)
    check(original&&!original.parent&&original.status==='completed'&&original.base===plan.base&&original.path!==plan.steps.at(-1).path&&
      plan.write&&plan.draft!=='sandbox'&&!db.prepare("SELECT 1 FROM operations WHERE parent=? AND status NOT IN ('not_applied','blocked')").get(parent),'Select an uncompensated write and a different reversal operation on the same API')
    return parent
  }
  function dispatch(r){
    const p=r.plan
    tx(()=>{
      if(p.draft!=='sandbox')check(!db.prepare("SELECT 1 FROM operations WHERE base=? AND path=? AND status IN ('dispatching','uncertain')").get(p.base,p.steps.at(-1).path),'Resolve the outstanding submission for this operation first')
      const parent=link(p,r.parent)
      db.prepare('INSERT INTO operations VALUES(?,?,?,?,?,?,?,?,NULL)').run(r.id,Date.now(),p.id,p.title,p.base,p.steps.at(-1).path,'dispatching',parent)
      log('Owner',parent?'Compensation approved':'Approved write','approved',r.id)
    })
  }
  function finish(id,status,proof=null){
    const row=get(id)
    check(row&&(proof?row.status==='uncertain':row.status==='dispatching'),'Transaction changed')
    db.prepare('UPDATE operations SET status=?,proof=? WHERE id=?').run(status,proof,id)
    if(row.parent&&status==='completed')check(db.prepare("UPDATE operations SET status='compensated' WHERE id=? AND status='completed'").run(row.parent).changes===1)
    log('Owner',proof?'Reconciled write':'Write result',status,id)
  }
  function reconcile({id,status,proof}){
    check(typeof proof==='string'&&/^[\w.-]{3,80}$/.test(proof)&&['completed','not_applied'].includes(status),'Check the destination first and supply its reference')
    finish(id,status,proof)
  }
  function transactions(){
    return db.prepare("SELECT * FROM operations ORDER BY status='uncertain' DESC,at DESC LIMIT 150").all()
  }
  function guard(data,actor,phase){
    const risk=contentRisk(data)
    if(risk){log(actor,'Content blocked · '+phase,'blocked',risk);throw Error('Untrusted content')}
  }
  const principal=id=>({agentId:id,userId:'service',tenantId:'anf-staging',scopes:[]})
  function observe(e){
    if(!e.agentId||!['decision','outcome'].includes(e.stage)||!['success','failed','denied','invalid_input'].includes(e.outcome))return
    const caller=db.prepare('SELECT name FROM agents WHERE id=?').get(e.agentId)
    const id=e.capability.split('.')[0]
    const live=current()
    const app=live.apps.find(a=>a.service===id)
    const workflow=live.flows.find(p=>'flow-'+p.id===id)
    const label=app?.title||workflow?.title||(id==='revel'?'Revel':null)
    const base=app?.base||workflow?.base||(id==='revel'?'https://revel-api.eh4.me':null)
    if(workflow?.draft==='sandbox')return
    function record(kind,key,label,result){
      const subject=kind+':'+key
      db.prepare('INSERT OR IGNORE INTO subjects VALUES(?,?,?)').run(subject,kind,label)
      reputation.observe(principal(subject),e.requestId,result)
    }
    if(caller)record('Agent',e.agentId,caller.name,e.outcome==='success'?'completed':e.outcome==='failed'?'service_error':'terms_mismatch')
    if(label&&e.stage==='outcome'){
      const host=new URL(base).hostname
      const result=e.outcome==='success'?'completed':'service_error'
      record('Application',app?.id||workflow?.id||id,label,result)
      record('Provider',host,host,result)
    }
  }
  function scores(){
    return db.prepare('SELECT * FROM subjects ORDER BY kind,label').all().map(s=>{
      const summary=reputation.summary(principal(s.id))
      const failed=s.kind==='Agent'?summary.mismatches:summary.serviceErrors
      const total=summary.successful+failed
      return {...s,successful:summary.successful,failed,excluded:s.kind==='Agent'?summary.excluded:0,total,
        score:total>=5?Math.round(summary.successful*1000/total)/10:null}
    })
  }
  function signals(){
    return db.prepare("SELECT actor,action,result,count(*) n,max(at) last FROM audit WHERE at>=? AND result IN ('blocked','denied','unauthenticated','rate_limited','invalid_input','failed','uncertain') GROUP BY actor,action,result ORDER BY n DESC,last DESC LIMIT 50").all(Date.now()-86400000)
  }
  return {guard,observe,scores,signals,transactions,dispatch,link,finish:(id,outcome)=>tx(()=>finish(id,outcome.ok?'completed':outcome.error==='outcome_uncertain'?'uncertain':'blocked')),reconcile}
}
