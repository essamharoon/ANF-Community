import {modelPicker} from './model-picker.js'
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const csv=value=>value.split(',').map(x=>x.trim()).filter(Boolean)
const modes=[
 ['connect','AI Connect','Search events, check ticket availability and list orders'],
 ['workflow','Workflow Builder','Find a customer by email, then look up their orders'],
 ['diagnose','Troubleshooter','No active published reads for this key']
]
const proof=mfa=>`<label>Console access key<input type="password" name="key" required autocomplete="off"></label>
 ${mfa?'<label>Fresh authenticator or recovery code<input name="code" required autocomplete="one-time-code"></label>':''}`
const options=rows=>rows.map(r=>`<option value="${e(r.id)}">${e(r.name||r.title)}</option>`).join('')
const submit=(form,busy,fn)=>form.onsubmit=ev=>{
 ev.preventDefault();ev.stopPropagation()
 busy(form.querySelector('button[type=submit]'),()=>fn(Object.fromEntries(new FormData(form))))
}
export async function mountAssistant(node,{api,state,busy,show,modal,chosen,toast}){
 let status=await api('aistatus')
 if(!node.isConnected)return
 const $=sel=>node.querySelector(sel)
 const drafts=[...state.drafts]
 node.innerHTML=`<div class="panel pad stack">
 <div class="ai-modes">${modes.map(([id,title])=>`<button type="button" data-mode="${id}">${title}</button>`).join('')}</div>
 <form class="stack" autocomplete="off">
 <label>API source<select id="aiSource">${options(drafts)}<option value="">Discover a website or OpenAPI URL</option></select></label>
 <button type="button" id="aiServices">Explore services</button>
 <label id="aiURL">Public HTTPS address<input type="url" placeholder="https://api.example.org/openapi.json"></label>
 <p id="aiHelp"></p>
 <label id="aiAgent">Check an agent<select><option value="">No agent selected</option>${options(state.agents)}</select></label>
 <label>Describe your goal or issue<textarea id="aiGoal" maxlength="700" rows="3" required dir="auto"></textarea></label>
 <small>Leave out credentials, personal information, raw logs and URLs.</small>
 <label class="check" id="aiWrites"><input type="checkbox">Include proposals for writes. Only the owner can send a reviewed request.</label>
 <label>Planning model<select id="aiModel"></select></label>
 <div class="row"><button type="button" id="aiAdd">Add model</button><button type="button" id="aiBrowse" hidden>Browse models</button><button type="button" id="aiRemove" hidden>Remove model</button></div>
 ${status.invalid?'<small>Check the server model settings in Coolify.</small>':''}
 <label class="check" id="aiConsent" hidden><input type="checkbox" id="aiRemote">Send this goal, normalized resource terms, field and input names, methods and diagnostic codes to the selected model for this plan.</label>
 <div class="row"><button type="submit" class="primary">Prepare plan</button><a href="#importer">Import JSON</a></div>
 </form></div><div class="stack" aria-live="polite" id="aiResult"></div>`
 const source=$('#aiSource'),goal=$('#aiGoal'),form=$('form'),result=$('#aiResult')
 if(drafts.some(d=>d.id===chosen))source.value=chosen
 let mode,version=0
 function reset(event){
   const remote=$('#aiRemote')
   if(remote&&event?.target!==remote)remote.checked=false
   version++
   result.replaceChildren()
   $('#aiServices').hidden=!source.value||mode==='diagnose'
   $('#aiURL').hidden=!!source.value||mode==='diagnose'
   $('#aiURL input').required=!$('#aiURL').hidden
   $('#aiURL input').disabled=$('#aiURL').hidden
 }
 function switchMode(id){
   mode=id
   reset()
   for(const b of node.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===mode))
   $('#aiWrites input').checked=false
   $('#aiAgent').hidden=id!=='diagnose'
   $('#aiWrites').hidden=id==='diagnose'
   $('#aiHelp').textContent={connect:'Build separate tools for the operations you need.',workflow:'Chain up to four operations. Linked steps require one matching record. A write must come last.',diagnose:'Check local settings and agent permissions. Describe the error without pasting a key.'}[id]
   goal.placeholder=modes.find(m=>m[0]===id)[2]
   goal.value=''
   form.querySelector('button[type=submit]').textContent=id==='diagnose'?'Check configuration':'Prepare plan'
 }
 for(const b of node.querySelectorAll('[data-mode]'))b.onclick=()=>switchMode(b.dataset.mode)
 switchMode('connect')
 const models=$('#aiModel'),remote=$('#aiRemote'),remove=$('#aiRemove')
 const names={openai:'OpenAI',claude:'Claude',gemini:'Gemini',openrouter:'OpenRouter',azure:'Azure OpenAI',ollama:'Ollama'}
 const label=p=>[names[p.provider],p.model,p.host,p.provider==='openai'&&p.model==='gpt-6.2-sol'?'Recommended':''].filter(Boolean).join(' · ')
 function refresh(next,selected){
   status=next
   models.innerHTML='<option value="">Local matching · No API key</option>'+
     (next.provider?`<option value="server">${e(label(next))} · Server</option>`:'')+
     next.profiles.map(p=>`<option value="${e(p.id)}">${e(label(p))}</option>`).join('')
   models.value=selected||''
   if(models.selectedIndex<0)models.value=''
   changeModel()
 }
 function changeModel(){
   reset()
   $('#aiBrowse').hidden=!models.value
   remove.hidden=!models.value||models.value==='server'
   $('#aiConsent').hidden=!models.value
   remote.required=!!models.value
   remote.disabled=!models.value
   try{localStorage.setItem('anf.model',models.value)}catch{}
 }
 let favorite=''
 try{favorite=localStorage.getItem('anf.model')}catch{}
 refresh(status,favorite)
 models.onchange=changeModel
 const picker=source=>modelPicker({source,api,modal,show,proof:proof(state.security.mfa),submit,busy,names,
   saved:next=>{
     if(node.isConnected)refresh(next,next.added)
     toast('Model saved. Approve a plan to test it.')
   }})
 $('#aiAdd').onclick=()=>picker()
 $('#aiBrowse').onclick=()=>picker(models.value==='server'?{id:'server',provider:status.provider,model:status.model}:status.profiles.find(p=>p.id===models.value))
 remove.onclick=()=>{
   const id=models.value
   show('Remove saved model',`<form class="stack" autocomplete="off">
     <p>Remove ${e(models.selectedOptions[0].textContent)} and its saved credential from this console? This leaves the provider key active at the provider.</p>
     ${proof(state.security.mfa)}
     <button type="submit">Remove model</button><p class="msg"></p></form>`)
   const f=modal.querySelector('form')
   submit(f,busy,async values=>{
     f.reset()
     const next=await api('aimodel',{...values,remove:id})
     modal.close()
     if(node.isConnected)refresh(next,'')
   })
 }
 form.oninput=reset
 source.onchange=reset
 submit(form,busy,async()=>{
   const profile=models.value
   if(profile&&!remote.checked)return toast('Approve this model request first.')
   const request=++version
   const active=()=>request===version&&node.isConnected
   result.textContent='Checking the API source…'
   try{
     if(!source.value&&mode!=='diagnose'){
       const url=$('#aiURL input').value.trim()
       const {id}=await api('discover',{url})
       if(!active())return
       const latest=await api('state')
       if(!active())return
       drafts.splice(0,drafts.length,...latest.drafts)
       source.innerHTML=options(drafts)+'<option value="">Discover a website or OpenAPI URL</option>'
       source.value=id
       $('#aiServices').hidden=false
       $('#aiURL').hidden=true
       $('#aiURL input').required=false
       $('#aiURL input').disabled=true
     }
     const draft=drafts.find(d=>d.id===source.value),ai=!!$('#aiRemote')?.checked
     if(ai)$('#aiRemote').checked=false
     result.textContent=ai?'Checking the model recommendation…':'Matching operations locally…'
     const response=await api('aiplan',{mode,draft:source.value,goal:goal.value.trim(),writes:$('#aiWrites input').checked,ai,profile,confirm:ai})
     if(!active())return
     result.innerHTML=`<div class="panel pad stack"><b>${mode==='diagnose'?'Checks and suggested fixes':response.plans.length+' proposed tools'} · ${e(response.provider)}</b>
     ${response.advice.map(a=>`<p>${e(a)}</p>`).join('')}
     ${response.excluded?`<small>${response.excluded} unsupported or sensitive operations excluded. <a href="#importer">Inspect API</a></small>`:''}
     </div>`
     if(mode==='diagnose'){
       const id=$('#aiAgent select').value
       if(id){
         const check=await api('testmcp',{id})
         if(!active())return
         result.insertAdjacentHTML('beforeend',`<div class="panel pad stack">${check.error?e(check.error):check.tools.map(t=>`<code>${e(t.title)}</code>`).join('')}<small>Local discovery only. No provider operation was invoked.</small></div>`)
       }
       result.insertAdjacentHTML('beforeend','<div class="row"><a href="#security">Security</a><a href="#agents">AI agents</a><a href="#workflows">Workflows</a></div>')
     }else if(response.plans.length){
       const {pin,plans:installed}=await api('flows')
       if(active())review(response.plans,draft,pin,installed)
     }
   }catch(err){if(active())result.textContent=err.message}
 })
 $('#aiServices').onclick=()=>busy($('#aiServices'),async()=>{
   reset()
   const id=source.value,request=version
   const [catalog,{pin,plans:installed}]=await Promise.all([api('aiservices',{draft:id}),api('flows')])
   if(request!==version||!node.isConnected)return
   const draft=drafts.find(d=>d.id===id)
   const groups=[...new Set(catalog.rows.map(x=>x.group))].sort()
   result.innerHTML=`<section class="panel pad stack">
     <div class="apart"><h2>${e(draft.title)}</h2><span>${catalog.rows.length} operations</span></div>
     ${catalog.revel?`<p>Search by event name, compare prices and open the chosen event in Revel. Fans sign in and confirm personal actions there. ${catalog.linked?'Check Revel approval before selecting personal tools. Each fan must link their own account.':'Personal tools require verified or private mode and a reviewed Revel client with me:read and callback '+e(location.origin)+'/oauth/revel/callback.'}</p>
       <div><button type="button" id="checkRevel">Check Revel OAuth</button></div>
       <small role="status" id="revelStatus"></small>
       <div class="ai-preview">${catalog.links.map(x=>`<a class="btn" href="${e(x.open)}" target="_blank" rel="noopener noreferrer">${e(x.name)} ↗</a>`).join('')}</div>
       <a href="#aiReview" id="jumpReview" class="primary btn">Review fan journeys ↓</a>`:''}
     <label>Search all imported services<input type="search" id="serviceQuery" placeholder="Search by service, path or method"></label>
     <label>Journey<select id="serviceGroup"><option value="">All journeys</option>${groups.map(g=>`<option>${e(g)}</option>`).join('')}</select></label>
     <div id="serviceRows"></div>
     <small>Listing a route grants no access. Restricted operations require a separate permission review. <a href="#workflows">Open Workflows</a></small>
     </section>`
   function filter(){
     const q=$('#serviceQuery').value.toLowerCase(),group=$('#serviceGroup').value
     const rows=catalog.rows.filter(r=>(!group||r.group===group)&&[r.title,r.path,r.method,r.mode,r.group].join(' ').toLowerCase().includes(q))
     $('#serviceRows').innerHTML=`<small>${rows.length} matches</small><div class="ai-inventory">${rows.map(r=>`<div class="stack tight"><b>${e(r.title)}</b>
       <code>${e(r.method)} ${e(r.path)}</code><small>${e(r.group)} · ${e(r.mode)}</small></div>`).join('')}</div>`
   }
   $('#serviceQuery').oninput=filter
   $('#serviceGroup').onchange=filter
   filter()
   if(catalog.revel)$('#checkRevel').onclick=async ev=>{
     const button=ev.currentTarget,out=$('#revelStatus')
     button.disabled=true
     out.textContent='Checking the Revel API…'
     try{
       const {provider,configured,callback,mode,verified,requiresMfa}=await api('revelstatus',{})
       out.textContent=[provider?'Revel OAuth is enabled.':'OAuth is off on Revel. Configure OIDC_SIGNING_KEY_PATH and OAUTH_ISSUER there first.',
         'Event discovery is public.',
         mode==='public'?'Account linking is off.':('Account access requires '+mode+' approval.'),
         mode==='public'?'':!configured?'Set ANF_REVEL_CLIENT_ID and use HTTPS.':
           requiresMfa?'Enable owner MFA before linking accounts.':verified?'Revel confirmed this installation. Connect your own account.':'Approval missing or unavailable. Account access is blocked.',
         'Callback '+callback].join(' ')
     }catch(err){out.textContent='Could not verify Revel. Check the approved API origin and try again.'}
     finally{button.disabled=false}
   }
   if(catalog.plans.length){
     review(catalog.plans,draft,pin,installed)
     $('#jumpReview').onclick=ev=>{ev.preventDefault();$('#aiReview').scrollIntoView({block:'start'})}
   }
 })
 function review(plans,draft,pin,installed){
   const existing=installed.filter(x=>x.journey&&x.draft===draft.id&&x.share)
   result.insertAdjacentHTML('beforeend',`<section class="panel pad stack" id="aiReview">
     <h2>Review access</h2><label>Destination<input id="aiBase" type="url" value="${e(draft.base|| (plans[0]?.journey?'https://revel-api.eh4.me':''))}" ${plans[0]?.journey?'readonly':''} required></label>
     <small>Check the API hostname before entering a credential. Only selected tools will be saved.</small>
     ${plans.map(p=>`<article class="ai-card stack">
       <label class="check"><input type="checkbox" class="include" ${p.write||p.personal?'':'checked'}>${e(p.title)} · ${p.personal?'Fan consent · Revel OAuth':p.journey==='services'?'Revel links':p.write?'Proposals only':p.auth==='none'?'Public read':'Authenticated read'}</label>
       ${p.journey&&existing.some(x=>x.journey===p.journey)?'<small>Saved · Matching workflows will be reused. <a href="#workflows">Manage</a></small>':''}
       ${p.description?`<small>${e(p.description)}</small>`:''}
       ${p.steps.map((s,i)=>`<div class="stack tight">
       <code>${i+1}. ${s.local?'Local directory · revel.eh4.me':s.method+' '+e(s.path)+' · '+(p.personal?'Fan OAuth':e(s.auth))}</code>
       ${s.bindings.map(b=>`<small>${e(b.name)} ← ${b.from==='form'?'User input':'Step '+(b.from+1)+' · '+e(b.column)}</small>`).join('')}
       <div class="ai-fields"><label>Collection<input class="root" ${p.journey?'readonly':''} placeholder="Root" value="${e(s.root)}"></label>
       <label>Returned fields<input class="columns" ${p.journey?'readonly':''} placeholder="id, title" value="${e(s.columns.join(', '))}"></label></div></div>`).join('')}
       </article>`).join('')}
     <div class="row"><button id="aiSave" class="primary">Review selected tools</button><a href="#workflows">Manual workflow editor</a></div></section>`)
   $('#aiSave').onclick=()=>{
     const items=[]
     for(const [i,card] of [...result.querySelectorAll('.ai-card')].entries()){
       if(!card.querySelector('.include').checked)continue
       const p=plans[i],roots=card.querySelectorAll('.root'),fields=card.querySelectorAll('.columns')
       const steps=p.steps.map((s,j)=>({...s,root:roots[j].value.trim(),columns:csv(fields[j].value)}))
       items.push({journey:p.journey,title:p.title,steps,share:!p.write,propose:p.write})
     }
     if(!items.length)return toast('Select at least one tool.')
     if(items.some(p=>p.steps.some(s=>!s.columns.length||s.columns.length>8)))return toast('Choose 1–8 fields per step.')
     const types=new Set(items.flatMap(p=>p.steps.map(s=>s.auth)).filter(x=>x!=='none'))
     if(types.size>1)return toast('Select one credential type at a time.')
     const base=$('#aiBase').value.trim()
     show('Approve workflow setup',`<form class="stack" autocomplete="off">
       <code>${e(base)}</code>
       ${items.map(p=>`<b>${e(p.title)} · ${p.share?'Scoped read':'Draft only'}</b>${p.steps.map(s=>`<small>${s.local?'Local directory · revel.eh4.me':s.method+' '+e(s.path)} → ${e(s.columns.join(', '))}</small>`).join('')}`).join('')}
       ${types.size?`<label>Upstream ${types.has('bearer')?'bearer token':'X-API-Key'}<input type="password" name="secret" required autocomplete="new-password"></label><small>One restricted credential for this API. ANF encrypts it separately for each workflow.</small>`:''}
       ${proof(state.security.mfa)}
       <label class="check"><input type="checkbox" required>I verified this destination, the data fields and tool permissions.</label>
       <button type="submit" class="primary">Save workflows</button><p class="msg"></p></form>`)
     const f=modal.querySelector('form')
     submit(f,busy,async values=>{
       f.reset()
       const {tools}=await api('savebatch',{...values,items,base,pin,draft:draft.id,confirm:true})
       modal.close()
       if(node.isConnected)verify(tools,draft)
     })
   }
 }
 function verify(tools,draft){
   form.hidden=true
   for(const b of node.querySelectorAll('[data-mode]'))b.disabled=true
   result.innerHTML=`<section class="panel pad stack"><h2>Test reads and connect</h2>
   <p>Workflows saved. Use non-sensitive sample values. Public lookups contact your API. The Revel service directory is local. Writes stay in draft mode.</p>
   ${tools.map(t=>`<div class="ai-card stack"><label class="check"><input class="grant" type="checkbox" ${t.write?'':'checked'}>${e(t.title)} · ${t.write?'Propose only':'Read'}</label>
   ${t.write?'':t.inputs.map(a=>`<label>${e(a.label)} · ${e(a.type)}<input data-key="${e(a.key)}" maxlength="160" autocomplete="off"></label>`).join('')}
   <small role="status">${t.write?'No write test is run.':'Awaiting test'}</small></div>`).join('')}
   <div class="row"><button id="aiTest">Test selected reads</button><button class="primary" id="aiGrant">Create private agent</button></div>
   <small>Choose only tested reads and proposals you want to grant. You can also <a href="#workflows">manage saved workflows</a>.</small></section>`
   const cards=[...result.querySelectorAll('.ai-card')]
   const passed=new Set()
   cards.forEach((card,i)=>card.oninput=ev=>{
     if(ev.target.dataset.key){passed.delete(i);card.querySelector('.ai-sample')?.remove();card.querySelector('small').textContent='Retest changed inputs.'}
   })
   $('#aiTest').onclick=()=>busy($('#aiTest'),async()=>{
     for(const [i,t] of tools.entries()){
       const card=cards[i],out=card.querySelector('small')
       if(!node.isConnected||t.write||!card.querySelector('.grant').checked)continue
       passed.delete(i)
       const input=Object.fromEntries([...card.querySelectorAll('[data-key]')].map(el=>[el.dataset.key,el.value]))
       if(Object.values(input).some(v=>!v.trim())){out.textContent='Fill all sample inputs.';continue}
       out.textContent='Testing…'
       let res
       try{res=await api('startflow',{id:t.id,input})}catch(err){out.textContent=err.message;continue}
       if([...card.querySelectorAll('[data-key]')].some(el=>input[el.dataset.key]!==el.value))continue
       if(res.ok&&!res.review){
         const data=res.results.at(-1)
         card.querySelector('.ai-sample')?.remove()
         if(t.journey){
           const preview=document.createElement('div')
           preview.className='ai-sample stack'
           for(const row of data.rows.slice(0,t.journey==='services'?20:6)){
             const line=document.createElement('div')
             line.textContent=[row.name,row.start,row.venue,row.price,row.currency].filter(x=>x!=null).join(' · ')
             if(row.open?.startsWith('https://revel.eh4.me/')){
               const a=document.createElement('a')
               a.href=row.open;a.target='_blank';a.rel='noopener noreferrer';a.textContent=' Open in Revel ↗'
               line.append(a)
             }
             if(data.kind==='events'&&row.name.length<=160&&tools.some(x=>['details','tickets'].includes(x.journey))){
               const choose=document.createElement('button')
               choose.textContent='Use this event'
               choose.onclick=()=>{
                 tools.forEach((tool,j)=>{
                   if(!['details','tickets'].includes(tool.journey))return
                   const el=cards[j].querySelector('[data-key]')
                   el.value=row.name
                   el.dispatchEvent(new Event('input',{bubbles:true}))
                 })
                 toast('Event selected. Test the reads again for details and ticket options.')
               }
               line.append(choose)
             }
             preview.append(line)
           }
           card.append(preview)
           if(!data.rows.length||['tickets','details'].includes(t.journey)&&data.kind==='events'){
             out.textContent=data.message||'No ticket tiers returned. Try another event.'
             continue
           }
         }
         passed.add(i)
         out.textContent=t.journey?.startsWith('my')?'Configuration checked · Test live data after fan sign-in':'Passed · '+res.results.at(-1).rows.length+' rows returned'
       }else out.textContent='Read failed. Check credentials, inputs and field mapping in Workflows.'
     }
   })
   $('#aiGrant').onclick=()=>{
     const selected=tools.filter((_,i)=>cards[i].querySelector('.grant').checked)
     if(!selected.length||tools.some((t,i)=>selected.includes(t)&&!t.write&&!passed.has(i)))return toast('Select tools and test each selected read first.')
     show('Confirm agent permissions',`<form class="stack" autocomplete="off">
       <label>Agent name<input name="name" value="${e(draft.title.slice(0,55))} · MCP" maxlength="70" required></label>
       ${selected.map(t=>`<b>${e(t.title)} · ${t.write?'Propose only':'Read'}</b><small>${e(t.capability)}</small>`).join('')}
       <label>Lifetime<select name="days"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option></select></label>
       ${state.security.mfa?proof(true):''}
       <button type="submit" class="primary">Approve and create agent</button><p class="msg"></p></form>`)
     const f=modal.querySelector('form')
     submit(f,busy,async values=>{
       f.reset()
       const agent=await api('agent',{...values,days:Number(values.days),ids:selected.map(t=>t.capability)})
       modal.close()
       show('Save your private key',`<p>Save this key now. Enter it only on this ANF console’s OAuth page.</p><code class="key">${e(agent.key)}</code><button data-action="copy">Copy key</button>`)
       result.innerHTML=`<section class="panel pad stack"><h2>Connect your MCP client</h2>
       <p id="aiCheck">Checking tool discovery…</p><code>${e(location.origin)}/mcp</code>
       <button data-action="copyMcp">Copy MCP URL</button>
       <p>Add this HTTPS MCP server in ChatGPT, Claude or an MCP client with a registered callback. Use OAuth and approve only the listed tools. Gemini CLI uses a local OAuth callback.</p>
       <a href="#agents">Manage agent permissions</a></section>`
       const check=await api('testmcp',{id:agent.id})
       if(node.isConnected)$('#aiCheck').textContent=check.error||check.tools.length+' eligible tools. Complete OAuth in your client.'
     })
   }
 }
}
