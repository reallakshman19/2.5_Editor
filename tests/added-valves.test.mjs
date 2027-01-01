// The flanged valves that the LOADCALC weight list adds: ball valves by bore and pattern, larger globe valves, triple
// offset butterfly valves, ESDV and XCV. Numbers below were typed from the lines of the table.
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadCatalogue} from './designer/catalogue.mjs';
import {inventoryRows,isoSceneOf,openJob} from './job/complete-job.mjs';
import {readValveRows,valveRows} from '../tools/catalogue-additions/valves.mjs';
import {correctionNotes} from '../core/engineering/catalogue-doubts.js';
import {catalogueSourceUrl} from '../core/engineering/catalogue-source-link.js';
import {kindName} from '../core/engineering/part-names.js';
import {FIRST_OPTIONS,placeChoices} from '../core/engineering/place-on-pipe.js';
import {serializeCommonPcf} from '../formats/engineering/export-pcf.js';
import {buildMtoRows} from '../js/popups/iso/iso-annotations.js';
const catalogue=loadCatalogue(),find=async id=>{const r=(await catalogue).library.rows('VALVE').find(r=>r.id===id);assert.ok(r,id);return r;};
const choose=async(options,host)=>placeChoices('VALVE',{...FIRST_OPTIONS,...options},host,{resolver:(await catalogue).resolver});

test('the list adds its valves, and the rows of the pinned tables stay',async()=>{
 const rows=(await catalogue).library.rows('VALVE'),count=t=>rows.filter(r=>r.subtype===t&&/PipingTools_Analysis/.test(r.source)).length;
 assert.deepEqual(['BALL_FULL_BORE','BALL_REDUCED_BORE','BALL_SHORT_PATTERN','GLOBE','BUTTERFLY_TRIPLE_OFFSET','ESDV','XCV'].map(count),[208,220,39,54,100,117,77]);
 assert.equal(rows.find(r=>r.id==='VALVE|BALL|FLANGED|NPS8|CL150|RF').weight,157);
});
test('a valve has the length and weight of its line, and says whose weight it is',async()=>{
 const full=await find('VALVE|BALL_FULL_BORE|FLANGED|NPS8|CL150|RF');assert.deepEqual([full.size,full.faceToFaceMm,full.weight],['200',457,303]);
 assert.match(correctionNotes(full).join(),/^Typical weight of the LOADCALC list, not that of a manufacturer/);
 assert.deepEqual([(await find('VALVE|BALL_REDUCED_BORE|FLANGED|NPS8|CL150|RF')).weight,(await find('VALVE|BALL_SHORT_PATTERN|FLANGED|NPS8|CL150|RF')).faceToFaceMm,(await find('VALVE|BUTTERFLY_TRIPLE_OFFSET|FLANGED|NPS12|CL300|RF')).weight],[225,292,268]);
 // NPS 1-1/4 is DN 32 and NPS 1-1/2 is DN 40: the first list had them swapped.
 assert.deepEqual([(await find('VALVE|ESDV|FLANGED|NPS1+1/4|CL150|RF')).size,(await find('VALVE|ESDV|FLANGED|NPS1+1/2|CL150|RF')).size],['32','40']);
 assert.equal(catalogueSourceUrl(full.revision,full.source,full.sourceRow,'someone.github.io'),`https://github.com/someone/PipingTools_Analysis/blob/bc6671e/docs/LoadCalc/valve-weights.csv#L${full.sourceRow}`);
 assert.match(catalogueSourceUrl('abc','docs/x.csv',3,'someone.github.io'),/PipeComponentData\/blob\/abc\/docs\/x\.csv#L3$/);
});
test('a weight in doubt says why, and the one that cannot be right is left out',async()=>{
 const globe=await find('VALVE|GLOBE|FLANGED|NPS22|CL150|RF');assert.equal(globe.weight,null);assert.match(correctionNotes(globe).join(),/228 kg with flanges but 1600 kg with butt weld ends/);
 assert.match(correctionNotes(await find('VALVE|BALL_REDUCED_BORE|FLANGED|NPS22|CL300|RF')).join(),/gives the smaller NPS 20 more weight \(2196 kg\)/);
 assert.match(correctionNotes(await find('VALVE|GLOBE|FLANGED|NPS36|CL150|RF')).join(),/gives NPS 32 the same weight/);
 const {rows,doubts}=await readValveRows();for(const r of rows)assert.equal(Object.hasOwn(doubts,r.id),r.notes.length===2,r.id);
});
test('the valves are offered on a pipe with their flanges; one without a length is not',async()=>{
 const host={size:'200',schedule:'40',rating:'150'},types=(await choose({},host)).fields.find(f=>f.key==='type').options.map(o=>o[0]);
 for(const t of ['BALL','BALL_FULL_BORE','BALL_REDUCED_BORE','BALL_SHORT_PATTERN','BUTTERFLY_TRIPLE_OFFSET'])assert.ok(types.includes(t),t);
 assert.ok(!types.includes('ESDV')&&!types.includes('XCV'));assert.equal(types[0],'GATE');
 const {fitting,problem}=await choose({type:'BALL_FULL_BORE'},host);assert.equal(problem,undefined);assert.equal(fitting.name,'Full bore ball valve DN 200');assert.equal(fitting.payload.assembly.valve.faceToFaceMm,457);
 assert.equal(kindName('VALVE',{subtype:'BUTTERFLY_TRIPLE_OFFSET'}),'Triple offset butterfly valve');assert.equal(kindName('VALVE',{subtype:'ESDV'}),'ESDV');
});
test('a placed valve carries its weight to the lists, and a doubtful one its star',async()=>{
 const placed=async(size,rating,type)=>{
  const job=await openJob(),{run,model,engine}=job;
  try{
   await run(`POLYLINE 0,0,0 9000,0,0 PIPELINE=L-1 SIZE=${size} SCHEDULE=40 RATING=${rating}`);const route=model().routes[0],{fitting}=await choose({type},{size,schedule:'40',rating});
   await engine.executeAsync({type:'INSERT_PIPE_ATTACHMENT',payload:{id:'V',routeId:route.id,segmentId:route.segments[0].id,stationMm:4000,...fitting.payload}});
   const row=inventoryRows(model()).find(r=>r.type==='VALVE');return {row,pcf:serializeCommonPcf({model:model()}).text,iso:buildMtoRows(await isoSceneOf(job),null,{}).find(r=>/BALL/.test(r.desc)).wt};
  }finally{engine.dispose();}
 };
 const sound=await placed('500','300','BALL_REDUCED_BORE');assert.deepEqual([sound.row.dryMassKg,sound.row.massNote,sound.iso],[2196,'','2196.0']);
 assert.match(sound.pcf,/\nVALVE\n(?:    .*\n)*    SKEY VB/);assert.match(sound.pcf,/    WEIGHT 2196\n/);
 // Class 600: NPS 2 has 35 kg, the smaller NPS 1-1/2 has 39 kg.
 const doubt=await placed('50','600','BALL_FULL_BORE');assert.equal(doubt.row.dryMassKg,35);assert.match(doubt.row.massNote,/^Not confirmed: the list gives the smaller NPS 1-1\/2 more weight \(39 kg\)/);assert.equal(doubt.iso,'35.0 *');
});
test('a table that changed its form is refused',()=>{
 const head='TypeDesc,NPS,DN,Class,RF-F/F,RTJ F/F,RF/RTJ KG,BW KG\n',line='Flanged Globe Valve,8,200,150,495,508,200,N/A';assert.equal(valveRows(head+line).rows.length,2);
 for(const bad of ['a,b\n'+line,head+line+'\n'+line,head+line.replace(',200,N',',N/A,N'),head+line.replace('Globe','Odd'),head+line.replace(',150,',',175,')])assert.throws(()=>valveRows(bad));
});
