import type {Quota,Traffic} from './quota.ts';
import {compileBody,parseBody,type BodySchema} from './schema.ts';
import { randomUUID, createHash } from 'node:crypto';

export type Principal = { agentId: string; tenantId: string; userId?: string; grantId?: string; scopes: readonly string[] };
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Input = Record<string, string>;
export type Context = { body?: Json; principal: Principal; idempotencyKey?: string };
export type Capability = {
  description: string; effect: 'read' | 'write';
  bodySchema?: BodySchema;
  fields: Record<string, 'string' | 'date'>;
  handler: (input: Input, context: Context) => Promise<Json> | Json;
};
export type Service = { id: string; capabilities: Record<string, Capability> };
export type Rule = { scopes: string[]; delegatedUser?: boolean; approval?: boolean };
export type SecuredService = { readonly planDigest?:string; service: Service; rules: Record<string, Rule> };
export type AuditEvent = { id: string; requestId: string; stage: string; capability: string; agentId?: string; tenantId?: string; outcome?: string };
export type Request = { capability: string; input: unknown; credential: string; approval?: string; idempotencyKey?: string };
export type Outcome = { ok: true; result: Json; replayed?: boolean } | { ok: false; error: string };
export interface IdentityProvider { verify(credential: string): Promise<Principal | null> }
export interface ApprovalProvider { verifyAndConsume(token: string, binding: string): Promise<boolean> }
export interface AuditSink { append(event: AuditEvent): Promise<void> }
export type Claim = { digest: string; status: 'pending' | 'done' | 'uncertain'; result?: Json };
export interface ClaimStore {
  acquire(scope: string, digest: string): Claim | null | Promise<Claim | null>; // null = acquired atomically
  release(scope: string): void | Promise<void>;
  finish(scope: string, status: 'done' | 'uncertain', result?: Json): void | Promise<void>;
}
export class MemoryClaims implements ClaimStore {
  #claims = new Map<string, Claim>();
  acquire(scope:string,digest:string) {
    const prior=this.#claims.get(scope);
    if(prior) return structuredClone(prior);
    this.#claims.set(scope,{digest,status:'pending'});return null;
  }
  release(scope:string){this.#claims.delete(scope)}
  finish(scope:string,status:'done'|'uncertain',result?:Json){
    const prior=this.#claims.get(scope);
    if(!prior||prior.status!=='pending')throw Error('No pending claim');
    this.#claims.set(scope,{...prior,status,result:structuredClone(result)});
  }
}
export function defineService(service: Service): Service {
  if (!/^[a-z][a-z0-9-]*$/.test(service.id)) throw Error('Invalid service id');
  if (!Object.keys(service.capabilities).length) throw Error('No capabilities');
  const caps: Record<string, Capability> = Object.create(null);
  for (const [key, cap] of Object.entries(service.capabilities)) {
    if (!/^[a-z][a-zA-Z0-9]*$/.test(key) || !['read','write'].includes(cap.effect) || typeof cap.handler !== 'function') throw Error('Invalid capability');
    if (Object.values(cap.fields).some(v => !['string','date'].includes(v))) throw Error('Invalid field');
    if(cap.bodySchema&&Object.hasOwn(cap.fields,'body'))throw Error('Conflicting body field');
    caps[key] = Object.freeze({ ...cap,...(cap.bodySchema?{bodySchema:compileBody(cap.bodySchema)}:{}), fields: Object.freeze({...cap.fields}) });
  }
  return Object.freeze({id:service.id,capabilities:Object.freeze(caps)});
}
export function setPermissions(service: Service, rules: Record<string, Rule>): SecuredService {
  const safe: Record<string, Rule> = Object.create(null);
  for (const [key, rule] of Object.entries(rules)) {
    if (!Object.hasOwn(service.capabilities,key)) throw Error('Unknown capability');
    if (!Array.isArray(rule.scopes) || rule.scopes.some(s=>typeof s!=='string'||!s)) throw Error('Invalid scopes');
    safe[key] = Object.freeze({...rule,scopes:Object.freeze([...rule.scopes])}) as Rule;
  }
  return Object.freeze({service,rules:Object.freeze(safe)});
}
function allowed(principal: Principal, rule?: Rule): boolean {
  return !!rule && rule.scopes.every(scope=>principal.scopes.includes(scope)) && (!rule.delegatedUser || !!principal.userId);
}
function normalize(input: unknown, fields: Capability['fields']): Input | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const obj = input as Record<string, unknown>;
  if (Object.keys(obj).length !== Object.keys(fields).length) return null;
  const result: Input = Object.create(null);
  for (const key of Object.keys(fields).sort()) {
    if (!Object.hasOwn(obj,key)) return null;
    const value = obj[key];
    if (typeof value !== 'string' || !value.length || value.length > 200) return null;
    if (fields[key] === 'date') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
      const d = new Date(value+'T00:00:00Z');
      if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10) !== value) return null;
    }
    result[key] = value;
  }
  return result;
}
function canonical(value:Json):Json{
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  return value;
}
export function digest(input: Record<string,Json>): string {
  const ordered=Object.entries(input).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)]);
  return createHash('sha256').update(JSON.stringify(Object.fromEntries(ordered))).digest('hex');
}
export function approvalBinding(principal: Principal, capability: string, input: Record<string,Json>, idempotencyKey: string): string {
  return JSON.stringify([principal.tenantId,principal.agentId,principal.userId??null,capability,digest(input),idempotencyKey,...(principal.grantId?[principal.grantId]:[])]);
}
export type AccessCheck = (request:{
  principal:Principal; capability:string; effect:Capability['effect']; input:Record<string,Json>
})=>Promise<boolean> | boolean;
export type RuntimeOptions = {
  services:SecuredService[]; identity:IdentityProvider; approvals:ApprovalProvider;
  audit:AuditSink; claims?:ClaimStore; authorize?:AccessCheck; approvedDigest?:string;
  hardened?:boolean; quota?:Quota; maxConcurrent?:number;
};

// Pin the compiled manifest including the source plan when present. Handler code
// must be trusted separately. Compute the expected value only during review.
export function policyDigest(services:SecuredService[]):string {
  const manifest=services.map(({service,rules,planDigest})=>({
    id:service.id,planDigest:planDigest??null,
    capabilities:Object.entries(service.capabilities).map(([id,c])=>({
      id,effect:c.effect,description:c.description,fields:c.fields,bodySchema:c.bodySchema??null,
      rule:Object.hasOwn(rules,id)?rules[id]:null
    }))
  }));
  return createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
}
function validPrincipal(p:Principal|null):p is Principal {
  const valid=(s:unknown)=>typeof s==='string' && s.trim().length>0;
  return !!p && valid(p.agentId) && valid(p.tenantId) &&
    (p.userId===undefined||valid(p.userId)) && (p.grantId===undefined||valid(p.grantId)) &&
    Array.isArray(p.scopes) && p.scopes.every(valid);
}
export function run(options:RuntimeOptions) {
  const strict=process.env.NODE_ENV==='production'||options.hardened===true||options.approvedDigest!==undefined;
  const {authorize,identity,audit,approvals}=options;
  const services=options.services.map(({service,rules,planDigest})=>
    ({...setPermissions(defineService(service),rules),planDigest}));
  if(strict){
    if(!services.length||options.approvedDigest!==policyDigest(services))throw Error('Missing or unapproved policy digest');
    if([identity,audit,approvals].some(v=>v && "demoOnly" in v && v.demoOnly))throw Error("Demo provider rejected");
    if(typeof authorize!=='function'||typeof identity?.verify!=='function'||typeof audit?.append!=='function')
      throw Error('Missing access provider');
    for(const {service,rules} of services)for(const [key,cap] of Object.entries(service.capabilities)){
      const rule=rules[key];
      if(!rule)continue; // Unmapped capabilities are denied.
      if(!rule.scopes.length||rule.scopes.some(s=>!s.trim()))throw Error('Explicit scopes required');
      if(cap.effect==='read'&&rule.approval)throw Error('Read approval is unsupported');
      if(cap.effect==='write'){
        if(rule.approval!==true||rule.delegatedUser!==true)throw Error('Delegation and approval required');
        const store=options.claims;
        if(!store||store instanceof MemoryClaims||typeof store.acquire!=='function'||
          typeof store.release!=='function'||typeof store.finish!=='function'||
          typeof approvals?.verifyAndConsume!=='function')throw Error('Write providers required');
      }
    }
  }
  const {quota,maxConcurrent=64}=options;
  if(strict&&typeof quota?.take!=='function')throw Error('Quota provider required');
  if(!Number.isSafeInteger(maxConcurrent)||maxConcurrent<1)throw Error('Invalid concurrency limit');
  let active=0;
  async function charge(p:Principal,traffic:Traffic){
    if(!quota)return null;
    try{return (await quota.take(structuredClone(p),traffic))===true?null:'rate_limited'}
    catch{return 'quota_unavailable'}
  }
  const caps = new Map<string, { capability: Capability; rule?: Rule }>();
  const claims = options.claims??new MemoryClaims();
  for (const {service,rules} of services) for (const [name,capability] of Object.entries(service.capabilities)) {
    const id = service.id+'.'+name;
    if (caps.has(id)) throw Error('Duplicate capability');
    caps.set(id,{capability,rule:rules[name]});
  }
  async function discover(credential:string){
    return (await discovery(credential)).items;
  }
  async function discovery(credential: string) {
    if(active>=maxConcurrent)return {error:'busy',items:[]};
    if(typeof credential!=='string'||credential.length>8236)return {error:'unauthenticated',items:[]};
    active++;
    try{
    const verified=await identity.verify(credential);
    const p=validPrincipal(verified)?structuredClone(verified):null;
    const blocked=p?await charge(p,'discover'):null;
    await audit.append({id:randomUUID(),requestId:randomUUID(),stage:'discovery',capability:'discovery',agentId:p?.agentId,tenantId:p?.tenantId,outcome:blocked??(p?'authenticated':'unauthenticated')});
    if(!p||blocked)return {error:blocked??'unauthenticated',items:[]};
    const items=[...caps].filter(([,v])=>allowed(p,v.rule)).map(([id,v])=>({id,description:v.capability.description,effect:v.capability.effect,fields:{...v.capability.fields},...(v.capability.bodySchema?{bodySchema:structuredClone(v.capability.bodySchema)}:{})}));
    return {error:null,items};
    }finally{active--}
  }
  async function invoke(req: Request): Promise<Outcome> {
    if(active>=maxConcurrent)return {ok:false,error:'busy'};
    if(!req||typeof req.credential!=='string'||req.credential.length>8236||
      typeof req.capability!=='string'||req.capability.length>256||
      (req.approval!==undefined&&(typeof req.approval!=='string'||req.approval.length>8192)))
        return {ok:false,error:'invalid_input'};
    active++;
    try{return await execute(req)}finally{active--}
  }
  async function execute(req:Request):Promise<Outcome>{
    try {
      req=structuredClone(req);
      if(Buffer.byteLength(JSON.stringify(req))>65536)return {ok:false,error:'request_too_large'};
    } catch {return {ok:false,error:'invalid_input'};}
    const requestId=randomUUID();
    let p: Principal | null = null;
    const event = (stage: string,outcome?:string) => audit.append({id:randomUUID(),requestId,stage,capability:caps.has(req.capability)?req.capability:'unknown',agentId:p?.agentId,tenantId:p?.tenantId,outcome});
    const fail = async (error:string):Promise<Outcome> => {
      try { await event('decision',error); } catch { return {ok:false,error:'audit_unavailable'}; }
      return {ok:false,error};
    };
    try { await event('received'); const verified=await identity.verify(req.credential); p=validPrincipal(verified)?structuredClone(verified):null; } catch { return {ok:false,error:'provider_unavailable'}; }
    if (!p) return fail('unauthenticated');
    const entry=caps.get(req.capability);
    const blocked=await charge(p,entry?.capability.effect??'read');
    if(blocked)return fail(blocked);
    if (!entry || !allowed(p,entry.rule)) return fail('denied');
    let raw=req.input,body:Json|undefined;
    if(entry.capability.bodySchema){
      try{
        if(!raw||typeof raw!=='object'||Array.isArray(raw))return fail('invalid_input');
        const {body:value,...fields}=raw as Record<string,unknown>;
        body=parseBody(entry.capability.bodySchema,value);
        raw=fields;
      }catch{return fail('invalid_input')}
    }
    const input=normalize(raw,entry.capability.fields);
    if (!input) return fail('invalid_input');
    const bound=body===undefined?input:{...input,body};
    // Check access on every request, even before serving a cached result.
    if(authorize){
      let permitted:boolean;
      try {
        permitted=await authorize(structuredClone({principal:p,capability:req.capability,
          effect:entry.capability.effect,input:bound}));
      }catch{return fail('authorization_unavailable')}
      if(permitted!==true)return fail('denied');
    }
    try { await event('authorized','allow'); } catch { return {ok:false,error:'audit_unavailable'}; }
    let claimScope: string|undefined;
    if (entry.capability.effect==='write') {
      const key=req.idempotencyKey;
      if (typeof key!=='string' || !key || !/^[a-zA-Z0-9_-]{1,128}$/.test(key)) return fail('idempotency_required');
      const scope=createHash('sha256').update(JSON.stringify([p.tenantId,p.agentId,p.userId??null,req.capability,key])).digest('hex');
      // Keep one claim per user/action/key while preventing a fresh grant reading an old result.
      const inputDigest=digest(bound);
      const claimDigest=p.grantId?createHash('sha256').update(JSON.stringify([inputDigest,p.grantId])).digest('hex'):inputDigest;
      let prior:Claim|null;
      try { prior=await claims.acquire(scope,claimDigest); } catch { return fail('idempotency_unavailable'); }
      if (prior) {
        if (prior.digest!==claimDigest) return fail('idempotency_conflict');
        if (prior.status==='done') {
          try { await event('replay','success'); } catch { return {ok:false,error:'audit_unavailable'}; }
          return {ok:true,result:structuredClone(prior.result!),replayed:true};
        }
        return fail(prior.status==='uncertain'?'outcome_uncertain':'in_progress');
      }
      claimScope=scope;
      const release=async()=>{try{await claims.release(scope)}catch{/* pending remains blocked */}};
      if (entry.rule?.approval) {
        try {
          if (!req.approval || (await approvals.verifyAndConsume(req.approval,approvalBinding(p,req.capability,bound,key)))!==true) {
            await release(); return fail('approval_required');
          }
        } catch { await release(); return fail('approval_unavailable'); }
      }
      // Async approval may outlive access. Ask the host to recheck current grants
      // and resource ownership on the same normalized input before dispatch.
      if(strict&&authorize){
        try{
          if(await authorize(structuredClone({principal:p,capability:req.capability,effect:'write',input:bound}))!==true){
            await release();return fail('denied');
          }
        }catch{await release();return fail('authorization_unavailable')}
      }
      try { await event('execution_intent'); } catch { await release(); return {ok:false,error:'audit_unavailable'}; }
    }
    try {
      const result=structuredClone(await entry.capability.handler(input,{body,principal:p,idempotencyKey:req.idempotencyKey}));
      await event('outcome','success');
      if(claimScope) await claims.finish(claimScope,'done',result);
      return {ok:true,result:structuredClone(result)};
    } catch {
      if(claimScope) {try{await claims.finish(claimScope,'uncertain')}catch{/* pending stays blocked */}};
      try { await event('outcome','failed'); } catch {}
      return {ok:false,error:claimScope?'outcome_uncertain':'execution_failed'};
    }
  }
  return {discover,invoke,discovery};
}
