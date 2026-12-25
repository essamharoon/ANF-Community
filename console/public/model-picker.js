const day=86400000
const optionLabel=m=>[m.id,m.recommended?'Recommended · GPT-6.2 Sol':'',m.new?'New':'',m.deprecated?'Deprecated':''].filter(Boolean).join(' · ')

export function modelPicker({api,modal,show,proof,submit,busy,names,source,saved}){
  show(source?'Browse models':'Add a model',`<form class="stack" autocomplete="off">
    <label>Provider<select name="provider">${Object.entries(names).map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select></label>
    <label id="aiHost">Provider hostname<input name="host" maxlength="255"></label>
    <label id="aiKey">Provider API key<input type="password" name="apiKey" autocomplete="new-password" minlength="8" maxlength="4096"></label>
    <small id="aiNote"></small>
    <div class="row"><button type="button" id="aiFetch">Refresh models</button><small role="status" id="aiStatus"></small></div>
    <div id="aiList" class="stack" hidden>
      <label>Search models<input type="search" id="aiSearch" placeholder="Filter by name"></label>
      <label>Available models<select id="aiChoices"></select></label>
      <small id="aiDetails"></small>
    </div>
    <label class="check"><input type="checkbox" id="aiManual">Enter a model ID or deployment name manually</label>
    <label id="aiID" hidden>Model ID or deployment name<input name="model" maxlength="100"></label>
    ${proof}
    <button type="submit" class="primary">Save model</button><p class="msg"></p></form>`)
  const f=modal.querySelector('form'),$=s=>f.querySelector(s)
  const {provider,model,host,apiKey}=f.elements
  const list=$('#aiList'),choices=$('#aiChoices'),search=$('#aiSearch'),manual=$('#aiManual')
  const status=$('#aiStatus'),details=$('#aiDetails'),fetchButton=$('#aiFetch')
  let entries=[],version=0,checkedAt=0
  function mode(){
    list.hidden=manual.checked||!entries.length
    $('#aiID').hidden=!manual.checked
    model.required=manual.checked
    model.disabled=!manual.checked
    choices.required=!list.hidden
    choices.disabled=list.hidden
    $('button[type=submit]').disabled=!manual.checked&&!choices.value
  }
  function detail(){
    const m=entries.find(x=>x.id===choices.value)
    details.textContent=m?[m.context?m.context.toLocaleString()+' tokens':'',
      m.usdPerMillion?'USD per million tokens · input '+m.usdPerMillion[0]+' · output '+m.usdPerMillion[1]:'',
      m.deprecated?'Deprecated by provider. Choose another model.':''].filter(Boolean).join(' · '):''
    mode()
  }
  function filter(keep){
    const matches=entries.filter(m=>m.id.toLowerCase().includes(search.value.toLowerCase().trim()))
    choices.replaceChildren(new Option(matches.length?'Select a model':'No matches',''))
    for(const m of matches)choices.add(new Option(optionLabel(m),m.id))
    choices.value=matches.some(m=>m.id===keep)?keep:''
    detail()
  }
  function clear(){
    version++
    entries=[]
    checkedAt=0
    search.value=status.textContent=model.value=''
    filter('')
    fetchButton.disabled=false
  }
  async function discover(force){
    if(!source&&!apiKey.disabled&&(!apiKey.value||!apiKey.checkValidity())){
      if(force)apiKey.reportValidity()
      return
    }
    if(!host.disabled&&!host.checkValidity()){if(force)host.reportValidity();return}
    const n=++version
    fetchButton.disabled=true
    status.textContent='Checking available models…'
    try{
      const args=source?{profile:source.id}:{provider:provider.value,host:host.value.trim(),apiKey:apiKey.value}
      const result=await api('aimodels',{...args,refresh:force})
      if(n!==version||!f.isConnected)return
      entries=result.models
      checkedAt=result.checkedAt
      status.textContent=entries.length+' listed · '+new Date(checkedAt).toLocaleString()+
        (result.missing?' · Saved model missing from this list. Verify access before using it.':'')+
        (!entries.length?' · Check access or enter an ID manually.':'')
      filter(choices.value)
    }catch(err){
      if(n===version&&f.isConnected)status.textContent=err.message+(entries.length?' Showing previous results.':' Manual entry is available.')
    }finally{if(n===version)fetchButton.disabled=false}
  }
  const clean=()=>{version++;clearInterval(timer)}
  const timer=setInterval(()=>{
    if(!f.isConnected||!modal.open)return clean()
    if(source&&checkedAt&&!fetchButton.disabled&&Date.now()-checkedAt>=day){
      checkedAt=0
      discover(true)
    }
  },60000)
  modal.addEventListener('close',clean,{once:true})
  search.oninput=()=>filter(choices.value)
  choices.onchange=detail
  manual.onchange=mode
  fetchButton.onclick=()=>discover(true)
  apiKey.oninput=host.oninput=clear
  apiKey.onchange=host.onchange=()=>{if(!manual.checked)discover(false)}
  provider.onchange=()=>{
    const id=provider.value
    clear()
    manual.checked=false
    apiKey.value=host.value=''
    apiKey.disabled=$('#aiKey').hidden=!!source||id==='ollama'
    apiKey.required=!apiKey.disabled
    host.disabled=$('#aiHost').hidden=!!source||!['azure','ollama'].includes(id)
    host.required=!host.disabled&&id==='azure'
    host.placeholder=id==='azure'?'resource.openai.azure.com':'127.0.0.1, localhost or ollama'
    $('#aiNote').textContent=source?'Using the saved connection for '+source.model+'. Saving adds a separate model.':
      id==='ollama'?'Installed models on port 11434. No key required.':
      id==='azure'?'Listing deployments requires Azure management access in Coolify. The API key is for planning.':
      'Leaving the key field checks the catalog at '+names[id]+'. Use a dedicated provider key. No goal is sent.'
    mode()
    if(source||id==='ollama')discover(false)
  }
  if(source){provider.value=source.provider;provider.disabled=true}
  provider.onchange()
  submit(f,busy,async values=>{
    if(!manual.checked)values.model=choices.value
    if(source)values.reuse=source.id
    apiKey.value=f.elements.key.value=''
    if(f.elements.code)f.elements.code.value=''
    const next=await api('aimodel',values)
    if(f.isConnected){modal.close();saved(next)}
  })
}
