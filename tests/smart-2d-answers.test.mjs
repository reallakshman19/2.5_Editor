// What the tools of Smart 2D Model answer: a straight line stays straight, the box at the cursor asks for the right
// value, and Undo says what it took back.
import test from 'node:test';
import assert from 'node:assert/strict';
import {nearAxis,CadSnapController} from '../js/renderer/cad-snap-controller.js';
import {compose,fieldsOf,readTools} from '../js/cursor/spec.js';
import {createHistorySteps} from '../js/ui/history-shortcuts.js';
import {parseTypedStep} from '../hud/hud-typed-point.js';
import {createWorkspaceOverlayRegistry} from '../js/ui/workspace-overlay-lifecycle.js';
import {guideOutline} from '../js/renderer/hud-preview-builder.js';
const p=(x,y,z=0)=>({x,y,z}),hud=s=>({getState:()=>s}),guide=(type,pts,to,o={})=>readTools({hud:hud({mode:type==='circle'?'circle-draw':type==='arc'?'arc-draw':'planar-guide',guideType:type.toUpperCase(),draftPoints:pts,currentPreviewPoint:to,...o})});
test('a point that is nearly in line with the last one is in line with it',()=>{
 assert.deepEqual(nearAxis(p(8000,0),p(7990,3999),50),p(8000,3999));assert.deepEqual(nearAxis(p(0,0,5),p(900,3,5.2),50),p(900,0,5));
 assert.equal(nearAxis(p(0,0),p(1000,60),100),null,'further off than one in twenty stays as it is');assert.equal(nearAxis(p(0,0),p(9000,80),50),null,'further off than the snap reaches');assert.equal(nearAxis(p(0,0),p(900,0),50),null);
 const s=new CadSnapController({renderer:{_isCadMode:false,_camera:{}},shellApi:{}});s.snapEnabled=false;const at=o=>s.resolveSnap(p(7990,3999),p(8000,0),{tolerance:50,...o});
 assert.deepEqual(at({straight:true}).point,p(8000,3999));assert.deepEqual(at({}).point,p(7990,3999),'only the tools that ask for it');
});
test('a typed length follows the line that is shown, so 4000 upwards is 4000 upwards',()=>{
 const shown=nearAxis(p(8000,0),p(7990,2000),50);assert.deepEqual(parseTypedStep('4000',p(8000,0),{toward:shown}).point,p(8000,4000));
});
test('each shape asks for its own values',()=>{
 const c=guide('circle',[p(0,0)],p(300,0));assert.equal(c.kind,'radius');assert.equal(c.prompt,'Radius');assert.deepEqual(fieldsOf(c).map(f=>f.live),['300','600']);
 const a=guide('arc',[p(0,0),p(1000,0)],p(0,500));assert.equal(a.prompt,'End of the arc');assert.deepEqual(fieldsOf(a).map(f=>[f.label,f.live]),[['Direction','90']]);assert.equal(compose(a,{v:'180'}).text,'-1000,0,0');
 assert.equal(guide('arc',[],p(1,1)).prompt,'Centre of the arc');assert.equal(guide('arc',[p(0,0)],p(1,1)).prompt,'Start of the arc');
 const e=guide('ellipse',[p(0,0),p(2000,0)],p(500,-700));assert.deepEqual(fieldsOf(e).map(f=>[f.label,f.live]),[['Half width','700']],'measured across the first axis');assert.equal(compose(e,{r:'1000'}).text,'0,1000,0');assert.equal(compose(e,{r:'0'}).key,'r');
 const side=guide('ellipse',[p(0,0),p(2000,0)],p(1,1),{guidePlane:'XZ'});assert.deepEqual(fieldsOf(side),[]);
});
test('a tool that finds the pipe itself asks for no coordinates',()=>{
 const own=cursor=>readTools({hud:hud({mode:'planar-guide',pathOwner:{tool:'valve',cursor},draftPoints:[],currentPreviewPoint:p(5,6)})});
 assert.equal(own(()=>null),null);assert.equal(own(undefined),null);const o=own(()=>({prompt:'Place of the valve'}));assert.equal(o.prompt,'Place of the valve');assert.deepEqual(fieldsOf(o).map(f=>f.live),['5','6']);
 const box=readTools({hud:hud({mode:'planar-guide',pathOwner:{tool:'slab',cursor:l=>({prompt:'Opposite corner',kind:l.length?'size':'point'})},draftPoints:[p(0,0)],currentPreviewPoint:p(4000,3000)})});assert.deepEqual(fieldsOf(box).map(f=>[f.label,f.live]),[['Width','4000'],['Height','3000']]);
});
test('Undo and Redo say what they did, and when nothing is left',async()=>{
 const said=[],state={history:{undoStack:[],redoStack:[]}},engine={getState:()=>state,undoAsync:async()=>state.history.redoStack.push(state.history.undoStack.pop()),redoAsync:async()=>state.history.undoStack.push(state.history.redoStack.pop())};
 const steps=createHistorySteps({engine:()=>engine,status:(t,tone)=>{said.push(t);steps.heard(t);assert.ok(tone);}});
 await steps.step('undo');state.history.undoStack.push({id:'a',command:{type:'AUTO_BEND'}},{id:'b',command:{type:'NETWORK_TRANSACTION',payload:{type:'x'}}});steps.heard('Gate valve placed on pipe 1 · Ctrl+Z undoes it');
 await steps.step('undo');await steps.step('undo');await steps.step('redo');await steps.step('redo');await steps.step('redo');
 assert.deepEqual(said,['Nothing left to undo','Undone: Gate valve placed on pipe 1','Undone: elbow','Done again: elbow','Done again: Gate valve placed on pipe 1','Nothing to redo']);
});
test('Esc closes the window that was opened last, and nothing that is not a window',()=>{
 const r=createWorkspaceOverlayRegistry(),shut=[],open=new Set(['a','b','rail']),add=(name,tagName)=>r.register('viewer',{tagName,name},{isOpen:()=>open.has(name),close:()=>{open.delete(name);shut.push(name);},contains:()=>false});
 add('a','DIALOG');add('b','DIALOG');add('rail','NAV');assert.ok(r.closeLast('viewer'));assert.ok(r.closeLast('viewer'));assert.equal(r.closeLast('viewer'),false);assert.deepEqual(shut,['b','a']);assert.equal(r.closeLast('threeEdit'),false);
});
test('a guide shape is shown while it is drawn',()=>{
 const box=guideOutline('RECTANGLE',[p(0,0)],p(4,3));assert.deepEqual(box,[p(0,0),p(4,0),p(4,3),p(0,3),p(0,0)]);assert.equal(guideOutline('POLYGON',[p(0,0)],p(5,0)).length,7);assert.deepEqual(guideOutline('LINE',[p(1,1)],p(5,0)),[p(1,1),p(5,0)]);
 const e=guideOutline('ELLIPSE',[p(0,0),p(20,0)],p(3,-7));assert.ok(Math.abs(Math.max(...e.map(q=>q.y))-7)<.05&&Math.abs(Math.max(...e.map(q=>q.x))-20)<1e-9);assert.deepEqual(guideOutline('RECTANGLE',[p(1,9,2)],p(4,9,8),{plane:'XZ'})[2],p(4,9,8));assert.deepEqual(guideOutline('ELLIPSE',[],p(1,1)),[]);
});
