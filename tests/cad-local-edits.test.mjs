// An edit changes only what it names. These tests compare that with the ways that do everything anew: a full pass
// over the drawing, a full redraw, and the second worker that takes the whole drawing over and back.
import test from 'node:test';import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import * as THREE from 'three';
import {CadDocumentSession} from '../js/ui/cad/cad-document-session.js';
import {createRuntimeSettings} from '../core/engineering/runtime-settings.js';
import * as C from '../core/commands/cad/index.js';
import {DxfEntity} from '../formats/dxf/model/dxf-entity.js';
import {DxfRenderAdapter} from '../formats/dxf/render/dxf-render-adapter.js';
import {DxfSpatialIndex} from '../formats/dxf/spatial/dxf-spatial-index.js';
import {captureRecoveryRecord,prepareDurableRecoveryRecord,restoreRecoveryAuthority} from '../runtime/cad/native-recovery-journal.js';
import {packCheckpointSteps,unpackCheckpoint} from '../runtime/cad/packed-checkpoint.js';
import {DeferredRecovery} from '../runtime/cad/deferred-recovery.js';
import {drainCadSteps} from '../core/cad-work-slices.js';
import {publishNativeCadScene} from '../js/renderer/native-cad-scene-publication.js';
import {mixedDrawing,random,randomEdit} from './fixtures/random-edits.mjs';
const worker=()=>new Worker(new URL('./cad/A04/real-worker-entry.mjs',import.meta.url),{workerData:'document'});
const bytes=s=>s.authority.save().bytes;
const line=(x0,y0,x1,y1,layerId='0')=>new C.AddEntityCommand(new DxfEntity({type:'LINE',layerId,geometry:{start:{x:x0,y:y0,z:0},end:{x:x1,y:y1,z:0}}}));
const run=(s,command)=>command==='undo'?s.undo():command==='redo'?s.redo():s.executeCommand(command);
/** What a projection says, without the timing of its maps. */
const said=m=>({source:{...m.sourceDocument},bounds:m.bounds,stats:m.stats,layers:m.layers,diagnostics:m.diagnostics,primitives:m.primitives,
 byEntity:[...m.primitivesByEntityId].sort((a,b)=>a[0]<b[0]?-1:1),byLayer:[...m.primitivesByLayer].sort((a,b)=>a[0]<b[0]?-1:1)});

test('after every one of 900 random edits the picture and the pick index are those of a full pass',()=>{
 const seen=new Set();let refused=0;
 for(const [seed,options] of [[11,{}],[12,{layers:false}],[13,{construction:true}]]){
  const s=new CadDocumentSession(),rand=random(seed);s.loadDxf(mixedDrawing(60,options));
  for(let i=0;i<300;i++){
   const {name,command}=randomEdit(rand,s.document,C,DxfEntity);
   try{run(s,command);seen.add(name);}catch{refused++;}
   assert.deepEqual(said(s.renderModel),said(DxfRenderAdapter.buildRenderModel(s.document)),seed+' step '+i+' '+name);
   if(i%10)continue;
   const fresh=new DxfSpatialIndex();fresh.loadFromDocument(s.document);assert.deepEqual([...s.spatialIndex.itemMap.keys()].sort(),[...fresh.itemMap.keys()].sort());
   for(let k=0;k<8;k++){
    const x=rand()*500-50,y=rand()*350-50,w={minX:x,minY:y,maxX:x+rand()*200,maxY:y+rand()*200};
    for(const find of ['searchWindow','searchCrossing'])assert.deepEqual(s.spatialIndex[find](w).sort(),fresh[find](w).sort(),find);
    assert.deepEqual(s.spatialIndex.searchPoint(x,y,6),fresh.searchPoint(x,y,6));
   }
  }
  s.clear();
 }
 assert.ok(seen.size>=30,'every kind of edit was done: '+[...seen].sort());assert.ok(refused<300);
});

test('the second worker and the page give the same drawing, history, copy and file',{timeout:120000},async()=>{
 const settings=createRuntimeSettings(),old=createRuntimeSettings();old.update({nativeCadLocalEditObjects:0,nativeCadColdDeleteWorkBudget:0});
 let spawned=0;const page=new CadDocumentSession({runtimeSettings:settings,transactionWorkerFactory:()=>{spawned++;return worker();}}),far=new CadDocumentSession({runtimeSettings:old,transactionWorkerFactory:worker}),source=mixedDrawing(60);
 page.loadDxf(source,'a.dxf');far.loadDxf(source,'a.dxf');far.document.id===page.document.id;const rand=random(21),first=bytes(page);
 const twin=id=>id&&id.replace(page.document.id,far.document.id),both=v=>typeof v==='string'?twin(v):Array.isArray(v)?v.map(both):v&&typeof v==='object'&&!(v instanceof Map)?Object.assign(Object.create(Object.getPrototypeOf(v)),Object.fromEntries(Object.entries(v).map(([k,x])=>[k,both(x)]))):v;
 try{
  for(let i=0;i<120;i++){
   const {name,command}=randomEdit(rand,page.document,C,DxfEntity);
   const go=(s,c)=>(c==='undo'?s.submitUndo():c==='redo'?s.submitRedo():s.submitCommand(c)).then(r=>[r?.changeSet?.added.length,r?.changeSet?.deleted.length],e=>e.message.replaceAll(s.document.id,''));
   const [a,b]=await Promise.all([go(page,command),go(far,both(command))]);
   assert.deepEqual(a,b,i+' '+name);assert.deepEqual(bytes(page),bytes(far),i+' '+name);
   assert.deepEqual([page.commandHistory.undoCount,page.commandHistory.redoCount,page.document.revision,page.isDirty()],[far.commandHistory.undoCount,far.commandHistory.redoCount,far.document.revision,far.isDirty()],i+' '+name);
  }
  assert.equal(spawned,0,'no edit went to the worker');assert.equal(page.getTransactionStatus().lastAcknowledgement.publication,'local-edit');
  const saved=await page.submitSave('a.dxf',{toFile:true});assert.equal(saved.execution,'local');assert.deepEqual(saved.bytes,(await far.submitSave('a.dxf',{toFile:true})).bytes);
  const again=new CadDocumentSession();again.loadDxf(saved.bytes);assert.equal(again.document.entities.length,page.document.entities.length);again.clear();
  // The recovery copy, as plain graph and as text, brings back the drawing with its history.
  const record=captureRecoveryRecord(page,'k'),packed={...record,checkpoint:structuredClone(drainCadSteps(packCheckpointSteps(record.checkpoint)))};
  assert.deepEqual(unpackCheckpoint(packed.checkpoint).nodes,record.checkpoint.nodes);
  for(const row of [structuredClone(await prepareDurableRecoveryRecord(record)),{...packed,checkpoint:unpackCheckpoint(packed.checkpoint)}]){
   const back=restoreRecoveryAuthority(row);assert.deepEqual(back.save().bytes,bytes(page));
   while(back.commandHistory.canUndo)back.undo(back.sourceRevision);
   const mirror=restoreRecoveryAuthority(structuredClone(record));while(mirror.commandHistory.canUndo)mirror.undo(mirror.sourceRevision);
   assert.deepEqual(back.save().bytes,mirror.save().bytes);
  }
  while(page.commandHistory.canUndo){await page.submitUndo();await far.submitUndo();}
  assert.deepEqual(bytes(page),bytes(far));assert.ok(first.length);
 }finally{page.clear();far.clear();}
});

test('the setting 0 sends every edit to the worker again',{timeout:30000},async()=>{
 const settings=createRuntimeSettings();settings.update({nativeCadLocalEditObjects:0,nativeCadColdDeleteWorkBudget:0});const s=new CadDocumentSession({runtimeSettings:settings,transactionWorkerFactory:worker});
 try{s.loadDxf(mixedDrawing(20));assert.equal((await s.submitCommand(line(0,0,9,9))).execution,'worker-lease');settings.update({nativeCadLocalEditObjects:1});await s.submitCommand(line(0,0,9,8));assert.equal(s.getTransactionStatus().lastAcknowledgement.publication,'local-edit');
  const two=s.document.entities.slice(0,2).map(e=>e.id);assert.equal((await s.submitCommand(new C.MoveEntitiesCommand(two,1,1,0))).execution,'worker-lease');}finally{s.clear();}
});

test('a new object never takes the name of one that is there',()=>{
 const s=new CadDocumentSession();s.loadDxf(mixedDrawing(10));s.executeCommand(line(0,900,100,900));const a=s.document.entities.at(-1);
 s.executeCommand(new C.DeleteEntitiesCommand([s.document.entities[0].id]));s.executeCommand(line(0,950,100,950));const b=s.document.entities.at(-1);
 assert.notEqual(a.id,b.id);assert.equal(s.renderModel.primitives.filter(p=>p.start?.y>=900).length,2);
 s.executeCommand(new C.DeleteEntitiesCommand([a.id]));assert.ok(s.getEntity(b.id)===b&&!s.document.entities.includes(a));s.clear();
});

const view=()=>({_meshGroup:new THREE.Group(),_labelGroup:new THREE.Group(),_meshIndex:new Map(),_compIndex:new Map(),_theme:'DraftLight',_labelsVisible:true,full:0,
 clear(){this.full++;this._cadLinePages?.clear();this._cadLinePages=null;this._cadPlanarPages?.clear(()=>{});this._cadPlanarPages=null;this._cadUnbatchedPrimitives=null;this._meshGroup.clear();this._meshIndex.clear();this._compIndex.clear();},
 renderCadModel:publishNativeCadScene,_disposeObjectTree(){},_syncCadOverlays(){},_applyControlsForProfile(){},updateGrid(){},renderNow(){},invalidatePresentation(){}});
/** Every line on screen by name with its real coordinates, and the rest in drawing order. */
function shown(v){
 const lines=[];
 for(const [id,e] of v._cadLinePages?.entries||[]){const a=e.page.mesh.geometry.getAttribute('position').array,n=e.page.vertices*3,at=e.slot*n,o=e.page.origin;lines.push([id,...Array.from(a.slice(at,at+n),(x,i)=>Math.round((x+[o.x,o.y,o.z][i%3])*1000)/1000+0)]);}
 const rest=[];for(const g of v._meshGroup.children)if(g!==v._cadLinePages?.root)for(const c of g.children)if(c.userData?.primitiveId)rest.push(c.userData.primitiveId);
 return {lines:lines.sort((a,b)=>a[0]<b[0]?-1:1),rest,picked:[...v._compIndex.keys()].sort()};
}
test('the screen after 200 random edits is the one of a full redraw, and nothing else was drawn anew',()=>{
 const s=new CadDocumentSession(),rand=random(31),v=view();let d='0\nSECTION\n2\nENTITIES\n';for(let i=0;i<1500;i++)d+=`0\nLINE\n5\n${(i+16).toString(16)}\n8\n0\n10\n${i%50*10}\n20\n${Math.floor(i/50)*10}\n11\n${i%50*10+8}\n21\n${Math.floor(i/50)*10+i%4}\n`;
 s.loadDxf(d+'0\nENDSEC\n0\nEOF\n');v.renderCadModel(s.renderModel,{autoFit:false});const pages=v._cadLinePages;assert.ok(pages);let publications=0;
 const kinds=new Set(['undo','undo2','redo','line','circle','arc','poly','del','delLine','move','moveLine','copy','rotate','mirror','array','trim','extend','break_','offset','fillet','color']);
 for(let i=0;i<200;i++){
  const {name,command}=randomEdit(rand,s.document,C,DxfEntity,{only:k=>kinds.has(k)}),before=s.document.revision;try{run(s,command);}catch{continue;}if(s.document.revision===before)continue;
  // Now and then two edits come before the screen is asked to follow.
  if(i%7===3)continue;
  v.renderCadModel(s.renderModel,{autoFit:false});publications++;
  if(i%9)continue;const w=view();w.renderCadModel(s.renderModel,{autoFit:false});const a=shown(v),b=shown(w),names=x=>[...x.lines.map(l=>l[0]),...x.rest].sort();
  assert.deepEqual(names(a),names(b),i+' '+name);const at=new Map(b.lines.map(l=>[l[0],l]));for(const l of a.lines)if(at.has(l[0]))assert.deepEqual(l,at.get(l[0]));
 }
 assert.ok(publications>120);assert.equal(v.full,1,'no full redraw');assert.ok(v._cadLinePages===pages,'the pages of the first drawing are still in use');
 v.clear();s.clear();
});

test('a fill or text under an older one, and more than 2,000 changes, get the full redraw',()=>{
 const s=new CadDocumentSession(),v=view(),model=(revision,primitives)=>({sourceDocument:{documentId:'d',revision},primitives});
 const fill=(id,x)=>({id,sourceEntityId:id,type:'hatch',layer:'0',isSolid:true,style:{color:255,visible:true},points:[{x,y:0,z:0},{x:x+9,y:0,z:0},{x,y:9,z:0}],boundaries:[{closed:true,points:[{x,y:0,z:0},{x:x+9,y:0,z:0},{x,y:9,z:0}]}]});
 const a=fill('a',0),b=fill('b',4),far=fill('far',100);v.renderCadModel(model(1,[a,b]),{autoFit:false});assert.equal(v.full,1);
 v.renderCadModel(model(2,[a,b,far]),{autoFit:false});assert.equal(v.full,1,'on top: only the new one is drawn');
 v.renderCadModel(model(3,[fill('a',1),b,far]),{autoFit:false});assert.equal(v.full,2,'under an older one: the order counts');
 const rows=n=>Array.from({length:3000},(_,i)=>({id:'l'+i,sourceEntityId:'l'+i,type:'line',layer:'0',start:{x:i,y:n,z:0},end:{x:i,y:n+5,z:0},points:[{x:i,y:n,z:0},{x:i,y:n+5,z:0}]}));
 v.renderCadModel(model(4,rows(0)),{autoFit:false});const full=v.full;v.renderCadModel(model(5,rows(1)),{autoFit:false});assert.equal(v.full,full+1);v.clear();s.clear();
});

test('a large drawing is copied for recovery in the pause after the edits, and at once when it is left',async()=>{
 let made=0;const stored=[],job=n=>({steps:function*(){for(let i=0;i<3;i++){yield {};}made++;return n;},done:x=>stored.push(x),failed:e=>{throw e;}}),wait=ms=>new Promise(r=>setTimeout(r,ms));
 let clock=0;const d=new DeferredRecovery({pause:20,limit:1000,now:()=>clock,page:null});
 d.request(job(1));d.request(job(2));assert.deepEqual(stored,[]);for(let i=0;i<500&&!stored.length;i++)await wait(10);await wait(30);assert.deepEqual(stored,[2],'one copy, of the last state');
 d.request(job(3));d.flush();assert.deepEqual(stored,[2,3]);await wait(40);assert.equal(made,2);
 d.request(job(4));clock=1001;d.request(job(5));assert.deepEqual(stored,[2,3,5],'steady work does not put the copy off for ever');
 d.request(job(6));d.cancel();await wait(40);assert.equal(stored.length,3);assert.equal(d.pending,false);
 // In the session: small drawings at once, large ones in the pause, and leaving a drawing keeps its copy.
 const copies=[],s=new CadDocumentSession({runtimeSettings:createRuntimeSettings()});s.recoveryJournal.factory={};s.recoveryJournal.enqueue=r=>copies.push(r);s.recoveryJournal.deferred.pause=60000;
 s.loadDxf(mixedDrawing(20));s.executeCommand(line(0,0,5,5));assert.equal(copies.length,1);
 s.loadDxf(mixedDrawing(1200));s.executeCommand(line(0,0,5,5));s.executeCommand(line(0,0,5,6));assert.equal(copies.length,1);const large=s.document.id;s.loadDxf(mixedDrawing(20));
 assert.equal(copies.length,2);assert.equal(copies[1].documentId,large);assert.equal(copies[1].revision,2);
 const from=copies.length;s.executeCommand(new C.CompositeCadCommand(Array.from({length:3000},(_,i)=>line(0,i,5,i)),'MANY'));assert.equal(copies.length,from,'objects drawn here count too');s.recoveryJournal.deferred.flush();assert.equal(copies.length,from+1);
 const packed=await prepareDurableRecoveryRecord(copies[1]);assert.ok(packed.checkpoint.packed);const back=restoreRecoveryAuthority({...packed,checkpoint:unpackCheckpoint(structuredClone(packed.checkpoint))});assert.equal(back.document.entities.length,1200+Math.ceil((1200-6)/8)+2);s.clear();
});
