import {build} from './job-a.mjs';import {open,PIPE} from './lib.mjs';import {inspectTopoFix} from '../../core/engineering/topofix-port-audit.js';import {reviewEngineeringExport} from '../../core/engineering/export-preflight-review.js';
const j=await build({quiet:true}),m=j.m();console.log('=====DIAG3');const R=m.routes[0];console.log(Object.entries(R).map(([k,v])=>k+':'+(Array.isArray(v)?v.length:typeof v)).join(' '));console.log(JSON.stringify(R.smartElbows||R.bends||R.autoBends||'').slice(0,700));console.log(JSON.stringify(R.segments[0]).slice(0,500));
const short=v=>JSON.stringify(v,(k,x)=>k==='portOptions'?undefined:Array.isArray(x)&&x.length>4?x.slice(0,4).concat('…'+x.length):x)?.slice(0,1500);
const T=async(n,m)=>{console.log('\n#',n);console.log('  topofix',short(inspectTopoFix(m,25)));const r=await reviewEngineeringExport({model:m,format:'PCF'});console.log('  review',JSON.stringify(r.counts),r.findings.slice(0,8).map(f=>f.text).join(' | ').slice(0,600));};
const mk=async(...l)=>{const j=open();for(const x of l)await j.run(x);return j.m();};
await T('gap 3 mm',await mk('POLYLINE 0,0,0 2000,0,0'+PIPE('L-1',150),'POLYLINE 2003,0,0 4000,0,0'+PIPE('L-1',150)));
await T('same pipe twice',await mk('POLYLINE 0,0,0 2000,0,0'+PIPE('L-1',150),'POLYLINE 0,0,0 2000,0,0'+PIPE('L-2',150)));
await T('sizes differ',await mk('POLYLINE 0,0,0 2000,0,0'+PIPE('L-1',150),'POLYLINE 2000,0,0 4000,0,0'+PIPE('L-1',100)));
await T('job A',m);
