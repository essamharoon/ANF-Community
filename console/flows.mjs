import {personal,shareable} from './revel-access.mjs'
import {buildJourney,runJourney} from './revel-journeys.mjs'
import {eligible} from './assistant.mjs'
import {randomBytes,randomUUID,createCipheriv,createDecipheriv,createHash} from 'node:crypto'
import {defineService,setPermissions,approvalBinding} from '../src/core.ts'
import {secretFile} from './recovery.mjs'
import {check,projectResult,sendJSON,target} from './connectors.mjs'
import {sandbox,planFlow,resolveStep,validateValue} from './flow-schema.mjs'

const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const name=p=>'flow-'+p.id
const readId=p=>name(p)+'.run'
const prepareId=p=>name(p)+'.prepare'
const agentId=p=>p.propose?prepareId(p):readId(p)
const writeId=p=>name(p)+'.commit'
const token=()=>randomBytes(32).toString('base64url')
const owner='Workflow owner'
const fields=(args,key)=>Object.fromEntries(args.map(a=>[a[key],a.format==='date'?'date':'string']))
export const flowRoutes=plans=>plans.filter(p=>p.draft!=='sandbox'&&shareable(p)&&
  (p.write?p.propose===true:p.share&&p.steps.every(s=>s.method==='GET'))).map(p=>({
  id:agentId(p),app:p.id,service:name(p),name:p.propose?'prepare':'run',scope:agentId(p),
  proposal:!!p.propose,...(p.journey?{journey:p.journey}:{}),title:p.propose?'Propose '+p.steps.at(-1).method+' · '+p.title:p.title,path:'',flow:true,
  args:p.inputs.map(a=>({...a,name:a.key})),fields:fields(p.inputs,'key')
}))
// Encrypted secrets are separate from the reviewed directory and never serialized in admin responses.
async function seal(plan,keyFile,value){
  check(typeof value==='string'&&/^[!-~]{8,4096}$/.test(value),'Provide a raw API key or bearer token without spaces')
  const key=await secretFile(keyFile,true),iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(Buffer.from(digest(plan)))
  const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64')
}
async function unseal(plan,keyFile,value){
  const buf=Buffer.from(value,'base64')
  const cipher=createDecipheriv('aes-256-gcm',await secretFile(keyFile,false),buf.subarray(0,12))
  cipher.setAuthTag(buf.subarray(12,28))
  cipher.setAAD(Buffer.from(digest(plan)))
  return Buffer.concat([cipher.update(buf.subarray(28)),cipher.final()]).toString()
}
export function workflows({revel,db,read,log,auth,records,gate,destinations,canWrite,keyFile,current,replace,allowed,send=sendJSON}){
  const grants=new Map(),tickets=new Map(),reviews=new Map()
  const plans=()=>current().flows
  const pending=id=>plans().find(p=>p.id===id)
  const valid=g=>g&&g.until>Date.now()&&auth.active(g.sid)&&pending(g.plan.id)===g.plan
  const permits=(p,capability,effect)=>{
    if(p.agentId!==owner)return false
    const g=grants.get(p.grantId)
    return !!(valid(g)&&p.userId==='owner'&&g.capability===capability&&g.effect===effect)
  }
  const verify=key=>{const g=grants.get(key);return valid(g)?g.principal:null}
  const approvals={async verifyAndConsume(code,binding){
    const ticket=tickets.get(code)
    tickets.delete(code)
    return !!(ticket&&valid(ticket.grant)&&ticket.binding===binding)
  }}
  // Persist only the claim and outcome. A completed request cannot disclose its original response.
  db.exec("CREATE TABLE IF NOT EXISTS flow_claims(scope TEXT PRIMARY KEY,digest TEXT NOT NULL,status TEXT NOT NULL)")
  const claims={
    acquire(scope,hash){
      if(db.prepare("INSERT OR IGNORE INTO flow_claims VALUES(?,?,'pending')").run(scope,hash).changes)return null
      const prior=db.prepare('SELECT digest,status FROM flow_claims WHERE scope=?').get(scope)
      return {...prior,result:{completed:true}}
    },
    release(scope){db.prepare("DELETE FROM flow_claims WHERE scope=? AND status='pending'").run(scope)},
    finish(scope,status){
      check(db.prepare("UPDATE flow_claims SET status=? WHERE scope=? AND status='pending'").run(status,scope).changes===1)
    }
  }
  async function call(plan,step,request,context){
    const {principal:p,idempotencyKey}=context
    const post=step.method!=='GET',id=post?writeId(plan):readId(plan)
    const active=()=>(plan.draft==='sandbox'||destinations.allows(request.url))&&(!post||plan.draft==='sandbox'||canWrite())&&pending(plan.id)===plan&&(p.agentId===owner?permits(p,id,post?'write':'read'):!post&&plan.share&&allowed(p,id))
    check(active()&&shareable(plan))
    if(plan.draft==='sandbox'){
      const simulated=post?{reference:'SIM-'+idempotencyKey.slice(0,8),quantity:request.body.quantity,status:'Simulated'}:
        {productId:request.values.sku,name:request.values.sku==='BAG-10'?'Canvas bag':'Travel mug',stock:18}
      return projectResult(simulated,step)
    }
    destinations.requireOrigin(request.url)
    if(personal(plan.journey)){
      const result=await revel.read(plan,step,p.agentId===owner,active)
      check(active())
      records.guard(result.rows,p.agentId,'workflow output')
      return result
    }
    if(plan.journey){
      const projected=await runJourney(plan,step,request,async url=>{
        check(active())
        const data=await send(url,{method:'GET',headers:{},active})
        check(active())
        return data
      })
      records.guard(projected.rows,p.agentId,'workflow output')
      return projected
    }
    if(post)check(canWrite(),'Recovery check required')
    const headers={}
    let secret
    if(step.auth!=='none'){
      secret=await unseal(plan,keyFile,read('flowsecrets',{})[plan.id])
      if(step.auth==='bearer')headers.Authorization='Bearer '+secret
      else headers['X-API-Key']=secret
    }
    if(post)headers['Idempotency-Key']=idempotencyKey
    check(active())
    if(post)check(canWrite(),'Recovery check required')
    const data=await send(request.url,{method:step.method,headers,body:post&&!step.noBody?request.body:undefined,active})
    check(active())
    // Never project an echoed credential, even if a long string would be truncated.
    if(secret)check(!JSON.stringify(data).includes(JSON.stringify(secret).slice(1,-1)))
    const projected=projectResult(data,step)
    records.guard(projected.rows,p.agentId,'workflow output')
    return projected
  }
  function compile(plan){
    const end=plan.steps.at(-1)
    const {capabilities,rules}=readDefinition(plan,call)
    if(plan.write&&plan.propose){
      // Validation only. No provider calls or approval are possible with this capability.
      capabilities.prepare={fields:fields(plan.inputs,'key'),description:'Prepare for owner review · '+plan.title,effect:'read',
        handler(input){
          for(const f of plan.inputs)validateValue(f,input[f.key])
          return {validated:true}
        }}
      rules.prepare={scopes:[prepareId(plan)]}
    }
    if(plan.write){
      capabilities.commit={fields:fields(end.args,'name'),description:plan.title+' · approved submission',effect:'write',async handler(input,ctx){
        const body={}
        for(const a of end.args){
          const typed=validateValue(a,input[a.name])
          if(a.in==='body')body[a.name]=typed
        }
        return call(plan,end,{url:target(plan,end,input),body},ctx)
      }}
      rules.commit={scopes:[writeId(plan)],delegatedUser:true,approval:true}
    }
    return {...setPermissions(defineService({id:name(plan),capabilities}),rules),planDigest:digest(plan)}
  }
  async function invoke(plan,sid,input,review){
    const credential=token(),capability=review?writeId(plan):readId(plan)
    const principal={tenantId:'anf-staging',userId:'owner',agentId:owner,grantId:credential,scopes:[capability]}
    const grant={principal,plan,capability,sid,until:review?.until??Date.now()+60000,effect:review?'write':'read'}
    const request={capability,credential,input}
    if(review){
      request.idempotencyKey=review.id
      request.approval=token()
      tickets.set(request.approval,{grant,binding:approvalBinding(principal,capability,input,review.id)})
    }
    grants.set(credential,grant)
    try{return await current().runtime.invoke(request)}
    finally{grants.delete(credential);tickets.delete(request.approval)}
  }
  // Short-lived, untrusted suggestions. Only a signed-in owner may start the normal review.
  const suggestions=new Map()
  const clean=()=>{
    for(const [id,r] of reviews)if(!valid(r))reviews.delete(id)
    for(const [id,r] of suggestions){
      const plan=pending(r.plan)
      if(r.until<=Date.now()||!plan?.propose||!destinations.allows(plan.base)||
        !allowed({tenantId:'anf-staging',agentId:r.agent},prepareId(plan)))suggestions.delete(id)
    }
  }
  function suggest(agent,route,input){
    clean()
    const plan=pending(route.app)
    check(plan?.propose&&plan.write&&route.id===prepareId(plan)&&destinations.allows(plan.base))
    check(allowed({tenantId:'anf-staging',agentId:agent.id},route.id))
    check(suggestions.size<64&&[...suggestions.values()].filter(s=>s.agent===agent.id).length<5)
    const id=randomUUID(),until=Date.now()+300000
    log(agent.id,'Proposed workflow','pending',id)
    suggestions.set(id,{id,until,plan:plan.id,agent:agent.id,name:agent.name,input:structuredClone(input)})
    return {reference:id,until,status:'Pending owner review in ANF Workflows. No API request sent.'}
  }
  const starting=new Set()
  function install(action){
    action('suggestions',()=>{clean();return [...suggestions.values()]})
    action('dismissproposal',({id})=>{check(suggestions.delete(id));log('Owner','Dismissed proposal','cancelled',id)})
    action('flows',()=>({plans:plans(),reversible:records.transactions().filter(r=>!r.parent&&r.status==='completed'),pin:current().pin,sandbox}))
    // Rebuild every binding against the stored spec. Only the owner submits this
    // request. Model output is never a credential, a grant or a network call.
    action('savebatch',async(body,res)=>{
      const draft=read('drafts',[]).find(d=>d.id===body.draft)
      const {items,pin}=body
      check(draft&&pin===current().pin&&Array.isArray(items)&&items.length>=1&&items.length<=8&&
        body.confirm===true,'Review 1–8 tools, check capacity and refresh if the workspace changed.')
      gate()
      const next=items.map(item=>{
        if(item.journey)return buildJourney(draft,item,body.base,revel?.enabled)
        const plan=planFlow(draft,{title:item.title,steps:item.steps,base:body.base,confirm:true,
          share:item.share===true,propose:item.propose===true})
        check(plan.steps.every(step=>eligible(draft.rows.find(r=>r.path===step.path&&r.method===step.method))),
          'This operation is unavailable in AI Connect.')
        check(plan.write?plan.propose&&!plan.share:plan.share&&!plan.propose,'Only shared reads and owner-reviewed proposals are supported.')
        return plan
      })
      check(next.every(shareable),'Use individual Revel sign-in for account access.')
      const selected=next.map(p=>p.journey&&plans().find(old=>old.draft===p.draft&&old.journey===p.journey&&old.share&&
        !old.write&&old.base===p.base&&digest(old.steps)===digest(p.steps))||p)
      const added=next.filter(p=>selected.includes(p))
      check(plans().length+added.length<=32&&new Set(next.map(p=>p.journey||p.id)).size===next.length,
        'Select each journey once and check workflow capacity.')
      const schemes=new Set(next.map(p=>p.auth).filter(x=>x!=='none'))
      check(schemes.size<=1,'Select operations using a single credential type.')
      destinations.requireOrigin(next[0].base)
      auth.requireProof(body)
      const sealed=[]
      for(const plan of next)if(plan.auth!=='none')sealed.push([plan.id,await seal(plan,keyFile,body.secret)])
      check(auth.active(res.locals.sid)&&pin===current().pin&&read('drafts',[]).some(d=>d.id===draft.id),'Workspace changed. Refresh first.')
      destinations.requireOrigin(next[0].base)
      const vault=read('flowsecrets',{})
      for(const [id,value] of sealed)vault[id]=value
      if(added.length)replace([...plans(),...added],vault,null)
      return {tools:selected.map(p=>({id:p.id,title:p.title,journey:p.journey,capability:agentId(p),write:p.write,inputs:p.inputs.map(a=>({key:a.key,label:a.label,type:a.type}))}))}
    })
    action('saveflow',async(body,res)=>{
      const draft=body.draft==='sandbox'?sandbox:read('drafts',[]).find(d=>d.id===body.draft)
      check(plans().length<32&&body.pin===current().pin&&draft,'Check the selected application and refresh the workflow list')
      const plan=planFlow(draft,body)
      check(shareable(plan),'Use individual Revel sign-in for account access.')
      if(draft===sandbox)check(plan.base===sandbox.base&&!plan.share)
      else {gate();destinations.requireOrigin(plan.base)}
      auth.requireProof(body)
      const sealed=plan.auth==='none'?null:await seal(plan,keyFile,body.secret)
      check(auth.active(res.locals.sid)&&body.pin===current().pin&&(draft===sandbox||read('drafts',[]).some(d=>d.id===draft.id)),'Workspace changed. Refresh first.')
      const vault=read('flowsecrets',{})
      if(sealed)vault[plan.id]=sealed
      replace([...plans(),plan],vault,null)
      return {id:plan.id}
    })
    action('deleteflow',body=>{
      const plan=pending(body.id)
      check(plan&&body.pin===current().pin,'Workflow changed')
      auth.requireProof(body)
      const vault=read('flowsecrets',{})
      delete vault[plan.id]
      replace(plans().filter(x=>x!==plan),vault,agentId(plan))
      clean()
    })
    action('rotateflow',async(body,res)=>{
      const plan=pending(body.id)
      check(plan&&plan.auth!=='none'&&body.pin===current().pin,'Workflow changed')
      auth.requireProof(body)
      gate()
      destinations.requireOrigin(plan.base)
      const next={...plan,id:randomUUID()}
      const encrypted=await seal(next,keyFile,body.secret)
      check(auth.active(res.locals.sid)&&pending(body.id)===plan&&body.pin===current().pin,'Workflow changed')
      const vault=read('flowsecrets',{})
      delete vault[plan.id];vault[next.id]=encrypted
      replace(plans().map(x=>x===plan?next:x),vault,agentId(plan))
      clean()
      return {id:next.id}
    })
    action('startflow',async({id,input,compensates,proposal},res)=>{
      clean()
      const sid=res.locals.sid,plan=pending(id)
      check(plan,'Workflow unavailable')
      const suggestion=proposal?suggestions.get(proposal):null
      if(proposal){
        check(suggestion&&suggestion.plan===id&&!compensates,'Proposal expired or unavailable')
        input=suggestion.input
      }
      check(!starting.has(sid),'Wait for the current request')
      if(suggestion)suggestions.delete(proposal)
      reviews.delete(sid)
      starting.add(sid)
      let output
      try{output=await invoke(plan,sid,input)}finally{starting.delete(sid)}
      check(auth.active(sid)&&pending(id)===plan,'Session or workflow changed')
      if(!output.ok)return output
      const {results,preview,values}=output.result
      if(!preview)return {ok:true,results}
      const parent=records.link(plan,compensates)
      const review={sid,id:randomUUID(),plan,values,parent,suggestion,until:Math.min(Date.now()+300000,suggestion?.until??Infinity)}
      // Only one outstanding review per session. The submitted body comes from this server-side copy.
      reviews.set(sid,review)
      setTimeout(clean,300001).unref()
      log('Owner','Prepared write','pending',review.id)
      return {ok:true,results,review:{id:review.id,until:review.until,compensates:parent,...preview}}
    })
    action('cancelflow',({id},res)=>{
      const sid=res.locals.sid
      check(reviews.get(sid)?.id===id&&typeof id==='string','Review expired')
      reviews.delete(sid);log('Owner','Cancelled write','cancelled',id)
    })
    action('commitflow',async(body,res)=>{
      const sid=res.locals.sid,r=reviews.get(sid)
      check(valid(r)&&body.id===r.id&&body.confirm===true&&Object.keys(body).every(k=>['id','confirm','key','code'].includes(k)),'Review expired or changed. Start again.')
      if(r.suggestion)check(allowed({tenantId:'anf-staging',agentId:r.suggestion.agent},prepareId(r.plan)),'Agent access revoked')
      if(r.plan.draft!=='sandbox'){
        gate()
        destinations.requireOrigin(r.plan.base)
        check(canWrite(),'Verify storage and backup integrity in Readiness before writing.')
      }
      auth.requireProof(body)
      reviews.delete(sid)
      records.dispatch(r)
      const outcome=await invoke(r.plan,sid,r.values,r)
      records.finish(r.id,outcome)
      return outcome
    })
  }
  async function sharedReads(){
    const result=[]
    for(const plan of plans()){
      if(!shareable(plan)||personal(plan.journey)||!plan.share||plan.write||plan.draft==='sandbox'||!destinations.allows(plan.base))continue
      const credential=plan.auth==='none'?null:await unseal(plan,keyFile,read('flowsecrets',{})[plan.id])
      result.push({plan,credential})
    }
    return result
  }
  return {install,suggest,compile,permits,verify,claims,approvals,clean,sharedReads}
}

function readDefinition(plan,call){
  const capabilities={run:{fields:fields(plan.inputs,'key'),effect:'read',description:plan.title,async handler(input,ctx){
      for(const f of plan.inputs)validateValue(f,input[f.key])
      const results=[]
      for(const step of plan.steps){
        if(plan.journey&&results.length&&(results[0].rows.length!==1||results[0].truncated))break
        const req=resolveStep(plan,step,input,results)
        if(plan.journey&&results.length)req.event=results[0].rows[0]
        if(step.method!=='GET'){
          check(ctx.principal.agentId===owner)
          return {results,preview:{method:step.method,url:req.url.href,body:step.noBody?null:req.body},values:req.values}
        }
        results.push(await call(plan,step,req,ctx))
      }
      return ctx.principal.agentId===owner?{results}:results.at(-1)
    }}}
  const rules={run:{scopes:[readId(plan)],delegatedUser:!plan.share}}
  return {capabilities,rules}
}

// Only the explicitly shared GET projection crosses the workspace boundary.
export function sharedRead({plan,credential},guard,valid,send=sendJSON){
  check(shareable(plan)&&!personal(plan.journey)&&plan.share&&!plan.write&&plan.draft!=='sandbox'&&plan.steps.every(s=>s.method==='GET'))
  const {capabilities,rules}=readDefinition(plan,async(_,step,request,ctx)=>{
    const headers={}
    if(step.auth!=='none'){
      check(credential)
      if(step.auth==='bearer')headers.Authorization='Bearer '+credential
      else headers['X-API-Key']=credential
    }
    check(new URL(request.url).origin===new URL(plan.base).origin && await valid())
    if(plan.journey){
      const projected=await runJourney(plan,step,request,async url=>{
        check(await valid())
        const data=await send(url,{headers:{},active:valid})
        check(await valid())
        return data
      })
      guard(projected.rows,ctx.principal.agentId,'workflow output')
      return projected
    }
    const data=await send(request.url,{headers,active:valid})
    check(await valid())
    if(credential)check(!JSON.stringify(data).includes(JSON.stringify(credential).slice(1,-1)))
    const projected=projectResult(data,step)
    guard(projected.rows,ctx.principal.agentId,'workflow output')
    return projected
  })
  return {...setPermissions(defineService({id:name(plan),capabilities}),rules),planDigest:digest(plan)}
}
