import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {SqliteQuota,SqliteStore,JwtIdentity,defineService,setPermissions,run,policyDigest} from '../dist/index.js';

const {publicKey,privateKey}=await generateKeyPair('ES256',{extractable:true});
const issuer='https://issuer.example.test',audience='benchmark';
const identity=new JwtIdentity({issuer,audience,jwks:{keys:[await exportJWK(publicKey)]}});
const credential=await new SignJWT({tenant_id:'local',scope:'read'}).setIssuedAt().setSubject('fixture')
  .setExpirationTime('5m').setIssuer(issuer).setAudience(audience)
  .setProtectedHeader({alg:'ES256',typ:'at+jwt'}).sign(privateKey);
const services=[setPermissions(defineService({id:'local',capabilities:{
  lookup:{effect:'read',fields:{},description:'Synthetic read',handler:()=>true}
}}),{lookup:{scopes:['read']}})];
const dir=mkdtempSync(join(tmpdir(),'anf-load-')),file=join(dir,'load.db');
const limits={agent:10000,user:10000,tenant:10000};
const quota=new SqliteQuota(file,{read:limits,write:limits,discover:limits}),audit=new SqliteStore(file);
try{
 const runtime=run({hardened:true,services,identity,quota,audit,approvedDigest:policyDigest(services),
   authorize:({principal})=>principal.tenantId==='local',approvals:{verifyAndConsume:async()=>false}});
 const req={credential,capability:'local.lookup',input:{}};
 const times=[];
 const start=performance.now();
 await Promise.all(Array.from({length:32},async()=>{
   for(let i=0;i<100;i++){
     const t=performance.now();
     assert.ok((await runtime.invoke(req)).ok);
     times.push(performance.now()-t);
   }
 }));
 const seconds=(performance.now()-start)/1000;
 times.sort((a,b)=>a-b);
 const burst=await Promise.all(Array.from({length:256},()=>runtime.invoke(req)));
 const busy=burst.filter(r=>r.error==='busy').length;
 assert.equal(busy,192);assert.equal(burst.filter(r=>r.ok).length,64);
 console.log(JSON.stringify({node:process.version,workers:32,reads:times.length,rps:Math.round(times.length/seconds),
   p95ms:+times[3039].toFixed(2),p99ms:+times[3167].toFixed(2),burst:256,busy,accepted:64}));
}finally{audit.close();quota.close();rmSync(dir,{recursive:true,force:true})}
