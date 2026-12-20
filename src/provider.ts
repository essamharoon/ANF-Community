import {negotiateClient,type ClientProfile} from './compatibility.ts';
import {readFileSync} from 'node:fs';
import {run,type SecuredService} from './core.ts';
import {describe,type Registry} from './registry.ts';
import {render,presentation} from './presentation.ts';
import {createMcpServer} from './protocols/mcp.ts';
import {startA2aServer} from './protocols/a2a.ts';
import type {View} from './ui.ts';

type Settings=Omit<Parameters<typeof run>[0],'services'> & {directory?:Registry};
type Card={service:SecuredService;capability:string;config:unknown;assets?:ReadonlyMap<string,string>};
export function provider(settings:Settings,card:Card){
  const {service,capability}=card;
  const p=presentation.parse(card.config),rule=service.rules[capability];
  if(p.service!==service.service.id||!rule||service.service.capabilities[capability]?.effect!=='read')
    throw Error('UI must be bound to an authorized read capability of this service');
  const view=render(p,readFileSync(new URL('./template.html',import.meta.url),'utf8'),card.assets??new Map());
  const views=new Map<string,View>([[p.service+'.'+capability,view]]);
  const record=describe({version:1,domain:p.domain,name:p.name,protocol:'mcp',countries:p.countries},
    service,{[capability]:{ar:p.ar,en:p.en,keywords:p.keywords,ui:view.spec}});
  const runtime=run({...settings,services:settings.directory?[service,settings.directory.service()]:[service]});
  return {record,runtime,preview:view.html,
    connect:(credential:string,client:ClientProfile)=>{
      const mode=negotiateClient(client,view.spec);
      if(mode.transport==='mcp')return {mode,server:createMcpServer(runtime,credential,mode.display==='embedded'?views:new Map())};
      if(mode.transport==='a2a')return {mode,start:():ReturnType<typeof startA2aServer>=>startA2aServer(runtime,credential)};
      return {mode};
    },
    mcp:(credential:string)=>createMcpServer(runtime,credential,views),
    a2a:(credential:string):ReturnType<typeof startA2aServer>=>startA2aServer(runtime,credential)};
}
