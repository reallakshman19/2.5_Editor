import test from 'node:test';
import assert from 'node:assert/strict';
import {createCursorInput} from '../js/cursor/cursor-input.js';
/** As much of a page as the box needs. Pictures come only when the test asks for one. */
function page(){
 const frames=[],heard=new Map(),element=()=>{const e={dataset:{},style:{},children:[],hidden:false,offsetWidth:90,offsetHeight:40,classList:{remove(){},add(){},toggle(){}},setAttribute(){},append(...c){e.children.push(...c);},replaceChildren(...c){e.children=c;},contains:o=>o===e||e.children.some(c=>c===o||c?.contains?.(o)),remove(){}};return e;};
 const body=element(),canvas=element(),kept={document:globalThis.document,window:globalThis.window,requestAnimationFrame:globalThis.requestAnimationFrame,innerWidth:globalThis.innerWidth,innerHeight:globalThis.innerHeight};
 Object.assign(globalThis,{document:{getElementById:()=>null,createElement:element,querySelector:()=>null,head:element(),body,activeElement:null},window:{addEventListener:(n,f)=>heard.set(n,f),removeEventListener:n=>heard.delete(n)},requestAnimationFrame:f=>frames.push(f),innerWidth:1366,innerHeight:768});
 return {canvas,box:()=>body.children[0],send:(n,e={})=>heard.get(n)(e),picture(){for(const f of frames.splice(0))f();},restore:()=>Object.assign(globalThis,kept)};
}
test('the box at the cursor goes with the key that ends the tool, before the next picture',()=>{
 const p=page();
 try{
  let mode={mode:'planar-guide',guideType:'POLYLINE',draftPoints:[],currentPreviewPoint:{x:1,y:2,z:0}};
  const input=createCursorInput({canvas:()=>p.canvas,cad:()=>null,hud:()=>({getState:()=>mode}),view:()=>true,submit:async()=>({ok:true})});
  p.send('pointermove',{target:p.canvas,clientX:300,clientY:200});p.picture();p.picture();assert.equal(p.box().hidden,false,'it shows while the tool runs');
  p.send('keyup');assert.equal(p.box().hidden,false,'another key leaves it');
  mode={mode:'idle'};p.send('keyup');assert.equal(p.box().hidden,true);
  input.destroy();
 }finally{p.restore();}
});
