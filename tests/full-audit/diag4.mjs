import {build} from './job-a.mjs';import {check} from './diag.mjs';
const j=await build({quiet:true}),m=j.m();console.log('=====DIAG4',Object.entries(m).map(([k,v])=>k+':'+(Array.isArray(v)?v.length:typeof v)).join(' '));console.log(JSON.stringify(m.components[0]).slice(0,1800));
console.log(JSON.stringify(m.routes[0].convertedBendNodes));
console.log(JSON.stringify(m.components[0].metadata).slice(-900));
