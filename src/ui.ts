import {z} from 'zod';
const safeLink=z.url({protocol:/^https$/}).refine(v=>{
  const url=new URL(v);
  return !url.username&&!url.password;
});
export const experience=z.strictObject({
  version:z.literal(1),
  resource:z.string().regex(/^ui:\/\/[a-z0-9-]+\/[a-z0-9-]+\.html$/),
  fallback:safeLink,
  components:z.array(z.enum(['news','image','video','selector'])).nonempty(),
});
export type Experience=z.infer<typeof experience>;
export type View={spec:Experience,html:string};
export const mime='text/html;profile=mcp-app';
// Only the trusted host registers HTML. Registry metadata never supplies markup.
export function makeView(input:unknown,html:string,domain:string):View{
  const spec=experience.parse(input);
  if(new URL(spec.fallback).host!==domain||!html.trim())throw Error('Invalid view');
  return {spec,html};
}
