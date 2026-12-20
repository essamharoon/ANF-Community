import {sampleBody} from './schema.ts';
import {run,defineService,setPermissions,approvalBinding,type SecuredService,type AuditEvent} from './core.ts';
import {negotiateClient} from './compatibility.ts';
import type {Experience} from './ui.ts';

// Test the real declarations and core using inert handlers and a local identity.
export async function inspectService(secured:SecuredService,profiles:unknown[]=[],view?:Experience){
  const {service,rules}=secured;
  const checks:{name:string;pass:boolean}[]=[];
  const check=(name:string,pass:boolean)=>checks.push({name,pass});
  const events:AuditEvent[]=[];
  let calls=0,proof:string|undefined;
  const shadow=defineService({id:service.id,capabilities:Object.fromEntries(
    Object.entries(service.capabilities).map(([key,cap])=>[key,{...cap,handler:()=>({count:++calls})}])
  )});
  const principal={tenantId:'fixture',agentId:'agent',userId:'user',scopes:[] as string[]};
  const runtime=run({services:[setPermissions(shadow,rules)],
    identity:{verify:async key=>key==='none'?null:{...principal,scopes:key==='limited'?[]:principal.scopes,userId:key==='agent'?undefined:principal.userId}},
    audit:{append:async e=>{events.push(e)}},
    approvals:{verifyAndConsume:async (token,binding)=>{
      if(token!=='test-approval'||binding!==proof)return false;
      proof=undefined;
      return true;
    }}
  });
  check('anonymous discovery empty',(await runtime.discover('none')).length===0);
  for(const [name,cap] of Object.entries(service.capabilities)){
    const capability=service.id+'.'+name, rule=rules[name];
    const fields=Object.fromEntries(Object.entries(cap.fields).map(([k,v])=>[k,v==='date'?'2030-01-01':'sample']));
    const input=cap.bodySchema?{...fields,body:sampleBody(cap.bodySchema)}:fields;
    principal.scopes=rule?.scopes??[];
    const call=(credential:string,approval?:string)=>runtime.invoke({capability,input,credential,approval,idempotencyKey:'inspect'});
    const initial=calls;
    const anon=await call('none'),limited=await call('limited');
    check(capability+' denies anonymous and unscoped calls',!anon.ok&&!limited.ok&&calls===initial);
    check(capability+' discovery respects scopes',!(await runtime.discover('limited')).some(c=>c.id===capability));
    if(!rule){check(capability+' missing policy remains disabled',!(await call('full')).ok);continue}
    if(cap.effect==='write'){
      check(capability+' protected policy',rule.approval===true&&rule.delegatedUser===true);
      const agent=await call('agent'),missing=await call('full');
      check(capability+' delegation and approval enforced',!agent.ok&&agent.error==='denied'&&!missing.ok&&missing.error==='approval_required'&&calls===initial);
      proof=approvalBinding(principal,capability,input,'inspect');
      const first=await call('full','test-approval'),second=await call('full');
      check(capability+' single execution',first.ok&&second.ok&&second.replayed===true&&calls===initial+1);
    }else check(capability+' authorized read',(await call('full')).ok&&calls===initial+1);
  }
  check('audit excludes test proof',events.length>0&&!JSON.stringify(events).includes('test-approval'));
  const compatibility=profiles.map(p=>negotiateClient(p,view));
  compatibility.forEach((m,i)=>check('profile '+i+' supported',!!m.transport));
  return {passed:checks.every(c=>c.pass),checks,compatibility,synthetic:true};
}
