import {searchTerms} from './search-terms.ts'
import {experience} from './ui.ts';
import {z} from 'zod';
import {randomUUID} from 'node:crypto';
import {defineService,setPermissions,type Json,type SecuredService} from './core.ts';

const label=z.string().trim().min(1).max(100);
const domain=z.string().max(253).regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/);
export const languageTag=z.string().min(2).max(63).transform((tag,ctx)=>{
  try{return Intl.getCanonicalLocales(tag)[0] || z.NEVER}
  catch{ctx.addIssue({code:'custom',message:'Invalid language tag'});return z.NEVER}
})
export const manifest=z.strictObject({
  version:z.literal(1),domain,name:label,protocol:z.literal('mcp'),
  countries:z.array(z.string().regex(/^[A-Z]{2}$/)).min(1).max(250),
  services:z.array(z.strictObject({
    ui:experience.optional(),id:z.string().max(100).regex(/^[a-z][a-z0-9-]*\.[a-z][a-zA-Z0-9]*$/),
    ar:label.optional(),en:label.optional(),descriptions:z.record(languageTag,label).optional(),keywords:z.array(label).min(1).max(32),
    effect:z.enum(['read','write']),approval:z.boolean(),delegation:z.boolean()
  }).refine(s=>!!(s.en||s.ar||Object.keys(s.descriptions??{}).length)&&Object.keys(s.descriptions??{}).length<=32,
    'Supply at least one description and at most 32 localized descriptions')).min(1).max(100)
});
export type Manifest=z.infer<typeof manifest>;
export function describe(provider:Omit<Manifest,'services'>,sdk:SecuredService,
  listings:Record<string,Pick<Manifest['services'][number],'ar'|'en'|'descriptions'|'keywords'|'ui'>>){
  return manifest.parse({...provider,services:Object.entries(listings).map(([key,metadata])=>{
    const rule=sdk.rules[key],cap=sdk.service.capabilities[key];
    if(!cap||!rule)throw Error('Unknown or unprotected service');
    return {...metadata,id:sdk.service.id+'.'+key,effect:cap.effect,
      approval:!!rule.approval,delegation:!!rule.delegatedUser};
  })});
}
export function serviceLabels(s:Manifest['services'][number]){
  const labels:Record<string,Json>={}
  if(s.en)labels.en=s.en
  if(s.ar)labels.ar=s.ar
  if(s.descriptions)labels.descriptions=s.descriptions
  return labels
}
function words(q:string){return searchTerms(q).join(' ')}
// Host-only enrollment. TXT resolver and tenant are injected by the host.
export class Registry {
  #rows=new Map<string,Map<string,Manifest>>();
  #resolve:(host:string)=>Promise<string[]>;
  constructor(resolve:(host:string)=>Promise<string[]>){this.#resolve=resolve}
  enroll(tenant:string,input:unknown){
    const record=manifest.parse(input);
    if(record.services.some(s=>s.ui&&new URL(s.ui.fallback).host!==record.domain))throw Error('Invalid fallback domain');
    if(new Set(record.services.map(s=>s.id)).size!==record.services.length)throw Error('Duplicate service');
    const host='_anf.'+record.domain,txt='anf='+randomUUID(),until=Date.now()+300000;
    let used=false;
    return {host,txt,publish:async()=>{
      if(used||Date.now()>=until)throw Error('Challenge unavailable');
      used=true;
      if(!(await this.#resolve(host)).includes(txt)||Date.now()>=until)throw Error('Domain proof failed');
      const rows=this.#rows.get(tenant)??new Map<string,Manifest>();
      rows.set(record.domain,record);
      this.#rows.set(tenant,rows);
    }};
  }
  remove(tenant:string,host:string){this.#rows.get(tenant)?.delete(host)}
  service(){
    const rows=this.#rows;
    return setPermissions(defineService({id:'registry',capabilities:{search:{
      description:'Search provider listings by multilingual query and country code',
      effect:'read',fields:{query:'string',country:'string'},
      handler({query,country},{principal}){
        const text=' '+words(query)+' ';
        const results=[];
        for(const p of rows.get(principal.tenantId)?.values()??[]){
          if(!p.countries.includes(country.toUpperCase()))continue;
          for(const s of p.services){
            if(![s.ar,s.en,...Object.values(s.descriptions??{}),...s.keywords].some(k=>k&&words(k)&&text.includes(' '+words(k)+' ')))continue;
            results.push({domain:p.domain,name:p.name,endpoint:'https://'+p.domain+'/mcp',
              protocol:p.protocol,id:s.id,...serviceLabels(s),effect:s.effect,
              approval:s.approval,delegation:s.delegation,...(s.ui?{ui:s.ui}:{})});
            if(results.length===20)return results;
          }
        }
        return results;
      }
    }}}),{search:{scopes:['registry:read']}});
  }
}
