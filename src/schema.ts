import type {Json} from './core.ts';
import {z} from 'zod';

export type BodySchema =
 | {type:'object';properties:Record<string,BodySchema>;required:string[];additionalProperties:false}
 | {type:'array';items:BodySchema;maxItems:number}
 | {type:'string';format?:'date';maxLength:number;minLength:number}
 | {type:'boolean'|'number'|'integer'};
const name=z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,79}$/).refine(k=>!['constructor','prototype'].includes(k));
const node=z.discriminatedUnion('type',[
 z.strictObject({type:z.literal('object'),additionalProperties:z.literal(false),properties:z.record(name,z.unknown()),required:z.array(name).max(64).default([])}),
 z.strictObject({type:z.literal('array'),items:z.unknown(),maxItems:z.number().int().min(1).max(100).default(100)}),
 z.strictObject({type:z.literal('string'),format:z.literal('date').optional(),maxLength:z.number().int().min(1).max(200).default(200),minLength:z.literal(1).default(1)}),
 z.strictObject({type:z.enum(['boolean','number','integer'])})
]);
const ref=z.strictObject({$ref:z.string().regex(/^#\/components\/schemas\/[A-Za-z0-9_.-]+$/)});
function invalid():never{throw Error('Unsupported body')}
export function compileBody(raw:unknown,definitions:Record<string,unknown>={}):BodySchema{
 let budget=128;
 function visit(value:unknown,depth:number):BodySchema{
  if(--budget<0||depth>10)invalid();
  const r=ref.safeParse(value);
  if(r.success){
   const key=r.data.$ref.split('/')[3];
   if(!Object.hasOwn(definitions,key))invalid();
   return visit(definitions[key],depth+1);
  }
  const n=node.parse(value);
  if(n.type==='object'){
   const keys=Object.keys(n.properties);
   if(!keys.length||keys.length>64||new Set(n.required).size!==n.required.length||
      n.required.some(k=>!Object.hasOwn(n.properties,k)))invalid();
   Object.freeze(n.required);
   const properties=Object.freeze(Object.fromEntries(keys.map(k=>[k,visit(n.properties[k],depth+1)])));
   return Object.freeze({...n,properties});
  }
  if(n.type==='array')return Object.freeze({...n,items:visit(n.items,depth+1)});
  if(n.type==='string'&&n.format&&n.maxLength<10)invalid();
  return Object.freeze(n);
 }
 const schema=visit(raw,0);
 if(schema.type!=='object'||!schema.required.length)invalid();
 return schema;
}
export function parseBody(schema:BodySchema,value:unknown):Json{
 let remaining=2048;
 function read(s:BodySchema,v:unknown):Json{
  if(--remaining<0)invalid();
  if(s.type==='object'){
   if(!v||typeof v!=='object'||Array.isArray(v)||s.required.some(k=>!Object.hasOwn(v,k)))invalid();
   return Object.fromEntries(Object.keys(v).map(k=>{
    if(!Object.hasOwn(s.properties,k))invalid();
    return [k,read(s.properties[k],(v as Record<string,unknown>)[k])];
   }));
  }
  if(s.type==='array'){
   if(!Array.isArray(v)||v.length>s.maxItems)invalid();
   return Array.from(v,item=>read(s.items,item));
  }
  if(s.type==='string'){
   if(typeof v!=='string'||!v.length||v.length>s.maxLength)invalid();
   if(s.format&&(!/^\d{4}-\d\d-\d\d$/.test(v)||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v))invalid();
   return v;
  }
  if(s.type==='boolean')return typeof v==='boolean'?v:invalid();
  return typeof v==='number'&&Number.isFinite(v)&&(s.type==='number'||Number.isSafeInteger(v))?v:invalid();
 }
 return read(schema,value);
}
export function sampleBody(s:BodySchema):Json{
 switch(s.type){
  case 'object':return Object.fromEntries(s.required.map(k=>[k,sampleBody(s.properties[k])]));
  case 'array':return [sampleBody(s.items)];
  case 'string':return s.format?'2030-01-01':'x';
  case 'boolean':return true;
  default:return 1;
 }
}
