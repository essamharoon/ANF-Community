import {z} from 'zod';
import {SUPPORTED_PROTOCOL_VERSIONS} from '@modelcontextprotocol/sdk/types.js';
import {experience,type Experience} from './ui.ts';

const versions=z.array(z.string().min(1).max(64)).max(32);
const profile=z.object({
  platform:z.string().min(1).max(80),revision:z.string().min(1).max(80),
  transports:versions,
  versions:z.object({mcp:versions.optional(),a2a:versions.optional()}).optional(),
  ui:z.boolean(),components:versions,links:z.boolean()
});
export type ClientProfile=z.infer<typeof profile>;
export const supportedVersions=Object.freeze({
  mcp:Object.freeze([...SUPPORTED_PROTOCOL_VERSIONS]),a2a:Object.freeze(['1.0'])
});
// The transport SDK still owns the wire handshake. A missing version list
// means no preflight restriction. An explicit empty list means incompatible.
export function negotiateClient(raw:unknown,view?:Experience){
  const parsed=profile.safeParse(raw);
  if(!parsed.success)return {transport:null,display:'text' as const,reason:'invalid_profile'};
  const p=parsed.data;
  for(const transport of ['mcp','a2a'] as const){
    if(!p.transports.includes(transport)) continue;
    const offered=p.versions?.[transport];
    const version=supportedVersions[transport].find(v=>!offered||offered.includes(v));
    if(!version)continue;
    const route={transport,version:offered?version:null};
    const spec=experience.safeParse(view);
    if(spec.success){
      if(transport==='mcp'&&p.ui&&spec.data.components.every(k=>p.components.includes(k)))
        return {...route,display:'embedded' as const,uri:spec.data.resource};
      if(p.links)return {...route,display:'link' as const,url:spec.data.fallback};
    }
    return {...route,display:'text' as const};
  }
  return {transport:null,display:'text' as const,reason:'no_common_protocol'};
}
