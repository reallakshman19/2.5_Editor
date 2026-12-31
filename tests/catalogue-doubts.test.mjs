// Catalogue rows that contradict themselves: 16 fittings that cannot exist are held back, and weights that cannot be
// right are used as stated but always marked. Finding 6 of the audit.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {findDoubtfulRows,snapshotLibrary,source} from '../tools/check-catalogue-rows.mjs';
import {loadCatalogue} from './designer/catalogue.mjs';
import {catalogueOccurrencePayload,catalogueMass} from '../core/engineering/catalogue-authoring.js';
import {normalizeInlineComponent} from '../editor/route-engine-utils.js';
import {componentQuantities} from '../core/engineering/engineering-quantities.js';
import {componentQuantityEvidence} from '../core/engineering/quantity-input-evidence.js';
import {physicalInventoryGroup} from '../core/engineering/inventory-grouping.js';
import {buildMtoRows,mtoWeightTotal} from '../js/popups/iso/iso-annotations.js';
import {isoSceneOf,openJob} from './job/complete-job.mjs';

const part=(row,extra={})=>normalizeInlineComponent({...catalogueOccurrencePayload(row),component:row.component,id:'P-1',point:{x:0,y:0,z:0},...extra},{model:{routes:[]},selection:{}});

test('the list of doubtful rows is what the pinned catalogue gives',async()=>{
 const found=await findDoubtfulRows(snapshotLibrary());
 assert.equal(await readFile(new URL('../data/catalogue/row-doubts.js',import.meta.url),'utf8'),source(found));
 assert.equal(Object.keys(found.insidePipe).length,16);assert.equal(found.blindWeight.length,18);assert.equal(Object.keys(found.offVolume).length,93);
});
test('a socket weld elbow whose centre lies inside the pipe cannot be placed, with the reason',async()=>{
 const {library,resolver}=await loadCatalogue(),row=library.rows('FITTING').find(r=>r.id==='FITTING|ELBOW_90|SOCKET_WELD|NPS3|CL6000|METRIC');
 assert.equal(row.centerToEnd,19);
 assert.throws(()=>catalogueOccurrencePayload(row),/19 mm, which lies inside the pipe of 88\.9 mm OD/);
 const answer=resolver.resolveComponent({component:'ELBOW',size:'80',schedule:'6000',angle:90,endType:'SOCKET_WELD',subtype:row.subtype},{publish:false});
 assert.equal(answer.ok,false);assert.ok(answer.warnings.includes('CATALOGUE_PLACEMENT_HELD'));
 // The next smaller size is a real fitting and stays free.
 assert.equal(library.rows('FITTING').find(r=>r.id==='FITTING|ELBOW_90|SOCKET_WELD|NPS2|CL6000|METRIC').placementHold,undefined);
});
test('a class 400 flange with the weight of its blind is marked in the MTO, also in an older project',async()=>{
 const {library}=await loadCatalogue(),row=library.rows('FLANGE').find(r=>r.id==='FLANGE|WN|B1647A|NPS56|CL400|RF');
 const flange=part(row),q=componentQuantities(flange),evidence=componentQuantityEvidence(flange,q);
 assert.equal(q.dryMassKg,row.weight);assert.equal(evidence.dryMassBasis,'Catalogue mass · not confirmed');
 assert.match(evidence.details.join(),/Weight not confirmed: .*blind flange/);assert.match(physicalInventoryGroup(flange).massNote,/^Not confirmed/);
 // A weight that the user typed is theirs, and is not marked.
 const typed=part(row,{dryMassKg:1000});assert.equal(physicalInventoryGroup(typed).massNote,'');assert.notEqual(componentQuantityEvidence(typed,componentQuantities(typed)).dryMassBasis,evidence.dryMassBasis);
 const sound=part(library.rows('FLANGE').find(r=>r.id==='FLANGE|WN|NPS8|CL150|METRIC'));assert.equal(physicalInventoryGroup(sound).massNote,'');
});
test('the weight of a cut elbow is not that of the whole one',async()=>{
 const {library}=await loadCatalogue(),row=library.rows('FITTING').find(r=>r.id==='FITTING|ELBOW_90|NPS8|SCH40|METRIC');
 assert.equal(catalogueMass(row,{angle:90,centerToEnd:row.centerToEnd}).dryMassKg,row.weight);
 assert.deepEqual(catalogueMass(row,{angle:60,centerToEnd:176}),{});
 assert.deepEqual(catalogueMass({...row,fieldSources:{}}),{});
});
test('the isometric stars a weight that is not confirmed',async()=>{
 const rows=async size=>{const job=await openJob();await job.run('POLYLINE 0,0,0 3000,0,0 3000,3000,0 PIPELINE=L SIZE='+size+' RATING=150');await job.run('AUTO_BEND ROUTE='+job.model().routes[0].id);return buildMtoRows(await isoSceneOf(job),null,{});};
 const weight=async size=>{const all=await rows(size),elbow=all.find(r=>/ELBOW/.test(r.desc));return [elbow.wt,mtoWeightTotal(all).text];};
 // DN 100 schedule 30: the catalogue says 5.03 kg, the steel in the bend is about 3.1 kg. Schedule 40 is right.
 const [doubtful,total]=await weight('100 SCHEDULE=30');assert.equal(doubtful,'5.0 *');assert.match(total,/\(\* NOT CONFIRMED\)$/);
 const [sound,plain]=await weight('100 SCHEDULE=40');assert.match(sound,/^\d+\.\d$/);assert.doesNotMatch(plain,/NOT CONFIRMED/);
});
