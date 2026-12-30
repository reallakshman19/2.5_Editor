import {C,DxfEntity,doc,add,pieces,at,len,walk,dist,total,rng} from './geom.mjs';
const OFF=(process.argv[3]||'0,0').split(',').map(Number),R=rng(5),r=(a,b)=>a+(b-a)*R(),res={};const note=(k,ex)=>{const o=res[k]??={n:0,ex};o.n++;};
const TOL=Math.max(1e-3,Math.hypot(...OFF)*1e-9);const P=(x,y)=>({x:x+OFF[0],y:y+OFF[1],z:0});
for(let i=0;i<+process.argv[2]||0;i++){
 // two arms that meet or cross or fall short of the corner X; keep arm A(dir a) and B(dir b)
 const X=[r(-200,200),r(-200,200)],a=r(0,2*Math.PI),b=a+r(.3,2.8)*(R()<.5?1:-1),u=t=>[Math.cos(t),Math.sin(t)],q=(t,l)=>P(X[0]+u(t)[0]*l,X[1]+u(t)[1]*l),ov=()=>R()<.33?0:R()<.5?-r(10,150):r(5,60);
 const la=r(300,600),lb=r(300,600),oa=ov(),ob=ov();const th=Math.abs(Math.atan2(Math.sin(b-a),Math.cos(b-a)));
 for(const kind of ['FILLET','FILLET0','CHAMFER'])for(const poly of [0,1]){const s=doc();const flip=R()<.5;const A=poly?add(s,'LWPOLYLINE',{vertices:[q(a,la),q(a,oa<0?oa:oa),].map(p=>({x:p.x,y:p.y,bulge:0})),closed:false}):add(s,'LINE',flip?{start:q(a,la),end:q(a,oa)}:{start:q(a,oa),end:q(a,la)}),B=add(s,'LINE',{start:q(b,ob),end:q(b,lb)});
  const rad=kind==='FILLET0'?0:r(5,60),t=kind==='CHAMFER'?rad:rad/Math.tan(th/2),before=JSON.stringify(s.document.entities.map(e=>e.geometry));const p1=q(a,la*(+process.argv[4]||.8)),p2=q(b,lb*.8),name=kind+(poly?' polyline':' line');
  try{s.executeCommand(kind==='CHAMFER'?new C.ChamferCommand({entity1Id:A.id,entity2Id:B.id,dist1:rad,dist2:rad,pick1:p1,pick2:p2}):new C.FilletCommand({entity1Id:A.id,entity2Id:B.id,radius:rad,pick1:p1,pick2:p2}));}catch(e){note(name+' refused: '+e.message.slice(0,70));continue;}
  const all=s.document.entities;if(JSON.stringify(all.map(e=>e.geometry))===before){note(name+(oa===0&&ob===0&&kind==='FILLET0'?' nothing (already met)':' nothing'));continue;}
  const want=kind==='CHAMFER'?Math.hypot(...[0,1].map(k=>(u(a)[k]-u(b)[k])*rad)):rad*(Math.PI-th),L=la-t+lb-t+want,okL=Math.abs(total(all)-L)<.01+TOL*10;const on=[q(a,(la+t)/2),q(b,(lb+t)/2),q(a,la-1),q(b,t+1)].every(p=>dist(all,[p.x,p.y])<TOL*10),off=t<5?true:dist(all,[q(a,t*.3).x,q(a,t*.3).y])>1e-3;
  note(name+(okL&&on&&off?' ok':' WRONG'+(okL?'':' length')));
  s.undo();if(JSON.stringify(s.document.entities.map(e=>e.geometry))!==before)note(name+' UNDO DIFFERS');}
}
console.log(Object.entries(res).map(([k,v])=>v.n+' '+k).sort().join('\n').slice(0,3000));
