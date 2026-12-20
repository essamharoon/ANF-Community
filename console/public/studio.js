import {renderView} from "./views.js"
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
 return `<div class="output stack" style="--accent:${accent}"><div class="apart"><h3>${e(p.title)}</h3><small>${rows.length} shown${truncated?' · limited to 50':''}</small></div>${!rows.length?'<p>No results</p>':p.layout==='table'?table:cards}</div>`
}
export function mapping(app){
 if(!app)return '<p>Unpublish all operations for this application.</p>'
 return `<div class="mapped stack tight"><b>${e(app.service)}</b>${app.ops.map(o=>`<div class="panel pad stack tight"><b>${e(o.label)} · ${e(app.service)}.${e(o.name)}</b><code>GET ${e(app.base+o.path)}</code><small>${o.anonymous?"Reviewed anonymous GET · no credentials<br>":""}Inputs · ${e(o.args.map(a=>a.name+' ('+a.in+', '+a.type+')').join(', ')||'None')}<br>Output · ${e(o.root||'root')} → ${e(o.columns.join(', '))}<br>Layout · ${e(o.layout)} · ${e(o.color)}<br>Scope · ${e(app.service+':'+o.name+':read')}</small></div>`).join('')}</div>`
}
export function configure(node,d,active,rows,submit,test){
 const safe=rows.filter(r=>r.args)
 if(!safe.length){node.innerHTML=`<div class="tip">${d.workflowCount?'This API supports the workflow designer. Open Workflows to configure credentials, forms and approvals.':d.eligible===undefined?'Import the original file again to enable visual mapping.':'No supported public GET operations. Review the reasons below.'}</div>`;return}
 const sample=d.base===example.servers[0].url
 const selected=new Map()
 const slug=d.title.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^[^a-z]+/,'').slice(0,36)||'my-api'
 node.innerHTML=`<form class="panel pad stack" id="publish">
 <div class="apart"><div><div class="over">Setup · ${safe.length} reads to review</div><h2>${e(d.title)}</h2></div><button type="button" id="inventory">Review all operations ↓</button></div>
 <div class="controls"><label>Application ID<input required name="service" value="${e(active?.service||slug)}" ${active?'readonly':''} pattern="[a-z][a-z0-9\\-]{1,35}"></label>
 <label style="flex:2">Public HTTPS base URL<input type="url" name="base" required placeholder="https://api.example.com/v1" value="${e(active?.base||d.base)}"></label></div>
 <div class="controls"><label>Choose an operation<select id="pick">${safe.map((r,i)=>`<option value="${i}">GET ${e(r.path)} · ${e(r.title)}${r.review?" · Anonymous review":""}</option>`).join('')}</select></label><button type="button" id="addop">Add operation</button></div>
 <div class="stack" id="bindings"></div>
 <div class="tip">Only public, non-sensitive JSON data is supported. Agent inputs go to the selected destination. Confirm that these GET requests have no side effects. ${active?'Replacing the mapping removes previous agent grants for this app.':''}</div>
 <label class="check"><input required type="checkbox" name="confirm">I reviewed the destination and selected public fields.</label>
 <div class="apart"><small id="summary"></small><button class="primary" id="request-publication">Request publication</button></div></form>`
 const form=node.querySelector('form'),pick=form.querySelector('#pick'),box=form.querySelector('#bindings')
 form.querySelector("#inventory").onclick=()=>document.querySelector("#operations").scrollIntoView()
 const add=form.querySelector('#addop'),request=form.querySelector('#request-publication')
 function refresh(){
   const options=[...pick.options]
   options.forEach((x,i)=>x.disabled=selected.has(safe[i].path))
   const next=options.find(o=>!o.disabled)
   pick.value=next?.value??''
   add.disabled=!next||selected.size>=12
   pick.disabled=add.disabled
   form.querySelector('#summary').textContent=selected.size+' of 12 operations · Review before publishing'
   request.disabled=!active&&!selected.size
   request.textContent=selected.size?'Request publication':'Request unpublish'
   if(!selected.size&&!active)request.textContent='Request publication'
 }
 function insert(r,op){
   if(!r||selected.has(r.path)||selected.size>=12)return
   const el=document.createElement('section')
   el.className='binding stack'
   const key=r.title.replace(/[^a-zA-Z0-9 ]/g,' ').trim().replace(/ +([a-zA-Z0-9])/g,(_,c)=>c.toUpperCase()).replace(/^([A-Z])/,c=>c.toLowerCase()).slice(0,40)
   const fields=op?.columns.join(', ')||(sample?'title, id, body':'')
   el.innerHTML=`<div class="apart"><code>GET ${e(r.path)}</code><button type="button" class="plain warn">Remove operation</button></div>
   <div class="controls"><label>Action ID<input data-k="name" required maxlength="40" value="${e(op?.name||key)}" placeholder="listProducts"></label>
   <label>Display name<input data-k="label" required maxlength="70" value="${e(op?.label||r.title.slice(0,70))}"></label></div>
   ${r.review?`<div class="tip">${e(r.review)}<label class="check"><input required type="checkbox" data-anonymous>I verified that this operation permits anonymous access to public data. Test before requesting publication.</label></div>`:''}
   <div><div class="over">Agent inputs · <span data-count></span></div>${r.args.length?r.args.map(a=>`<label class="check"><input type="checkbox" data-param value="${e(a.name)}" ${a.required?'disabled checked':op?.args.some(x=>x.name===a.name)?'checked':''}>${e(a.name)} · ${a.in} · ${a.type} ${a.required?'(required)':'(optional)'}</label>`).join(''):'<small>No inputs needed</small>'}<small>Every selected input must be supplied at run time. ${r.omitted?.length?'Unsupported optional inputs omitted (complex, sensitive or routing fields) · '+e(r.omitted.join(', ')):''}</small></div>
   <div class="controls"><label>Collection path<input data-k="root" placeholder="Blank for root, or data.items" value="${e(op?.root||'')}"></label>
   <label style="flex:2">Visible fields in order<input data-k="columns" required placeholder="name, category.name, price" value="${e(fields)}"></label></div>
   ${r.suggestions?.length?`<div class="row suggestions"><small>From response schema</small>${r.suggestions.map(k=>`<button type="button" data-suggestion="${e(k)}">${e(k)}</button>`).join('')}</div>`:''}
   <small>Choose up to eight scalar JSON fields. The first field is the card title. All other data stays hidden.</small>
   <div class="controls"><label>Layout<select data-k="layout"><option value="cards">Cards</option><option value="table" ${op?.layout==='table'?'selected':''}>Table</option></select></label>
   <label>Accent<input type="color" data-k="color" value="${e(op?.color||'#09694d')}"></label></div>
   <div class="over">Layout preview · example values</div><div class="preview"></div>
   <div class="panel pad stack"><h3>Test API</h3><small>Send a real GET without credentials. Use public sample values only. The preview shows up to three rows of selected fields.</small>
   <div class="controls" data-samples></div>
   <label class="check"><input type="checkbox" data-consent>I reviewed the destination and fields. This GET is safe to send.</label>
   <div><button type="button" data-test>Test API</button></div><div role="status" data-result></div></div>`
   const read=()=>{
     const data=Object.fromEntries([...el.querySelectorAll('[data-k]')].map(x=>[x.dataset.k,x.value.trim()]))
     data.columns=cols(data.columns)
     return {...data,path:r.path,anonymous:!!el.querySelector('[data-anonymous]')?.checked,optional:[...el.querySelectorAll('[data-param]:checked:not(:disabled)')].map(x=>x.value)}
   }
   const result=el.querySelector('[data-result]'),samples=el.querySelector('[data-samples]'),consent=el.querySelector('[data-consent]')
   const params=[...el.querySelectorAll('[data-param]')]
   let revision=0
   const invalidate=()=>{revision++;result.replaceChildren();consent.checked=false}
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
     btn.disabled=true
     result.textContent='Testing…'
     try{
       const out=await test({id:d.id,service:form.elements.service.value,base:form.elements.base.value.trim(),ops:[op],confirm:true,input})
       if(rev===revision)result.innerHTML='<b>Test passed · anonymous GET</b>'+(r.review?'<small>Request publication within 15 minutes. Retest after changing the mapping.</small>':'')+display(out)
     }catch(error){if(rev===revision)result.textContent=error.message}
     finally{btn.disabled=false}
   }
   const update=()=>{
     const o=read()
     const columns=o.columns.slice(0,8)
     for(const b of el.querySelectorAll('[data-suggestion]')){
       b.setAttribute('aria-pressed',String(columns.includes(b.dataset.suggestion)))
       b.disabled=columns.length>=8&&!columns.includes(b.dataset.suggestion)
     }
     el.querySelector('.preview').innerHTML=columns.length?display({presentation:{...o,columns,title:o.label},rows:[Object.fromEntries(columns.map(k=>[k,'Example '+k]))]}):'<small>Enter the fields above for a preview.</small>'
   }
   el.querySelector('button').onclick=()=>{selected.delete(r.path);el.remove();refresh()}
   for(const b of el.querySelectorAll('[data-suggestion]'))b.onclick=()=>{
     const input=el.querySelector('[data-k=columns]'),key=b.dataset.suggestion
     const keys=cols(input.value)
     invalidate()
     input.value=(keys.includes(key)?keys.filter(k=>k!==key):[...keys,key]).join(', ')
     update()
   }
   el.oninput=event=>{
     if(event.target===consent)return
     invalidate()
     if(event.target.matches('[data-param]'))inputs()
     update()
   }
   inputs()
   selected.set(r.path,read);box.append(el);update();refresh()
   return el
 }
 for(const control of [form.elements.base,form.elements.service])control.oninput=()=>{for(const el of box.children)el.invalidate()}
 node.mapRead=r=>{
   const current=[...box.children][[...selected.keys()].indexOf(r.path)]
   const el=current||insert(r)
   const destination=el||form.querySelector('#summary')
   destination.scrollIntoView({block:'start'})
 }
 add.onclick=()=>insert(safe[Number(pick.value)])?.scrollIntoView({block:'nearest'})
 if(active)active.ops.forEach(op=>insert(safe.find(r=>r.path===op.path),op))
 else if(safe.length===1||sample)insert(safe[0])
 refresh()
 form.onsubmit=event=>{
   event.preventDefault();event.stopPropagation()
   submit(request,{id:d.id,service:form.elements.service.value,base:form.elements.base.value.trim(),confirm:form.elements.confirm.checked,ops:[...selected.values()].map(f=>f())})
 }
}
