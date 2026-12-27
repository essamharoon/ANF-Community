import {mountCards} from './card-studio.js'
import {mountAssistant} from './assistant.js'
import {mountDirectory} from './directory.js'
import {mountModules,sections} from './modules.js'
import {mountFlows} from './workflows.js'
import {editor} from './builder.js'
import {configure,display,example,mapping,progress} from './studio.js'
const $=s=>document.querySelector(s)
const root=$('#root'), modal=$('#modal')
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const icons={
 assistant:'M12 3v4m0 10v4M3 12h4m10 0h4M12 7l5 5-5 5-5-5z',
 registry:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M2 12h20M12 2c-6 6-6 14 0 20 6-6 6-14 0-20',
 readiness:'M12 2 3 6v6c0 5 5 8 9 10 4-2 9-5 9-10V6z M8 12l3 3 5-6',
 modules:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 17h7m-3.5-3.5v7',
 workflows:'M3 3h6v6H3z M15 15h6v6h-6z M9 6h5a4 4 0 0 1 4 4v5 M15 12l3 3 3-3',
 models:'M2 12h20M12 2v20M5 5l14 14M19 5 5 19',
 overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 applications:'m12 3 10 5-10 5L2 8z M2 12l10 5 10-5 M2 16l10 5 10-5',
 importer:'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
 capabilities:'m8 5-6 7 6 7m8-14 6 7-6 7m-3-16-2 18',
 agents:'M4 7h16v13H4z M12 7V3m-2 0h4M8 12v2m8-2v2m-6 3h4M2 11v5m20-5v5',
 approvals:'m12 2 9 4v5q0 7-9 11-9-4-9-11V6z M8 12l3 3 5-6',
 playground:'M6 3v18l15-9z',
 cards:'M3 3h18v18H3zM3 9h18M11 9v12',
 audit:'M3 12a9 9 0 1 0 3-7L3 8m0-5v5h5m4-1v6l4 2',
 logout:'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
 arrow:'M4 12h16m-6-6 6 6-6 6',next:'m9 6 6 6-6 6',
 refresh:'M4 10a8 8 0 0 1 14-4l2 3m0-6v6h-6m6 5a8 8 0 0 1-14 4l-2-3m0 6v-6h6',
 pulse:'M2 12h5l4-9 4 18 3-9h4',menu:'M3 6h18M3 12h18M3 18h18',
 close:'m5 5 14 14M5 19 19 5',plus:'M4 12h16M12 4v16',
 key:'M14 14a6 6 0 1 0-4-4l-8 8v4h4v-3h3l5-5 M16 8h.01',
 settings:'M5 4v16M12 4v16M19 4v16M2 9h6m1 7h6m1-9h6',
 check:'m4 12 5 5L20 6',out:'M6 18 18 6M7 6h11v11',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v6l3 2'
}
const icon=(k,n=18)=>`<svg aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[k]}"/></svg>`
const badge=(s,c='')=>`<span class="badge ${c}">${c==='good'?'<i class="dot"></i>':''}${esc(s)}</span>`
const brand='<div class="brand"><img src="/mark.svg" alt="">ANF <span>Admin console</span></div>'
const mesh=`<svg class="mesh" aria-hidden="true" viewBox="0 0 720 390" preserveAspectRatio="xMidYMid slice" fill="none">
<defs><linearGradient id="m"><stop stop-color="#81f3bb" stop-opacity=".04"/><stop offset=".45" stop-color="#9cffc4"/><stop offset="1" stop-color="#5cc7a6" stop-opacity=".5"/></linearGradient><pattern id="dots" width="17" height="17" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1" fill="#a0ffd4" opacity=".22"/></pattern></defs>
<rect width="100%" height="100%" fill="url(#dots)"/>${Array.from({length:54},(_,i)=>`<path d="M -30 ${220+i*2.6} C 180 ${490-i*7}, 250 ${-185+i*8}, 418 ${110+i*3} S 620 ${460-i*7}, 782 ${46+i*4}" stroke="url(#m)" stroke-width=".86"/>`).join('')}</svg>`
const tabs={overview:'Overview',assistant:'AI Connect',modules:'Modules',registry:'Service registry',applications:'Applications',importer:'API importer',workflows:'Workflows',capabilities:'Capabilities',agents:'AI agents',approvals:'Approvals',playground:'Playground',cards:'Card Studio',models:'AI tools',audit:'Audit log',readiness:'Readiness',settings:'Settings'}
let workflowChoice
let state,page,timeout,epoch=0,chosen='',draftQuery='*'
const when=d=>new Date(d).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Riyadh'})
function toast(s){let el=$('#toast');el.textContent=s;el.className='on';clearTimeout(timeout);timeout=setTimeout(()=>el.className='',4500)}
async function api(path,body={}){
  const res=await fetch('/admin/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const data=await res.json()
  if(res.status===401&&path!=='login'){login();throw Error('Please sign in')}
  if(!res.ok)throw Error(data.error||'Request failed')
  return data
}
function login(){
  ++epoch;state=null;modal.close()
  root.innerHTML=`<div class="login"><section class="art">${brand}<h1>Agent Native<br><span>Framework</span></h1>${mesh}<div class="over">Applications &nbsp; / &nbsp; Agents &nbsp; / &nbsp; Permissions</div></section>
  <div class="signin"><form id="login" class="stack"><div>${badge('Community workspace')}</div><div class="stack tight"><h1>Sign in to ANF</h1><p>Manage applications, review access and test agent capabilities.</p></div>
  <label>Console access key<input name="key" required type="password" autocomplete="current-password" placeholder="Enter your access key"></label>
  <small>New Coolify install? Copy <code>SERVICE_PASSWORD_64_ANFCONSOLE</code> from Environment Variables or run <code>anf-key</code> in the console terminal.</small>
  <label>Authenticator or recovery code <small>Leave blank until you enable two-step verification.</small><input name="code" maxlength="64" autocomplete="one-time-code" placeholder="Optional"></label>
  <button class="primary">Sign in ${icon('arrow')}</button><small id="error" role="alert">Use your administrator key for this workspace.</small></form></div></div>`
}
const go=async target=>{if(location.hash==='#'+target)return render();location.hash=target}
function title(desc,extra=''){return `<div class="apart"><div class="stack tight"><h1>${tabs[page]}</h1><p>${esc(desc)}</p></div>${extra}</div>`}
const button=(id,label,k,cls='',value='')=>`<button data-action="${id}" data-id="${esc(value)}" class="${cls}">${k?icon(k,16):''}${esc(label)}</button>`
const link=(p,label,k='',c='btn')=>`<a class="${c}" href="#${p}">${k?icon(k,16):''}${label}</a>`
const head=(name,right='')=>`<div class="head apart"><h2>${esc(name)}</h2>${right}</div>`
const blank=(h,p,btn='')=>`<div class="empty">${icon(page,28)}<h3>${esc(h)}</h3><p>${esc(p)}</p>${btn}</div>`
const info=(name,text)=>`<div class="grow"><b>${esc(name)}</b><small>${esc(text)}</small></div>`
const actionUrl=(k,desc)=>`<a href="#${k}" class="item"><span class="ico">${icon(k)}</span>${info(tabs[k],desc)}${icon('next',15)}</a>`
const active=a=>!a.revoked&&a.expires>Date.now()
const pending=()=>state.requests.filter(r=>r.status==='Pending')
const fields=(ids,allow,rows=state.routes)=>rows.map(r=>`<label class="item check"><input name="ids" type="checkbox" value="${r.id}" ${ids.includes(r.id)?'checked':''} ${allow.includes(r.id)?'':'disabled'}>${info(r.title,r.id)}${badge(r.scope)}</label>`).join('')
const names=ids=>state.routes.filter(r=>ids.includes(r.id)).map(r=>r.title).join(', ')||'None'
const logRow=r=>{
  const agent=state.agents.find(a=>a.id===r.actor)
  return `<div class="item"><span class="ico">${icon(r.actor==='Owner'?'settings':'pulse',16)}</span>${info(r.action,(agent?.name||r.actor)+' · '+when(r.at)+' AST')}${badge(r.result,['authenticated','success'].includes(r.result)?'good':r.result==='pending'?'amber':'red')}</div>`
}
const sync=()=>button('sync',state.settings.connected?'Sync Revel':'Connect Revel','refresh')
function discoveryForm(first=false){
 return `<section class="discovery ${first?'hero':'panel pad'} stack">
 ${first?mesh:''}<div><div class="over">${first?'Step 1 · Connect your first application':'API discovery'}</div>
 <h2>${first?'Start with your website':'Discover an API'}</h2></div>
 <form id="discover" class="stack">
 <div class="controls"><label>Website or OpenAPI URL<input name="url" type="text" inputmode="url" autocomplete="url" placeholder="https://example.com" maxlength="512" required></label>
 <button class="${first?'mint':'primary'}">Discover API ${icon('arrow',16)}</button></div>
 <small>ANF looks for public API documentation and saves a private draft. Nothing is published.</small>
 <div class="discovery-result" role="status" hidden></div></form>
 <details id="fileFallback"><summary>Upload OpenAPI JSON instead</summary>
 <form id="import" class="stack"><div class="controls"><label>Application name<input name="app" maxlength="70" placeholder="Use the API title"></label><label>OpenAPI JSON · 3.0 or 3.1<input type="file" name="spec" required accept=".json,application/json"></label><button class="primary">Import draft</button></div><small>Choose a file under 3 MB without secrets.</small></form></details>
 </section>`
}
function discoverySummary(d){
 if(!d?.source||state.published.some(a=>a.id===d.id))return ''
 return `<div class="panel pad stack tight"><div class="apart"><h2>${esc(d.title)}</h2>${badge('Private draft')}</div>
 <code>Specification · ${esc(d.source)}</code>
 <code>API base · ${esc(d.base||'Check the documentation and enter the HTTPS base URL below')}</code><b>${d.count} operations · ${d.eligible} public GET candidates · ${d.reviewCount??0} anonymous reviews · ${d.workflowCount} workflow candidates</b>
 ${d.reviewCount===undefined?'<div class="tip">Older draft. Run Discover API again to create a new draft with anonymous review and parameter selection.</div>':''}
 <small>Counts can overlap. Check the API host and security requirements below. Use Workflows for authenticated operations.</small>
 ${state.security.protectedOwner?'<small>Before testing or publication, approve the API origin under <a class="link" target="_blank" rel="noopener" href="#security">Modules → Security</a>. Use the exact HTTPS origin without a path.</small>':''}</div>`
}
function overview(){
  const s=state.settings
  const metrics=[['Applications',state.published.length+(s.connected?1:0),'Connected','applications'],['Capabilities',state.enabled.length,'Published reads','capabilities'],['AI agents',state.agents.filter(active).length,'Active credentials','agents'],['Requests',state.totals.reduce((n,a)=>n+a.n,0),'Last 24 hours','audit']]
  const first=!state.drafts.length&&!state.published.length&&!s.connected
  return (first?discoveryForm(true):title('Agent Native Framework · Workspace activity',link('playground','Open playground','playground','btn primary')))+
  `<div class="metrics">${metrics.map(([name,num,desc,k])=>`<a href="#${k}" class="metric"><div class="apart">${name}<span class="ico">${icon(k)}</span></div><strong>${num}</strong><small>${desc}</small></a>`).join('')}</div>
  ${first?'':`<section class="hero">${mesh}<div class="row"><span class="over">ANF &nbsp;/&nbsp; Community</span></div>
  <h2>${state.enabled.length?'Build with your published tools':'Connect your first application'}</h2>
  <p>Choose the data an agent can read and design how people see it.</p>
  <div class="row">${link('importer','Import an API '+icon('arrow',16),'','btn mint')}${link('cards','Design cards')}${link('models','AI tools')}</div></section>`}
  ${state.revelEnabled?`<div class="panel item">${info('Revel',s.connected?s.count+' matches · '+s.enabled.length+' published reads':'Optional ticketing integration')}${s.connected?link('matches','Explore matches'):sync()}</div>`:''}
  <div class="cols"><div class="panel">${head('Recent activity',link('audit','View log →','','link'))}${state.audit.slice(0,5).map(logRow).join('')}</div>
  <div class="panel">${head('Quick actions')}${actionUrl('importer','Connect an API')}${actionUrl('workflows','Design a form or multi-step action')}${actionUrl('capabilities','Choose what agents can do')}${actionUrl('agents','Issue and revoke access keys')}${actionUrl('approvals',pending().length+' pending reviews')}</div></div>`
}
function applications(){
 const s=state.settings
 return title('Manage your connected services and imported drafts.',link('importer','Import API','plus','btn primary'))+
 `${state.revelEnabled?`<div class="panel">${head('Revel',badge(s.connected?'Connected':'Disconnected',s.connected?'good':''))}
 <div class="pad stack"><div class="row">${info('AFC Asian Cup Saudi Arabia 2027','https://revel-api.eh4.me/api/')}</div>
 ${s.synced?`<p>${s.operations} API operations · ${s.count} matches · Last sync ${when(s.synced)} AST</p>`:''}
 <div class="row">${sync()}${s.synced?button('spec','Review API','importer','','revel'):''}${link('capabilities','Permissions')}${s.connected?button('pause','Disconnect',null,'warn'):''}</div></div></div>`:''}
 ${state.published.map(d=>`<section class="panel">${head(d.title,badge('Published','good'))}<div class="pad stack"><p>${esc(d.base)}</p>${d.ops.map(op=>`<div class="item">${info(op.label,d.service+'.'+op.name)}${button('try','Try in Playground','playground','',d.service+'.'+op.name)}</div>`).join('')}<div class="row">${button('spec','Edit mapping','importer','',d.id)}${button('unpublish','Unpublish',null,'warn',d.id)}</div></div></section>`).join('')}
 <div class="panel">${head('Application drafts',badge(drafts().length))}${drafts().map(d=>`<div class="item">${info(d.title,d.count+' operations · '+d.version)}${button('spec','Configure',null,'',d.id)}${button('remove','Remove',null,'warn',d.id)}</div>`).join('')||blank('No draft applications','Connect a public API or try the sample application.',link('importer','Import API'))}</div>`
}
const drafts=()=>state.drafts.filter(d=>!state.published.some(a=>a.id===d.id))
function importer(){
 const sources=[...state.drafts,...(state.revelEnabled?[{id:'revel',title:'Revel'}]:[])]
 if(!sources.some(d=>d.id===chosen))chosen=sources[0]?.id||''
 const initial=chosen?2:1
 return title('Select a public read or configure an authenticated workflow. Grant access to individual agents after review.')+
 `<div class="stack" id="journey">
 <div id="progress">${progress(initial)}</div>
 <div data-stage="1" class="stack" ${chosen?'hidden':''}>${discoveryForm()}
 <div class="apart"><small>Explore the setup with a sample or resume a saved application.</small>${button('example','Try sample API','plus')}</div>
 ${chosen?'<button class="primary" id="resume">Next · Select operations →</button>':''}</div>
 <div data-stage="2" class="stack" ${chosen?'':'hidden'}>
 <div class="panel pad controls"><label>Application<select id="sel">${sources.map(d=>`<option value="${esc(d.id)}" ${d.id===chosen?'selected':''}>${esc(d.title)}${d.created?' · '+esc(when(d.created)):''}</option>`).join('')}</select></label>
 <button id="startover">← Back to discovery</button></div>
 ${discoverySummary(state.drafts.find(d=>d.id===chosen))}
 <div class="apart"><small>Describe your goal or configure operations manually.</small>${link('assistant','AI Connect','assistant')}${link('workflows','Open workflows','workflows')}</div></div>
 <div id="studio" class="stack"></div>
 <div class="panel" id="operations" data-stage="2" ${chosen?'':'hidden'}><div class="head controls"><label>Filter operations<input id="filter" type="search" placeholder="Path, title or method"></label>${button('export','Export review','out')}</div><div id="ops"></div></div>
 <div id="journeyFoot" class="stack" hidden><p class="warn" role="alert"></p><div class="apart"><button id="back">← Back</button><button id="next" class="primary">Next →</button></div></div></div>`
}
async function showSpec(){
 const version=epoch, id=chosen
 $('#sel').onchange=()=>{chosen=$('#sel').value;render().catch(report)}
 const stage=number=>{
   $('#progress').innerHTML=progress(number)
   for(const item of document.querySelectorAll('#journey [data-stage]'))item.hidden=!item.dataset.stage.split(' ').includes(String(number))
   const heading=$('#progress h2')
   heading.focus({preventScroll:true})
   window.scrollTo(0,0)
 }
 $('#startover').onclick=()=>stage(1)
 $('#resume').onclick=()=>stage(2)
 const rows=await api('spec',{id})
 if(version!==epoch||id!==chosen)return
 const current=state.published.find(a=>a.id===id)
 if(id!=='revel'){
  const studio=$('#studio')
  studio.hidden=false
  configure(studio,state.drafts.find(a=>a.id===id),current,rows,(btn,body)=>busy(btn,async()=>{
    await api('propose',body)
    await go('approvals')
  }),body=>api('testapi',body),stage)
 }
 const data=rows.map(x=>({...x,binding:x.method==='GET'?state.routes.find(r=>r.path===x.path&&(r.app||'revel')===id)?.id||null:null}))
 const fill=()=>{
  const q=$('#filter').value.trim().toLowerCase()
  const found=data.filter(r=>[r.method,r.path,r.title].join(' ').toLowerCase().includes(q))
  const advice={
    'Only GET is supported':'Unsupported operation. Reimport older drafts for new write support. Use authenticated POST, PUT or DELETE with scalar parameters and optional flat JSON.',
    'Requires security review':'Check authentication with the provider. Rediscover older drafts to check for anonymous review.',
    'Custom route or request':'Use a current inline GET without a body, callbacks or server overrides.',
    'Unsupported path':'Use fixed path segments and named placeholders such as {id}.',
    'Check path fields':'Declare each path placeholder as a required scalar parameter.'
  }
  $('#ops').innerHTML=`<div class="item sub">${found.length} of ${data.length} operations · Only reviewed bindings can be published.</div>`+found.map((r,i)=>{
    const detail=r.review||r.reason||advice[r.blocked]||(r.blocked?'Check the parameter definitions and rediscover the updated API.':'')
    const action=r.binding?link('capabilities',r.binding,'','link'):r.args&&id!=='revel'?
      `<button type="button" data-map="${i}">${r.review?'Review anonymous read':'Add operation'}</button>`:r.flow?'':badge(r.blocked||'Disabled')
    const workflow=r.flow&&id!=='revel'&&(!r.args||r.review)?
      `<button type="button" data-workflow="${i}">${r.method==='GET'?'Add authenticated read':'Configure '+r.method}</button>`:''
    const hint=workflow?(r.method==='GET'?'Store the API credential in Workflows and choose fields for scoped agents.':'Owner approval required for every submission.'):detail
    return `<div class="item">${badge(r.method)}${info(r.title,r.path+(hint?' · '+hint:''))}${action}${workflow}</div>`
  }).join('')
  $('#ops').onclick=event=>{
    const wf=event.target.closest('[data-workflow]')
    if(wf){
      const row=found[wf.dataset.workflow]
      workflowChoice={id,path:row.path,method:row.method}
      return go('workflows').catch(report)
    }
    const button=event.target.closest('[data-map]')
    if(button)$('#studio').mapRead(found[button.dataset.map])
  }
 }
 $('#filter').oninput=fill
 $('[data-action=export]').onclick=()=>download('anf-review.json',data)
 fill()
}
function capabilities(){
 const revel=state.routes.filter(r=>!r.app),all=revel.map(r=>r.id)
 return title('Only approved reads can be published to agents.')+`${state.revelEnabled?`<form class="panel" id="permission">${head('Revel permissions',badge('Read only','good'))}
 ${fields(state.settings.enabled,state.settings.connected?all:[],revel)}
 <div class="pad apart"><small>Changes require owner review. Agent keys also have individual limits.</small>${!state.settings.connected?link('applications','Connect first'):pending().length?link('approvals','Review pending change'):`<button class="primary">Request review</button>`}</div></form>`:''}
 ${state.published.map(d=>`<div class="panel">${head(d.title,button('spec','Edit mapping',null,'',d.id))}${state.routes.filter(r=>r.app===d.id).map(r=>`<div class="item">${info(r.title,r.id)}${badge('Published','good')}</div>`).join('')}</div>`).join('')}
 <div class="panel pad stack"><h2>Publish an operation</h2><p>Review public reads in the API importer. Use Workflows for authenticated reads and owner-approved submissions.</p><div class="row">${link('importer','Import API')}${link('models','Preview AI tools')}</div></div>`
}
function chatgptSetup(service){
 const reads=state.published.flatMap(app=>app.ops.map(op=>app.service+'.'+op.name))
 if(!service)reads.push(...state.routes.filter(r=>r.flow).map(r=>r.id))
 const agents=state.agents.filter(a=>active(a)&&a.permissions.some(id=>reads.includes(id)&&(!service||id.startsWith(service+'.'))))
 return `<details class="panel pad" data-chatgpt><summary>Connect to ChatGPT</summary>
 <div class="stack">
 <h3>1 · Choose a private agent</h3>
 <p>Choose published reads or explicitly shared workflows. Create a dedicated agent for only the tools you need. Save it in your password manager when shown.</p>
 ${agents.map(a=>info(a.name,names(a.permissions.filter(id=>reads.includes(id)))+' · expires '+when(a.expires)+' AST')).join('')||'<small>No matching active agent yet. Configure a shared read or proposal in Workflows, then create an agent.</small>'}
 ${service?link('agents','Open AI agents'):button('new','Create agent','plus')}
 <h3>2 · Add a private MCP server in ChatGPT</h3>
 <p>In ChatGPT on the web, open settings for apps or plugins. Enable developer mode if required. Create a private connection with OAuth and automatic client registration. Use this server URL.</p>
 <div class="row"><code style="overflow-wrap:anywhere">${esc(location.origin)}/mcp</code>${button('copyMcp','Copy MCP URL')}</div>
 ${location.protocol!=='https:'?'<small>Deploy to a public HTTPS console before connecting ChatGPT.</small>':''}
 <h3>3 · Review access on ANF</h3>
 <p>Check that the browser returns to ${esc(location.origin)}. Enter your scoped agent key only on that page. Review every listed tool and approve. Keep the console key private. Never paste keys into chat.</p>
 <h3>4 · Verify in a private chat</h3>
 <p>Select your connection and repeat the Playground request with the same inputs. Compare the returned fields. Keep sharing private. Reconnect after a console restart or key replacement. Revoke the agent here to stop access.</p>
 </div></details>`
}
function agents(){
 return title('Give each server-side client its own revocable key.',button('new','Create agent','plus','primary'))+
 `<div class="panel">${head('Registered agents')}${state.agents.map(a=>`<div class="item">${info(a.name,names(a.permissions)+' · '+(a.revoked?'Revoked '+when(a.revoked):'Expires '+when(a.expires))+' AST')}${active(a)?badge('Active','good')+button('testMcp','Test ChatGPT connection',null,'',a.id)+button('revoke','Revoke',null,'warn',a.id):badge(a.revoked?'Revoked':'Expired')}</div>`).join('')||blank('No agents registered','Create a scoped credential to connect your first agent.',button('new','Create agent','plus'))}</div>
 ${chatgptSetup()}
 <div class="panel pad stack"><h2>Connect an agent</h2><p>Run these commands on a trusted server with the key stored in ANF_KEY. The browser console has a separate owner session.</p>
 <pre>curl -H "Authorization: Bearer $ANF_KEY" ${esc(state.gatewayOrigin||location.origin)}/v1/capabilities
curl -H "Authorization: Bearer $ANF_KEY" -H "Content-Type: application/json" -d @request.json ${esc(state.gatewayOrigin||location.origin)}/v1/invoke</pre>
 <small>Create request.json with a capability ID and an input object matching that agent’s discovery response.</small>${link('models','Get AI tool definitions')}</div>`
}
function models(){
 const reads=state.routes.filter(r=>state.enabled.includes(r.id))
 return title('Build a tool definition for an AI application.',link('agents','Manage keys','key'))+
 (!reads.length?`<div class="panel">${blank('No published reads','Publish an operation to generate tool definitions.',link('importer','Connect an app'))}</div>`:
 `<section class="panel stack pad" id="models"><label>Provider format<select id="provider"><option value="openai">OpenAI Responses</option><option value="chat">OpenAI Chat Completions</option><option value="anthropic">Anthropic Claude</option><option value="gemini">Google Gemini</option></select></label>
 <div><h2>Choose reads</h2>${fields([reads[0].id],state.enabled,reads)}</div>
 <small>This preview uses your owner permissions. Exporting a tool grants no access. No model provider is contacted.</small>
 <div class="row"><button id="generate" class="primary">Preview tools</button><button id="saveTools" disabled>Download JSON</button></div>
 <pre hidden id="definitions"></pre></section><div class="panel stack pad"><h2>Use in your app</h2>
 <p>On your server, bind a scoped agent key with bindModelTools. Pass only tools to your model and validate each call with execute. Keep the key private.</p>
 <pre id="discovery"></pre></div>`)
}
function setupModels(){
 const node=$('#models')
 if(!node)return
 const format=$('#provider'),output=$('#definitions'),save=$('#saveTools')
 let revision=0
 node.onchange=()=>{
   revision++;save.disabled=true;output.hidden=true
   $('#discovery').textContent='curl -H "Authorization: Bearer $ANF_KEY" '+(state.gatewayOrigin||location.origin)+'/v1/tools/'+format.value
 }
 node.onchange()
 $('#generate').onclick=ev=>busy(ev.currentTarget,async()=>{
   const version=revision
   const ids=[...node.querySelectorAll('input:checked')].map(el=>el.value)
   const data=await api('tools',{format:format.value,ids})
   if(version!==revision||!node.isConnected)return
   if(data.bindings.length!==ids.length)throw Error('Some tools are unavailable. Check the fields or try again later.')
   output.textContent=JSON.stringify({tools:data.tools},null,2);output.hidden=false;save.disabled=false
   save.onclick=()=>download('anf-'+format.value+'.json',{tools:data.tools})
 })
}
function approvals(){
 const latest=state.requests[0]
 const published=latest?.connector&&latest.status==='Published'&&state.published.find(a=>a.id===latest.connector)
 const next=published?`<section class="stack">${progress(7)}
 <div class="panel pad stack"><h2>${esc(published.title)} is published</h2>
 <p>Try the read in Playground. Create a short-lived agent key with only the permissions you need. Store it on your server and keep the console key private.</p>
 <div class="row">${button('try','Try in Playground','playground','primary',published.service+'.'+published.ops[0].name)}${link('agents','AI agents')}${link('models','AI tools')}</div>
 ${chatgptSetup(published.service)}</div></section>`:
 latest?.connector&&latest.status==='Pending'?progress(6):''
 return title('Review publication changes for this workspace.')+next+
 `<div class="panel">${head('Policy reviews',badge(pending().length+' pending'))}${state.requests.map(r=>`<div class="pad stack"><div class="apart">${info((r.title||'Revel')+' · '+when(r.at)+' AST',r.id.slice(0,8))}${badge(r.connector&&!r.next&&r.status==='Published'?'Unpublished':r.status,r.status==='Published'?'good':'')}</div>
 ${r.connector?`${r.previous?`<details><summary>Previous mapping</summary>${mapping(r.previous)}</details><p class="warn">Publishing removes existing agent permissions for this application.</p>`:''}${mapping(r.next)}<small class="mono">Review · ${esc(r.pin)}</small>`:`<div class="tip">Before · ${esc(names(r.before))}<br>After · ${esc(names(r.enabled))}</div>`}
 ${r.status==='Pending'?`<div class="row">${button('approve',r.connector&&!r.next?'Confirm unpublish':'Publish permissions','check','primary',r.id)}${button('reject','Reject',null,'warn',r.id)}</div>`:''}</div>`).join('')||blank('Nothing to review','Propose a change in Capabilities.',link('capabilities','Review capabilities'))}</div>`
}
const card=(m,t)=>`<article class="match"><img loading="lazy" src="${esc(m.image)}" alt=""><section><div class="over">${esc(t.headline)}</div><h3>${esc(m.title)}</h3><small>${when(m.start)} AST<br>${esc(m.venue)} · ${esc(m.city)}</small></section><a class="btn" style="background:${t.color}" href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">${esc(t.cta)} ${icon('out',15)}</a></article>`
function playground(){
 const allow=state.routes.filter(r=>state.enabled.includes(r.id))
 return title('Run a published read with your console identity.')+
 (!allow.length?`<div class="panel">${blank('No published capabilities','Publish at least one read operation.',link('capabilities','Permissions'))}</div>`:
 `<form class="panel pad stack" id="play"><div class="controls">
 <label>Capability<select id="op" name="op">${allow.map(r=>`<option value="${r.id}">${esc((r.service?r.service+' · ':'')+r.title)}</option>`).join('')}</select></label>
 <div id="args" class="controls"></div><label id="revelField"><span id="field"></span><input required maxlength="200" name="query" id="query"></label>
 <button class="primary">${icon('playground',15)} Run</button></div><small id="prompt"></small></form><div id="result" class="stack"></div>`)
}
let preferred=''
function setupRun(){
 if(!$('#op'))return
 if(preferred&&location.hash!=='#matches'&&state.enabled.includes(preferred))$('#op').value=preferred
 preferred=''
 const change=()=>{
  const row=state.routes.find(r=>r.id===$('#op').value)
  $('#revelField').hidden=!!row.app
  $('#query').disabled=!!row.app
  $('#args').innerHTML=(row.args||[]).map(a=>`<label>${esc(a.name)}<input data-arg="${esc(a.name)}" required maxlength="160" placeholder="${a.type==='integer'?'1':esc(a.type)}"></label>`).join('')
  $('#args').hidden=!row.args?.length
  $('#result').innerHTML=''
  if(row.app){
    if(row.flow){$('#prompt').textContent='Workflow · '+row.title+' · Returns the final step.';return}
    const app=state.published.find(d=>d.id===row.app)
    $('#prompt').textContent='GET '+app.base+row.path+' · Public data only. Do not enter credentials.'
    return
  }
  const list=$('#op').value==='revel.listEvents'
  $('#field').textContent=list?'Team, city or match number':'Revel event ID'
  $('#query').value=list?draftQuery:state.settings.sample
  $('#prompt').textContent=list?'Enter * for all 51 matches. Try Saudi Arabia or M01.':'The opening match ID is filled in. You can copy any event ID from the JSON results.'
 }
 $('#op').onchange=change;change()
}
async function invoke(capability,input){
 const v=epoch,el=$('#result')
 el.innerHTML='<p class="tip">Checking permissions and retrieving data…</p>'
 const res=await api('run',{capability,input})
 if(v!==epoch||$('#op')?.value!==capability)return
 if(!res.ok){el.innerHTML=`<p class="tip">Request failed · ${esc(res.error)}${res.error==='execution_failed'?' · Check the inputs, public endpoint, collection path and selected fields.':''}</p>`;return}
 if(res.result?.rows){
   el.innerHTML=display(res.result)+`<details><summary>View JSON response</summary><pre>${esc(JSON.stringify(res.result,null,2))}</pre></details>`
   return
 }
 const data=res.result,events=data.matches||[data.event||data]
 el.innerHTML=`<div class="apart"><h2>${events.length} ${events.length===1?'match':'matches'}</h2>${badge(capability,'good')}</div>
 ${data.tiers?`<div class="panel">${data.tiers.map(t=>`<div class="item">${info(t.name,t.currency+' '+t.price)}${badge(t.listed?'Open':'Unavailable',t.listed?'good':'')}</div>`).join('')}<p class="pad">${esc(data.confirmation)}</p></div>`:''}
 <div class="results" ${events.length===1?'style="max-width:390px"':''}>${events.map(m=>card(m,data.presentation)).join('')}</div>
 <details><summary>View JSON response</summary><pre>${esc(JSON.stringify(data,null,2))}</pre></details>`
}
function cardPage(){
 const t=state.theme
 return title('Choose a published source, then build a card for ChatGPT. Use result formatting for other API clients.')+
 `<div id="cardStudio" class="stack"></div><details class="panel pad" id="resultFormatting"><summary>API result formatting</summary><div id="editor" class="stack"></div>${state.revelEnabled?`<details class="panel pad" id="revelEditor"><summary>Revel card settings</summary><div class="cols half"><form id="theme" class="panel pad stack"><h2>Card settings</h2>
 <label>Collection label<input name="headline" value="${esc(t.headline)}" maxlength="70" required></label>
 <label>Button text<input name="cta" value="${esc(t.cta)}" maxlength="28" required></label>
 <label>Button color<input type="color" name="color" value="${t.color}"></label>
 <small>Clients can use these presentation fields. Match images and booking links come from Revel.</small><button class="primary">Save card</button></form><div class="stack"><div class="over">Live preview</div><div id="sample" style="max-width:380px">Loading…</div></div></div></details>`:''}</details>`
}
async function preview(){
 editor($('#editor'),state,{api,busy,toast,download})
 const v=epoch,el=$('#sample')
 if(!el)return
 if(!state.settings.enabled.includes('revel.getEvent')){el.textContent='Publish Match details to see the preview.';return}
 const data=await api('run',{capability:'revel.getEvent',input:{eventId:state.settings.sample}})
 if(v!==epoch)return
 if(!data.ok){el.textContent='Preview unavailable';return}
 const form=$('#theme')
 form.oninput=()=>el.innerHTML=card(data.result,Object.fromEntries(new FormData(form)))
 form.oninput()
}
function audit(){
 return title('Access decisions, API calls and workspace changes. Times are in Riyadh.',`<div class="row">${link('security','Signed evidence')}${button('logs','Export shown','out')}</div>`)+
 `<div class="panel">${head('Event history',button('reload','Refresh','refresh'))}<div id="history">${state.audit.map(logRow).join('')}</div><div class="pad" ${state.audit.length<80?'hidden':''}>${button('older','Show older events')}</div></div>`
}
function protection(){
 const s=state.security
 const backup=s.backup,good=backup&&Date.now()-backup.at<26*3600000
 return `<div class="panel">${head('Owner security',badge(s.mfa?'Two-step verification on':'Setup available',s.mfa?'good':'amber'))}
 <div class="item">${info('Authenticator app',s.mfa?s.recovery+' recovery codes remaining. Use one when your phone is unavailable.':'Pair an authenticator app to protect access with a second factor.')}${s.mfa?button('replacefactor','Replace authenticator')+button('disable','Disable MFA',null,'warn'):button('enroll','Set up MFA','key','primary')}</div>
 <div class="item">${info(s.sessions+' active session'+(s.sessions===1?'':'s'),'30 minutes of inactivity · 8 hours maximum.')}${button('endothers','Sign out other sessions')}</div>
 <div class="item">${info('Console access key',s.rotated?'Rotated since first setup.':'Rotate the initial key and save the replacement in a password manager.')}${button('rotate','Rotate key','key')}</div></div>
 <div class="panel">${head('Service health',button('health','Check health','refresh'))}
 <div class="item">${info('Gateway readiness','Storage and configured health checks.')}${badge(s.ready?'Ready':'Check required',s.ready?'good':'amber')}</div>
 ${state.revelEnabled?`<div class="item">${info('Revel catalog',s.revel==='idle'?'Search is unpublished':s.lastCheck?'Last check · '+when(s.lastCheck)+' AST':'Waiting for first check')}${badge(s.revel,s.revel==='healthy'?'good':'amber')}</div>`:''}
 <div class="item">${info('Encrypted local snapshots',backup?'Last verified · '+when(backup.at)+' AST · '+Math.ceil(backup.bytes/1024)+' KB':'No verified snapshot yet')}${badge(s.copying?'Checking':good?'Verified':'Check required',good?'good':'amber')}</div>
 <div class="item">${info('Denied or failed actions',s.failed+' in the last 24 hours · Includes failed logins')}${link('audit','Audit log')}</div></div>`
}
function readiness(){
 return title('Review launch blockers separately from current service health.',button('inspect','Verify integrity','refresh'))+
 '<div id="checks" class="stack" aria-live="polite">Checking workspace…</div>'
}
async function showReadiness(node,force=false){
 const data=await api(force?'inspect':'readiness')
 if(!node?.isConnected)return
 const {traffic:r,unresolved:u,backup:b}=data
 const status=(key,name,detail,href='',label='Review')=>`<div class="item">${info(name,detail)}${u.includes(key)&&href?link(href,label,'','link'):''}${u.includes(key)?badge('Action needed','amber'):badge('Passed','good')}</div>`
 const metric=(n,label)=>`<div class="panel pad"><small>${esc(label)}</small><h2>${Number(n).toLocaleString()}</h2></div>`
 node.innerHTML=`<section class="panel pad apart"><div><h2>Operational checks · ${data.launch.environment==='production'?'Production':'Test environment'}</h2>
 <p>${u.length?u.length+(u.length===1?' check needs attention.':' checks need attention.'):'Automated checks passed.'} Production approval also requires independent review.</p></div>
 <div class="row">${data.ready?badge('Service ready','good'):badge('Service degraded','red')}${badge(u.length?'Launch blocked':'External review required',u.length?'amber':'')}<button id="exportLaunch">Export report</button></div></section>
 <div class="metrics">${metric(r.total,'Requests')+metric(r.denied,'Access denied')+metric(r.limited,'Rate limited')+metric(r.errors,'Server errors')}</div>
 <small>Last 15 minutes or since restart · ${r.mcp} MCP · ${r.oauth} OAuth · ${r.gateway} gateway · ${r.admin} admin · ${r.delegation} delegation · ${r.other} other · ${r.slow} over one second</small>
 <div class="panel">${head('Access controls')}
 ${status('mfa','Owner MFA','Pair an authenticator and store recovery codes privately.','settings','Set up')}
 ${status('enforcement','Mandatory MFA for sensitive changes','Applies to publishing, agent credentials, external workflows and issuer setup.')}
 ${status('bootstrap','Initial access key','Rotate the initial key and keep its replacement in a password manager.','settings','Rotate')}
 ${data.launch.delegation==='disabled'?'<div class="item"><div>Delegation issuer<small>Optional while delegated access is disabled.</small></div><a href="#identity" class="link">Configure</a></div>':status('issuer','Delegation issuer','Validate delegated sign-in separately.','identity')}
 ${status('https','Console origin','Use HTTPS for the public console.')}
 ${status('demo','Demo registry','Disable demo directory publishing before launch.')}
 ${status('destinations','Outbound API origins',data.restricted?data.destinationCount+' configured · '+data.destinationsBlocked+' outside policy':'No deployment allowlist. Public HTTPS and owner review still apply.','security')}<div class="pad"><a class="link" href="#security">Manage API origins →</a></div></div>
 <div class="panel">${head('Integrity and recovery')}
 ${status('runtime','Service readiness','Storage, recovery and enabled health checks','settings')}
 ${status(data.checked?'audit':'unchecked','Audit chain',data.checked?'Last verified '+when(data.checked)+' AST':'Run Verify integrity to validate the signed history.','security')}
 ${status('backup','Local encrypted snapshot',b?'Created '+when(b.at)+' AST · verified '+when(b.verified)+' AST':data.configured?'Verification pending or failed. External writes are paused.':'Automatic backup is disabled on this instance.','settings')}
 ${b?`<details class="pad"><summary>Snapshot checksum · SHA-256</summary><code>${esc(b.sha256)}</code></details>`:''}
 ${status('offsite','Offsite recovery copy',u.includes('offsite')?'Verify a private copy of the current local snapshot.':'Current encrypted snapshot verified remotely.','settings')}
 ${status('alerts','Incident delivery',u.includes('alerts')?'Configure and test an external webhook.':'Webhook accepted a test in the last 30 days. Confirm receipt with the responder.','settings')}
 ${status('reconcile','External submissions',data.uncertain+' uncertain · '+data.pending+' in progress','transactions','Reconcile')}
 ${status('errors','Server errors',r.errors+' responses with a 5xx status in this window.','security')}</div>
 <section class="panel pad stack"><h2>Before going live</h2><p>Local checks cannot verify these controls.</p><ul>${data.launch.externalReview.map(item=>`<li>${esc(item)}</li>`).join('')}</ul><p>Build · ${esc(data.launch.revision||'Revision unavailable')}</p></section>`
 node.querySelector('#exportLaunch').onclick=()=>download('anf-readiness.json',data.launch)
}
const freshProof=()=>`<label>Current access key<input name="key" type="password" autocomplete="current-password" required></label><label>Fresh authenticator or recovery code<input name="code" autocomplete="one-time-code" required></label>`
function releasePanel(){
 const r=state.release,u=r.updates
 const message=u.failed?'GitHub unavailable':!u.checked?(u.automatic?'Checking GitHub…':'Automatic checks off'):
   !u.latest?'No matching release':u.newer?'Update available':'No newer release'
 const notes=u.latest?'<a class="btn" target="_blank" rel="noopener noreferrer" href="https://github.com/essamharoon/ANF-Community/releases/tag/v'+esc(u.latest)+'">Release notes</a>':''
 return '<div class="panel">'+head('Updates',badge(message,u.newer||u.failed?'amber':''))+
  '<div class="item">'+info('Console v'+r.current,'Build '+r.revision+' · '+u.channel+' channel')+
  button('checkUpdates','Check for updates','refresh')+'</div>'+
  '<div class="item">'+info(u.latest?'Latest release v'+u.latest:'GitHub Releases',
    (u.automatic?'Every '+u.interval:'Manual checks')+(u.checked?' · Last attempt '+new Date(u.checked).toLocaleString():''))+
  notes+'</div>'+(u.linked?'<div class="item" id="deployment">'+
  info('Console and gateway',u.configured?'Checking Coolify updater…':'Connect an independent updater and verify SOURCE_COMMIT to enable paired deployments.')+'</div>':'')+'</div>'+
  (u.linked?'':stagedPanel())
}
async function deploymentPanel(el){
 const u=state.release.updates
 if(!el||!u.configured)return
 try{
   const d=await api('deployment')
   if(!el.isConnected)return
   const allowed=d.matching&&!d.active
   const label=d.active?'Deployment in progress':d.matching?'Same build':'Verify both versions and commit IDs'
   el.innerHTML=info('Gateway '+(d.gateway?'v'+d.gateway:'unavailable'),label+' · '+d.phase)+
    '<div class="row">'+(allowed&&u.newer?button('paired','Update both',null,'primary','update'):'')+
    (allowed&&d.previous?button('paired','Roll back to v'+d.previous.version,null,'warn','rollback'):'')+'</div>'
   state.deployment=d
 }catch{el.textContent='Updater unavailable. Check its HTTPS origin, key and health.'}
}
function stagedPanel(){
 const r=state.release
 const controls=['update','undo'].map(mode=>{
   const target=r[mode]
   return '<button type="button" data-action="switchRelease" data-id="'+mode+'" '+(!target||!r.available?'disabled':'')+'>'+esc((mode==='update'?'Update':'Undo')+(target?' → '+target:''))+'</button>'
 }).join('')
 return '<div class="panel">'+head('Bundled console builds',badge(r.current,'good'))+
  '<div class="item">'+info('Build '+r.revision,r.managed?(r.update?'A reviewed update is staged.':r.undo?'Latest staged release. Undo restores the previous code.':'No additional release staged.'):'Use the managed launcher to switch releases.')+
  '<div class="row">'+controls+'</div></div><div class="item">The console restarts during a switch. Your workspace and records stay in place.</div></div>'
}
function incidentPanel(){
 const {labels,config,history,channel,active}=state.alerts
 const remote=state.offsite
 return `<div class="panel">${head('Offsite backup',badge(remote.state))}
 <div class="pad stack">${remote.last?info('Last verified copy',new Date(remote.last.checked).toLocaleString())+
 info('Snapshot SHA-256',remote.last.sha256)+info('Audit fingerprint',remote.last.fingerprint):
 '<small>Configure private S3 storage in the deployment environment. Keep the recovery key separately.</small>'}</div></div>
 <div class="panel">${head('Incident alerts',badge(channel))}
 <form id="alerts" class="pad stack"><small>${channel==='console'?'Console only. Set ANF_ALERT_WEBHOOK_URL to notify an external channel.':channel==='invalid'?'Check the webhook URL and format.':'Delivery uses the webhook configured in the deployment.'} Counts cover the last 15 minutes.</small>
 ${Object.entries(labels).map(([k,v])=>`<label class="check row"><input type="checkbox" name="events" value="${esc(k)}" ${config.events.includes(k)?'checked':''}>${esc(v)} ${active.includes(k)?badge('Open','amber'):''}</label>`).join('')}
 <div class="controls">${Object.entries(config.thresholds).map(([k,n])=>`<label>${esc(labels[k])}<input type="number" min="1" max="100000" required name="${esc(k)}" value="${esc(n)}"></label>`).join('')}</div>
 <div class="row"><button class="primary">Save alerts</button><button type="button" data-action="alertreset">Use defaults</button>
 ${['json','slack','discord'].includes(channel)?'<button type="button" data-action="alerttest">Send test</button>':''}</div></form>
 ${history.slice(0,6).map(e=>'<div class="item">'+info(e.status+' · '+e.incidents.map(k=>labels[k]||'Test').join(', '),new Date(e.at).toLocaleString()+' · '+e.delivery)+'</div>').join('')}</div>`
}
function settings(){
 return title('Workspace security and deployment information.')+releasePanel()+protection()+incidentPanel()+
 `<div class="panel">${head('ANF Community')}
 <div class="item">${info('ANF SDK · 1.0.0-rc.4','Embedded runtime with server-to-server REST access')}</div>
 <div class="item">${info('Gateway endpoint',(state.gatewayOrigin||location.origin)+'/v1')}</div>
 ${state.gatewayOrigin?'<div class="item">'+info('Gateway policy',state.syncHealthy?'Published to PostgreSQL':'Sync unavailable')+'</div>':''}
 <div class="item">${info('Console access','Scoped agent reads and owner-approved workflow submissions.')}</div></div>`
}
function workflows(){
 return title('Design forms, connect authenticated APIs and approve changes.')+'<div id="flows" class="stack">Loading workflows…</div>'
}
const modulePage=()=>'<div class="stack" id="cmPanel">Loading modules…</div>'
const pages={cards:cardPage,assistant:()=>title('Describe your integration, review the proposed tools and connect your agent.')+'<div id="assistant" class="stack">Loading assistant…</div>',registry:()=>title('Help agents find a service without granting access to it.')+'<div id="directory" class="stack"></div>',readiness,modules:modulePage,...Object.fromEntries(sections.map(k=>[k,modulePage])),overview,applications,importer,workflows,capabilities,agents,approvals,playground,models,audit,settings}
async function render(){
 let v=++epoch
 let target=location.hash.slice(1)
 page=target==='builder'?'cards':target==='matches'?'playground':Object.hasOwn(pages,target)?target:'overview'
 if(target==='matches')draftQuery='*'
 const data=await api('state')
 if(v!==epoch)return
 state=data
 if(data.member){
   const {role,id}=data.member
   root.innerHTML=`<main style="margin:0;width:100%"><header class="apart"><b>Card Studio · ${esc(id)} · ${esc(role)}</b><button data-action="logout">Sign out</button></header>
     <section class="page stack"><small>${role==='editor'?'You can save drafts. The owner reviews and publishes changes.':'Preview only. Changes will not be saved.'}</small><div id="cardStudio"></div></section></main>`
   return mountCards($('#cardStudio'),{api,esc,toast,role})
 }
 const labels={overview:'Workspace',applications:'Integrations',agents:'Access',playground:'Tools'}
 root.innerHTML=`<aside>${brand}<nav>${Object.entries(tabs).map(([k,name])=>`${labels[k]?`<div class="over">${labels[k]}</div>`:''}<a href="#${k}" class="${(page===k||(k==='modules'&&sections.includes(page)))?'active':''}">${icon(k)}${name}${k==='approvals'&&pending().length?`<b>${pending().length}</b>`:''}</a>`).join('')}</nav>
 <div class="foot"><a href="#settings"><small>ANF v${esc(state.release.current)}${state.release.updates.newer?' · Update available':''}</small></a><div class="row"><div class="av">A</div><div>Workspace<small>Owner</small></div><button class="plain" aria-label="Sign out" title="Sign out" data-action="logout">${icon('logout')}</button></div></div></aside>
 <main><header class="apart"><div class="row"><button class="plain mobile" aria-label="Menu" data-action="menu">${icon('menu')}</button><span class="sub">Workspace</span><span class="crumb">${icon('next',13)}</span><b>${tabs[page]||tabs.modules}</b></div><div class="row"><a href="#settings" title="Console releases" aria-label="Console releases">${badge('v'+state.release.current)}</a>${badge(location.hostname==='console.anf.eh4.me'?'Staging':'Community','amber')}<button aria-label="Refresh" title="Refresh" class="plain" data-action="reload">${icon('refresh',16)}</button></div></header><section class="page stack">${pages[page]()}</section></main>`
 window.scrollTo(0,0)
 if(page==='settings')void deploymentPanel($('#deployment'))
 if(pages[page]===modulePage)await mountModules($('#cmPanel'),{page,state,api,modal,show,busy,toast,download,refresh:render})
 if(page==='assistant')await mountAssistant($('#assistant'),{api,state,busy,show,modal,chosen,toast})
 if(page==='registry')await mountDirectory($('#directory'),{api,esc,busy,toast,state,show,modal,freshProof,download})
 if(page==='readiness')await showReadiness($('#checks'))
 if(page==='importer'&&chosen)await showSpec()
 if(page==='workflows'){
   const choice=workflowChoice
   workflowChoice=null
   await mountFlows($('#flows'),{state,api,busy,toast,show,modal,selected:chosen,choice})
 }
 if(page==='models')setupModels()
 if(page==='cards'){
   const advanced=$('#resultFormatting')
   advanced.ontoggle=()=>{
     if(!advanced.open||!advanced.isConnected||advanced.dataset.loaded)return
     advanced.dataset.loaded='1'
     preview().catch(report)
   }
   await mountCards($('#cardStudio'),{api,esc,toast})
   if(target==='builder'&&advanced.isConnected){advanced.open=true;advanced.scrollIntoView()}
 }
 if(page==='playground'){setupRun();if(target==='matches'&&$('#op')?.value==='revel.listEvents')await invoke('revel.listEvents',{query:'*'})}
}
modal.addEventListener('close',()=>{if(!modal.open)modal.replaceChildren()})
function show(h,body){
 modal.innerHTML=`<div class="head apart"><h2>${esc(h)}</h2><button aria-label="Close" class="plain" data-action="close">${icon('close')}</button></div><div class="pad stack">${body}</div>`
 modal.showModal()
}
function reveal(key){
 show('Save this key now',`<p>The key is shown once. Store it privately.</p><code class="key">${esc(key)}</code><button class="primary" data-action="copy">Copy key</button>`)
}
function download(file,rows){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)],{type:'application/json'}));a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
function report(e){
 if(modal.open){const m=modal.querySelector('.msg')||document.createElement('p');m.className='msg warn';m.textContent=e.message;modal.querySelector('.pad').append(m)}
 else if(!state&&$('#error'))$('#error').textContent=e.message
 else toast(e.message)
}
async function busy(b,fn){
 const old=b?.innerHTML
 if(b){b.disabled=true;b.textContent='Working…'}
 try{await fn()}catch(e){report(e)}finally{if(b&&b.isConnected){b.disabled=false;b.innerHTML=old}}
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-action]'),a=b?.dataset.action,id=b?.dataset.id
 if(a==='menu')return $('aside').classList.toggle('open')
 if(!e.target.closest('aside')||e.target.closest('nav a'))$('aside')?.classList.remove('open')
 if(!a||a==='export')return
 if(a==='close')return modal.close()
 if(a==='alerttest'||a==='alertreset')return busy(b,async()=>{
   await api(a==='alerttest'?a:'alerts',{reset:true})
   return render()
 })
 if(a==='testMcp')return busy(b,async()=>{
   const r=await api('testmcp',{id})
   show('ChatGPT connection test',r.error?`<p class="warn">${esc(r.error)}</p>`:
     `<b>${r.tools.length} tools available for authorization</b>${r.tools.map(t=>info(t.title,t.id)).join('')}`)
   modal.querySelector('.pad').insertAdjacentHTML('beforeend','<small>Local permission and discovery check only. No external API or ChatGPT request was made.</small>')
 })
 if(a==='copyMcp'){
   try{await navigator.clipboard.writeText(location.origin+'/mcp');b.textContent='Copied'}
   catch{b.textContent='Select and copy the URL manually'}
   return
 }
 if(a==='copyOtp'){
   const seed=$('#enable .key')?.textContent
   if(!seed)return
   const uri='otpauth://totp/ANF:'+encodeURIComponent(location.hostname)+'?secret='+seed+'&issuer=ANF&algorithm=SHA1&digits=6&period=30'
   try{await navigator.clipboard.writeText(uri);b.textContent='Copied · paste into One-Time Password'}
   catch{b.textContent='Copy the setup key above manually'}
   return
 }
 if(a==='copy'){try{await navigator.clipboard.writeText($('dialog .key').textContent);b.textContent='Copied'}catch{b.textContent='Select the key above to copy'}return}
 if(a==='checkUpdates')return busy(b,async()=>{await api('checkupdates');await render()})
 if(a==='paired'){
   const u=state.release.updates,d=state.deployment
   if(!d?.matching||d.active)return
   if(!state.security.mfa)return show('Set up MFA first','<p>Enable your authenticator under Owner security.</p>')
   const target=id==='rollback'?d.previous.version+' · '+d.previous.commit.slice(0,8):u.latest
   return show(id==='rollback'?'Roll back both services':'Update both services',
    '<form id="paired" class="stack" data-mode="'+id+'"><p>Coolify will redeploy the console and gateway to v'+esc(target)+
    '. Expect an interruption. ANF verifies a fresh console backup first. Rolling back code keeps data changes.</p>'+
    freshProof()+'<label><input type="checkbox" required> I confirm this deployment</label><button class="primary">Deploy with Coolify</button></form>')
 }
 if(a==='switchRelease'){
   const r=state.release
   if(!r[id]||!r.available)return
   if(state.security.protectedOwner&&!state.security.mfa)return show('Set up MFA first','<p>Enable the authenticator in Settings before changing releases.</p>')
   const proof=state.security.mfa?freshProof():'<label>Current access key<input type="password" required name="key" autocomplete="current-password"></label>'
   return show(id==='undo'?'Undo console update':'Update console','<form id="release" class="stack" data-mode="'+esc(id)+'"><p>Restart from '+esc(r.current)+' to '+esc(r[id])+'. Changes to data will remain.</p>'+proof+'<label><input type="checkbox" required> I confirm this release change</label><button class="primary">Restart and verify</button></form>')
 }
 if(a==='inspect')return busy(b,async()=>{await showReadiness($('#checks'),true);toast('Integrity check complete')})
 const review=a==='approve'&&state.requests.find(r=>r.id===id)
 const privileged=a==='new'||(review&&(!review.connector||review.next))
 if(privileged&&state.security.protectedOwner&&!state.security.mfa){
   return show('Set up MFA first','<p>This change requires a second factor.</p><a class="btn primary" href="#settings">Open Settings</a>')
 }
 if(a==='new')return show('Create agent',`<form id="agent" class="stack"><label>Agent name<input name="name" required maxlength="70" placeholder="e.g. Support assistant"></label><div>${fields([],state.enabled)}</div><label>Key lifetime<select name="days"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option></select></label>${state.security.mfa?freshProof():''}<button class="primary">Create key</button></form>`)
 if(['rotate','enroll','replacefactor','disable'].includes(a)){
   const name={replacefactor:'Replace authenticator',rotate:'Rotate key',enroll:'Set up MFA',disable:'Disable MFA'}[a]
   return show(name,`<form id="${a}" class="stack"><p>${a==='disable'?'Anyone with the owner key can sign in until you set up MFA again. This removes all recovery codes and signs out other sessions.':a==='replacefactor'?'Keep your old authenticator until you verify the new one. Confirming the new code signs out other sessions and replaces all recovery codes.':a==='enroll'?'Confirm your owner key before pairing your device.':'This signs out other sessions.'}</p><label>Current key<input type="password" name="key" autocomplete="current-password" required></label>${state.security.mfa?'<label>Fresh authenticator or recovery code<input name="code" required autocomplete="one-time-code"></label>':''}${a==='disable'?'<label><input type="checkbox" required name="confirm" value="yes"> I understand the risk of signing in with only the key</label>':''}<button class="primary">${a==='enroll'?'Continue':name}</button></form>`)
 }
 if(a==='try'){preferred=id;return go('playground')}
 if(a==='example')return busy(b,async()=>{
   const sample=state.drafts.find(d=>d.base===example.servers[0].url&&d.title===example.info.title)
   chosen=sample?.id||(await api('import',{spec:example})).id
   await render()
   $('#progress')?.scrollIntoView({block:'start'})
 })
 if(a==='unpublish')return busy(b,async()=>{
   await api('propose',{id,ops:[],confirm:true})
   return go('approvals')
 })
 if(a==='spec'){chosen=id;return go('importer')}
 if(a==='logs')return download('anf-audit.json',state.audit)
 const msg={pause:'Disconnect Revel and unpublish all reads? Existing Revel grants will be removed.',remove:'Remove this imported draft?',revoke:'Permanently revoke this agent key?',approve:state.requests.find(r=>r.id===id)?.connector?'Apply this public API mapping and remove previous grants for this application?':'Publish these permissions immediately? Removed grants will be revoked.',reject:'Reject this change?'}
 if(review&&privileged&&state.security.mfa)return show('Publish permissions',`<form id="publishProof" data-request="${esc(id)}" class="stack"><p>${esc(msg.approve)}</p><code>${esc(review.enabled.join(', '))}</code>${freshProof()}<button class="primary">Confirm publication</button></form>`)
 if(msg[a]&&!confirm(msg[a]))return
 await busy(b,async()=>{
  if(a==='logout'){++epoch;await api('logout');login();return}
  if(a==='older'){
    const rows=await api('audit',{before:state.audit.at(-1).id})
    state.audit.push(...rows);$('#history').insertAdjacentHTML('beforeend',rows.map(logRow).join(''));if(rows.length<100)b.parentElement.hidden=true;return
  }
  if(a==='health'||a==='endothers'){await api(a);toast(a==='health'?'Health updated':'Other sessions closed')}
  if(a==='sync')await api('connect')
  if(a==='pause'||a==='remove'||a==='revoke'){await api(a,{id});if(a==='remove')chosen='revel'}
  if(a==='approve'||a==='reject')await api('review',{id,approve:a==='approve',pin:state.requests.find(r=>r.id===id)?.pin})
  await render()
  if(a==='sync')toast('Revel synced · 51 matches')
 })
})
document.addEventListener('submit',e=>{
 e.preventDefault()
 const f=e.target,data=new FormData(f),o=Object.fromEntries(data),ids=data.getAll('ids')
 busy(f.querySelector('button'),async()=>{
  switch(f.id){
    case 'alerts':
      await api('alerts',{events:data.getAll('events'),thresholds:o})
      return render()
    case 'paired':{
      const mode=f.dataset.mode,u=state.release.updates
      const to=mode==='rollback'?state.deployment.previous.commit:u.latest
      await api('deployrelease',{...o,mode,from:u.commit,to,confirm:true})
      f.textContent='Deployment requested. The updater will check both services. Refresh Settings after Coolify finishes.'
      return
    }
    case 'release':{
      const mode=f.dataset.mode,to=state.release[mode]
      await api('release',{...o,mode,from:state.release.current,to,confirm:true})
      f.replaceChildren(document.createTextNode('Restarting the console and checking readiness…'))
      for(let i=0;i<65;i++){
        await new Promise(resolve=>setTimeout(resolve,1800))
        try{const s=await api('state');if(s.release.current===to&&s.release.available){location.reload();return}}catch{}
      }
      f.textContent='The target release could not be confirmed. Refresh to check the active version.'
      return
    }
    case 'login':await api('login',o);return render()
    case 'play':
    if(!o.op.startsWith('revel.'))return invoke(o.op,Object.fromEntries([...f.querySelectorAll('[data-arg]')].map(x=>[x.dataset.arg,x.value])))
    draftQuery=o.op==='revel.listEvents'?o.query:'*';return invoke(o.op,o.op==='revel.listEvents'?{query:o.query}:{eventId:o.query})
    case 'replacefactor':
    case 'enroll':{
      const {seed}=await api(f.id,o)
      modal.close()
      show('Pair your authenticator',`<form id="enable" class="stack"><p>In your authenticator, choose manual setup. Use the account name ANF, a time-based code, SHA-1, 6 digits and 30 seconds. Use this private setup key within 10 minutes.</p><code class="key">${esc(seed)}</code><button type="button" data-action="copyOtp">Copy setup URL for 1Password</button><small>Paste into one One-Time Password field. Keep this URL private.</small><label>Six-digit code<input name="code" inputmode="numeric" pattern="[0-9]{6}" required autocomplete="one-time-code"></label><button class="primary">${f.id==='replacefactor'?'Confirm replacement':'Enable MFA'}</button></form>`)
      return
    }
    case 'enable':{
      const {recovery}=await api('enable',o)
      modal.close()
      show('Save your recovery codes',`<p>Two-step verification is on. Save these eight single-use codes privately. Each requires your owner key. This is the only time they are shown.</p><pre class="recovery">${recovery.map(esc).join('\n')}</pre><button data-action="close" class="primary">I saved the codes</button>`)
      return render()
    }
    case 'disable':await api('disable',{...o,confirm:o.confirm==='yes'});modal.close();toast('Two-step verification disabled');return render()
    case 'permission':await api('request',{enabled:ids});return go('approvals')
    case 'theme':await api('theme',o);state.theme=o;toast('Match card saved');return
    case 'publishProof':{
      const id=f.dataset.request
      f.reset()
      await api('review',{...o,id,approve:true,pin:state.requests.find(r=>r.id===id)?.pin})
      modal.close();return render()
    }
    case 'agent':
    case 'rotate':{
      const res=await api(f.id,f.id==='agent'?{name:o.name,days:Number(o.days),ids,key:o.key,code:o.code}:o)
      modal.close();reveal(res.key);return render()
    }
    case 'discover':{
      const status=f.querySelector('.discovery-result')
      status.hidden=false
      status.textContent='Checking the website and public API descriptions…'
      try{
        const result=await api('discover',{url:o.url})
        if(!f.isConnected)return
        chosen=result.id
        await go('importer')
        toast('API discovered · Private draft saved')
      }catch(e){
        if(!f.isConnected)return
        status.textContent=e.message
        $('#fileFallback').open=true
      }
      return
    }
    case 'import':{
      if(o.spec.size>3000000)throw Error('Choose a JSON file under 3 MB.')
      let spec
      try{spec=JSON.parse(await o.spec.text())}catch{throw Error('Choose valid JSON.')}
      chosen=(await api('import',{name:o.app,spec})).id
      await go('importer');toast('Draft imported · No access granted')
    }
  }
 })
})
modal.addEventListener('close',()=>{if(!modal.open)modal.innerHTML=''})
window.onhashchange=()=>{if(state){modal.close();render().catch(report)}}
render().catch(e=>{if(!$('#login')&&!state)login();if(e.message!=='Please sign in')report(e)})
