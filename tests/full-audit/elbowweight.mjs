import {build} from './job-a.mjs';import {csv} from './lib.mjs';
const j=await build({quiet:true});console.log('=====EW');const r=csv(j.exp('mto').text),h=r.findIndex(x=>x.length>20),H=r[h];console.log(H.length,H.join('|'));
for(const x of r.slice(h+1)){const o={};H.forEach((k,i)=>{if(x[i])o[k]=x[i];});console.log(JSON.stringify(o).slice(0,900));}
