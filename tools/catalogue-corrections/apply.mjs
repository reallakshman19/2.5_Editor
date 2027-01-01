// Corrections to the pinned catalogue, applied when its snapshot is written. Every value comes from a published document
// (published.json) or from a published rule, and carries where it stands. A value for which no source was found is
// withdrawn, never estimated. The file of the pinned catalogue itself is not touched.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {npsToDn} from '../../core/engineering/nominal-size.js';
const text=name=>readFile(new URL(name,import.meta.url),'utf8').then(v=>v.replace(/\r\n/g,'\n'));
const [table,...rules]=await Promise.all(['./published.json','./apply.mjs','../catalogue-additions/valve-weights.csv','../catalogue-additions/valves.mjs'].map(text)),published=JSON.parse(table);
/** Changes with the tables and the rules, the added valves too, so a snapshot that was written with others is written again. */
export const CORRECTIONS_VERSION=createHash('sha256').update([table,...rules].join('\0')).digest('hex').slice(0,16);
const KG_PER_LB=.45359237,MM_PER_IN=25.4,STEEL=7850e-9;
const round=(v,d=3)=>Number(v.toFixed(d)),inches=s=>String(s).split('+').reduce((n,p)=>{const [a,b]=p.split('/');return n+(b?a/b:Number(a));},0);
const value=(row,key,group='dimensions')=>{const v=row[group]?.[key]??row[key],n=v&&typeof v==='object'?v.value:v;return typeof n==='number'&&Number.isFinite(n)?n:null;};
const document=(key,page)=>published.documents[key].document+(page?', p. '+page:'');
const ROUTE={weightKg:'weights'};

/** Writes the corrected value over the old one and keeps both in the list of changes. */
function correct(row,key,now,why,changes,{basis='PUBLISHED_VALUE',unit=key==='weightKg'?'kg':'mm'}={}){
 const group=ROUTE[key]||'dimensions',was=value(row,key,group);if(was===now)return row;
 const next={...row},entry={value:now,basis:now===null?'UNAVAILABLE':basis,unit,sourceColumn:why,correction:{was,why}};
 if(row[group]&&typeof row[group]==='object')next[group]={...row[group],[key]:entry};else next[key]=entry;
 const own=changes.get(row.id)||{};own[key]=[was,now,why];changes.set(row.id,own);return next;
}
function forged(row,changes,capEnd){
 if(row.endType!=='SOCKET_WELD')return row;
 const column=published.forgedSizes.indexOf(row.nps),table=published.forgedWeightsLb[row.subtype],cl=String(row.schedule);if(column<0||!table?.[cl])return row;
 const lb=table[cl][column],made=lb!==null,size=published.forgedCentreToSocketIn[row.subtype],own=size?.[cl]?.[row.nps];
 let next=row;
 if(own)next=correct(next,'centerToEndMm',round(own*MM_PER_IN,2),document('BF',size.page)+' (maker’s size, not in ASME B16.11)',changes);
 // The pinned catalogue put the laying length of a coupling where its own table says "not available".
 else if(size&&row.dimensions?.centerToEndMm&&!capEnd.stated){
  next=correct(next,'centerToEndMm',null,'the source table gives no centre-to-end for this size and class',changes);
  next={...next,placementHold:{code:'SIZE_NOT_MADE',nps:row.nps,classRating:cl}};
 }
 if(row.subtype==='CAP')next=correct(next,'centerToEndMm',capEnd.value,'column CapEndWallThk of the source table (the centre-to-end of an elbow stood here)',changes,{basis:'SOURCE_VALUE'});
 return correct(next,'weightKg',made?round(lb*KG_PER_LB):null,made?document('BF',table.page):'no published weight was found',changes);
}
/** The published weights of steel bends and fittings follow the pipe: Righton Blackburns, weight multiplication factors. */
function pipeTable(pipes){
 const table=new Map();for(const p of pipes){const od=value(p,'odMm'),wall=value(p,'wallMm');if(od>0&&wall>0)table.set(p.nps+'|'+p.schedule,Math.PI*(od-wall)*wall*STEEL);}
 return (nps,schedule)=>table.get(nps+'|'+schedule)??null;
}
const BEND='calculated: pipe weight per metre x length of the bend',FACTOR='calculated: weight of the standard wall x ratio of the pipe weights ('+published.documents.RB.document+')',
 NO_PIPE='the pipe table (ASME B36.10M) has no wall for this size and schedule';
const off=(was,kg)=>{const d=Math.abs(was/kg-1);return d>.3||d>.15&&Math.abs(was-kg)>=.05;};
/** The columns of the pinned catalogue that hold no weights of their own, found by their pattern. */
const SERIES={CAP:['10','100','120','140','80S'],TEE_STRAIGHT:['10','30']},TYPED_WRONG=new Set(['CAP|80|0+1/2','CAP|XS|0+1/2','TEE_STRAIGHT|5|0+1/2','TEE_STRAIGHT|5S|0+1/2']);
function buttWeld(rows,kgPerMm,changes){
 const buttWelded=r=>/\/Ftbw\//.test(r.source||r.provenance?.source||''),schedule=r=>String(r.schedule??r.largeSchedule??''),nps=r=>String(r.nps??r.largeNps).split('x')[0];
 const kind=r=>r.reducerType?'REDUCER|'+r.reducerType:r.subtype,pair=r=>kind(r)+'|'+(r.largeNps??r.nps)+'|'+(r.smallNps??r.branchNps??'');
 const radius=new Map(),standard=new Map();
 for(const r of rows)if(buttWelded(r)){
  const m=/^ELBOW_90(_SR)?$/.exec(r.subtype||'');if(m&&value(r,'centerToEndMm'))radius.set((m[1]?'SR':'LR')+nps(r),value(r,'centerToEndMm'));
  if(schedule(r)==='STD'&&value(r,'weightKg','weights')>0)standard.set(pair(r),value(r,'weightKg','weights'));
 }
 return rows.map(row=>{
  const was=value(row,'weightKg','weights');if(!buttWelded(row)||!(was>0))return row;
  const size=nps(row),sch=schedule(row),pipe=kgPerMm(size,sch),std=kgPerMm(size,'STD'),turn=/^(?:ELBOW_(45|90)|RETURN_180)(?:_(LR|SR))?$/.exec(row.subtype||''),other=/^(?:CAP|TEE_STRAIGHT|TEE_REDUCING)$/.test(row.subtype||'')||row.reducerType;
  if(!turn&&!other)return row;
  if(pipe===null)return inches(size)<=12&&/^\d+$/.test(sch)?correct(row,'weightKg',null,NO_PIPE,changes):row;
  if(turn){
   const r=radius.get((turn[2]||'LR')+size);if(!r)return row;
   const kg=pipe*r*(turn[1]?Number(turn[1]):180)*Math.PI/180;return off(was,kg)?correct(row,'weightKg',Number(kg.toPrecision(3)),BEND,changes,{basis:'CALCULATED'}):row;
  }
  const base=standard.get(pair(row));if(!base||!std||sch==='STD')return row;
  const kg=base*pipe/std,copied=Math.abs(was/base-1)<.01&&Math.abs(pipe/std-1)>.15,listed=SERIES[row.subtype]?.includes(sch)||TYPED_WRONG.has([row.subtype,sch,size].join('|'));
  return (copied||listed)&&off(was,kg)?correct(row,'weightKg',Number(kg.toPrecision(3)),FACTOR,changes,{basis:'CALCULATED'}):row;
 });
}
/**
 * The stud lengths that the flange tables of the pinned catalogue have beside each size, which its own records leave out.
 * For ASME B16.5 the length is that of a pair. For B16.47 it is that of a weld neck flange with its blind: two weld neck
 * flanges need less by the difference of the two plates.
 */
function studs(row,cells){
 if(!['WN','SO'].includes(row.subtype)||!['RF','RTJ'].includes(row.facing)||row.unitSystem!=='METRIC')return row;
 const large=/B16\.47/.test(row.standard||''),length=cells(...(row.facing==='RTJ'?['rtj sb len']:['rf sb length','bolt length mm','bolt length'])),plate=cells('thickness'),blind=cells('bld thk','Blind Thick c2');
 if(!(length>0)||large&&!(plate>0&&blind>=plate))return row;
 return {...row,studLengthMm:large?Math.ceil((length-(blind-plate))/5)*5:length,studLengthBlindMm:length};
}
/** DN 130 for NPS 5 and a DN one step up for some large flanges: ASME B36.10M has one DN for each NPS. */
function nominal(row,changes){
 const nps=String(row.nps??''),dn=npsToDn(inches(nps));if(!dn||!row.dn||Number(row.dn)===dn||/BUSHING|SWAGE|NIPPLE|STREET/.test(row.subtype||''))return row;
 const own=changes.get(row.id)||{};own.dn=[row.dn,dn,'ASME B36.10M: NPS '+nps+' is DN '+dn];changes.set(row.id,own);return {...row,dn};
}
/**
 * @param families {PIPE:rows,FITTING:rows,...} of the pinned catalogue
 * @param readSource reads a source table of the pinned catalogue by its path
 * @returns {families,changes}: the corrected rows, and for each changed record {field:[was,now,why]}
 */
export async function applyCatalogueCorrections(families,readSource){
 const changes=new Map(),out={...families},tables=new Map(),kgPerMm=pipeTable(families.PIPE);
 const table=async source=>{if(!tables.has(source))tables.set(source,(await readSource(source)).split(/\r?\n/).map(l=>l.split(',').map(x=>x.trim())));return tables.get(source);};
 const cell=async(row,...names)=>{const t=await table(row.source),i=t[1].findIndex(h=>names.includes(h));return Number(t[(row.sourceRowNumber??row.sourceRow)-1]?.[i]);};
 const fittings=[];
 for(const row of families.FITTING){
  let end={};
  if(row.endType==='SOCKET_WELD'){
   const length=await cell(row,...(row.subtype==='CAP'?['CapEndWallThk']:row.subtype==='ELBOW_45'?['45degEll_CtoE']:['CtrToEnd','Ctr To End']));
   end={value:length>0?length:null,stated:length>0};
  }
  fittings.push(forged(row,changes,end));
 }
 out.FITTING=fittings;
 const welded=buttWeld([...out.FITTING,...families.REDUCER],kgPerMm,changes);out.FITTING=welded.slice(0,fittings.length);out.REDUCER=welded.slice(fittings.length);
 for(const row of families.FLANGE)await table(row.source);
 out.FLANGE=families.FLANGE.map(row=>{
  const lb=published.weldNeckA400Lb[row.nps];
  const t=tables.get(row.source),line=t[(row.sourceRowNumber??row.sourceRow)-1]||[];
  if(line[0]===row.nps)row=studs(row,(...names)=>Number(line[t[1].findIndex(h=>names.includes(h))]));
  return lb&&row.subtype==='WN'&&/Series A/.test(row.standard||'')&&String(row.classRating)==='400'?correct(row,'weightKg',round(lb*KG_PER_LB,1),document('TF',published.weldNeckA400Lb.page),changes):row;
 });
 for(const family of Object.keys(out))if(family!=='PIPE')out[family]=out[family].map(row=>nominal(row,changes));
 return {families:out,changes};
}
