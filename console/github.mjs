// Only public release metadata from the canonical repository. Never execute a download.
export const repo='essamharoon/ANF-Community'
const api='https://api.github.com/repos/'+repo
export const sha=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s)
const version=/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-rc\.(0|[1-9]\d{0,8}))?$/
export function compare(a,b){
  function parts(v){
    const [,major,minor,patch,rc]=version.exec(v)
    return [+major,+minor,+patch,rc===undefined?Infinity:+rc]
  }
  const x=parts(a),y=parts(b)
  for(let i=0;i<x.length;i++)if(x[i]!==y[i])return x[i]>y[i]?1:-1
  return 0
}
export async function json(url,options={},transport=fetch){
  const r=await transport(url,{...options,redirect:'error',signal:AbortSignal.timeout(10000)})
  if(!r.ok){await r.body?.cancel();throw Error('Request failed')}
  let size=0
  const chunks=[]
  for await(const part of r.body){
    if((size+=part.length)>4000000)throw Error('Response too large')
    chunks.push(part)
  }
  return JSON.parse(Buffer.concat(chunks).toString())
}
export function options(env){
  const channel=env.ANF_UPDATE_CHANNEL||'stable',interval=env.ANF_UPDATE_INTERVAL||'24h'
  if(!['stable','preview'].includes(channel)||!/^([1-9]|[1-9]\d|1[0-5]\d|16[0-8])h$/.test(interval)||
     !['true','false'].includes(env.ANF_UPDATE_CHECK||'true'))throw Error('Invalid ANF update configuration')
  return {channel,interval,automatic:env.ANF_UPDATE_CHECK!=='false'}
}
export async function latest(channel,transport){
  const items=await json(api+'/releases?per_page=100',{},transport)
  const releases=items.filter(r=>!r.draft&&r.published_at&&typeof r.tag_name==='string'&&
    r.tag_name.startsWith('v')&&version.test(r.tag_name.slice(1))&&
    (channel==='preview'||(!r.prerelease&&!r.tag_name.includes('-'))))
    .map(r=>r.tag_name.slice(1)).sort((a,b)=>compare(b,a))
  return releases[0]||null
}
export async function resolveRelease(target,channel,transport){
  if(!target||target!==await latest(channel,transport))throw Error('Release changed')
  const commit=await json(api+'/commits/v'+target,{},transport)
  if(!sha(commit.sha))throw Error('Invalid commit')
  const metadata=await json(api+'/contents/console/channel.json?ref='+commit.sha,
    {headers:{Accept:'application/vnd.github.raw+json'}},transport)
  if(metadata.version!==target||metadata.deploymentProtocol!==1)throw Error('Incompatible release')
  return {version:target,commit:commit.sha}
}
export function httpsOrigin(s){
  const u=new URL(s)
  if(u.origin!==s||u.protocol!=='https:')throw Error('Use an exact HTTPS origin')
  return s
}
