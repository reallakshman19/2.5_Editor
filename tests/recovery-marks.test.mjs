import assert from 'node:assert/strict';
import test from 'node:test';
const data=new Map(),held=new Set();
globalThis.document={};
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,String(v))}});
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request:(name,run)=>{held.add(name);return run();},query:async()=>({held:[...held].map(name=>({name}))})}}});
let n=0;const page=()=>import('../js/ui/recovery-marks.js?page='+ ++n);

test('unsaved work of a closed page is offered with its name and time, saved work is not',async()=>{
 const first=await page(),start=Date.now();
 first.noteRecovery('draw','d1','rack.dxf',true);first.noteRecovery('model','m1','Pump house',true);first.noteRecovery('model','m2','Saved one',true);first.noteRecovery('model','m2','Saved one',false);
 assert.deepEqual(await first.openWork(),[],'a page does not offer its own work');
 const beside=await page();assert.deepEqual(await beside.openWork(),[],'nor what another open tab still holds');
 held.clear();const next=await page(),work=await next.openWork();
 assert.deepEqual(work.map(w=>[w.kind,w.id,w.name]).sort(),[['draw','d1','rack.dxf'],['model','m1','Pump house']]);assert.ok(work.every(w=>w.at>=start));
 next.settleRecovery('d1');next.settleRecovery('m1');assert.deepEqual(await (await page()).openWork(),[]);
});
test('only the newest drawing and the newest model are offered, and a broken list is an empty one',async()=>{
 data.set('editor-open-work',JSON.stringify({a:{kind:'draw',name:'old.dxf',at:1,tab:'x'},b:{kind:'draw',name:'new.dxf',at:2,tab:'x'},c:{kind:'other',name:'?',at:3,tab:'x'}}));
 assert.deepEqual((await (await page()).openWork()).map(w=>w.name),['new.dxf']);
 for(const bad of ['{','[]','null','5']){data.set('editor-open-work',bad);assert.deepEqual(await (await page()).openWork(),[]);}
});
