// Native drag and drop, click-to-add and keyboard-friendly ordering share the
// same edit operations. All state stays in the draft until explicitly saved.
export function blockEditor({el,canvas,shadow,spec,draft,preview,esc:e,toast}){
  const names={heading:'Heading',text:'Text',field:'API field',badge:'Badge',number:'Number',date:'Date',image:'Artwork',
    button:'Action',divider:'Divider',space:'Spacer',native:'Service block'}
  const symbols={heading:'H',text:'T',field:'{ }',badge:'◉',number:'#',date:'□',image:'▧',button:'↗',divider:'―',space:'↕',native:'▤'}
  let selected=-1,drag=null,editing=true
  const past=[],future=[]
  const blocks=()=>draft.blocks||[]
  const native=()=>({type:'native',span:2,align:'start'})
  const stack=()=>shadow.querySelector('[data-editor]')
  const current=()=>blocks()[selected]
  const locked=b=>spec.locked&&b.type==='native'
  const option=(v,text,active)=>`<option value="${e(v)}" ${active?'selected':''}>${e(text)}</option>`
  const control=(op,text,disabled=false)=>`<button data-edit="${op}" ${disabled?'disabled':''}>${text}</button>`
  function snapshot(){return structuredClone({blocks:draft.blocks,selected})}
  function remember(){
    past.push(snapshot())
    if(past.length>60)past.shift()
    future.length=0
  }
  function restore(from,to){
    if(!from.length)return
    to.push(snapshot())
    const saved=from.pop()
    if(saved.blocks)draft.blocks=saved.blocks
    else delete draft.blocks
    selected=saved.selected
    refresh()
  }
  function refresh(){
    render()
    preview()
  }
  function insert(type,at){
    if(blocks().length>=24)return toast('A card can have up to 24 blocks.')
    if(type==='native'&&blocks().some(b=>b.type==='native'))return
    remember()
    draft.blocks??=[native()]
    const block={type,span:2,align:'start'}
    if(['heading','text','badge'].includes(type))Object.assign(block,{text:names[type],key:''})
    if(['field','date','number'].includes(type))Object.assign(block,{text:'',key:spec.bindings[0]})
    if(type==='image')block.key='image'
    if(type==='button')Object.assign(block,{text:'View details',target:'',inputs:[],primary:true})
    selected=Math.min(at??draft.blocks.length,draft.blocks.length)
    draft.blocks.splice(selected,0,block)
    refresh()
  }
  function move(i,to){
    if(i===to||to<0||to>=blocks().length)return
    remember()
    draft.blocks.splice(to,0,draft.blocks.splice(i,1)[0])
    selected=to
    refresh()
  }
  function props(b){
    if(!b)return '<small>Select a block on the canvas to edit it.</small>'
    const fixed=['divider','space','native'].includes(b.type)
    const text=(label)=>`<label>${label}<input data-bind="text" maxlength="160" value="${e(b.text)}"></label>`
    const binding=(key,i)=>`<select data-bind="${i==null?'key':'input'}" data-index="${i??''}">
      ${i!=null?option('','Ask the viewer',!key):['heading','text','badge'].includes(b.type)?option('','Custom text',!key):''}
      ${spec.bindings.map(k=>option(k,k,key===k)).join('')}</select>`
    const target=spec.targets.find(t=>t.id===b.target)
    let body=''
    if(b.type==='button'){
      body=text('Button label')+`<label>API action<select data-bind="target"><option value="">Select action…</option>
      ${spec.targets.map(t=>option(t.id,(t.proposal?'Propose · ':'Read · ')+t.title,t===target)).join('')}</select></label>
      ${target?.proposal?'<small>Requires a user confirmation and owner review. No automatic write.</small>':''}
      ${target?.args.map((a,i)=>`<label>${e(a.label)}${binding(b.inputs[i],i)}</label>`).join('')||''}
      <label class="row"><input type="checkbox" data-bind="primary" ${b.primary?'checked':''}>Primary button</label>`
    }else if(b.type==='image')body='<small>Bound to the approved event artwork.</small>'
    else if(b.type==='native')body='<small>Includes the original service content and controls. Edit them in Service settings below.</small>'
    else if(!fixed)body=(spec.bindings.length?`<label>Content source${binding(b.key)}</label>`:'')+text(b.key?'Label (optional)':'Text')
    return `<div class="cs-props stack tight"><h3>${names[b.type]}</h3>${body}
      ${fixed?'':`<div class="cs-style"><label>Width<select data-bind="span">${option(2,'Full',b.span===2)}${option(1,'Half',b.span===1)}</select></label>
      <label>Align<select data-bind="align">${['start','center','end'].map(a=>option(a,a,b.align===a)).join('')}</select></label></div>`}
      ${b.type!=='native'&&spec.bindings.length?`<label>Show block when<select data-bind="when">${option('','Always',!b.when)}${spec.bindings.map(k=>option(k,k,k===b.when)).join('')}</select></label>
      ${b.when?`<label>Condition<select data-bind="match">${option('present','Has a value',b.match==='present')}${option('empty','Is empty',b.match==='empty')}${option('equals','Equals',b.match==='equals')}</select></label>
      ${b.match==='equals'?`<label>Value<input data-bind="expected" maxlength="160" value="${e(b.expected||'')}"></label>`:''}`:''}`:''}
      <div class="row">${control('up','↑',selected===0)}${control('down','↓',selected===blocks().length-1)}
      ${control('duplicate','Duplicate',b.type==='native'||blocks().length>=24)}${control('remove','Remove',locked(b))}</div></div>`
  }
  function render(){
    const types=Object.keys(names).filter(t=>{
      if(t==='native')return spec.kind!=='template'&&draft.blocks&&!blocks().some(b=>b.type==='native')
      if(t==='button')return spec.targets.length
      if(t==='image')return spec.artwork
      if(['field','date','number'].includes(t))return spec.bindings.length
      return true
    })
    el.innerHTML=`<div class="apart"><h3>Blocks</h3><div class="row">${control('undo','Undo',!past.length)}${control('redo','Redo',!future.length)}</div></div>
    <small>Drag to the canvas or click to add. ${spec.locked?'The service block is required for this step.':''}</small>
    ${spec.kind==='collection'&&spec.bindings.length?`<div class="row"><button data-edit="summary">Summary template</button><button data-edit="list">Details template</button></div>`:''}
    <div class="cs-palette">${types.map(t=>`<button draggable="true" data-add="${t}"><b>${symbols[t]}</b>${names[t]}</button>`).join('')}</div>
    ${props(current())}`
  }
  function decorate(){
    const grid=stack()
    if(!grid)return
    grid.classList.toggle('editing',editing)
    for(const [i,cell] of Array.from(grid.children).entries()){
      cell.draggable=editing
      if(editing){
        cell.tabIndex=0
        cell.setAttribute('aria-label',names[blocks()[i].type]+' block '+(i+1))
        cell.classList.toggle('selected',selected===i)
      }
    }
  }
  function refreshSelection(i){
    selected=i
    render()
    decorate()
  }
  el.onclick=event=>{
    event.stopPropagation()
    const button=event.target.closest('button')
    if(!button)return
    editing=true
    if(button.dataset.add)return insert(button.dataset.add)
    const b=current()
    switch(button.dataset.edit){
      case 'summary':
      case 'list':{
        if(spec.kind!=='collection'||!spec.bindings.length)return
        if(draft.blocks?.length&&!confirm('Replace the canvas with this template? Undo restores your edits.'))return
        remember()
        const compact=button.dataset.edit==='summary'
        draft.blocks=spec.bindings.slice(0,compact?3:24).map((key,i)=>({
          key,text:i?key.replaceAll('_',' '):'',type:i?'field':'heading',span:i&&compact?1:2,align:'start'
        }))
        selected=0
        break
      }
      case 'undo':return restore(past,future)
      case 'redo':return restore(future,past)
      case 'up':return move(selected,selected-1)
      case 'down':return move(selected,selected+1)
      case 'remove':
        if(locked(b))return
        remember()
        draft.blocks.splice(selected,1)
        selected=Math.min(selected,blocks().length-1)
        break
      case 'duplicate':
        remember()
        draft.blocks.splice(++selected,0,structuredClone(b))
        break
    }
    refresh()
  }
  el.oninput=event=>{
    event.stopPropagation()
    const t=event.target,k=t.dataset.bind,b=current()
    if(!k||!b)return
    remember()
    if(k==='when'){
      b.when=t.value
      b.match='present'
      delete b.expected
    }else if(k==='target'){
      b.target=t.value
      b.inputs=spec.targets.find(x=>x.id===b.target)?.args.map(()=> '')||[]
    }else if(k==='input')b.inputs[Number(t.dataset.index)]=t.value
    else if(k==='key'){
      b.key=t.value
      b.text=t.value?'':names[b.type]
    }else b[k]=k==='span'?Number(t.value):k==='primary'?t.checked:t.value
    if(k==='text'||k==='expected'){
      el.querySelector('[data-edit=undo]').disabled=false
      el.querySelector('[data-edit=redo]').disabled=true
      preview()
    }else refresh()
  }
  function start(event,source){
    drag=source
    event.dataTransfer.effectAllowed=source.type?'copy':'move'
    event.dataTransfer.setData('text/plain',source.type||'Card block')
    canvas.classList.add('cs-dragging')
  }
  el.ondragstart=ev=>{
    const type=ev.target.closest('[data-add]')?.dataset.add
    if(type)start(ev,{type})
  }
  const cellFor=ev=>ev.composedPath().find(n=>n.parentNode===stack()&&n.dataset?.index!==undefined)
  shadow.addEventListener('dragstart',ev=>{
    const cell=cellFor(ev)
    if(editing&&cell)start(ev,{index:Number(cell.dataset.index)})
  })
  const clear=()=>shadow.querySelectorAll('.drop-before,.drop-after').forEach(n=>n.classList.remove('drop-before','drop-after'))
  function end(){
    clear()
    drag=null
    canvas.classList.remove('cs-dragging')
  }
  el.ondragend=end
  canvas.ondragend=end
  function destination(ev){
    const cell=cellFor(ev)
    if(!cell)return blocks().length
    const rect=cell.getBoundingClientRect()
    const after=ev.clientY>rect.top+rect.height/2
    cell.classList.add(after?'drop-after':'drop-before')
    return Number(cell.dataset.index)+Number(after)
  }
  canvas.ondragover=ev=>{
    if(!drag)return
    ev.preventDefault()
    ev.dataTransfer.dropEffect=drag.type?'copy':'move'
    clear()
    destination(ev)
  }
  canvas.ondrop=ev=>{
    if(!drag)return
    ev.preventDefault()
    const {type,index}=drag,at=destination(ev)
    end()
    editing=true
    if(type)insert(type,at)
    else move(index,at>index?at-1:at)
  }
  function select(ev){
    const cell=cellFor(ev)
    if(!cell||!editing)return
    ev.preventDefault()
    refreshSelection(Number(cell.dataset.index))
  }
  shadow.addEventListener('click',select)
  shadow.addEventListener('keydown',ev=>{if(['Enter',' '].includes(ev.key))select(ev)})
  render()
  return {decorate,get editing(){return editing},toggle(){editing=!editing;preview()}}
}
export const editorCSS=`
.editing:empty{display:block;min-height:180px;border:1px dashed #71a893;border-radius:12px}
.editing:empty:before{display:block;text-align:center;content:"Drop a block here";padding-top:72px}
.editing>.cell{cursor:grab;border-radius:6px;position:relative;min-height:16px}
.editing>.cell>*{pointer-events:none}
.editing>.cell:hover{outline:1px dashed #09694d;outline-offset:3px}
.editing>.selected,.editing>.cell:focus-visible{outline:2px solid #09694d;outline-offset:3px}
.drop-before{box-shadow:0 -4px #20ab75}.drop-after{box-shadow:0 4px #20ab75}
`
