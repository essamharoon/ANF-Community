// Generate a Cloud Run service definition. No network calls or plaintext secrets.
import {syncMode} from './sync.mjs'
import {config} from './config.mjs'
import {pathToFileURL} from 'node:url'

export function service(env){
  const cfg=config({...env,ANF_SCALER:'cloud-run'})
  const linked=syncMode(env)
  const {ANF_IMAGE:image,ANF_DB_SECRET:secret,ANF_SERVICE_ACCOUNT:account,ANF_APPROVED_DIGEST:pin,ANF_HOST_MODULE:file}=env
  if(cfg.provider!=='postgresql'||!image?.match(/^\S+@sha256:[a-f0-9]{64}$/)||
    !/^[a-zA-Z0-9_-]+$/.test(secret??'')||!account?.includes('@')||
    (linked?!/^[a-zA-Z0-9_-]+$/.test(env.ANF_SYNC_SECRET??''):!file?.startsWith('/')||!/^[a-f0-9]{64}$/.test(pin??'')))
    throw Error('Set PostgreSQL, pinned ANF_IMAGE, ANF_DB_SECRET, ANF_SERVICE_ACCOUNT, and either ANF_SYNC_SECRET or the host module and policy digest')
  const values={ANF_BIND:'0.0.0.0',ANF_SCALER:'cloud-run',ANF_DATABASE_PROVIDER:cfg.provider,
    ...(linked?{ANF_SYNC:'console'}:{ANF_HOST_MODULE:file,ANF_APPROVED_DIGEST:pin}),ANF_AUTOSCALING:cfg.auto,ANF_MIN_REPLICAS:cfg.min,
    ANF_MAX_REPLICAS:cfg.max,ANF_MAX_CONCURRENT:cfg.concurrency,ANF_DB_POOL_SIZE:cfg.pool}
  for(const kind of ['read','write'])for(const [dimension,value] of Object.entries(cfg.limits[kind]))
    values['ANF_'+kind.toUpperCase()+'S_PER_'+dimension.toUpperCase()+'_PER_MINUTE']=value
  return {apiVersion:'serving.knative.dev/v1',kind:'Service',
    metadata:{name:env.ANF_SERVICE_NAME||'anf-gateway',annotations:{'run.googleapis.com/ingress':'internal'}},
    spec:{template:{metadata:{annotations:{'autoscaling.knative.dev/minScale':String(cfg.min),
      'autoscaling.knative.dev/maxScale':String(cfg.max)}},spec:{
      containerConcurrency:cfg.concurrency,serviceAccountName:account,
      containers:[{image,command:['node'],args:['scripts/gateway/main.mjs'],
        env:[...Object.entries(values).map(([name,value])=>({name,value:String(value)})),
          ...(linked?[{name:'ANF_SYNC_KEY',valueFrom:{secretKeyRef:{name:env.ANF_SYNC_SECRET,key:'latest'}}}]:[]),
          {name:'DATABASE_URL',valueFrom:{secretKeyRef:{name:secret,key:'latest'}}}],
        startupProbe:{httpGet:{path:'/health/ready',port:8080},periodSeconds:5,timeoutSeconds:4,failureThreshold:24}
      }]
    }}}}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(service(process.env),null,2))
