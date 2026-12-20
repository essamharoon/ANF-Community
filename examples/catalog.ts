import {defineService,setPermissions,run} from '../src/core.ts';
import {DemoIdentity,DemoAudit,DemoApprovals} from '../src/demo-providers.ts';
import {Registry,describe} from '../src/registry.ts';
export const providers=[
  ['parcel','شحن طرد','ship a parcel',['شحن','اشحن','طرد','shipping','parcel','ship']],
  ['air','حجز رحلة طيران','book a flight',['طيران','رحلة جوية','flight','flights']],
  ['car','تأجير سيارات','rent a car',['استأجر سيارة','سيارة','سيارات','car rental','rental car']]
].map(([name,ar,en,keywords])=>{
  const sdk=setPermissions(defineService({id:String(name),capabilities:{book:{
    description:String(en),effect:'write',fields:{offer:'string'},
    handler:({offer})=>({simulated:true,offer})
  }}}),{book:{scopes:['provider:book'],approval:true,delegatedUser:true}});
  const record=describe({name:'Demo '+name,domain:name+'.example.test',countries:['SA'],version:1,protocol:'mcp'},
    sdk,{book:{ar:String(ar),en:String(en),keywords:keywords as string[]}});
  return {sdk,record};
});
export async function catalog(){
  const dns=new Map<string,string>();
  const registry=new Registry(async host=>[dns.get(host)??'']);
  for(const {record} of providers){
    const challenge=registry.enroll('demo',record);
    dns.set(challenge.host,challenge.txt);
    await challenge.publish();
  }
  const identity=new DemoIdentity(),approvals=new DemoApprovals(),audit=new DemoAudit();
  const principal={tenantId:'demo',agentId:'assistant',userId:'demo-user',scopes:['provider:book']};
  identity.add('buyer',principal);
  identity.add('reader',{tenantId:'demo',agentId:'assistant',scopes:['registry:read']});
  identity.add('other',{tenantId:'other',agentId:'assistant',scopes:['registry:read']});
  const runtime=run({services:[registry.service()],identity,approvals,audit});
  return {dns,registry,runtime,identity,approvals,audit,principal};
}
