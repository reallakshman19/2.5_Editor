import test from 'node:test';
import assert from 'node:assert/strict';
import {DxfEntity} from '../formats/dxf/model/dxf-entity.js';
import {createCadDocumentSession} from '../js/ui/cad/cad-document-session.js';
import {AddEntityCommand,BreakEntityCommand,ChamferCommand,ExtendEntitiesCommand,FilletCommand,TrimEntitiesCommand} from '../core/commands/cad/index.js';
import {encodeCommand,decodeCommand} from '../runtime/cad/session-command-codec.js';

const B90=Math.tan(Math.PI/8),pt=(x,y)=>({x,y}),round=n=>Math.round(n*1e6)/1e6+0;
/** A drawing with these objects; run() sends the command the way the page does and proves Undo, Redo and Save. */
function drawing(...rows){
 const session=createCadDocumentSession();session.createBlankDocument('t.dxf');
 const ids=rows.map(([type,geometry])=>session.executeCommand(new AddEntityCommand(new DxfEntity({type,layerId:'0',geometry}))).changeSet.added[0].entityId);
 const read=(document=session.document)=>document.entities.map(e=>{const g=e.geometry;return e.type==='LINE'?['LINE',g.start.x,g.start.y,g.end.x,g.end.y].map(x=>typeof x==='number'?round(x):x):e.type==='LWPOLYLINE'?['PL',g.closed?1:0,...g.vertices.flatMap(v=>[round(v.x),round(v.y),round(v.bulge||0)])]:[e.type,round(g.center.x),round(g.center.y),round(g.radius),...(e.type==='ARC'?[round(g.startAngle),round(g.endAngle)]:[])];}).sort((a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:1);
 const same=(a,b)=>assert.deepEqual(a,b);
 return {session,ids,read,run(command){
  const before=read(),out=session.executeCommand(decodeCommand(structuredClone(encodeCommand(command)))),after=read();
  if(out.changeSet.hasChanges())for(let i=0;i<2;i++){session.undo();same(read(),before);session.redo();same(read(),after);}
  const copy=createCadDocumentSession();copy.loadDxf(session.saveDxf('x.dxf').bytes,'x.dxf');same(read(copy.document),read());
  return out.changeSet;
 }};
}
const line=(x1,y1,x2,y2)=>['LINE',{start:{x:x1,y:y1,z:0},end:{x:x2,y:y2,z:0}}],poly=(closed,...v)=>['LWPOLYLINE',{closed,vertices:v.map(([x,y,bulge=0])=>({x,y,bulge}))}],circle=(x,y,radius)=>['CIRCLE',{center:{x,y,z:0},radius}],arc=(x,y,radius,startAngle,endAngle)=>['ARC',{center:{x,y,z:0},radius,startAngle,endAngle}];
const L=(...n)=>['LINE',...n],PL=(closed,...v)=>['PL',closed?1:0,...v.flatMap(([x,y,b=0])=>[x,y,round(b)])];

test('Trim cuts a short end off a very long line, and sees two crossings that are close together',()=>{
 let d=drawing(line(0,0,100000,0),line(9,-5,9,5));d.run(new TrimEntitiesCommand({entityId:d.ids[0],cuttingEdgeIds:[d.ids[1]],clickPoint:pt(4,0)}));
 assert.deepEqual(d.read()[1],L(9,0,100000,0));
 d=drawing(line(0,0,100000,0),line(50000,-5,50000,5),line(50008,-5,50008,5));d.run(new TrimEntitiesCommand({entityId:d.ids[0],cuttingEdgeIds:d.ids.slice(1),clickPoint:pt(50004,0)}));
 assert.deepEqual(d.read().filter(e=>e[2]===0&&e[4]===0),[L(0,0,50000,0),L(50008,0,100000,0)]);
});
test('Trim on an open polyline: the end, the middle, and inside a round corner',()=>{
 let d=drawing(poly(false,[0,0],[400,0],[400,200]),line(200,-50,200,50));d.run(new TrimEntitiesCommand({entityId:d.ids[0],cuttingEdgeIds:[d.ids[1]],clickPoint:pt(300,0)}));
 assert.deepEqual(d.read()[1],PL(false,[0,0],[200,0]));
 d=drawing(poly(false,[0,0],[400,0],[400,200]),line(200,-50,200,50),line(300,100,500,100));d.run(new TrimEntitiesCommand({entityId:d.ids[0],cuttingEdgeIds:d.ids.slice(1),clickPoint:pt(400,20)}));
 assert.deepEqual(d.read().slice(2),[PL(false,[0,0],[200,0]),PL(false,[400,100],[400,200])]);
 // A half circle from 0,0 to 100,0 through 50,-50, cut at its lowest point.
 d=drawing(poly(false,[0,0,1],[100,0]),line(50,-100,50,0));d.run(new TrimEntitiesCommand({entityId:d.ids[0],cuttingEdgeIds:[d.ids[1]],clickPoint:pt(90,-30)}));
 assert.deepEqual(d.read()[1],PL(false,[0,0,B90],[50,-50]));
});
test('Trim on a closed outline needs two crossings and leaves one open outline',()=>{
 let d=drawing(poly(true,[0,0],[400,0],[400,200],[0,200]),line(200,-50,200,250));d.run(new TrimEntitiesCommand({entityId:d.ids[0],cuttingEdgeIds:[d.ids[1]],clickPoint:pt(400,60)}));
 assert.deepEqual(d.read()[1],PL(false,[200,200],[0,200],[0,0],[200,0]));
 d=drawing(poly(true,[0,0],[400,0],[400,200],[0,200]),line(200,-50,200,250));d.run(new TrimEntitiesCommand({entityId:d.ids[0],cuttingEdgeIds:[d.ids[1]],clickPoint:pt(0,60)}));
 assert.deepEqual(d.read()[1],PL(false,[200,0],[400,0],[400,200],[200,200]));
 d=drawing(poly(true,[0,0],[400,0],[400,200],[0,200]),line(200,-50,200,50));
 assert.throws(()=>d.run(new TrimEntitiesCommand({entityId:d.ids[0],cuttingEdgeIds:[d.ids[1]],clickPoint:pt(300,0)})),/two places/);
});
test('Trim changes nothing when nothing crosses, and adds no Undo step',()=>{
 const d=drawing(line(0,0,400,0),line(0,100,400,100)),n=d.session.commandHistory.undoCount;assert.equal(d.run(new TrimEntitiesCommand({entityId:d.ids[0],cuttingEdgeIds:[d.ids[1]],clickPoint:pt(100,0)})).hasChanges(),false);assert.equal(d.session.commandHistory.undoCount,n);
});
test('Extend reaches the first boundary with either end of a polyline, a round end and an arc',()=>{
 let d=drawing(poly(false,[0,100],[0,0],[200,0]),line(400,-100,400,100),line(300,-100,300,100));d.run(new ExtendEntitiesCommand({entityId:d.ids[0],boundaryEdgeIds:d.ids.slice(1),pickPoint:pt(180,0)}));
 assert.deepEqual(d.read()[2],PL(false,[0,100],[0,0],[300,0]));
 d=drawing(poly(false,[0,100],[0,0],[200,0]),line(-50,150,50,150));d.run(new ExtendEntitiesCommand({entityId:d.ids[0],boundaryEdgeIds:[d.ids[1]],pickPoint:pt(0,90)}));
 assert.deepEqual(d.read()[1],PL(false,[0,150],[0,0],[200,0]));
 // A quarter round end that runs on to the axis.
 d=drawing(poly(false,[-100,0],[0,0,B90],[50,50]),line(-50,50,20,50));d.run(new ExtendEntitiesCommand({entityId:d.ids[0],boundaryEdgeIds:[d.ids[1]],pickPoint:pt(50,48)}));
 const v=d.read().find(e=>e[0]==='PL');assert.deepEqual(v.slice(8),[-50,50,0]);assert.equal(v[7],round(Math.tan(270/4*Math.PI/180)));
 d=drawing(arc(0,0,100,0,90),line(-200,0,-50,0));d.run(new ExtendEntitiesCommand({entityId:d.ids[0],boundaryEdgeIds:[d.ids[1]],pickPoint:pt(5,100)}));assert.deepEqual(d.read()[0],['ARC',0,0,100,0,180]);
 d=drawing(arc(0,0,100,0,90),line(-200,0,-50,0));d.run(new ExtendEntitiesCommand({entityId:d.ids[0],boundaryEdgeIds:[d.ids[1]],pickPoint:pt(100,5)}));assert.deepEqual(d.read()[0],['ARC',0,0,100,180,90]);
 d=drawing(poly(true,[0,0],[1,0],[1,1]),line(5,0,5,9));assert.throws(()=>d.run(new ExtendEntitiesCommand({entityId:d.ids[0],boundaryEdgeIds:[d.ids[1]],pickPoint:pt(1,0)})),/no end/);
});
test('Fillet and Chamfer keep the picked arms of a crossing; without picks the longer ones',()=>{
 const cross=()=>drawing(line(0,0,400,0),line(100,-100,100,200));
 let d=cross();d.run(new FilletCommand({entity1Id:d.ids[0],entity2Id:d.ids[1],radius:20,pick1:pt(30,0),pick2:pt(100,-60)}));
 assert.deepEqual(d.read(),[['ARC',80,-20,20,0,90],L(0,0,80,0),L(100,-100,100,-20)]);
 d=cross();d.run(new FilletCommand({entity1Id:d.ids[0],entity2Id:d.ids[1],radius:20}));
 assert.deepEqual(d.read(),[['ARC',120,20,20,180,270],L(100,20,100,200),L(120,0,400,0)]);
 d=cross();d.run(new ChamferCommand({entity1Id:d.ids[0],entity2Id:d.ids[1],dist1:20,dist2:30,pick1:pt(30,0),pick2:pt(100,-60)}));
 assert.deepEqual(d.read(),[L(0,0,80,0),L(100,-100,100,-30),L(80,0,100,-30)]);
 d=cross();d.run(new FilletCommand({entity1Id:d.ids[0],entity2Id:d.ids[1],radius:0,pick1:pt(30,0),pick2:pt(100,60)}));
 assert.deepEqual(d.read(),[L(0,0,100,0),L(100,0,100,200)]);
});
test('Fillet and Chamfer on two sides of one polyline, in either order, also where it closes',()=>{
 for(const [a,b] of [[pt(200,0),pt(400,100)],[pt(400,100),pt(200,0)]]){
  const d=drawing(poly(false,[0,0],[400,0],[400,200]));d.run(new FilletCommand({entity1Id:d.ids[0],entity2Id:d.ids[0],radius:50,pick1:a,pick2:b}));
  assert.deepEqual(d.read(),[PL(false,[0,0],[350,0,B90],[400,50],[400,200])]);
  // The same corner again with another radius, then without one.
  d.run(new FilletCommand({entity1Id:d.ids[0],entity2Id:d.ids[0],radius:100,pick1:a,pick2:pt(a.x===400?200:400,a.x===400?0:150)}));
  assert.deepEqual(d.read(),[PL(false,[0,0],[300,0,B90],[400,100],[400,200])]);
  d.run(new FilletCommand({entity1Id:d.ids[0],entity2Id:d.ids[0],radius:0,pick1:pt(200,0),pick2:pt(400,150)}));
  assert.deepEqual(d.read(),[PL(false,[0,0],[400,0],[400,200])]);
 }
 let d=drawing(poly(true,[0,0],[400,0],[400,200],[0,200]));d.run(new ChamferCommand({entity1Id:d.ids[0],entity2Id:d.ids[0],dist1:50,dist2:20,pick1:pt(0,100),pick2:pt(200,0)}));
 assert.deepEqual(d.read(),[PL(true,[0,50],[20,0],[400,0],[400,200],[0,200])]);
 assert.throws(()=>d.run(new FilletCommand({entity1Id:d.ids[0],entity2Id:d.ids[0],radius:5,pick1:pt(200,0),pick2:pt(200,200)})),/do not meet/);
 assert.throws(()=>d.run(new FilletCommand({entity1Id:d.ids[0],entity2Id:d.ids[0],radius:500,pick1:pt(200,0),pick2:pt(400,100)})),/smaller radius/);
});
test('A line and the end of a polyline become one outline',()=>{
 let d=drawing(poly(false,[0,200],[0,0],[300,0]),line(400,50,400,300));d.run(new FilletCommand({entity1Id:d.ids[1],entity2Id:d.ids[0],radius:50,pick1:pt(400,200),pick2:pt(250,0)}));
 assert.deepEqual(d.read(),[PL(false,[400,300],[400,50,-B90],[350,0],[0,0],[0,200])]);
 d=drawing(poly(false,[0,0],[100,0]),poly(false,[200,300],[200,50]));d.run(new FilletCommand({entity1Id:d.ids[0],entity2Id:d.ids[1],radius:0,pick1:pt(80,0),pick2:pt(200,60)}));
 assert.deepEqual(d.read(),[PL(false,[0,0],[200,0],[200,300])]);
});
test('Break keeps the widths and the round corners of a polyline',()=>{
 const d=drawing(['LWPOLYLINE',{closed:false,vertices:[{x:0,y:0,bulge:0,startWidth:0,endWidth:10},{x:100,y:0,bulge:1,startWidth:10,endWidth:10},{x:200,y:0,bulge:0}]}]);
 d.run(new BreakEntityCommand({entityId:d.ids[0],point1:pt(50,0)}));const [a,b]=d.session.document.entities.map(e=>e.geometry.vertices);
 assert.deepEqual([a[0].startWidth,a[0].endWidth],[0,5]);assert.deepEqual([b[0].startWidth,b[0].endWidth],[5,10]);assert.equal(b[1].bulge,1);assert.equal(b[1].startWidth,10);
});
