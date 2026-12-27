// Serialized into the sandbox. All authority stays with the host and server.
export function cardLanguages(){
  const groups={
    shared:{
      "Search": "検索",
      "Search results": "結果を検索",
      "No matching results.": "一致する結果がありません。",
      "My tickets": "マイチケット",
      "Cancel": "キャンセル",
      " Riyadh time": "（リヤド時間）",
      "Checking availability…": "空き状況を確認しています…",
      "Request unavailable. Check your access or try again.": "処理できません。アクセス権を確認するか、もう一度お試しください。",
      "No results.": "結果がありません。",
      " Showing partial results.": " 一部の結果のみ表示しています。",
    },
    events:{
      "Event name": "イベント名",
      "Event or team name": "イベント名またはチーム名",
      "Search Revel events by name": "Revelでイベントを検索",
      "Event information by name": "イベント情報",
      "Search Revel organizations": "Revelの団体を検索",
      "Event details": "イベント詳細",
      "Compare tickets": "チケットを比較",
      "Select an event to see details or ticket options.": "イベントを選んで詳細やチケットの種類をご確認ください。",
      "Choose an event by its full name or open its Revel page.": "イベントを正式名称で選択するか、Revelで開いてください。",
      "No matching event. Try a shorter name.": "該当するイベントがありません。短い名前で検索してください。",
    },
    details:{
      "Waitlist open": "キャンセル待ち受付中",
      "Ticket required": "チケットが必要です",
      "Full": "満席",
      "Ends ": "終了 ",
      "RSVP before ": "回答期限 ",
    },
    account:{
      "Revel account and ticket services": "Revelのアカウントとチケット",
      "My Tickets": "マイチケット",
      "My ticket": "マイチケット",
      "My RSVPs": "参加予定",
      "My invitations": "招待一覧",
      "My invoice totals": "請求金額",
      "View Ticket": "チケットを表示",
      "Booking reference": "予約番号",
      "Ticket no.": "チケット番号",
      "Ticket QR code": "チケットのQRコード",
      "Keep this QR code private.": "このQRコードは他の人に見せないでください。",
      "Back to My Tickets": "マイチケットに戻る",
      "active": "有効",
      "cancelled": "キャンセル済み",
      "Open in Revel": "Revelで開く",
      "Verifying your ticket…": "チケットを確認しています…",
      "Ticket unavailable. Refresh My tickets and try again.": "チケットを表示できません。マイチケットを更新して再試行してください。",
      "Showing Revel’s default dashboard results. Manage records in Revel.": "Revelのダッシュボードの情報です。管理はRevelで行ってください。",
      "First results only. Continue in Revel for the full list.": "一覧の一部です。すべての情報はRevelでご確認ください。",
      "No records returned by Revel.": "Revelに該当する情報がありません。",
    },
    demo:{
      "Demo actions": "デモ操作",
      "Resell": "リセール",
      "Transfer": "譲渡",
      " · Demo": "（デモ）",
      "Recipient email": "受取人のメールアドレス",
      "Resale price (SAR)": "リセール価格（SAR）",
      "Simulation only. No listing will be published.": "デモです。実際には出品されません。",
      "Use a sample email. No message or ticket will be sent.": "架空のメールアドレスを入力してください。メールやチケットは送信されません。",
      "Submit": "送信",
      "Done": "完了",
      "Enter a valid email address.": "有効なメールアドレスを入力してください。",
      "Enter a nonnegative price with up to two decimals.": "0以上の金額を小数点以下2桁以内で入力してください。",
      "Demo listing created": "出品デモが完了しました",
      "Demo transfer completed": "譲渡デモが完了しました",
      "Nothing published. Your ticket remains active.": "実際には出品されていません。チケットは引き続き有効です。",
      "Nothing sent. Your ticket remains active.": "実際には送信されていません。チケットは引き続き有効です。",
      "Resale price · SAR ": "リセール価格 · SAR ",
      "Recipient · ": "受取人 · ",
    },
    actions:{
      "Continue": "続ける",
      "Test mapping": "マッピングをテスト",
      "A required value is missing.": "必須項目を入力してください。",
      "Send for owner review": "管理者に確認を依頼",
      "Send a proposal for owner review. This does not run the operation.": "管理者に提案を送ります。操作は実行されません。",
      "Sending proposal for review…": "提案を送信しています…",
      "Proposal outcome unknown. Check Workflows before retrying.": "提案の結果が不明です。再試行する前にワークフローをご確認ください。",
      "Pending owner review · ": "管理者の確認待ち · "
    },
    booking:{
      "{n} ticket":"{n}枚","{n} tickets":"{n}枚",
      "Limit · {n} ticket per person":"お一人様{n}枚まで","Limit · {n} tickets per person":"お一人様{n}枚まで",
      "Ticket options by event name": "チケットの選択",
      "Active ticket": "有効なチケット",
      "Confirmed": "予約確定",
      "Review free reservation": "無料予約の内容を確認",
      "Review reservation": "予約内容の確認",
      "REVIEW RESERVATION": "予約内容の確認",
      "Edit selection": "選択を変更",
      "No payment required. Confirm only if the details match.": "お支払いは不要です。内容に間違いがない場合のみ確定してください。",
      "Confirm free reservation": "無料予約を確定",
      "Reservation confirmed": "予約が確定しました",
      "Tickets issued · ": "発券枚数 · ",
      "Subtotal · ": "小計 · ",
      "Total · 0 ": "合計 · 0 ",
      "Check tickets on Revel": "Revelでチケットを確認",
      "Buy tickets on Revel ↗": "Revelで購入 ↗",
      "Get tickets on Revel ↗": "Revelでチケットを取得 ↗",
      "Connect for free reservations": "連携して無料予約する",
      "View My tickets on Revel": "Revelでマイチケットを表示",
      "Availability or price needs confirmation.": "空き状況または価格の確認が必要です。",
      "Confirming with Revel…": "Revelに予約を確認しています…",
      "Checking My tickets with Revel…": "Revelでマイチケットを確認しています…",
      "Revel lists an active ticket for this selection. Check My tickets for details.": "有効なチケットが見つかりました。マイチケットで詳細をご確認ください。",
      "We could not verify this reservation. Check My tickets in Revel before booking again.": "予約を確認できませんでした。再予約の前にRevelのマイチケットをご確認ください。",
      "Use the ticket picker below. Availability is checked at review.": "チケットを選択してください。予約内容の確認時に空き状況を確認します。",
      "Review your selection. No tickets have been issued.": "選択内容をご確認ください。まだ発券されていません。",
      "Revel confirmed your free reservation.": "Revelで無料予約が確定しました。",
      "Refresh ticket options and check the quantity.": "チケット情報を更新して枚数をご確認ください。",
      "Review unavailable. Check My tickets or open Revel. No booking submitted.": "予約内容を確認できません。マイチケットまたはRevelをご確認ください。予約は送信されていません。",
      "ChatGPT could not reach this action. Refresh the ANF connection.": "操作できません。ANFとの接続を更新してください。",
      "Approve booking access in ANF and Revel, then refresh ticket options. Nothing reserved.": "ANFとRevelで予約権限を許可してからチケット情報を更新してください。まだ予約されていません。",
      " each": "（1枚あたり）",
      " · variable or unconfirmed price": " · 変動価格または未確定",
    },
  }
  const ja=Object.assign({},...Object.values(groups))
  function tag(value){
    if(typeof value!=='string'||value.length>64||!value.trim())return ''
    try{return Intl.getCanonicalLocales(value.trim())[0]||''}catch{return ''}
  }
  // Only authored display copy, never data rows, handles or action identifiers.
  function labels(designs){
    const sections=new Set(['shared'])
    for(const [kind,design] of Object.entries(designs)){
      if(['search','details','organizations'].includes(kind)||design.showSearch)sections.add('events')
      if(kind==='details')sections.add('details')
      if(['tickets','review','receipt'].includes(kind))sections.add('booking')
      if(['myTickets','pass','services','organizations','resell','transfer'].includes(kind)||kind.startsWith('my'))sections.add('account')
      if(design.showDemo||['resell','transfer'].includes(kind))sections.add('demo')
      if(design.blocks?.some(b=>b.type==='button'))sections.add('actions')
    }
    const copy=new Set([...sections].flatMap(k=>Object.keys(groups[k])))
    for(const d of Object.values(designs)){
      copy.add(d.title)
      for(const x of [...(d.fields||[]),...(d.actions||[])])copy.add(x.label)
      for(const b of d.blocks||[]){
        copy.add(b.text)
        copy.add(b.call?.title)
        for(const arg of b.call?.args||[])copy.add(arg.label)
      }
    }
    return [...copy].filter(x=>typeof x==='string'&&x.trim()&&x.length<=300)
  }
  async function device(code,designs){
    const targetLanguage=tag(code)
    if(!targetLanguage||!globalThis.Translator||/^en(-|$)/.test(targetLanguage))return {}
    const pair={sourceLanguage:'en',targetLanguage}
    const base=/^ja(-|$)/.test(targetLanguage)?ja:{}
    const values=[]
    let translator
    try{
      if(await globalThis.Translator.availability(pair)!=='available')return {}
      translator=await globalThis.Translator.create(pair)
      for(const text of labels(designs).slice(0,220)){
        if(Object.hasOwn(base,text))continue
        const t=await translator.translate(text)
        if(t.trim()&&(!text.includes('{n}')||t.split('{n}').length===2))values.push([text,text.match(/^\s*/)[0]+t.trim()+text.match(/\s*$/)[0]])
      }
    }catch{/* Embedded hosts may disable translation. Keep the source copy. */}
    finally{translator?.destroy?.()}
    return values.length?{[targetLanguage]:{...base,...Object.fromEntries(values)}}:{}
  }
  return {ja,tag,labels,device}
}

export function mount(root=document,preview){
  const {ja,tag}=cardLanguages()
  let host=tag(preview?.locale)||tag(globalThis.window?.openai?.locale)||tag(globalThis.navigator?.language)||'en'
  let locale,defaultLanguage=tag(preview?.defaultLanguage),packs=preview?.packs||{},dictionary={}
  const tr=text=>typeof text==='string'&&Object.hasOwn(dictionary,text)?dictionary[text]:text
  function language(config){
    locale=tag(config?.language)||defaultLanguage||host
    const lang=new Intl.Locale(locale)
    dictionary=packs[locale]||(lang.language==='ja'?ja:{})
    const el=root.documentElement||root.host
    if(el){
      el.lang=locale
      el.dir=lang.getTextInfo?.().direction||lang.textInfo?.direction||(/^(Arab|Hebr|Thaa|Nkoo|Adlm|Rohg|Syrc)$/.test(lang.maximize().script)?'rtl':'ltr')
      if(root.body)root.body.dir=el.dir
    }
  }
  language()
  const counted=(one,many,n)=>tr(n===1?one:many).replace('{n}',n.toLocaleString(locale))
  let designs={},design={}
  const action=(key,config=design)=>config?.actions?.find(item=>item.key===key)
  const visible=key=>design.fields?.find(item=>item.key===key)?.visible!==false
  const label=(key,fallback,config=design)=>tr(action(key,config)?.label||fallback)
  const field=(config,key,fallback)=>tr(config?.fields?.find(item=>item.key===key)?.label||fallback)
  function style(el,config){
    if(!el.style)return
    const hex=config.color||'#006b53'
    const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
    el.style.setProperty('--accent',hex)
    el.style.setProperty('--ink',.2126*r+.7152*g+.0722*b>.18?'#000':'#fff')
    el.style.setProperty('--space',({compact:'10px',airy:'24px'})[config.spacing]||'')
    el.style.setProperty('--gap',({compact:'6px',airy:'15px'})[config.spacing]||'')
  }
  const list=root.querySelector('main'),info=root.getElementById('info')
  const form=root.querySelector('form'),heading=root.querySelector('header')
  let opening=false,seq=0,waiting=0,actions={},current,committing=false,order,checking=false
  function notify(method,params,request=false){
    if(preview)return
    parent.postMessage({jsonrpc:'2.0',method,params,...(request?{id:++seq}:{})},'*')
  }
  function call(name,args={},write=false){
    if(preview||!name||waiting||committing)return
    committing=write
    info.textContent=write?tr('Confirming with Revel…'):tr('Checking availability…')
    notify('tools/call',{name,arguments:args},true)
    waiting=seq
    if(typeof window.setTimeout==='function'){
      const id=seq
      window.setTimeout(()=>{if(waiting===id)failed()},25000)
    }
  }
  function reconcile(data){
    checking=false
    const result=data?.structuredContent?.result
    const tickets=result?.kind==='personal'&&Array.isArray(result.rows)?result.rows.filter(t=>
      t.name===order?.event&&t.tier===order.tier&&t.status==='active'&&Date.parse(t.start)===Date.parse(order.start)):[]
    list.replaceChildren()
    info.textContent=tickets.length?tr('Revel lists an active ticket for this selection. Check My tickets for details.'):
      tr('We could not verify this reservation. Check My tickets in Revel before booking again.')
    if(tickets.length){
      const card=add(list,'article','')
      add(card,'strong',tr('Active ticket'),'success')
      add(card,'h2',order.event)
      add(card,'div',order.tier)
    }
    button(list,tr('View My tickets on Revel'),()=>notify('ui/open-link',{url:'https://revel.eh4.me/dashboard/tickets'},true))
    myTickets()
    order=undefined
  }
  function failed(){
    waiting=0
    if(proposalPending){
      proposalPending=false
      info.textContent=tr('Proposal outcome unknown. Check Workflows before retrying.')
      return
    }
    if(opening){
      opening=false
      info.textContent=tr('Ticket unavailable. Refresh My tickets and try again.')
      return
    }
    if(checking)return reconcile()
    if(committing){
      committing=false
      list.replaceChildren()
      if(!actions.myTickets||!order)return reconcile()
      checking=true
      call(actions.myTickets)
      info.textContent=tr('Checking My tickets with Revel…')
      return
    }
    info.textContent=tr('Request unavailable. Check your access or try again.')
  }
  function lookup(name,value){if(value.trim())call(name,{s1_search:value.trim()})}
  function add(el,tag,value,cls){
    const node=document.createElement(tag)
    node.textContent=value
    if(cls)node.className=cls
    el.append(node)
    return node
  }
  function button(el,label,fn,cls='secondary'){
    const b=add(el,'button',label,cls)
    b.onclick=fn
    return b
  }
  function myTickets(){
    if(actions.myTickets)button(list,tr('My tickets'),()=>call(actions.myTickets))
  }
  function showPass(ticket){
    const bits=ticket?.matrix
    if(!Array.isArray(bits)||bits.length<21||bits.length>177||!bits.every(r=>r.length===bits.length&&/^[01]+$/.test(r)))return failed()
    opening=false
    design=designs.pass||{}
    language(preview?.edit||design)
    if(list.dataset)list.toggleAttribute('data-custom',!!design.color&&design.color!=='#006b53')
    style(list,design)
    heading.textContent=tr(design.title||'My ticket')
    form.hidden=true
    list.replaceChildren()
    info.textContent=tr('Keep this QR code private.')
    const card=add(list,'article','','pass')
    cover(card,ticket)
    add(card,'h2',ticket.name)
    add(card,'div',ticket.tier+' · '+new Date(ticket.start).toLocaleString(locale==='en'?'en-GB':locale,{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Riyadh'})+tr(' Riyadh time'))
    if(ticket.reference)add(card,'small',tr('Booking reference'))
    if(ticket.reference)add(card,'code',ticket.reference)
    if(ticket.number&&visible('number'))add(card,'strong',field(design,'number',tr('Ticket no.'))+' '+ticket.number)
    const canvas=add(card,'canvas',tr('Ticket QR code'),'qr')
    canvas.width=canvas.height=(bits.length+8)*8
    canvas.setAttribute('role','img')
    canvas.setAttribute('aria-label',tr('Ticket QR code'))
    const ctx=canvas.getContext('2d')
    ctx.fillStyle='white'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.fillStyle='black'
    bits.forEach((line,y)=>[...line].forEach((bit,x)=>{if(bit==='1')ctx.fillRect((x+4)*8,(y+4)*8,8,8)}))
    button(card,label('back',tr('Back to My Tickets')),()=>render(current))
    compose(card,ticket)
  }
  // Simulations are local. Never submit form values to the host or a provider.
  function ticketDemo(card,demo){
    if(!demo&&(design.showDemo!==true||['resell','transfer'].every(k=>action(k)?.visible===false)))return
    const area=add(card,'div','','demo')
    function show(){
      language(preview?.edit||design)
      area.replaceChildren()
      style(area,design)
      add(area,'small',tr('Demo actions'))
      const buttons=add(area,'div','','pair')
      for(const key of ['resell','transfer'])if(action(key)?.visible!==false)button(buttons,label(key,key==='resell'?tr('Resell'):tr('Transfer')),()=>simulate(key))
    }
    function simulate(key){
      area.replaceChildren()
      const resale=key==='resell', config=designs[key]||{}
      language(preview?.edit||config)
      style(area,config)
      add(area,'strong',(tr(config.title)||(resale?tr('Resell'):tr('Transfer')))+tr(' · Demo'))
      const prompt=add(area,'label',field(config,resale?'price':'email',resale?tr('Resale price (SAR)'):tr('Recipient email')))
      const entry=add(prompt,'input','')
      entry.type=resale?'text':'email'
      entry.inputMode=resale?'decimal':'email'
      entry.autocomplete='off'
      entry.maxLength=resale?10:254
      entry.placeholder=resale?'50.00':'guest@example.com'
      const hint=add(area,'small',resale?tr('Simulation only. No listing will be published.'):tr('Use a sample email. No message or ticket will be sent.'))
      const buttons=add(area,'div','','pair')
      button(buttons,label('cancel',tr('Cancel'),config),show)
      const submit=button(buttons,label('submit',tr('Submit'),config),()=>{
        const value=entry.value.trim()
        if(resale?!/^\d{1,7}(?:\.\d{1,2})?$/.test(value):
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)||entry.validity?.valid===false){
          hint.textContent=resale?tr('Enter a nonnegative price with up to two decimals.'):tr('Enter a valid email address.')
          entry.focus?.()
          return
        }
        area.replaceChildren()
        add(area,'strong',resale?tr('Demo listing created'):tr('Demo transfer completed'))
        add(area,'div',resale?tr('Resale price · SAR ')+Number(value).toFixed(2):tr('Recipient · ')+value)
        add(area,'div',resale?tr('Nothing published. Your ticket remains active.'):tr('Nothing sent. Your ticket remains active.'))
        button(area,label('done',tr('Done'),config),show)
      },'primary')
      entry.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submit.click()}}
      compose(area,{},config)
      if(!preview)entry.focus?.()
    }
    if(demo)simulate(demo)
    else show()
  }
  function money(price,n,currency){
    const [whole,part='']=String(price).split('.')
    const v=String(BigInt(whole+part)*BigInt(n)).padStart(part.length+1,'0')
    return (part?v.slice(0,-part.length)+'.'+v.slice(-part.length):v)+' '+currency
  }
  function cover(card,row,explicit=false){
    if((!explicit&&!visible("image"))||typeof row?.image!=='string'||!/^https:\/\/revel-api\.eh4\.me\/media\/(?:[\w-]+\/)*[\w.-]+\.(png|jpe?g|webp)$/i.test(row.image))return
    const img=add(card,'img','','cover')
    img.alt=row.event||row.name
    img.referrerPolicy='no-referrer'
    img.onerror=()=>img.remove()
    img.src=row.image
  }
  function checkout(card,row,label){
    if(!/^https:\/\/revel\.eh4\.me\/events\/[\w-]+\/[\w-]+$/.test(row.open))return
    button(card,label,()=>notify('ui/open-link',{url:row.open},true),'secondary')
  }
  function choose(card,row){
    if(row.price_type!=='fixed'||row.can_purchase!==true||!/^\d{1,12}(\.\d{1,6})?$/.test(String(row.price))||
       !/^[A-Z]{3}$/.test(row.currency)||!row.name||!row.event){
      add(card,'small',tr('Availability or price needs confirmation.'))
      checkout(card,row,tr('Check tickets on Revel'))
      return
    }
    const max=Number.isSafeInteger(row.limit)&&row.limit>0?Math.min(6,row.limit):6
    if(row.limit)add(card,'small',counted('Limit · {n} ticket per person','Limit · {n} tickets per person',row.limit))
    let n=1
    const group=add(card,'div','','stepper')
    const less=button(group,'−',()=>change(-1))
    const count=add(group,'span','')
    const more=button(group,'+',()=>change(1))
    const total=add(card,'strong','')
    function change(delta){
      n=Math.min(max,Math.max(1,n+delta))
      less.disabled=n===1
      more.disabled=n===max
      count.textContent=counted('{n} ticket','{n} tickets',n)
      total.textContent=tr('Subtotal · ')+money(row.price,n,row.currency)
    }
    change(0)
    if(!Number(row.price)&&actions.quote&&actions.confirm){
      button(card,label('quote',tr('Review free reservation')),()=>call(actions.quote,{event:row.event,tier:row.name,quantity:String(n),currency:row.currency}),'primary')
    }else if(!Number(row.price)&&actions.access){
      button(card,tr('Connect for free reservations'),()=>call(actions.access),'primary')
    }
    if(row.open)checkout(card,row,Number(row.price)?tr('Buy tickets on Revel ↗'):tr('Get tickets on Revel ↗'))
  }
  // Build from a small vocabulary of data-only blocks. Keep native controls
  // intact so their event handlers, ownership checks and proofs stay private.
  function compose(card,row,config=design){
    if(!config.blocks)return
    const original=Array.from(card.childNodes)
    card.replaceChildren()
    const grid=add(card,'div','','blocks')
    if(preview&&config===preview.edit)grid.dataset.editor='yes'
    for(const [index,b] of config.blocks.entries()){
      if(b.type!=='native'&&b.when&&(!preview||preview.interactive)){
        const value=Object.hasOwn(row,b.when)?row[b.when]:null
        const present=value!=null&&String(value).trim()!==''
        if(!(b.match==='empty'?!present:b.match==='present'?present:present&&String(value)===b.expected))continue
      }
      const cell=add(grid,'div','','cell '+b.type)
      cell.dataset.index=index
      cell.style.gridColumn='span '+b.span
      cell.style.textAlign=b.align
      if(b.type==='native'){cell.append(...original);continue}
      if(b.type==='divider'){add(cell,'hr','');continue}
      if(b.type==='space')continue
      if(b.type==='image'){cover(cell,row,true);continue}
      if(b.type==='button'){
        if(config.showActions===false&&(!preview||preview.interactive)){cell.remove();continue}
        if(!b.call&&!preview){cell.remove();continue}
        const call=b.call||preview?.targets?.find(t=>t.id===b.target)
        const btn=button(cell,tr(b.text),()=>openAction(cell,{...b,call},row),b.primary?'primary':'secondary')
        if(!call)btn.disabled=true
        continue
      }
      const raw=b.key&&Object.hasOwn(row,b.key)?row[b.key]:undefined
      let value=b.key?(['number','boolean','string'].includes(typeof raw)?String(raw):'—'):tr(b.text)
      if(b.type==='date'&&Number.isFinite(Date.parse(value)))value=new Date(value).toLocaleDateString(locale,{dateStyle:'medium',timeZone:'UTC'})
      if(b.type==='number'&&value.trim()&&Number.isFinite(Number(value)))value=Number(value).toLocaleString(locale,{maximumFractionDigits:6})
      if(b.key&&b.text)add(cell,'small',tr(b.text))
      add(cell,b.type==='heading'?'h2':b.type==='badge'?'span':'div',value)
    }
  }
  let proposalPending=false
  function openAction(cell,b,row){
    if((preview&&!preview.interactive)||waiting||committing)return
    const target=b.call
    const previous=cell.querySelector('.action-input')
    if(previous){previous.remove();return}
    const panel=add(cell,'div','','action-input')
    add(panel,'strong',tr(target.title))
    const inputs=target.args.map(({name,label},i)=>{
      const key=b.inputs[i],line=add(panel,'label',tr(label))
      const input=add(line,'input','')
      input.type='text'
      input.maxLength=500
      input.autocomplete='off'
      input.required=true
      if(key){
        input.readOnly=true
        input.value=Object.hasOwn(row,key)&&['string','number','boolean'].includes(typeof row[key])?String(row[key]):''
      }
      return {input,name}
    })
    const message=add(panel,'small',target.proposal?tr('Send a proposal for owner review. This does not run the operation.'):'')
    function send(){
      if(waiting||committing)return
      if(inputs.some(({input})=>!input.value.trim())){
        message.textContent=tr('A required value is missing.')
        return
      }
      if(preview){
        message.textContent='Preview only · '+target.title+' · '+(inputs.map(({name,input})=>name+' = '+input.value).join(', ')||'No inputs')+'. Nothing sent.'
        return
      }
      proposalPending=target.proposal
      call(target.tool,Object.fromEntries(inputs.map(({input,name})=>[name,input.value])))
      if(target.proposal)info.textContent=tr('Sending proposal for review…')
      panel.remove()
    }
    if(!preview&&!target.proposal&&b.inputs.every(Boolean))return send()
    button(panel,preview?tr('Test mapping'):target.proposal?tr('Send for owner review'):tr('Continue'),send,'primary')
    button(panel,tr('Cancel'),()=>panel.remove())
  }
  let generation=0
  function receive(data){
    const id=++generation
    const view=data?._meta?.['anf/view']
    const code=tag(view?.designs?.[view.type]?.language)||tag(view?.defaultLanguage)||tag(view?.locale)||host
    if(!globalThis.Translator||!view?.designs||view.packs?.[code]||/^en(-|$)/.test(code))return render(data)
    const task=cardLanguages().device(code,view.designs)
    Promise.race([task,new Promise(resolve=>setTimeout(()=>resolve({}),1800))]).then(local=>{
      if(id!==generation||waiting||committing)return
      view.packs={...view.packs,...local}
      render(data)
    })
  }
  function render(data){
    const result=data?.structuredContent?.result
    const view=data?._meta?.['anf/view']||{}
    if(view.designs){
      host=tag(preview?.locale)||tag(view.locale)||host
      defaultLanguage=tag(view.defaultLanguage)||tag(preview?.defaultLanguage)
      packs=view.packs||preview?.packs||{}
    }
    if(!Array.isArray(result?.rows))return failed()
    if(data._meta?.['anf/actions'])actions=data._meta['anf/actions']
    else if(!['review','receipt'].includes(result.kind))actions={}
    if(view.designs)designs=view.designs
    const kind=['review','receipt'].includes(result.kind)?result.kind:view.type
    design=designs[kind]||{}
    language(preview?.edit||design)
    if(list.dataset)list.toggleAttribute('data-custom',!!design.color&&design.color!=='#006b53')
    style(list,design)
    style(form,design)
    const local=kind==='collection'&&design.filterRows===true
    form.hidden=!local&&(!actions.search||!(design.showSearch??(kind==='search')))
    if(!form.hidden&&form.querySelector){
      const input=form.querySelector('input')
      input.value=''
      input.required=!local
      input.placeholder=tr(local?'Search results':'Event or team name')
      input.setAttribute('aria-label',tr(local?'Search results':'Event name'))
      form.querySelector('button').textContent=tr('Search')
      const filter=()=>{
        const q=input.value.trim().toLowerCase()
        for(const card of list.querySelectorAll('article'))card.hidden=!card.textContent.toLowerCase().includes(q)
        info.textContent=list.querySelector('article:not([hidden])')?'':tr('No matching results.')
      }
      input.oninput=local?filter:null
      form.onsubmit=e=>{e.preventDefault();if(local)filter();else lookup(actions.search,input.value)}
    }
    if(form.hidden&&form.reset)form.reset()
    list.replaceChildren()
    heading.textContent=tr(design.title||view.title||'Revel')
    info.textContent=(tr(result.message)||(result.rows.length?'':tr('No results.')))+(result.truncated?tr(' Showing partial results.'):'')
    if(result.kind==='review'){
      const row=result.rows[0],proof=data._meta?.['anf/confirmation']
      if(!current||!row||!proof||!actions.confirm)return failed()
      const card=add(list,'article','')
      cover(card,current.structuredContent.result.rows.find(r=>r.event===row.event&&r.name===row.tier))
      add(card,'small',tr('REVIEW RESERVATION'))
      add(card,'h2',row.event)
      add(card,'div',row.start)
      add(card,'div',row.quantity+' × '+row.tier)
      add(card,'strong',tr('Total · 0 ')+row.currency)
      add(card,'small',tr('No payment required. Confirm only if the details match.'))
      button(card,tr('Confirm free reservation'),()=>{
        if(waiting||committing)return
        list.replaceChildren()
        order=row
        call(actions.confirm,{confirmation:proof},true)
      },'primary')
      button(card,label('edit',tr('Edit selection')),()=>{if(!waiting)render(current)})
      compose(card,row)
      return
    }
    current=data
    if(result.kind==='receipt')add(list,'strong',tr('Reservation confirmed'),'success')
    const generic=['collection','template'].includes(view.type)
    for(const [index,row] of result.rows.slice(0,50).entries()){
      const card=add(list,'article','')
      if(generic){
        const keys=view.fields?.length?view.fields:Object.keys(row).slice(0,40)
        for(const k of design.fields?.map(f=>f.key)||keys){
          if(!keys.includes(k)||!visible(k))continue
          if(!Object.hasOwn(row,k)||!['number','boolean','string'].includes(typeof row[k]))continue
          add(card,'small',field(design,k,k.replaceAll('_',' ')))
          add(card,'div',String(row[k]))
        }
        compose(card,row)
        continue
      }
      cover(card,row)
      add(card,'h2',row.event||row.name||'Revel')
      if(row.name&&row.event)add(card,'strong',row.name,'tier')
      if(row.start&&visible("start"))add(card,'div',Number.isFinite(Date.parse(row.start))?new Date(row.start).toLocaleString(locale==='en'?'en-GB':locale,{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Riyadh'})+tr(' Riyadh time'):row.start)
      const location=['venue','city'].filter(visible).map(k=>row[k]).filter(Boolean)
      if(location.length)add(card,'div',location.join(' · '))
      for(const k of ['address','status','tier','reference'])if(row[k]&&visible(k))add(card,'div',k==='status'?tr(row[k]):row[k])
      if(view.type==='myTickets'&&row.status==='active'){
        const handle=data._meta?.['anf/handles']?.[index]
        if(actions.view&&handle&&action('view')?.visible!==false)button(card,label('view',tr('View Ticket')),()=>{
          if(waiting||committing)return
          opening=true
          call(actions.view,{handle})
          info.textContent=tr('Verifying your ticket…')
        },'primary')
        ticketDemo(card,preview?.demo)
      }
      if(result.kind==='receipt')add(card,'strong',tr('Tickets issued · ')+row.quantity)
      if(row.total!=null)add(card,'strong',row.total+' '+row.currency)
      if(row.end&&visible("end"))add(card,'small',tr('Ends ')+row.end)
      if(row.waitlist_open)add(card,'small',tr('Waitlist open'))
      if(row.requires_ticket)add(card,'small',tr('Ticket required'))
      if(row.rsvp_before)add(card,'small',tr('RSVP before ')+row.rsvp_before)
      if(row.is_full)add(card,'small',tr('Full'))
      if(row.price!=null){
        add(card,'div',row.price+' '+row.currency+(row.price_type==='fixed'?tr(' each'):tr(' · variable or unconfirmed price')))
        if(view.type==='tickets')choose(card,row)
      }
      if(row.name&&row.name.length<=160){
        for(const [id,label] of [['details',tr('Event details')],['tickets',tr('Compare tickets')]]){
          if(action(id)?.visible!==false&&actions[id]&&(result.kind==='events'&&row.id||view.type==='details'&&id==='tickets'))
            button(card,tr(action(id)?.label||label),()=>lookup(actions[id],row.name))
        }
      }
      // Only offer an explicit fallback link, never launch a browser on render.
      if(row.open&&(!view.type||['services','organizations'].includes(view.type))){
        try{
          const u=new URL(row.open)
          if(u.origin==='https://revel.eh4.me'&&!u.username&&!u.password&&!u.hash&&
            (!u.search||u.pathname==='/organizations'&&u.search.startsWith('?search=')))
            button(card,tr('Open in Revel'),()=>notify('ui/open-link',{url:u.href},true))
        }catch{}
      }
      compose(card,row)
    }
    if(view.type!=='myTickets')myTickets()
  }
  if(preview){
    designs=preview.designs
    current=preview.data
    if(preview.pass)return showPass(preview.pass)
    return render(preview.data)
  }
  window.addEventListener('message',e=>{
    if(e.source!==parent||e.data?.jsonrpc!=='2.0')return
    const d=e.data
    if(d.id===1&&d.result){
      host=tag(d.result.hostContext?.locale)||host
      notify('ui/notifications/initialized',{})
    }
    if(d.method==='ui/notifications/host-context-changed')host=tag(d.params?.locale)||host
    if(d.method==='ui/notifications/tool-result'&&!waiting&&!committing)receive(d.params)
    if(waiting&&d.id===waiting){
      if(proposalPending){
        if(d.error||d.result?.isError||!d.result?.structuredContent?.result?.reference)return failed()
        proposalPending=false
        waiting=0
        info.textContent=tr('Pending owner review · ')+d.result.structuredContent.result.reference
        return
      }
      if(opening){
        waiting=0
        if(d.error||d.result?.isError)return failed()
        return showPass(d.result?._meta?.['anf/ticket'])
      }
      if(checking){
        waiting=0
        return reconcile(d.error||d.result?.isError?undefined:d.result)
      }
      if(committing&&(d.error||d.result?.isError||d.result?.structuredContent?.result?.kind!=='receipt'))return failed()
      if(!committing&&actions.access&&d.result?._meta?.['mcp/www_authenticate']){
        waiting=0
        info.textContent=tr('Approve booking access in ANF and Revel, then refresh ticket options. Nothing reserved.')
        return
      }
      if(!committing&&actions.access&&!d.error&&!d.result?.isError&&d.result?.content?.[0]?.text&&!d.result?.structuredContent){
        waiting=0
        info.textContent=d.result.content[0].text
        return
      }
      if(d.error||d.result?.isError||!d.result?.structuredContent){
        const review=!committing&&actions.quote
        failed()
        if(review)info.textContent=d.error?tr('ChatGPT could not reach this action. Refresh the ANF connection.'):d.result?.content?.[0]?.text==='Refresh ticket options before reviewing.'?tr('Refresh ticket options and check the quantity.'):tr('Review unavailable. Check My tickets or open Revel. No booking submitted.')
        return
      }
      waiting=0
      committing=false
      receive(d.result)
    }
  })
  if(typeof ResizeObserver==='function')new ResizeObserver(()=>notify('ui/notifications/size-changed',
    {height:document.body.scrollHeight})).observe(document.body)
  notify('ui/initialize',{appInfo:{name:'ANF journeys',version:'2.0.0'},appCapabilities:{},protocolVersion:'2026-01-26'},true)
}
export const css=`
*{box-sizing:border-box}body{color-scheme:light dark;margin:0;padding:0;font:15px/1.45 system-ui;color:light-dark(#132f2a,#edf9f4)}
/* Keep the outer inset inside the embed even when the host resets body spacing. */
.journey{padding:16px;display:flow-root}
header{overflow-wrap:anywhere;font-size:19px;font-weight:680}main{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-items:start}
article{min-width:0;grid-template-columns:minmax(0,1fr);border-radius:18px;padding:var(--space,18px);border:1px solid #71978c66;display:grid;gap:var(--gap,9px);overflow-wrap:anywhere;background:#71a8930b}
h2{font-size:17px;margin:0}small,p{opacity:.8}form,.stepper{display:flex;align-items:center;gap:10px;justify-content:space-between;margin-top:10px}
input,button{font:inherit;min-height:42px;border:1px solid #71978c88;background:transparent;color:inherit;border-radius:11px;padding:9px 13px}
input{flex:1;min-width:0}button{cursor:pointer;font-weight:600}button:hover{background:#7fb99c25}button:disabled{opacity:.4;cursor:default}
.primary,button.primary:hover{background:var(--accent,#006b53);color:var(--ink,white)}.success{grid-column:1/-1;background:#58be9226;border-radius:12px;padding:12px}
main>button{justify-self:start}.cover{display:block;width:100%;max-height:310px;object-fit:contain;border-radius:11px;background:#101a24}
article>*{min-width:0;max-width:100%}.tier{border-top:1px dashed #71978c80;padding-top:12px;font-size:17px}
.pass .qr{width:min(100%,296px);height:auto;justify-self:center;image-rendering:pixelated}
.pass code{font-size:15px;letter-spacing:.02em}.demo label{display:grid;gap:6px}.demo input{width:100%}
.demo{display:grid;gap:var(--gap,8px);padding-inline:var(--space,0);border-top:1px solid #71978c55;margin-top:4px;padding-top:12px}
.demo small{font-weight:600}.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.pair button{min-width:0;padding-inline:6px}.stepper{margin:0;display:grid;grid-template-columns:44px minmax(0,1fr) 44px;text-align:center;font-variant-numeric:tabular-nums}
.blocks{display:grid;gap:var(--gap,10px);grid-template-columns:repeat(2,minmax(0,1fr));align-items:start}
.cell{min-width:0;overflow-wrap:anywhere}.cell.native,.action-input,.action-input label{display:grid;gap:var(--gap,9px);grid-template-columns:minmax(0,1fr)}
.cell.native>*{min-width:0;max-width:100%}.cell small{display:block}
.cell.badge span{display:inline-block;background:color-mix(in srgb,var(--accent) 13%,transparent);padding:4px 10px;border-radius:18px;font-size:13px;font-weight:650}
.cell.number>div{font-size:22px;font-weight:700;font-variant-numeric:tabular-nums}
.cell.button>button{width:100%}.action-input{margin-top:10px;text-align:start}.cell.space{height:18px}.cell hr{border:0;border-top:1px solid #71978c66;margin:5px 0}
article button{min-height:44px}article button.primary{font-size:16px}h2{font-size:clamp(18px,3vw,22px);line-height:1.22;text-wrap:balance}
@media(max-width:420px){.journey{padding:12px}article{padding:var(--space,12px)}form,.stepper{gap:6px}}
main[data-custom] article{border-inline-start:4px solid var(--accent)}button{overflow-wrap:anywhere;white-space:normal}[hidden]{display:none}`
export const markup=`<div class="journey"><header>ANF</header><form hidden><input required maxlength="160" aria-label="Event name" placeholder="Event or team name"><button class="primary">Search</button></form><p id="info" role="status"></p><main></main></div>`
