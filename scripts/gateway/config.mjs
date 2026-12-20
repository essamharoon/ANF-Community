export function config(env=process.env) {
  const value=(key,fallback)=>env[key]?.trim() || fallback
  function number(key,def,min=1,max=1000000) {
    const raw=value(key,String(def))
    if(!/^(0|[1-9][0-9]*)$/.test(raw)||Number(raw)<min||Number(raw)>max)
      throw Error('Invalid '+key)
    return Number(raw)
  }
  const provider=value('ANF_DATABASE_PROVIDER','sqlite')
  if(!['sqlite','postgresql'].includes(provider))throw Error('Invalid ANF_DATABASE_PROVIDER')
  if(provider==='sqlite' && value('DATABASE_URL',''))throw Error('Set ANF_DATABASE_PROVIDER=postgresql to use DATABASE_URL')
  const mode=value('ANF_AUTOSCALING','false')
  if(!['true','false'].includes(mode))throw Error('Invalid ANF_AUTOSCALING')
  const auto=mode==='true'
  const scaler=value('ANF_SCALER','local')
  if(!['local','cloud-run'].includes(scaler))throw Error('Invalid ANF_SCALER')
  const min=number('ANF_MIN_REPLICAS',1,scaler==='local'?1:0,1000)
  const max=number('ANF_MAX_REPLICAS',auto?5:1,1,1000)
  if(min>max || (!auto && (min!==1||max!==1)))throw Error('Invalid replica bounds')
  if(auto && provider!=='postgresql')throw Error('Autoscaling requires PostgreSQL')
  if(scaler==='cloud-run' && provider!=='postgresql')throw Error('Cloud Run requires PostgreSQL')
  if(scaler==='local' && max>64)throw Error('Local worker limit exceeded')
  return {provider,auto,min,max,scaler,
    idleSeconds:number('ANF_SCALE_DOWN_SECONDS',60,5,86400),
    concurrency:number('ANF_MAX_CONCURRENT',24,1,1000),
    pool:number('ANF_DB_POOL_SIZE',5,1,100),
    limits:{discover:{tenant:300,agent:60,user:30},
      read:{tenant:number('ANF_READS_PER_TENANT_PER_MINUTE',600),agent:number('ANF_READS_PER_AGENT_PER_MINUTE',90),user:number('ANF_READS_PER_USER_PER_MINUTE',60)},
      write:{tenant:number('ANF_WRITES_PER_TENANT_PER_MINUTE',1),agent:number('ANF_WRITES_PER_AGENT_PER_MINUTE',1),user:number('ANF_WRITES_PER_USER_PER_MINUTE',1)}}}
}
