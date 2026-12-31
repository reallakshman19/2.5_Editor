// The figures on an isometric against lengths worked out by hand (audit finding 1).
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCompleteJob,isoSceneOf,openJob} from './job/complete-job.mjs';
import {ISO,SUPPORTS} from './job/hand-list.mjs';
import {buildDimensionChains,closeString} from '../js/popups/iso/iso-dimension-chains.js';
import {omittedText,placeDimensions} from '../js/popups/iso/iso-dimension-layout.js';
import {buildActiveSheetSvg} from '../js/popups/iso/iso-layout-export.js';
import {createInitialIsoState} from '../js/popups/iso/iso-studio-app.js';
import {parseDxfTextToScene} from '../js/popups/iso/iso-scene-ingest.js';
import {serializeEngineeringExport} from '../formats/engineering/export-snapshot.js';

const LINE=(id='L')=>` PIPELINE=${id} SIZE=200 SCHEDULE=40 RATING=150`;
async function draw(...lines){const job=await openJob();for(const l of lines){const id=job.model().routes[0]?.id;await job.run(l.replaceAll('$R',id));}return {job,scene:await isoSceneOf(job)};}
const only=chains=>{assert.equal(chains.length,1,JSON.stringify(chains.map(c=>c.overallMm)));return chains[0];};
export function stateFor(scene,overrides={}){
 const state=createInitialIsoState();for(const l of scene.lines)state.lineVisible[l]=true;for(const c of scene.comps){state.compVisible[c]=true;state.compColors[c]='#2e7dc7';}
 state.sheets=[{id:'s',title:'S',subtitle:'',focusLine:'ALL',includeIds:null,overrides,panX:0,panY:0,zoomMul:1,labelOffsets:{},continuations:[]}];return state;
}
const texts=svg=>[...svg.matchAll(/<text[^>]*>([^<]*)</g)].map(m=>m[1]);

test('complete job: every string equals the hand list to 1 mm and adds up to its overall length',async()=>{
 for(const shift of [[0,0,0],[412345678.25,-98765432.5,101500]]){
  const scene=await isoSceneOf(await buildCompleteJob({shift})),chains=buildDimensionChains(scene);
  assert.deepEqual(chains.map(c=>c.line+' '+c.overallMm).sort(),Object.keys(ISO).sort());
  for(const c of chains){const want=ISO[c.line+' '+c.overallMm];
   // A string may run either way.
   const parts=c.segments.map(s=>s.mm),turned=c.from!==want.from;if(turned)parts.reverse();
   assert.deepEqual(turned?[c.to,c.from]:[c.from,c.to],[want.from,want.to]);assert.equal(parts.length,want.parts.length,c.line+' '+c.overallMm);
   want.parts.forEach((v,i)=>assert.ok(Math.abs(parts[i]-v)<=1,`${c.line} ${i}: ${parts[i]} for ${v}`));
   if(parts.length)assert.equal(parts.reduce((a,b)=>a+b),c.overallMm,'the string closes');
   for(const s of c.supports){const tag=s.to.replace('support ','');assert.ok(Math.abs(s.mm-(c.from===want.from?SUPPORTS[tag]:c.overallMm-SUPPORTS[tag]))<=1,tag);}
  }
  assert.equal(chains.flatMap(c=>c.supports).length,2);
 }
});
test('a valve is measured where it is, not to the nearest 10 mm',async()=>{
 const {scene}=await draw('POLYLINE 0,0,0 8000,0,0'+LINE(),'PLACE VALVE 2503,0,0 ROUTE=$R'),c=only(buildDimensionChains(scene));
 const half=(292+2*3.3)/2;[2503-half,2*half,8000-2503-half].forEach((v,i)=>assert.ok(Math.abs(c.segments[i].mm-v)<=1,c.segments[i].mm+' for '+v));
 assert.deepEqual([c.segments[0].to,c.segments[1].to],['flange face','flange face']);
});
test('end flanges count: 8000 between the faces is 8000',async()=>{
 const {scene}=await draw('POLYLINE 0,0,0 8000,0,0'+LINE(),'PLACE FLANGE 0,0,0 TYPE=END ROUTE=$R','PLACE FLANGE 8000,0,0 TYPE=END ROUTE=$R'),c=only(buildDimensionChains(scene));
 assert.deepEqual([c.from,c.overallMm,c.to],['flange face',8000,'flange face']);
});
test('pipe at an angle: its true length with plan and height parts, and the fall of a drain',async()=>{
 let {scene}=await draw('POLYLINE 0,0,0 3000,4000,0'+LINE());let c=only(buildDimensionChains(scene));
 assert.equal(c.overallMm,5000);assert.deepEqual(c.offsets,[{name:'E-W',mm:3000},{name:'N-S',mm:4000}]);
 assert.ok(texts(buildActiveSheetSvg(scene,new Map(),stateFor(scene))).includes('5000 (E-W 3000, N-S 4000)'));
 ({scene}=await draw('POLYLINE 0,0,0 2000,3000,6000'+LINE()));c=only(buildDimensionChains(scene));
 assert.equal(c.overallMm,7000);assert.deepEqual(c.offsets.map(o=>o.mm),[2000,3000,6000]);
 ({scene}=await draw('POLYLINE 0,0,0 6000,0,-60'+LINE()));c=only(buildDimensionChains(scene));
 assert.equal(c.overallMm,6000);assert.deepEqual(c.offsets,[{name:'E-W',mm:6000},{name:'EL',mm:60}]);
 ({scene}=await draw('POLYLINE 0,0,0 6000,0,0'+LINE()));assert.deepEqual(only(buildDimensionChains(scene)).offsets,[]);
});
test('short runs, parallel runs and separate pieces of a line each get their own length',async()=>{
 assert.equal(only(buildDimensionChains((await draw('POLYLINE 0,0,0 240,0,0'+LINE())).scene)).overallMm,240);
 assert.equal(only(buildDimensionChains((await draw('POLYLINE 0,0,0 60,0,0'+LINE())).scene)).overallMm,60);
 const two=buildDimensionChains((await draw('POLYLINE 0,0,0 4000,0,0'+LINE(),'POLYLINE 0,1500,0 3000,1500,0'+LINE())).scene);
 assert.deepEqual(two.map(c=>c.overallMm).sort(),[3000,4000]);
 // One line with a gap of 500 in it is not 4500 of pipe.
 const gap=buildDimensionChains((await draw('POLYLINE 0,0,0 1000,0,0'+LINE(),'POLYLINE 1500,0,0 4500,0,0'+LINE())).scene);
 assert.deepEqual(gap.map(c=>c.overallMm).sort(),[1000,3000]);
});
test('a sheet of some parts still measures to the centre of the fitting next to it',async()=>{
 const scene=await isoSceneOf(await buildCompleteJob()),tee=scene.instances.find(x=>x.comp==='TEE');
 const ids=scene.instances.filter(x=>x.line==='L-101'&&x!==tee&&x.comp!=='SUPPORT'&&x.bmax[0]<4900).map(x=>x.id),c=only(buildDimensionChains(scene,ids));
 assert.deepEqual([c.overallMm,[c.from,c.to].sort()],[5000,['flange face','tee centre']]);
});
test('figures that find no room are named on the sheet, none is dropped in silence',async()=>{
 const lines=['POLYLINE 0,0,0 90000,0,0'+LINE()];for(let i=0;i<14;i++)lines.push(`PLACE VALVE ${40000+i*600},0,0 ROUTE=$R`);
 const {scene}=await draw(...lines),state=stateFor(scene),svg=buildActiveSheetSvg(scene,new Map(),state),all=texts(svg),chains=buildDimensionChains(scene),wanted=chains.flatMap(c=>[c.overallMm,...c.segments.map(s=>s.mm)]);
 assert.equal(chains[0].segments.length,29);
 const vp={x:12,y:30,w:396,h:255},w3p=p=>[60+p[0]*0.003,150+p[2]*0.003],r=placeDimensions(vp,[],[],chains,w3p,{dimMode:'full',dimOffsetMm:14,dimStepMm:10,dimFontSizeMm:2.8});
 assert.equal(r.placedDims.length+r.omittedDims.length,wanted.length,'each figure is drawn or named');
 assert.deepEqual([...r.placedDims.map(d=>parseInt(d.txt,10)),...r.omittedDims.map(d=>d.mm)].sort((a,b)=>a-b),[...wanted].sort((a,b)=>a-b));
 const shown=all.filter(t=>/^\d+$/.test(t)&&wanted.includes(+t)).length,note=all.findIndex(t=>t.startsWith('NOT DIMENSIONED HERE'));
 assert.ok(note>=0&&shown<wanted.length,'this sheet is too small for all of them');assert.match(all[note+1],/^L: \d+, flange face to flange face$/);
 const boxes=r.placedDims.map(d=>d.rect);for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const [a,b]=[boxes[i],boxes[j]];assert.ok(a[2]<=b[0]||b[2]<=a[0]||a[3]<=b[1]||b[3]<=a[1],'two numbers over each other');}
 assert.match(omittedText(r.omittedDims[0]),/ to /);
});
test('the overall sheet says how many runs it leaves to the line sheets',async()=>{
 const lines=[];for(let i=0;i<9;i++)lines.push(`POLYLINE 0,${i*900},0 ${3000+i*100},${i*900},0`+LINE('L'+i));
 const {scene}=await draw(...lines);
 assert.ok(texts(buildActiveSheetSvg(scene,new Map(),stateFor(scene,{dimMode:'overall'}))).includes('3 shorter runs without a dimension: see the line sheets'));
});
test('the material list on the sheet has the supports, the branch size and the kind of each part',async()=>{
 const scene=await isoSceneOf(await buildCompleteJob()),all=texts(buildActiveSheetSvg(scene,new Map(),stateFor(scene)));
 for(const want of ['SUPPORT / REST [PS-1]','SUPPORT / GUIDE [PS-2]','TEE 200x150 SCH 40','REDUCER 150x100','90 DEG ELBOW LR SCH 40','GATE VALVE #150','SWING CHECK VALVE #150','FLANGE WN #150 RF'])assert.ok(all.includes(want),want+' in '+all.join(' | '));
 assert.ok(all.includes('ELBOW (2)')&&all.includes('VALVE (2)'),'the legend counts parts, not drawn strokes');
});
test('a DXF or DWF without end points is measured from its solids, also at an angle',async()=>{
 const cylinder=(layer,a,b,r)=>{const d=b.map((v,i)=>v-a[i]),l=Math.hypot(...d),u=d.map(v=>v/l),h=Math.abs(u[2])<.9?[0,0,1]:[1,0,0],x=[u[1]*h[2]-u[2]*h[1],u[2]*h[0]-u[0]*h[2],u[0]*h[1]-u[1]*h[0]],n=Math.hypot(...x),p=x.map(v=>v/n),q=[u[1]*p[2]-u[2]*p[1],u[2]*p[0]-u[0]*p[2],u[0]*p[1]-u[1]*p[0]],N=12,v=[],f=[];
  for(const e of [a,b])for(let i=0;i<N;i++){const t=2*Math.PI*i/N;v.push(e.map((c,k)=>c+r*(Math.cos(t)*p[k]+Math.sin(t)*q[k])));}
  for(let i=0;i<N;i++)f.push([i,(i+1)%N,N+(i+1)%N,N+i]);f.push([...Array(N).keys()].reverse(),[...Array(N).keys()].map(i=>i+N));const flat=f.flatMap(x=>[x.length,...x]);
  return ['0','MESH','8',layer,'100','AcDbSubDMesh','92',v.length,...v.flatMap(p=>['10',p[0],'20',p[1],'30',p[2]]),'93',flat.length,...flat.flatMap(n=>['90',n])];};
 const dxf=(...e)=>['0','SECTION','2','HEADER','9','$INSUNITS','70','4','0','ENDSEC','0','SECTION','2','ENTITIES',...e.flat().map(String),'0','ENDSEC','0','EOF'].join('\n');
 let c=only(buildDimensionChains(parseDxfTextToScene(dxf(cylinder('P_PIPE',[0,0,0],[3000,4000,0],110)),'a.dxf')));
 assert.equal(c.overallMm,5000);assert.deepEqual(c.offsets,[{name:'E-W',mm:3000},{name:'N-S',mm:4000}]);
 c=only(buildDimensionChains(parseDxfTextToScene(dxf(cylinder('P_FLANGE',[0,0,0],[100,0,0],170),cylinder('P_PIPE',[100,0,0],[4900,0,0],110),cylinder('P_FLANGE',[4900,0,0],[5000,0,0],170)),'b.dxf')));
 assert.deepEqual([c.from,c.overallMm,c.to],['flange face',5000,'flange face']);
 const elbow=cylinder('P_ELBOW',[2695,0,0],[3000,305,0],110),bend=buildDimensionChains(parseDxfTextToScene(dxf(cylinder('P_PIPE',[0,0,0],[2695,0,0],110),elbow,cylinder('P_PIPE',[3000,305,0],[3000,2000,0],110)),'c.dxf'));
 assert.deepEqual(bend.map(c=>c.overallMm).sort(),[2000,3000]);assert.ok(bend.every(c=>[c.from,c.to].includes('elbow centre')));
});
test('whole mm add up: at most 1 mm from the true part',()=>{
 let seed=7;const next=()=>(seed=seed*16807%2147483647)/2147483647;
 for(let k=0;k<500;k++){const parts=Array.from({length:1+Math.floor(next()*12)},()=>next()*5000),r=closeString(parts);assert.equal(r.reduce((a,b)=>a+b),Math.round(parts.reduce((a,b)=>a+b)));r.forEach((v,i)=>assert.ok(Math.abs(v-parts[i])<1+1e-9));}
});
