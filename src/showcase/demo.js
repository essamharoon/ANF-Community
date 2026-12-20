const el=id=>document.getElementById(id)
const add=(parent,tag,value)=>{const node=document.createElement(tag);node.textContent=value;parent.append(node);return node}
let active,version=0
function select(s){
  version++
  active=s
  el('sector').textContent=s.sector
  el('task').textContent=s.description
  el('result').replaceChildren()
  el('payload').textContent='Run a request to inspect its data.'
  for(const button of el('choices').children)button.setAttribute('aria-pressed',String(button.dataset.id===s.id))
  el('run').disabled=false
}
async function execute(s,args,signal){
  if(!args||Object.keys(args).length!==1||!['Riyadh','Jeddah'].includes(args.city))throw Error('Select a sample city.')
  select(s)
  el('city').value=args.city
  const sequence=++version,body={capability:s.id,city:args.city}
  el('run').disabled=true
  el('result').textContent='Checking access…'
  try{
    const r=await fetch('/demo/read',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal})
    if(!r.ok)throw Error('Request unavailable. Try again in a minute.')
    const {result}=await r.json()
    if(sequence===version){
      el('payload').textContent=JSON.stringify({request:body,result,mcp:{name:s.id,arguments:{input:args}},a2a:{capability:s.id,input:args}},null,2)
      const list=el('result')
      list.replaceChildren()
      for(const opt of result.options){
        const row=add(list,'article',opt.label)
        if(s.id==='preview.appointments'){
          const preview=add(row,'button','Choose time')
          preview.onclick=()=>{
            list.replaceChildren()
            add(list,'strong',args.city+' · '+opt.label)
            add(list,'p','Appointment preview only. No booking was made.')
            add(list,'button','Change time').onclick=()=>el('run').click()
          }
        }
      }
    }
    return result
  }catch(error){
    if(sequence===version)el('result').textContent='Request unavailable. Please try again.'
    throw error
  }finally{if(sequence===version)el('run').disabled=false}
}
document.querySelector('form').onsubmit=e=>{e.preventDefault();execute(active,{city:el('city').value}).catch(()=>{})}
el('city').onchange=()=>select(active)
export async function registerTools(skills,host=window){
  const modern=host.toolManager,legacy=host.navigator?.modelContext
  const manager=modern?.registerTool?modern:legacy
  if(!manager?.registerTool)return 0
  let count=0
  for(const s of skills){
    const name=s.id.replace('.','_')
    const fields={description:s.description+' using fictional data only',inputSchema:{type:'object',properties:{city:{type:'string',enum:['Riyadh','Jeddah']}},required:['city'],additionalProperties:false},
      annotations:{readOnlyHint:true}}
    const execute=(args,ctx)=>runExample(s,args,ctx?.signal)
    try{
      if(manager===modern)await manager.registerTool({name,naturalLanguageProperties:{...fields,outputSchema:{type:'object',properties:{options:{type:'array',items:{type:'object'}}}}},execute})
      else await manager.registerTool({name,...fields,execute:async(a,c)=>({content:[{type:'text',text:JSON.stringify(await execute(a,c))}]})})
      count++
    }catch{/* Unsupported draft. The regular form is always available. */}
  }
  return count
}
const runExample=execute
async function start(){
  const skills=await (await fetch('/demo/skills',{credentials:'omit'})).json()
  if(!skills.length)throw Error()
  for(const s of skills){
    const button=add(el('choices'),'button',s.sector)
    button.dataset.id=s.id
    button.onclick=()=>{select(s);history.replaceState(null,'','#'+s.id.split('.')[1])}
  }
  select(skills.find(s=>s.id==='preview.'+location.hash.slice(1))||skills[0])
  const n=await registerTools(skills)
  el('availability').textContent=n?n+' WebMCP tools registered':'Use the form · WebMCP unavailable in this browser'
}
start().catch(()=>{el('sector').textContent='Examples unavailable';el('availability').textContent='Please retry shortly.'})
