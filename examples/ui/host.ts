import {readFileSync} from 'node:fs';
import {defineService,setPermissions,run} from '../../src/core.ts';
import {prepare,render,presentation} from '../../src/presentation.ts';
import {describe} from '../../src/registry.ts';
import {catalog} from '../catalog.ts';
import {createMcpServer} from '../../src/protocols/mcp.ts';
const file=(path:string)=>readFileSync(new URL(path,import.meta.url));
const template=file('../../src/template.html').toString();
const assets=new Map([['arena','data:image/jpeg;base64,'+file('stadium.jpg').toString('base64')],
  ['play','data:video/mp4;base64,'+file('play.mp4').toString('base64')]]);
export const configs=['arena','drive','courier'].map(k=>JSON.parse(file(k+'.json').toString()));
export function preview(inputs:unknown[]=configs){
  const data=inputs.map(c=>prepare(c,assets).data);
  return template.replace('/*CONFIG*/',()=>JSON.stringify(data).replaceAll('<','\\u003c'));
}
export async function host(inputs:unknown[]=configs){
  const f=await catalog();
  const views=new Map<string,ReturnType<typeof render>>();
  const services=[f.registry.service()];
  for(const input of inputs){
    const p=presentation.parse(input),view=render(p,template,assets);
    views.set(p.service+'.browse',view);
    const sdk=setPermissions(defineService({id:p.service,capabilities:{
      browse:{description:p.en+' (local UI simulation)',effect:'read',fields:{},
        handler:()=>({options:p.choices,preview:true,fallback:view.spec.fallback})},
      reserve:{description:'Simulate an approved selection in '+p.currency,effect:'write',fields:{option:'string',price:'string'},
        handler:({option,price})=>{
          const item=p.choices.find(s=>s.id===option);
          if(!item||item.taken||String(item.price)!==price)return {reserved:false,option,price};
          item.taken=true;return {reserved:true,option,price};
        }}
    }}),{browse:{scopes:['ui:read']},reserve:{scopes:['provider:book'],delegatedUser:true,approval:true}});
    const record=describe({version:1,name:p.name,domain:p.domain,protocol:'mcp',countries:p.countries},sdk,
      {browse:{ar:p.ar,en:p.en,keywords:p.keywords,ui:view.spec}});
    const challenge=f.registry.enroll('demo',record);
    f.dns.set(challenge.host,challenge.txt);
    await challenge.publish();
    services.push(sdk);
  }
  const buyer={...f.principal,scopes:[...f.principal.scopes,'ui:read','registry:read']};
  f.identity.add('fan',buyer);
  const runtime=run({...f,services});
  return {...f,buyer,runtime,server:(credential:string)=>createMcpServer(runtime,credential,views)};
}
