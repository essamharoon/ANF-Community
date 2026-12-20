import test from 'node:test'
import assert from 'node:assert/strict'
import {writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {reviewCrawl,reviewCard} from '../src/crawler.ts'

test('Ardvark export is review only and cannot change a private draft to public',t=>{
  const dir=mkdtempSync(tmpdir()+'/anf-export-')
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const domain='rooms.anf-demo.org',url='https://'+domain
  const row={host:domain,urn_publisher:domain,urn:'urn:air:'+domain+':hotel:mcp',verification_status:'valid',
    catalog_source_url:url+'/.well-known/ard.json',media_type:'application/mcp-server-card+json',ref_url:url+'/mcp/server-card'}
  writeFileSync(dir+'/results',[row,row,{...row,verification_status:'invalid'},{...row,ref_url:'https://wrong.invalid/'},
    {...row,host:'different.invalid'},{...row,urn_publisher:'example.invalid'}].map(r=>JSON.stringify(r)).join('\n'))
  const out=reviewCrawl(dir+'/results',domain)
  assert.equal(out.published,false)
  assert.equal(out.candidates.length,1)
  assert.equal(out.skipped,5)
  const meta={version:1,name:'Hotel',domain,protocol:'mcp',countries:['SA'],languages:['ar','en'],auth:'oauth2',visibility:'private',category:'hospitality',
    services:[{id:'room.find',ar:'غرف',en:'Find rooms',effect:'read',keywords:['rooms'],approval:false,delegation:false}]}
  const card={remotes:[{url:url+'/mcp',type:'streamable-http'}]}
  assert.deepEqual(reviewCard(domain,card,meta),meta)
  assert.throws(()=>reviewCard(domain,card,{...meta,visibility:'public'}))
  assert.throws(()=>reviewCard(domain,{remotes:[]},meta))
})
