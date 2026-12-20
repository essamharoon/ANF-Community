import { defineService,setPermissions,run } from '../src/core.ts';
import type { Principal, ClaimStore, AuditSink, IdentityProvider } from '../src/core.ts';
import { DemoIdentity,DemoApprovals,DemoAudit } from '../src/demo-providers.ts';
import { mcpSimulator,a2aSimulator } from '../src/adapters.ts';
export function fixture(options:{claims?:ClaimStore;audit?:AuditSink;identity?:IdentityProvider}={}){
  const identity=new DemoIdentity(), approvals=new DemoApprovals(),audit=new DemoAudit();
  const principal:Principal={agentId:'agent-1',tenantId:'tenant-1',userId:'user-1',scopes:['booking:read','booking:write']};
  identity.add('writer',principal);
  identity.add('reader',{agentId:'agent-2',tenantId:'tenant-1',scopes:['booking:read']});
  identity.add('outsider',{agentId:'agent-3',tenantId:'tenant-2',userId:'user-2',scopes:['booking:read','booking:write']});
  identity.add('unscoped',{agentId:'agent-4',tenantId:'tenant-1',scopes:[]});
  let count=0; const booked=new Set<string>();
  const service=defineService({id:'booking',capabilities:{
    listSlots:{description:'List available slots',effect:'read',fields:{date:'date'},handler:(_input,{principal:p})=>({slots:p.tenantId==='tenant-1'?['t1-slot-1']:['t2-slot-1']})},
    reserveSlot:{description:'Reserve a slot',effect:'write',fields:{slotId:'string'},handler:({slotId},{principal:p})=>{
      const valid=p.tenantId==='tenant-1'?'t1-slot-1':'t2-slot-1';
      if(slotId!==valid||booked.has(slotId))throw Error('Unavailable');
      booked.add(slotId); return {bookingId:'booking-'+(++count)};
    }}
  }});
  const secured=setPermissions(service,{listSlots:{scopes:['booking:read']},reserveSlot:{scopes:['booking:write'],delegatedUser:true,approval:true}});
  const runtime=run({services:[secured],identity:options.identity??identity,approvals,audit:options.audit??audit,claims:options.claims});
  return {runtime,mcp:mcpSimulator(runtime),a2a:a2aSimulator(runtime),identity,approvals,audit,principal,get count(){return count}};
}
