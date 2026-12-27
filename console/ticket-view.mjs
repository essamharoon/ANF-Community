import qr from 'qrcode-generator'

const securitySchemes=[{type:'oauth2',scopes:['anf.read']}]
export const ticketView={
  name:'anf_view_ticket',description:'Display one active ticket in the private My tickets card.',
  annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false,idempotentHint:true},
  securitySchemes,_meta:{securitySchemes,ui:{visibility:['app']},'openai/widgetAccessible':true,'openai/visibility':'private'},
  inputSchema:{type:'object',properties:{handle:{type:'string'}},required:['handle'],additionalProperties:false}
}

// Only the host component receives this payload. No third-party QR service.
export function privateTicket(row){
  if(row?.status!=='active'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(row.id))return
  const code=qr(0,'M')
  code.addData(row.id,'Byte')
  code.make()
  const size=code.getModuleCount()
  const matrix=Array.from({length:size},(_,y)=>Array.from({length:size},(_,x)=>code.isDark(y,x)?'1':'0').join(''))
  const artwork=row.event.cover_art||row.event.cover_art_social_url||row.event.cover_art_thumbnail_url
  const image=typeof artwork==='string'&&artwork.startsWith('/media/')?'https://revel-api.eh4.me'+artwork:artwork
  const number=row.compliance_lines?.find(l=>l.key==='ticket_number')?.value
  return {name:row.event.name,start:row.event.start,tier:row.tier?.name,matrix,
    image:typeof image==='string'&&/^https:\/\/revel-api\.eh4\.me\/media\/(?:[\w-]+\/)*[\w.-]+\.(png|jpe?g|webp)$/i.test(image)?image:undefined,
    number:typeof number==='string'?number:undefined,
    reference:/^[a-f0-9]{24}$/.test(row.anf_reference)?row.anf_reference:undefined}
}
