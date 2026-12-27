import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRouteEngine} from '../editor/route-engine.js';
import {EngineeringInventory} from '../core/engineering/inventory.js';
import {EngineeringDiagnostics} from '../core/engineering/network-diagnostics.js';
import {componentQuantities,QUANTITY_FIELDS} from '../core/engineering/engineering-quantities.js';
import {reportedPhysicalInventoryGroup} from '../core/engineering/inventory-grouping.js';
import {inventoryOccurrenceRows} from '../core/engineering/inventory-occurrences.js';
import {declaredNominalBore} from '../core/engineering/quantity-input-evidence.js';
import {serializeEngineeringExport} from '../formats/engineering/export-snapshot.js';
import {streamRouteComponents} from '../core/engineering/inventory-projection.js';
import {pipeCatalogueProperties} from '../core/engineering/catalogue-authoring.js';
import {loadCatalogue} from './designer/catalogue.mjs';
const fixture=JSON.parse(readFileSync(new URL('./fixtures/cad-f04/ihnf-planar-oracles.json',import.meta.url),'utf8'));
function invOf(model){const inv=new EngineeringInventory();for(const r of model.routes)inv.updateRoute(r);inv.updateInline(model.components||[]);return inv;}
async function check(model,expected){
 const r=invOf(model).result({includeOccurrences:true}),diag=new EngineeringDiagnostics();
 for(const route of model.routes)diag.updateRoute(route);
 const d=await diag.result(),pipes=r.occurrenceRows.filter(x=>x.type==='PIPE'),corners=r.occurrenceRows.filter(x=>x.type==='CORNER WITHOUT ELBOW');
 assert.equal(model.routes.length,expected.expected_routes);assert.equal(pipes.length,expected.expected_spans);assert.equal(corners.length,expected.expected_corners);
 assert.ok(Math.abs(r.pipeLengthMm-expected.expected_length_mm)<1e-5);assert.equal(r.unresolved,r.occurrenceRows.length);assert.equal(r.rows.reduce((n,x)=>n+x.unresolved,0),r.unresolved);
 for(const x of r.occurrenceRows){assert.equal(x.size,'');assert.equal(x.unresolved,1);assert.ok(QUANTITY_FIELDS.every(k=>x[k]===null));}
 assert.ok(pipes.every(x=>x.actualOdMm===null&&x.warningText.includes('OD unavailable')&&x.warningText.includes('Nominal size unavailable')));
 assert.ok(corners.every(x=>x.warningText.includes('Visual corner only')));
 assert.equal(d.missingOD,expected.expected_spans);for(const code of ['PIPE_SIZE_UNAVAILABLE','PIPE_OD_UNAVAILABLE','PIPE_WALL_UNAVAILABLE','PIPE_SCHEDULE_UNASSIGNED','PIPE_CLASS_UNASSIGNED','PIPE_MATERIAL_UNASSIGNED'])assert.equal(d.counts[code],expected.expected_spans,code);
 const csv=serializeEngineeringExport('mto-occurrences',{model});assert.ok(csv.text.includes('Nominal size unavailable'));assert.ok(csv.text.includes('OD unavailable'));assert.ok(!csv.text.includes('"100"'), 'no invented DN100 in blank catalogue data');
 assert.ok([...model.routes].flatMap(route=>[...streamRouteComponents(route)]).every(x=>x.geometry.bore===null));
 return {routes:model.routes.length,occurrences:r.componentCount,pipeSpans:pipes.length,visualCorners:corners.length,pipeLengthMm:r.pipeLengthMm,warnings:r.unresolved,diagnosticMissingOD:d.missingOD};
}
for(const f of fixture)test('IHNF '+f.case+' planar source oracle: unknown diameter, warnings aligned, exact lengths',async()=>{
 const e=createRouteEngine();try{for(const route of f.routes)e.createPolyline(route.map(([x,y,z])=>({x,y,z})),{});await check(e.getState().model,f);}finally{e.dispose();}
});
test('explicit valid nominal, no clamped diameter, missing/malformed nominal remains unknown',()=>{
 assert.equal(declaredNominalBore({}),null);assert.equal(declaredNominalBore({size:'INVALID 100'}),null);assert.equal(declaredNominalBore({size:'10'}),10);assert.equal(declaredNominalBore({size:'NPS4'}),100);
});
test('pinned pipe stock stays separate from dry/operating mass; local override removes stale authority',async()=>{
 const {byId}=await loadCatalogue(),p=byId('PIPE|NPS4|SCH40'),e=createRouteEngine();
 try{
 const id=e.createPolyline([{x:0,y:0,z:0},{x:1000,y:0,z:0}],pipeCatalogueProperties({},p)),route=e.getActiveRoute(),r=invOf(e.getState().model).result({includeOccurrences:true}).occurrenceRows[0];
 assert.equal(r.catalogueProcurementMassKg,p.weightKgPerM);assert.equal(r.dryMassKg,null);assert.equal(r.operatingMassKg,null);assert.equal(r.catalogueRecordId,p.id);assert.ok(r.warningText.includes('Operating mass inputs incomplete'));assert.ok(!r.warningText.includes('OD unavailable'));
 e.execute({type:'SET_ENGINEERING_PROPERTY',payload:{routeId:id,segmentId:route.segments[0].id,key:'schedule',value:'OTHER'}});
 const after=invOf(e.getState().model).result({includeOccurrences:true}).occurrenceRows[0];assert.equal(after.catalogueProcurementMassKg,null);assert.equal(after.catalogueRecordId,'');assert.ok(after.warningText.includes('No sourced pipe stock mass'));assert.ok(after.warningText.includes('OD unavailable'));
 e.undo();const undo=invOf(e.getState().model).result({includeOccurrences:true}).occurrenceRows[0];assert.equal(undo.catalogueProcurementMassKg,p.weightKgPerM);
 }finally{e.dispose();}
});
test('bolt count and missing bolt length independent; source-only quantity cannot be fabricated',()=>{
 const b={id:'B',type:'BOLT',geometry:{},attributes:{'BOLT-QUANTITY':8,'DRY-MASS-KG':0}},row=[...inventoryOccurrenceRows([b],'inline')][0];assert.equal(row.boltsPerSet,8);assert.equal(row.boltLengthMm,null);assert.equal(row.dryMassKg,0);assert.ok(row.warningText.includes('Bolt length unavailable'));
 const held={id:'X',type:'PCF_SOURCE_RECORD',geometry:{},attributes:{'DRY-MASS-KG':10, 'FLUID-FILL-FRACTION':0},metadata:{warnings:['Source-only hold']}};const q=componentQuantities(held);assert.ok(QUANTITY_FIELDS.every(k=>q[k]===null));
});
