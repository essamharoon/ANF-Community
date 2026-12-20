import {layouts,locales,formats,defaults,validateDesign,renderView} from './views.js'

const e=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const options=(values,chosen)=>values.map(v=>`<option value="${e(v)}" ${v===chosen?'selected':''}>${e(v)}</option>`).join('')
export const examples=[
 ['Product catalog','cards','#3964b5',[{product:'Canvas bag',price:78,stock:12},{product:'Travel mug',price:23.5,stock:5}]],
 ['Service directory','list','#097858',[{team:'Customer support',hours:'09:00 – 18:00',channel:'Chat'},{team:'Onboarding',hours:'08:00 – 16:00',channel:'Video'}]],
 ['Knowledge base','text','#64539b',[{topic:'Offline access',summary:'Save articles to your reading list to open them offline.'}]],
 ['Logistics','table','#ca6916',[{shipment:'TR-104',status:'In transit',expected:'2027-02-07'},{shipment:'TR-128',status:'Packed',expected:'2027-02-09'}]],
 ['Operations dashboard','metrics','#08757e',[{orders:4280,delivered:0.965,returns:13}]],
 ['دليل الدورات','cards','#7e4691',[{course:'تصميم المنتجات',duration:'٤ أسابيع'},{course:'تحليل البيانات',duration:'٨ أسابيع'}]]
].map(([label,layout,color,rows])=>{
 const op={label,layout,color,columns:Object.keys(rows[0])}
 const view=defaults(op)
 for(const f of view.fields)f.format=({price:'currency',expected:'date',orders:'number',delivered:'percent'})[f.key]||'text'
 if(label.startsWith('د')){
   view.locale='ar'
   view.fields[0].label='الدورة'
   view.fields[1].label='المدة'
 }
 return {label,op,rows,view}
})

export function editor(node,state,{api,busy,toast,download}){
 const apps=state.published.flatMap(a=>a.ops.map(op=>({id:a.service+'.'+op.name,label:a.title+' · '+op.label,op})))
 const entries=[...apps,...examples]
 const group=(label,list,start)=>list.length?`<optgroup label="${label}">${list.map((x,i)=>`<option value="${start+i}">${e(x.label)}</option>`).join('')}</optgroup>`:''
 node.innerHTML=`<div class="panel pad"><label>Result source<select id="source">${group('Published operations',apps,0)}${group('Local examples',examples,apps.length)}</select></label></div><div class="designer"></div>`
 const find=s=>node.querySelector(s)
 const source=find('#source')
 function load(){
   const entry=entries[Number(source.value)],{id,op}=entry
   const draft=structuredClone(state.designs[id]||entry.view||defaults(op))
   let rows=entry.rows||[Object.fromEntries(op.columns.map(k=>[k,k+' · 01']))]
   const box=find('.designer')
   box.innerHTML=`<div class="panel pad stack">
    <label>Result title<input id="viewTitle" maxlength="70" value="${e(draft.title)}"></label>
    <div class="controls"><label>Layout<select id="layout">${options(layouts,draft.layout)}</select></label>
    <label>Accent<input type="color" id="accent" value="${e(draft.color)}"></label></div>
    <div class="controls"><label>Locale<select id="locale">${options(locales,draft.locale)}</select></label>
    <label>Direction<select id="dir">${options(['auto','ltr','rtl'],draft.direction)}</select></label>
    <label>Currency<input id="currency" maxlength="3" value="${e(draft.currency)}"></label></div>
    <div class="stack tight"><h3>Fields</h3><div id="viewFields" class="stack tight"></div><small>Percent uses a fraction. Dates use UTC. Currency changes the label only.</small></div>
    <div class="row">${id?'<button class="primary" id="saveDesign">Save view</button><button id="resetDesign">Restore default</button>':''}<button id="exportDesign">Export JSON</button></div>
    <small id="viewStatus" role="status"></small></div>
    <div class="stack"><div class="apart"><h2>Preview</h2><small>${id?e(id):'Local example'}</small></div>
    <div id="viewOutput" class="panel pad"></div>
    <details class="panel pad"><summary>Preview with sample JSON</summary><label>Up to 50 records using the displayed field keys<textarea rows="6" maxlength="50000" id="sampleRows">${e(JSON.stringify(rows,null,2))}</textarea></label>
    <button id="loadRows">Use sample</button><small>Example data stays in this browser. Use synthetic values.</small></details>
    <p>${id?'Saving updates presentation for future reads. It preserves the published data and key permissions.':'Experiment here or export your view. Publish an API operation to save a view for agents.'}</p></div>`
   const status=find('#viewStatus')
   function fields(){
     find('#viewFields').innerHTML=draft.fields.map(({key,label,format},i)=>`<div class="viewField">
       <label>${e(key)}<input data-label="${i}" value="${e(label)}" maxlength="70"></label>
       <label>Format<select data-format="${i}">${options(formats,format)}</select></label>
       <button data-up="${i}" aria-label="Move ${e(key)} up" ${i?'':'disabled'}>↑</button>
       <button data-down="${i}" aria-label="Move ${e(key)} down" ${i===draft.fields.length-1?'disabled':''}>↓</button></div>`).join('')
   }
   function current(){
     for(const [name,sel] of Object.entries({title:'viewTitle',layout:'layout',color:'accent',locale:'locale',direction:'dir',currency:'currency'}))draft[name]=find('#'+sel).value
     draft.currency=draft.currency.toUpperCase()
     draft.fields.forEach((f,i)=>{f.label=find(`[data-label="${i}"]`).value;f.format=find(`[data-format="${i}"]`).value})
     return validateDesign(draft,op.columns)
   }
   function refresh(){
     try{
       find('#viewOutput').innerHTML=renderView({presentation:current(),rows})
       status.textContent=''
     }catch(err){status.textContent=err.message}
   }
   fields();refresh()
   box.oninput=refresh
   box.onclick=ev=>{
     const b=ev.target.closest('button')
     if(!b)return
     if(b.hasAttribute('data-up')||b.hasAttribute('data-down')){
       const i=Number(b.dataset.up??b.dataset.down)
       const j=i+(b.hasAttribute('data-up')?-1:1)
       ;[draft.fields[i],draft.fields[j]]=[draft.fields[j],draft.fields[i]]
       fields();refresh()
     }
   }
   find('#loadRows').onclick=()=>{
     try{
       const next=JSON.parse(find('#sampleRows').value)
       if(!Array.isArray(next)||next.length>50||!next.every(r=>r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).every(k=>op.columns.includes(k)&&(r[k]===null||['boolean','number','string'].includes(typeof r[k])))))throw Error()
       rows=next;refresh()
     }catch{status.textContent='Use a JSON array of objects with only the listed fields and simple values.'}
   }
   find('#exportDesign').onclick=ev=>busy(ev.currentTarget,async()=>download('anf-view.json',current()))
   if(id)for(const btn of ['saveDesign','resetDesign'])find('#'+btn).onclick=ev=>busy(ev.currentTarget,async()=>{
     const view=btn==='saveDesign'?current():null
     const data=await api('design',{id,view,pin:state.pin})
     state.designs=data.views
     if(!view&&entries[Number(source.value)]===entry)load()
     toast(view?'View saved':'Default restored')
   })
 }
 source.onchange=load
 load()
}
