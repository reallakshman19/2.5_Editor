// Records of the pinned catalogue that were corrected from a published source (tools/catalogue-corrections). The list
// comes with the catalogue, so a part that an earlier version placed with the old value can still be told apart.
let reasons=[],changes={},doubts={};
/** Called by the library when the catalogue is read. */
export function registerCatalogueCorrections(list){reasons=list?.reasons||[];changes=list?.changes||{};doubts=list?.doubts||{};}
const change=(id,field)=>{const c=Object.hasOwn(changes,id)?changes[id][field]:null;return c?{was:c[0],now:c[1],why:reasons[c[2]]||''}:null;};
/** The hold for a part that no standard and no maker lists, else null. */
export function impossibleRowHold(id){
 const size=change(id,'centerToEndMm');if(!size||size.now!==null)return null;
 const [,,,nps,cl]=String(id).split('|');return /^NPS/.test(nps||'')&&!/\|CAP\|/.test(id)?{code:'SIZE_NOT_MADE',nps:nps.slice(3),classRating:String(cl||'').slice(2)}:null;
}
/** A fitting that was placed with a centre-to-end that the catalogue has since corrected, in words, else ''. */
export function placedSizeDoubt(id,placedMm){
 const size=change(id,'centerToEndMm');
 return size&&size.now!==null&&Math.abs(Number(placedMm)-size.was)<.01?`placed with a centre-to-end of ${size.was} mm; the corrected catalogue gives ${size.now} mm (${size.why}). Place it again`:'';
}
/** Why a row is held back, in words. */
export function placementHoldText(hold){
 return hold?.code==='SIZE_NOT_MADE'?`neither ASME B16.11 nor the maker's catalogue lists NPS ${hold.nps} in class ${hold.classRating}`:'weld-neck length conflicts with source stud-bolt column';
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
/** Why the weight that a part was placed with is not confirmed, or ''. */
export function weightDoubt(id,kg){
 // A weight that the source itself puts in doubt.
 if(Object.hasOwn(doubts,id)&&Math.abs(Number(kg)-doubts[id][0])<=1e-6)return doubts[id][1];
 const weight=change(id,'weightKg');if(!weight||Math.abs(Number(kg)-weight.was)>1e-6)return '';
 return weight.now===null?`the earlier catalogue weight of ${weight.was} kg was withdrawn: ${weight.why}`:`the earlier catalogue weight of ${weight.was} kg was corrected to ${weight.now} kg (${weight.why}). Place the part again to take it`;
}
/** What a reader of a catalogue row has to know: notes of its source, and where each corrected value comes from. */
export function correctionNotes(row){
 const words={weight:['Weight','kg'],centerToEnd:['Centre-to-end','mm'],runCenterToEnd:['Centre-to-end','mm'],endFittingLengthMm:['Length beyond the pipe','mm']};
 return [...(row?.sourceNotes||[]),...Object.entries(words).flatMap(([field,[name,unit]])=>{const c=row?.fieldSources?.[field]?.correction;return c?[`${name} ${row[field]} ${unit}: ${c.why}. The source table says ${c.was??'nothing'}${c.was==null?'':' '+unit}.`]:[];})];
}
