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
test('the card opens each copy, goes when all are open, and makes room for other work',async()=>{
 const made=[];class El{constructor(tag){this.tag=tag;this.dataset={};this.kids=[];this.attrs={};made.push(this);}append(...k){for(const c of k){c.parent=this;this.kids.push(c);}}setAttribute(k,v){this.attrs[k]=v;}remove(){const p=this.parent;if(p)p.kids=p.kids.filter(k=>k!==this);this.parent=null;}get isConnected(){let e=this;while(e.parent)e=e.parent;return e.tag==='stage';}}
 globalThis.document={createElement:t=>new El(t)};const {showRecoveryOffer}=await import('../js/edit/recovery-offer.js');
 const listeners=new Set(),state={model:{}},engine={getState:()=>state,subscribe:fn=>{listeners.add(fn);return ()=>listeners.delete(fn);}},change=()=>{state.model={};for(const fn of [...listeners])fn(state);};
 const cadListeners=new Set(),cad={session:{subscribe:fn=>{cadListeners.add(fn);return ()=>cadListeners.delete(fn);}}},opened=[],said=[],stage=new El('stage');
 const host={stage,cad,engine,status:t=>said.push(t),workspace:()=>({openRecovery:async id=>{opened.push(id);change();return true;}})};
 let card=showRecoveryOffer([{id:'m1',kind:'model',name:'Pump house',at:Date.UTC(2026,11,30,8,5)}],host);
 assert.match(card.kids[1].kids[0].textContent,/^Model Pump house, .*2026/);await card.kids[1].kids[1].onclick();assert.deepEqual(opened,['m1']);assert.equal(stage.kids.length,0);assert.equal(listeners.size+cadListeners.size,0);
 card=showRecoveryOffer([{id:'m1',kind:'model',name:'Pump house',at:1}],host);for(const fn of [...cadListeners])fn({reason:'selection'});assert.equal(stage.kids.length,1);change();assert.equal(stage.kids.length,0);
 assert.equal(showRecoveryOffer([{id:'m1',kind:'model',name:'Pump house',at:1}],{...host,engine:{...engine,getState:()=>({model:{routes:[{}]}})}}),null,'work had already started');
 card=showRecoveryOffer([{id:'m1',kind:'model',name:'Pump house',at:1}],host);card.kids.at(-1).onclick();assert.equal(stage.kids.length,0);assert.match(said.at(-1),/stay under File > Recover/);
});
