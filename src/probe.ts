import {randomUUID} from 'node:crypto';
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js';
import {defineService,setPermissions,run} from './core.ts';
import {createMcpServer} from './protocols/mcp.ts';

/** Local synthetic challenge. Nothing is stored and no application is connected. */
export async function startProbe(){
 const service=defineService({id:'anf',capabilities:{echo:{
  effect:'read',description:'Return a public test challenge and new receipt. Never send sensitive data.',
  fields:{challenge:'string'},handler:({challenge})=>({challenge,receipt:randomUUID()})
 }}});
 const runtime=run({services:[setPermissions(service,{echo:{scopes:['probe']}})],
  identity:{verify:async()=>({agentId:'local',tenantId:'fixture',scopes:['probe']})},
  approvals:{verifyAndConsume:async()=>false},audit:{append:async()=>{}}});
 await createMcpServer(runtime,'fixture').connect(new StdioServerTransport());
}
