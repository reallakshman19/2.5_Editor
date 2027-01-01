// What a click gives in Smart 2D Model: round lengths, notes that know what they are at, one press to delete,
// and a buying list that says which elbows are still to be placed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {CadSnapController} from '../js/renderer/cad-snap-controller.js';
import {roundAlong,roundPoint} from '../js/renderer/easy-length.js';
import {projectDimensionGuides} from '../core/engineering/associative-dimension.js';
import {closedGuideAt,dimensionAxis,dimensionReference,radiusPoint} from '../core/engineering/note-geometry.js';
import {createGuideAnnotation,transformGuideAnnotation} from '../geometry/engineering-guide-annotation.js';
import {exactGuideFromDerived} from '../geometry/engineering-guide-exchange.js';
import {createClosedPlanarGuide,sampleClosedPlanarGuide} from '../geometry/engineering-planar-guide.js';
import {createPlanarConicGuide,sampleConicGuide} from '../geometry/engineering-conic-guide.js';
import {createRouteEngine} from '../editor/route-engine.js';
import {createCommand,CommandTypes} from '../editor/command-types.js';
import {buyingList} from '../core/engineering/buying-list.js';
import {modelLines} from '../js/macros/from-model.js';
const p=(x,y,z=0)=>({x,y,z}),spec={size:'150',odMm:168.3,wallThicknessMm:7.11,schedule:'40'};
const box=(id,a,b)=>{const planar=createClosedPlanarGuide('RECTANGLE',[a,b]);return {id,type:'RECTANGLE',planar,points:sampleClosedPlanarGuide(planar)};};
test('a clicked length is round, in line or not, and what was found on a part stays exact',()=>{
 assert.deepEqual(roundPoint(p(0,0),p(4006.4,0),20),p(4000,0));assert.deepEqual(roundPoint(p(13.7,5),p(4006.4,2998),20),p(4013.7,3005),'the distance is round, whatever the start is');assert.deepEqual(roundPoint(null,p(1003,-7,600),10),p(1000,-10,600));
 const along=roundAlong(p(0,0),p(3003,3003),10);assert.ok(Math.abs(along.x-along.y)<1e-9);assert.ok(Math.abs(Math.hypot(along.x,along.y)-4250)<1e-6,'45 degrees stay 45 degrees');
 const s=new CadSnapController({renderer:{_isCadMode:false,_camera:{}},shellApi:{}});s.snapEnabled=false;s.calculateWorldTolerance=()=>70;
 assert.equal(s.easyStep(p(0,0)),20);assert.deepEqual(s.resolveSnap(p(4006.4,12),p(0,0),{straight:true,round:true}).point,p(4000,0));assert.deepEqual(s.resolveSnap(p(4006.4,12),p(0,0),{}).point,p(4006.4,12),'only for the tools that ask for it');
});
test('a linear dimension goes along X or Y by the place of its line, and keeps it',()=>{
 assert.equal(dimensionAxis(p(0,0),p(4000,2000),p(2000,3000)),'X');assert.equal(dimensionAxis(p(0,0),p(4000,2000),p(5000,1000)),'Y');assert.equal(dimensionAxis(p(0,0),p(0,2000),p(10,9000)),'Y');
 const points=[p(0,0),p(4000,2000),p(5000,1000)],a=createGuideAnnotation('DIM_LINEAR',points,{height:100,axis:'Y'});assert.equal(a.text,'2000 mm');assert.deepEqual(a.labelPoint,p(5000,1000));
 assert.equal(transformGuideAnnotation(a,q=>p(q.x+10,q.y)).text,'2000 mm');assert.equal(exactGuideFromDerived({guideCoordinateUnit:'MM',guideBasisVersion:1,guideAnnotation:a}).annotation.text,'2000 mm');
 assert.ok(!('axis' in createGuideAnnotation('DIM_LINEAR',points,{height:100})),'a file of before reads and writes the same');
});
test('a dimension between two ends of a pipe belongs to them and follows',async()=>{
 const engine=createRouteEngine({});engine.execute({type:'ROUTE_POLYLINE_CREATE',payload:{routeId:'R1',points:[p(0,0,600),p(6000,0,600)],spec}});
 const model=engine.getState().model,ref=dimensionReference(model,[p(0,0,600),p(6000,0,600)],p(3000,800,600),'X');assert.equal(ref.offsetMm,800);
 assert.equal(dimensionReference(model,[p(0,0,600),p(5990,0,600)],p(3000,800,600)),null,'not an end of a part');
 await engine.executeAsync(createCommand(CommandTypes.GUIDE_ASSOCIATE,{id:'D1',association:{version:1,mode:'LINEAR',plane:'XY',unit:'mm',labelOffsetMm:0,heightMm:100,...ref}}));
 const before={...model,guides:[]},after=engine.getState().model,[g]=projectDimensionGuides(after.routes,after.components,after.guides);assert.equal(g.annotation.text,'6000 mm');assert.ok(g.annotation.segments.some(([a,b])=>a.y===800&&b.y===800),'on the side of the click');
 assert.deepEqual(modelLines(createCommand(CommandTypes.GUIDE_ASSOCIATE,{id:'D1',association:{plane:'XY'}}),before,after,()=>[]).lines,['DIM_ALIGNED 0,0,600 6000,0,600 0,800,600 HEIGHT=100']);
});
test('a click inside fills the smallest closed shape around it',()=>{
 const conic=createPlanarConicGuide('CIRCLE',[p(1000,1000),p(1400,1000)],{plane:'XY'}),guides=[box('big',p(0,0),p(4000,3000)),{id:'round',type:'CIRCLE',conic,points:sampleConicGuide(conic)},{id:'open',path:{kind:'LINE',definition:[p(0,0),p(1,1)]}}];
 assert.equal(closedGuideAt(guides,p(3000,2000)).guide.id,'big');const round=closedGuideAt(guides,p(1100,1100));assert.equal(round.guide.id,'round');assert.equal(closedGuideAt(guides,p(9000,0)),null);
 assert.equal(createGuideAnnotation('HATCH',closedGuideAt(guides,p(3000,2000)).points).value,12e6);assert.ok(Math.abs(createGuideAnnotation('HATCH',round.points).value-Math.PI*400**2)<2000);
 const at=radiusPoint(conic,p(1000,5000));assert.ok(Math.hypot(at.x-1000,at.y-1400)<1e-9);
});
test('the buying list marks an elbow that is not placed yet, and keeps it',()=>{
 const engine=createRouteEngine({});engine.execute({type:'ROUTE_POLYLINE_CREATE',payload:{routeId:'R1',points:[p(0,0),p(2500,0),p(2500,2000)],spec}});
 const row=buyingList(engine.getDerivedComponents()).rows.find(r=>/^Elbow/.test(r.cells[2]));assert.equal(row.cells[2],'Elbow 90°, not placed yet');assert.equal(row.cells[6],1);assert.equal(row.cells[8],'not stated');
});

test('a dimension between two ends of a pipe shows its value on screen, also after the pipe moved',async()=>{
 const {RouteGroupReconciler}=await import('../js/renderer/route-group-reconciler.js'),{createRouteEngine}=await import('../editor/route-engine.js'),p=(x,y)=>({x,y,z:0});
 const e=createRouteEngine({}),seen=new RouteGroupReconciler();seen.reset({});
 e.execute({type:'ROUTE_POLYLINE_CREATE',payload:{routeId:'R1',points:[p(0,0),p(6000,0)],spec:{size:'150',odMm:168.3}}});
 const refs=e.getState().model.routes[0].nodes.map(n=>({kind:'ROUTE_NODE',routeId:'R1',ownerId:n.id}));
 e.execute({type:'GUIDE_ASSOCIATE',payload:{id:'D1',association:{version:1,mode:'LINEAR',plane:'XY',unit:'mm',labelOffsetMm:0,heightMm:100,offsetMm:800,refs}}});
 const shown=list=>list.find(c=>c.geometry?.annotation)?.geometry.annotation.text;
 assert.equal(shown(seen.diff(e.getState().model).added),'6000 mm');
 const model=structuredClone(e.getState().model);model.routes[0].nodes[1].x=7000;
 assert.equal(shown(seen.diff({...e.getState().model,routes:model.routes}).updated),'7000 mm');
});
