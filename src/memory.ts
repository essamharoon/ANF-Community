import {defineService,setPermissions} from './core.ts';
import type {Json} from './core.ts';
import type {Memory} from './modules.ts';

/** Host-owned schema. Agent-supplied keys cannot address internal application memory. */
export function preferences(memory:Memory, schema:Record<string,readonly string[]>, ttlMs=3600000){
  if(!Number.isSafeInteger(ttlMs)||ttlMs<1||ttlMs>86400000)throw Error('Invalid TTL');
  const keys=new Map<string,Set<string>>();
  for(const [name,values] of Object.entries(schema)){
    if(!/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(name)||!values.length||values.some(v=>!v||v.length>200))throw Error('Invalid preference schema');
    keys.set(name,new Set(values));
  }
  const service=defineService({id:'memory',capabilities:{
    recall:{description:'Read one delegated preference',effect:'read',fields:{name:'string'},handler:({name},{principal}):Json=>{
      const value=keys.has(name)?memory.get(principal,'pref_'+name):undefined;
      return {value:value&&keys.get(name)?.has(value)?value:null};
    }},
    remember:{description:'Save an approved preference for a limited time',effect:'write',fields:{name:'string',value:'string'},handler:({name,value},{principal}):Json=>{
      if(!keys.get(name)?.has(value))return {saved:false};
      memory.put(principal,'pref_'+name,value,ttlMs);return {saved:true};
    }},
    forget:{description:'Delete one approved preference',effect:'write',fields:{name:'string'},handler:({name},{principal}):Json=>{
      if(!keys.has(name))return {forgotten:false};
      memory.forget(principal,'pref_'+name);return {forgotten:true};
    }}
  }});
  return setPermissions(service,{
    recall:{scopes:['memory:read'],delegatedUser:true},
    remember:{scopes:['memory:write'],delegatedUser:true,approval:true},
    forget:{scopes:['memory:delete'],delegatedUser:true,approval:true}
  });
}
