// Bolts of ASME flanges are ordered by their inch size. The flange table also has an ISO metric bolt for the same hole;
// one joint has one bolt, so the inch size counts wherever the table gives it.
const EIGHTH=25.4/8;
/** 3/4 is 19.05 mm and 1-1/8 is 28.575 mm; null for anything else. */
export function boltInchesToMm(text){
 const m=/^(?:(\d+)(?:[-+ ]|$))?(?:(\d+)\/(\d+))?$/.exec(String(text??'').trim());if(!m||m[1]===undefined&&m[2]===undefined||Number(m[3])===0)return null;
 const mm=(Number(m[1]||0)+(m[2]?Number(m[2])/Number(m[3]):0))*25.4;return mm>0?Number(mm.toFixed(4)):null;
}
/** The inch size that a diameter in mm is, or '' for a metric bolt. No metric bolt lies this close to an eighth of an inch. */
export function boltMmToInches(mm){
 const n=Math.round(Number(mm)/EIGHTH);if(!(n>=3)||Math.abs(n*EIGHTH-Number(mm))>.011)return '';
 let part=n%8,of=8;while(part&&part%2===0){part/=2;of/=2;}return [Math.floor(n/8)||'',part?part+'/'+of:''].filter(Boolean).join('-');
}
