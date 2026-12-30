// Random jobs in Smart 2D Model by macro. After every step: undo gives the exact state before, redo the state after, PCF pipe length = model, no error leaves a changed model.
import {open,PIPE,row} from './lib.mjs';import {parseProject,serializeProject} from '../../core/engineering/project-format.js';
const seed=+process.argv[2]||1,N=+process.argv[3]||12;let s=seed*7919;const R=()=>(s=s*16807%2147483647)/2147483647,I=n=>Math.floor(R()*n),P=a=>a[I(a.length)];
const canon=m=>JSON.stringify({r:m.routes,c:m.components,g:m.guides,k:m.connections});const stat={},bad=[];const inc=k=>stat[k]=(stat[k]||0)+1;
const pipes=m=>m.routes.flatMap(r=>{const n=new Map(r.nodes.map(n=>[n.id,n]));return r.segments.filter(x=>!x.kind||x.kind==='PIPE').map(x=>({r,s:x,a:n.get(x.from),b:n.get(x.to)})).filter(x=>x.a&&x.b);});
const L=p=>Math.hypot(p.a.x-p.b.x,p.a.y-p.b.y,p.a.z-p.b.z);
const pcfLen=t=>{let mm=0;for(const b of t.split(/\n(?=\S)/))if(/^PIPE\s*$/m.test(b.split('\n')[0])){const [a,c]=[...b.matchAll(/^\s+END-POINT\s+(\S+)\s+(\S+)\s+(\S+)/gm)].map(m=>m.slice(1,4).map(Number));mm+=Math.hypot(...a.map((v,i)=>v-c[i]));}return mm;};
for(let job=0;job<N;job++){const j=open();const log=[];const sizes=['100','150','200'];
 for(let k=0;k<14;k++){const m=j.m(),ps=pipes(m).filter(p=>L(p)>900),p=ps.length?P(ps):null,all=m.routes.flatMap(r=>(r.engineering||[]).map(e=>({r,e})));let cmd;const w=R();
  if(!p||w<.18){const x=I(20)*1000,y=I(20)*1000+job,z=I(3)*1000;cmd=`POLYLINE ${x},${y},${z} ${x+3000+I(6000)},${y},${z}`+(R()<.6?` ${x+9500},${y+2000+I(4000)},${z}`:'')+PIPE('L-'+(m.routes.length+1),P(sizes));}
  else{const st=Math.round(100+R()*(L(p)-200)),at=`SEGMENT=${p.s.id} STATION=${st} ROUTE=${p.r.id}`;
   if(w<.34)cmd='PLACE VALVE '+(R()<.5?'TYPE=BALL ':'')+at;else if(w<.44)cmd=`PLACE TEE BRANCH=${P(['80','100'])} DIRECTION=0,0,1 `+at;else if(w<.5)cmd='PLACE REDUCER BRANCH=80 '+at;else if(w<.58)cmd='PLACE SUPPORT TYPE=REST '+at;else if(w<.64)cmd='AUTO_BEND';else if(w<.7)cmd=`CHANGE ${p.s.id} SIZE=${P(sizes)} ROUTE=${p.r.id}`;
   else if(w<.75)cmd=`MOVE_PART ${p.r.id} ${I(9)*100-400},${I(9)*100-400},0`;else if(w<.79)cmd=`COPY_PART ${p.r.id} 0,${15000+I(5000)},0`;else if(w<.83)cmd=`ROTATE_PART ${p.r.id} 90 PIVOT=${p.a.x},${p.a.y},${p.a.z}`;else if(w<.92&&all.length){const x=P(all);cmd=`DELETE_PART ${x.e.id} ROUTE=${x.r.id}`+(R()<.5?' HEAL=YES':'');}else if(all.length){const x=P(all);cmd=`MOVE_PART ${x.e.id} ${I(7)*100-300},0,0 ROUTE=${x.r.id}`;}else cmd='AUTO_BEND';}
  const verb=cmd.split(' ').slice(0,/^(PLACE)/.test(cmd)?2:1).join(' '),before=canon(j.m());log.push(cmd);const [out]=await j.run(cmd);const after=canon(j.m());
  if(out.startsWith('ERROR')){inc(verb+' refused');if(after!==before)bad.push('REFUSED BUT CHANGED '+cmd+' '+out);if(/undefined|not a function|Cannot read|null/.test(out))bad.push('INTERNAL ERROR TEXT: '+cmd+' => '+out);continue;}
  inc(verb+' done');if(after===before){continue;}
  await j.run('UNDO');const u=canon(j.m());if(u!==before){bad.push('UNDO DIFFERS after '+cmd+' ('+(u===after?'nothing undone':'other state')+')');}await j.run('REDO');if(canon(j.m())!==after)bad.push('REDO DIFFERS '+cmd);
  const mm=pipes(j.m()).reduce((a,p)=>a+(L(p)>.5?L(p):0),0);try{const g=pcfLen(j.exp('pcf').text);if(Math.abs(g-mm)>1)bad.push('PCF '+g.toFixed(1)+' MODEL '+mm.toFixed(1)+' after '+cmd);}catch(e){bad.push('PCF throws '+e.message.slice(0,140)+' after '+cmd+' | '+log.slice(-4).join(' ; '));}
  for(const p of pipes(j.m()))if(![p.a,p.b].every(q=>[q.x,q.y,q.z].every(Number.isFinite)))bad.push('NaN '+cmd);
 }
 for(const k of ['uxml','dxf','mto'])try{const t=j.exp(k).text;if(/NaN|undefined|Infinity/.test(t))bad.push(k+' contains '+t.match(/.{40}(NaN|undefined|Infinity).{20}/)?.[0]);}catch(e){bad.push(k+' throws '+e.message.slice(0,160));}
}
console.log(JSON.stringify(stat));const g={};for(const b of bad){const k=b.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g,'ID').replace(/-?\d+(\.\d+)?/g,'#').slice(0,150);(g[k]??=[]).push(b);}for(const [k,v] of Object.entries(g))console.log(v.length+'x',v[0].slice(0,420));
