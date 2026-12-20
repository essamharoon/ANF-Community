import {renderView,relatedRead} from "./views.js"
// Console-only presentation. Only the server can authorize a binding.
const e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const example={openapi:'3.0.3',info:{title:'Sample posts',version:'1'},servers:[{url:'https://jsonplaceholder.typicode.com'}],
  paths:{'/posts/{id}':{get:{summary:'Find a post',parameters:[{in:'path',name:'id',required:true,schema:{type:'integer'}}],responses:{200:{description:'Post',content:{'application/json':{schema:{type:'object',properties:{title:{type:'string'},id:{type:'integer'},body:{type:'string'},userId:{type:'integer'}}}}}}}}},
    '/posts':{get:{summary:'Browse posts',responses:{200:{description:'Posts'}}}},
    '/posts/{id}/comments':{get:{summary:'Find comments',parameters:[{in:'path',name:'id',required:true,schema:{type:'integer'}}],responses:{200:{description:'Comments'}}}}}}
const cols=s=>s.split(',').map(x=>x.trim()).filter(Boolean)
export function display({presentation:p,rows,truncated}){
 if(p.fields)return renderView({presentation:p,rows,truncated})
 const cell=(r,k)=>e(r[k]??'—')
 const accent=/^#[0-9a-f]{6}$/i.test(p.color)?p.color:'#09694d'
 const table=`<div class="scroll"><table><thead><tr>${p.columns.map(k=>`<th>${e(k)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${p.columns.map(k=>`<td>${cell(r,k)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
 const cards=`<div class="results">${rows.map(r=>`<div class="panel pad stack tight"><h3>${cell(r,p.columns[0])}</h3>${p.columns.slice(1).map(k=>`<div><small>${e(k)}</small>${cell(r,k)}</div>`).join('')}</div>`).join('')}</div>`
 return `<div class="output stack" style="--accent:${accent}"><div class="apart"><h3>${e(p.title)}</h3><small>${rows.length} shown${truncated?' · more results available':''}</small></div>${!rows.length?'<p>No results</p>':p.layout==='table'?table:cards}</div>`
}
export function mapping(app){
 if(!app)return '<p>Unpublish all operations for this application.</p>'
 return `<div class="mapped stack tight"><b>${e(app.service)}</b>${app.ops.map(o=>`<div class="panel pad stack tight"><b>${e(o.label)} · ${e(app.service)}.${e(o.name)}</b><code>GET ${e(app.base+o.path)}</code><small>${relatedSummary(o,app.base)}${o.anonymous?"Reviewed anonymous GET · no credentials<br>":""}Inputs · ${e(o.args.map(a=>a.name+' ('+a.in+', '+a.type+')').join(', ')||'None')}<br>Output · ${e(o.root||'root')} → ${e(o.columns.join(', '))}<br>Layout · ${e(o.layout)} · ${e(o.color)}<br>Scope · ${e(app.service+':'+o.name+':read')}</small></div>`).join('')}</div>`
}
function relatedSummary(op,base){
 const rel=relatedRead(op)
 if(!rel)return ''
 const arg=rel.args[0]
 return `Related GET · ${e(base+rel.path)}<br>${e(rel.source)} → ${e(arg.name)} (${e(arg.in)}) · ${e(rel.root||'root')} → ${e(rel.fields.join(', '))} → ${e(rel.output)} · up to five results<br>`
}
function relatedOptions(candidates,config){
 if(!candidates.length)return ''
 const input=(key,label,placeholder)=>`<label>${label}<input data-related="${key}" placeholder="${e(placeholder)}" value="${e(key==='fields'?config?.fields.join(', '):config?.[key])}"></label>`
 return `<details class="relatedLookup" ${config?'open':''}><summary>Add related data from another GET</summary>
 <div class="stack"><small>Use a visible field to look up details from the same API. ANF sends one extra GET per distinct value for up to five results.</small>
 <label>Related operation<select data-related="path"><option value="">No extra request</option>${candidates.map(r=>`<option value="${e(r.path)}" ${config?.path===r.path?'selected':''}>${e(r.title)} · GET ${e(r.path)}</option>`).join('')}</select></label>
 <div class="stack" data-related-fields ${config?'':'hidden'}>
 <small data-related-hint></small>
 <div class="controls"><label>Source field<select data-related="source"></select></label>${input('root','Related collection path','Blank for root')}</div>
 <div class="controls">${input('fields','Related fields in order','name, region.code')}${input('output','New output name','location')}</div>
 <small>One to eight scalar fields are combined in order into one text value. Multiple matches are separated by commas.</small>
 <label class="check"><input type="checkbox" data-related-consent>I verified this extra GET permits anonymous public use and is safe to send. I will test both reads.</label>
 </div></div></details>`
}
const steps=[
 ['Discover','Start with your website','Enter a website or OpenAPI URL, upload JSON or use the sample.'],
 ['Select','Select operations','Check the API host. Search the list and choose the reads your agent needs.'],
 ['Inputs','Configure inputs','Choose what the agent must send. Leave unused optional inputs unchecked.'],
 ['Response','Configure response','Choose the collection and the public fields an agent can see.'],
 ['Test','Test your API','Preview real data before publication. Anonymous reviews need a successful test for each operation.'],
 ['Review','Review and publish','Check the exact destination, inputs and outputs. Publication requires a separate owner approval.'],
 ['Connect','Connect an agent','Test your published read and grant access to a trusted client.']
]
export function progress(n){
 const [,heading,help]=steps[n-1]
 return `<div class="panel pad stack journeyHeader">
 <ol aria-label="API setup">${steps.map(([name],i)=>`<li ${i+1===n?'aria-current="step"':i<n?'class="done"':''}><span>${i+1<n?'✓':i+1}</span>${name}</li>`).join('')}</ol>
 <div class="stack tight"><div class="over">Step ${n} of ${steps.length}</div><h2 tabindex="-1">${heading}</h2><p>${help}</p></div></div>`
}
export function configure(node,d,active,rows,submit,test,stage){
 const safe=rows.filter(r=>r.args)
 if(!safe.length){node.innerHTML='<div data-stage="2" class="tip">No supported public reads. Review the reasons below or open Workflows for authenticated operations.</div>';return}
 const sample=d.base===example.servers[0].url
 const selected=new Map()
 const slug=d.title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^[^a-z]+/,'').slice(0,36)
 const service=slug.length>1?slug:'my-api'
 node.innerHTML=`<form class="stack" id="publish" novalidate>
 <section class="panel pad stack" data-stage="2">
 <div class="controls"><label>Application ID<input required name="service" value="${e(active?.service||service)}" ${active?'readonly':''} pattern="[a-z][a-z0-9\\-]{1,35}"></label>
 <label style="flex:2">Public HTTPS base URL<input type="url" name="base" required placeholder="https://api.example.com/v1" value="${e(active?.base||d.base)}"></label></div>
 <div class="apart"><b id="summary"></b><button type="button" id="continue" class="primary">Next · Inputs →</button></div>
 <div id="selection" class="row"></div><small class="warn" role="alert"></small></section>
 <div class="stack" id="bindings" data-stage="3 4 5" hidden></div>
 <section class="panel pad stack" data-stage="6" hidden>
 <div id="reviewSummary"></div>
 <div class="tip">Only public, non-sensitive JSON data is supported. Confirm that these reads have no side effects. ${active?'Replacing the mapping removes previous agent grants for this app.':''}</div>
 <label class="check"><input required type="checkbox" name="confirm">I reviewed the destination and selected public fields.</label>
 <button class="primary" id="request-publication">Request publication</button></section></form>`
 const form=node.querySelector('form'),box=form.querySelector('#bindings'),request=form.querySelector('#request-publication')
 const footer=document.querySelector('#journeyFoot'),next=footer.querySelector('#next')
 const warning=form.querySelector('[role=alert]'),error=footer.querySelector('[role=alert]')
 const reads=()=>[...selected.values()].map(read=>read())
 const base=()=>form.elements.base.value.trim()
 let current=2
 function refresh(){
   form.elements.confirm.checked=false
   form.querySelector('#summary').textContent=selected.size+' of 12 reads selected'
   form.querySelector('#continue').disabled=!selected.size
   const selection=form.querySelector('#selection')
   selection.innerHTML=reads().map((op,i)=>`<button type="button" data-remove="${i}" aria-label="Remove ${e(op.path)}">${e(op.path)} ×</button>`).join('')
   selection.onclick=event=>{
     const index=event.target.dataset.remove
     if(index===undefined)return
     selected.delete([...selected.keys()][index])
     box.children[index].remove()
     refresh()
   }
   if(!selected.size)selection.innerHTML='<small>Choose an operation below to begin.</small>'
   warning.textContent=''
 }
 function validate(){
   const ops=reads()
   if(current===2){
     if(!ops.length)return 'Choose at least one read.'
     if(!form.elements.service.checkValidity())return 'Use 2–36 lowercase letters, digits or hyphens. Start with a letter.'
     if(!/^https:\/\/[a-z0-9.-]+(?:\/[a-z0-9_~./-]*)?$/i.test(base()))return 'Enter the public HTTPS API base without credentials, port or query.'
   }
   for(const [i,op] of ops.entries()){
     const el=box.children[i]
     if(current===3){
       if(el.querySelector('[data-anonymous]')&&!op.anonymous)return op.path+' · Verify anonymous access before continuing.'
       if(!/^[a-z][a-zA-Z0-9]{0,39}$/.test(op.name)||!op.label||ops.some((x,j)=>i!==j&&x.name===op.name))
         return op.path+' · Set a display name and unique action ID starting with a lowercase letter, followed by letters or digits.'
     }
     if(current===4){
       if(op.related){
         const {source,fields,output,confirm}=op.related
         if(!op.columns.includes(source))return 'Choose a source field from your visible fields.'
         if(op.columns.length>7||op.columns.includes(output)||!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(output))return 'Reserve one field for a unique output name starting with a letter.'
         if(!fields.length||fields.length>8||new Set(fields).size!==fields.length)return 'Choose 1–8 different related fields.'
         if(!confirm)return 'Confirm the additional public GET under Add related data.'
       }
       if(!op.columns.length||op.columns.length>8||new Set(op.columns).size!==op.columns.length)return op.path+' · Choose 1–8 different public fields.'
       if([...op.columns,...(op.root?[op.root]:[])].some(k=>!k.split('.').every(part=>/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(part))))return op.path+' · Use field names separated by dots, without array indexes.'
     }
     if(current>=5&&(op.anonymous||op.related)&&!(el.testUntil>Date.now()))return op.path+' · Run Test API successfully on this mapping before continuing.'
   }
 }
 function move(n){
   const msg=n>current&&validate()
   warning.textContent=error.textContent=''
   if(msg){
     const alert=current===2?warning:error
     alert.textContent=msg
     alert.scrollIntoView({block:'center'})
     return
   }
   current=n
   footer.hidden=n<3
   next.hidden=n===6
   if(n<6)next.textContent='Next · '+steps[n][0]+' →'
   if(n===5)reads().forEach((op,i)=>{
     box.children[i].querySelector('[data-destination]').textContent='GET '+base()+op.path+(op.related?' + GET '+base()+op.related.path:'')
   })
   if(n===6){
     form.elements.confirm.checked=false
     form.querySelector('#reviewSummary').innerHTML=mapping({service:form.elements.service.value,base:base(),ops:reads().map((op,i)=>({...op,args:box.children[i].args(),
       columns:op.related?[...op.columns,op.related.output]:op.columns,related:op.related&&{...op.related,args:rows.find(x=>x.method==='GET'&&x.path===op.related.path).args.filter(a=>a.required)}}))})
   }
   stage(n)
 }
 footer.querySelector('#back').onclick=()=>move(current-1)
 next.onclick=()=>move(current+1)
 form.querySelector('#continue').onclick=()=>move(3)
 function insert(r,op){
   if(!r||selected.has(r.path)||selected.size>=12)return
   const el=document.createElement('section')
   el.className='binding panel pad stack'
   el.dataset.path=r.path
   const key=r.title.replace(/[^a-zA-Z0-9 ]/g,' ').trim().replace(/ +([a-zA-Z0-9])/g,(_,c)=>c.toUpperCase()).replace(/^([A-Z])/,c=>c.toLowerCase()).slice(0,40)
   const action=/^[a-z]/.test(key)?key:'read'+(selected.size+1)
   const candidates=safe.filter(x=>x.path!==r.path&&x.args.filter(a=>a.required).length===1)
   const config=relatedRead(op)
   const fields=op?.columns.filter(k=>k!==config?.output).join(', ')||(sample?'title, id, body':'')
   el.innerHTML=`<div><h3>${e(r.title)}</h3><code>GET ${e(r.path)}</code></div>
   <div data-stage="3" class="stack">
   <div class="controls"><label>Action ID<input data-k="name" required maxlength="40" value="${e(op?.name||action)}" placeholder="listProducts"></label>
   <label>Display name<input data-k="label" required maxlength="70" value="${e(op?.label||r.title.slice(0,70))}"></label></div>
   ${r.review?`<div class="tip">${e(r.review)}<label class="check"><input required type="checkbox" data-anonymous>I verified that this operation permits anonymous access to public data. Test before requesting publication.</label></div>`:''}
   <div><div class="over">Agent inputs · <span data-count></span></div><div class="paramGrid">${r.args.length?r.args.map(a=>`<label class="check"><input type="checkbox" data-param value="${e(a.name)}" ${a.required?'disabled checked':op?.args.some(x=>x.name===a.name)?'checked':''}>${e(a.name)} · ${a.in} · ${a.type} ${a.required?'(required)':'(optional)'}</label>`).join(''):'<small>No inputs needed</small>'}</div><small>Every selected input must be supplied at run time. ${r.omitted?.length?'Unsupported optional inputs omitted (complex, sensitive or routing fields) · '+e(r.omitted.join(', ')):''}</small></div>
   </div><div data-stage="4" class="stack" hidden>
   <p>For a list inside a JSON property, enter its path, such as <code>data.items</code>. Leave the path blank for a root object or list.</p>
   <div class="controls"><label>Collection path<input data-k="root" placeholder="Blank for root, or data.items" value="${e(op?.root??r.collection??'')}"></label>
   <label style="flex:2">Visible fields in order<input data-k="columns" required placeholder="name, category.name, status" value="${e(fields)}"></label></div>
   ${r.suggestions?.length?`<div class="row suggestions"><small>From response schema</small>${r.suggestions.map(k=>`<button type="button" data-suggestion="${e(k)}">${e(k)}</button>`).join('')}</div>`:''}
   <small>Choose up to eight scalar JSON fields. The first field is the card title. All other data stays hidden.</small>
   ${relatedOptions(candidates,config)}
   <details><summary>Appearance · layout and accent</summary><div class="controls"><label>Layout<select data-k="layout"><option value="cards">Cards</option><option value="table" ${op?.layout==='table'?'selected':''}>Table</option></select></label>
   <label>Accent<input type="color" data-k="color" value="${e(op?.color||'#09694d')}"></label></div>
   </details><div class="over">Layout preview · example values</div><div class="preview"></div>
   </div><div data-stage="5" class="stack" hidden><code data-destination></code>
   <small>Check the host under <a class="link" href="#security" target="_blank" rel="noopener">Security ↗</a> if approval is needed. Return to this tab to keep your work.</small><small>Send a real GET without credentials. Use public sample values only. The preview shows up to three rows of selected fields.</small>
   <div class="controls" data-samples></div>
   <label class="check"><input type="checkbox" data-consent>I reviewed the destination and fields. This GET is safe to send.</label>
   <div><button type="button" data-test>Test API</button></div><div role="status" data-result></div></div>`
   const relatedPath=el.querySelector('[data-related=path]')
   const relatedConsent=el.querySelector('[data-related-consent]')
   const source=el.querySelector('[data-related=source]')
   const syncSource=prior=>{
     const visible=cols(el.querySelector('[data-k=columns]').value)
     source.innerHTML='<option value="">Choose a visible field</option>'+visible.map(key=>`<option value="${e(key)}">${e(key)}</option>`).join('')
     if(visible.includes(prior))source.value=prior
   }
   function relatedHint(reset){
     const chosen=candidates.find(x=>x.path===relatedPath.value)
     el.querySelector('[data-related-fields]').hidden=!chosen
     if(reset){
       el.querySelector('[data-related=root]').value=chosen?.collection||''
       el.querySelector('[data-related=fields]').value=''
     }
     if(!chosen)return
     const arg=chosen.args.find(a=>a.required)
     el.querySelector('[data-related-hint]').textContent='The source value becomes '+arg.name+' ('+arg.in+'). '+
       (chosen.review||'')+(chosen.suggestions?.length?' Suggested fields · '+chosen.suggestions.join(', '):'')
   }
   if(relatedPath){syncSource(config?.source);relatedHint(false)}
   const read=()=>{
     const data=Object.fromEntries([...el.querySelectorAll('[data-k]')].map(x=>[x.dataset.k,x.value.trim()]))
     data.columns=cols(data.columns)
     if(relatedPath?.value){
       const rel=Object.fromEntries([...el.querySelectorAll('[data-related]')].map(x=>[x.dataset.related,x.value.trim()]))
       data.related={...rel,fields:cols(rel.fields),confirm:relatedConsent.checked}
     }
     return {...data,path:r.path,anonymous:!!el.querySelector('[data-anonymous]')?.checked,optional:[...el.querySelectorAll('[data-param]:checked:not(:disabled)')].map(x=>x.value)}
   }
   const result=el.querySelector('[data-result]'),samples=el.querySelector('[data-samples]'),consent=el.querySelector('[data-consent]')
   const params=[...el.querySelectorAll('[data-param]')]
   el.args=()=>r.args.filter((_,i)=>params[i].checked)
   let revision=0
   const invalidate=()=>{revision++;el.testUntil=0;error.textContent='';result.replaceChildren();consent.checked=false}
   const inputs=()=>{
     const picked=params.filter(x=>x.checked)
     el.querySelector('[data-count]').textContent=picked.length+' of 12 selected'
     for(const x of params)if(!x.checked)x.disabled=picked.length>=12
     const values=Object.fromEntries([...samples.querySelectorAll('input')].map(x=>[x.dataset.sample,x.value]))
     samples.innerHTML=picked.map(x=>`<label>Sample · ${e(x.value)}<input autocomplete="off" maxlength="160" data-sample="${e(x.value)}" value="${e(values[x.value]??'')}"></label>`).join('')
   }
   el.invalidate=invalidate
   el.querySelector('[data-test]').onclick=async event=>{
     const btn=event.currentTarget,rev=revision,op=read()
     if(r.review&&!op.anonymous){result.textContent='Confirm anonymous access above first.';return}
     if(!consent.checked){result.textContent='Confirm the GET is safe to send first.';return}
     const input=Object.fromEntries([...samples.querySelectorAll('input')].map(x=>[x.dataset.sample,x.value]))
     if(Object.values(input).some(v=>!v.trim())){result.textContent='Fill every sample input or deselect it above.';return}
     el.testUntil=0
     btn.disabled=true
     result.textContent='Testing…'
     try{
       const out=await test({id:d.id,service:form.elements.service.value,base:form.elements.base.value.trim(),ops:[op],confirm:true,input})
       if(rev!==revision)return
       el.testUntil=Date.now()+15*60_000
       error.textContent=''
       result.innerHTML='<b>Test passed · anonymous GET</b>'+(r.review||op.related?'<small>Request publication within 15 minutes. Retest after changing the mapping.</small>':'')+display(out)
     }catch(error){if(rev===revision)result.textContent=error.message}
     finally{btn.disabled=false}
   }
   const update=()=>{
     const o=read()
     const columns=o.columns.slice(0,8)
     if(o.related?.output&&columns.length<8)columns.push(o.related.output)
     const suggestions=el.querySelector('.suggestions')
     if(suggestions)suggestions.hidden=o.root!==(r.collection||'')
     for(const b of el.querySelectorAll('[data-suggestion]')){
       b.setAttribute('aria-pressed',String(columns.includes(b.dataset.suggestion)))
       b.disabled=columns.length>=8&&!columns.includes(b.dataset.suggestion)
     }
     el.querySelector('.preview').innerHTML=columns.length?display({presentation:{...o,columns,title:o.label},rows:[Object.fromEntries(columns.map(k=>[k,'Example '+k]))]}):'<small>Enter the fields above for a preview.</small>'
   }
   for(const b of el.querySelectorAll('[data-suggestion]'))b.onclick=()=>{
     const input=el.querySelector('[data-k=columns]'),key=b.dataset.suggestion
     const keys=cols(input.value)
     invalidate()
     input.value=(keys.includes(key)?keys.filter(k=>k!==key):[...keys,key]).join(', ')
     if(source)syncSource(source.value)
     update()
   }
   el.oninput=event=>{
     if(event.target===consent)return
     if(event.target===relatedPath)relatedHint(true)
     if(source&&event.target.matches('[data-k=columns]'))syncSource(source.value)
     if(event.target.matches('[data-related]'))relatedConsent.checked=false
     invalidate()
     if(event.target.matches('[data-param]'))inputs()
     update()
   }
   inputs()
   selected.set(r.path,read);box.append(el);update();refresh()
   return el
 }
 for(const control of [form.elements.base,form.elements.service])control.oninput=()=>{
   for(const el of box.children){
     el.invalidate()
     for(const check of el.querySelectorAll('[data-anonymous],[data-related-consent]'))check.checked=false
   }
 }
 node.mapRead=r=>{
   if(!selected.has(r.path)&&!insert(r)){
     warning.textContent='Remove a read before selecting more than 12.'
     warning.scrollIntoView({block:'center'})
     return
   }
   move(3)
 }
 if(active)active.ops.forEach(op=>insert(safe.find(r=>r.path===op.path),op))
 refresh()
 form.onsubmit=event=>{
   event.preventDefault();event.stopPropagation()
   if(current!==6)return
   const msg=validate()
   if(msg||!form.elements.confirm.checked){error.textContent=msg||'Confirm the destination and fields before requesting publication.';return}
   submit(request,{id:d.id,service:form.elements.service.value,base:base(),confirm:true,ops:reads()})
 }
}
