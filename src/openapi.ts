import {compileBody} from './schema.ts';
import {z} from 'zod';
import {defineService,setPermissions,type Capability,type Rule} from './core.ts';
const doc=z.object({openapi:z.string().regex(/^3\.[01]\.\d+$/),components:z.object({schemas:z.record(z.string(),z.unknown()).optional()}).optional(),paths:z.record(z.string(),z.record(z.string(),z.unknown()))});
const parameter=z.object({name:z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/),
  in:z.enum(['query','path']),required:z.literal(true),
  schema:z.strictObject({type:z.literal('string'),format:z.literal('date').optional(),description:z.string().optional()})});
const flatBody=z.strictObject({
  required:z.literal(true),description:z.string().optional(),
  content:z.strictObject({'application/json':z.strictObject({schema:z.strictObject({
    type:z.literal('object'),additionalProperties:z.literal(false),
    properties:z.record(parameter.shape.name,parameter.shape.schema),
    required:z.array(parameter.shape.name).nonempty()
  })})})
});
const op=z.object({operationId:z.string().regex(/^[a-z][a-zA-Z0-9]*$/),summary:z.string().optional(),
  parameters:z.array(parameter).default([]),requestBody:z.strictObject({required:z.literal(true),description:z.string().optional(),content:z.strictObject({'application/json':z.strictObject({schema:z.unknown()})})}).optional(),$ref:z.never().optional()});
type Plan={bodySchema?:Capability["bodySchema"];id:string;path:string;method:string;description:string;fields:Capability['fields']};
export function inspectOpenApi(input:unknown){
  const parsed=doc.parse(input);
  const operations:Plan[]=[],skipped:string[]=[];
  for(const [path,group] of Object.entries(parsed.paths)){
    if(group.$ref!==undefined)skipped.push('reference '+path);
    for(const method of ['get','post','put','patch','delete','options','head','trace']){
      if(!Object.hasOwn(group,method))continue;
      const result=op.safeParse(group[method]);
      if(!result.success||group.parameters!==undefined||group.$ref!==undefined||!['get','post','put','patch','delete'].includes(method)){
        skipped.push(method+' '+path);continue;
      }
      const o=result.data;
      let bodySchema:Capability['bodySchema'];
      const flat=flatBody.safeParse(o.requestBody);
      let body=flat.success?flat.data.content['application/json'].schema:undefined;
      if(o.requestBody){
        try{
          if(method==='get')throw Error();
          if(!body||body.required.length!==Object.keys(body.properties).length||
            new Set(body.required).size!==body.required.length||body.required.some(k=>!Object.hasOwn(body!.properties,k))){
            bodySchema=compileBody(o.requestBody.content['application/json'].schema,parsed.components?.schemas);
            body=undefined;
          }
        }catch{skipped.push(method+' '+path);continue}
      }
      const params=[...o.parameters.map(p=>p.name),...Object.keys(body?.properties??{}),...(bodySchema?['body']:[])];
      const expected=o.parameters.filter(p=>p.in==='path').map(p=>p.name).sort();
      const actual=Array.from(path.matchAll(/\{([^{}]+)\}/g),m=>m[1]).sort();
      if(new Set(params).size!==params.length||JSON.stringify(expected)!==JSON.stringify(actual)){
        skipped.push(method+' '+path);continue;
      }
      if(operations.some(entry=>entry.id===o.operationId))throw Error('Duplicate operationId');
      operations.push({...(bodySchema?{bodySchema}:{}),id:o.operationId,path,method,description:o.summary??o.operationId,
        fields:Object.fromEntries([...o.parameters.map(p=>[p.name,p.schema.format??'string']),...Object.entries(body?.properties??{}).map(([key,v])=>[key,v.format??'string'])])});
    }
  }
  return {operations,skipped};
}
type Binding={method:string;path:string;effect:Capability['effect'];rule:Rule;handler:Capability['handler']};
// The host selects exact operations and supplies application handlers. No URL is fetched.
export function bindOpenApi(id:string,input:unknown,bindings:Record<string,Binding>){
  const {operations}=inspectOpenApi(input);
  const capabilities:Record<string,Capability>=Object.create(null),rules:Record<string,Rule>=Object.create(null);
  for(const [name,b] of Object.entries(bindings)){
    const o=operations.find(entry=>entry.id===name);
    if(!o||b.method!==o.method||b.path!==o.path||!b.rule.scopes.length)throw Error('Review operation binding: '+name);
    if(o.method!=='get'&&b.effect!=='write')throw Error('Write policy required');
    if(b.effect==='write'&&(!b.rule.delegatedUser||!b.rule.approval))throw Error('Require delegation and approval');
    capabilities[name]={description:o.description,effect:b.effect,fields:o.fields,bodySchema:o.bodySchema,handler:b.handler};
    rules[name]=b.rule;
  }
  return setPermissions(defineService({id,capabilities}),rules);
}
