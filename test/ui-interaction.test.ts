import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {preview} from '../examples/ui/host.ts';
// Headless logic test with a minimal element double. No layout or media decoding.
class Element {
 children:Element[]=[];style={setProperty(){}};
 textContent='';disabled=false;hidden=false;value='9999999999';
 onclick:()=>void=()=>{};onclose:()=>void=()=>{};
 append(...els:Element[]){this.children.push(...els)}
 prepend(el:Element){this.children.unshift(el)}
 replaceChildren(...els:Element[]){this.children=els}
 add(el:Element){this.append(el)}
 querySelector(){return null}
 setAttribute(){}
 showModal(){}
 close(){this.onclose()}
 play(){return Promise.resolve()}
}
test('switch provider, select, review and simulate each order',()=>{
 const elements=new Map<string,Element>();
 function get(id:string){if(!elements.has(id))elements.set(id,new Element());return elements.get(id)!}
 const source=preview().split('<script>')[1].split('</script>')[0];
 runInNewContext(source,{document:{documentElement:{style:{setProperty(){}}},getElementById:get,createElement:()=>new Element()},Option:Element},{timeout:2000});
 assert.equal(get('top').children.length,3);
 for(const b of get('media').children){b.onclick();assert.ok(get('body').children.length);get('close').onclick()}
 for(const [i,expected] of ['B1','اقتصادية','عادي'].entries()){
  get('top').children[i].onclick();
  assert.ok(get('book').disabled);
  get('bar').children.at(-1)!.onclick();
  assert.ok(get('summary').children[0].textContent.includes(expected));
  get('book').onclick();get('confirm').onclick();
  assert.ok(get('body').children[0].textContent.includes('بنجاح'));
  get('close').onclick();assert.ok(get('book').disabled);
 }
});
