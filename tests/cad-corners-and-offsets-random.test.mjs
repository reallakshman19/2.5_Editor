// 1,000 random corners and 1,000 random offsets of 2D Draw, judged by geometry that shares no code with the tools:
// distances to the source, lengths and angles worked out here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {CadDocumentSession} from '../js/ui/cad/cad-document-session.js';
import {AddEntityCommand,ChamferCommand,FilletCommand,OffsetCommand} from '../core/commands/cad/index.js';
import {DxfEntity} from '../formats/dxf/model/dxf-entity.js';

const random=seed=>()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
const SITES=[[0,0],[500000,3000000],[3e9,2e9]],session=()=>{const s=new CadDocumentSession();s.createBlankDocument();return s;};
const add=(s,type,geometry)=>{s.executeCommand(new AddEntityCommand(new DxfEntity({type,layerId:'0',geometry})));return s.document.entities.at(-1);};
const image=s=>JSON.stringify(s.document.entities.map(e=>[e.id,e.type,e.geometry]));

/** Lines {a,b} and arcs {c,r,s,w} of an object, with the site taken off first. */
function parts(e,[ox,oy]=[0,0]){
 const g=e.geometry,p=v=>[v.x-ox,v.y-oy];
 if(e.type==='LINE')return [{a:p(g.start),b:p(g.end)}];
 if(e.type==='ARC'){const s=g.startAngle*Math.PI/180;return [{c:p(g.center),r:g.radius,s,w:(((g.endAngle-g.startAngle)%360+360)%360)*Math.PI/180}];}
 return g.vertices.slice(0,g.closed?undefined:-1).map((v,i)=>{
  const a=p(v),b=p(g.vertices[(i+1)%g.vertices.length]),q=v.bulge||0;if(!q)return {a,b};
  const h=(1/q-q)/4,c=[(a[0]+b[0])/2-(b[1]-a[1])*h,(a[1]+b[1])/2+(b[0]-a[0])*h];return {c,r:Math.hypot(a[0]-c[0],a[1]-c[1]),s:Math.atan2(a[1]-c[1],a[0]-c[0]),w:4*Math.atan(q)};
 }).filter(k=>k.c||k.a[0]!==k.b[0]||k.a[1]!==k.b[1]);
}
const at=(k,t)=>k.c?[k.c[0]+k.r*Math.cos(k.s+k.w*t),k.c[1]+k.r*Math.sin(k.s+k.w*t)]:[k.a[0]+(k.b[0]-k.a[0])*t,k.a[1]+(k.b[1]-k.a[1])*t];
const length=k=>k.c?Math.abs(k.r*k.w):Math.hypot(k.b[0]-k.a[0],k.b[1]-k.a[1]);
const heading=(k,t)=>{if(!k.c){const l=length(k);return [(k.b[0]-k.a[0])/l,(k.b[1]-k.a[1])/l];}const an=k.s+k.w*t,s=Math.sign(k.w);return [-s*Math.sin(an),s*Math.cos(an)];};
const apart=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
function away(k,q){
 if(!k.c){const l=length(k),u=heading(k,0),t=Math.max(0,Math.min(l,(q[0]-k.a[0])*u[0]+(q[1]-k.a[1])*u[1]));return Math.hypot(k.a[0]+u[0]*t-q[0],k.a[1]+u[1]*t-q[1]);}
 const turn=2*Math.PI,d=((((Math.atan2(q[1]-k.c[1],q[0]-k.c[0])-k.s)*Math.sign(k.w))%turn)+turn)%turn;return d<=Math.abs(k.w)+1e-9?Math.abs(apart(q,k.c)-k.r):Math.min(apart(at(k,0),q),apart(at(k,1),q));
}
const nearest=(all,q)=>all.reduce((m,k)=>Math.min(m,away(k,q)),Infinity),total=all=>all.reduce((m,k)=>m+length(k),0);

test('1,000 random corners keep the arms that were clicked',{timeout:120000},()=>{
 const R=random(20261231),r=(a,b)=>a+(b-a)*R(),wrong=[];let refused=0;
 for(let i=0;i<1000;i++){
  const site=SITES[i%3],X=[r(-200,200),r(-200,200)],a=r(0,2*Math.PI),b=a+r(.3,2.8)*(R()<.5?1:-1),u=t=>[Math.cos(t),Math.sin(t)],spot=(t,l)=>[X[0]+u(t)[0]*l,X[1]+u(t)[1]*l],P=(q)=>({x:q[0]+site[0],y:q[1]+site[1],z:0});
  // Each arm goes from the corner outwards; behind the corner it ends on it, short of it, or crosses it.
  const la=r(300,600),lb=r(300,600),behind=()=>R()<.33?0:R()<.5?-r(10,150):r(5,60),oa=behind(),ob=behind(),theta=Math.abs(Math.atan2(Math.sin(b-a),Math.cos(b-a)));
  const s=session(),kinds=[],object=(t,l,o)=>{const k=Math.floor(R()*4),ends=R()<.5?[spot(t,l),spot(t,o)]:[spot(t,o),spot(t,l)];kinds.push(k);
   if(k<1)return {e:add(s,'LINE',{start:P(ends[0]),end:P(ends[1])}),rest:0};
   if(k<3)return {e:add(s,'LWPOLYLINE',{vertices:ends.map(q=>({x:P(q).x,y:P(q).y,bulge:0})),closed:false}),rest:0};
   // A longer polyline: the arm is its last side, and the rest hangs on the far end.
   const more=[l+80,l+150].map((m,n)=>[spot(t,m)[0]+(n+1)*20,spot(t,m)[1]-(n+1)*35]),row=[...more.reverse(),spot(t,l),spot(t,o)];if(R()<.5)row.reverse();
   return {e:add(s,'LWPOLYLINE',{vertices:row.map(q=>({x:P(q).x,y:P(q).y,bulge:0})),closed:false}),rest:apart(more[0],more[1])+apart(more[1],spot(t,l))};};
  const A=object(a,la,oa),B=object(b,lb,ob),fillet=R()<.5,size=R()<.15?0:r(5,60),setback=fillet?size/Math.tan(theta/2):size,before=image(s);
  const from=o=>Math.max(o,0)+Math.min(30,setback*.5),pick1=P(spot(a,r(from(oa),la*.98))),pick2=P(spot(b,r(from(ob),lb*.98))),first=R()<.5,ids=first?[A,B]:[B,A],picks=first?[pick1,pick2]:[pick2,pick1];
  const command=fillet?new FilletCommand({entity1Id:ids[0].e.id,entity2Id:ids[1].e.id,radius:size,pick1:picks[0],pick2:picks[1]}):new ChamferCommand({entity1Id:ids[0].e.id,entity2Id:ids[1].e.id,dist1:size,dist2:size,pick1:picks[0],pick2:picks[1]});
  try{s.executeCommand(command);}catch(error){if(setback>=Math.min(la,lb)&&/exceed/.test(error.message)){refused++;continue;}wrong.push([i,kinds,error.message]);continue;}
  const all=s.document.entities.flatMap(e=>parts(e,site)),tol=Math.hypot(...site)*1e-9+1e-3,joint=fillet?size*(Math.PI-theta):Math.hypot(u(a)[0]*size-u(b)[0]*size,u(a)[1]*size-u(b)[1]*size);
  const want=la-setback+lb-setback+joint+A.rest+B.rest,on=[spot(a,la-1),spot(b,lb-1),spot(a,(la+setback)/2),spot(b,(lb+setback)/2)].every(q=>nearest(all,q)<tol),gone=setback<5||nearest(all,spot(a,setback*.3))>.01;
  if(Math.abs(total(all)-want)>tol*20||!on||!gone)wrong.push([i,kinds,fillet?'fillet':'chamfer','length '+total(all).toFixed(3)+' for '+want.toFixed(3),on,gone]);
  else if(image(s)!==before){const after=image(s);s.undo();if(image(s)!==before)wrong.push([i,'undo']);s.redo();if(image(s)!==after)wrong.push([i,'redo']);}
 }
 assert.deepEqual(wrong.slice(0,5),[],wrong.length+' of 1,000 corners are wrong');assert.ok(refused<100);
});

/** Any outline, a star without crossings of its own, or a square run with short legs. */
function outline(R,r){
 const kind=R();
 if(kind<.35)return {closed:R()<.5,vertices:Array.from({length:3+Math.floor(R()*6)},()=>({x:r(-500,500),y:r(-500,500),bulge:R()<.3?r(-1.2,1.2):0}))};
 if(kind<.7){const n=5+Math.floor(R()*9);return {closed:true,vertices:Array.from({length:n},(_,i)=>{const a=i/n*2*Math.PI+r(0,.3),q=r(120,500);return {x:q*Math.cos(a),y:q*Math.sin(a),bulge:R()<.25?r(-.35,.35):0};})};}
 let x=0,y=0;const vertices=[{x,y,bulge:0}];for(let i=0,n=4+R()*8;i<n;i++){if(i%2)y+=(R()<.7?1:-1)*Math.round(r(20,200));else x+=Math.round(r(20,260));vertices.push({x,y,bulge:0});}return {closed:false,vertices};
}
/** Does one part of a copy cross another one away from their ends? */
function crosses(all){
 const beside=(k,q)=>k.c?apart(q,k.c)-k.r:((q[0]-k.a[0])*(k.b[1]-k.a[1])-(q[1]-k.a[1])*(k.b[0]-k.a[0]))/length(k);
 for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){const A=all[i],B=all[j];for(let k=1,f=beside(B,at(A,0));k<=60;k++){const g=beside(B,at(A,k/60));if(f*g<0){let lo=(k-1)/60,hi=k/60;for(let z=0;z<50;z++){const m=(lo+hi)/2;if(beside(B,at(A,m))*f>0)lo=m;else hi=m;}const q=at(A,lo);if(away(B,q)<1e-7&&[at(A,0),at(A,1),at(B,0),at(B,1)].every(e=>apart(e,q)>1e-3))return true;}f=g;}}
 return false;
}
test('1,000 random offsets keep their distance, cross nothing and lose nothing',{timeout:120000},()=>{
 const R=random(7),r=(a,b)=>a+(b-a)*R(),wrong=[];let judged=0,empty=0;
 for(let i=0;judged<1000;i++){
  const site=SITES[i%3],{vertices,closed}=outline(R,r),d=R()<.5?r(5,40):r(20,140),source=parts({type:'LWPOLYLINE',geometry:{vertices,closed}}),k=source[Math.floor(R()*source.length)],t=r(.2,.8),side=R()<.5?1:-1,h=heading(k,t),q=at(k,t),click=[q[0]-h[1]*side*.5,q[1]+h[0]*side*.5];
  if(nearest(source,click)<.499)continue;judged++;
  const s=session(),e=add(s,'LWPOLYLINE',{vertices:vertices.map(v=>({x:v.x+site[0],y:v.y+site[1],bulge:v.bulge})),closed}),before=image(s);
  try{s.executeCommand(new OffsetCommand({entityId:e.id,distance:d,sidePoint:{x:click[0]+site[0],y:click[1]+site[1]}}));}catch(error){wrong.push([i,error.message]);continue;}
  const copy=s.document.entities.filter(x=>x.id!==e.id).flatMap(x=>parts(x,site)),tol=1e-4+Math.hypot(...site)*4e-13;
  if(copy.some(c=>{for(let n=0;n<=24;n++){const m=nearest(source,at(c,n/24));if(m<d-tol||m>4*d+tol)return true;}return false;})){wrong.push([i,'distance']);continue;}
  if(crosses(copy)){wrong.push([i,'crosses itself']);continue;}
  // Outer corners get a mitre of at most four distances; what lies behind it needs no copy.
  const corners=source.map((p,n)=>{if(!closed&&n===source.length-1)return null;const next=source[(n+1)%source.length],a=heading(p,1),b=heading(next,0);return (a[0]*b[1]-a[1]*b[0])*side<0?{v:at(p,1),m:[-(a[1]+b[1])*side,(a[0]+b[0])*side],round:Boolean(p.c||next.c)}:null;}).filter(Boolean);
  const mitred=f=>corners.some(({v,m,round})=>{const x=[f[0]-v[0],f[1]-v[1]],l=Math.hypot(...x),M=Math.hypot(...m),half=M/2;return l<=4*d+1&&M>1e-9&&(x[0]*m[0]+x[1]*m[1])/M/l>=half-(round?.6:.02)&&(round||1/half<=4);});
  let lost=0,feet=0;for(const p of source)for(let n=1;n<30;n++){const a=at(p,n/30),g=heading(p,n/30),f=[a[0]-g[1]*side*d,a[1]+g[0]*side*d];if(nearest(source,f)<d-1e-9)continue;feet++;if(nearest(copy,f)>tol*5+1e-3&&!mitred(f))lost++;}
  if(lost){wrong.push([i,lost+' of '+feet+' places have no copy']);continue;}
  if(!copy.length)empty++;else{const after=image(s);s.undo();if(image(s)!==before)wrong.push([i,'undo']);s.redo();if(image(s)!==after)wrong.push([i,'redo']);}
 }
 assert.deepEqual(wrong.slice(0,5),[],wrong.length+' of 1,000 offsets are wrong');assert.ok(empty<50);
});

test('a notch or a short leg narrower than the offset closes, and a click beside a corner takes the outer side',()=>{
 const offset=(vertices,closed,distance,x,y)=>{const s=session(),e=add(s,'LWPOLYLINE',{vertices:vertices.map(([x,y,bulge=0])=>({x,y,bulge})),closed});s.executeCommand(new OffsetCommand({entityId:e.id,distance,sidePoint:{x,y}}));return s.document.entities.slice(1).map(c=>[c.geometry.closed,c.geometry.vertices.map(v=>[v.x,v.y].map(n=>Math.round(n*1e6)/1e6+0))]);};
 const [[closed,corners],...more]=offset([[0,0],[600,0],[600,300],[320,300],[320,200],[280,200],[280,300],[0,300]],true,30,250,-20);
 assert.equal(more.length,0);assert.equal(closed,true);assert.deepEqual([...corners].sort((a,b)=>a[0]-b[0]||a[1]-b[1]),[[-30,-30],[-30,330],[630,-30],[630,330]]);
 assert.deepEqual(offset([[0,0],[100,0],[110,10],[120,0],[300,0]],false,30,250,-20),[[false,[[0,-30],[300,-30]]]]);
 // Exactly as wide as twice the distance: nothing without width is drawn.
 assert.deepEqual(offset([[0,0],[100,0],[100,60],[0,60]],true,30,50,30),[]);
 // Two rooms and a passage: two copies.
 assert.equal(offset([[0,0],[200,0],[200,90],[300,90],[300,0],[500,0],[500,200],[300,200],[300,110],[200,110],[200,200],[0,200]],true,30,50,50).length,2);
 assert.deepEqual(offset([[0,0],[100,0],[100,100]],false,10,105,-5),[[false,[[0,-10],[110,-10],[110,100]]]]);
});
