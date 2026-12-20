// One writer per channel. The database carries authenticated, encrypted snapshots.
// A missing, changing or expired revision never authorizes a gateway request.
import {createHash,createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto'
import {Pool} from 'pg'

export function syncMode(env){
  if(!env.ANF_SYNC)return false
  if(env.ANF_SYNC!=='console'||env.ANF_DATABASE_PROVIDER!=='postgresql')throw Error('Console sync requires PostgreSQL')
  return true
}
function channel(env){
  const secret=env.ANF_SYNC_KEY
  if(!/^[a-zA-Z0-9_-]{43,128}$/.test(secret??''))throw Error('Set a random ANF_SYNC_KEY shared by the console and gateways')
  const derive=label=>createHash('sha256').update('anf-sync-v1/'+label+'/'+secret).digest()
  return {id:derive('channel').toString('hex'),key:derive('encryption')}
}
function seal(key,revision,data){
  const nonce=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,nonce)
  cipher.setAAD(Buffer.from(revision))
  const body=Buffer.concat([cipher.update(JSON.stringify(data)),cipher.final()])
  return Buffer.concat([nonce,cipher.getAuthTag(),body])
}
function open(key,revision,buf){
  const cipher=createDecipheriv('aes-256-gcm',key,buf.subarray(0,12))
  cipher.setAAD(Buffer.from(revision))
  cipher.setAuthTag(buf.subarray(12,28))
  return JSON.parse(Buffer.concat([cipher.update(buf.subarray(28)),cipher.final()]).toString())
}
const lease="clock_timestamp()+interval '60 seconds'"
export function publisher(env,workspace,snapshot){
  const {id,key}=channel(env)
  if(!/^postgres(ql)?:\/\//.test(env.DATABASE_URL??''))throw Error('Missing sync database')
  const pool=new Pool({connectionString:env.DATABASE_URL,max:1,connectionTimeoutMillis:5000,statement_timeout:5000})
  pool.on('error',()=>console.warn('Console sync connection interrupted'))
  const writer=randomUUID()
  let pending=Promise.resolve(),healthy=false,timer,closed=false
  function serial(work){
    const next=pending.then(work)
    pending=next.catch(()=>{})
    return next
  }
  async function update(fields,values=[]){
    const result=await pool.query('UPDATE anf_console_sync SET '+fields+' WHERE channel=$1 AND writer=$2',[id,writer,...values])
    if(result.rowCount!==1)throw Error('Lost console publisher ownership')
  }
  async function publish(){
    const next=randomUUID()
    const payload=seal(key,next,await snapshot())
    await update('revision=$3,payload=$4,valid_until='+lease,[next,payload])
    healthy=true
  }
  return {
    healthy:()=>healthy,
    async start(){
      await pool.query('CREATE TABLE IF NOT EXISTS anf_console_sync(channel text PRIMARY KEY,workspace text NOT NULL,writer text NOT NULL,revision text,payload bytea,valid_until timestamptz)')
      const result=await pool.query(`INSERT INTO anf_console_sync(channel,workspace,writer) VALUES($1,$2,$3)
        ON CONFLICT(channel) DO UPDATE SET writer=$3,revision=NULL,payload=NULL,valid_until=NULL
        WHERE anf_console_sync.workspace=$2`,[id,workspace,writer])
      if(!result.rowCount)throw Error('Sync key belongs to another workspace')
      await publish()
      timer=setInterval(()=>serial(async()=>{
        if(closed)return
        if(!healthy)return publish()
        await update('valid_until='+lease)
      }).catch(()=>{healthy=false;console.warn('Console sync unavailable')}),10000)
      timer.unref()
    },
    change(fn){
      return serial(async()=>{
        if(closed)throw Error('Publisher closed')
        healthy=false
        await update('revision=NULL,payload=NULL,valid_until=NULL')
        try{return await fn()}finally{await publish()}
      })
    },
    async close(){
      if(closed)return
      closed=true
      clearInterval(timer)
      await pending
      await pool.end()
    }
  }
}

export function subscriber(env,query,compile){
  const {id,key}=channel(env)
  let cache
  const current=' FROM anf_console_sync WHERE channel=$1 AND valid_until>clock_timestamp() AND revision IS NOT NULL'
  async function load(){
    const prior=cache
    const [row]=await query('SELECT revision,CASE WHEN revision=$2 THEN NULL ELSE payload END AS payload'+current,[id,prior?.revision??null])
    if(!row)throw Error('No live console policy')
    if(row.revision===prior?.revision)return prior
    const data=open(key,row.revision,row.payload)
    const valid=async()=>!!(await query('SELECT 1'+current+' AND revision=$2',[id,row.revision])).length
    const next={revision:row.revision,app:compile(data,valid)}
    cache=next
    return next
  }
  return {ready:load,async app(req,res,next){
    try{(await load()).app(req,res,next)}catch{res.status(503).json({ok:false,error:'policy_unavailable'})}
  }}
}
