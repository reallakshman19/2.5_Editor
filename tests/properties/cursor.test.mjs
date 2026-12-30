// What is typed at the cursor becomes the same text as on the command line.
import test from 'node:test';
import assert from 'node:assert/strict';
import {compose,fieldsOf,readTools} from '../../js/cursor/spec.js';
const p=(x,y,z=0)=>({x,y,z}),step={kind:'step',from:p(0,0),to:p(30,40),plan:true};
test('length and angle',()=>{
 assert.deepEqual(fieldsOf(step).map(f=>[f.key,f.live]),[['l','50'],['a','53.13']]);assert.equal(compose(step,{l:'100'}).text,'100');assert.equal(compose(step,{l:'100+20',a:'30'}).text,'@120<30');assert.equal(compose(step,{a:'90°'}).text,'@50<90');assert.equal(compose(step,{l:'6in'},{unit:'mm'}).text,'152.4');assert.equal(compose(step,{l:'100,200'}).text,'100,200');assert.equal(compose(step,{l:'500<45'}).text,'@500<45');assert.equal(compose(step,{l:'X500'}).text,'X500');
 for(const [typed,key] of [[{l:'abc'},'l'],[{l:'0'},'l'],[{},'l'],[{l:'5',a:'x'},'a']])assert.equal(compose(step,typed).key,key);assert.equal(fieldsOf({...step,plan:false}).length,1);assert.equal(fieldsOf({...step,axis:'Z'}).length,1);
});
test('points, rectangles, circles and turns',()=>{
 assert.equal(compose({kind:'point',to:p(7,8)},{x:'5'}).text,'5,8');assert.equal(compose({kind:'point'},{x:'5'}).key,'y');assert.equal(compose({kind:'size',from:p(10,10),to:p(20,5)},{w:'100'}).text,'@100,-5');assert.equal(compose({kind:'radius',from:p(0,0),to:p(5,0)},{d:'100'}).text,'50');assert.equal(compose({kind:'radius',from:p(0,0),to:p(5,0)},{r:'-1'}).key,'r');assert.equal(compose({kind:'turn'},{v:'45'}).text,'45');
});
test('only a tool that waits for a point asks at the cursor',()=>{
 const hud=s=>({getState:()=>s});assert.equal(readTools({hud:hud({mode:'idle'})}),null);assert.equal(readTools({hud:hud({mode:'line-draw',awaitingAnchorClick:true,draft:{}})}).kind,'point');assert.equal(readTools({hud:hud({mode:'line-draw',draft:{anchorPoint:p(0,0),previewPoint:p(5,0)}})}).kind,'step');assert.equal(readTools({hud:hud({mode:'planar-guide',pathOwner:{pointer(){}}})}),null);assert.equal(readTools({hud:hud({mode:'insert-component'})}),null);
});
