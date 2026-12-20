import { run } from './core.ts';
type Runtime = ReturnType<typeof run>;
// Deliberately local simulation shapes — NOT MCP or A2A wire implementations.
export const mcpSimulator = (r:Runtime) => ({
  listTools: (credential:string)=>r.discover(credential),
  callTool: (x:{name:string;arguments:unknown;credential:string;approval?:string;idempotencyKey?:string})=>
    r.invoke({capability:x.name,input:x.arguments,credential:x.credential,approval:x.approval,idempotencyKey:x.idempotencyKey})
});
export const a2aSimulator = (r:Runtime) => ({
  listSkills: (credential:string)=>r.discover(credential),
  sendTask: (x:{skill:string;payload:unknown;credential:string;approval?:string;idempotencyKey?:string})=>
    r.invoke({capability:x.skill,input:x.payload,credential:x.credential,approval:x.approval,idempotencyKey:x.idempotencyKey})
});
