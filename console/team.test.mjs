import test from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {consoleApp} from './server.mjs'

const key=()=>randomBytes(32).toString('hex')
const digest=k=>createHash('sha256').update(k).digest('hex')
test('separate organizations, viewer, draft editor, owner review and session revocation',async t=>{
  const editor=key(),viewer=key(),owner=key()
  async function workspace(name,team){
    const dir=mkdtempSync(tmpdir()+'/anf-team-'),origin='https://'+name+'.example.org'
    const instance=consoleApp({origin,dir,reader:async()=>[{title:'كتاب',author:'Sample',private:'unapproved-field'}],owner:digest(owner),opsEnv:{ANF_CARD_TEAM:JSON.stringify(team)}})
    const server=instance.app.listen(0,'127.0.0.1')
    await once(server,'listening')
    t.after(()=>{server.closeAllConnections();server.close();instance.close();rmSync(dir,{force:true,recursive:true})})
    const host='http://127.0.0.1:'+server.address().port
    const admin=async (path,body={},cookie='',expected=200)=>{
      const r=await fetch('http://127.0.0.1:'+server.address().port+'/admin/'+path,{method:'POST',headers:{origin,cookie,'content-type':'application/json'},body:JSON.stringify(body)})
      assert.equal(r.status,expected,path)
      return r.headers.get('set-cookie')?.split(';')[0]||r.json()
    }
    admin.invoke=credential=>fetch(host+'/v1/invoke',{method:'POST',headers:{authorization:'Bearer '+credential,'content-type':'application/json'},
      body:JSON.stringify({capability:'books.browse',input:{}})})
    return admin
  }
  const a=await workspace('library',[{id:'designer',role:'editor',digest:digest(editor)},{id:'qa',role:'viewer',digest:digest(viewer)}])
  const b=await workspace('rail',[])
  const e=await a('login',{key:editor}),v=await a('login',{key:viewer}),o=await a('login',{key:owner})
  await b('state',{},e,401)
  await b('login',{key:editor},'',401)
  assert.deepEqual(await a('state',{},e),{member:{id:'designer',role:'editor'}})
  for(const name of ['agent','rotate','audit','readiness','import','change','release','alerts'])await a(name,{},e,403)
  const scratch=(await a('cards',{},e)).scratch
  const fresh=await a('card',{id:scratch.id,op:'create',revision:0,title:'Provider heading'},e)
  const first=fresh.variants[0]
  const heading={type:'heading',key:'',text:'Welcome',span:2,align:'start'}
  await a('card',{id:scratch.id,op:'save',variant:first.id,revision:fresh.revision,design:{...first.design,blocks:[heading]}},e)
  await a('card',{id:scratch.id,op:'publish',variant:first.id,revision:2,design:first.design},o,400)
  const {id}=await a('import',{spec:{openapi:'3.1.0',paths:{'/books':{get:{}}}}},o)
  await a('propose',{id,service:'books',base:'https://api.example.org',confirm:true,ops:[
    {name:'browse',path:'/books',label:'Browse',root:'',columns:['title','author'],layout:'cards',color:'#09694d'}]},o)
  const request=(await a('state',{},o)).requests[0]
  await a('review',{id:request.id,pin:request.pin,approve:true},o)
  const card=(await a('cards',{},v)).cards[0]
  const draft={id:card.id,revision:0,op:'save',design:{...card.defaults,title:'My library'}}
  await a('card',draft,v,403)
  const saved=await a('card',draft,e)
  assert.equal(saved.draft.title,'My library')
  assert.notEqual(saved.published.design.title,'My library')
  const publish={...draft,revision:1,op:'publish'}
  await a('card',publish,e,403)
  assert.equal((await a('card',publish,o)).published.design.title,'My library')
  const linked=await a('card',{id:card.id,op:'create',title:'Independent book card',template:first.id,revision:2},e)
  assert.deepEqual(linked.variants[0].design.blocks,[heading])
  assert.equal(linked.published.design.title,'My library')
  assert.equal(linked.variants[0].design.fields.length,2)
  const agent=await a('agent',{name:'Library pilot',ids:['books.browse'],days:1},o)
  const response=await a.invoke(agent.key)
  assert.equal(response.status,200)
  const payload=await response.json()
  assert.equal(payload.result.rows[0].title,'كتاب')
  assert.ok(!JSON.stringify(payload).includes('unapproved-field'))
  assert.equal((await b.invoke(agent.key)).status,401)
  await a('revoke',{id:agent.id},o)
  assert.equal((await a.invoke(agent.key)).status,401)
  await a('endothers',{},o)
  await a('cards',{},e,401)
  await a('cards',{},v,401)
})
