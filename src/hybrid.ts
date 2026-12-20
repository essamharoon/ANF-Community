import {modelFormats,modelToolCatalog,type ModelFormat} from './model-tools.ts';
import express, {type ErrorRequestHandler} from 'express';
import {z} from 'zod';
import {run,type RuntimeOptions,type Request,type Outcome} from './core.ts';

const request=z.strictObject({
  capability:z.string().min(1).max(256),input:z.record(z.string(),z.unknown()),
  idempotencyKey:z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/).optional(),
  approval:z.string().min(1).max(8192).optional()
});
function status(error:string){
  if(error==='unauthenticated')return 401;
  if(error==='denied'||error==='approval_required')return 403;
  if(error==='rate_limited')return 429;
  if(error==='busy'||error.endsWith('_unavailable'))return 503;
  if(error==='request_too_large')return 413;
  if(['in_progress','idempotency_conflict','outcome_uncertain'].includes(error))return 409;
  if(error==='invalid_input'||error==='idempotency_required')return 400;
  return 500;
}

// Mount behind a trusted TLS ingress. The application owns all dependencies.
export function createHybrid(options:RuntimeOptions){
  const runtime=run({...options,hardened:true});
  const app=express();
  app.disable('x-powered-by');
  app.disable('etag');
  app.set('json escape',true);
  app.enable('case sensitive routing');
  app.enable('strict routing');
  app.set('query parser',false);
  app.use((req,res,next)=>{
    res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      'Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin',
      'X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()'});
    if(req.headers.origin!==undefined||req.originalUrl.includes('?')||req.headers.cookie!==undefined||
      (req.headersDistinct['content-type']?.length??0)>1||req.headers['sec-fetch-site']==='cross-site')return res.status(400).json({ok:false,error:'invalid_request'});
    next();
  });
  app.get('/health/live',(_,res)=>{
    const revision=process.env.ANF_REVISION;
    if(revision&&/^[a-f0-9]{40}$/.test(revision))res.set('X-ANF-Revision',revision);
    return res.json({ok:true});
  });
  app.use('/v1',(req,res,next)=>{
    if(req.method!=='GET'&&req.method!=='POST')return res.status(405).json({ok:false,error:'invalid_request'});
    const header=req.headersDistinct.authorization;
    const token=header?.length===1&&/^Bearer ([!-~]{1,8236})$/i.exec(header[0]);
    if(!token)return res.status(401).set('WWW-Authenticate','Bearer').json({ok:false,error:'unauthenticated'});
    res.locals.credential=token[1];
    next();
  });
  function retry(res:express.Response,error?:string){
    if(error==='rate_limited')res.set('Retry-After',String(60-Math.floor(Date.now()/1000)%60));
    else if(error==='busy'||error?.endsWith('_unavailable'))res.set('Retry-After','2');
  }
  app.get('/v1/capabilities',async(_,res)=>{
    const {error,items}=await runtime.discovery(res.locals.credential);
    retry(res,error??undefined);
    if(error)return res.status(status(error)).json({ok:false,error});
    return res.json({ok:true,items});
  });
  app.get('/v1/tools/:format',async(req,res)=>{
    const format=req.params.format as ModelFormat;
    if(!modelFormats.includes(format))return res.status(400).json({ok:false,error:'unsupported_format'});
    const {error,items}=await runtime.discovery(res.locals.credential);
    retry(res,error??undefined);
    if(error)return res.status(status(error)).json({ok:false,error});
    try{return res.json({ok:true,...modelToolCatalog(items,format)})}
    catch{return res.status(422).json({ok:false,error:'narrow_tool_selection'})}
  });
  app.post('/v1/invoke',express.json({limit:65536,inflate:false}),async(req,res)=>{
    if(!req.is('application/json'))return res.status(415).json({ok:false,error:'unsupported_media'});
    const parsed=request.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({ok:false,error:'invalid_input'});
    const result=await runtime.invoke({...parsed.data,credential:res.locals.credential});
    if(!result.ok)retry(res,result.error);
    return res.status(result.ok?200:status(result.error)).json(result);
  });
  app.use((_,res)=>res.status(404).json({ok:false,error:'not_found'}));
  const failed:ErrorRequestHandler=(e,_req,res,_next)=>{
    const code=e?.type==='entity.too.large'?413:e?.type==='entity.parse.failed'?400:
      e?.type==='encoding.unsupported'||e?.type==='charset.unsupported'?415:503;
    res.status(code).json({ok:false,error:code===413?'request_too_large':code===503?'provider_unavailable':'invalid_input'});
  };
  app.use(failed);
  return {runtime,app};
}

// Bound the decoded stream too. A content length alone cannot limit decompression.
async function responseEnvelope(res:Response){
  const max=4*1024*1024;
  if(!res.body||!/^application\/json\s*(?:;|$)/i.test(res.headers.get('content-type')??'')||
     Number(res.headers.get('content-length'))>max){
    await res.body?.cancel();
    throw Error('Invalid gateway response');
  }
  const reader=res.body.getReader();
  const chunks:Uint8Array[]=[];
  let size=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>max){await reader.cancel();throw Error('Invalid gateway response')}
      chunks.push(value);
    }
    try{return JSON.parse(Buffer.concat(chunks).toString('utf8')) as {ok:boolean;error?:string}}
    catch{throw Error('Invalid gateway response')}
  }finally{reader.releaseLock()}
}

// Credentials are supplied per call. No redirects or automatic retries.
export function remoteClient(origin:string){
  const url=new URL(origin);
  if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||
    !(url.protocol==='https:'||(url.protocol==='http:'&&url.hostname==='127.0.0.1')))
    throw Error('Use a trusted HTTPS origin or loopback');
  async function send(path:string,credential:string,body?:unknown){
    if(!/^[!-~]{1,8236}$/.test(credential))throw Error('Invalid credential');
    const res=await fetch(new URL(path,url),{method:body?'POST':'GET',
      headers:{authorization:'Bearer '+credential,...(body?{'content-type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(15000)});
    const data=await responseEnvelope(res);
    if(typeof data?.ok!=='boolean'||res.ok!==data.ok)throw Error('Invalid gateway response');
    return data;
  }
  return {
    async invoke({credential,...payload}:Request):Promise<Outcome>{
      return await send('/v1/invoke',credential,payload) as Outcome;
    },
    async discover(credential:string){
      const data=await send('/v1/capabilities',credential);
      if(!data.ok)throw Error(data.error);
      if(!('items' in data)||!Array.isArray(data.items))throw Error('Invalid capabilities');
      return data.items as Awaited<ReturnType<ReturnType<typeof run>['discover']>>;
    }
  };
}
