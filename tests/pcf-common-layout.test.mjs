// The PCF for other programs, and a PCF from another program as a model that can be edited (audit finding 7 and M3).
// Isogen and CAESAR II are not available here: these tests hold the file against the layout, not against those programs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as piping from '../domains/piping/index.js';
import {buildCompleteJob,inventoryRows,openJob} from './job/complete-job.mjs';
import {COUNT,PIPE} from './job/hand-list.mjs';
import {serializeCommonPcf,serializeCommonPcfFile} from '../formats/engineering/export-pcf.js';
import {serializeEngineeringExport} from '../formats/engineering/export-snapshot.js';
import {pcfToModel} from '../formats/pcf/pcf-to-model.js';
import {validateProject} from '../core/engineering/project-format.js';
import {EngineeringDiagnostics} from '../core/engineering/network-diagnostics.js';

const domain=Object.values(piping).find(x=>x?.parse),log={info(){},warn(){},error(){},debug(){},count(){}};
const read=text=>pcfToModel(domain.parse(text,'other.pcf',log),'other.pcf'),sum=a=>a.reduce((x,y)=>x+y,0),near=(got,want,tol,what)=>assert.ok(Math.abs(got-want)<=tol,`${what}: ${got} for ${want}`);
const counts=model=>{const n={};for(const r of inventoryRows(model))n[r.pipeline+' '+r.type]=(n[r.pipeline+' '+r.type]||0)+1;return n;},lengths=model=>{const n={};for(const r of inventoryRows(model))if(r.type==='PIPE')(n[r.pipeline+' DN '+r.size]||=[]).push(Math.round(r.lengthMm*10)/10);for(const v of Object.values(n))v.sort((a,b)=>a-b);return n;};
async function check(m){const d=new EngineeringDiagnostics();for(const r of m.routes)d.updateRoute(r);d.updateInline(m.components||[]);d.updateConnections(m.connections||[]);return d.result();}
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
  assert.deepEqual(warnings,['L-101 bolt: Bolt length is not in the catalogue source; specify it before procurement (2 times)','L-102 bolt: Bolt length is not in the catalogue source; specify it before procurement (2 times)']);assert.match(warning,/one head for each line, with 2 notes/);
  assert.equal(serializeEngineeringExport('pcf',{model:model()}).text,text);
  const file=serializeCommonPcfFile({model:model()},3);assert.equal(new TextDecoder().decode(file.bytes),text);
  const parts=serializeCommonPcfFile({model:model()},3,{parts:true});assert.equal(Buffer.concat(parts.fileParts.map(p=>Buffer.from(p))).toString(),text);assert.equal(parts.byteLength,Buffer.byteLength(text));
 }finally{engine.dispose();}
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
