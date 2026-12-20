import {test} from 'node:test';
import assert from 'node:assert/strict';
import {negotiateClient,type Experience} from '../src/index.ts';
const ui:Experience={version:1,resource:'ui://demo/app.html',fallback:'https://demo.example.test/app',components:['image','selector']};
for(const platform of ['OpenAI','Claude','Gemini','unknown']){
 test(platform+' synthetic profile switches without assuming vendor capabilities',()=>{
  const full={platform,revision:'fixture-1',transports:['mcp'],ui:true,components:['image','selector'],links:true};
  assert.equal(negotiateClient(full,ui).display,'embedded');
  assert.equal(negotiateClient({...full,components:['image']},ui).display,'link');
  assert.equal(negotiateClient({...full,ui:false,links:false},ui).display,'text');
  assert.equal(negotiateClient({...full,transports:['a2a']},ui).display,'link');
  assert.equal(negotiateClient({...full,transports:['future']},ui).transport,null);
 });
}
