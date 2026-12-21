import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtempSync,rmSync,readFileSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {consoleApp} from './server.mjs'
import {flowOperation} from './flow-schema.mjs'
import {DatabaseSync} from 'node:sqlite'
const key='fixture-owner',origin='https://console.anf.eh4.me',secret='secret-for-business-api'
const spec={openapi:'3.1.0',info:{title:'Support'},servers:[{url:'https://api.example.org/v1'}],
  components:{securitySchemes:{desk:{type:'http',scheme:'bearer'}}},security:[{desk:[]}],
  paths:{
    '/accounts/{code}':{get:{parameters:[{name:'code',in:'path',required:true,schema:{type:'string'}}]}},
    '/requests':{post:{requestBody:{content:{'application/json':{schema:{type:'object',properties:{
      accountId:{type:'integer'},priority:{type:'string',enum:['low','high']},count:{type:'integer',minimum:1,maximum:5},urgent:{type:'boolean'}
    },required:['accountId','priority','count','urgent']}}}}}}
  }}
const form=name=>({name,from:'form',label:name})
const read={path:'/accounts/{code}',method:'GET',label:'Account',bindings:[form('code')],root:'',columns:['id','name']}
const write={path:'/requests',method:'POST',label:'Open request',bindings:[
 {name:'accountId',from:0,column:'id'},form('priority'),form('count'),form('urgent')],root:'',columns:['number']}
const input={s1_code:'a12',s2_priority:'high',s2_count:'2',s2_urgent:'false'}
async function setup(t,options={}){
 const dir=mkdtempSync(tmpdir()+'/anf-flows-')
 let c,server,host,cookie=''
 const calls=[]
 async function start(){
   c=consoleApp({dir,ops:options.ops,owner:createHash('sha256').update(key).digest('hex'),sender:async(url,req)=>{
     assert.ok(req.active())
     calls.push({url:url.href,...req})
     if(options.noContent)return {status:204}
     if(req.method==='POST'){
       if(options.outage)throw Error('Upstream failure')
       return {number:'T-101',internal:'hidden'}
     }
     if(options.echo)return {id:42,name:req.headers.Authorization}
     if(options.many)return [{id:42},{id:43}]
     return {id:42,name:'A',internal:'hidden'}
   }})
   if(options.ops)await c.maintain()
   server=c.app.listen(0,'127.0.0.1')
   await once(server,'listening')
   host='http://127.0.0.1:'+server.address().port
 }
 function stop(){server.closeAllConnections();server.close();c.close()}
 await start()
 t.after(()=>{stop();rmSync(dir,{recursive:true,force:true})})
 async function post(name,data={},status=200,session=cookie){
   const r=await fetch(host+'/admin/'+name,{method:'POST',headers:{origin,cookie:session,'Content-Type':'application/json'},body:JSON.stringify(data)})
   const out=await r.json()
   assert.equal(r.status,status,name+': '+(out.error||''))
   assert.doesNotMatch(JSON.stringify(out),/secret-for-business-api|hidden/)
   if(name==='login')return r.headers.get('set-cookie').split(';')[0]
   return out
 }
 cookie=await post('login',{key})
 const api=async(auth,path,body)=>fetch(host+'/v1/'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
 const draft=(await post('import',{spec:options.spec||spec})).id
 const pin=async()=>(await post('flows')).pin
 const save=async(extra={},status=200)=>post('saveflow',{pin:await pin(),draft,steps:[read,write],title:'Support',base:spec.servers[0].url,secret,key,confirm:true,...extra},status)
 return {dir,post,pin,save,api,calls,draft,maintain:()=>c.maintain(),async restart(){stop();await start()}}
}

test('Workflow validation fails closed for unsupported security, paths, unapproved fields and unsafe step order',async t=>{
 const {post,save,draft,calls}=await setup(t)
 const rows=await post('spec',{id:draft})
 assert.ok(rows.every(r=>r.flow&&!r.args))
 for(const patch of [{share:true},{base:'https://localhost'},{key:'wrong'},{secret:''},{steps:[write,read]},{steps:[read,{...write,bindings:[]}]},
  {steps:[{...read,columns:['token']},write]},{steps:[{...read,columns:['name']},write]}])await save(patch,400)
 assert.equal(calls.length,0)
 for(const security of [[],[{bad:[]}],[{desk:[],bad:[]}]])assert.equal(flowOperation({...spec,security},write),undefined)
 assert.equal(flowOperation({...spec,components:{securitySchemes:{desk:{type:'apiKey',in:'query',name:'secret'}}}},read),undefined)
})
test('One-use confirmation, exact POST values, isolation from agents and durable idempotency',async t=>{
 const {post,save,api,calls,dir,restart}=await setup(t)
 const {id}=await save()
 const cap='flow-'+id+'.commit'
 await post('agent',{name:'agent',days:1,ids:[cap]},400)
 await post('agent',{name:'agent',days:1,ids:['flow-'+id+'.run']},400)
 assert.equal((await post('run',{capability:cap,input:{}})).ok,false)
 for(const patch of [{s2_urgent:'0'},{s2_count:'6'},{s2_priority:'elevated'},{s1_code:'..'}])
   assert.equal((await post('startflow',{id,input:{...input,...patch}})).ok,false)
 assert.equal(calls.length,0)
 const start=()=>post('startflow',{id,input})
 const old=(await start()).review
 await post('cancelflow',{id:old.id})
 await post('commitflow',{id:old.id,key,confirm:true},400)
 const {review,results}=await start()
 assert.deepEqual(results[0].rows,[{id:42,name:'A'}])
 assert.equal(review.url,'https://api.example.org/v1/requests')
 assert.deepEqual(review.body,{accountId:42,priority:'high',count:2,urgent:false})
 assert.equal(calls[0].headers.Authorization,'Bearer '+secret)
 assert.equal(calls.filter(x=>x.method==='POST').length,0)
 const confirm={id:review.id,key,confirm:true}
 await post('commitflow',confirm,400,await post('login',{key}))
 await post('commitflow',{...confirm,body:{}},400)
 await post('commitflow',{...confirm,key:'bad'},400)
 const result=await post('commitflow',confirm)
 assert.equal(result.ok,true,result.error)
 assert.equal(result.result.rows[0].number,'T-101')
 assert.deepEqual(calls.at(-1).body,review.body)
 assert.equal(calls.at(-1).headers['Idempotency-Key'],review.id)
 await post('commitflow',confirm,400)
 await restart()
 await post('commitflow',confirm,400)
 assert.equal(calls.filter(x=>x.method==='POST').length,1)
 const db=new DatabaseSync(dir+'/admin.db')
 assert.deepEqual(db.prepare('SELECT status FROM flow_claims').all().map(a=>a.status),['done'])
 db.close()
 for(const file of readdirSync(dir))assert.equal(readFileSync(dir+'/'+file).includes(secret),false)
 assert.equal((await api('unknown','tools/openai')).status,401)
})
test('Scoped X-API-Key reads persist, rotate and remove prior grants, without leaking backend credentials',async t=>{
 const apiSpec=structuredClone(spec)
 apiSpec.components.securitySchemes.desk={type:'apiKey',in:'header',name:'X-API-Key'}
 const {post,pin,save,api,calls,restart,draft}=await setup(t,{spec:apiSpec})
 const {id}=await save({steps:[read],share:true})
 const capability='flow-'+id+'.run'
 const {key:agent}=await post('agent',{name:'desk',days:1,ids:[capability]})
 await restart()
 const tools=await (await api(agent,'tools/openai')).json()
 assert.deepEqual(tools.bindings.map(b=>b.capability),[capability])
 assert.doesNotMatch(JSON.stringify(tools),/secret-for-business-api/)
 const request={capability,input:{s1_code:'a12'}}
 const output=await (await api(agent,'invoke',request)).json()
 assert.deepEqual(output.result.rows,[{id:42,name:'A'}])
 assert.equal(calls[0].headers['X-API-Key'],secret)
 await post('remove',{id:draft},400)
 const next=await post('rotateflow',{pin:await pin(),id,secret:'next-credential',key})
 assert.equal((await api(agent,'invoke',request)).status,401)
 await post('startflow',{id:next.id,input:request.input})
 assert.equal(calls.at(-1).headers['X-API-Key'],'next-credential')
 await post('deleteflow',{id:next.id,key,pin:await pin()})
 await post('remove',{id:draft})
 assert.equal((await post('flows')).plans.length,0)
})
test('Ambiguous read results and interrupted writes never cause automatic resubmission',async t=>{
 const opts={many:true,outage:true}
 const {post,save,calls}=await setup(t,opts)
 const {id}=await save()
 assert.equal((await post('startflow',{id,input})).ok,false)
 opts.many=false
 const {review}=await post('startflow',{id,input})
 const body={key,id:review.id,confirm:true}
 assert.equal((await post('commitflow',body)).error,'outcome_uncertain')
 await post('commitflow',body,400)
 assert.equal(calls.filter(x=>x.method==='POST').length,1)
})
test('Expired reviews, workflow deletion and echoed upstream secrets fail closed',async t=>{
 const options={echo:true}
 const {save,post,pin,calls}=await setup(t,options)
 const {id}=await save()
 const start=()=>post('startflow',{id,input})
 assert.equal((await start()).ok,false)
 options.echo=false
 const first=(await start()).review
 const now=Date.now()
 const clock=t.mock.method(Date,'now',()=>now+301000)
 await post('commitflow',{id:first.id,key,confirm:true},400)
 clock.mock.restore()
 const second=(await start()).review
 await post('deleteflow',{id,pin:await pin(),key})
 await post('commitflow',{id:second.id,key,confirm:true},400)
 assert.equal(calls.filter(c=>c.method==='POST').length,0)
})
test('Shared multi-step read returns only the final selection and survives separate public app publication',async t=>{
 const {save,post,restart,calls,api}=await setup(t)
 const second={...read,label:'Resolve',bindings:[{name:'code',from:0,column:'id'}],columns:['name']}
 const {id}=await save({steps:[read,second],share:true})
 const capability='flow-'+id+'.run'
 const agent=(await post('agent',{ids:[capability],days:1,name:'directory'})).key
 const {id:other}=await post('import',{spec:{openapi:'3.0.0',paths:{'/public':{get:{}}}}})
 await post('propose',{id:other,confirm:true,base:'https://api.example.org',service:'other',ops:[{
   path:'/public',name:'list',label:'List',root:'',columns:['name'],layout:'table',color:'#09694d'
 }]})
 const {id:review,pin}=(await post('state')).requests[0]
 await post('review',{id:review,pin,approve:true})
 await restart()
 const r=await (await api(agent,'invoke',{capability,input:{s1_code:'ac'}})).json()
 assert.deepEqual(r.result.rows,[{name:'A'}])
 assert.equal(calls.length,2)
 assert.equal(calls[1].url,'https://api.example.org/v1/accounts/42')
 assert.deepEqual((await (await api(agent,'capabilities')).json()).items.map(i=>i.id),[capability])
})

test('Reconcile an interrupted write after restart and link one approved compensation on the same API',async t=>{
 const apiSpec=structuredClone(spec)
 apiSpec.paths['/reversals']=apiSpec.paths['/requests']
 const opts={spec:apiSpec,outage:true}
 const {save,post,restart,calls}=await setup(t,opts)
 const {id}=await save()
 const undo=await save({title:'Reverse request',steps:[read,{...write,path:'/reversals'}]})
 const original=(await post('startflow',{id,input})).review.id
 const commit=id=>post('commitflow',{id,key,confirm:true})
 assert.equal((await commit(original)).error,'outcome_uncertain')
 await restart()
 const states=async()=>(await post('community')).transactions
 assert.equal((await states())[0].status,'uncertain')
 const reversal={id:undo.id,input,compensates:original}
 await post('startflow',reversal,400)
 const reconcile={key,op:'reconcile',data:{id:original,status:'completed',proof:'CASE-301'},confirm:true,id:crypto.randomUUID()}
 await post('change',reconcile)
 await post('change',reconcile,400)
 await post('startflow',{...reversal,id},400)
 opts.outage=false
 const now=Date.now()
 t.mock.method(Date,'now',()=>now+61000)
 const {review}=await post('startflow',reversal)
 assert.equal(review.compensates,original)
 assert.equal((await commit(review.id)).ok,true)
 await post('startflow',reversal,400)
 const rows=await states()
 assert.equal(rows.find(r=>r.id===original).status,'compensated')
 assert.equal(rows.find(r=>r.id===original).proof,'CASE-301')
 assert.equal(rows.find(r=>r.parent===original).status,'completed')
 assert.equal(calls.filter(x=>x.method==='POST').length,2)
})

test('Missing recovery material stops an approved external submission before transmission',async t=>{
 const opts={}
 const {dir,save,restart,post,calls}=await setup(t,opts)
 const {id}=await save()
 opts.ops={key:dir+'/backup.key',folder:dir+'/snapshots'}
 await restart()
 const review=(await post('startflow',{id,input})).review
 rmSync(opts.ops.key)
 const failure=await post('commitflow',{id:review.id,key,confirm:true},400)
 assert.match(failure.error,/backup integrity/)
 assert.equal(calls.filter(r=>r.method==='POST').length,0)
 assert.equal((await post('readiness')).ready,false)
})

for(const method of ['DELETE','POST'])test('Bodyless '+method+' requires exact review and one-time proof',async t=>{
 const paths={'/apps/{id}':{parameters:[{in:'path',name:'id',required:true,schema:{type:'string'}}],
   delete:{responses:{'204':{description:'Deleted'}}},post:{responses:{'204':{description:'Done'}}}}}
 const {calls,save,post}=await setup(t,{spec:{...spec,paths},noContent:true})
   const step={method,path:'/apps/{id}',bindings:[form('id')],columns:['status'],root:'',label:'Test'}
   const {id}=await save({steps:[step]})
   const {review}=await post('startflow',{id,input:{s1_id:'ABC'}})
   assert.equal(review.method,method)
   assert.equal(review.url,'https://api.example.org/v1/apps/ABC')
   assert.equal(review.body,null)
   const n=calls.length
   await post('commitflow',{id:review.id,confirm:true,key,method:'GET'},400)
   assert.equal(calls.length,n)
   const outcome=await post('commitflow',{id:review.id,confirm:true,key})
   assert.equal(outcome.ok,true,method+JSON.stringify(outcome))
   assert.equal(calls.at(-1).method,method)
   assert.equal(calls.at(-1).body,undefined)
   assert.equal(calls.at(-1).headers.Authorization,'Bearer '+secret)
   assert.equal(calls.length,n+1)
})

test('Writes without upstream authentication remain unsupported',()=>{
 for(const method of ['DELETE','PUT','POST']){
   const path='/x'
   assert.equal(flowOperation({paths:{[path]:{[method.toLowerCase()]:{}}}},{method,path}),undefined)
 }
})
