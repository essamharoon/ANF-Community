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
 const status=await api('aistatus')
 if(!node.isConnected)return
 const $=sel=>node.querySelector(sel)
 const drafts=[...state.drafts]
 node.innerHTML=`<div class="panel pad stack">
 <div class="ai-modes">${modes.map(([id,title])=>`<button type="button" data-mode="${id}">${title}</button>`).join('')}</div>
 <form class="stack" autocomplete="off">
 <label>API source<select id="aiSource">${options(drafts)}<option value="">Discover a website or OpenAPI URL</option></select></label>
 <label id="aiURL">Public HTTPS address<input type="url" placeholder="https://api.example.org/openapi.json"></label>
 <p id="aiHelp"></p>
 <label id="aiAgent">Check an agent<select><option value="">No agent selected</option>${options(state.agents)}</select></label>
 <label>Describe your goal or issue<textarea id="aiGoal" maxlength="700" rows="3" required dir="auto"></textarea></label>
 <small>Leave out credentials, personal information, raw logs and URLs.</small>
 <label class="check" id="aiWrites"><input type="checkbox">Include proposals for writes. Only the owner can send a reviewed request.</label>
 ${status.provider?`<label class="check"><input type="checkbox" id="aiRemote">Use ${e(status.provider)} · ${e(status.model)} for this plan. Send the goal, normalized resource terms, field names and diagnostic codes to the model.</label>`:
 `<div class="tip">Local matching is active. ${status.invalid?'Check the provider configuration.':'For model-assisted planning, set ANF_AI_PROVIDER, ANF_AI_MODEL and the provider credential on the console server.'}</div>`}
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
 form.oninput=reset
 source.onchange=reset
 submit(form,busy,async()=>{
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
       $('#aiURL').hidden=true
       $('#aiURL input').required=false
       $('#aiURL input').disabled=true
     }
     const draft=drafts.find(d=>d.id===source.value),ai=!!$('#aiRemote')?.checked
     if(ai)$('#aiRemote').checked=false
     result.textContent=ai?'Checking the model recommendation…':'Matching operations locally…'
     const response=await api('aiplan',{mode,draft:source.value,goal:goal.value.trim(),writes:$('#aiWrites input').checked,ai,confirm:ai})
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
       const {pin}=await api('flows')
       if(active())review(response.plans,draft,pin)
     }
   }catch(err){if(active())result.textContent=err.message}
 })
 function review(plans,draft,pin){
   result.insertAdjacentHTML('beforeend',`<section class="panel pad stack" id="aiReview">
     <h2>Review access</h2><label>Destination<input id="aiBase" type="url" value="${e(draft.base)}" required></label>
     <small>Check the API hostname before entering a credential. Only selected tools will be saved.</small>
     ${plans.map(p=>`<article class="ai-card stack">
       <label class="check"><input type="checkbox" class="include" ${p.write?'':'checked'}>${e(p.title)} · ${p.write?'Proposals only':p.auth==='none'?'Public read':'Authenticated read'}</label>
       ${p.steps.map((s,i)=>`<div class="stack tight">
       <code>${i+1}. ${s.method} ${e(s.path)} · ${e(s.auth)}</code>
       ${s.bindings.map(b=>`<small>${e(b.name)} ← ${b.from==='form'?'User input':'Step '+(b.from+1)+' · '+e(b.column)}</small>`).join('')}
       <div class="ai-fields"><label>Collection<input class="root" placeholder="Root" value="${e(s.root)}"></label>
       <label>Returned fields<input class="columns" placeholder="id, title" value="${e(s.columns.join(', '))}"></label></div></div>`).join('')}
       </article>`).join('')}
     <div class="row"><button id="aiSave" class="primary">Review selected tools</button><a href="#workflows">Manual workflow editor</a></div></section>`)
   $('#aiSave').onclick=()=>{
     const items=[]
     for(const [i,card] of [...result.querySelectorAll('.ai-card')].entries()){
       if(!card.querySelector('.include').checked)continue
       const p=plans[i],roots=card.querySelectorAll('.root'),fields=card.querySelectorAll('.columns')
       const steps=p.steps.map((s,j)=>({...s,root:roots[j].value.trim(),columns:csv(fields[j].value)}))
       items.push({title:p.title,steps,share:!p.write,propose:p.write})
     }
     if(!items.length)return toast('Select at least one tool.')
     if(items.some(p=>p.steps.some(s=>!s.columns.length||s.columns.length>8)))return toast('Choose 1–8 fields per step.')
     const types=new Set(items.flatMap(p=>p.steps.map(s=>s.auth)).filter(x=>x!=='none'))
     if(types.size>1)return toast('Select one credential type at a time.')
     const base=$('#aiBase').value.trim()
     show('Approve workflow setup',`<form class="stack" autocomplete="off">
       <code>${e(base)}</code>
       ${items.map(p=>`<b>${e(p.title)} · ${p.share?'Scoped read':'Draft only'}</b>${p.steps.map(s=>`<small>${s.method} ${e(s.path)} → ${e(s.columns.join(', '))}</small>`).join('')}`).join('')}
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
   <p>Workflows saved. Use non-sensitive sample values. Each selected read contacts your API. Writes stay in draft mode.</p>
   ${tools.map(t=>`<div class="ai-card stack"><label class="check"><input class="grant" type="checkbox" ${t.write?'':'checked'}>${e(t.title)} · ${t.write?'Propose only':'Read'}</label>
   ${t.write?'':t.inputs.map(a=>`<label>${e(a.label)} · ${e(a.type)}<input data-key="${e(a.key)}" maxlength="160" autocomplete="off"></label>`).join('')}
   <small role="status">${t.write?'No write test is run.':'Awaiting test'}</small></div>`).join('')}
   <div class="row"><button id="aiTest">Test selected reads</button><button class="primary" id="aiGrant">Create private agent</button></div>
   <small>Choose only tested reads and proposals you want to grant. You can also <a href="#workflows">manage saved workflows</a>.</small></section>`
   const cards=[...result.querySelectorAll('.ai-card')]
   const passed=new Set()
   cards.forEach((card,i)=>card.oninput=ev=>{
     if(ev.target.dataset.key){passed.delete(i);card.querySelector('small').textContent='Retest changed inputs.'}
   })
   $('#aiTest').onclick=()=>busy($('#aiTest'),async()=>{
     for(const [i,t] of tools.entries()){
       const card=cards[i],out=card.querySelector('small')
       if(!node.isConnected||t.write||!card.querySelector('.grant').checked)continue
       passed.delete(i)
       const input=Object.fromEntries([...card.querySelectorAll('[data-key]')].map(el=>[el.dataset.key,el.value]))
       if(Object.values(input).some(v=>!v.trim())){out.textContent='Fill all sample inputs.';continue}
       out.textContent='Testing…'
       const res=await api('startflow',{id:t.id,input})
       if(res.ok&&!res.review){
         passed.add(i)
         out.textContent='Passed · '+res.results.at(-1).rows.length+' rows returned'
       }else out.textContent='Read failed. Check credentials, inputs and field mapping in Workflows.'
     }
   })
   $('#aiGrant').onclick=()=>{
     const selected=tools.filter((_,i)=>cards[i].querySelector('.grant').checked)
     if(!selected.length||tools.some((t,i)=>selected.includes(t)&&!t.write&&!passed.has(i)))return toast('Select tools and test each selected read first.')
     show('Confirm agent permissions',`<form class="stack" autocomplete="off">
       <label>Agent name<input name="name" value="${e(draft.title.slice(0,55))} · ChatGPT" maxlength="70" required></label>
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
       result.innerHTML=`<section class="panel pad stack"><h2>Connect to ChatGPT</h2>
       <p id="aiCheck">Checking tool discovery…</p><code>${e(location.origin)}/mcp</code>
       <button data-action="copyMcp">Copy MCP URL</button>
       <p>Open ChatGPT Plugins, add a custom MCP server with OAuth and approve only the listed tools on this console.</p>
       <a href="#agents">Manage agent permissions</a></section>`
       const check=await api('testmcp',{id:agent.id})
       if(node.isConnected)$('#aiCheck').textContent=check.error||check.tools.length+' eligible tools. Complete OAuth in ChatGPT.'
     })
   }
 }
}
