import {createReadStream,createWriteStream} from 'node:fs'
import {mkdtemp,rm,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {pipeline} from 'node:stream/promises'
import {verifySnapshot,restore} from './recovery.mjs'

export function target(env){
  const {ANF_BACKUP_S3_ENDPOINT:endpoint,ANF_BACKUP_S3_BUCKET:bucket,ANF_BACKUP_S3_REGION:region,
    ANF_BACKUP_S3_ACCESS_KEY_ID:accessKeyId,ANF_BACKUP_S3_SECRET_ACCESS_KEY:secretAccessKey}=env
  const prefix=env.ANF_BACKUP_S3_PREFIX||'anf'
  if(!endpoint||new URL(endpoint).origin!==endpoint||!endpoint.startsWith('https://')||
    !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket||'')||!region||!accessKeyId||!secretAccessKey||
    !/^[a-zA-Z0-9_-]+(\/[a-zA-Z0-9_-]+)*$/.test(prefix))throw Error('Incomplete S3 configuration')
  return {endpoint,bucket,prefix,region,credentials:{accessKeyId,secretAccessKey}}
}

async function storage({endpoint,region,credentials,bucket:Bucket}){
  const {S3Client,GetObjectCommand,PutObjectCommand}=await import('@aws-sdk/client-s3')
  const client=new S3Client({endpoint,region,credentials,forcePathStyle:true,maxAttempts:1,requestChecksumCalculation:'WHEN_REQUIRED'})
  const send=command=>client.send(command,{abortSignal:AbortSignal.timeout(120000)})
  return {
    async privateCheck(Key){
      await send(new PutObjectCommand({Bucket,Key,Body:'privacy probe'}))
      const response=await fetch(endpoint+'/'+Bucket+'/'+Key,{redirect:'error',signal:AbortSignal.timeout(8000)})
      await response.body?.cancel()
      if(response.status!==403)throw Error('Cannot verify private access')
    },
    async put(Key,file){
      const ContentLength=(await stat(file)).size
      const Body=createReadStream(file)
      try{await send(new PutObjectCommand({Bucket,Key,Body,ContentLength,IfNoneMatch:'*'}))}
      catch(e){if(e.$metadata?.httpStatusCode!==412)throw e}
      finally{Body.destroy()}
    },
    async get(Key,file){
      const {Body}=await send(new GetObjectCommand({Bucket,Key}))
      await pipeline(Body,createWriteStream(file,{flags:'wx',mode:0o600}),{signal:AbortSignal.timeout(120000)})
    },
    close:()=>client.destroy()
  }
}
function object(prefix,sha){
  if(!/^[a-f0-9]{64}$/.test(sha))throw Error('Invalid snapshot checksum')
  return prefix+'/'+sha+'.enc'
}
async function download(store,key,keypath,sha,fingerprint,consume){
  const dir=await mkdtemp(join(tmpdir(),'anf-download-'))
  try{
    const file=join(dir,'snapshot.enc')
    await store.get(key,file)
    await verifySnapshot(file,keypath,sha,fingerprint)
    if(consume)await consume(file)
  }finally{await rm(dir,{force:true,recursive:true})}
}
export async function recoverRemote(env,keypath,destination,digest,sha,fingerprint,connect=storage){
  const conf=target(env),store=await connect(conf)
  try{
    await download(store,object(conf.prefix,sha),keypath,sha,fingerprint,file=>restore(file,keypath,destination,digest,fingerprint))
  }finally{store.close()}
}
export function offsite({env,ops,read,save,fingerprint,connect=storage}){
  let job,retry=0,conf
  if(!env.ANF_BACKUP_S3_BUCKET)return {status:()=>({state:'disabled'}),tick:()=>{},settle:()=>{}}
  try{conf=target(env)}catch{return {status:()=>({state:'invalid'}),tick:()=>{},settle:()=>{}}}
  const location=[conf.endpoint,conf.bucket,conf.prefix].join('/')
  const last=()=>{const v=read('offsite');return v?.location===location?v:null}
  let state='pending'
  async function copy(snapshot){
    if(!snapshot||Date.now()<retry)return
    const previous=last()
    if(previous?.sha256===snapshot.sha256&&Date.now()-previous.checked<6*3600000){state='verified';return}
    const key=object(conf.prefix,snapshot.sha256)
    const file=join(ops.folder,'anf-'+snapshot.at+'.enc')
    const store=await connect(conf)
    try{
      await store.privateCheck(conf.prefix+'/privacy-probe.enc')
      await verifySnapshot(file,ops.key,snapshot.sha256,fingerprint)
      if(previous?.sha256!==snapshot.sha256)await store.put(key,file)
      await download(store,key,ops.key,snapshot.sha256,fingerprint)
      save('offsite',{location,sha256:snapshot.sha256,checked:Date.now(),at:snapshot.at,fingerprint})
      state='verified'
    }finally{store.close()}
  }
  return {status:()=>({state,last:last()}),settle:()=>job,
    tick:snapshot=>job??=copy(snapshot).catch(()=>{state='failed';retry=Date.now()+300000}).finally(()=>{job=undefined})}
}
