import {createHash} from 'node:crypto'
import {z} from 'zod'

const label=z.string().min(1).max(420).refine(s=>!/[\p{C}<>]/u.test(s))
const entry=z.strictObject({
  identifier:z.string().regex(/^urn:air:[a-z0-9.-]+:[a-zA-Z0-9./_-]+(?::[a-zA-Z0-9._-]+)?$/),
  type:z.string().regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/),
  displayName:label,description:label,tags:z.array(label).max(300),
  representativeQueries:z.array(label).min(1).max(40),
  url:z.string().url().optional(),data:z.record(z.string(),z.json()).optional()
}).refine(e=>(e.url===undefined)!==(e.data===undefined))
export type DiscoveryEntry=z.infer<typeof entry>
export function aiCatalog(publicEntries:DiscoveryEntry[]){
  const entries=z.array(entry).parse(publicEntries)
  if(new Set(entries.map(e=>e.identifier)).size!==entries.length)throw Error('Duplicate identifier')
  return {specVersion:'0.9',entries}
}
const value=z.union([z.string().max(256),z.boolean(),z.number()])
const request=z.strictObject({
  query:z.strictObject({text:z.string().trim().min(1).max(260),
    filter:z.record(z.string().min(1).max(160),z.union([value,z.array(value).min(1).max(40)])).optional()}),
  federation:z.enum(['auto','none','referrals']).default('auto'),
  pageSize:z.number().int().min(1).max(100).default(10),pageToken:z.string().max(128).optional()
})
function words(s:string){
  return new Set(s.normalize('NFKC').toLowerCase().replace(/[ً-ْـ]/g,'').replace(/[أإآ]/g,'ا')
    .split(/[^\p{L}\p{N}]+/u).map(t=>t.replace(/^ال/,'')).filter(t=>t&&!['a','in','the','and','for','of','me','find','show','في','من','عن','لي','ابحث'].includes(t)))
}
// Static name and wildcard selectors only. Never evaluate expressions or fetch a remote context.
function selectors(key:string){
  if(!key.startsWith('$')){
    if(!/^[a-zA-Z@][a-zA-Z0-9_-]*$/.test(key))throw Error('Unsupported filter')
    return [key]
  }
  const path:string[]=[]
  let rest=key.slice(1)
  while(rest){
    const m=/^(?:\.([A-Za-z_][A-Za-z_0-9]*|\*)|\[(?:([*])|'([A-Za-z_][A-Za-z_0-9]*)'|"([A-Za-z_][A-Za-z_0-9]*)")\])/.exec(rest)
    if(!m||path.length>=10)throw Error('Unsupported path')
    path.push(m[1]||m[2]||m[3]||m[4]);rest=rest.slice(m[0].length)
  }
  if(!path.length)throw Error('Invalid path')
  return path
}
function predicate(key:string,values:unknown[]){
  const path=selectors(key)
  return (e:DiscoveryEntry)=>{
    if(key==='publisher')return values.includes(e.identifier.split(':')[2])
    let nodes:unknown[]=[e]
    for(const key of path)nodes=nodes.flatMap(v=>{
      if(!v||typeof v!=='object')return []
      if(key==='*')return Object.values(v)
      return Object.hasOwn(v,key)?[(v as Record<string,unknown>)[key]]:[]
    })
    return nodes.some(n=>Array.isArray(n)?n.some(x=>values.includes(x)):values.includes(n))
  }
}
// A bounded, local ARD finder. No upstream peers or untrusted network destinations.
export function searchCatalog(catalog:ReturnType<typeof aiCatalog>,body:unknown,source:string){
  const {query,pageSize,pageToken,federation}=request.parse(body)
  const pairs=Object.entries(query.filter??{})
  if(pairs.length>16)throw Error('Too many constraints')
  const filters=pairs.map(([k,v])=>predicate(k,Array.isArray(v)?v:[v]))
  const wordsWanted=words(query.text)
  const results=catalog.entries.filter(e=>filters.every(p=>p(e))).flatMap(e=>{
    const terms=words([e.displayName,e.description,...e.tags,...e.representativeQueries].join(' '))
    const matched=[...wordsWanted].filter(term=>terms.has(term)).length
    const score=query.text==='*'?100:Math.round(100*matched/Math.max(1,wordsWanted.size))
    return score?[{...e,score,source}]:[]
  }).sort((a,b)=>b.score-a.score||a.identifier.localeCompare(b.identifier))
  const key=createHash('sha256').update(JSON.stringify([query,pageSize,federation,results])).digest('base64url')
  const offset=pageToken===undefined?0:Number(pageToken.split('.')[0])
  if(pageToken!==undefined&&(!Number.isSafeInteger(offset)||offset<=0||offset>=results.length||pageToken!==offset+'.'+key))throw Error('Stale cursor')
  const end=offset+pageSize
  return {results:results.slice(offset,end),...(end<results.length?{pageToken:end+'.'+key}:{}),...(federation==='referrals'?{referrals:[]}:{})}
}
