const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const modules=[
 ['capabilities','Discovery','Inspect published capabilities'],
 ['identity','Identity','Trust an issuer and revoke grants'],
 ['agents','Authorization','Manage scopes and access keys'],
 ['security','Security','Inspect blocked and suspicious requests'],
 ['negotiation','Negotiation','Set prices, quantities and terms'],
 ['memory','Memory','Manage preferences and consent'],
 ['transactions','Transactions','Reconcile and compensate writes'],
 ['payments','Payments','Hold, settle or reverse sandbox funds'],
 ['audit','Audit','Inspect history and signed evidence'],
 ['reputation','Reputation','Compare observed request outcomes']
]
export const sections=['identity','security','negotiation','memory','transactions','payments','reputation']
const pick=(name,label,pairs)=>`<label>${esc(label)}<select required name="${name}">${pairs.map(([id,s])=>`<option value="${esc(id)}">${esc(s)}</option>`).join('')}</select></label>`
const field=(name,label,placeholder='',value='')=>`<label>${esc(label)}<input required name="${name}" maxlength="220" placeholder="${esc(placeholder)}" value="${esc(value)}"></label>`
const number=(name,label,value,max=10000000)=>`<label>${label}<input type="number" name="${name}" min="1" max="${max}" step="1" value="${value}" required></label>`
const split=s=>s.split(',').map(v=>v.trim()).filter(Boolean)
const when=t=>new Date(t).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})
const tag=s=>`<span class="badge">${esc(s)}</span>`
const card=(title,body)=>`<section class="panel pad stack"><h2>${esc(title)}</h2>${body}</section>`
const none=s=>`<p>${esc(s)}</p>`
const row=(title,sub,extra='')=>`<div class="item"><div class="grow"><b>${esc(title)}</b><small>${esc(sub)}</small></div>${extra}</div>`
const form=(op,body,label,meta={})=>`<form class="stack" data-op="${op}" data-meta="${esc(JSON.stringify(meta))}">${body}<div><button class="primary">${esc(label)}</button></div></form>`
const act=(op,label,data,cls='')=>`<button class="${cls}" type="button" data-op="${op}" data-meta="${esc(JSON.stringify(data))}">${esc(label)}</button>`
function money(n,c){
  try{
    const formatter=new Intl.NumberFormat('en-GB',{style:'currency',currency:c,currencyDisplay:'code'})
    return formatter.format(n/10**formatter.resolvedOptions().maximumFractionDigits)
  }catch{return n+' '+c+' minor units'}
}
const titleFor={schema:'Create preference',remember:'Grant consent and save',forget:'Delete value and withdraw consent',removeSchema:'Remove field and all its values',rule:'Create rule',bid:'Issue a quote',retire:'Retire rule and withdraw open offers',decline:'Decline offer',accept:'Accept offer and hold sandbox funds',capture:'Capture sandbox hold',refund:'Refund sandbox payment',void:'Void sandbox hold',issuer:'Trust issuer and reset previous grants',disconnect:'Disconnect issuer and clear all grants',revoke:'Revoke delegation',reconcile:'Record reconciliation'}
function memory(d){
 return card('Preference schema',form('schema',`<div class="controls">${field('name','Field name','language')}${field('values','Allowed values','ar, en, fr')}${number('minutes','Retention in minutes',60,1440)}</div><small>Use a comma-separated allowlist. Retention is limited to 24 hours. Keep personal and sensitive data out of staging.</small>`,'Add preference'))+
 card('Delegated preferences','<p>For other users, only the configured identity provider can supply consented values. Each grant has its own values and expires within 15 minutes. Revocation clears them.</p><a href="#identity" class="link">Manage delegated access →</a>')+
 card('My preferences',d.schemas.map(f=>{
   const saved=d.stored.find(s=>s.name==='pref_'+f.name)
   return `<div class="cm-entry stack"><div class="apart"><h3>${esc(f.name)}</h3>${tag(f.minutes+' min')}</div>
    ${saved?row(saved.value,'Consent expires '+when(saved.expires),act('forget','Forget',{name:f.name},'warn')):none('No stored value or active consent.')}
    ${form('remember',pick('value','Value',f.values.map(s=>[s,s]))+
     '<label class="check"><input type="checkbox" name="consent" required>I consent to storing this preference for my profile until expiry or withdrawal.</label>','Save preference',{name:f.name})}
    <div>${act('removeSchema','Remove field',{name:f.name},'plain warn')}</div></div>`
 }).join('')||none('Add a field above to choose and store a value.'))
}
function negotiation(d){
 return card('New pricing policy',form('rule',`<div class="controls">${field('item','Product or service','Training session') }${field('currency','Currency code','SAR','SAR')}</div>
  <div class="controls">${number('floor','Minimum unit price',7500)}${number('list','List unit price',10000)}</div>
  <div class="controls">${number('min','Min quantity',1,10000)}${number('max','Max quantity',10,10000)}${number('minutes','Valid for (minutes)',30,1440)}</div>
  ${field('terms','Allowed terms','Standard, Express')}<small>Use integer minor units. For SAR, 7500 means 75.00 SAR. Separate terms with commas. The first term becomes the counteroffer for unsupported terms.</small>`,'Create rule'))+
 card('Active policies',d.rules.map(r=>`<div class="cm-entry stack">${row(r.item,r.currency+' · '+r.floor+'–'+r.list+' per unit · quantity '+r.min+'–'+r.max+' · '+r.minutes+' min',act('retire','Retire',{id:r.id},'plain warn'))}
 <small>Allowed terms · ${esc(r.terms.join(' / '))}</small>
 ${form('bid',`<div class="controls">${number('price','Bid per unit',r.list)}${number('quantity','Quantity',r.min,10000)}${field('term','Requested term','',r.terms[0])}</div>`,'Issue quote',{id:r.id})}</div>`).join('')||none('Create a policy to evaluate an offer.'))+
 card('Offers',d.quotes.map(q=>{
   const total=q.amount*q.quantity
   const status=q.status==='open'&&q.expires<=Date.now()?'expired':q.status
   return `<div class="cm-entry stack">${row(q.item+' · '+q.decision,q.quantity+' × '+q.amount+' · '+q.term+' · expires '+when(q.expires),tag(status))}
   <div class="apart"><b>${money(total,q.currency)}</b>${status==='open'?`<div class="row">${act('accept','Accept and hold',{id:q.id,total,currency:q.currency,term:q.term},'primary') }${act('decline','Decline',{id:q.id})}</div>`:''}</div></div>`
 }).join('')||none('New quotes and counteroffers appear here.'))+'<a class="btn" href="#payments">View sandbox payments →</a>'
}
function payments(d){
 return `<div class="tip">Sandbox ledger · No real charges. Accept a quote to create a hold. A captured payment can be refunded in full.</div>`+
 card('Payment controls',d.quotes.filter(q=>q.receipt).map(q=>{
   const payload={receipt:q.receipt,amount:q.amount*q.quantity}
   const actions=q.status==='held'?act('capture','Capture',payload,'primary')+act('void','Void',payload,'warn'):q.status==='captured'?act('refund','Refund',payload,'warn'):''
   return `<div class="cm-entry stack">${row(q.item+' · '+money(payload.amount,q.currency),q.receipt,tag(q.status))}<div class="row">${actions}</div></div>`
 }).join('')||'<a href="#negotiation" class="btn">Create your first offer →</a>')+
 card('Ledger history',d.journal.map(r=>row(r.receipt,r.created+' UTC',tag(r.state))).join('')||none('No payments recorded.'))
}
function transactions(d){
 return `<div class="tip">Check uncertain writes at the destination using the original reference. For a confirmed write, open a separate reversal workflow on the same API and select the original reference. ANF never retries an external change automatically.</div>`+
 card('Workflow submissions',d.transactions.map(r=>`<div class="cm-entry stack">
 ${row(r.title,when(r.at)+' · '+r.id,tag(r.status))}
 <code>POST ${esc(r.base+r.path)}</code>
 ${r.parent?none('Compensates '+r.parent):''}${r.proof?none('Verified against '+r.proof):''}
 ${r.status==='uncertain'?form('reconcile',`<div class="controls">${pick('status','Verified result',[['completed','Applied'],['not_applied','Not applied']])}${field('proof','External reference','CASE-123')}</div>`,'Record result',{id:r.id}):''}</div>`).join('')||none('Approved workflow submissions appear here.'))+
 '<a class="btn" href="#workflows">Open workflows →</a>'
}
function reputation(d){
 return `<div class="tip">Scores start at five eligible requests. Agent scores measure successful requests relative to successes and denied or invalid requests. Application and provider scores measure successful executions. A score never grants access.</div>`+
 ['Agent','Application','Provider'].map(kind=>card(kind+' history',d.scores.filter(s=>s.kind===kind).map(s=>`<div class="cm-entry">
 ${row(s.label,`${s.successful} successful · ${s.failed} unsuccessful · ${s.excluded} excluded`,tag(s.score===null?`${s.total} / 5 samples`:s.score+'%'))}
 ${s.score===null?'':`<progress max="100" value="${s.score}"></progress>`}</div>`).join('')||none('No observations for this category.'))).join('')
}
function security(d,state){
 const policy=d.network
 const control=policy.managed?(state.security.mfa?form('origin',field('origin','API hostname or HTTPS origin','https://api.example.org')+
   '<small>Use the API base host from your draft. It may differ from your website. ANF adds HTTPS to bare hostnames. Omit the path.</small><small role="alert"></small>','Approve origin',{allow:true}):
   '<a class="btn" href="#settings">Set up MFA to manage origins</a>'):none('Origins are fixed by the deployment configuration.')
 return (policy.restricted?card('Approved API origins',policy.origins.map(origin=>row(origin,'Exact hostname · HTTPS only',policy.managed&&state.security.mfa?act('origin','Remove approval',{origin,allow:false},'warn'):'')).join('')+control):'')+
 card('Signals · last 24 hours',d.signals.map(s=>row(s.action,s.actor+' · '+s.result+' · '+when(s.last),tag(s.n+' occurrences'))).join('')||none('No signals in the last 24 hours.'))+
 card('Audit integrity',`<small>Store this signing key fingerprint separately before verifying downloads.</small><code>${esc(d.fingerprint)}</code>
 <div class="row"><button type="button" id="verifyEvidence">Verify history</button><button type="button" id="saveEvidence">Export signed JSON</button></div>
 <p id="cmCheck" role="status"></p>`)
}
function identity(d,state){
 const cfg=d.identity.issuer,agents=state.agents.filter(a=>!a.revoked&&a.expires>Date.now())
 return card('OAuth 2.0 and OpenID Connect',`<p>Use an existing client and an issuer that signs ES256 tokens. Only permissions shared by the agent and the verified user grant are available.</p>
 ${cfg?row(cfg.issuer,cfg.client+' · '+cfg.kids.join(', '),act('disconnect','Disconnect',{},'warn')):none('No external issuer connected.')}
 ${agents.length?form('issuer',`${pick('agentId','Agent',agents.map(a=>[a.id,a.name]))}${field('issuer','Issuer URL','https://id.example.org')}
 <div class="controls">${field('client','Client ID','Application client ID') }${field('audience','API audience','urn:anf')}</div>
 <label>Public JWKS<textarea required name="keys" rows="5" placeholder='{"keys":[…]}' maxlength="8000"></textarea></label><small>Use public signing keys only. Changing trust clears existing delegated grants.</small>`,'Review issuer'):'<a class="btn" href="#agents">Create an agent first →</a>'}`)+
 card('Delegated access',d.identity.grants.map(g=>row(g.subject.slice(0,12)+'…',JSON.parse(g.permissions).join(', ')+' · expires '+when(g.expires)+' · '+g.preferenceCount+' preferences',act('revoke','Revoke',{id:g.id},'warn'))).join('')||none('No active user grants.'))
}

export async function mountModules(node,{page,state,api,modal,show,busy,toast,download,refresh}){
 const nav=modules.map(([key,name,desc],i)=>`<a href="#${key}" ${page===key?'aria-current="page"':''}><span>${String(i+1).padStart(2,'0')}</span><b>${name}</b><small>${desc}</small></a>`).join('')
 if(page==='modules'){
   node.innerHTML=`<h1>Community modules</h1><p>Explore the ten building blocks of your workspace.</p><div class="cm-grid">${nav}</div>`
   return
 }
 const d=await api('community')
 if(!node.isConnected)return
 const [,title,desc]=modules.find(([key])=>key===page)
 const panel={memory,negotiation,payments,transactions,reputation,security,identity}[page]
 node.innerHTML=`<a href="#modules" class="link">← All modules</a><h1>${title}</h1><p>${desc}</p>
 <div class="cm-nav">${modules.map(([key,name])=>`<a href="#${key}" ${page===key?'aria-current="page"':''}>${name}</a>`).join('')}</div>${panel(d,state)}`
 async function change(el){
   const op=el.dataset.op
   const data=JSON.parse(el.dataset.meta)
   if(el.tagName==='FORM'){
     for(const [k,v] of new FormData(el)){
       const type=el.elements.namedItem(k).type
       data[k]=type==='number'?Number(v):type==='checkbox'?true:['values','terms'].includes(k)?split(v):v.trim()
     }
   }
   if(op==='issuer'){
     try{data.keys=JSON.parse(data.keys).keys;if(!Array.isArray(data.keys)||data.keys.some(k=>!k||'d' in k))throw Error()}
     catch{toast('Enter a public JWKS with a keys array');return}
   }
   let label=titleFor[op],summary=`<pre>${esc(JSON.stringify(data,null,2))}</pre>`
   if(op==='origin'){
     const alert=el.querySelector('[role=alert]')
     if(alert)alert.textContent=''
     try{Object.assign(data,await api('checkorigin',data))}
     catch(error){
       if(alert)alert.textContent=error.message
       else toast(error.message)
       return
     }
     if(!node.isConnected||modal.open)return
     label=data.allow?'Approve API origin':'Remove approval'
     summary=`<pre>${esc(data.origin)}</pre><p>${data.allow?
       'Reviewed workflows can send credentials to this host. Approval alone does not publish any operation.':
       'New connector and workflow calls to this host will be blocked. Drafts, credentials and grants stay saved. Approving this host again may restore access.'}</p>`
   }
   const id=crypto.randomUUID()
   show(label,`${summary}
    <form class="stack" id="cmProof"><label>Console access key<input name="key" required type="password" autocomplete="current-password"></label>
    ${state.security.mfa?'<label>Authenticator or recovery code<input name="code" required autocomplete="one-time-code"></label>':''}
    <label class="check"><input name="confirm" type="checkbox" required>I reviewed and approve this exact change.</label>
    <button class="primary">${esc(label)}</button></form>`)
   modal.querySelector('#cmProof').onsubmit=event=>{
     event.stopPropagation();event.preventDefault()
     const form=event.target,proof=Object.fromEntries(new FormData(form))
     form.reset()
     busy(form.querySelector('button'),async()=>{
       await api('change',{...proof,op,data,id,confirm:true})
       if(!node.isConnected)return
       if(form.isConnected)modal.close()
       await refresh()
       toast(op==='origin'?(data.allow?'API origin approved':'Approval removed'):'Change recorded')
     })
   }
 }
 node.onsubmit=ev=>{ev.preventDefault();ev.stopPropagation();change(ev.target)}
 node.onclick=ev=>{
   const b=ev.target.closest('button')
   if(!b)return
   if(b.dataset.op)return change(b)
   if(['verifyEvidence','saveEvidence'].includes(b.id))busy(b,async()=>{
     const report=await api('evidence')
     const valid=report.valid&&report.fingerprint===d.fingerprint
     node.querySelector('#cmCheck').textContent=valid?'Verified · '+report.rows.length+' signed history entries':'Verification failed. Check the signing key and database.'
     if(valid&&b.id==='saveEvidence')download('anf-evidence.json',report)
   })
 }
}
