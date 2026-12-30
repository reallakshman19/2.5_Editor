// What Check says about jobs whose faults are known beforehand.
import {EngineeringDiagnostics} from '../../core/engineering/network-diagnostics.js';import {open,PIPE,show} from './lib.mjs';import {build} from './job-a.mjs';import {partsAgree} from '../../core/engineering/parts-agree.js';
export async function check(m){const d=new EngineeringDiagnostics();for(const r of m.routes)d.updateRoute(r);d.updateInline?.(m.components||[]);d.updateConnections(m.connections||[]);return d.result();}
const p=r=>JSON.stringify(r,(k,v)=>Array.isArray(v)&&v.length>6?v.slice(0,6).concat('…'+v.length):v).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g,'id').slice(0,1500);
const j=await build({quiet:true});console.log('JOB A (expect 1 network, 3 open flange faces) ',p(await check(j.m())));
const T=async(n,...l)=>{const j=open();for(const x of l){const [o]=await j.run(x);if(/^ERROR/.test(o))console.log('   ',o);}const r=await check(j.m());console.log('\n'+n,'\n  ',p(r).slice(0,900),'\n   agree:',partsAgree(j.m()).map(f=>f.text).join(' ; ').slice(0,300));};
await T('two pipes crossing in the same plane, not joined (expect a clash)','POLYLINE 0,0,0 2000,0,0'+PIPE('L-1',150),'POLYLINE 1000,-1000,0 1000,1000,0'+PIPE('L-2',150));
await T('the same pipe drawn twice (expect a duplicate)','POLYLINE 0,0,0 2000,0,0'+PIPE('L-1',150),'POLYLINE 0,0,0 2000,0,0'+PIPE('L-2',150));
await T('gap of 3 mm between two pipes of one line (expect a near miss)','POLYLINE 0,0,0 2000,0,0'+PIPE('L-1',150),'POLYLINE 2003,0,0 4000,0,0'+PIPE('L-1',150));
await T('CL150 pipe joined to CL300 pipe end to end','POLYLINE 0,0,0 2000,0,0'+PIPE('L-1',150,'40','150'),'POLYLINE 2000,0,0 4000,0,0'+PIPE('L-2',150,'40','300'));
await T('DN150 joined to DN100 without a reducer','POLYLINE 0,0,0 2000,0,0'+PIPE('L-1',150),'POLYLINE 2000,0,0 4000,0,0'+PIPE('L-2',100));
await T('two lines and two supports with the same number','POLYLINE 0,0,0 2000,0,0'+PIPE('L-1',150),'POLYLINE 0,900,0 2000,900,0'+PIPE('L-1',100),'PLACE SUPPORT 100,0,0 TYPE=REST NAME=PS-1','PLACE SUPPORT 100,900,0 TYPE=REST NAME=PS-1');
await T('schedule and size that do not exist','POLYLINE 0,0,0 2000,0,0'+PIPE('L-1',137,'999','175'));
console.log('\nconnections in job A',j.m().connections?.length);
const r=await check(j.m());console.log(r.counts,r.networkCount,r.rows.filter(x=>x.code!=='').map(x=>x.code+' '+(x.detail||'').slice(0,60)));
const c=await import('../../core/engineering/export-preflight-review.js');console.log(Object.keys(c));
