// The complete piping job of the audit, drawn by macro: line L-101 DN 200 with a riser, two elbows, a gate valve, a reducing
// tee, end flanges and two supports; line L-102 DN 150 from the tee branch with a check valve and a reducer to DN 100.
// What it must measure and weigh is worked out by hand in hand-list.mjs, not here.
import {newEngine} from '../designer/models.mjs';
import {loadCatalogue} from '../designer/catalogue.mjs';
import {executeMacroAsync} from '../../macro/macro-engine.js';
import {EngineeringInventory} from '../../core/engineering/inventory.js';
import {captureSolidContactSnapshot} from '../../js/renderer/engineering-solid-snapshot.js';
import {buildMesh} from '../../domains/piping/geometry-builder.js';
import {captureEditorSelectionToIsoScene} from '../../js/popups/iso/iso-scene-ingest.js';

export async function openJob(){
 const {resolver,library}=await loadCatalogue(),engine=newEngine();engine.replaceProject({model:{routes:[],components:[],guides:[]},selection:{ids:[]}});
 const ctx={defaultOD:168.3,defaultMat:'CS',workingOrigin:{x:0,y:0,z:0},lastPoint:null,lastEntities:[],picked:[],getComponents:()=>engine.getDerivedComponents(),getDomain:()=>null,getRouteEngine:()=>engine,getCadCoordinator:()=>null,getCatalogueResolver:()=>resolver,select(ids){this.picked=ids;},fit(){},getSelection(){return this.picked;}};
 const run=async line=>{const r=await executeMacroAsync(line,ctx);return [r?.message,...(r?.lines||[])].filter(Boolean).join(' ');},model=()=>engine.getState().model;
 return {engine,library,resolver,model,run};
}
/** `record` gives the pipe its catalogue record, as the pipe tool does; a pipe drawn by macro alone has only size and schedule. */
export async function buildCompleteJob({shift=[0,0,0],lines=['L-101','L-102'],record=true}={}){
 const job=await openJob(),{run,model,engine,library}=job,at=(x,y,z)=>[x+shift[0],y+shift[1],z+shift[2]].join();
 await run(`POLYLINE ${at(0,0,0)} ${at(8000,0,0)} ${at(8000,0,3000)} ${at(8000,6000,3000)} PIPELINE=${lines[0]} SIZE=200 SCHEDULE=40 RATING=150`);
 const pipe=(routeId,size)=>record&&engine.executeNetwork({type:'applyCataloguePipe',routeId,segmentId:model().routes.find(r=>r.id===routeId).segments[0].id,row:library.rows('PIPE').find(r=>r.size===size&&r.schedule==='40'),scope:'LINE'});
 const A=model().routes[0].id;await pipe(A,'200');
 for(const line of ['AUTO_BEND','AUTO_BEND',`PLACE VALVE ${at(2500,0,0)}`,`PLACE TEE ${at(5000,0,0)} BRANCH=150 DIRECTION=0,1,0`,`PLACE FLANGE ${at(0,0,0)} TYPE=END`,`PLACE FLANGE ${at(8000,6000,3000)} TYPE=END`,`PLACE SUPPORT ${at(1000,0,0)} TYPE=REST NAME=PS-1`,`PLACE SUPPORT ${at(8000,3000,3000)} TYPE=GUIDE NAME=PS-2`])await run(`${line} ROUTE=${A}`);
 const tee=model().routes[0].engineering.find(e=>e.type==='TEE'),branch=model().routes[0].nodes.find(n=>n.id===tee.ports.branch);
 await run(`POLYLINE ${branch.x},${branch.y},${branch.z} ${at(5000,6000,0)} PIPELINE=${lines[1]} SIZE=150 SCHEDULE=40 RATING=150`);
 const B=model().routes.at(-1).id;await pipe(B,'150');
 for(const line of [`PLACE REDUCER ${at(5000,3000,0)} BRANCH=100`,`PLACE VALVE TYPE=SWING_CHECK ${at(5000,1500,0)}`,`PLACE FLANGE ${at(5000,6000,0)} TYPE=END`])await run(`${line} ROUTE=${B}`);
 return {...job,A,B,branch};
}
export const inventoryRows=model=>{const inv=new EngineeringInventory();for(const r of model.routes)inv.updateRoute(r);inv.updateInline(model.components||[]);return [...inv.occurrences()];};
/** The scene that ISO Studio gets from the editor, with the real solids. */
export async function isoSceneOf({engine,model},title='JOB'){
 const components=engine.getDerivedComponents();
 const snapshot=await captureSolidContactSnapshot(components,{name:'piping',buildMesh},null,{engineeringModel:model(),asShown:true});
 return captureEditorSelectionToIsoScene({components,snapshot,occurrences:inventoryRows(model()),selectionIds:[],title});
}
