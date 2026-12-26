import {searchTerms as terms} from './search-terms.ts'
import {randomUUID} from 'node:crypto'
import {z} from 'zod'
import {manifest,languageTag,serviceLabels} from './registry.ts'
import {contentRisk} from './guardrails.ts'
import {defineService,setPermissions,type Json} from './core.ts'

const safeText=(s:string)=>!/[\p{C}<>]/u.test(s)&&!contentRisk(s)
const reserved=/(?:^|\.)(?:local|localhost|internal|invalid|test|example|onion|arpa|lan|home|corp)$/i
export const listing=manifest.extend({
  services:manifest.shape.services.max(20),
  hosted:z.boolean().optional(),
  mcpPath:z.enum(['/mcp','/registry/mcp']).optional(),
  languages:z.array(languageTag).min(1).max(64),
  auth:z.enum(['oauth2','api-key','none']),
  category:z.string().regex(/^[a-z][a-z0-9-]{1,39}$/),
  visibility:z.enum(['private','public'])
}).refine(m=>m.domain.length<=240&&!reserved.test(m.domain)&&
  !/(?:^|\.)example\.(com|org|net)$/.test(m.domain)&&
  URL.canParse('https://'+m.domain)&&new URL('https://'+m.domain).hostname===m.domain&&safeText(m.name)&&
  new Set(m.services.map(s=>s.id)).size===m.services.length&&
  (!m.hosted||(!m.mcpPath&&m.auth==='oauth2'))&&
  (m.mcpPath!=='/registry/mcp'||(m.auth==='none'&&m.services.every(s=>s.effect==='read')))&&
  m.services.every(s=>!s.ui&&
    [s.en,s.ar,...Object.values(s.descriptions??{}),...s.keywords].every(t=>t===undefined||safeText(t))&&
    (s.effect==='read'?!s.approval:s.approval&&s.delegation)),
  'Use a public domain, unique services, plain labels and protected writes')
export type Listing=z.infer<typeof listing>
export function providerEndpoint(p:Listing,origin?:string){
  if(!p.hosted)return 'https://'+p.domain+(p.mcpPath??'/mcp')
  // Only the deployment supplies the gateway. Imported listings cannot set a destination.
  return origin?.startsWith('https://')&&new URL(origin).origin===origin?origin+'/mcp':null
}
export const directoryQuery=z.strictObject({
  query:z.string().trim().min(1).max(160).refine(safeText),
  country:z.string().regex(/^(?:[A-Z]{2}|\*)$/),
  language:z.union([z.literal('*'),languageTag]),
  category:z.string().regex(/^(?:[a-z][a-z0-9-]{1,39}|\*)$/),
  effect:z.enum(['read','write','*']),
  page:z.string().regex(/^[1-9]\d{0,2}$/)
})
export type DirectoryQuery=z.infer<typeof directoryQuery>
export type Entry={id:string;tenant:string;listing:Listing;until:number;verified:number|null;expires:number|null}
export type DirectoryStore={read:(tenant:string)=>Entry[];save:(tenant:string,next:Entry[])=>void}
const hour=3600000
const noise=new Set(['a','i','an','and','or','the','to','in','for','of','me','please','find','show','looking','how','can','is','want','with','في','من','علي','على','ابحث','اريد','عن','لي','هل','و','او'])
function score(q:Set<string>,text:string){
  return new Set(terms(text).filter(w=>w&&q.has(w))).size
}
// Storage is a trusted, synchronous, single-writer host dependency. A host must
// transact changes with its audit record and authenticate the tenant externally.
export class ServiceDirectory {
  private store:DirectoryStore
  private resolver:(record:string)=>Promise<string[][]>
  private now:()=>number
  constructor(store:DirectoryStore,resolveTxt:(record:string)=>Promise<string[][]>,clock=Date.now){
    this.store=store;this.resolver=resolveTxt;this.now=clock
  }
  private entries(tenant:string){
    if(!tenant)throw Error('Tenant required')
    const rows=this.store.read(tenant)
    if(rows.some(r=>r.tenant!==tenant))throw Error('Directory partition mismatch')
    return structuredClone(rows)
  }
  list(tenant:string){return this.entries(tenant).map(r=>({...r,status:r.verified===null?
    (r.until>this.now()?'pending':'expired'):(r.expires!>this.now()?'verified':'expired')}))}
  request(tenant:string,raw:unknown){
    const data=listing.parse(raw)
    const rows=this.entries(tenant).filter(row=>row.listing.domain!==data.domain||row.verified!==null)
    if(rows.length>=200)throw Error('Directory full')
    const record:Entry={tenant,id:randomUUID(),listing:data,until:this.now()+24*hour,verified:null,expires:null}
    this.store.save(tenant,[...rows,record])
    return this.challenge(record)
  }
  challenge(r:Entry){
    return {id:r.id,host:'_anf.'+r.listing.domain,txt:'anf='+r.id,until:r.until}
  }
  async verify(tenant:string,id:string){
    const row=this.entries(tenant).find(r=>r.id===id&&r.verified===null&&r.until>this.now())
    if(!row)throw Error('Challenge expired or unavailable')
    const proof=this.challenge(row)
    const result=await this.resolver(proof.host)
    if(!result.some(parts=>parts.join('')===proof.txt))throw Error('TXT record not found')
    // No mutation across the await. Re-read in the publication transaction.
    return ()=>{
      const rows=this.entries(tenant)
      const found=rows.find(r=>r.id===id&&r.verified===null&&r.until>this.now())
      if(!found||JSON.stringify(found)!==JSON.stringify(row))throw Error('Challenge changed')
      const now=this.now()
      const next={...found,verified:now,expires:now+30*24*hour}
      this.store.save(tenant,[...rows.filter(r=>r.listing.domain!==found.listing.domain),next])
      return next
    }
  }
  remove(tenant:string,id:string){
    const rows=this.entries(tenant)
    const row=rows.find(r=>r.id===id)
    if(!row)throw Error('Unknown listing')
    this.store.save(tenant,rows.filter(r=>r.id!==id))
    return row.listing.domain
  }
  service(example?: (tenant:string)=>{domain:string;name:string;category:string;country:string;languages:string[];en:string;ar:string;keywords:string[]}|null,origin?:string){
    return setPermissions(defineService({id:'directory',capabilities:{
      search:{description:'Find ANF services by intent, country, language, category and effect. Metadata only.',
        effect:'read',fields:{query:'string',country:'string',language:'string',category:'string',effect:'string',page:'string'},
        handler:(input,{principal})=>{
          const q=directoryQuery.parse(input)
          const owner=principal.scopes.includes('directory:private')
          const tokens=new Set(terms(q.query).filter(w=>!noise.has(w)))
          const hits:{rank:number,item:{domain:string,id:string}&Record<string,Json>}[]=[]
          // Optional operator-configured example. Never label this as DNS verified or executable.
          const ex=example?.(principal.tenantId)
          if(ex&&q.effect!=='write'&&(q.country==='*'||q.country===ex.country)&&
             (q.language==='*'||ex.languages.includes(q.language))&&(q.category==='*'||q.category===ex.category)){
            const rank=q.query==='*'?1:score(tokens,[ex.name,ex.category,ex.ar,ex.en,...ex.keywords].join(' '))
            if(rank)hits.push({rank,item:{name:ex.name,domain:ex.domain,category:ex.category,endpoint:'https://'+ex.domain+'/',
              verification:'operator-demo',verifiedAt:null,expiresAt:null,protocol:'web',auth:'none',countries:[ex.country],languages:ex.languages,
              id:'demo.search',en:ex.en,ar:ex.ar,effect:'read',approval:false,delegation:false}})
          }
          for(const row of this.list(principal.tenantId)){
            const p=row.listing
            const endpoint=providerEndpoint(p,origin)
            if(!endpoint)continue
            if(row.status!=='verified'||(!owner&&p.visibility!=='public')||
              (q.country!=='*'&&!p.countries.includes(q.country))||
              (q.language!=='*'&&!p.languages.some(l=>l===q.language||l.startsWith(q.language+'-')))||
              (q.category!=='*'&&p.category!==q.category))continue
            for(const s of p.services){
              if(q.effect!=='*'&&q.effect!==s.effect)continue
              const rank=q.query==='*'?1:score(tokens,[p.name,p.domain,p.category,s.id,s.ar,s.en,...Object.values(s.descriptions??{}),...s.keywords].join(' '))
              if(!rank)continue
              hits.push({rank,item:{
                name:p.name,domain:p.domain,category:p.category,endpoint,
                verification:'dns-txt',protocol:p.protocol,auth:p.auth,countries:p.countries,languages:p.languages,
                verifiedAt:row.verified!,expiresAt:row.expires!,id:s.id,...serviceLabels(s),
                effect:s.effect,approval:s.approval,delegation:s.delegation}})
            }
          }
          hits.sort((a,b)=>b.rank-a.rank||a.item.domain.localeCompare(b.item.domain)||a.item.id.localeCompare(b.item.id))
          const offset=(Number(q.page)-1)*10
          return {total:hits.length,items:hits.slice(offset,offset+10).map(h=>h.item),
            next:offset+10<hits.length?String(Number(q.page)+1):null}
        }}
    }}),{search:{scopes:['directory:search']}})
  }
}
