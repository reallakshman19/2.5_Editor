// Flanged valves that the pinned catalogue does not have: ball valves by bore and pattern, the larger globe valves, triple
// offset butterfly valves, ESDV and XCV. The table is docs/LoadCalc/valve-weights.csv of PipingTools_Analysis, which took
// it from the component weights of LOADCALC. Its README calls these typical weights, not those of a manufacturer, rejects
// one of them and names those that step down in size; every such doubt stands on the row. No row of the pin is changed.
import {readFile} from 'node:fs/promises';
export const VALVE_SOURCE=Object.freeze({repository:'PipingTools_Analysis',revision:'bc6671e',path:'docs/LoadCalc/valve-weights.csv',upstream:'LOADCALC src/master-data/wtValveweights.json at e420801'});
export const TYPICAL='Typical weight of the LOADCALC list, not that of a manufacturer. Use the weight of the vendor when you have it.';
const TYPES={'Flanged Ball Valve -Full Bore':'BALL_FULL_BORE','Flanged Ball Valve-Reduced Bore':'BALL_REDUCED_BORE','Flanged Ball Valve -Short Pattern':'BALL_SHORT_PATTERN','Flanged Globe Valve':'GLOBE','Triple Offset Flanged Butterfly valve':'BUTTERFLY_TRIPLE_OFFSET','Instrument-ESDV/UZV':'ESDV','Instrument-XCV':'XCV'};
const HEAD='TypeDesc,NPS,DN,Class,RF-F/F,RTJ F/F,RF/RTJ KG,BW KG',LARGE_DN=350;
const number=s=>/^\d+(\.\d+)?$/.test(s||'')&&Number(s)>0?Number(s):null;
/** The rows of the table in the form of the pinned catalogue, and for each row whose weight is in doubt the reason. */
export function valveRows(text){
 const [head,...lines]=text.replace(/^\uFEFF/,'').split(/\r?\n/).map(l=>l.trim());if(head!==HEAD)throw Error('Unexpected columns in the valve table');
 const seen=new Set(),doubts={},records=lines.flatMap((l,i)=>{if(!l)return [];const c=l.split(',').map(x=>x.trim()),[name,nps,dn,cl]=c,type=TYPES[name],key=[type,nps,cl].join('|');
  if(!type||c.length!==8||!/^(\d+|\d+\+\d+\/\d+)$/.test(nps)||!number(dn)||!/^(150|300|600|900|1500|2500)$/.test(cl)||!number(c[6])||seen.has(key))throw Error('Line '+(i+2)+' of the valve table cannot be read');
  seen.add(key);return [{type,nps,dn:Number(dn),cl,line:i+2,rf:number(c[4]),rtj:number(c[5]),kg:number(c[6]),weld:number(c[7]),cells:c}];});
 const rejected=r=>r.weld>r.kg;
 const rows=records.flatMap(r=>{
  const same=records.filter(o=>o.type===r.type&&o.cl===r.cl&&o!==r&&!rejected(o)),heavier=same.filter(o=>o.dn<r.dn&&o.kg>r.kg).sort((a,b)=>b.dn-a.dn)[0],equal=r.dn>=LARGE_DN&&same.filter(o=>o.kg===r.kg).sort((a,b)=>a.dn-b.dn)[0];
  const issue=rejected(r)?`the list gives ${r.kg} kg with flanges but ${r.weld} kg with butt weld ends, so the weight is left out`:heavier?`the list gives the smaller NPS ${heavier.nps.replace(/^0\+/,"").replace("+","-")} more weight (${heavier.kg} kg)`:equal?`the list gives NPS ${equal.nps.replace("+","-")} the same weight`:'';
  const fact=(value,unit,column)=>({value,unit,basis:value===null?'UNAVAILABLE':'SOURCE_VALUE',sourceColumn:HEAD.split(',')[column],sourceColumnNumber:column+1,sourceCell:r.cells[column]});
  // One weight covers both faces. A ring joint row needs a ring joint length.
  return (r.rtj?['RF','RTJ']:['RF']).map(facing=>{
   const id=['VALVE',r.type,'FLANGED','NPS'+r.nps,'CL'+r.cl,facing].join('|'),kg=rejected(r)?null:r.kg,length=facing==='RF'?r.rf:r.rtj;
   if(issue&&kg!==null)doubts[id]=[kg,issue];
   const origin={source:`${VALVE_SOURCE.repository}@${VALVE_SOURCE.revision}:${VALVE_SOURCE.path}`,sourceRowNumber:r.line,datasetVersion:'loadcalc-valves/'+VALVE_SOURCE.revision,dataStatus:length&&kg?'READY':'PARTIAL'};
   return {id,componentType:'VALVE',valveType:r.type,endType:'FLANGED',classRating:r.cl,facing,nps:r.nps,dn:r.dn,...origin,
    dimensions:{faceToFaceRfMm:fact(r.rf,'mm',4),faceToFaceRtjMm:fact(r.rtj,'mm',5)},weights:{rfRtjKg:fact(kg,'kg',6)},notes:[...(kg?[TYPICAL]:[]),...(issue?[`Weight in doubt: ${issue}.`]:[])],provenance:{...origin,upstream:VALVE_SOURCE.upstream}};
  });
 });
 return {rows,doubts};
}
export const readValveRows=async()=>valveRows(await readFile(new URL('./valve-weights.csv',import.meta.url),'utf8'));
