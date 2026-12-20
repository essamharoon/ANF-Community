import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {SqliteQuota} from '../../src/quota.ts'
import {approvalBinding} from '../../src/core.ts'
import {syncMode} from './sync.mjs'
import {config} from './config.mjs'

const hash=value=>createHash('sha256').update(value).digest('hex')
const schema=[
  'CREATE TABLE IF NOT EXISTS anf_grants (id TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, policy TEXT NOT NULL, principal TEXT NOT NULL, expires BIGINT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS anf_approvals (token TEXT PRIMARY KEY, binding TEXT NOT NULL, expires BIGINT NOT NULL)',
  "CREATE TABLE IF NOT EXISTS anf_claims (scope TEXT PRIMARY KEY, digest TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','done','uncertain')), result TEXT)",
  'CREATE TABLE IF NOT EXISTS anf_audit (id TEXT PRIMARY KEY, at_ms BIGINT NOT NULL, event TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS anf_limits (minute BIGINT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY(minute,k))'
]
async function transaction(pool,work){
  const client=await pool.connect()
  let discard=false
  try{
    await client.query('BEGIN')
    const result=await work(client)
    await client.query(result===false?'ROLLBACK':'COMMIT')
    return result
  }catch(error){
    try{await client.query('ROLLBACK')}catch{discard=true}
    throw error
  }finally{client.release(discard)}
}
function sharedQuota(pool,limits){
  return {take:(p,kind)=>transaction(pool,async client=>{
    const entries=[['tenant',''],['agent',p.agentId]]
    if(p.userId)entries.push(['user',p.userId])
    // Use the database clock and a consistent lock order on every replica.
    const {rows:[{minute}]}=await client.query('SELECT floor(extract(epoch from now())/60)::bigint AS minute')
    for(const [dimension,id] of entries){
      const key=hash(JSON.stringify([kind,p.tenantId,dimension,id]))
      const result=await client.query(
        'INSERT INTO anf_limits(minute,k,n) VALUES($1,$2,1) ON CONFLICT(minute,k) DO UPDATE SET n=anf_limits.n+1 WHERE anf_limits.n<$3',
        [minute,key,limits[kind][dimension]])
      if(result.rowCount!==1)return false
      if(dimension==='tenant' && Math.random()<0.01)
        await client.query('DELETE FROM anf_limits WHERE minute < $1::bigint-1',[minute])
    }
    return true
  })}
}

export async function openStore(env=process.env) {
  const {provider,pool:poolSize,limits}=config(env)
  const policy=env.ANF_APPROVED_DIGEST
  const linked=syncMode(env)
  if(!linked && !/^[a-f0-9]{64}$/.test(policy??''))throw Error('Missing ANF_APPROVED_DIGEST')
  let query,close,quota
  if(provider==='postgresql'){
    const url=env.DATABASE_URL
    if(!url || !/^postgres(ql)?:\/\//.test(url) || !new URL(url).hostname)throw Error('PostgreSQL requires DATABASE_URL')
    const {Pool}=await import('pg')
    const db=new Pool({connectionString:url,max:poolSize,connectionTimeoutMillis:5000,statement_timeout:5000,idle_in_transaction_session_timeout:10000})
    db.on('error',()=>console.error('Gateway database connection lost'))
    try{
      await transaction(db,async client=>{
        await client.query('SELECT pg_advisory_xact_lock(782144205)')
        for(const sql of schema)await client.query(sql)
      })
    }catch(error){await db.end();throw error}
    query=async(sql,values=[])=>(await db.query(sql,values)).rows
    quota=sharedQuota(db,limits)
    close=()=>db.end()
  }else{
    const {DatabaseSync}=await import('node:sqlite')
    const file=env.ANF_SQLITE_FILE||'/data/gateway.db'
    if(file===':memory:')throw Error('Use persistent SQLite storage')
    const db=new DatabaseSync(file)
    db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;'+schema.join(';'))
    query=async(sql,values=[])=>db.prepare(sql.replace(/\$\d+/g,'?')).all(...values)
    quota=new SqliteQuota(file,limits)
    close=()=>{quota.close();db.close()}
  }
  const audit={async append(event){
    await query('INSERT INTO anf_audit(id,at_ms,event) VALUES($1,$2,$3)',[event.id,Date.now(),JSON.stringify(event)])
  }}
  if(linked)return {syncQuery:query,quota,close,audit}
  const now=provider==='postgresql'?'floor(extract(epoch from clock_timestamp())*1000)':"CAST(unixepoch('subsec')*1000 AS INTEGER)"
  async function grant(token){
    const [row]=await query('SELECT id,principal FROM anf_grants WHERE token=$1 AND policy=$2 AND expires>'+now,[hash(token),policy])
    return row?{...JSON.parse(row.principal),grantId:row.id}:null
  }
  return {
    quota,close,ready:()=>query('SELECT id FROM anf_grants LIMIT 0'),
    identity:{verify:grant},
    async active(p){
      const rows=await query('SELECT id FROM anf_grants WHERE id=$1 AND policy=$2 AND expires>'+now,[p.grantId,policy])
      return rows.length===1
    },
    async issue({tenantId,agentId,userId,scopes,expires}){
      const valid=s=>typeof s==='string' && !!s.trim() && s.length<=256
      if(!valid(tenantId)||!valid(agentId)||(userId!==undefined&&!valid(userId))||
        !Array.isArray(scopes)||!scopes.length||!scopes.every(valid)||!Number.isSafeInteger(expires)||expires<=Date.now())
        throw Error('Invalid grant')
      const token=randomBytes(32).toString('base64url'),id=randomUUID()
      await query('INSERT INTO anf_grants(id,token,policy,principal,expires) VALUES($1,$2,$3,$4,$5)',
        [id,hash(token),policy,JSON.stringify({tenantId,agentId,userId,scopes}),expires])
      return {id,token}
    },
    async revoke(id){return (await query('DELETE FROM anf_grants WHERE id=$1 RETURNING id',[id])).length===1},
    async approve({id,capability,input,idempotencyKey,expires}){
      const [row]=await query('SELECT principal FROM anf_grants WHERE id=$1 AND policy=$2 AND expires>'+now,[id,policy])
      if(!row||!Number.isSafeInteger(expires)||expires<=Date.now()||expires>Date.now()+300000)throw Error('Invalid grant or approval expiration')
      const binding=approvalBinding({...JSON.parse(row.principal),grantId:id},capability,input,idempotencyKey)
      const token=randomBytes(32).toString('base64url')
      await query('INSERT INTO anf_approvals(token,binding,expires) VALUES($1,$2,$3)',[hash(token),hash(binding),expires])
      return {token}
    },
    approvals:{async verifyAndConsume(token,binding){
      return (await query('DELETE FROM anf_approvals WHERE token=$1 AND binding=$2 AND expires>'+now+' RETURNING token',[hash(token),hash(binding)])).length===1
    }},
    audit,
    claims:{
      async acquire(scope,digest){
        const inserted=await query("INSERT INTO anf_claims(scope,digest,status) VALUES($1,$2,'pending') ON CONFLICT(scope) DO NOTHING RETURNING scope",[scope,digest])
        if(inserted.length)return null
        const [row]=await query('SELECT digest,status,result FROM anf_claims WHERE scope=$1',[scope])
        if(!row)throw Error('Claim changed during acquisition')
        return {...row,result:row.result===null?undefined:JSON.parse(row.result)}
      },
      async release(scope){await query("DELETE FROM anf_claims WHERE scope=$1 AND status='pending'",[scope])},
      async finish(scope,status,result){
        const updated=await query("UPDATE anf_claims SET status=$1,result=$2 WHERE scope=$3 AND status='pending' RETURNING scope",[status,JSON.stringify(result)??null,scope])
        if(!updated.length)throw Error('No pending claim')
      }
    }
  }
}
