import {setTimeout as delay} from 'node:timers/promises'
import {appendFileSync} from 'node:fs'
export const services=[{service:{id:'fixture',capabilities:{
  read:{description:'Read',effect:'read',fields:{},handler:()=>({pid:process.pid})},
  slow:{description:'Wait',effect:'read',fields:{},async handler(){await delay(3500);return true}},
  write:{description:'Count',effect:'write',fields:{},async handler(){
    appendFileSync(process.env.TEST_COUNT,'1')
    await delay(300)
    return {saved:true}
  }}
}},rules:{read:{scopes:['read']},slow:{scopes:['read']},write:{scopes:['write'],delegatedUser:true,approval:true}}}]
export const authorize=()=>true
