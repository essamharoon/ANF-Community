#!/usr/bin/env node
import {reviewCrawl,reviewCard} from './crawler.ts';
import {startProbe} from './probe.ts';
import {renderDashboard} from './dashboard.ts';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcpServer} from './protocols/mcp.ts';
import {onboardingPlan,fromPlan} from './onboarding.ts';
import {inspectService} from './inspector.ts';
import {run} from './core.ts';

const print=(x:unknown)=>console.log(JSON.stringify(x,null,2));
const read=(file:string)=>JSON.parse(readFileSync(file,'utf8'));
const demo={openapi:'3.1.0',info:{title:'Offline sample',version:'1'},paths:{
  '/rooms':{get:{operationId:'listRooms',responses:{200:{description:'OK'}}}},
  '/rooms/{id}':{post:{operationId:'reserveRoom',parameters:[{in:'path',name:'id',required:true,schema:{type:'string'}}],responses:{200:{description:'OK'}}}}
}};
async function preview(){
  const plan=onboardingPlan(demo);
  for(const op of plan.config.operations){op.enabled=true;op.scopes=['rooms:'+op.effect]}
  const service=fromPlan(demo,plan.config,{listRooms:()=>['Studio','Hall'],reserveRoom:()=>false});
  const report=await inspectService(service,plan.config.profiles);
  const runtime=run({services:[service],identity:{verify:async()=>({agentId:'sample',tenantId:'test',scopes:['rooms:read']})},
    approvals:{verifyAndConsume:async()=>false},audit:{append:async()=>{}}});
  const client=new Client({name:'preview',version:'1'}),server=createMcpServer(runtime,'sample');
  const [a,b]=InMemoryTransport.createLinkedPair();
  try{
    await server.connect(a);await client.connect(b);
    const tools=(await client.listTools()).tools.map(t=>t.name);
    const reply=await client.callTool({name:'example.listRooms',arguments:{input:{}}});
    if(!report.passed||reply.isError||tools.length!==1||tools[0]!=='example.listRooms')throw Error('Preview failed');
    return {tools,response:reply.content,checks:report.checks.length};
  }finally{await client.close();await server.close()}
}
const [cmd,file,folder]=process.argv.slice(2);
const usage='anf channel-plan openapi.json selection.json | anf channels sources.json [query] | anf channel-mcp sources.json | anf demo | anf crawl-review export.jsonl domain | anf draft-card domain card.json metadata.json | anf probe | anf init [openapi.json] [new-directory] | anf plan openapi.json | anf inspect [directory] | anf dashboard [directory] [output.html]';
try{
  if(cmd==='demo')await (await import('./showcase.ts')).startShowcase();
  else if(cmd==='channel-plan'&&file&&folder){
    print((await import('./channel.ts')).planChannel(read(file),read(folder)));
  }else if(cmd==='channels'&&file){
    const index=await (await import('./channel-index.ts')).crawlChannels(read(file));
    print({channels:index.search(folder??'*'),rejected:index.rejected});
    if(index.rejected.length)process.exitCode=1;
  }else if(cmd==='channel-mcp'&&file){
    const {StdioServerTransport}=await import('@modelcontextprotocol/sdk/server/stdio.js');
    const server=(await import('./channel-index.ts')).channelDirectory(()=>read(file));
    await server.connect(new StdioServerTransport());
  }
  else if(cmd==='crawl-review'&&file&&folder)print(reviewCrawl(file,folder));
  else if(cmd==='draft-card'&&file&&folder&&process.argv[5])print(reviewCard(file,read(folder),read(process.argv[5])));
  else if(cmd==='probe')await startProbe();
  else if(cmd==='plan'&&file)print(onboardingPlan(read(file)));
  else if(cmd==='init'){
    const spec=file?read(file):demo,dir=folder??'anf-local',plan=onboardingPlan(spec);
    const sample=await preview();
    mkdirSync(dir,{mode:0o700});
    for(const [name,obj] of Object.entries({'openapi.json':spec,'anf.json':plan.config,'review.json':plan}))
      writeFileSync(join(dir,name),JSON.stringify(obj,null,2)+'\n',{flag:'wx',mode:0o600});
    print({dir,sample,enabled:0,review:plan.review.length,manual:plan.manualSchemaReview,published:false});
  }else if(cmd==='dashboard'){
    const dir=file??'anf-local',output=folder??join(dir,'inspector.html');
    const html=await renderDashboard(read(join(dir,'openapi.json')),read(join(dir,'anf.json')));
    writeFileSync(output,html,{flag:'wx',mode:0o600});
    print({output,published:false});
  }else if(cmd==='inspect'){
    const dir=file??'anf-local',spec=read(join(dir,'openapi.json')),config=read(join(dir,'anf.json'));
    const plan=onboardingPlan(spec);
    const handlers=Object.fromEntries(plan.review.map(r=>[r.id,()=>false]));
    const service=fromPlan(spec,config,handlers);
    const result=await inspectService(service,config.profiles);
    print({...result,manualSchemaReview:plan.manualSchemaReview});
    if(!result.passed)process.exitCode=1;
  }else{console.log(usage);if(cmd!=='--help')process.exitCode=2}
}catch(e){
  const message=e instanceof Error?e.message:'';
  console.error(message.startsWith('EEXIST')?'Directory already exists. Choose a new directory.':
    /^(No operations enabled|Review |Specification changed|Duplicate |Require |Write policy|Preview failed)/.test(message)?message:
    'Check local JSON files, paths, permissions and OpenAPI 3.0 or 3.1 settings.');
  process.exitCode=1;
}
