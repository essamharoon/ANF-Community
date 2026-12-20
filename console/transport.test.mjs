import {test} from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {once} from 'node:events'
import https from 'node:https'
import {Resolver} from 'node:dns/promises'
import {syncBuiltinESMExports} from 'node:module'
import {sendJSON} from './connectors.mjs'

test('Isolated HTTPS peer receives reviewed headers, JSON types and a single idempotency key',async t=>{
 const dir=mkdtempSync(tmpdir()+'/anf-test-tls-')
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=api.example.org',
   '-addext','subjectAltName=DNS:api.example.org','-keyout','key.pem','-out','cert.pem'],{cwd:dir,stdio:'ignore'})
 const cert=readFileSync(dir+'/cert.pem')
 const seen=[]
 const server=https.createServer({cert,key:readFileSync(dir+'/key.pem')},async(req,res)=>{
   const chunks=[]
   for await(const chunk of req)chunks.push(chunk)
   seen.push({headers:req.headers,url:req.url,method:req.method,body:Buffer.concat(chunks).toString()})
   if(req.url==='/redirect'){res.writeHead(307,{Location:'/elsewhere'});res.end();return}
   res.writeHead(201,{'Content-Type':'application/json'})
   res.end(JSON.stringify({record:42}))
 })
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 t.after(()=>{server.close();server.closeAllConnections()})
 // Keep DNS pinning and TLS name validation in the code under test. Route the socket to a disposable fixture.
 const original=https.request
 t.mock.method(Resolver.prototype,'resolve4',async()=>['93.184.216.34'])
 t.mock.method(https,'request',(options,cb)=>{
   assert.equal(options.hostname,'93.184.216.34')
   assert.equal(options.servername,'api.example.org')
   return original({...options,hostname:'127.0.0.1',port:server.address().port,ca:cert},cb)
 })
 syncBuiltinESMExports()
 t.after(()=>{t.mock.restoreAll();syncBuiltinESMExports()})
 const url=new URL('https://api.example.org/v1/create')
 const headers={Authorization:'Bearer fixture-only','Idempotency-Key':'single-approval'}
 const opts={method:'POST',headers,body:{name:'منتج',count:3,notify:false}}
 assert.deepEqual(await sendJSON(url,opts),{record:42})
 assert.equal(seen[0].headers.authorization,headers.Authorization)
 assert.equal(seen[0].headers['idempotency-key'],'single-approval')
 assert.equal(seen[0].headers.host,url.hostname)
 assert.equal(seen[0].headers.cookie,undefined)
 assert.equal(seen[0].method,'POST')
 assert.equal(seen[0].url,url.pathname)
 assert.deepEqual(JSON.parse(seen[0].body),opts.body)
 await assert.rejects(sendJSON(url,{...opts,active:()=>false}))
 await assert.rejects(sendJSON(new URL('/redirect',url),opts))
 assert.equal(seen.length,2)
})
