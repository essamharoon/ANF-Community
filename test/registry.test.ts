import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalog,providers} from '../examples/catalog.ts';
import {Registry,manifest} from '../src/registry.ts';
const search=async(f:Awaited<ReturnType<typeof catalog>>,query:string,credential='reader',country='SA')=>{
  const r=await f.runtime.invoke({capability:'registry.search',input:{query,country},credential});
  assert.ok(r.ok&&Array.isArray(r.result));
  return r.result;
};
test('Arabic and English provider search across three sectors',async()=>{
  const f=await catalog();
  for(const [i,pair] of [['أبغى أشحن طرد','ship a parcel'],['رحلة طيران','find flights'],['تأجير سيارات','rent a car']].entries()){
    for(const q of pair){
      const matches=await search(f,q);
      assert.equal(matches.length,1);
      assert.equal((matches[0] as any).domain,providers[i].record.domain);
    }
  }
});
test('tenant, scope, country, removal and no match',async()=>{
  const f=await catalog();
  assert.deepEqual(await f.runtime.discover('buyer'),[]);
  assert.deepEqual(await search(f,'parcel','other'),[]);
  assert.deepEqual(await search(f,'parcel','reader','GB'),[]);
  assert.deepEqual(await search(f,'hotel'),[]);
  f.registry.remove('demo',providers[0].record.domain);
  assert.deepEqual(await search(f,'parcel'),[]);
});
test('domain proof cannot be skipped or reused',async()=>{
  const r=new Registry(async()=>['wrong']);
  const c=r.enroll('demo',providers[0].record);
  await assert.rejects(c.publish(),/proof/);
  await assert.rejects(c.publish(),/unavailable/);
});
test('reject extra fields and unsafe endpoint overrides',()=>{
  const p=providers[0].record;
  for(const extra of [{domain:'localhost'},{domain:'example.test/path'},{verified:true},{endpoint:'http://localhost'}])
    assert.equal(manifest.safeParse({...p,...extra}).success,false);
});
