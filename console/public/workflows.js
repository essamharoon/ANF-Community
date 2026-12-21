import {display} from './studio.js'

const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const button=(id,text,style='')=>`<button type="button" id="${id}" class="${style}">${e(text)}</button>`
const option=(id,name,active)=>`<option value="${e(id)}" ${id===active?'selected':''}>${e(name)}</option>`
const authName={none:'No credential',bearer:'Bearer token',apiKey:'X-API-Key'}
const csv=v=>v.split(',').map(s=>s.trim()).filter(Boolean)
const message=error=>error==='outcome_uncertain'?'Outcome unknown. Check the destination using the reference before taking any further action.':
 error==='rate_limited'?'Rate limit reached. Wait one minute before starting again.':
 'Unable to run this step. Check input values, credentials and the response fields. Linked steps need exactly one record.'
function control(a,disabled=false){
 const choices=a.options||(a.type==='boolean'?['true','false']:null)
 const number=['integer','number'].includes(a.type)
 const type=number?'number':['email','date'].includes(a.format)?a.format:'text'
 const attr=`name="${e(a.key)}" required ${disabled?'disabled':''}`
 const field=choices?`<select ${attr}><option value="">Choose…</option>${choices.map(c=>option(c,c)).join('')}</select>`:
   `<input ${attr} type="${type}" maxlength="${Math.min(a.maxLength??160,160)}" minlength="${a.minLength??1}" ${number?`step="${a.type==='integer'?1:'any'}" min="${a.minimum??''}" max="${a.maximum??''}"`:''}>`
 return `<label>${e(a.label)}${field}</label>`
}
function outline(steps){
 return steps.map((op,i)=>`<div class="wf-summary"><b>${i+1} · ${e(op.label)}</b>
   <code>${op.method} ${e(op.path)}</code>
   <small>${e(authName[op.auth])} · ${e(op.root||'root')} → ${e(op.columns.join(', '))}</small>
   ${op.args.map(a=>`<small>${e(a.name)} (${a.in}) ← ${a.key?'Form · '+e(a.key):'Step '+(a.from+1)+' · '+e(a.column)}</small>`).join('')}</div>`).join('')
}
export async function mountFlows(node,{state,api,busy,toast,show,modal,selected,choice}){
 const $=s=>node.querySelector(s)
 const m=s=>modal.querySelector(s)
 const data=await api('flows')
 let proposals=await api('suggestions')
 if(!node.isConnected)return
 const sources=state.drafts.filter(d=>d.workflowCount).concat(data.sandbox)
 const act=(sel,fn)=>$(sel).onclick=ev=>busy(ev.currentTarget,fn)
 const local=p=>p.draft==='sandbox'
 function verify(title,html,submit,callback,scheme='none'){
   show(title,`<form id="wfProof" class="stack" autocomplete="off">
     ${html}
     ${scheme!=='none'?`<label>API credential · ${e(authName[scheme])}<input type="password" name="secret" required maxlength="4096" autocomplete="new-password" placeholder="Raw value only"></label><small>Use a narrowly scoped service credential. ANF encrypts it and sends it only to this API.</small>`:''}
     <label>Console access key<input name="key" type="password" required autocomplete="off"></label>
     ${state.security.mfa?'<label>Fresh authenticator or recovery code<input name="code" required autocomplete="one-time-code"></label>':''}
     <label class="check"><input type="checkbox" name="confirm" required>I reviewed and authorize this action.</label>
     <button class="primary" id="wfConfirm">${e(submit)}</button><p class="msg warn" role="alert"></p></form>`)
   const f=m('#wfProof')
   modal.addEventListener('close',()=>f.reset(),{once:true})
   f.onsubmit=ev=>{
     ev.preventDefault();ev.stopPropagation()
     const payload={...Object.fromEntries(new FormData(f)),confirm:true}
     busy(m('#wfConfirm'),async()=>{
       f.elements.key.value=''
       if(f.elements.secret)f.elements.secret.value=''
       if(f.elements.code)f.elements.code.value=''
       await callback(payload)
     })
   }
 }
 async function reload(id){
   Object.assign(data,await api('flows'))
   proposals=await api('suggestions')
   if(!node.isConnected)return
   const plan=data.plans.find(p=>p.id===id)
   if(plan)run(plan)
   else list()
 }
 function list(){
   node.innerHTML=`${proposals.length?`<section class="panel pad stack"><h2>Agent proposals</h2>
     <p>Review these inputs before running any steps. Nothing has been submitted.</p>
     ${proposals.map((s,i)=>`<div class="item"><div class="grow"><b>${e(data.plans.find(p=>p.id===s.plan)?.title)}</b>
       <small>${e(s.name)} · ${e(s.id)} · Expires ${e(new Date(s.until).toLocaleTimeString())}</small></div>
       ${button('inspect'+i,'Inspect')}${button('dismiss'+i,'Dismiss')}</div>`).join('')}</section>`:''}
   <div class="panel pad stack">
    <div class="apart"><div><div class="over">Community</div><h2>Create a workflow</h2></div><a href="#importer" class="btn">Import OpenAPI</a></div>
    <div class="controls"><label>Application<select id="wfApp">${sources.map(d=>option(d.id,d.title,selected)).join('')}</select></label>
    ${button('wfCreate','Build workflow','primary')}</div>
    <small>Use a supported OpenAPI draft or the built-in inventory simulation. Reimport older files to generate form fields.</small></div>
    <div class="panel"><div class="head apart"><h2>Saved workflows</h2><span class="badge">${data.plans.length}</span></div>
    ${data.plans.map((p,i)=>`<div class="item"><div class="grow"><b>${e(p.title)}</b><small>${p.steps.length} step(s) · ${local(p)?'Simulation':e(authName[p.auth])} · ${p.propose?'Agent proposals · Owner approval':p.write?'Approval required':p.share?'Scoped read':'Owner only'}</small></div>${button('wfOpen'+i,'Open')}</div>`).join('')||'<p class="pad">No saved workflows. Start with the simulation to try a two-step approval without contacting an external API.</p>'}</div>`
   proposals.forEach((s,i)=>{
     act('#inspect'+i,()=>run(data.plans.find(p=>p.id===s.plan),s))
     act('#dismiss'+i,async()=>{await api('dismissproposal',{id:s.id});await reload()})
   })
   act('#wfCreate',()=>design(sources.find(d=>d.id===$('#wfApp').value)))
   data.plans.forEach((p,i)=>act('#wfOpen'+i,()=>run(p)))
 }
 async function design(source,template,choice){
   const demo=source.id==='sandbox'
   const rows=demo?source.rows:(await api('spec',{id:source.id})).filter(r=>r.flow)
   if(!node.isConnected)return
   if(!rows.length){list();return toast('No supported operations. Reimport the API.')}
   let steps=[]
   node.innerHTML=`<div class="apart">${button('wfBack','← Workflows')}<b>${e(source.title)}</b></div>
   <div class="wf-grid">
   <div class="stack"><div class="panel pad stack">
    <label>Workflow name<input id="wfName" maxlength="70" value="${e(template?.title||(choice?rows.find(r=>r.path===choice.path&&r.method===choice.method)?.title.slice(0,70):null)||(demo?'Reserve a product':source.title))}"></label>
    <label>HTTPS base URL<input id="wfBase" type="url" value="${e(template?.base||source.base)}" ${demo?'readonly':''}></label>
    ${demo?'<p class="tip">Local simulation. No API calls or stock changes.</p>':'<small>Pick an authorized public HTTPS endpoint. Never put credentials in a URL or field.</small>'}
   </div><div id="wfSteps" class="stack"></div>
   <div class="panel pad controls"><label>Next operation<select id="wfNext">${rows.map((r,i)=>option(i,r.method+' '+r.path+' · '+r.title)).join('')}</select></label>${button('wfAdd','Add step')}</div>
   </div><div class="stack wf-side"><div class="panel pad stack"><div class="over">Form preview</div><h2 id="wfHeading"></h2>
   <div id="wfPreview" class="stack"></div><div id="wfPolicy" class="tip"></div>
   <label class="check" id="wfVisibility"><input type="checkbox" id="wfShare">Allow scoped agents to run this read and receive its final result</label>
   <label class="check" id="wfDraft"><input type="checkbox" id="wfPropose">Allow selected agents to propose a draft for owner review. Only the owner can send it.</label>
   ${button('wfReview','Review workflow','primary')}</div>
   <small>Up to four steps on one API. POST, PUT or DELETE must come last. Linked fields use a single record from an earlier read.</small></div></div>`
   act('#wfBack',()=>reload())
   const add=(row,saved)=>{
     const label=saved?.label||row.title.slice(0,70)
     const bindings=row.flow.args.map(a=>{
       const prev=saved?.args.find(v=>v.name===a.name)
       const link=prev&&!prev.key?prev.from+'|'+prev.column:demo&&a.name==='productId'&&steps.length?'0|productId':a.required||prev?'form':'skip'
       return {name:a.name,link,label:template?.inputs.find(x=>x.key===prev?.key)?.label||(demo?({sku:'Product code',quantity:'Quantity'})[a.name]:null)||a.name}
     })
     steps.push({row,label,columns:(saved?.columns||row.flow.suggestions.slice(0,8)).join(', '),root:saved?.root??row.flow.collection??'',bindings})
   }
   if(template)for(const op of template.steps)add(rows.find(r=>r.path===op.path&&r.method===op.method),op)
   else if(demo)rows.forEach(r=>add(r))
   else if(choice){
     const row=rows.find(r=>r.path===choice.path&&r.method===choice.method)
     if(!row){list();return toast('Operation unavailable. Reimport the API.')}
     add(row)
   }else add(rows[0])
   function choices(i,k,b){
     const a=steps[i].row.flow.args[k]
     const all=[['form','Form field'],...(!a.required?[['skip','Omit']]:[])]
     steps.slice(0,i).forEach((prev,j)=>csv(prev.columns).slice(0,8).forEach(c=>all.push([j+'|'+c,`Step ${j+1} · ${c}`])))
     if(!all.some(([v])=>v===b.link))b.link='form'
     return all.map(([v,t])=>option(v,t,b.link)).join('')
   }
   function preview(){
     const post=!!steps.length&&steps.at(-1).row.method!=='GET'
     const inputs=steps.flatMap((s,i)=>s.bindings.map((b,k)=>b.link==='form'?control({...s.row.flow.args[k],key:'s'+(i+1)+'_'+b.name,label:b.label},true):''))
     $('#wfHeading').textContent=$('#wfName').value
     $('#wfPreview').innerHTML=inputs.join('')||'<p>No form inputs required.</p>'
     $('#wfVisibility').hidden=demo||post
     $('#wfDraft').hidden=demo||!post
     if(!post||demo)$('#wfPropose').checked=false
     if(post||demo)$('#wfShare').checked=false
     $('#wfPolicy').textContent=post?'Owner only · Review every submission before sending.':'Read only · All selected requests must be free of side effects.'
     $('#wfAdd').disabled=steps.length>=4||post
     $('#wfNext').disabled=$('#wfAdd').disabled
     $('#wfReview').disabled=!steps.length
   }
   function draw(){
     $('#wfSteps').innerHTML=steps.map(({row,label,columns,root,bindings},i)=>`<div class="panel pad stack wf-op">
     <div class="apart"><b>Step ${i+1} · ${row.method}</b><span class="badge">${e(authName[row.flow.auth])}</span>${button('wfRemove'+i,'Remove','plain warn')}</div>
     <code>${e(row.path)}</code><label>Step label<input data-prop="label" maxlength="70" value="${e(label)}"></label>
     ${bindings.map((b,k)=>`<div class="wf-map controls"><label>${e(b.name)} · ${e(row.flow.args[k].type)}<select>${choices(i,k,b)}</select></label>
       <label ${b.link!=='form'?'hidden':''}>Form label<input maxlength="70" value="${e(b.label)}"></label></div>`).join('')}
     <label>Collection path<input data-prop="root" placeholder="Leave blank for root" value="${e(root)}"></label>
     <label>Result fields<input data-prop="columns" value="${e(columns)}" placeholder="id, name, status"></label>
     ${row.flow.noContent?'<small>For HTTP 204 use status as the result field.</small>':''}</div>`).join('')
     node.querySelectorAll('.wf-op').forEach((el,i)=>{
       const s=steps[i]
       $('#wfRemove'+i).onclick=()=>{steps.splice(i,1);for(const later of steps.slice(i))for(const b of later.bindings)if(b.link.includes('|'))b.link='form';draw()}
       for(const input of el.querySelectorAll('[data-prop]')){
         input.oninput=()=>{s[input.dataset.prop]=input.value;preview()}
         if(input.dataset.prop==='columns')input.onchange=()=>{
           for(let j=i+1;j<steps.length;j++)steps[j].bindings.forEach((b,k)=>{
             const select=node.querySelectorAll('.wf-op')[j].querySelectorAll('.wf-map select')[k]
             select.innerHTML=choices(j,k,b)
             select.onchange()
           })
         }
       }
       el.querySelectorAll('.wf-map').forEach((line,k)=>{
         const field=line.querySelector('input'),select=line.querySelector('select'),b=s.bindings[k]
         select.onchange=()=>{b.link=select.value;field.parentElement.hidden=b.link!=='form';preview()}
         field.oninput=()=>{b.label=field.value;preview()}
       })
     })
     preview()
   }
   $('#wfName').oninput=preview
   $('#wfAdd').onclick=()=>{add(rows[Number($('#wfNext').value)]);draw()}
   draw()
   $('#wfReview').onclick=()=>{
     const config={title:$('#wfName').value,base:$('#wfBase').value,draft:source.id,share:$('#wfShare').checked,propose:$('#wfPropose').checked,pin:data.pin,
       steps:steps.map(({row,label,columns,root,bindings})=>({path:row.path,method:row.method,label,columns:csv(columns),root:root.trim(),
         bindings:bindings.filter(b=>b.link!=='skip').map(({name,link,label})=>link==='form'?{name,from:link,label}:{name,from:Number(link.split('|')[0]),column:link.split('|')[1]})}))}
     const schemes=new Set(steps.map(s=>s.row.flow.auth).filter(k=>k!=='none'))
     if(schemes.size>1)return toast('Choose one authentication scheme.')
     if(!config.title.trim()||!config.base||config.steps.some(s=>!s.label.trim()||!s.columns.length||s.columns.length>8))return toast('Check the name, destination, labels and result fields.')
     const summary=config.steps.map((s,i)=>({...s,auth:steps[i].row.flow.auth,args:s.bindings.map(b=>({...b,in:steps[i].row.flow.args.find(a=>a.name===b.name).in,key:b.from==='form'?b.label:null}))}))
     verify('Review workflow',`<b>${e(config.title)}</b><code>${e(config.base)}</code>${outline(summary)}
      <p>${demo?'Simulation only.':config.propose?'Agents may draft only. Review and approve each write in this console.':config.share?'Eligible for scoped agent keys. Review permissions and the final response fields.':'Only your owner account can run this workflow.'} Saving makes no upstream calls.</p>`,'Save workflow',async proof=>{
       const {id}=await api('saveflow',{...config,...proof})
       modal.close();toast('Workflow saved');await reload(id)
     },[...schemes][0])
   }
 }
 function run(p,suggestion){
   const demo=local(p)
   const originals=p.write&&!demo?data.reversible.filter(r=>r.base===p.base&&r.path!==p.steps.at(-1).path):[]
   node.innerHTML=`<div class="apart">${button('wfBack','← Workflows')}<div class="row">${button('wfCopy','Use as template') }${p.auth!=='none'?button('wfRotate','Rotate credential'):''}${button('wfDelete','Delete','warn')}</div></div>
    <div class="wf-grid"><div class="panel pad stack">
    <div class="over">${demo?'Local simulation':p.write?'Requires approval':p.share?'Scoped read':'Owner only'}</div>
    <h2>${e(p.title)}</h2>
    ${suggestion?`<p class="tip">Proposed by ${e(suggestion.name)} · Verify the inputs and destination below before starting. Review runs any preceding reads.</p><pre>${e(JSON.stringify(suggestion.input,null,2))}</pre>`:''}
    <form class="stack" id="wfRun" autocomplete="off">${p.inputs.map(a=>control(a)).join('')}
    ${!suggestion&&originals.length?`<label>Compensate a previous write<select id="wfParent"><option value="">No · separate request</option>${originals.map(r=>`<option value="${e(r.id)}">${e(r.title+' · '+r.id)}</option>`).join('')}</select></label><small>Only link an operation that actually reverses the selected write. Check the destination and identifiers before approving.</small>`:''}
    <button class="primary">${p.write?'Review submission':'Run workflow'}</button></form>
    <small>${demo?'Only synthetic data is used.':p.write?'Runs reads and prepares the final write for confirmation.':'Retrieves the selected data.'}</small></div>
    <div class="panel pad stack"><h2>Workflow steps</h2><code>${e(p.base)}</code>${outline(p.steps)}
      ${p.share||p.propose?`<small>Agent capability</small><code>flow-${p.id}.${p.propose?'prepare':'run'}</code><a href="#agents">Manage agent keys →</a>`:''}</div></div>
    <div id="wfResults" class="stack" aria-live="polite"></div>`
   act('#wfBack',()=>reload())
   act('#wfCopy',()=>design(sources.find(d=>d.id===p.draft),p))
   for(const rotate of [true,false]){
     if(rotate&&p.auth==='none')continue
     $(rotate?'#wfRotate':'#wfDelete').onclick=()=>verify(rotate?'Rotate credential':'Delete workflow',`<b>${e(p.title)}</b><code>${e(p.base)}</code>
      <p>This removes previous agent grants and outstanding approvals for this workflow.</p>`,rotate?'Replace credential':'Delete workflow',async proof=>{
       const res=await api(rotate?'rotateflow':'deleteflow',{...proof,id:p.id,pin:data.pin})
       modal.close();await reload(res.id)
     },rotate?p.auth:'none')
   }
   const form=$('#wfRun'),out=$('#wfResults')
   if(suggestion)for(const field of form.querySelectorAll('input,select')){
     field.value=suggestion.input[field.name]
     field.disabled=true
   }
   const result=r=>`<section class="panel pad stack">${display(r)}</section>`
   let reviewId
   form.oninput=()=>{
     if(reviewId)api('cancelflow',{id:reviewId}).catch(()=>{})
     reviewId=null
     out.innerHTML=''
   }
   form.onsubmit=ev=>{
     ev.stopPropagation();ev.preventDefault()
     const input=Object.fromEntries(new FormData(form))
     busy(form.querySelector('button'),async()=>{
       out.textContent='Checking inputs and permissions…'
       for(const field of form.querySelectorAll('input,select'))field.disabled=true
       let res
       try{res=await api('startflow',{id:p.id,proposal:suggestion?.id,input,compensates:$('#wfParent')?.value})}
       catch(err){out.textContent='Unable to prepare this workflow.';throw err}
       finally{for(const field of form.querySelectorAll('input,select'))field.disabled=!!suggestion}
       if(!out.isConnected)return
       if(!res.ok){out.textContent=message(res.error);return}
       out.innerHTML=res.results.map(result).join('')
       const r=res.review
       reviewId=r?.id
       if(r){
         const summary=`<code>${e(r.method)} ${e(r.url)}</code><pre>${r.body===null?'No request body':e(JSON.stringify(r.body,null,2))}</pre>
         ${r.compensates?'<b>Compensates '+e(r.compensates)+'</b>':''}<small>Reference · ${e(r.id)}<br>Expires ${e(new Date(r.until).toLocaleTimeString())}</small>`
         out.insertAdjacentHTML('beforeend',`<div class="panel pad stack" id="wfPending"><h2>${demo?'Simulated request':'Confirm the exact request'}</h2>${summary}
         <div class="row">${button('wfApprove',demo?'Approve simulation':'Approve write','primary')}${button('wfCancel','Cancel')}</div></div>`)
         act('#wfCancel',async()=>{await api('cancelflow',{id:r.id});reviewId=null;out.textContent='Cancelled. No write was sent.'})
         $('#wfApprove').onclick=()=>verify(demo?'Confirm simulation':'Confirm write',summary,demo?'Run simulation':'Send approved request',async proof=>{
           let response
           try{response=await api('commitflow',{...proof,id:r.id})}
           catch(err){
             if(err instanceof TypeError||err instanceof SyntaxError){
               modal.close()
               out.textContent=message('outcome_uncertain')+' Reference · '+r.id
               return
             }
             throw err
           }
           reviewId=null
           modal.close()
           if(!out.isConnected)return
           $('#wfPending')?.remove()
           out.insertAdjacentHTML('beforeend',response.ok?result(response.result):`<p class="tip">${e(message(response.error))} Reference · ${e(r.id)}</p>`)
         })
       }
       out.scrollIntoView({block:'nearest'})
     })
   }
 }
 const source=choice&&sources.find(d=>d.id===choice.id)
 if(source)await design(source,null,choice)
 else list()
}
