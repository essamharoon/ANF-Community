import {z} from 'zod';
import {makeView,type Experience} from './ui.ts';
const text=z.string().trim().min(1).max(200);
const id=z.string().regex(/^[a-zA-Z0-9_-]{1,50}$/);
const choice=z.strictObject({id,label:text,detail:text,price:z.int().min(0),taken:z.boolean().default(false)});
export const presentation=z.strictObject({
  domain:z.string().regex(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/),
  name:text, title:text,summary:text,action:text,currency:z.string().regex(/^[A-Z]{3}$/),
  language:z.enum(['ar','en']),color:z.string().regex(/^#[0-9a-fA-F]{6}$/),
  news:z.array(text).max(10), image:id.optional(),video:id.optional(),
  hint:text.optional(),prompt:text.optional(),quick:z.strictObject({label:text,below:z.int().positive()}).optional(),
  layout:z.enum(['grid','list']),columns:z.int().min(2).max(12).default(6),
  choices:z.array(choice).min(1).max(500),
  fallback:z.url(),service:z.string().regex(/^[a-z][a-z0-9-]{0,50}$/),
  keywords:z.array(text).min(1).max(32),ar:text,en:text,countries:z.array(z.string().regex(/^[A-Z]{2}$/)).nonempty()
}).refine(x=>new Set(x.choices.map(c=>c.id)).size===x.choices.length,'Duplicate option');
export type Presentation=z.infer<typeof presentation>;
// Only inert data enters the host-owned template. Never interpolate provider markup.
export function prepare(input:unknown,assets:ReadonlyMap<string,string>){
  const p=presentation.parse(input);
  const components:Experience['components']=['selector'];
  if(p.news.length)components.push('news');
  function asset(key:string|undefined,kind:'image'|'video'){
    if(!key)return '';
    const value=assets.get(key);
    if(!value||!value.startsWith(kind==='image'?'data:image/jpeg;base64,':'data:video/mp4;base64,'))throw Error('Missing trusted asset');
    components.push(kind);
    return value;
  }
  const data={...p,image:asset(p.image,'image'),video:asset(p.video,'video')};
  if(new URL(p.fallback).host!==p.domain)throw Error('Invalid fallback domain');
  return {data,components};
}
export function render(input:unknown,template:string,assets:ReadonlyMap<string,string>){
  const {data,components}=prepare(input,assets),p=data;
  const html=template.replace('/*CONFIG*/',()=>JSON.stringify(data).replaceAll('<','\\u003c'));
  return makeView({resource:'ui://'+p.service+'/app.html',fallback:p.fallback,components,version:1},html,p.domain);
}
