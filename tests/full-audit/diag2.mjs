// Where the network check says ends are open on the correct job, and what the other checks (topology fix, export review) say on known faults.
import {check} from './diag.mjs';import {build} from './job-a.mjs';import {open,PIPE} from './lib.mjs';
import {reviewEngineeringExport} from '../../core/engineering/export-preflight-review.js';import {inspectTopoFix} from '../../core/engineering/topofix-port-audit.js';
const j=await build({quiet:true}),m=j.m(),r=await check(m);
console.log('=====DIAG2');for(const x of r.rows){const R=m.routes.find(q=>q.id===x.routeId),n=R?.nodes.find(q=>q.id===x.entityId);console.log(x.code,R?.pipeline||R?.name,n&&[n.x,n.y,n.z].map(Math.round).join(),x.entityId.slice(0,12));}
for(const R of m.routes)console.log('route',(R.segments||[]).map(s=>s.id.slice(0,4)+':'+s.a?.slice(0,6)+'-'+s.b?.slice(0,6)).join(' '),'\n  eng',(R.engineering||[]).map(e=>e.type+JSON.stringify(Object.keys(e.ports||{}))).join(' '));
const short=v=>JSON.stringify(v,(k,x)=>Array.isArray(x)&&x.length>5?x.slice(0,5).concat('…'+x.length):x)?.slice(0,900);
const T=async(n,...l)=>{const j=open();for(const x of l)await j.run(x);const m=j.m();console.log('\n#',n);try{console.log('  topofix',short(inspectTopoFix(m,25)));}catch(e){console.log('  topofix ERR',e.message);}try{console.log('  review',short(await reviewEngineeringExport(m,'pcf')));}catch(e){console.log('  review ERR',e.message);}};
await T('gap 3 mm','POLYLINE 0,0,0 2000,0,0'+PIPE('L-1',150),'POLYLINE 2003,0,0 4000,0,0'+PIPE('L-1',150));
await T('same pipe twice','POLYLINE 0,0,0 2000,0,0'+PIPE('L-1',150),'POLYLINE 0,0,0 2000,0,0'+PIPE('L-2',150));
await T('sizes differ','POLYLINE 0,0,0 2000,0,0'+PIPE('L-1',150),'POLYLINE 2000,0,0 4000,0,0'+PIPE('L-1',100));
console.log('\n# job A');console.log(short(inspectTopoFix(m,25)));console.log(short(await reviewEngineeringExport(m,'pcf')));
