// One authority for missing pipe inputs, shared by diagnostics and MTO.
// A bare number is the editor's explicit DN convention. No render fallback.
import {nominalDn} from './nominal-size.js';
import {isVisualRouteCorner} from './visual-route-corner.js';
import {impossibleRowHold,placedRecordMass,placedSizeDoubt,placementHoldText,weightDoubt} from './catalogue-doubts.js';
const present=v=>v!==null&&v!==undefined&&String(v).trim()!=='';
const positive=v=>present(v)&&Number.isFinite(Number(v))&&Number(v)>0;
export function declaredNominalBore(spec={},ignoreExchangeBore=false){
 const candidate=[ignoreExchangeBore?null:spec.bore,spec.size,spec.nominalSize].find(present);
 const value=nominalDn(candidate);
 return positive(value)?Number(value):null;
}
export function reportedPipeNominalSize(component){
 const a=component?.attributes||{},g=component?.geometry||{};
 const candidates=g.nominalBore===undefined?[a.SIZE,a.BORE,g.bore]:[a.SIZE,g.nominalBore];
 const size=candidates.find(present);
 return positive(nominalDn(size))?size:'';
}
export function pipeInputGaps({size,odMm,wallThicknessMm,schedule,pipingClass,material}={}){
 const out=[];
 if(!positive(nominalDn(size)))out.push(['PIPE_SIZE_UNAVAILABLE','Nominal size unavailable']);
 if(!positive(odMm))out.push(['PIPE_OD_UNAVAILABLE','OD unavailable']);
 if(!positive(wallThicknessMm)||(positive(odMm)&&Number(wallThicknessMm)>=Number(odMm)/2))out.push(['PIPE_WALL_UNAVAILABLE','Wall unavailable or incompatible']);
 if(!present(schedule))out.push(['PIPE_SCHEDULE_UNASSIGNED','Schedule unassigned']);
 if(!present(pipingClass))out.push(['PIPE_CLASS_UNASSIGNED','Piping class unassigned']);
 if(!present(material))out.push(['PIPE_MATERIAL_UNASSIGNED','Material unassigned']);
 return out;
}
/**
 * The catalogue record of a part. A tee whose branch was open when it was placed has no record of its own, only the
 * values it was made with; its weight then names the record.
 */
export function catalogueRecordOf(attributes={}){
 if(present(attributes['CATALOGUE-RECORD-ID']))return String(attributes['CATALOGUE-RECORD-ID']);
 try{return String(JSON.parse(attributes['CATALOGUE-FIELD-SOURCES']||'{}').weight?.recordId??'');}catch{return '';}
}
/** Where the declared mass of a part stands in the catalogue: {recordId,doubt}, or null when it was typed. */
export function catalogueMassSource(attributes={}){
 const id=attributes['CATALOGUE-RECORD-ID'];if(placedRecordMass(attributes)!==null)return {recordId:id,doubt:weightDoubt(id,attributes.WEIGHT)};
 if(attributes['DRY-MASS-KG']==null||!attributes['CATALOGUE-FIELD-SOURCES'])return null;
 let weight;try{weight=JSON.parse(attributes['CATALOGUE-FIELD-SOURCES']).weight;}catch{}
 return weight&&weight.sourceValue===Number(attributes['DRY-MASS-KG'])?{recordId:weight.recordId,doubt:weightDoubt(weight.recordId,attributes['DRY-MASS-KG'])}:null;
}
function placedCentreDoubt(a){
 if(!a['CATALOGUE-RECORD-ID']||!a['CATALOGUE-FIELD-SOURCES'])return '';
 try{const s=JSON.parse(a['CATALOGUE-FIELD-SOURCES']);return placedSizeDoubt(a['CATALOGUE-RECORD-ID'],(s.centerToEnd||s.runCenterToEnd)?.sourceValue);}catch{return '';}
}
export function componentQuantityEvidence(c,q){
 const a=c.attributes||{},g=c.geometry||{},isPipe=c.type==='PIPE',support=c.type==='SUPPORT',details=[];
 if(isVisualRouteCorner(c))return {dryMassBasis:'NOT_EVALUATED',quantityInputsMissing:'Visual corner only; physical fitting and quantities unavailable',details:['Visual corner only; physical fitting and quantities unavailable']};
 if(c.type==='PCF_SOURCE_RECORD')return {dryMassBasis:'NOT_EVALUATED',quantityInputsMissing:'Source-only record; physical quantities not evaluated',details:['Source-only record; physical quantities not evaluated']};
 if(isPipe){
  const size=reportedPipeNominalSize(c);
  details.push(...pipeInputGaps({size,odMm:g.odMm,wallThicknessMm:g.wallThicknessMm,schedule:a.SCHEDULE,pipingClass:a['PIPING-CLASS'],material:a['MATERIAL-GRADE']??a.MATERIAL}).map(x=>x[1]));
  if(q.catalogueProcurementMassKg===null)details.push('No sourced pipe stock mass');
 }
 if(support&&q.metalVolumeM3===null)details.push('Support hardware volume unavailable');
 if(c.type==='BOLT'){
  if(!positive(a['BOLT-QUANTITY']))details.push('Bolt quantity unavailable');
  if(!positive(a['BOLT-LENGTH']))details.push('Bolt length unavailable');
 }
 const mass=catalogueMassSource(a),hold=impossibleRowHold(a['CATALOGUE-RECORD-ID']);
 if(mass?.doubt)details.push('Weight not confirmed: '+mass.doubt);
 if(hold)details.push('This fitting is not made: '+placementHoldText(hold));
 else{const doubt=placedCentreDoubt(a);if(doubt)details.push('Size not confirmed: '+doubt);}
 if(q.dryMassKg===null)details.push('Dry mass unavailable');
 if(q.operatingMassKg===null&&!support&&c.type!=='BOLT')details.push('Operating mass inputs incomplete');
 const dryMassBasis=q.dryMassKg===null?'UNKNOWN':a['BOLT-WEIGHT-BASIS']&&c.type==='BOLT'?a['BOLT-WEIGHT-BASIS']:mass?.doubt?'Catalogue mass · not confirmed':mass&&a['DRY-MASS-KG']==null?'Declared mass · see catalogue record':mass&&!a['CATALOGUE-RECORD-ID']?'Mass of the catalogue part with these sizes · '+mass.recordId:a['DRY-MASS-KG']!=null?
  (a['CATALOGUE-RECORD-ID']&&a['CATALOGUE-FIELD-SOURCES']?'Declared mass · see catalogue field trace':'Authored dry mass'):
  'Modeled mass';
 return {dryMassBasis,quantityInputsMissing:details.join(' · '),details};
}
export function inventoryWarningDetails(c,q,solidAssembly,evidence=componentQuantityEvidence(c,q)){
 return [...new Set([...(c.metadata?.warnings||[]),...(c.warnings||[]),...(solidAssembly?.materialWarnings||[]),...(c.attributes?.['ENGINEERING-WARNING']?[c.attributes['ENGINEERING-WARNING']]:[]),...evidence.details,...(c.type==='PIPE'&&(!c.geometry?.ep1||!c.geometry?.ep2)?['Pipe endpoint unavailable']:[])])];
}
