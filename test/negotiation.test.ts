import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {Offers} from '../src/negotiation.ts';
const p={tenantId:'t',agentId:'a',userId:'u',scopes:[]};
function setup(){
  const db=new DatabaseSync(':memory:');
  let now=100;
  const offers=new Offers(db,{floor:8000,list:10000,ttl:300000},()=>now);
  const offer=offers.issue(p,'morning',7000);
  return {db,offers,offer,expire(){now=offer.expires}};
}
test('counteroffer bound to amount, slot and owner, usable once',()=>{
  const {db,offers,offer}=setup();
  try{
    assert.equal(offer.decision,'counter');assert.equal(offer.amount,8000);
    for(const change of [{agentId:'x'},{tenantId:'x'},{userId:'x'}])
      assert.equal(offers.consume({...p,...change},offer.offerId,'morning','8000'),false);
    assert.equal(offers.consume(p,offer.offerId,'afternoon','8000'),false);
    assert.equal(offers.consume(p,offer.offerId,'morning','8100'),false);
    assert.equal(offers.consume(p,offer.offerId,'morning','8000'),true);
    assert.equal(offers.consume(p,offer.offerId,'morning','8000'),false);
  }finally{db.close()}
});
test('offer expires at exact cutoff and cannot be extended by retry',()=>{
  const {db,offers,offer,expire}=setup();
  try{expire();assert.equal(offers.consume(p,offer.offerId,'morning','8000'),false)}finally{db.close()}
});
