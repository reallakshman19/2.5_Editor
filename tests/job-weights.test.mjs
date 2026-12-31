// The material list of the complete job against a hand list (audit findings 5 and 15). See tests/job/hand-list.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCompleteJob,inventoryRows,isoSceneOf} from './job/complete-job.mjs';
import {COUNT,NO_WEIGHT,OWN_OD,PIECE_KG,PIECES,PIPE,PIPE_KG} from './job/hand-list.mjs';
import {buildMtoRows,mtoWeightTotal} from '../js/popups/iso/iso-annotations.js';
import {serializeEngineeringExport} from '../formats/engineering/export-snapshot.js';

const near=(got,want,tol,what)=>assert.ok(Math.abs(got-want)<=tol,`${what}: ${got} for ${want}`),sum=a=>a.reduce((x,y)=>x+y,0);
/** Rows of a CSV file as objects by column name. */
function table(text){const rows=text.trim().split('\n').map(l=>l.slice(1,-1).split('","')),head=rows.findIndex(r=>r.length>20);return rows.slice(head+1).map(r=>Object.fromEntries(rows[head].map((k,i)=>[k,r[i]])));}
const job=buildCompleteJob();

test('every part is on the list once, with the weight of the hand list',async()=>{
 const rows=inventoryRows((await job).model());
 assert.deepEqual(Object.fromEntries(Object.keys(COUNT).map(t=>[t,rows.filter(r=>r.type===t).length])),COUNT);assert.equal(rows.length,sum(Object.values(COUNT)));
 for(const [key,kg] of Object.entries(PIECE_KG)){const [type,size]=key.split(' '),found=rows.filter(r=>r.type===type&&String(r.size)===size);
  assert.equal(found.length,PIECES[key],key);for(const r of found)near(r.dryMassKg,kg,.0001,key);}
 for(const type of NO_WEIGHT)for(const r of rows.filter(r=>r.type===type)){assert.equal(r.dryMassKg,null);assert.match(r.dryMassBasis,/UNKNOWN/);}
});
test('cut lengths to 1 mm and pipe weight to 0.1 kg, also behind the reducer',async()=>{
 const rows=inventoryRows((await job).model()).filter(r=>r.type==='PIPE');
 for(const [size,lengths] of Object.entries(PIPE)){const found=rows.filter(r=>String(r.size)===size);
  const got=found.map(r=>r.lengthMm).sort((a,b)=>a-b),want=[...lengths].sort((a,b)=>a-b);assert.equal(got.length,want.length);got.forEach((v,i)=>near(v,want[i],1,'DN '+size));
  near(sum(found.map(r=>r.catalogueProcurementMassKg)),PIPE_KG[size],.1,'kg of DN '+size);}
});
test('a flange, gasket or valve does not carry the diameter of its pipe',async()=>{
 for(const r of inventoryRows((await job).model())){const key=r.type+' '+r.size;if(!Object.hasOwn(OWN_OD,key))continue;assert.equal(r.actualOdMm,OWN_OD[key],key);assert.equal(r.actualWallMm,null,key);}
 const reducer=inventoryRows((await job).model()).find(r=>r.type==='REDUCER');assert.deepEqual([reducer.actualOdMm,reducer.outletOdMm],[168.3,114.3]);
});
test('the MTO file adds up to the hand list',async()=>{
 const rows=table(serializeEngineeringExport('mto',{model:(await job).model()}).text),kg=k=>sum(rows.map(r=>Number(r[k])||0));
 const pieces=sum(Object.entries(PIECES).map(([k,n])=>n*PIECE_KG[k])),pipe=sum(Object.values(PIPE_KG));
 near(kg('Dry mass (kg)'),pieces,.05,'fittings');near(kg('Catalogue pipe stock mass (kg)'),pipe,.1,'pipe');
 assert.ok(rows.filter(r=>r.Component==='FLANGE').every(r=>['345','280','230'].includes(r['Actual OD (mm)'])&&r['Actual wall (mm)']===''));
});
test('the bill of material on the isometric says the same',async()=>{
 const rows=buildMtoRows(await isoSceneOf(await job),null,{}),total=mtoWeightTotal(rows);
 near(total.kg,sum(Object.entries(PIECES).map(([k,n])=>n*PIECE_KG[k]))+sum(Object.values(PIPE_KG)),.1,'total');
 // Two sizes of bolts and two supports have no weight in the tables. The total says so.
 assert.match(total.text,/NOT STATED$/);assert.ok(rows.filter(r=>r.wtOpen).every(r=>/BOLT|PS-|SUPPORT|REST|GUIDE/.test(r.desc)),JSON.stringify(rows.filter(r=>r.wtOpen)));
});
test('an elbow placed by an earlier version, with its record but no mass, is weighed too',async()=>{
 const {engine}=await job,elbow=structuredClone(engine.getDerivedComponents().find(c=>c.type==='ELBOW'));
 delete elbow.attributes['DRY-MASS-KG'];delete elbow.attributes['CATALOGUE-FIELD-SOURCES'];
 const row=c=>inventoryRows({routes:[],components:[c]})[0];
 assert.equal(row(elbow).dryMassKg,20.3);assert.equal(row(elbow).dryMassBasis,'Declared mass · see catalogue record');
 // Cut to 60 degrees it no longer weighs what the record says, so nothing is stated.
 elbow.attributes.ANGLE=60;assert.equal(row(elbow).dryMassKg,null);
});
