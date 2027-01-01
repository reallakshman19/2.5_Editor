// Looks for rows of the catalogue that contradict themselves. In the pinned source there are 127; the corrections of
// tools/catalogue-corrections settle them all, so a row that is found here is a new one: look up its value, never guess it.
//   node tools/check-catalogue-rows.mjs    exit 1 when there is one
import {readFile} from 'node:fs/promises';
import {createCatalogueLibrary} from '../data/catalogue/library.js';
const SNAPSHOT=new URL('../data/catalogue/snapshot/',import.meta.url);
const STEEL_KG_MM3=7850e-9,round=v=>Number(v.toPrecision(3));

export async function findDoubtfulRows(library){
 const [pipes,fittings,flanges]=await Promise.all(['PIPE','FITTING','FLANGE'].map(f=>library.loadFamily(f)));
 const od=new Map(pipes.map(r=>[r.size,r.odMm])),wall=new Map(pipes.filter(r=>r.wallThicknessMm>0).map(r=>[r.size+'|'+r.schedule,r]));
 // The bend radius is the centre-to-end of the 90 degree elbow; the 45 degree ones below NPS 1 have straight ends besides.
 const radius=new Map(fittings.filter(r=>r.component==='ELBOW'&&r.endType==='BW'&&Number(r.angle)===90&&r.centerToEnd>0).map(r=>[r.subtype+r.size,r.centerToEnd]));
 const insidePipe={},blindWeight=[],offVolume={};
 for(const r of fittings){
  // At 90 degrees the centre-to-end of a socket weld or threaded fitting has to reach past half the pipe.
  if(['SOCKET_WELD','THREADED'].includes(r.endType)&&['ELBOW','TEE'].includes(r.component)&&Number(r.angle)!==45){
   const reach=r.component==='TEE'?r.length/2:r.centerToEnd??r.length;if(reach>0&&reach<od.get(r.size)/2)insidePipe[r.id]=[reach,od.get(r.size)];
  }
  // A butt weld elbow is a bent pipe: pi (OD - t) t along its centre line, in steel.
  if(r.component==='ELBOW'&&r.endType==='BW'&&r.weight>0){
   const pipe=wall.get(r.size+'|'+r.schedule);if(!pipe)continue;
   const length=(radius.get(r.subtype+r.size)??0)*Number(r.angle)*Math.PI/180;if(!length)continue;const kg=Math.PI*(pipe.odMm-pipe.wallThicknessMm)*pipe.wallThicknessMm*length*STEEL_KG_MM3;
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
export const snapshotLibrary=()=>createCatalogueLibrary({read:async name=>JSON.parse(await readFile(new URL(name,SNAPSHOT),'utf8'))});

if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 const found=await findDoubtfulRows(snapshotLibrary()),all=[...Object.keys(found.insidePipe),...found.blindWeight,...Object.keys(found.offVolume)];
 if(all.length){console.error(all.length+' catalogue rows contradict themselves:\n'+all.join('\n'));process.exitCode=1;}else console.log('No catalogue row contradicts itself.');
}
