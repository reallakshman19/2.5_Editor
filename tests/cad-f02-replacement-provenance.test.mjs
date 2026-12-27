import test from 'node:test';
import assert from 'node:assert/strict';
import {withoutDimensions} from '../core/engineering/replace-pipe-fitting.js';
import {catalogueOccurrencePayload} from '../core/engineering/catalogue-authoring.js';
import {PCD_REVISION} from '../data/catalogue/source-pin.js';
import {routeAttachmentToComponent} from '../editor/route-engine-utils.js';
import {inventoryOccurrenceRows} from '../core/engineering/inventory-occurrences.js';
const prior={size:'100',wallThicknessMm:6.02,catalogueRecordId:'OLD-SR',custom:{'CATALOGUE-RECORD-ID':'PIPE|NPS4|SCH40','CATALOGUE-SOURCE':'Database/Pipe/PIPE40.csv','CATALOGUE-REVISION':'old','CATALOGUE-FIELD-SOURCES':'{}','CATALOGUE-IDENTITY':'{}',catalogueWeightKgPerM:16.08,USER_TAG:'E-1'},userComment:'retain'};
const row=(id,subtype,r)=>({id,component:'ELBOW',source:'Database/Fitting/source.csv',revision:PCD_REVISION,subtype,size:'100',schedule:'40',weight:3.9,nominalNps:'4',centerToEnd:r,radiusMm:r,fieldSources:{weight:{recordId:id,source:'Database/Fitting/source.csv',revision:PCD_REVISION}}});
test('selected replacement strips stale catalogue authority without erasing unrelated user metadata',()=>{const clean=withoutDimensions(prior);assert.deepEqual(clean,{custom:{USER_TAG:'E-1'},userComment:'retain'});assert.equal(prior.custom['CATALOGUE-RECORD-ID'],'PIPE|NPS4|SCH40');for(const [id,subtype,r] of [['FITTING-LR','LR',152],['FITTING-SR','SR',102]]){const payload={...clean,...catalogueOccurrencePayload(row(id,subtype,r))};assert.equal(payload.catalogueRecordId,id);assert.equal(payload.catalogueSource,'Database/Fitting/source.csv');assert.equal(payload.custom.USER_TAG,'E-1');assert.equal(payload.custom['CATALOGUE-RECORD-ID'],undefined);assert.equal(payload.dryMassKg,3.9);}});
import {newEngine,drawLine,routeOf,at} from './designer/models.mjs';
import {loadCatalogue} from './designer/catalogue.mjs';
import {pipeCatalogueProperties} from '../core/engineering/catalogue-authoring.js';
import {planPartChange} from '../core/engineering/part-change-plan.js';
import {serializeEngineeringPcf} from '../formats/engineering/export-pcf.js';
import {serializeEngineeringUxmlFile} from '../formats/engineering/export-uxml.js';
import {uxmlBlobToCeg} from '../formats/uxml/ceg-uxml-bridge.js';
test('source-backed SR→LR→SR: selected occurrence, native, MTO and PCF agree',async()=>{
 const {resolver,byId}=await loadCatalogue(),e=newEngine();
 try {
 const spec=pipeCatalogueProperties({},byId('PIPE|NPS4|SCH40'));
 await drawLine(e,{id:'R',points:[at(0,0,0),at(3000,0,0),at(3000,2000,0),at(4500,2000,0)],spec,elbow:'SR'});
 const before=JSON.stringify(e.getState().model),initial=routeOf(e,'R').engineering.filter(x=>x.type==='ELBOW'),first=initial[0],second=initial[1];
 assert.equal(initial.length,2);assert.equal(first.payload.subtype,'SR');
 for(const subtype of ['LR','SR']){
  const p=await planPartChange(e.getState().model,{parts:[{routeId:'R',id:first.id}],to:{subtype,component:'ELBOW'}},resolver);
  assert.equal(p.blocked,false,JSON.stringify(p.rows));await e.executeNetwork(p.command);
  const r=routeOf(e,'R'),record=r.engineering.find(x=>x.id===first.id),other=r.engineering.find(x=>x.id===second.id),c=routeAttachmentToComponent(r,record);
  assert.equal(record.payload.subtype,subtype);assert.deepEqual(other,second);assert.equal(c.attributes['CATALOGUE-RECORD-ID'],record.payload.catalogueRecordId);
  assert.equal(c.attributes['CATALOGUE-SOURCE'],record.payload.catalogueSource);assert.equal(c.attributes['CATALOGUE-REVISION'],PCD_REVISION);
  const q=[...inventoryOccurrenceRows([c],'route:R',r)][0];assert.equal(q.catalogueRecordId,record.payload.catalogueRecordId);assert.equal(q.catalogueSource,record.payload.catalogueSource);
  const out=serializeEngineeringPcf({model:e.getState().model});assert.ok(out.text.includes('ITEM-CODE '+record.payload.catalogueRecordId));
  const {ceg}=await uxmlBlobToCeg(serializeEngineeringUxmlFile({model:e.getState().model}).blob,{skipCatalogueEnrichment:true});const restored=Object.values(ceg.components).find(x=>x.id===c.id);assert.ok(restored);assert.equal(restored.attributes['CATALOGUE-RECORD-ID'],record.payload.catalogueRecordId);assert.equal(restored.attributes['CATALOGUE-SOURCE'],record.payload.catalogueSource);
  assert.ok(!record.payload.custom?.['CATALOGUE-RECORD-ID']);
 }
 await e.undoAsync();await e.undoAsync();assert.equal(JSON.stringify(e.getState().model),before);
 }finally{e.dispose?.()}
});
