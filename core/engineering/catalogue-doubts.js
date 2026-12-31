// Catalogue rows that contradict themselves (data/catalogue/row-doubts.js). A row that cannot exist is held back from
// placement. A doubtful weight is used as the catalogue states it, and always named as not confirmed.
import {INSIDE_PIPE,BLIND_WEIGHT,OFF_VOLUME} from '../../data/catalogue/row-doubts.js';
const blind=new Set(BLIND_WEIGHT);
/** The hold for a row that cannot exist, else null. */
export function impossibleRowHold(id){
 const found=Object.hasOwn(INSIDE_PIPE,id)?INSIDE_PIPE[id]:null;
 return found?{code:'CENTRE_TO_END_INSIDE_PIPE',centreToEndMm:found[0],pipeOdMm:found[1]}:null;
}
/** Why a row is held back, in words. */
export function placementHoldText(hold){
 return hold?.code==='CENTRE_TO_END_INSIDE_PIPE'?`the catalogue gives a centre-to-end of ${hold.centreToEndMm} mm, which lies inside the pipe of ${hold.pipeOdMm} mm OD`:'weld-neck length conflicts with source stud-bolt column';
}
/**
 * Elbows and tees that earlier versions placed have the record and its weight, but not as their mass. The weight counts
 * for a tee, and for an elbow that was not cut to another angle. Null for any other part.
 */
export function placedRecordMass(attributes={}){
 const id=String(attributes['CATALOGUE-RECORD-ID']??''),kg=Number(attributes.WEIGHT),elbow=/^FITTING\|ELBOW_(45|90)/.exec(id);
 if(attributes['DRY-MASS-KG']!=null||!attributes['CATALOGUE-REVISION']||attributes['CATALOGUE-OVERRIDES']||!(kg>0))return null;
 return /^FITTING\|TEE_/.test(id)||elbow&&Math.abs(Number(attributes.ANGLE)-Number(elbow[1]))<=.01?kg:null;
}
/** Why the weight of a row is not confirmed, or ''. */
export function weightDoubt(id){
 if(blind.has(id))return 'the catalogue gives this weld neck flange the weight of the blind flange';
 return Object.hasOwn(OFF_VOLUME,id)?`the steel in this bend weighs about ${OFF_VOLUME[id]} kg`:'';
}
