// Recording and replaying in the model without a page: what the recorder writes makes the same model again.
import test from 'node:test';import assert from 'node:assert/strict';
import {createRouteEngine} from '../../editor/route-engine.js';
import {createCommand} from '../../editor/command-types.js';
import {executeMacroScriptReportAsync,listMacroCommands,lintMacroScript} from '../../macro/macro-engine.js';
import {createRecorder} from '../../js/macros/recorder.js';
import {step} from '../../js/macros/live.js';
import {askFor,fill,fromClick,openValues,questions} from '../../js/macros/template.js';
import {USAGE,complete,findPicked,setLine} from '../../js/macros/words.js';
const context=(engine,more={})=>{let picked=[];return {getRouteEngine:()=>engine,getComponents:()=>[...engine.getInlineComponents(),...engine.getDerivedComponents()],getSelection:()=>picked,select:ids=>{picked=ids;},workingOrigin:{x:0,y:0,z:0},defaultOD:168.3,defaultMat:'CS',...more};};
const play=async(script,ctx)=>{const r=await executeMacroScriptReportAsync(script,ctx,{stopOnError:true});assert.ok(r.ok,r.results.filter(x=>!x.ok).map(x=>x.command+': '+x.error.message).join('\n'));return r;};
const pipes=e=>e.getRoutes().map(r=>[r.spec.pipelineRef||r.spec.pipeline||'',r.spec.size,...r.nodes.map(n=>[n.x,n.y,n.z].map(Math.round).join())]);

test('a recorded pipe, wall and guide come out the same in an empty model',async()=>{
 const e=createRouteEngine(),ctx=context(e),rec=createRecorder({engine:()=>e,cad:()=>null,terminal:()=>null,components:ctx.getComponents});rec.start();
 const send=(...c)=>e.executePrepared(c.map(([t,p])=>createCommand(t,p)));
 await send(['ROUTE_START',{routeId:'r1',x:0,y:0,z:0,spec:{size:'100',schedule:'40',rating:'150',pipelineRef:'CW-101'}}],['ROUTE_SEGMENT_ADD',{routeId:'r1',to:{x:4000,y:0,z:0}}]);
 await send(['ROUTE_SEGMENT_ADD',{routeId:'r1',to:{x:4000,y:3000,z:0}}]);assert.equal(rec.steps,1,'points of one pipe are one step');
 await e.executeAsync(createCommand('GUIDE_CREATE',{id:'g1',guideType:'CIRCLE',points:[{x:0,y:500,z:0},{x:200,y:500,z:0}],options:{}}));
 await e.undoAsync();assert.equal(rec.steps,1,'what is undone is not recorded');await e.redoAsync();
 const text=rec.stop();assert.match(text,/^POLYLINE START=0,0,0 X4000 Y3000 SIZE=100 SCHEDULE=40 CLASS=150 PIPELINE=CW-101\nCIRCLE 0,500,0 200,500,0$/);
 const again=createRouteEngine();await play(text,context(again));assert.deepEqual(pipes(again),pipes(e));assert.equal(again.getState().model.guides.length,1);
});
test('a change without words is named, and a tool can name its own step',async()=>{
 const e=createRouteEngine(),ctx=context(e);await play('POLYLINE START=0,0,0 X4000 SIZE=100',ctx);const rec=createRecorder({engine:()=>e,cad:()=>null,terminal:()=>null,components:ctx.getComponents});rec.start();const r=e.getRoutes()[0],pipe=ctx.getComponents().find(c=>c.type==='PIPE');
 const end=step('SET "Pipe length" 5000',[pipe.id]);await e.executePrepared([createCommand('ROUTE_NODE_MOVE',{routeId:r.id,nodeId:r.nodes[1].id,dx:1000,dy:0,dz:0})]);end();
 await e.executePrepared([createCommand('ROUTE_NODE_MOVE',{routeId:r.id,nodeId:r.nodes[1].id,dx:1000,dy:0,dz:0})]);assert.equal(rec.missing.length,1);
 assert.match(rec.stop(),/^PICK PIPE 2000,0,0\nSET "Pipe length" 5000\n; Not recorded: route node move/);
});
test('a deleted valve closes the pipe on replay, or leaves the gap, as it did when it was recorded',async()=>{
 for(const heal of [true,false]){
  const start=async()=>{const e=createRouteEngine();await e.executePrepared([createCommand('ROUTE_POLYLINE_CREATE',{routeId:'r1',points:[{x:0,y:0,z:0},{x:4000,y:0,z:0}],spec:{size:'100'}})]);
   await e.executePrepared([createCommand('INSERT_PIPE_ATTACHMENT',{routeId:'r1',segmentId:e.getRoutes()[0].segments[0].id,id:'v1',component:'VALVE',stationMm:2000,length:400})]);return e;};
  const e=await start(),ctx=context(e),rec=createRecorder({engine:()=>e,cad:()=>null,terminal:()=>null,components:ctx.getComponents});assert.equal(e.getRoutes()[0].segments.length,2);rec.start();
  await e.executePrepared([createCommand('DELETE_PIPE_ATTACHMENT',{routeId:'r1',id:'v1',heal})]);const text=rec.stop();assert.match(text,heal?/DELETE_PART$/:/DELETE_PART HEAL=NO$/);
  const again=await start();await play(text,context(again));assert.equal(again.getRoutes()[0].segments.length,heal?1:2);assert.equal(e.getRoutes()[0].segments.length,heal?1:2);
 }
});
test('PICK finds a part by kind and place, never the nearest one',async()=>{
 const e=createRouteEngine(),ctx=context(e);await play('POLYLINE START=0,0,0 X4000 SIZE=100\nPOLYLINE START=0,1000,0 X4000 SIZE=100',ctx);
 await play('PICK PIPE 2000,1000,0\nMOVE_PART @0,500,0',ctx);assert.deepEqual(pipes(e).map(p=>p[2]),['0,0,0','0,1500,0']);
 assert.throws(()=>findPicked(['PIPE','2000,900,0'],ctx.getComponents()),/no pipe at 2000,900,0\. The nearest one is 600 away/);
 await play('PICK PIPE 2000,0,0\nSET "Component Material" A106-B',ctx);assert.equal(e.getRoutes()[0].segments[0].properties?.material,'A106-B');
 const two=await executeMacroScriptReportAsync('PICK PIPE 2000,0,0\nSET Material A106-B',ctx);assert.match(two.results.at(-1).error.message,/can mean “Line Material” or “Component Material”/);
 const bad=await executeMacroScriptReportAsync('PICK PIPE 2000,0,0\nSET Colour red',ctx);assert.match(bad.results.at(-1).error.message,/no property “Colour”/);
});
test('questions, points beside a click, and answers',()=>{
 const text='POLYLINE START=0,0,0 X3000 Y-1500 SIZE=100 ; {not asked}\nPLACE VALVE 1500,0,0 TYPE=GATE\nMOVE_PART @100,0,0',open=openValues(text);assert.deepEqual(open.map(o=>o.label),['Length','Length 2','Size','Type']);
 const asked=askFor(text,{[open[0].id]:'Length','SIZE=100':'Pipe size'}),{script}=fromClick(asked,'Start');assert.deepEqual(questions(script),[{name:'Start',kind:'point',first:''},{name:'Length',kind:'value',first:'3000'},{name:'Pipe size',kind:'value',first:'100'}]);
 assert.equal(fill(script,{Start:{x:10,y:20,z:5},Length:'4000','Pipe size':150}).replaceAll('"',''),'POLYLINE START=10,20,5 X4000 Y-1500 SIZE=150 ; {not asked}\nPLACE VALVE 1510,20,5 TYPE=GATE\nMOVE_PART @100,0,0');
 assert.throws(()=>fill(script,{Start:{x:0,y:0,z:0},Length:'4;DELETE','Pipe size':1}),/may not hold/);assert.throws(()=>fill(script,{}),/has no value/);assert.equal(fill('PICK {What:parts}',{What:['a','b']}),'PICK ID=a,b');
});
test('the help knows every command that exists',()=>{
 const names=listMacroCommands();for(const n of Object.keys(USAGE))assert.ok(names.includes(n),n);assert.equal(complete('pla',{names}).items[0].label,'PLACE');assert.deepEqual(complete('PLACE VALVE 0,0,0 DIRECTION=U').items.map(i=>i.text),['DIRECTION=UP ']);assert.ok(!complete('TRIM',{mode:'m'}).items.some(i=>i.label==='TRIM'));
 assert.equal(setLine({label:'Support tag'},{value:'PS 1',text:'PS 1'}),'SET "Support tag" "PS 1"');assert.ok(lintMacroScript('PICK PIPE 0,0,0\nSET Size 1',{mode:'cad'}).ok);
});
