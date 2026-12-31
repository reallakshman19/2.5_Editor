// Looks for rows of the pinned catalogue that contradict themselves, and writes them to data/catalogue/row-doubts.js.
// Nothing here corrects a value: a row that cannot exist is held back from placement, a weight that cannot be right is
// marked as not confirmed until someone has compared it with the standard.
//   node tools/check-catalogue-rows.mjs          compare with the file (exit 1 when it differs)
//   node tools/check-catalogue-rows.mjs --write  write the file
import {readFile,writeFile} from 'node:fs/promises';
import {createCatalogueLibrary} from '../data/catalogue/library.js';
import {PCD_REVISION} from '../data/catalogue/source-pin.js';
const SNAPSHOT=new URL('../data/catalogue/snapshot/',import.meta.url),TARGET=new URL('../data/catalogue/row-doubts.js',import.meta.url);
const STEEL_KG_MM3=7850e-9,round=v=>Number(v.toPrecision(3));

export async function findDoubtfulRows(library){
 const [pipes,fittings,flanges]=await Promise.all(['PIPE','FITTING','FLANGE'].map(f=>library.loadFamily(f)));
 const od=new Map(pipes.map(r=>[r.size,r.odMm])),wall=new Map(pipes.filter(r=>r.wallThicknessMm>0).map(r=>[r.size+'|'+r.schedule,r]));
 const insidePipe={},blindWeight=[],offVolume={};
 for(const r of fittings){
  // At 90 degrees the centre-to-end of a socket weld or threaded fitting has to reach past half the pipe.
  if(['SOCKET_WELD','THREADED'].includes(r.endType)&&['ELBOW','TEE'].includes(r.component)&&Number(r.angle)!==45){
   const reach=r.component==='TEE'?r.length/2:r.centerToEnd??r.length;if(reach>0&&reach<od.get(r.size)/2)insidePipe[r.id]=[reach,od.get(r.size)];
  }
  // A butt weld elbow is a bent pipe: pi (OD - t) t along its centre line, in steel.
  if(r.component==='ELBOW'&&r.endType==='BW'&&r.weight>0){
   const pipe=wall.get(r.size+'|'+r.schedule);if(!pipe)continue;
   const a=Number(r.angle)*Math.PI/180,length=(r.centerToEnd??r.length)/Math.tan(a/2)*a,kg=Math.PI*(pipe.odMm-pipe.wallThicknessMm)*pipe.wallThicknessMm*length*STEEL_KG_MM3;
   if(Math.abs(r.weight/kg-1)>.3)offVolume[r.id]=round(kg);
  }
 }
 // A whole class in which every weld neck flange weighs exactly what the blind flange of its size weighs.
 const key=r=>[r.standard,r.rating,r.size,r.facing].join('|'),blind=new Map(flanges.filter(r=>r.subtype==='BLIND').map(r=>[key(r),r.weight])),series={};
 for(const r of flanges)if(r.subtype==='WN'&&r.weight>0)(series[r.standard+'|'+r.rating]??=[]).push(r);
 for(const rows of Object.values(series))if(rows.every(r=>blind.get(key(r))===r.weight))blindWeight.push(...rows.map(r=>r.id));
 const sorted=o=>Object.fromEntries(Object.entries(o).sort(([a],[b])=>a<b?-1:1));
 return {insidePipe:sorted(insidePipe),blindWeight:blindWeight.sort(),offVolume:sorted(offVolume)};
}
const lines=(open,entries,close)=>open+'\n '+entries.join(',\n ')+'\n'+close,object=o=>lines('{',Object.entries(o).map(([k,v])=>JSON.stringify(k)+':'+JSON.stringify(v)),'}');
export const source=found=>`// Written by tools/check-catalogue-rows.mjs from PipeComponentData ${PCD_REVISION.slice(0,12)}. Do not edit by hand.
// To confirm a weight, correct it in PipeComponentData or show there that it is right, then run the tool again.
/** Socket weld elbows and tees whose centre-to-end lies inside the pipe: [centre-to-end, pipe OD] in mm. */
export const INSIDE_PIPE=${object(found.insidePipe)};
/** Weld neck flanges that carry the weight of the blind flange. */
export const BLIND_WEIGHT=${lines('[',found.blindWeight.map(id=>JSON.stringify(id)),']')};
/** Butt weld elbows whose weight is more than 30 % off the steel in the bend: that steel in kg. */
export const OFF_VOLUME=${object(found.offVolume)};
`;
export const snapshotLibrary=()=>createCatalogueLibrary({read:async name=>JSON.parse(await readFile(new URL(name,SNAPSHOT),'utf8'))});

if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 const text=source(await findDoubtfulRows(snapshotLibrary()));
 if(process.argv.includes('--write'))await writeFile(TARGET,text);
 else if(await readFile(TARGET,'utf8')!==text){console.error('data/catalogue/row-doubts.js does not match the catalogue. Run node tools/check-catalogue-rows.mjs --write');process.exitCode=1;}
}
