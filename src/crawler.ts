import {readFileSync,statSync} from 'node:fs'
import {listing} from './directory.ts'
const types=['application/mcp-server-card+json','application/a2a-agent-card+json']
export function reviewCrawl(path:string,domain:string){
  if(!statSync(path).isFile()||statSync(path).size>4_000_000)throw Error('Choose a small JSONL export')
  const rows=readFileSync(path,'utf8').split(/\r?\n/).filter(line=>line.trim())
  if(rows.length>5000)throw Error('Split the export')
  const candidates=new Map<string,{identifier:string,type:string,card:string}>()
  let skipped=0
  for(const line of rows){
    try{
      const row=JSON.parse(line)
      const source=new URL(row.catalog_source_url),url=new URL(row.ref_url)
      if(row.host!==domain||!/^([a-z0-9-]+\.)+[a-z]{2,63}$/.test(domain)||domain.length>240||
        row.verification_status!=='valid'||row.urn_publisher!==domain||!types.includes(row.media_type)||
        !/^urn:air:[a-z0-9.-]+:[A-Za-z0-9._/-]+(:[A-Za-z0-9._-]+)?$/.test(row.urn)||!row.urn.startsWith('urn:air:'+domain+':')||
        !['/.well-known/ard.json','/.well-known/ai-catalog.json'].includes(source.pathname)||
        ![source,url].every(u=>u.origin==='https://'+domain&&!u.password&&!u.username&&!u.search&&!u.hash)||
        candidates.has(row.urn)||candidates.size>=200)throw Error('Skip')
      candidates.set(row.urn,{identifier:row.urn,type:row.media_type,card:url.href})
    }catch{skipped++}
  }
  return {published:false,domain,skipped,candidates:[...candidates.values()]}
}
// Only the operator can turn a reviewed MCP card into a private registration.
// The domain and endpoint are checked independently from the crawler's verdict.
export function reviewCard(domain:string,card:unknown,metadata:unknown){
  const parsed=listing.parse(metadata)
  if(parsed.domain!==domain||parsed.visibility!=='private')throw Error('Private same-host draft required')
  const remotes=(card as {remotes?:unknown})?.remotes
  if(!Array.isArray(remotes)||!remotes.some(r=>r?.type==='streamable-http'&&r.url==='https://'+domain+'/mcp'))throw Error('Unsupported endpoint')
  return parsed
}
