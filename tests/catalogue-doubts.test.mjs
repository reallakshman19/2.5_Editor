// The corrections to the pinned catalogue against the published tables they come from, and what a drawing shows that was
// made with the old values. The numbers below were typed from the documents, not read from the correction files.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {findDoubtfulRows,snapshotLibrary} from '../tools/check-catalogue-rows.mjs';
import {loadCatalogue} from './designer/catalogue.mjs';
import {catalogueOccurrencePayload,catalogueMass} from '../core/engineering/catalogue-authoring.js';
import {correctionNotes} from '../core/engineering/catalogue-doubts.js';
import {normalizeInlineComponent} from '../editor/route-engine-utils.js';
import {componentQuantities} from '../core/engineering/engineering-quantities.js';
import {componentQuantityEvidence} from '../core/engineering/quantity-input-evidence.js';
import {physicalInventoryGroup} from '../core/engineering/inventory-grouping.js';
import {buildMtoRows,mtoWeightTotal} from '../js/popups/iso/iso-annotations.js';
import {isoSceneOf,openJob} from './job/complete-job.mjs';

const part=(row,extra={})=>normalizeInlineComponent({...catalogueOccurrencePayload(row),component:row.component,id:'P-1',point:{x:0,y:0,z:0},...extra},{model:{routes:[]},selection:{}});
const near=(got,want,share,what)=>assert.ok(Math.abs(got-want)<=Math.abs(want)*share,`${what}: ${got} for ${want}`);
const catalogue=loadCatalogue(),find=async(family,id)=>{const row=(await catalogue).library.rows(family).find(r=>r.id===id);assert.ok(row,id);return row;};

test('no row of the catalogue contradicts itself any more',async()=>{
 assert.deepEqual(Object.fromEntries(Object.entries(await findDoubtfulRows(snapshotLibrary())).map(([k,v])=>[k,Array.isArray(v)?v.length:Object.keys(v).length])),{insidePipe:0,blindWeight:0,offVolume:0});
});
test('a correction says what stood there, what stands there now and why',async()=>{
 const read=async name=>JSON.parse(await readFile(new URL('../data/catalogue/snapshot/'+name,import.meta.url),'utf8')),list=await read('corrections.json'),rows=new Map();
 for(const f of ['fitting','flange','olet','valve','reducer','line_blank'])for(const r of (await read(f+'.json')).rows)rows.set(r.id,r);
 const all=Object.entries(list.changes);assert.ok(all.length>1000);
 for(const [id,fields] of all){assert.ok(rows.has(id),id);for(const [field,[was,now,why]] of Object.entries(fields)){assert.notEqual(was,now,id+' '+field);assert.ok(list.reasons[why],id+' '+field);}}
});
test('Class 6000 socket weld fittings of NPS 2-1/2 to 4 have the sizes of the maker (Bonney Forge, p. 6 to 9)',async()=>{
 // Centre to the bottom of the socket, inches: 2-1/4, 2-1/2, 2-3/4; 45 degrees 1-1/4, 1-3/8, 1-5/8. Weight in lb from the same pages.
 for(const [nps,e90,e45,lb90,lbTee] of [['2+1/2',2.25,1.25,12.16,16.15],['3',2.5,1.375,18.69,24.43],['4',2.75,1.625,34.15,42.79]]){
  const elbow=await find('FITTING',`FITTING|ELBOW_90|SOCKET_WELD|NPS${nps}|CL6000|METRIC`);near(elbow.centerToEnd,e90*25.4,.001,nps);near(elbow.weight,lb90*.45359,.002,nps+' weight');
  assert.ok(elbow.centerToEnd>elbow.odMm/2);assert.equal(elbow.placementHold,undefined);assert.ok(catalogueOccurrencePayload(elbow));
  near((await find('FITTING',`FITTING|ELBOW_45|SOCKET_WELD|NPS${nps}|CL6000|METRIC`)).centerToEnd,e45*25.4,.001,nps+' 45');
  near((await find('FITTING',`FITTING|TEE_STRAIGHT|SOCKET_WELD|NPS${nps}|CL6000|METRIC`)).weight,lbTee*.45359,.002,nps+' tee');
 }
});
test('a fitting that nobody makes cannot be placed, with the reason',async()=>{
 const {library,resolver}=await catalogue,row=await find('FITTING','FITTING|ELBOW_90|SOCKET_WELD|NPS3|CL9000|METRIC');
 assert.throws(()=>catalogueOccurrencePayload(row),/neither ASME B16\.11 nor the maker's catalogue lists NPS 3 in class 9000/);
 const answer=resolver.resolveComponent({component:'ELBOW',size:'80',schedule:'9000',angle:90,endType:'SOCKET_WELD',subtype:row.subtype},{publish:false});
 assert.equal(answer.ok,false);assert.ok(answer.warnings.includes('CATALOGUE_PLACEMENT_HELD'));
 assert.equal(library.rows('FITTING').find(r=>r.id==='FITTING|ELBOW_90|SOCKET_WELD|NPS2|CL9000|METRIC').placementHold,undefined);
});
test('class 400 weld neck flanges have their own weight, not that of the blind (Texas Flange, p. 19)',async()=>{
 const row=await find('FLANGE','FLANGE|WN|B1647A|NPS56|CL400|RF');near(row.weight,2710*.45359,.002,'NPS 56');assert.match(correctionNotes(row).join(),/Texas Flange/);
});
test('the weight of an elbow is that of its bent pipe, as the published table of a maker has it',async()=>{
 // Righton Blackburns, 90 degree long radius elbows in the standard wall, kg.
 for(const [nps,kg] of Object.entries({1:.15,2:.65,3:2.02,4:3.84,6:10.1,8:20.3,10:36,12:53,16:89.2,24:202})){const row=(await catalogue).library.rows('FITTING').find(r=>r.component==='ELBOW'&&r.endType==='BW'&&r.subtype==='LR'&&r.angle===90&&r.schedule==='STD'&&String(r.nominalNps)===nps);assert.ok(row,nps);near(row.weight,kg,.08,'NPS '+nps);}
 // DN 100 schedule 30, 4.78 mm wall: 12.9 kg/m along 239 mm of bend. It used to say 5.03 kg.
 const row=await find('FITTING','FITTING|ELBOW_90|NPS4|SCH30|METRIC');near(row.weight,Math.PI*(114.3-4.78)*4.78*7850e-6*Math.PI/2*.152,.01,'DN 100');
});
test('NPS 5 is DN 125 in every family',async()=>{
 const {library}=await catalogue;for(const f of ['FITTING','FLANGE','OLET','VALVE','LINE_BLANK'])for(const r of library.rows(f))if(String(r.nominalNps??'')==='5')assert.equal(String(r.size),'125',r.id);
});
test('a part that was placed with an old weight or size is marked; a new one is not',async()=>{
 const row=await find('FLANGE','FLANGE|WN|B1647A|NPS56|CL400|RF'),trace=structuredClone(row.fieldSources);trace.weight.sourceValue=3460;
 const old=part({...row,weight:3460,fieldSources:trace});
 const q=componentQuantities(old),evidence=componentQuantityEvidence(old,q);
 assert.equal(q.dryMassKg,3460);assert.equal(evidence.dryMassBasis,'Catalogue mass · not confirmed');
 assert.match(evidence.details.join(),/Weight not confirmed: .*3460 kg was corrected to 1229/);assert.match(physicalInventoryGroup(old).massNote,/^Not confirmed/);
 assert.equal(physicalInventoryGroup(part(row)).massNote,'');
 // A weight that the user typed is theirs, and is not marked.
 const typed=part(row,{dryMassKg:1000});assert.equal(physicalInventoryGroup(typed).massNote,'');
});
test('the weight of a cut elbow is not that of the whole one',async()=>{
 const row=await find('FITTING','FITTING|ELBOW_90|NPS8|SCH40|METRIC');
 assert.equal(catalogueMass(row,{angle:90,centerToEnd:row.centerToEnd}).dryMassKg,row.weight);
 assert.deepEqual(catalogueMass(row,{angle:60,centerToEnd:176}),{});
 assert.deepEqual(catalogueMass({...row,fieldSources:{}}),{});
});
test('the isometric stars a weight that is not confirmed, and only that',async()=>{
 const job=await openJob();await job.run('POLYLINE 0,0,0 3000,0,0 3000,3000,0 PIPELINE=L SIZE=100 SCHEDULE=30 RATING=150');await job.run('AUTO_BEND ROUTE='+job.model().routes[0].id);
 const show=async()=>{const all=buildMtoRows(await isoSceneOf(job),null,{}),elbow=all.find(r=>/ELBOW/.test(r.desc));return [elbow.wt,mtoWeightTotal(all).text];};
 const [sound,plain]=await show();assert.match(sound,/^\d+\.\d$/);assert.doesNotMatch(plain,/NOT CONFIRMED/);
 // The same elbow as an earlier version placed it, with the 5.03 kg of the old table.
 const old=c=>{if(c.type!=='ELBOW')return c;const {['DRY-MASS-KG']:mass,['CATALOGUE-FIELD-SOURCES']:trace,...rest}=c.attributes;assert.ok(mass&&trace);return {...c,attributes:{...rest,WEIGHT:5.03}};};
 const model={...job.model(),components:job.model().components.map(old)},all=buildMtoRows(await isoSceneOf({model:()=>model,engine:{getDerivedComponents:()=>job.engine.getDerivedComponents().map(old)}}),null,{});
 assert.equal(all.find(r=>/ELBOW/.test(r.desc)).wt,'5.0 *');assert.match(mtoWeightTotal(all).text,/\(\* NOT CONFIRMED\)$/);
});
test('the corrections are read beside the first family and never hold it up or stop it',async()=>{
 const {createCatalogueLibrary}=await import('../data/catalogue/library.js'),{PCD_REVISION}=await import('../data/catalogue/source-pin.js');
 const asked=[],files={'manifest.json':{revision:PCD_REVISION,families:[{family:'PIPE',file:'pipe.json',rowCount:0}],corrections:{file:'corrections.json'}},'pipe.json':{revision:PCD_REVISION,family:'PIPE',rows:[]}};
 let refuse;const held=new Promise((_,no)=>{refuse=no;});
 const library=createCatalogueLibrary({read:async name=>{asked.push(name);return name==='corrections.json'?held:files[name];}}),rows=library.loadFamily('PIPE');
 await new Promise(done=>setTimeout(done,5));
 assert.deepEqual(asked,['manifest.json','pipe.json','corrections.json'],'the family is asked for before the corrections have come');
 refuse(Error('not there'));assert.deepEqual(await rows,[]);
});
