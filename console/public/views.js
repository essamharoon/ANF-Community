// Presentation never requests fields. Only values from the reviewed projection enter a view.
export const layouts=['cards','table','list','metrics','text']
export const formats=['text','number','date','currency','percent']
export const locales=['en','ar','fr','de','es','ja','zh','hi','pt','id','it','ko','tr','ur','he']
const check=ok=>{if(!ok)throw Object.assign(Error('Check the view title, fields and formatting'),{safe:true})}
function label(s){
 check(typeof s==='string'&&s.trim()&&s.length<=70&&!/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(s))
 return s.trim()
}
export function validateDesign(v,approved){
 check(v&&layouts.includes(v.layout)&&locales.includes(v.locale)&&['auto','rtl','ltr'].includes(v.direction))
 check(typeof v.color==='string'&&/^#[0-9a-f]{6}$/i.test(v.color)&&typeof v.currency==='string'&&/^[A-Z]{3}$/.test(v.currency))
 check(Array.isArray(v.fields)&&v.fields.length===approved.length&&new Set(v.fields.map(f=>f?.key)).size===approved.length)
 const fields=v.fields.map(f=>{
   check(f&&approved.includes(f.key)&&formats.includes(f.format))
   return {key:f.key,label:label(f.label),format:f.format}
 })
 return {title:label(v.title),layout:v.layout,color:v.color,locale:v.locale,direction:v.direction,currency:v.currency,fields,columns:fields.map(f=>f.key)}
}
export function defaults(op){
 return {title:op.label,layout:op.layout,color:op.color,locale:'en',currency:'USD',direction:'auto',
   fields:op.columns.map(key=>({key,label:key,format:'text'}))}
}
export function formatted(value,format,p){
 if(value==null)return '—'
 if(format==='date'&&typeof value==='string'&&/^\d{4}-\d{2}-\d{2}(?:T.*(?:Z|[+-]\d\d:\d\d))?$/.test(value)){
   const d=new Date(value)
   if(Number.isFinite(d.getTime()))return d.toLocaleDateString(p.locale,{timeZone:'UTC',dateStyle:'medium'})
 }
 if(typeof value==='number'&&Number.isFinite(value)&&['number','currency','percent'].includes(format)){
   return value.toLocaleString(p.locale,{style:format==='number'?'decimal':format,currency:p.currency,maximumFractionDigits:6})
 }
 return String(value)
}
export function applyDesign(result,view){
 if(!view)return result
 const p=validateDesign(view,result.presentation.columns)
 const text=result.rows.map(row=>p.fields.map(f=>f.label+' · '+formatted(row[f.key],f.format,p)).join('  |  ')).join('\n')
 return {...result,presentation:p,text}
}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export function renderView({presentation,rows,truncated}){
 const p=validateDesign(presentation,presentation.columns)
 const dir=p.direction==='auto'?(['ar','he','ur'].includes(p.locale)?'rtl':'ltr'):p.direction
 const cell=(r,f)=>esc(formatted(r[f.key],f.format,p))
 const fields=p.fields
 let body=''
 if(!rows.length)body='<p>—</p>'
 else if(p.layout==='table')body=`<div class="scroll"><table><thead><tr>${fields.map(f=>`<th>${esc(f.label)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${fields.map(f=>`<td>${cell(r,f)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
 else if(p.layout==='text')body=`<pre>${esc(applyDesign({rows,presentation:p},p).text)}</pre>`
 else body=`<div class="v-${p.layout}">${rows.map(r=>`<article>${fields.map(f=>`<div><small>${esc(f.label)}</small><bdi>${cell(r,f)}</bdi></div>`).join('')}</article>`).join('')}</div>`
 return `<section class="view stack" style="--accent:${p.color}" dir="${dir}" lang="${p.locale}"><h3>${esc(p.title)}</h3>${body}${truncated?'<small>More results available</small>':''}</section>`
}

// Adapt previously published mappings without modifying signed policy data.
export function relatedRead(op){
 if(op?.related)return op.related
 if(!op?.prices)return
 const {path,source,root,args,amount,currency}=op.prices
 return {path,source,root,args,fields:[amount,currency],output:'price'}
}
