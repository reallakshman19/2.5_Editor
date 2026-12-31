// Findings 10, 28, 29 of the 2D audit and the outlet macro: what a macro refuses, and what it says it did.
import test from 'node:test';
import assert from 'node:assert/strict';
import {newEngine} from './designer/models.mjs';
import {loadCatalogue} from './designer/catalogue.mjs';
import {executeMacroAsync,executeMacroScriptReportAsync} from '../macro/macro-engine.js';
import {appendRouteRecord} from '../editor/route-append-record.js';
import {turnsBack} from '../editor/turns-back.js';
import {createRecorder} from '../js/macros/recorder.js';
const {resolver}=await loadCatalogue(),P=' PIPELINE=L SIZE=200 SCHEDULE=40 RATING=150';
function open(){
 const engine=newEngine(),ctx={defaultOD:168.3,defaultMat:'CS',workingOrigin:{x:0,y:0,z:0},lastPoint:null,lastEntities:[],picked:[],getComponents:()=>engine.getDerivedComponents(),getDomain:()=>null,getRouteEngine:()=>engine,getCadCoordinator:()=>null,getCatalogueResolver:()=>resolver,select(ids){this.picked=ids;},fit(){}};ctx.getSelection=()=>ctx.picked;
 return {engine,ctx,model:()=>engine.getState().model,undo:()=>engine.getState().history.undoStack.length,run:line=>executeMacroAsync(line,ctx),said:async line=>{const r=await executeMacroAsync(line,ctx);return [r.message,...(r.lines||[])].join(' ');}};
}
test('a pipe with a size, schedule, class or place that does not exist is refused, and nothing is drawn',async()=>{
 for(const [line,why] of [
  ['0,0,0 1000,0,0 SIZE=137',/137 is not a pipe size.*DN 125 and DN 150.*OD= and WALL=/],['0,0,0 1000,0,0 SIZE=-5',/-5 is not a pipe size/],
  ['0,0,0 1000,0,0 SIZE=200 SCHEDULE=999',/no schedule 999 for DN 200.*Choose one of.*40/],['0,0,0 1000,0,0 SIZE=200 SCHEDULE=40 RATING=175',/no class 175.*150, 300/],
  ['0,0,0 1e12,0,0'+P,/10,000 km away/],['0,0,0 1000,0,0 400,0,0'+P,/straight back on itself at 1000,0,0/],['0,0,0 1000,0,0 SIZE=8" SCHEDULE=40',/inches as NPS=8/]
 ]){const o=open();await assert.rejects(()=>o.run('POLYLINE '+line),why,line);assert.equal(o.model().routes.length,0,line);}
});
test('sizes in inches, named schedules and a special pipe with its own diameter and wall are taken',async()=>{
 for(const [line,size] of [['NPS=8 SCHEDULE=STD','200'],['NPS=1-1/2 SCHEDULE=XS CLASS=CL300','40'],['SIZE=DN150 SCHEDULE=40','150'],['SIZE=137 OD=137 WALL=5','137']]){const o=open();await o.run('POLYLINE 0,0,0 1000,0,0 '+line);assert.equal(String(o.model().routes[0].spec.size).replace(/^DN/,''),size,line);}
});
test('drawing on by hand may not go back along the same pipe, a sharp turn may',()=>{
 const route={id:'r',spec:{size:'150'},nodes:[{id:'a',x:0,y:0,z:0},{id:'b',x:1000,y:0,z:0}],segments:[{id:'s',from:'a',to:'b',kind:'PIPE'}]},to=to=>appendRouteRecord(route,{payload:{to}}).route;
 assert.throws(()=>to({x:200,y:0,z:0}),/straight back/);assert.equal(to({x:200,y:50,z:0}).segments.length,2);assert.equal(turnsBack({x:0,y:0,z:0},{x:1,y:0,z:0},{x:2,y:0,z:0}),false);
});
test('AUTO_BEND puts an elbow in every corner as one step, and says so',async()=>{
 const o=open();await o.run('POLYLINE 0,0,0 3000,0,0 3000,3000,0 6000,3000,0 6000,3000,2000'+P);const was=o.undo();
 assert.match(await o.said('AUTO_BEND'),/^3 corners: Placed a 90° elbow/);assert.equal(o.undo(),was+1);
 const elbows=()=>o.engine.getDerivedComponents().filter(c=>/ELBOW|BEND/.test(c.type)).length;assert.equal(elbows(),3);
 assert.match(await o.said('AUTO_BEND'),/Every corner has its elbow/);assert.equal(elbows(),3);
});
test('a part on top of another names the one that is there',async()=>{
 const o=open();await o.run('POLYLINE 0,0,0 3000,0,0 3000,3000,0'+P);await o.run('AUTO_BEND');await o.run('PLACE VALVE 1500,0,0');
 await assert.rejects(()=>o.run('PLACE VALVE 1500,0,0'),/is already .*[Gg]ate valve/);await assert.rejects(()=>o.run('PLACE VALVE 3000,0,0'),/is already .*elbow/);await assert.rejects(()=>o.run('PLACE VALVE 1500,900,0'),/no pipe at/);
});
test('PLACE OLET puts a catalogue outlet on the pipe, and a pipe from its open end is joined to it',async()=>{
 const o=open();await o.run('POLYLINE 0,0,0 3000,0,0'+P);assert.match(await o.said('PLACE OLET 700,0,0 BRANCH=50 DIRECTION=UP'),/^Weldolet DN 50 .* open end is at 700,0,147\.7/);
 assert.match(await o.said('PLACE OLET 400,0,0 BRANCH=25 TYPE=SOCKOLET CLASS=3000 DIRECTION=0,1,0'),/^Sockolet DN 25 3000/);
 await assert.rejects(()=>o.run('PLACE OLET 1500,0,0 BRANCH=57 DIRECTION=UP'),/no weldolet DN 57.*It has DN/);await assert.rejects(()=>o.run('PLACE OLET 1500,0,0 BRANCH=25 DIRECTION=1,1,0'),/square on its pipe/);await assert.rejects(()=>o.run('PLACE OLET 1500,0,0 BRANCH=25 TYPE=SOCKOLET DIRECTION=UP'),/CLASS= one of 3000/);
 const r=o.model().routes[0],let1=r.engineering.find(e=>e.type==='OLET'),end=r.nodes.find(n=>n.id===let1.ports.runOut);
 assert.match(await o.said(`POLYLINE ${end.x},${end.y},${end.z} ${end.x},${end.y},${end.z+800} SIZE=50 SCHEDULE=40 RATING=150`),/joined to L weldolet/);assert.equal(o.model().connections.length,1);
});
test('a script that joins pipes and places parts is one step to undo',async()=>{
 const o=open(),r=await executeMacroScriptReportAsync(['POLYLINE 0,0,0 3000,0,0 3000,3000,0'+P,'AUTO_BEND','POLYLINE 0,0,0 -3000,0,0 SIZE=200 SCHEDULE=40 RATING=150','PLACE VALVE 1500,0,0'].join('\n'),o.ctx);
 assert.equal(r.ok,true);assert.equal(o.model().connections.length,1);assert.equal(o.undo(),1);
});
test('the recorder writes an outlet as PLACE OLET, and the line makes the same outlet again',async()=>{
 const pipe='POLYLINE 0,0,0 3000,0,0 "SIZE=200" SCHEDULE=40 RATING=150 PIPELINE=L',o=open();await o.run(pipe);
 const rec=createRecorder({engine:()=>o.engine,cad:()=>null,terminal:()=>null,components:o.ctx.getComponents});rec.start();
 await o.run('PLACE OLET 700,0,0 BRANCH=50 DIRECTION=UP');await o.run('PLACE OLET 400,0,0 BRANCH=25 TYPE=SOCKOLET CLASS=3000 DIRECTION=0,1,0');
 const text=rec.stop();assert.deepEqual(rec.missing,[]);assert.match(text,/^PLACE OLET 700,0,0 TYPE=WELDOLET BRANCH=50 .*DIRECTION=0,0,1\nPLACE OLET 400,0,0 TYPE=SOCKOLET BRANCH=25 .*DIRECTION=0,1,0$/);
 const again=open(),r=await executeMacroScriptReportAsync(pipe+'\n'+text,again.ctx,{stopOnError:true});assert.ok(r.ok,JSON.stringify(r.results.filter(x=>!x.ok).map(x=>x.error.message)));
 const outlets=x=>x.model().routes[0].engineering.filter(e=>e.type==='OLET').map(e=>{const n=x.model().routes[0].nodes.find(n=>n.id===e.ports.runOut);return [e.size,n.x,n.y,n.z].map(v=>typeof v==='number'?Math.round(v*10)/10:v);});assert.equal(outlets(o).length,2);assert.deepEqual(outlets(again),outlets(o));
 await assert.rejects(()=>again.run('POLYLINE 0,5000,0 1000,5000,0 SIZE=8" SCHEDULE=40'),/inches as NPS=8/);
});
