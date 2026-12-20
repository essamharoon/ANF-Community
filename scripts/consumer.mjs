import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
const cwd=mkdtempSync(join(tmpdir(),'anf-consumer-'));
const write=(file,data)=>writeFileSync(join(cwd,file),data);
const execute=(command,...args)=>execFileSync(command,args,{cwd,encoding:'utf8',timeout:90000});
const cli=(...args)=>JSON.parse(execute('./node_modules/.bin/anf',...args));
try{
 write('package.json',JSON.stringify({name:'library-consumer',private:true,type:'module'}));
 execute('npm','install','--ignore-scripts','--no-audit','--no-fund','--fetch-retries=1',resolve(process.argv[2]));
 write('api.json',JSON.stringify({openapi:'3.0.3',info:{title:'Library',version:'1'},paths:{
   '/books/{isbn}':{get:{operationId:'findBook',parameters:[{in:'path',name:'isbn',required:true,schema:{type:'string'}}],responses:{200:{description:'OK'}}}}
 }}));
 const r=cli('init','api.json');assert.equal(r.enabled,0);
 const config=JSON.parse(readFileSync(join(cwd,'anf-local/anf.json'),'utf8'));
 config.service='library';
 Object.assign(config.operations[0],{enabled:true,scopes:['catalog:read']});
 write('anf-local/anf.json',JSON.stringify(config));
 assert.equal(cli('inspect').passed,true);
 assert.equal(cli('dashboard').published,false);
 assert.match(readFileSync(join(cwd,'anf-local/inspector.html'),'utf8'),/findBook/);

 write('app.mjs',`
 import {fromPlan,run,policyDigest} from '@anf-community/sdk';
 import {readFileSync} from 'node:fs';
 import assert from 'node:assert/strict';
 const read=file=>JSON.parse(readFileSync(file,'utf8'));
 let hits=0;
 const service=fromPlan(read('api.json'),read('anf-local/anf.json'),{
   findBook:({isbn})=>{hits++;return {isbn,title:'Example Book'}}
 });
 const runtime=run({quota:{take:()=>true},hardened:true,approvedDigest:policyDigest([service]),authorize:({input})=>input.isbn==='123',services:[service],identity:{verify:async key=>({tenantId:'demo',agentId:'guest',scopes:key==='reader'?['catalog:read']:[]})},approvals:{verifyAndConsume:async()=>false},audit:{append:async()=>{}}});
 const query=credential=>runtime.invoke({capability:'library.findBook',input:{isbn:'123'},credential});
 assert.deepEqual(await query('guest'),{ok:false,error:'denied'});
 assert.deepEqual(await query('reader'),{ok:true,result:{isbn:'123',title:'Example Book'}});
 assert.equal(hits,1);
 `);
 execute(process.execPath,'app.mjs');
 write('probe.mts',`import {negotiateClient, type ClientProfile, fromPlan} from '@anf-community/sdk';
 const p:ClientProfile={platform:'local',revision:'1',transports:['mcp'],links:false,components:[],ui:false};
 const mode=negotiateClient(p);
 const binding=fromPlan({}, {}, {lookup:input=>input.id});
 `);
 execute(resolve('node_modules/.bin/tsc'),'--module','nodenext','--target','es2024','--strict','--noEmit','--skipLibCheck','probe.mts');
 console.log('PASS clean npm install, CLI init, dashboard, Inspector, public types, limited and authorized book lookup');
}finally{rmSync(cwd,{recursive:true,force:true})}
