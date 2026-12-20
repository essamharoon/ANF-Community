import {createHash} from 'node:crypto';
import {z} from 'zod';
import {inspectOpenApi,bindOpenApi} from './openapi.ts';
import type {Capability} from './core.ts';

const fileSchema=z.strictObject({
  version:z.literal(1),service:z.string().regex(/^[a-z][a-z0-9-]*$/),
  fingerprint:z.string(),profiles:z.array(z.unknown()),
  operations:z.array(z.strictObject({
    id:z.string(),path:z.string(),method:z.string(),enabled:z.boolean(),
    effect:z.enum(['read','write']),scopes:z.array(z.string().trim().min(1)),
    delegatedUser:z.boolean(),approval:z.boolean()
  }))
});
const fingerprint=(spec:unknown)=>createHash('sha256').update(JSON.stringify(spec)).digest('hex');
export function onboardingPlan(spec:unknown){
  const {operations,skipped}=inspectOpenApi(spec);
  const config={
    version:1,service:'example',fingerprint:fingerprint(spec),
    profiles:['mcp','a2a'].map(t=>({platform:'local',revision:'1',transports:[t],ui:false,links:false,components:[]})),
    operations:operations.map(({id,path,method})=>({
      id,path,method,enabled:false,effect:method==='get'?'read':'write',
      scopes:[] as string[],delegatedUser:method!=='get',approval:method!=='get'
    }))
  };
  return {config,manualSchemaReview:skipped,published:false,review:operations.map(o=>({
    id:o.id,fields:o.fields,bodySchema:o.bodySchema,decisions:['confirm effect','assign scopes','supply handler','verify ownership',...(o.method==='get'?[]:['approve exact action','support idempotency'])]
  }))};
}
export function fromPlan(spec:unknown,raw:unknown,handlers:Record<string,Capability['handler']>){
  const config=fileSchema.parse(raw);
  if(config.fingerprint!==fingerprint(spec))throw Error('Specification changed. Regenerate the plan.');
  if(new Set(config.operations.map(o=>o.id)).size!==config.operations.length)throw Error('Duplicate binding');
  const entries=config.operations.filter(o=>o.enabled).map(o=>{
    if(!Object.hasOwn(handlers,o.id)||!o.scopes.length||o.effect==='read'&&o.approval)
      throw Error('Review scopes, handler or approval on '+o.id);
    const {method,path,effect,scopes,delegatedUser,approval}=o;
    return [o.id,{method,path,effect,rule:{scopes,delegatedUser,approval},handler:handlers[o.id]}] as const;
  });
  if(!entries.length)throw Error('No operations enabled');
  const secured=bindOpenApi(config.service,spec,Object.fromEntries(entries));
  // Preserve the OpenAPI fingerprint separately from the reviewed policy.
  return Object.freeze({...secured,planDigest:createHash('sha256').update(JSON.stringify(config)).digest('hex')});
}
export const parsePlan=(raw:unknown)=>fileSchema.parse(raw);
