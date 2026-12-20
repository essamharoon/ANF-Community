import {randomUUID} from 'node:crypto';
import {approvalBinding,defineService,setPermissions,type Principal,type Json,type run} from './core.ts';
import {presentation,type Presentation} from './presentation.ts';
type Choice=Presentation['choices'][number];
// The provider looks up current inventory in the caller's tenant and commits atomically.
export type SelectionBackend={
  list:(principal:Principal)=>Promise<Choice[]>;
  commit:(request:{option:string;price:number;currency:string;key:string;principal:Principal})=>Promise<Json>;
};
export function selectionService(input:unknown,backend:SelectionBackend){
  const p=presentation.parse(input);
  const list=async(principal:Principal)=>presentation.parse({...p,choices:await backend.list(principal)}).choices;
  return setPermissions(defineService({id:p.service,capabilities:{
    browse:{description:p.en,fields:{},effect:'read',handler:async(_,ctx)=>({
      options:await list(ctx.principal),currency:p.currency,fallback:p.fallback
    })},
    select:{description:p.action,fields:{option:'string',price:'string',currency:'string'},effect:'write',
      handler:async({option,price,currency},{principal,idempotencyKey})=>{
        const choice=(await list(principal)).find(c=>c.id===option);
        if(!choice||choice.taken||String(choice.price)!==price||p.currency!==currency)
          return {accepted:false,reason:'unavailable_or_changed'};
        return backend.commit({option,price:choice.price,currency,key:idempotencyKey!,principal});
      }}
  }}),{browse:{scopes:[p.service+':read']},select:{scopes:[p.service+':write'],approval:true,delegatedUser:true}});
}
// Trusted host only. The host authenticates the person before issuing any proof.
export function selectionRequest(config:unknown,option:string,principal:Principal,key:string=randomUUID()){
  const p=presentation.parse(config),choice=p.choices.find(c=>c.id===option);
  if(!principal.userId||!choice||choice.taken||!/^[a-zA-Z0-9_-]{1,128}$/.test(key))throw Error('Invalid selection');
  const input=Object.freeze({option,price:String(choice.price),currency:p.currency});
  const capability=p.service+'.select';
  return {capability,input,idempotencyKey:key,binding:approvalBinding(principal,capability,input,key),
    submit:(runtime:ReturnType<typeof run>,credential:string,approval:string)=>
      runtime.invoke({capability,input,idempotencyKey:key,credential,approval})};
}
