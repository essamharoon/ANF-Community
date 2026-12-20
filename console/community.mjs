import {randomUUID,randomBytes,createHash} from 'node:crypto'
import {run,defineService,setPermissions,approvalBinding} from '../src/core.ts'
import {owner,Memory} from '../src/modules.ts'
import {Offers} from '../src/negotiation.ts'
import {SandboxPayments} from '../src/payments.ts'
import {check} from './connectors.mjs'
import {contentRisk} from '../src/guardrails.ts'

const pin='9261fbfec8cc9cbaa34b0f2c29c3201a0745b9709f0cd6fe1ddaf993217c516f'
const actor={tenantId:'anf-staging',agentId:'Community console',userId:'owner'}
const credential=()=>randomBytes(32).toString('base64url')
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
function label(s){
  check(typeof s==='string'&&s.trim()&&s.length<=64&&!/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(s)&&!contentRisk(s),'Use a short plain-text label')
  return s.trim()
}
function list(a){
  check(Array.isArray(a)&&a.length&&a.length<=20,'Specify 1–20 choices')
  return [...new Set(a.map(label))]
}
function integer(n,max=10000000){
  check(Number.isSafeInteger(n)&&n>0&&n<=max,'Check the allowed numeric range')
  return n
}
const actions=['schema','removeSchema','remember','forget','rule','retire','bid','accept','decline','capture','void','refund','reconcile','issuer','disconnect','revoke','origin']
export function moduleService(handler){
  const capabilities={},rules={}
  for(const op of actions){
    capabilities[op]={description:'Owner approval · '+op,fields:{fingerprint:'string'},effect:'write',handler}
    rules[op]={delegatedUser:true,approval:true,scopes:['community:'+op]}
  }
  return setPermissions(defineService({id:'community',capabilities}),rules)
}
export function community({db,read,save,log,tx,auth,flow,quota,ops,federation,evidence,destinations}){
  db.exec('CREATE TABLE IF NOT EXISTS quotes(id TEXT PRIMARY KEY,rule TEXT,at INTEGER,item TEXT,quantity INTEGER,term TEXT,currency TEXT,decision TEXT,status TEXT,receipt TEXT)')
  const memory=new Memory(db),ledger=new SandboxPayments(db,10000000)
  const schemas=()=>read('preferenceSchema',[])
  const rules=()=>read('commercialRules',[])
  const offers=rule=>new Offers(db,{floor:rule.floor,list:rule.list,ttl:rule.minutes*60000})
  offers({floor:1,list:1,minutes:1})
  const quote=id=>db.prepare('SELECT q.*,o.amount,o.expires,o.consumed FROM quotes q JOIN offers o ON o.id=q.id WHERE q.id=? AND o.owner=?').get(id,owner(actor))
  const schema=name=>schemas().find(f=>f.name===name)
  const rule=id=>rules().find(r=>r.id===id)
  const handlers={
    schema({name,values,minutes}){
      check(typeof name==='string'&&/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(name)&&!schema(name)&&schemas().length<40,'Choose a unique preference name')
      save('preferenceSchema',[...schemas(),{name,values:list(values),minutes:integer(minutes,1440)}])
    },
    removeSchema({name}){
      check(schema(name))
      db.prepare('DELETE FROM memory WHERE name=?').run('pref_'+name)
      db.prepare('DELETE FROM consented WHERE name=?').run(name)
      save('preferenceSchema',schemas().filter(f=>f.name!==name))
    },
    remember({name,value,consent}){
      const f=schema(name)
      check(f&&f.values.includes(value)&&consent===true,'Choose an allowed preference and grant consent')
      memory.put(actor,'pref_'+name,value,f.minutes*60000)
    },
    forget({name}){check(schema(name));memory.forget(actor,'pref_'+name)},
    rule(d){
      const {floor,list:price,min,max,currency,minutes}=d
      check(integer(floor)<=integer(price)&&integer(min,10000)<=integer(max,10000)&&/^[A-Z]{3}$/.test(currency)&&typeof currency==='string'&&rules().length<40,'Check price, quantity and currency')
      save('commercialRules',[...rules(),{id:randomUUID(),item:label(d.item),floor,list:price,min,max,currency,terms:list(d.terms),minutes:integer(minutes,1440)}])
    },
    retire({id}){
      check(rule(id))
      db.prepare("UPDATE quotes SET status='withdrawn' WHERE rule=? AND status='open'").run(id)
      save('commercialRules',rules().filter(r=>r.id!==id))
    },
    bid({id,price,quantity,term}){
      const r=rule(id)
      check(r,'Choose an active policy')
      const n=Math.max(r.min,Math.min(integer(quantity,10000),r.max))
      const condition=r.terms.includes(label(term))?term:r.terms[0]
      const offer=offers(r).issue(actor,r.id,integer(price))
      check(offer.amount*n<=10000000,'Sandbox total exceeds 10,000,000 minor units')
      const decision=n!==quantity||condition!==term||offer.decision==='counter'?'counter':'accepted'
      db.prepare("INSERT INTO quotes VALUES(?,?,?,?,?,?,?,?,'open',NULL)").run(offer.offerId,id,Date.now(),r.item,n,condition,r.currency,decision)
      return {id:offer.offerId,decision}
    },
    decline({id}){check(db.prepare("UPDATE quotes SET status='declined' WHERE id=? AND status='open'").run(id).changes===1)},
    accept({id,total,currency,term}){
      const q=quote(id),r=q&&rule(q.rule)
      check(r&&q.status==='open'&&q.amount*q.quantity===total&&q.currency===currency&&q.term===term&&offers(r).consume(actor,id,r.id,String(q.amount)),'Offer changed, used or expired')
      // The offer, ledger, journal and receipt roll back together on failure.
      const receipt=ledger.hold(actor,id,total)
      db.prepare("UPDATE quotes SET status='held',receipt=? WHERE id=?").run(receipt,id)
      return {receipt}
    },
    reconcile:d=>ops.reconcile(d),
    issuer:d=>federation.configure(d),
    disconnect:()=>federation.reset(),
    revoke:d=>federation.revoke(d.id),
    origin:d=>destinations.change(d)
  }
  for(const verb of ['capture','void','refund'])handlers[verb]=({receipt,amount})=>{
    const payment=ledger.get(actor,receipt)
    check(payment&&payment.amount===amount&&ledger[verb](actor,receipt),'Payment changed or this transition is unavailable')
    check(db.prepare('UPDATE quotes SET status=? WHERE receipt=?').run(ledger.get(actor,receipt).state,receipt).changes===1)
  }
  // A transient server-side grant binds the authenticated operator to one reviewed body.
  const grants=new Map()
  function grant(id){
    const g=grants.get(id)
    return g&&g.until>Date.now()&&auth.active(g.sid)?g:null
  }
  const service=moduleService((input,{principal})=>{
    const g=grant(principal.grantId)
    check(g&&g.approved&&digest(g.data)===input.fingerprint)
    return tx(()=>{
      const value=handlers[g.op](g.data)
      log('Owner','Community · '+g.op,'success',g.id)
      return value??{ok:true}
    })
  })
  const runtime=run({services:[service],approvedDigest:pin,claims:flow.claims,quota,
    identity:{async verify(c){return grant(c)?.principal??null}},
    authorize:({principal:p,capability,input})=>{
      const g=grant(p.grantId)
      return !!g&&g.capability===capability&&g.input.fingerprint===input.fingerprint
    },
    approvals:{async verifyAndConsume(token,binding){
      const g=grant(token)
      if(!g||g.approved||g.binding!==binding)return false
      g.approved=true;return true
    }},
    audit:{async append(e){if(!['received','authorized'].includes(e.stage))log('Owner',e.capability,e.outcome||e.stage,e.requestId)}}
  })
  function panel(){
    db.prepare('DELETE FROM memory WHERE expires<=?').run(Date.now())
    const stored=db.prepare('SELECT name,value,expires FROM memory WHERE owner=?').all(owner(actor))
    const recent=db.prepare(`SELECT q.*,o.amount,o.expires FROM quotes q JOIN offers o ON q.id=o.id
      WHERE o.owner=? AND (q.status IN ('held','captured') OR (q.status='open' AND o.expires>?) OR
        q.rowid IN (SELECT rowid FROM quotes ORDER BY rowid DESC LIMIT 150)) ORDER BY q.rowid DESC`).all(owner(actor),Date.now())
    return {network:destinations.status(),schemas:schemas(),stored,rules:rules(),quotes:recent,transactions:ops.transactions(),scores:ops.scores(),signals:ops.signals(),
      journal:db.prepare('SELECT * FROM payment_events ORDER BY seq DESC LIMIT 100').all(),identity:federation.status(),fingerprint:evidence.fingerprint}
  }
  function install(action){
    action('community',panel)
    action('checkorigin',body=>destinations.checkOrigin(body))
    action('evidence',()=>evidence.report())
    action('change',async({op,data,id,confirm,key,code},res)=>{
      check(actions.includes(op)&&confirm===true&&data&&typeof data==='object'&&!Array.isArray(data)&&typeof id==='string'&&/^[0-9a-f-]{36}$/.test(id),'Review the action first')
      auth.requireProof({key,code})
      const token=credential(),capability='community.'+op,input={fingerprint:digest(data)}
      const principal={...actor,grantId:token,scopes:['community:'+op]}
      const binding=approvalBinding(principal,capability,input,id)
      grants.set(token,{op,input,data,id,capability,principal,binding,approved:false,sid:res.locals.sid,until:Date.now()+30000})
      try{
        const out=await runtime.invoke({credential:token,approval:token,idempotencyKey:id,capability,input})
        // Recheck stale approvals without bypassing successful idempotent replays.
        if(!out.ok&&op==='origin'&&out.error!=='rate_limited')destinations.checkOrigin(data)
        check(out.ok,out.error==='rate_limited'?'Rate limit reached. Wait a minute.':'Check the current state, required values and limits before submitting a new request.')
        return out.result
      }finally{grants.delete(token)}
    })
  }
  return {install}
}
