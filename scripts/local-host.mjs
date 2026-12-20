import {defineService,setPermissions} from '../dist/index.js';
// This locked staging host has no authorized users, writes or customer data.
// Aggregate denials. Avoid an unbounded in-memory row per anonymous request.
let denied=0
const timer=setInterval(()=>{
  if(denied)console.info('ANF closed gateway · denied in last minute',denied)
  denied=0
},60000)
timer.unref()
const audit={async append(e){if(e.stage==='decision'||e.stage==='discovery')denied++}};
const service = defineService({id:'local',capabilities:{
  status:{description:'Local status',effect:'read',fields:{},handler:()=>({ok:true})}
}});
export const options={
  services:[setPermissions(service,{status:{scopes:['local:read']}})],
  identity:{verify:async()=>null}, authorize:()=>false,
  quota:{take:()=>false}, audit,
  approvals:{verifyAndConsume:async()=>false}
};
export const close=()=>clearInterval(timer);
