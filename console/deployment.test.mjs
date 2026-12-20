import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {options,latest,compare,resolveRelease} from './github.mjs'
import {listener,updater} from '../scripts/updater.mjs'

const from='a'.repeat(40),to='b'.repeat(40)
const env={ANF_COOLIFY_APP_UUID:'app00001',ANF_COOLIFY_ORIGIN:'https://coolify.example.org',
  ANF_CONSOLE_ORIGIN:'https://console.example.org',ANF_GATEWAY_ORIGIN:'https://gateway.example.org',
  ANF_COOLIFY_TOKEN:'private-token'}
const request={mode:'update',version:'1.0.0-rc.4',from,to:'1.0.0'}
function release(tag_name,extra={}){return {tag_name,published_at:'2026-01-01',...extra}}
test('release channels, numeric order, invalid configuration and incompatible tags',async()=>{
  assert.deepEqual(options({}),{channel:'stable',interval:'24h',automatic:true})
  assert.throws(()=>options({ANF_UPDATE_INTERVAL:'0h'}))
  assert.ok(compare('1.0.0','1.0.0-rc.55')>0)
  const github=async url=>Response.json(url.includes('/releases?')?[
    release('v1.2.0'),release('v1.10.0'),release('v1.12.0-rc.10',{prerelease:true}),
    release('v1.12.0-rc.2'),release('v2.0.0',{draft:true}),release('v2.1.0',{prerelease:true,draft:true}),
    release('v3.0.0/path'),release('v2.0.0',{published_at:null})]:{sha:to})
  assert.equal(await latest('stable',github),'1.10.0')
  assert.equal(await latest('preview',github),'1.12.0-rc.10')
  await assert.rejects(resolveRelease('1.10.0','stable',github),/Incompatible/)
})
function fixture(t){
  const dir=mkdtempSync(tmpdir()+'/anf-update-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const data={time:1000,pin:'HEAD',commit:from,gateway:from,location:'/docker-compose.synced.yaml',
    history:{commit:from,status:'finished'},writes:[]}
  async function fake(url,init){
    assert.equal(init.redirect,'error')
    const u=new URL(url)
    if(u.origin===env.ANF_COOLIFY_ORIGIN){
      assert.equal(init.headers.Authorization,'Bearer '+env.ANF_COOLIFY_TOKEN)
      if(u.pathname.includes('/deployments/'))return Response.json({deployments:[data.history]})
      assert.equal(u.pathname,'/api/v1/applications/app00001')
      if(init.method==='PATCH'){
        const body=JSON.parse(init.body)
        assert.deepEqual(body,{instant_deploy:true,git_commit_sha:body.git_commit_sha})
        data.writes.push(data.pin=body.git_commit_sha)
        data.history={commit:data.pin,status:'in_progress'}
      }
      return Response.json({git_repository:'https://github.com/essamharoon/ANF-Community.git',git_branch:'main',
        git_commit_sha:data.pin,build_pack:'dockercompose',uuid:'app00001',docker_compose_location:data.location})
    }
    assert.equal(init.headers?.Authorization,undefined)
    if(u.origin==='https://api.github.com'){
      if(u.pathname.endsWith('/releases'))return Response.json([release('v1.0.0')])
      if(u.pathname.endsWith('/commits/v1.0.0'))return Response.json({sha:to})
      assert.equal(u.searchParams.get('ref'),to)
      return Response.json({version:'1.0.0',deploymentProtocol:1})
    }
    const service=u.hostname.split('.')[0]
    const commit=service==='console'?data.commit:data.gateway
    return Response.json({ok:true,service,commit,version:commit===from?request.version:'1.0.0'})
  }
  data.start=()=>updater(env,dir+'/deployment.json',fake,()=>data.time)
  return data
}
test('pin the combined resource once, survive restart and roll back only to the verified prior build',async t=>{
  const f=fixture(t)
  let c=f.start()
  await c.deploy(request)
  await assert.rejects(c.deploy(request))
  c=f.start()
  await c.tick()
  assert.equal((await c.status()).active,true)
  f.history.status='finished'
  f.commit=f.gateway=to
  await c.tick()
  assert.equal((await c.status()).previous.commit,from)
  const undo={mode:'rollback',version:'1.0.0',from:to,to:from}
  await assert.rejects(c.deploy({...undo,to:'c'.repeat(40)}))
  await c.deploy(undo)
  f.history.status='finished'
  f.commit=f.gateway=from
  await c.tick()
  assert.equal((await c.status()).phase,'rolled back')
  assert.deepEqual(f.writes,[to,from])
})
test('a mismatched gateway triggers a single recovery and a failed rollback stops',async t=>{
  const f=fixture(t),c=f.start()
  await c.deploy(request)
  f.history.status='finished'
  f.commit=to
  await c.tick()
  assert.equal(f.writes.length,1)
  f.time+=181000
  await c.tick()
  assert.deepEqual(f.writes,[to,from])
  f.history.status='failed'
  await c.tick()
  await c.tick()
  assert.equal((await c.status()).phase,'rollback failed')
  assert.equal(f.writes.length,2)
})
test('reject stale, busy, wrong resource and unauthorized requests before any deployment',async t=>{
  const f=fixture(t),c=f.start()
  await assert.rejects(c.deploy({...request,to:'2.0.0'}))
  await assert.rejects(c.deploy({...request,from:to}))
  f.history.status='queued'
  await assert.rejects(c.deploy(request))
  f.history.status='finished'
  f.location='/docker-compose.yaml'
  await assert.rejects(c.deploy(request))
  const key='k'.repeat(64),server=listener(c,key).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const host='http://127.0.0.1:'+server.address().port
  assert.equal((await fetch(host+'/deploy',{method:'POST'})).status,401)
  const status=await fetch(host+'/status',{method:'POST',headers:{authorization:'Bearer '+key}})
  assert.equal(status.status,200)
  assert.ok(!(await status.text()).includes(env.ANF_COOLIFY_TOKEN))
  assert.equal(f.writes.length,0)
})
