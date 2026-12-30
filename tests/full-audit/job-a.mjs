// Job A: a DN 200 CL150 line with a riser, two elbows, gate valve, reducing tee, end flanges, supports; a DN 150 branch with reducer and check valve.
import {open,show,csv} from './lib.mjs';import {writeFileSync,mkdirSync} from 'node:fs';
export async function build({quiet}={}){
 const j=open(),say=async(...l)=>{for(const x of l){const [r]=await j.run(x);if(!quiet)console.log('> '+x+'\n   '+r.slice(0,420));}};
 await say('POLYLINE 0,0,0 8000,0,0 8000,0,3000 8000,6000,3000 PIPELINE=L-101 SIZE=200 SCHEDULE=40 RATING=150');
 const A=j.m().routes[0].id;await say(`AUTO_BEND ROUTE=${A}`,`AUTO_BEND ROUTE=${A}`);
 await say(`PLACE VALVE 2500,0,0 ROUTE=${A}`,`PLACE TEE 5000,0,0 BRANCH=150 DIRECTION=0,1,0 ROUTE=${A}`,`PLACE FLANGE 0,0,0 TYPE=END ROUTE=${A}`,`PLACE FLANGE 8000,6000,3000 TYPE=END ROUTE=${A}`,`PLACE SUPPORT 1000,0,0 TYPE=REST NAME=PS-1 ROUTE=${A}`,`PLACE SUPPORT 8000,3000,3000 TYPE=GUIDE NAME=PS-2 ROUTE=${A}`);
 const tee=j.m().routes[0].engineering.find(e=>e.type==='TEE');const bn=j.m().routes[0].nodes.find(n=>n.id===tee?.ports?.branch)||{x:5000,y:178,z:0};if(!quiet)console.log('branch port',JSON.stringify(tee?.ports),bn.x,bn.y,bn.z);
 await say(`POLYLINE ${bn.x},${bn.y},${bn.z} 5000,6000,0 PIPELINE=L-102 SIZE=150 SCHEDULE=40 RATING=150`);
 const B=j.m().routes.at(-1).id;await say(`PLACE REDUCER 5000,3000,0 BRANCH=100 ROUTE=${B}`,`PLACE VALVE TYPE=SWING_CHECK 5000,1500,0 ROUTE=${B}`,`PLACE FLANGE 5000,6000,0 TYPE=END ROUTE=${B}`,'DIAGNOSTICS');
 return j;
}
if(process.argv[1].endsWith('job-a.mjs')){const j=await build();console.log(show(j.m()));
 for(const k of ['mto-csv','mto','pcf','csv','json','uxml','dxf']){try{const r=j.exp(k);const t=r.text??r.bytes;console.log('EXPORT',k,r.name||r.fileName||'',t?.length,Object.keys(r).join());mkdirSync('/tmp/out',{recursive:true});writeFileSync('/tmp/out/a.'+k,t);}catch(e){console.log('EXPORT',k,'ERR',e.message.slice(0,200));}}}
