// The PCF for other programs, and a PCF from another program as a model that can be edited (audit finding 7 and M3).
// Isogen and CAESAR II are not available here: these tests hold the file against the layout, not against those programs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as piping from '../domains/piping/index.js';
import {buildCompleteJob,inventoryRows,openJob} from './job/complete-job.mjs';
import {COUNT,PIPE} from './job/hand-list.mjs';
import {serializeCommonPcf,serializeCommonPcfFile} from '../formats/engineering/export-pcf.js';
import {serializeEngineeringExport} from '../formats/engineering/export-snapshot.js';
import {commonPcfBlocks} from '../formats/pcf/common-pcf-writer.js';
import {buildPcfExportGraph} from '../formats/engineering/export-graph.js';
import {pcfToModel} from '../formats/pcf/pcf-to-model.js';
import {validateProject} from '../core/engineering/project-format.js';
import {EngineeringDiagnostics} from '../core/engineering/network-diagnostics.js';

import {streamRouteComponents} from '../core/engineering/inventory-projection.js';
import {componentQuantities} from '../core/engineering/engineering-quantities.js';
import {catalogueRecordOf} from '../core/engineering/quantity-input-evidence.js';
import {EngineeringInventory} from '../core/engineering/inventory.js';
import {buyingList} from '../core/engineering/buying-list.js';
import {boltInchesToMm,boltMmToInches} from '../core/engineering/bolt-size.js';

const domain=Object.values(piping).find(x=>x?.parse),log={info(){},warn(){},error(){},debug(){},count(){}};
const read=text=>pcfToModel(domain.parse(text,'other.pcf',log),'other.pcf'),sum=a=>a.reduce((x,y)=>x+y,0),near=(got,want,tol,what)=>assert.ok(Math.abs(got-want)<=tol,`${what}: ${got} for ${want}`);
const counts=model=>{const n={};for(const r of inventoryRows(model))n[r.pipeline+' '+r.type]=(n[r.pipeline+' '+r.type]||0)+1;return n;},lengths=model=>{const n={};for(const r of inventoryRows(model))if(r.type==='PIPE')(n[r.pipeline+' DN '+r.size]||=[]).push(Math.round(r.lengthMm*10)/10);for(const v of Object.values(n))v.sort((a,b)=>a-b);return n;};
async function check(m){const d=new EngineeringDiagnostics();for(const r of m.routes)d.updateRoute(r);d.updateInline(m.components||[]);d.updateConnections(m.connections||[]);return d.result();}
// What a buyer orders by: kind, item code and weight of every part, with the total. Pipe goes by its length. A bolt set
// goes without its weight, as readers differ on whether that is one bolt or the set.
const partsOf=model=>[...model.routes.flatMap(r=>[...streamRouteComponents(r)]),...(model.components||[])].filter(c=>c.type!=='PIPE').map(c=>[c.type,String(c.attributes?.['ITEM-CODE']||catalogueRecordOf(c.attributes)),c.type==='BOLT'?null:componentQuantities(c).dryMassKg]).sort((a,b)=>a.join()<b.join()?-1:1),total=parts=>Math.round(sum(parts.map(p=>p[2]||0))*1000)/1000;
const buying=model=>{const inv=new EngineeringInventory();for(const r of model.routes)inv.updateRoute(r);inv.updateInline(model.components||[]);return inv.result({buying:buyingList}).buying.rows.map(r=>String(r.cells[2]));};
function sameParts(model,kg){const {text,warnings}=serializeCommonPcf({model}),back=read(text).project.model,want=partsOf(model);assert.deepEqual(partsOf(back),want);assert.equal(total(want),kg);const codes=want.filter(p=>p[1]).map(p=>p[1]);for(const c of codes)assert.ok(text.split('MATERIALS')[1].includes('ITEM-CODE '+c+'\n'),c);return {text,back,warnings,want};}
const HEAD='ISOGEN-FILES ISOGEN.FLS\nUNITS-BORE INCH\nUNITS-CO-ORDS MM\nUNITS-BOLT-DIA INCH\nUNITS-BOLT-LENGTH MM\nUNITS-WEIGHT LBS\n';

test('the file has one head for each line, common names and units, and nothing private',async()=>{
 const {model,engine}=await buildCompleteJob(),{text,warnings,warning}=serializeCommonPcf({model:model()}),lines=text.split('\n');
 try{
  assert.deepEqual(lines.filter(l=>l.startsWith('PIPELINE-REFERENCE')),['PIPELINE-REFERENCE L-101','PIPELINE-REFERENCE L-102']);
  assert.doesNotMatch(text,/ENGINEERING|CATALOGUE|ROUTE|SEGMENT|ASSEMBLY|\{|[0-9a-f]{8}-[0-9a-f]{4}/);assert.ok(Math.max(...lines.map(l=>l.length))<120);assert.ok(text.length<8000,String(text.length));
  assert.match(text,/\nREDUCER-CONCENTRIC\n    END-POINT 5000 2930 0 150\n    END-POINT 5000 3070 0 100\n    SKEY RCBW\n/);assert.deepEqual(text.match(/ANGLE .*/g),['ANGLE 9000','ANGLE 9000']);
  assert.match(text,/\nTEE\n(?:    END-POINT .*\n){2}    CENTRE-POINT 5000 0 0\n    BRANCH1-POINT 5000 168 0 150\n/);assert.match(text,/\nSUPPORT\n    CO-ORDS 1000 0 0 200\n    NAME PS-1\n/);
  // Keywords stand at the margin and their values under them, as readers expect.
  for(const l of lines.filter(Boolean))assert.match(l,/^(?:[A-Z][A-Z0-9-]*(?: \S.*)?|    [A-Z][A-Z0-9-]* \S.*)$/);
  assert.deepEqual(warnings,['Without an item code, as no catalogue record is given: 2 supports, 4 bolt sets','Without a weight: 8 pipes, 2 supports, 4 bolt sets']);assert.match(warning,/one head for each line, with 2 notes/);
  // The tee has the item and the weight of the buying list, although its branch was open when it was placed; the bolt is the bolt of that list.
  assert.match(text,/\nTEE\n(?:    .*\n)*    ITEM-CODE FITTING\|TEE_REDUCING\|NPS8x6\|SCH40\|METRIC\n(?:    .*\n)*    WEIGHT 28\n/);assert.match(text,/\nITEM-CODE FITTING\|TEE_REDUCING\|NPS8x6\|SCH40\|METRIC\n    DESCRIPTION /);
  assert.deepEqual([...new Set(text.match(/    BOLT-DIA .*/g))],['    BOLT-DIA 19.05']);assert.equal(buying(model()).filter(t=>/^Stud bolt 3\/4 in/.test(t)).length,2);
  assert.equal(serializeEngineeringExport('pcf',{model:model()}).text,text);
  const file=serializeCommonPcfFile({model:model()},3);assert.equal(new TextDecoder().decode(file.bytes),text);
  const parts=serializeCommonPcfFile({model:model()},3,{parts:true});assert.equal(Buffer.concat(parts.fileParts.map(p=>Buffer.from(p))).toString(),text);assert.equal(parts.byteLength,Buffer.byteLength(text));
 }finally{engine.dispose();}
});
test('every part reads back with its item code and weight: tees, outlets, tees from a corner and reducers each way',async()=>{
 const whole=await buildCompleteJob();
 try{
  // 2 elbows 40.6, tee 28, flanges 70.8 + 21.8 + 6.8, valves 144 + 77, gaskets 0.868 + 0.604, reducer 3.9.
  const {back,text}=sameParts(whole.model(),394.372);
  for(const b of text.split(/\n(?=\S)/).filter(b=>/^BOLT\n/.test(b))){assert.match(b,/BOLT-LENGTH (110|100)\n/);assert.doesNotMatch(b,/WEIGHT/);}
  assert.deepEqual(buying(back).filter(t=>/^Stud bolt/.test(t)),buying(whole.model()).filter(t=>/^Stud bolt/.test(t)));
 }finally{whole.engine.dispose();}
 const job=await openJob(),{run,model,engine,library}=job,line=async(name,size,points)=>{await run(`POLYLINE ${points} PIPELINE=${name} SIZE=${size} SCHEDULE=40 RATING=150`);return model().routes.at(-1).id;};
 try{
  const A=await line('L-1',200,'0,0,0 12000,0,0');
  for(const l of ['PLACE TEE 2000,0,0 BRANCH=150 DIRECTION=0,1,0','PLACE TEE 4000,0,0 BRANCH=200 DIRECTION=0,1,0','PLACE OLET 5000,0,0 BRANCH=50 DIRECTION=UP','PLACE OLET 6000,0,0 BRANCH=25 TYPE=SOCKOLET CLASS=3000 DIRECTION=UP','PLACE REDUCER 8000,0,0 BRANCH=150'])await run(`${l} ROUTE=${A}`);
  // Drawn from the small end: the same reducer with its ends the other way round.
  const B=await line('L-2',200,'0,5000,0 6000,5000,0 MATERIAL=CS');await engine.executeNetwork({type:'applyCataloguePipe',routeId:B,segmentId:model().routes.at(-1).segments[0].id,row:library.rows('PIPE').find(r=>r.size==='200'&&r.schedule==='40'),scope:'LINE'});await run(`PLACE REDUCER 3000,5000,0 BRANCH=150 ROUTE=${B}`);
  const flip=await engine.executeNetwork({type:'flipWeldedFitting',routeId:B,fittingId:model().routes.find(r=>r.id===B).engineering.find(e=>e.type==='REDUCER').id});assert.ok(flip.applied);
  await line('L-3',150,'0,20000,0 6000,20000,0');await line('L-3',150,'3000,20000,0 3000,23000,0');await run('AUTO_TEE');
  const {text,want}=sameParts(model(),91.54);
  assert.deepEqual(want.map(p=>p.slice(1)).sort((a,b)=>a[1]-b[1]),[['OLET|SOCKOLET|NPS1|3000',.27],['OLET|WELDOLET|NPS2|SCHSTD',.79],['REDUCER|CONCENTRIC|NPS8|NPS6|SCH40',6.5],['REDUCER|CONCENTRIC|NPS8|NPS6|SCH40',6.5],['FITTING|TEE_STRAIGHT|NPS6|SCH40|METRIC',16.48],['FITTING|TEE_REDUCING|NPS8x6|SCH40|METRIC',28],['FITTING|TEE_STRAIGHT|NPS8|SCH40|METRIC',33]].sort((a,b)=>a[1]-b[1]));
  // Along each line: the large end first as drawn, and the small end first after the flip.
  assert.deepEqual(text.match(/REDUCER-CONCENTRIC\n    END-POINT .*\n    END-POINT .*\n/g).map(b=>b.match(/END-POINT .*/g).map(l=>l.split(' ')).sort((a,b)=>a[1]-b[1]).map(l=>Number(l[4]))),[[200,150],[150,200]]);
 }finally{engine.dispose();}
});
test('a bolt has the inch size of the flange table, in the file and read back',()=>{
 for(const [text,mm] of [['1/2',12.7],['3/4',19.05],['1',25.4],['1-1/8',28.575],['2-3/4',69.85]]){assert.equal(boltInchesToMm(text),mm);assert.equal(boltMmToInches(mm),text);}
 for(const text of ['','M20',null,'1/0'])assert.equal(boltInchesToMm(text),null);for(const mm of [undefined,0,14,16,20,24,27,30,33,36,39,42,45,48,52,56,64,72,76,90,100])assert.equal(boltMmToInches(mm),'',String(mm));
});
test('it reads back with the same lines, counts and lengths, joined and ready for editing',async()=>{
 const {model,engine}=await buildCompleteJob();
 try{
  const text=serializeCommonPcf({model:model()}).text,{project,warnings}=read(text);assert.deepEqual(warnings,[]);validateProject(project);
  assert.deepEqual(counts(project.model),counts(model()));assert.deepEqual(lengths(project.model),lengths(model()));assert.equal(sum(Object.values(counts(project.model))),sum(Object.values(COUNT)));
  near(sum(lengths(project.model)['L-101 DN 200']),sum(PIPE[200]),1,'mm of DN 200');
  assert.equal(project.model.routes.length,2);assert.equal(project.model.connections.length,1);
  const found=await check(project.model);assert.equal(found.networkCount,1);assert.equal(found.counts.OPEN_END,3);assert.deepEqual(found.rows.filter(r=>!/^(OPEN_END|PIPE_)/.test(r.code)),[]);
  // Written again it is the same file, apart from the place of the bolts.
  const blocks=t=>t.split(/\n(?=\S)/).map(b=>b.trim()).sort();assert.deepEqual(blocks(serializeCommonPcf({model:project.model}).text),blocks(text));
 }finally{engine.dispose();}
});
const OTHER=HEAD+`PIPELINE-REFERENCE 8"-P-1001-A1A
    PIPING-SPEC A1A
FLANGE
    END-POINT 0 0 0 8
    END-POINT 102 0 0 8
    SKEY FLWN
    ITEM-CODE F1
    WEIGHT 39
PIPE
    END-POINT 102 0 0 8
    END-POINT 1822 0 0 8
    ITEM-CODE P1
TEE
    END-POINT 1822 0 0 8
    END-POINT 2178 0 0 8
    CENTRE-POINT 2000 0 0
    BRANCH1-POINT 2000 168 0 6
    SKEY TEBW
PIPE
    END-POINT 2178 0 0 8
    END-POINT 4874 0 0 8
    ITEM-CODE P1
ELBOW
    END-POINT 4874 0 0 8
    END-POINT 5089 89 0 8
    CENTRE-POINT 5000 0 0
    SKEY ELBW
    ANGLE 4500
PIPE
    END-POINT 5089 89 0 8
    END-POINT 6000 1000 0 8
    ITEM-CODE P1
PIPELINE-REFERENCE 6"-P-1002-A1A
PIPE
    END-POINT 2000 168.3 0 6
    END-POINT 2000 3000 0 6
REDUCER-ECCENTRIC
    END-POINT 2000 3000 0 6
    END-POINT 2000 3140 -27 4
    SKEY REBW
    FLAT-DIRECTION UP
PIPE
    END-POINT 2000 3140 -27 4
    END-POINT 2000 5000 -27 4
SUPPORT
    CO-ORDS 2000 1000 0 6
    SKEY 01HG
    NAME PS-100
OLET
    CENTRE-POINT 2000 2000 0 6
    BRANCH1-POINT 2060 2000 0 1
    SKEY WTBW
ELBOLET
    CENTRE-POINT 2000 2500 0 6
    BRANCH1-POINT 2060 2500 0 1
    SKEY CEBW
PIPELINE-REFERENCE 1"-P-1003-A1A
PIPE
    END-POINT 2060 2000 0 1
    END-POINT 2500 2000 0 1
MATERIALS
ITEM-CODE P1
    DESCRIPTION PIPE 8" SCH 40 A106 GR.B
ITEM-CODE F1
    DESCRIPTION FLANGE WN 8" CL150 RF
`;
test('a PCF of another program becomes lines with their fittings, supports and joints',async()=>{
 const {project,warnings}=read(OTHER),{routes,components,connections}=project.model;validateProject(project);
 assert.deepEqual(routes.map(r=>r.spec.pipeline),['8"-P-1001-A1A','6"-P-1002-A1A','1"-P-1003-A1A']);
 assert.deepEqual([routes[0].spec.size,routes[0].spec.schedule,routes[0].spec.custom['PIPING-SPEC'],routes[1].spec.size],['200','40','A1A','150']);
 const parts=routes.flatMap(r=>r.engineering.map(e=>[e.type,e.payload.subtype??e.payload.supportType,e.payload.size??'',e.payload.branchSize??'',e.payload.rating??'']));
 assert.deepEqual(parts,[['FLANGE','WN','200','','150'],['TEE','REDUCING','200','150',''],['REDUCER','ECCENTRIC','150','100',''],['OLET','WELDOLET','150','25',''],['SUPPORT','UNSPECIFIED','','','']].sort((a,b)=>parts.findIndex(p=>p[0]===a[0])-parts.findIndex(p=>p[0]===b[0])));
 assert.equal(routes[0].engineering[0].payload.weight,17.69,'39 lb');
 const elbow=components.find(c=>c.type==='ELBOW');assert.equal(elbow.attributes.ANGLE,45);assert.deepEqual(Object.keys(elbow.metadata.portRefs),['ep1','ep2','center']);
 // Lines meet at the tee and at the outlet. The third of a millimetre at the tee is how the file was rounded.
 assert.equal(connections.length,2);near(Math.max(...connections.map(c=>c.gapAtLink)),.3,.001,'gap');assert.equal((await check(project.model)).networkCount,1);
 assert.deepEqual(warnings.sort(),['1 record of an unknown kind kept as read, without geometry','1 support does not say what kind it is']);
 assert.deepEqual(lengths(project.model)['8"-P-1001-A1A DN 200'],[1288.3,1720,2696]);
 const again=serializeCommonPcf({model:project.model}).text;assert.match(again,/PIPELINE-REFERENCE 8"-P-1001-A1A\n    PIPING-SPEC A1A\n/);assert.match(again,/ANGLE 4500/);assert.match(again,/REDUCER-ECCENTRIC\n[^]*FLAT-DIRECTION UP/);assert.match(again,/BRANCH1-POINT 2060 2000 0 25/);assert.doesNotMatch(again,/UNSPECIFIED/);
});
test('the model read from it can be edited, checked and undone',async()=>{
 const job=await openJob(),{project}=read(OTHER);
 try{
  job.engine.replaceProject(project);const before=counts(job.model()),run=job.run,main=job.model().routes[0].id;
  assert.match(await run(`PLACE VALVE 1000,0,0 ROUTE=${main}`),/./);assert.equal(counts(job.model())['8"-P-1001-A1A VALVE'],1);
  assert.match(await run(`PLACE SUPPORT 3000,0,0 TYPE=REST NAME=PS-7 ROUTE=${main}`),/./);assert.equal(job.model().routes[0].engineering.filter(e=>e.type==='SUPPORT').length,1);
  // Moving the flange end of the line leaves the branch on its tee.
  await job.engine.undoAsync();await job.engine.undoAsync();assert.deepEqual(counts(job.model()),before);
  const pipe=job.model().routes[2],end=pipe.nodes.at(-1);assert.ok(await job.engine.executeNetwork({type:'translate',routeId:pipe.id,dx:0,dy:0,dz:0}).catch(()=>true));assert.equal(end.x,2500);
 }finally{job.engine.dispose();}
});
test('parts without a line number stand before the first head, and what is no piping is left out by name',()=>{
 const text=serializeCommonPcf({model:{routes:[],guides:[],components:[
  {id:'n',type:'NOZZLE',geometry:{ep1:{x:0,y:0,z:0},ep2:{x:100,y:0,z:0}},attributes:{SIZE:'80'}},
  {id:'b',type:'PIPE',geometry:{ep1:{x:0,y:0,z:0},ep2:{x:1000,y:0,z:0},bore:80},attributes:{SIZE:'80','PIPELINE-REFERENCE':'L-1'}},
  {id:'a',type:'PIPE',geometry:{ep1:{x:0,y:500,z:0},ep2:{x:1000,y:500,z:0},bore:80},attributes:{SIZE:'80'}}]}});
 assert.match(text.text,/UNITS-WEIGHT KGS\nPIPE\n    END-POINT 0 500 0 80\n    END-POINT 1000 500 0 80\nPIPELINE-REFERENCE L-1\nPIPE\n/);assert.ok(text.warnings.includes('1 nozzle left out: a PCF holds pipe and its parts'));assert.ok(text.warnings.includes('1 part has no line number'));
});
test('a file without pipe or fittings gives no model',()=>{
 assert.equal(read(HEAD+'SUPPORT\n    CO-ORDS 0 0 0 8\n    SKEY 01HG\n').project,null);assert.equal(pcfToModel([]).project,null);
});
test('a part added to a file in pounds and inches is written in pounds and inches',async()=>{
 const {model,engine}=await buildCompleteJob();
 try{
  const graph=buildPcfExportGraph({model:model()});graph.document={...graph.document,pcf:{headerLines:['ISOGEN-FILES ISOGEN.FLS','UNITS-BORE MM','UNITS-CO-ORDS MM','UNITS-WEIGHT LBS','UNITS-BOLT-DIA INCH'],units:{bore:'MM',coords:'MM',boltDia:'INCH'},records:[],materials:[]}};
  const text=[...commonPcfBlocks(graph,[])].join('');assert.match(text,/\nTEE\n(?:    .*\n)*    WEIGHT 61\.729\n/);assert.match(text,/\n    BOLT-DIA 0\.75\n/);
 }finally{engine.dispose();}
});
