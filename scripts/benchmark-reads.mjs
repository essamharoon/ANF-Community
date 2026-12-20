// Isolated loopback test. No production credentials, network upstream or real traffic.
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
  reader:async()=>({title:'Guide'})})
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
  const agent=await admin('agent',{name:'Benchmark',ids:['docs.browse'],days:1})
  // Keep the quota check inside a single fixed minute.
  const remaining=60000-Date.now()%60000
  if(remaining<15000)await new Promise(resolve=>setTimeout(resolve,remaining+100))
  const minute=Math.floor(Date.now()/60000)
  const times=[]
  for(let i=1;i<=91;i++){
    const start=performance.now()
    const res=await fetch(host+'/v1/invoke',{method:'POST',headers:{Authorization:'Bearer '+agent.key,'Content-Type':'application/json'},
      body:JSON.stringify({capability:'docs.browse',input:{}})})
    const data=await res.json()
    assert.equal(Math.floor(Date.now()/60000),minute,'Minute changed. Run again.')
    if(i===91){
      assert.equal(res.status,429)
      assert.equal(data.error,'rate_limited')
    }else{
      assert.equal(res.status,200)
      assert.equal(data.result.rows[0].title,'Guide')
      times.push(performance.now()-start)
    }
  }
  times.sort((a,b)=>a-b)
  console.log({reads:times.length,nextStatus:429,p95ms:times[Math.ceil(times.length*.95)-1].toFixed(2)})
}finally{
  server.closeAllConnections()
  server.close()
  consoleAppUnderTest.close()
  rmSync(dir,{recursive:true,force:true})
}
