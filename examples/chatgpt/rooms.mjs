// Synthetic, single-purpose sandbox. Never attach this demo principal to a real backend.
import { randomUUID } from 'node:crypto'
import { defineService, setPermissions, run } from '../../src/core.ts'
import { bindModelTools } from '../../src/model-tools.ts'
import { SqliteQuota } from '../../src/quota.ts'
import { z } from 'zod'

export const query = z.strictObject({
  city: z.string().regex(/^[A-Za-z ]{1,40}$/),
  date: z.iso.date(),
  minimumSeats: z.number().int().min(1).max(30),
  after: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
})
const envelope = z.strictObject({name:z.literal('find_rooms'), arguments:query})
const inventory = [
  {room:'Dune', seats:8, start:'13:30', sar:95},
  {room:'Palm', seats:4, start:'14:15', sar:80},
  {room:'Sidr', seats:6, start:'14:30', sar:120},
  {room:'Oasis', seats:10, start:'15:00', sar:180}
]

export function serviceFor(lookup) {
  return setPermissions(defineService({id:'rooms', capabilities:{
    find:{
      description:'Find available one-hour meeting rooms in the synthetic Riyadh catalog.',
      effect:'read', fields:{city:'string',date:'date',minimumSeats:'string',after:'string'},
      handler:lookup
    }
  }}), {find:{scopes:['rooms:read']}})
}
export const pin = '5e8bac652e9cc06f28590904909463b0f216d96dc7edbd2201367f22f17ca865'
export function sandbox() {
  if (process.env.NODE_ENV === 'production') throw Error('Local example only')
  const credential = randomUUID()
  const quota = new SqliteQuota(':memory:', Object.fromEntries(['read','write','discover'].map(
    kind=>[kind,{tenant:120,agent:120,user:120}])))
  const client = run({
    services:[serviceFor(({date,city,minimumSeats,after})=>({
      city,date,timezone:'Asia/Riyadh',minutes:60,
      rooms:date==='2027-01-12' ? inventory.filter(r=>r.seats>=Number(minimumSeats) && r.start>after) : []
    }))],
    approvedDigest:pin, quota,
    identity:{async verify(value){return value===credential ?
      {tenantId:'sample',agentId:'room-reader',scopes:['rooms:read']} : null}},
    authorize:({principal,capability,input,effect})=>principal.tenantId==='sample' &&
      capability==='rooms.find' && effect==='read' && input.city==='Riyadh',
    approvals:{async verifyAndConsume(){return false}},
    audit:{async append({stage,outcome}){console.error('[ANF]',stage,outcome??'')}}
  })
  return async raw=>{
    const {arguments:args}=envelope.parse(raw)
    const bound=await bindModelTools(client,credential,'openai',['rooms.find'])
    const binding=bound.bindings.find(b=>b.capability==='rooms.find')
    if(!binding) throw Error('Unavailable')
    // The model may only choose this alias. Credentials and ANF identifiers stay here.
    const result=await bound.execute({type:'function_call',name:binding.name,call_id:randomUUID(),
      arguments:JSON.stringify({...args,minimumSeats:String(args.minimumSeats)})})
    return JSON.parse(result.output)
  }
}
