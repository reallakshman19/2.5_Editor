import {open,show,csv,PIPE} from './lib.mjs';import {partsAgree} from '../../core/engineering/parts-agree.js';
const L=j=>j.m().routes.map(r=>{const n=new Map(r.nodes.map(n=>[n.id,n]));return r.segments.filter(s=>!s.kind||s.kind==='PIPE').reduce((t,s)=>{const a=n.get(s.from),b=n.get(s.to);return t+Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);},0).toFixed(1)}).join('+');
const parts=j=>j.m().routes.flatMap(r=>r.engineering||[]).map(e=>e.type+(e.payload.size||'')).join(',');
const T=async(name,lines)=>{const j=open();console.log('\n## '+name);let i=0;for(const l of lines){if(typeof l==='function'){await l(j);continue;}const [r]=await j.run(l);console.log('  > '+l.slice(0,110)+' => '+r.slice(0,230)+'  | pipe '+L(j)+' | '+parts(j));}
 const f=partsAgree(j.m());if(f.length)console.log('  AGREE-CHECK: '+f.map(x=>x.text).join(' ; ').slice(0,500));return j;};
await T('two valves overlapping',['POLYLINE 0,0,0 3000,0,0'+PIPE('L-1',150),'PLACE VALVE 1000,0,0','PLACE VALVE 1200,0,0','PLACE VALVE 1450,0,0','PLACE VALVE 1498.6,0,0','PLACE VALVE 1500,0,0']);
await T('very short stub between fittings',['POLYLINE 0,0,0 3000,0,0'+PIPE('L-1',150),'PLACE VALVE 1000,0,0','PLACE TEE 1395,0,0 BRANCH=100 DIRECTION=0,1,0','PLACE TEE 1410,0,0 BRANCH=100 DIRECTION=0,1,0']);
await T('zero-length and double points',['POLYLINE 0,0,0 0,0,0'+PIPE('L-1',150),'POLYLINE 0,0,0 1000,0,0 1000,0,0 2000,0,0'+PIPE('L-2',150),'POLYLINE 0,0,0 1000,0,0 400,0,0'+PIPE('L-3',150)]);
await T('elbow where the legs are too short',['POLYLINE 0,0,0 200,0,0 200,200,0'+PIPE('L-1',200),'AUTO_BEND']);
await T('valve of another class on the line',['POLYLINE 0,0,0 3000,0,0'+PIPE('L-1',150,'40','150'),'PLACE VALVE 1000,0,0 RATING=300','PLACE FLANGE 2000,0,0 RATING=300']);
await T('delete one valve, then several',['POLYLINE 0,0,0 6000,0,0'+PIPE('L-1',150),'PLACE VALVE 1000,0,0','PLACE VALVE 3000,0,0',async j=>{const v=j.m().routes[0].engineering.find(e=>e.type==='VALVE');console.log(await j.run('DELETE_PART '+v.id),'pipe',L(j),parts(j));}]);
await T('same line number twice, same valve tag twice',['POLYLINE 0,0,0 1000,0,0'+PIPE('L-1',150),'POLYLINE 0,500,0 1000,500,0'+PIPE('L-1',100),'PLACE SUPPORT 100,0,0 TYPE=REST NAME=PS-1','PLACE SUPPORT 900,0,0 TYPE=REST NAME=PS-1']);
await T('size the catalogue does not have, and nonsense',['POLYLINE 0,0,0 1000,0,0'+PIPE('L-1',137),'POLYLINE 0,0,0 1000,0,0'+PIPE('L-2',150,'999'),'POLYLINE 0,0,0 1000,0,0'+PIPE('L-3',-5),'POLYLINE 0,0,0 1000,0,0'+PIPE('L-4',150,'40','175'),'POLYLINE 0,0,0 1e999,0,0'+PIPE('L-5',150),'POLYLINE 0,0,0 1000000000000,0,0'+PIPE('L-6',150)]);
await T('two pipes through each other',['POLYLINE 0,0,0 2000,0,0'+PIPE('L-1',150),'POLYLINE 1000,-1000,0 1000,1000,0'+PIPE('L-2',150),'POLYLINE 500,0,0 1500,0,0'+PIPE('L-3',150)]);
await T('large coordinates',['POLYLINE 500000000,3000000000,0 500008000,3000000000,0 500008000,3000004000,0'+PIPE('L-1',150),'AUTO_BEND','PLACE VALVE 500003000,3000000000,0']);
