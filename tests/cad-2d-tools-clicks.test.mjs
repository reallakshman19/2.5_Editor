import test from 'node:test';
import {dimensionLabel} from '../geometry/cad/dimension-measure.js';
import assert from 'node:assert/strict';
import {createCadDocumentSession} from '../js/ui/cad/cad-document-session.js';
import {CadModifyController} from '../js/renderer/cad-modify-controller.js';
import {CadDraftController} from '../js/renderer/cad-draft-controller.js';
import {CadAnnotateController} from '../js/renderer/cad-annotate-controller.js';
import {CadInsertController} from '../js/renderer/cad-insert-controller.js';
import {CadSnapController} from '../js/renderer/cad-snap-controller.js';
import {CadCommandBar} from '../js/ui/cad/cad-command-bar.js';
import {CadSnapMode,CadSnapService} from '../core/geometry/cad-snaps.js';
import {stepBack} from '../js/ui/cad/cad-step-back.js';
import {executeMacroAsync} from '../macro/macro-engine.js';

/** A window of 1000 x 800 px on a drawing where one pixel is one unit, with the middle at 0,0. */
function page(...lines){
 const session=createCadDocumentSession();session.createBlankDocument('t.dxf');
 const rect={left:0,top:0,width:1000,height:800},camera={isOrthographicCamera:true,top:400,bottom:-400,left:-500,right:500,zoom:1};
 const renderer={_camera:camera,pickPlane:(x,y,z=0)=>({x:x*500,y:y*400,z}),pick:()=>null,renderCadModel(m){this._lastCadModel=m;},setSnapGlyph(){},clearSnapGlyph(){}};
 const container={style:{},clientHeight:800,clientWidth:1000,getBoundingClientRect:()=>rect,addEventListener(){},removeEventListener(){}},snapController=new CadSnapController({renderer});
 const said=[],options={container,renderer,cadSession:session,snapController,standaloneKeyEvents:false,onPromptChange:t=>said.push(t),emit(){}};
 const modify=new CadModifyController(options),draft=new CadDraftController(options),annotate=new CadAnnotateController(options),insert=new CadInsertController(options);
 for(const c of [modify,modify.transformController,modify.breakJoinController,modify.routingModifyController,modify.utilityController])if(c)c.snapController=snapController;
 const coord={session,hasDocument:()=>true,draftController:draft,modifyController:modify,annotateController:annotate,insertController:insert,undo(){const r=session.undo();renderer.renderCadModel(r?.renderModel);return r;},redo:()=>session.redo(),getSnapController:()=>snapController,isAnyToolActive:()=>true};
 for(const [k,p] of [['Ortho','ortho'],['Snap','snap'],['Polar','polar']])coord['set'+k+'Enabled']=on=>{snapController[p+'Enabled']=on;return on;};
 const bar=new CadCommandBar({coordinator:coord,setViewerStatus:t=>said.push(t)}),ctx={getCadCoordinator:()=>coord,renderer};
 const ev=(x,y,more={})=>({clientX:500+x,clientY:400-y,button:0,target:null,preventDefault(){},stopPropagation(){},...more});
 const macro=(line)=>executeMacroAsync(line,ctx),ids=()=>session.document.entities.filter(e=>!e.state?.deleted).map(e=>e.id);
 const read=()=>session.document.entities.filter(e=>!e.state?.deleted).map(e=>{const g=e.geometry,r=n=>Math.round(n*1e4)/1e4+0;return e.type==='LINE'?['LINE',g.start.x,g.start.y,g.end.x,g.end.y].map(v=>typeof v==='number'?r(v):v).join(' '):e.type==='LWPOLYLINE'?['PL'+(g.closed?'*':''),...g.vertices.map(v=>r(v.x)+','+r(v.y)+(v.bulge?'~':''))].join(' '):e.type;});
 return {session,renderer,modify,draft,annotate,insert,snapController,coord,bar,said,macro,ids,read,ev,click:(x,y)=>modify.handlePointerClick(ev(x,y)),draw:(x,y)=>draft._onPointerDown(ev(x,y)),over:(x,y)=>draft._onPointerMove(ev(x,y)),
  async start(){for(const l of lines)await macro(l);renderer.renderCadModel(session.renderModel);return this;}};
}
const twoCuts=['LINE 0,0 400,0','LINE 100,-100 100,100','LINE 300,-100 300,100'],cross=['LINE 0,0 400,0','LINE 100,-100 100,200'];

test('Trim and Offset go by the click, not by the crossing or line that object snap finds next to it',async()=>{
 let p=await page(...twoCuts).start();assert.ok(p.snapController.resolveSnap({x:296,y:0,z:0}).isObjectSnap);
 p.modify.activateTool('TRIM');p.click(296,0);assert.deepEqual(p.read().sort(),['LINE 0 0 100 0','LINE 100 -100 100 100','LINE 300 -100 300 100','LINE 300 0 400 0']);
 p=await page('LINE 0,0 400,0').start();p.modify.activateTool('OFFSET');p.modify.setParam('offsetDistance',50);p.click(120,0);p.click(200,-4);
 assert.deepEqual(p.read(),['LINE 0 0 400 0','LINE 0 -50 400 -50']);
});
test('Fillet and Chamfer keep the clicked arms, work on one polyline, and by macro give the same',async()=>{
 for(const [tool,param,macro,want] of [['FILLET','filletRadius','R',['LINE 0 0 80 0','LINE 100 -100 100 -20','ARC']],['CHAMFER','chamferDist1','D',['LINE 0 0 80 0','LINE 100 -100 100 -20','LINE 80 0 100 -20']]]){
  const p=await page(...cross).start(),m=await page(...cross).start();p.modify.activateTool(tool);p.modify.setParam(param,20);if(tool==='CHAMFER')p.modify.setParam('chamferDist2',20);p.click(30,0);p.click(100,-60);
  assert.deepEqual(p.read(),want);await m.macro(`${tool} ${m.ids().join(' ')} ${macro}=20 PICK1=30,0 PICK2=100,-60`);assert.deepEqual(m.read(),want);
  const q=await page('PLINE 0,0 400,0 400,200').start();q.modify.activateTool(tool);q.modify.setParam(param,50);if(tool==='CHAMFER')q.modify.setParam('chamferDist2',50);q.click(200,0);q.click(400,100);
  assert.deepEqual(q.read(),[tool==='FILLET'?'PL 0,0 350,0~ 400,50 400,200':'PL 0,0 350,0 400,50 400,200']);
 }
});
test('A click beside an object is not a click on it, and each tool says what it needs',async()=>{
 const p=await page('LINE 0,0 400,0').start();p.modify.activateTool('DELETE');p.click(100,40);assert.equal(p.read().length,1);assert.match(p.said.at(-1),/No object here/);
 p.click(100,3);assert.equal(p.read().length,0);
 const q=await page('LINE 0,0 400,0','LINE 0,100 400,100','CIRCLE 200,-200 R=50').start(),steps=q.session.commandHistory.undoCount;
 q.modify.activateTool('TRIM');q.click(100,0);assert.match(q.said.at(-1),/Nothing crosses/);
 q.modify.activateTool('EXTEND');q.click(390,0);assert.match(q.said.at(-1),/Nothing lies ahead/);
 q.modify.activateTool('FILLET');q.click(200,-150);assert.match(q.said.at(-1),/lines and polylines/);q.click(100,0);q.click(110,0);assert.match(q.said.at(-1),/same line/);
 assert.equal(q.session.commandHistory.undoCount,steps);
 assert.match((await q.macro(`TRIM ${q.ids()[0]} ${q.ids()[1]} 100,0`)).message,/Nothing crosses/);
});
test('At a crossing the object nearest to the pointer is meant',async()=>{
 const p=await page(...cross).start();p.renderer.pick=()=>({comp:{id:p.ids()[1]}});p.modify.activateTool('DELETE');p.click(108,1);assert.deepEqual(p.read(),['LINE 100 -100 100 200']);
});
test('A double click ends a polyline without a second point there, and a point is never stored twice',async()=>{
 const p=await page().start();p.draft.activateTool('polyline');p.draw(0,0);p.draw(200,0);p.draw(200,200);p.draw(202,201);p.draft._onDblClick(p.ev(202,201));assert.deepEqual(p.read(),['PL 0,0 200,0 200,200']);
 p.draft.activateTool('line');p.draw(-200,0);p.draw(-200,0);assert.equal(p.read().length,1);p.draw(-100,0);assert.equal(p.read()[1],'LINE -200 0 -100 0');
});
test('U and Ctrl+Z take back the last point and leave the tool at work',async()=>{
 const p=await page().start();p.draft.activateTool('line');for(const [x,y] of [[0,0],[100,0],[100,50]])p.bar.submit(`${x},${y}`);
 assert.equal(p.read().length,2);p.bar.submit('U');assert.deepEqual(p.read(),['LINE 0 0 100 0']);p.bar.submit('200,50');assert.deepEqual(p.read(),['LINE 0 0 100 0','LINE 100 0 200 50']);
 stepBack(p.coord);stepBack(p.coord);assert.equal(p.read().length,0);assert.equal(p.draft.chainPoints.length,1);stepBack(p.coord);assert.equal(p.draft.anchorPoint,null);assert.equal(p.draft.activeTool,'line');
 p.draft.activateTool('polyline');for(const s of ['0,0','100,0','100,50','U','200,50'])p.bar.submit(s);p.bar.submit('');assert.deepEqual(p.read(),['PL 0,0 100,0 200,50']);
 p.draft.deactivateTool();stepBack(p.coord);assert.equal(p.read().length,0);
 p.annotate.activateTool('DIM_LINEAR');p.bar.submit('0,0');p.bar.submit('50,0');p.bar.submit('U');assert.equal(p.annotate.points.length,1);
});
test('A typed length goes towards the cursor; with Ortho along the nearer axis',async()=>{
 const p=await page().start();p.draft.activateTool('line');p.bar.submit('0,0');p.over(0,300);p.bar.submit('50');assert.deepEqual(p.read(),['LINE 0 0 0 50']);
 p.snapController.orthoEnabled=true;p.over(-300,90);p.bar.submit('30');assert.equal(p.read()[1],'LINE 0 50 -30 50');
 p.draft.deactivateTool();p.snapController.orthoEnabled=false;const q=await page().start();q.draft.activateTool('line');q.bar.submit('0,0');q.bar.submit('50');assert.deepEqual(q.read(),['LINE 0 0 50 0'],'with no cursor it goes along X');
});
test('A symbol stays where it is placed, unless that is on a line',async()=>{
 const p=await page('LINE 0,0 400,0').start();
 assert.deepEqual(p.insert.computeAlignment({x:200,y:80,z:0},14).point,{x:200,y:80,z:0});assert.equal(p.insert.computeAlignment({x:200,y:9,z:0},14).point.y,0);
 await p.macro('VALVE 200,80');assert.equal(p.session.document.entities.at(-1).geometry.insertionPoint.y,80);
});
test('Hatch fills the smallest outline around the click, and nothing for a click outside',async()=>{
 const p=await page('REC -300,-300 300,300','REC -100,-100 100,100').start();p.annotate.activateTool('HATCH');
 assert.equal(p.annotate._findNearbyBoundary({x:10,y:10}).id,p.ids()[1]);assert.equal(p.annotate._findNearbyBoundary({x:200,y:200}).id,p.ids()[0]);assert.equal(p.annotate._findNearbyBoundary({x:200,y:-340}),null);
});
test('Macros give what the tools give: dimensions, true hatch edges, several objects, layers, alike and the aids',async()=>{
 const p=await page('CIRCLE 0,0 R=50','CIRCLE 200,0 R=50','LINE 0,100 200,100').start(),[c,,l]=p.ids(),last=()=>p.session.document.entities.at(-1);
 await p.macro('DIM_LINEAR 0,0 300,2000 1500,1000');assert.equal(last().geometry.rotation,90);assert.equal(dimensionLabel(last(),p.session.document),'2000 mm');
 await p.macro('HATCH '+c);assert.equal(last().geometry.boundaries[0].edges[0].type,2);
 await p.macro(`ROTATE ${c},${l} 90 0,0`);assert.ok(p.read().includes('LINE -100 0 -100 200'));
 assert.match((await p.macro('LAYERS')).message,/Layers: 1/);await p.macro('SELECTSIMILAR '+c);assert.equal(p.session.selectionManager.getIds().length,2);
 assert.match((await p.macro('ORTHO ON')).message,/Ortho on/);assert.equal(p.snapController.orthoEnabled,true);await assert.rejects(p.macro('ORTHO MAYBE'),/ON or OFF/);
 const q=await page('LINE 0,0 100,0','LINE 100,0 200,0','LINE 200,0 300,0').start();await q.macro('OCR_CONVERT');assert.deepEqual(q.read(),['LINE 0 0 300 0']);
});
test('Object snap only looks for crossings between objects within reach',()=>{
 const service=new CadSnapService(),entities=[];for(let i=0;i<400;i++)entities.push({id:'e'+i,type:'LINE',geometry:{start:{x:-500,y:i*2-400,z:0},end:{x:500,y:i*2-400.5+i%3,z:0}}});
 entities.push({id:'v',type:'LINE',geometry:{start:{x:3,y:-500,z:0},end:{x:3,y:500,z:0}}});
 const near=service.calculateNearestPoint.bind(service);let looked=0;service.calculateNearestPoint=(...a)=>{looked++;return near(...a);};
 const at=performance.now(),hit=service.snap({cursorPoint:{x:2,y:-400,z:0},entities,activeModes:[CadSnapMode.INT],tolerance:3});
 assert.equal(hit.mode,CadSnapMode.INT);assert.ok(Math.abs(hit.point.x-3)<1e-6);assert.equal(looked>=401,true);assert.ok(performance.now()-at<60,'too slow for one mouse move');
});
