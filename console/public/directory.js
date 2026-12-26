export async function mountDirectory(el,{api,esc,busy,toast,state,show,modal,freshProof,download}){
 const split=s=>s.split(',').map(x=>x.trim()).filter(Boolean)
 const field=(name,label,hint,value='')=>`<label>${label}<input name="${name}" maxlength="160" placeholder="${hint}" value="${esc(value)}" required></label>`
 const when=n=>new Date(n).toLocaleString()
 const button=(action,label,id='')=>`<button type="button" data-reg="${action}" data-ref="${esc(id)}">${label}</button>`
 const detail=s=>`<div class="cm-entry"><bdi>${esc(s.en||s.ar||Object.values(s.descriptions||{})[0])}</bdi>
 ${s.en&&s.ar?'<span lang="ar" dir="rtl">'+esc(s.ar)+'</span>':''}
 ${Object.entries(s.descriptions||{}).slice(s.en||s.ar?0:1).map(([locale,label])=>'<div lang="'+esc(locale)+'" dir="auto">'+esc(label)+'</div>').join('')}
 <small>${esc(s.id)} · ${esc(s.effect)}${s.approval?' · Approval required':''}</small></div>`
 const bind=(form,fn)=>{form.onsubmit=e=>{
   e.preventDefault();e.stopPropagation()
   const data=Object.fromEntries(new FormData(form))
   busy(e.submitter,()=>fn(data))
 }}
 const proof=state.security.mfa?freshProof():''
 let entries=[],hidden=false
 const review=r=>`<div class="stack tight"><b>${esc(r.name)} · ${esc(r.domain)}</b>
 <small>${esc(r.visibility)} · ${esc(r.category)} · ${esc(r.auth)}${r.hosted?' · ANF gateway':''} · ${esc(r.countries.join(', '))} · ${esc(r.languages.join(', '))}</small>
 ${r.services.map(s=>detail(s)+'<small>'+esc(s.keywords.join(', '))+'</small>').join('')}</div>`
 async function draw(){
   const data=await api('registry')
   entries=data.entries;hidden=data.hidden
   el.innerHTML=`<section class="panel pad stack"><div class="apart"><h2>Discover services</h2>
     <div class="row">${button('import','Import JSON')}${button('add','Register provider')}</div></div>
     <form id="findService" class="stack">
     <div class="controls"><label>What do you need?<input name="query" maxlength="160" value="*" required></label>
     ${field('country','Country','SA','*')}${field('language','Provider language','fr-CA','*')}</div>
     <div class="controls">${field('category','Category','travel','*')}
     <label>Action<select name="effect"><option value="*">Any</option><option value="read">Read</option><option value="write">Write</option></select></label>
     <button class="primary">Search directory</button></div></form>
     <small>Owner preview includes private entries. Use * for any value. Try tickets or تذاكر.</small>
     <div id="serviceResults" class="stack" aria-live="polite"></div></section>
     <section class="panel pad stack"><div class="apart"><h2>Public discovery</h2>${button('previewCatalog','Check public catalog')}</div>
     <p>Inspect what an anonymous assistant can discover. Verified private records stay in your owner preview.</p>
     <div class="row"><a class="btn" href="/.well-known/ai-catalog.json" target="_blank" rel="noopener">AI Catalog ↗</a>
     <a class="btn" href="/.well-known/ard.json" target="_blank" rel="noopener">ARD manifest ↗</a>
     ${data.demo?'<a class="btn" href="/demo/" target="_blank" rel="noopener">Try five examples ↗</a>':''}</div>
     <code>POST ${esc(location.origin)}/search</code><div class="stack tight" id="catalogEntries" role="status"></div>
     </section>
     <section class="panel pad stack"><h2>Connect an agent</h2>
     <p>Give your client the MCP URL below. It exposes one read-only tool, search_services. Check the provider independently before connecting.</p>
     <code>${esc(location.origin)}/registry/mcp</code>
     <small>HTTP discovery · ${esc(location.origin)}/.well-known/anf.json</small>
     ${data.demo?`<div class="apart"><p>Revel demo listing · ${hidden?'Hidden':'Public website link'}</p>${button('demo',hidden?'Show example':'Hide example')}</div>`:''}
     </section>
     <section class="panel pad stack"><h2>Provider records</h2>
     ${entries.length?'':'<p>No custom records yet. Register a provider and verify its domain to add one.</p>'}
     ${entries.map(({id,listing:r,status,expires,proof:p})=>`<div class="cm-entry stack"><div class="apart"><span class="badge">${esc(status)}</span><div class="row">
     ${button('export','Export',id)}${button('renew','Edit or renew',id)}${button('remove','Remove',id)}</div></div>
     ${review(r)}
     ${p?`<div class="tip stack"><b>Add a DNS TXT record</b><code>${esc(p.host)}</code><code>${esc(p.txt)}</code><small>Verify before ${esc(when(p.until))}. DNS changes can take time.</small>${button('publish','Verify and publish',id)}</div>`:expires?'<small>Valid until '+esc(when(expires))+'</small>':''}
     </div>`).join('')}</section>`
   const form=el.querySelector('#findService')
   let revision=0
   async function search(data){
     const version=++revision
     const q={...data,country:data.country.toUpperCase(),language:data.language.toLowerCase()}
     const out=el.querySelector('#serviceResults')
     out.textContent='Searching…'
     const response=await api('registrysearch',q)
     if(revision!==version)return
     if(!response.ok){out.textContent='Check the search filters or try again later.';return}
     const {items,total,next}=response.result
     out.innerHTML=`<b>${total} matching services</b>`+items.map(s=>`<div class="cm-entry stack tight">
       <div class="apart"><b>${esc(s.name)}</b><span class="badge">${s.verification==='dns-txt'?'DNS verified':'Operator demo'}</span></div>
       ${detail(s)}<small>${esc(s.category)} · ${esc(s.countries.join(', '))} · ${esc(s.languages.join(', '))} · ${esc(s.auth)}</small>
       <code>${esc(s.endpoint)}</code></div>`).join('')
     if(next){
       const more=document.createElement('button');more.textContent='Next page'
       more.onclick=()=>busy(more,()=>search({...data,page:next}));out.append(more)
     }
   }
   bind(form,search)
   await search(Object.fromEntries(new FormData(form)))
 }
 async function request(record){
   await api('registrystart',{record})
   modal.close();await draw();toast('DNS challenge created')
   el.querySelector('.tip')?.scrollIntoView({block:'center'})
 }
 el.onclick=e=>{
   const b=e.target.closest('[data-reg]')
   if(!b)return
   const action=b.dataset.reg,id=b.dataset.ref,row=entries.find(x=>x.id===id)
   if(action==='previewCatalog')return busy(b,async()=>{
     const root=el.querySelector('#catalogEntries')
     root.textContent='Reading the public catalog…'
     try{
       const res=await fetch('/.well-known/ai-catalog.json',{credentials:'omit'})
       if(!res.ok)throw Error()
       const catalog=await res.json()
       root.textContent=catalog.entries.length+' published resources · AI Catalog '+catalog.specVersion
       for(const entry of catalog.entries.slice(0,50)){
         const line=document.createElement('div')
         line.className='cm-entry'
         line.textContent=entry.displayName+' · '+entry.type
         root.append(line)
       }
       if(catalog.entries.length>50)root.append('Showing the first 50. Open AI Catalog to view the full list.')
     }catch{root.textContent='Unable to read the public catalog. Please retry.'}
   })
   if(action==='export')return download('anf-provider.json',row.listing)
   if(action==='add'){
     show('Register a provider',`<form class="stack">
       <p>Use a domain you control with an MCP server at /mcp. For ANF-hosted services use Import JSON.</p>
       <div class="controls">${field('name','Provider','Acme') }${field('domain','Domain','api.your-domain.com')}</div>
       <div class="controls">${field('category','Category','travel') }${field('countries','Countries','SA, AE','SA') }${field('languages','Provider languages','fr, zh-Hant, ar')}</div>
       <div class="controls"><label>Visibility<select name="visibility"><option value="private">Private preview</option><option value="public">Public directory</option></select></label>
       <label>Authentication<select name="auth"><option>oauth2</option><option>api-key</option><option>none</option></select></label></div>
       <div class="controls">${field('service','Service ID','hotel.findRooms')}<label>Action<select name="effect"><option value="read">Read</option><option value="write">Write with approval and delegation</option></select></label></div>
       <label>Descriptions, one language tag and text per line<textarea name="labels" rows="3" maxlength="4000" required placeholder="fr: Rechercher des chambres&#10;ja: 客室を検索"></textarea></label>${field('keywords','Keywords','hotels, rooms, فنادق, غرف')}
       <button class="primary">Create DNS challenge</button>
       <small>Use Import JSON to list multiple capabilities on one domain.</small></form>`)
     bind(modal.querySelector('form'),({name,domain,category,auth,visibility,countries,languages,service,labels,keywords,effect})=>request({
       version:1,protocol:'mcp',name,domain:domain.trim().toLowerCase(),category,auth,visibility,countries:split(countries.toUpperCase()),languages:split(languages.toLowerCase()),
       services:[{id:service,descriptions:Object.fromEntries(labels.trim().split(/\r?\n/).filter(line=>line.trim()).map(line=>{
         const i=line.indexOf(':')
         if(i<1)throw Error('Start each description with a language tag followed by a colon.')
         return [line.slice(0,i).trim(),line.slice(i+1).trim()]
       })),keywords:split(keywords),effect,approval:effect==='write',delegation:effect==='write'}]}))
     return
   }
   if(action==='import'||action==='renew'){
     show('Review provider manifest',`<form class="stack"><p>Renewal requires fresh proof. A newly verified manifest replaces the entire previous listing for this domain.</p>
       <label>Manifest JSON<textarea name="record" rows="14" required maxlength="15000">${row?esc(JSON.stringify(row.listing,null,2)):''}</textarea></label>
       <button class="primary">Create DNS challenge</button></form>`)
     bind(modal.querySelector('form'),({record})=>request(JSON.parse(record)));return
   }
   const label=action==='publish'?'Verify DNS and publish':action==='remove'?'Remove record':hidden?'Show example':'Hide example'
   show(label,`<form class="stack">${row?review(row.listing):'<p>This changes the public Revel demo listing only.</p>'}
     ${action==='publish'?'<p>A successful check replaces the previous listing for this domain for 30 days. Public metadata is visible without login.</p>':''}
     ${proof}<label class="check"><input type="checkbox" required>I confirm this change</label><button class="primary">${label}</button></form>`)
   bind(modal.querySelector('form'),async data=>{
     await api('registry'+action,{...data,id,confirm:true,hide:!hidden})
     modal.close();await draw();toast('Registry updated')
   })
 }
 await draw()
}
