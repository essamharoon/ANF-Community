// Isolated loopback test. No production credentials, network upstream or real traffic.
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {consoleApp} from '../console/server.mjs'

const origin='https://console.example.org'
const dir=mkdtempSync(tmpdir()+'/anf-reads-')
const key=randomBytes(32).toString('hex')
const consoleAppUnderTest=consoleApp({dir,origin,owner:createHash('sha256').update(key).digest('hex'),
  opsEnv:{ANF_READ_CAPACITY:process.env.ANF_READ_CAPACITY},proxy:true,protectedOwner:false,
  reader:async()=>{await delay(40);return Array.from({length:12},(_,i)=>({title:'Guide '+i+' · '+'x'.repeat(150)}))}})
const server=consoleAppUnderTest.app.listen(0,'127.0.0.1')
try {
  await once(server,'listening')
  const host='http://127.0.0.1:'+server.address().port
  let cookie=''
  async function admin(name,body={}) {
    const res=await fetch(host+'/admin/'+name,{method:'POST',headers:{origin,cookie,'Content-Type':'application/json'},body:JSON.stringify(body)})
    assert.equal(res.status,200,name)
    if(name==='login') cookie=res.headers.get('set-cookie').split(';')[0]
    return res.json()
  }
  await admin('login',{key})
  const {id}=await admin('import',{spec:{openapi:'3.1.0',paths:{'/items':{get:{}}}}})
  await admin('propose',{id,service:'docs',base:'https://api.example.org',confirm:true,ops:[
    {name:'browse',path:'/items',label:'Browse',root:'',columns:['title'],layout:'cards',color:'#09694d'}]})
  const request=(await admin('state')).requests[0]
  await admin('review',{id:request.id,pin:request.pin,approve:true})
  const agents=[]
  for(let i=0;i<8;i++)agents.push((await admin('agent',{name:'Load fixture '+i,ids:['docs.browse'],days:1})).key)
  const [rate=25,burst=100,duration=120]=process.argv.slice(2).map(Number)
  assert.ok([rate,burst,duration].every(v=>Number.isSafeInteger(v)&&v>0)&&rate<=500&&burst<=1000&&duration<=900)
  const report=[]
  let reads=0
  const quantile=(a,p)=>a.length?Number(a.sort((x,y)=>x-y)[Math.ceil(p*a.length)-1].toFixed(2)):null
  async function phase(mode,rps,seconds,allReads=false){
    const times=[],queue=[],statuses={},pending=new Set()
    let peak=0
    const start=performance.now()
    async function issue(i,target){
      const read=allReads||i%5===0
      const headers={'x-forwarded-for':'192.0.2.'+(i%32+1)}
      const begin=performance.now()
      queue.push(Math.max(0,begin-target))
      let status='failure'
      try{
        const request=read?{method:'POST',headers:{...headers,authorization:'Bearer '+agents[reads++%8],'content-type':'application/json'},
          body:JSON.stringify({capability:'docs.browse',input:{}})}:{headers}
        const path=read?'/v1/invoke':i%2?'/.well-known/anf.json':'/.well-known/oauth-authorization-server'
        const response=await fetch(host+path,{...request,signal:AbortSignal.timeout(5000)})
        const body=await response.json()
        if(response.status===200){
          if(read)assert.equal(body.result.rows.length,12)
          else assert.ok(body.issuer===origin||body.search===origin+'/registry/v1/search')
          times.push(performance.now()-target)
        }
        status=response.status
      }catch{status='invalid-or-timeout'}
      const k=(read?'read':'metadata')+'-'+status
      statuses[k]=(statuses[k]||0)+1
    }
    for(let i=0;i<rps*seconds;i++){
      const target=start+i*1000/rps
      if(target>performance.now())await delay(Math.max(0,target-performance.now()))
      if(pending.size>=128)await Promise.race(pending)
      const work=issue(i,target).finally(()=>pending.delete(work))
      pending.add(work)
      peak=Math.max(peak,pending.size)
    }
    await Promise.all(pending)
    const row={mode,rps,seconds,statuses,peak,p95ms:quantile(times,.95),p99ms:quantile(times,.99),scheduleDelayP99ms:quantile(queue,.99)}
    console.log(JSON.stringify(row))
    report.push(row)
    if(Object.keys(statuses).some(k=>!k.endsWith('-200')&&!k.endsWith('-429')))throw Error('Unexpected response')
  }
  await phase('steady',rate,duration)
  await phase('burst',burst,5)
  await phase('reads',burst,5,true)
  if(report.some(r=>Object.keys(r.statuses).some(k=>k.endsWith('-429'))))console.log('Throttling observed. Offered load exceeded admitted capacity.')
}finally{
  server.closeAllConnections()
  server.close()
  await consoleAppUnderTest.settle()
  consoleAppUnderTest.close()
  rmSync(dir,{recursive:true,force:true})
}
