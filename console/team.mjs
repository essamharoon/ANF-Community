// Each deployment is one organization. Team sessions never enter the owner table.
import {randomBytes,createHash} from 'node:crypto'
const hash=value=>createHash('sha256').update(value).digest('hex')
export function cardTeam(setting,log){
  const members=new Map(),sessions=new Map()
  if(setting){
    let list
    try{list=JSON.parse(setting)}catch{throw Error('Invalid ANF_CARD_TEAM JSON')}
    if(!Array.isArray(list)||list.length>100)throw Error('Invalid card team')
    const ids=new Set()
    for(const m of list){
      if(!/^[a-z][a-z0-9_-]{1,39}$/.test(m?.id||'')||ids.has(m.id)||!['viewer','editor'].includes(m.role)||
        !/^[a-f0-9]{64}$/.test(m.digest||'')||members.has(m.digest))throw Error('Invalid or duplicate card team member')
      ids.add(m.id)
      members.set(m.digest,{id:m.id,role:m.role})
    }
  }
  function login(key,res){
    if(!members.size||typeof key!=='string'||key.length>256)return false
    const member=members.get(hash(key.trim()))
    if(!member)return false
    const sid=randomBytes(32).toString('base64url')
    for(const [k,s] of sessions)if(s.member.id===member.id||s.expires<=Date.now())sessions.delete(k)
    sessions.set(hash(sid),{member,expires:Date.now()+1800000})
    res.set('Set-Cookie','__Host-anf='+sid+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=1800')
    log('Team '+member.id,'Card Studio login')
    return true
  }
  function session(id){
    const row=sessions.get(id)
    return row?.expires>Date.now()?row.member:null
  }
  function authorize(req,res,next){
    const {member,sid}=res.locals
    if(session(sid)!==member)return res.sendStatus(401)
    if(req.path==='/logout'){
      sessions.delete(sid)
      res.set('Set-Cookie','__Host-anf=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0')
      return res.json({ok:true})
    }
    if(req.path==='/state')return res.json({member})
    if(req.path==='/cards'||(req.path==='/card'&&member.role==='editor'&&['create','save'].includes(req.body.op)))return next()
    log('Team '+member.id,'Restricted workspace operation','denied')
    return res.status(403).json({error:'This team role cannot perform that operation.'})
  }
  return {login,session,authorize,clear:()=>sessions.clear()}
}
