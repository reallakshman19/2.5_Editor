// The macro of every Smart 2D Model tool, without a browser: the model must be what the same case wants on the screen,
// Undo must bring back what was there and Redo the result. The cases are those of tests/site/smart-2d-tools-browser.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {CASES,SAME} from './site/smart-2d-tools-cases.mjs';
import {compare,modelState} from './site/smart-2d-tools-state.mjs';
import {newEngine} from './designer/models.mjs';
import {loadCatalogue} from './designer/catalogue.mjs';
import {executeMacroAsync,executeMacro} from '../macro/macro-engine.js';
import {serializeEngineeringExport} from '../formats/engineering/export-snapshot.js';
const {resolver}=await loadCatalogue();
const PIPING=['PIPE','ELBOW','TEE','REDUCER','VALVE','FLANGE','GASKET','SUPPORT'];
/** The files made from a model have the same pipe length and the same parts as the model itself. */
function exportsAgree(model,state){
 const pcf=serializeEngineeringExport('pcf',{model}).text;let mm=0;
 for(const block of pcf.split(/\n(?=\S)/))if(/^PIPE\s*$/m.test(block.split('\n')[0])){const [a,b]=[...block.matchAll(/^\s+END-POINT\s+(\S+)\s+(\S+)\s+(\S+)/gm)].map(m=>m.slice(1,4).map(Number));mm+=Math.hypot(...a.map((v,i)=>v-b[i]));}
 assert.ok(Math.abs(mm-state.pipeMm)<.1,'PCF has '+mm+' mm of pipe, the model '+state.pipeMm);
 const uxml=serializeEngineeringExport('uxml',{model}).text,components=uxml.slice(uxml.indexOf('<Components>'),uxml.indexOf('</Components>'));
 for(const t of PIPING)assert.equal(components.split('&quot;normalizedType&quot;:&quot;'+t+'&quot;').length-1,state.count(t),t+' in the UXML');
 assert.match(serializeEngineeringExport('dxf',{model}).text,/ENTITIES[\s\S]*EOF/);
}
function open(setup={}){
 const engine=newEngine(),model={routes:[],components:[],guides:[],...(typeof setup==='function'?setup():structuredClone(setup))};engine.replaceProject({model,selection:{ids:[]}});
 const ctx={defaultOD:168.3,defaultMat:'CS',workingOrigin:{x:0,y:0,z:0},lastPoint:null,lastEntities:[],picked:[],getComponents:()=>engine.getDerivedComponents(),getDomain:()=>null,getRouteEngine:()=>engine,getCadCoordinator:()=>null,getCatalogueResolver:()=>resolver,getSelection(){return this.picked;},select(ids){this.picked=ids;},fit(){}};ctx.getSelection=()=>ctx.picked;
 return {engine,ctx,state:()=>modelState({parts:engine.getDerivedComponents(),model:engine.getState().model})};
}
for(const c of CASES.filter(c=>c.macro))test('macro '+c.tool+': '+c.name,async()=>{
 const {engine,ctx,state}=open(c.setup),before=state();let said='';
 for(const line of c.macro){const r=await executeMacroAsync(line,ctx);said+=[r?.message,...(r?.lines||[])].join(' ')+' ';}
 const after=state();if(typeof c.want==='function')c.want(after,{tol:.02,before});else compare(c.want===SAME?before.list:c.want,after.list,.02,'the model');
 if(c.macroSays)assert.match(said,c.macroSays);if(c.macroPicked)assert.equal(ctx.picked.length,c.macroPicked,'picked parts');
 exportsAgree(engine.getState().model,after);
 const steps=c.macroSteps??c.steps??1;if(steps){
  for(let i=0;i<steps;i++)await executeMacroAsync('UNDO',ctx);compare(before.list,state().list,.01,'after UNDO');
  for(let i=0;i<steps;i++)await executeMacroAsync('REDO',ctx);compare(after.list,state().list,.01,'after REDO');
 }
 engine.dispose?.();
});
const pipe={routes:[{id:'L-1',spec:{pipeline:'L-1',size:'150',schedule:'40',rating:'150',odMm:168.3,wallThicknessMm:7.11},nodes:[{id:'A',x:0,y:0,z:0},{id:'B',x:6000,y:0,z:0}],segments:[{id:'S',from:'A',to:'B',kind:'PIPE'}]}]};
test('a macro that cannot be right changes nothing and says why',async()=>{
 for(const [line,why] of [
  ['PLACE VALVE SEGMENT=S STATION=5990',/STATION must be between/],['PLACE VALVE TYPE=NOPE SEGMENT=S STATION=2000',/not offered here/],['PLACE VALVE SEGMENT=NONE STATION=1',/no pipe NONE/],['PLACE TEE BRANCH=100 SEGMENT=S STATION=3000',/where the branch goes/],
  ['PLACE VALVE 100,900,0',/no pipe at/],['STEEL BEAM 0,0,0 1000,0,0 SECTION=UB_254x146x31',/grade/],['STEEL BEAM 0,0,0 1000,0,0 SECTION=NOPE GRADE=S355',/not in the catalogue/],['CHANGE S SIZE=151',/not in the catalogue/],['CHANGE S',/Usage/],
  ['MOVE_PART NOPE 1,0,0',/no part NOPE/],['MOVE_PART S',/Usage/],['ROTATE_PART S 90 AXIS=Q',/AXIS/],['WALL 0,0,0 1000,0,0 MATERIAL=Cheese',/Choose one of/],['GUIDE_EDIT G-9 EXPLODE',/no guide G-9/],['POLYGON 0,0 100,0',/SIDES/],['MTEXT 0,0,0 "Note"',/HEIGHT/],['SWAP S TYPE=BALL',/not in the catalogue/],
 ]){const {engine,ctx}=open(pipe),was=engine.getState().model;await assert.rejects(()=>executeMacroAsync(line,ctx),why,line);assert.equal(engine.getState().model,was,line);engine.dispose?.();}
});
test('a command works on what is picked, and on a point of a pipe',async()=>{
 const {ctx,state}=open(pipe);ctx.picked=['route:L-1:seg:S'];await executeMacroAsync('MOVE_PART 0,500,0',ctx);assert.equal(state().model.routes[0].nodes[0].y,500);
 await executeMacroAsync('PLACE VALVE 2000,500,0 ENDS=RTJ',ctx).catch(e=>assert.match(e.message,/not offered|catalogue/));await executeMacroAsync('PLACE SUPPORT 1000,500,0 TYPE=REST NAME=PS-7',ctx);assert.equal(state().count('SUPPORT'),1);
});
test('deleting a valve with HEAL=YES closes the pipe',async()=>{
 const {ctx,state}=open(CASES.find(c=>c.tool==='swap').setup);await executeMacroAsync('DELETE_PART V-1:VALVE ROUTE=L-1 HEAL=YES',ctx);const s=state();assert.equal(s.count('VALVE'),0);assert.ok(Math.abs(s.pipeMm-6000)<.01,String(s.pipeMm));
});
test('deleting a valve with HEAL=NO leaves the place open',async()=>{
 const {ctx,state}=open(CASES.find(c=>c.tool==='swap').setup);await executeMacroAsync('DELETE_PART V-1:VALVE ROUTE=L-1 HEAL=NO',ctx);const s=state();assert.equal(s.count('VALVE'),0);assert.ok(Math.abs(s.pipeMm-(6000-447.6))<.5,String(s.pipeMm));
});
test('without the terminal the new commands say so',()=>{const {ctx}=open(pipe);assert.throws(()=>executeMacro('PLACE VALVE SEGMENT=S STATION=2000',ctx),/macro terminal/);});
