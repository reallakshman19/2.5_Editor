/**
 * core/geometry/cad-offset-outline.js
 *
 * The parallel copy of a polyline with straight and round sides, without the parts that would cross each other.
 *
 * 1. Every side is moved; outer corners get a mitre, or a round corner when the mitre would be longer than four
 *    distances; inner corners are left crossing.
 * 2. The moved path is cut wherever it can come closer to the outline than the distance, or leave that zone again.
 * 3. Pieces closer than the distance go, and so do pieces inside the mitre of another corner. The rest is joined.
 *
 * All of it is calculated from the first vertex, so that site coordinates in the billions of mm lose nothing.
 *
 * Invariant: Does NOT import Three.js, DOM APIs, or CEG.
 */
import {bulgeArc} from '../../geometry/cad/native-curves.js';

const TAU=2*Math.PI,MITRE=4;
const cross=(a,b)=>a.x*b.y-a.y*b.x,dot=(a,b)=>a.x*b.x+a.y*b.y,sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y}),along=(p,v,s)=>({x:p.x+v.x*s,y:p.y+v.y*s}),gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),left=v=>({x:-v.y,y:v.x});
const wrap=a=>((a%TAU)+TAU)%TAU;

// A side is a line {o,t} with its place s in mm from o, or an arc {c,r,sign} with its place s as an angle in radians.
const line=(a,b)=>{const l=gap(a,b);return {o:a,t:{x:(b.x-a.x)/l,y:(b.y-a.y)/l},s0:0,s1:l,a,b};};
const arc=(c,r,start,sweep)=>{const g={c,r,sign:Math.sign(sweep)||1,s0:start,s1:start+sweep};g.a=at(g,g.s0);g.b=at(g,g.s1);return g;};
const at=(g,s)=>g.c?{x:g.c.x+g.r*Math.cos(s),y:g.c.y+g.r*Math.sin(s)}:along(g.o,g.t,s);
const tangent=(g,s)=>g.c?{x:-g.sign*Math.sin(s),y:g.sign*Math.cos(s)}:g.t;
const size=g=>g.c?Math.abs(g.s1-g.s0)*g.r:Math.abs(g.s1-g.s0);
/** The place of a point on the support of a side, on an arc the turn nearest to the side. */
function place(g,p){
 if(!g.c)return dot(sub(p,g.o),g.t);
 const raw=Math.atan2(p.y-g.c.y,p.x-g.c.x),mid=(g.s0+g.s1)/2;return raw+TAU*Math.round((mid-raw)/TAU);
}
function box(g){
 let x0=Math.min(g.a.x,g.b.x),x1=Math.max(g.a.x,g.b.x),y0=Math.min(g.a.y,g.b.y),y1=Math.max(g.a.y,g.b.y);
 if(g.c){const lo=Math.min(g.s0,g.s1),w=Math.abs(g.s1-g.s0);for(let k=0;k<4;k++)if(wrap(k*Math.PI/2-lo)<=w){const p=at(g,k*Math.PI/2);x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y);}}
 return {x0,x1,y0,y1};
}
/** Where the supports of two sides cross. Contacts that miss by less than tol count once, at the nearest place. */
function crossings(a,b,tol){
 if(!a.c&&!b.c){const d=cross(a.t,b.t);return Math.abs(d)<1e-12?[]:[along(a.o,a.t,cross(sub(b.o,a.o),b.t)/d)];}
 if(a.c&&b.c){
  const v=sub(b.c,a.c),d=Math.hypot(v.x,v.y);if(d<=tol||d>a.r+b.r+tol||d<Math.abs(a.r-b.r)-tol)return [];
  const m=(d*d+a.r*a.r-b.r*b.r)/(2*d),h=Math.sqrt(Math.max(0,a.r*a.r-m*m)),u={x:v.x/d,y:v.y/d},p=along(a.c,u,m);return h<=tol?[p]:[along(p,left(u),h),along(p,left(u),-h)];
 }
 const [l,c]=a.c?[b,a]:[a,b],s=dot(sub(c.c,l.o),l.t),p=along(l.o,l.t,s),d=gap(p,c.c);if(d>c.r+tol)return [];
 const h=Math.sqrt(Math.max(0,c.r*c.r-d*d));return h<=tol?[p]:[along(p,l.t,h),along(p,l.t,-h)];
}
const within=(g,s,tol)=>{const e=g.c?tol/g.r:tol;return s>=Math.min(g.s0,g.s1)-e&&s<=Math.max(g.s0,g.s1)+e;};
/** The nearest point of a side: {p, s, d}. */
function nearest(g,q){
 let s=place(g,q);
 if(g.c&&gap(g.c,q)===0)s=g.s0;
 if(!within(g,s,0))s=g.c?(gap(g.a,q)<=gap(g.b,q)?g.s0:g.s1):Math.max(g.s0,Math.min(g.s1,s));
 const p=s===g.s0?g.a:s===g.s1?g.b:at(g,s);return {p,s,d:gap(p,q)};
}
/** Finds the few entries near a place without going through all of them. */
class Near{
 constructor(rows,pad,boxOf=box){
  this.rows=rows;this.boxes=rows.map(boxOf);let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const b of this.boxes){x0=Math.min(x0,b.x0);y0=Math.min(y0,b.y0);x1=Math.max(x1,b.x1);y1=Math.max(y1,b.y1);}
  const n=this.n=Math.max(1,Math.min(256,Math.ceil(Math.sqrt(rows.length))));this.x=x0-pad;this.y=y0-pad;this.w=(x1-x0+2*pad)/n>0?(x1-x0+2*pad)/n:1;this.h=(y1-y0+2*pad)/n>0?(y1-y0+2*pad)/n:1;this.cells=Array.from({length:n*n},()=>[]);this.seen=new Int32Array(rows.length);this.turn=0;
  this.boxes.forEach((b,i)=>this.each(b,c=>c.push(i)));
 }
 each(b,run){const k=(v,o,w)=>Math.max(0,Math.min(this.n-1,Math.floor((v-o)/w)));for(let i=k(b.x0,this.x,this.w);i<=k(b.x1,this.x,this.w);i++)for(let j=k(b.y0,this.y,this.h);j<=k(b.y1,this.y,this.h);j++)run(this.cells[i*this.n+j]);}
 find(b,pad,run){const q={x0:b.x0-pad,x1:b.x1+pad,y0:b.y0-pad,y1:b.y1+pad};this.turn++;this.each(q,cell=>{for(const i of cell){if(this.seen[i]===this.turn)continue;this.seen[i]=this.turn;const c=this.boxes[i];if(c.x0<=q.x1&&c.x1>=q.x0&&c.y0<=q.y1&&c.y1>=q.y0)run(this.rows[i],i);}});}
}
const around=p=>({x0:p.x,x1:p.x,y0:p.y,y1:p.y});

/** +1 when the side point lies left of the outline, -1 when it lies right of it. */
function sideOf(sides,closed,q,tol){
 let best=null,index=0;sides.forEach((g,i)=>{const n=nearest(g,q);if(!best||n.d<best.d-tol){best=n;index=i;}});
 const g=sides[index],last=sides.length-1,end=gap(best.p,g.b)<=tol&&(closed||index<last)?[g,sides[(index+1)%sides.length]]:gap(best.p,g.a)<=tol&&(closed||index>0)?[sides[(index+last)%sides.length],g]:null;
 // At a corner the point lies in the outer wedge, whatever the two sides say one by one.
 if(end&&best.d>tol){const t=cross(tangent(end[0],end[0].s1),tangent(end[1],end[1].s0));if(Math.abs(t)>1e-9)return t>0?-1:1;}
 return cross(tangent(g,best.s),sub(q,best.p))>=0?1:-1;
}
/** Is a point inside a small outline of lines and arcs, further than tol from the edges that count? */
function inside(region,q,tol){
 let odd=false;
 for(const g of region.edges){
  const {a,b}=g;if(a.y>q.y!==b.y>q.y&&q.x<a.x+(q.y-a.y)*(b.x-a.x)/(b.y-a.y))odd=!odd;
  if(g.c&&gap(q,g.c)<g.r){const beyond=cross(sub(b,a),sub(q,a))*g.sign<0;if(beyond)odd=!odd;}
 }
 return odd&&region.rim.every(g=>nearest(g,q).d>tol);
}

function moved(sides,closed,distance,side,tol){
 const raw=[],regions=[],n=sides.length;
 const shift=sides.map(g=>{
  if(!g.c){const v=left(g.t);return line(along(g.a,v,side*distance),along(g.b,v,side*distance));}
  const r=g.r-side*g.sign*distance;if(r>tol)return arc(g.c,r,g.s0,g.s1-g.s0);
  // The arc is tighter than the distance: its ends change places, and what lies between them is cut away later.
  const ends=[g.s0,g.s1].map(s=>along(at(g,s),left(tangent(g,s)),side*distance));return gap(...ends)>tol?{...line(...ends),lost:true}:null;
 });
 const push=(g,extra)=>{if(size(g)>0)raw.push({...g,...extra});};
 for(let i=0;i<n;i++){
  const g=shift[i],v=sides[i].b,j=(i+1)%n,next=shift[j];
  if(g&&size(g)>0)raw.push(Object.assign(g,{of:i}));
  if(i===n-1&&!closed)break;
  const t0=tangent(sides[i],sides[i].s1),t1=tangent(sides[j],sides[j].s0),A=along(v,left(t0),side*distance),B=along(v,left(t1),side*distance);
  if(gap(A,B)<=tol)continue;
  const turn=cross(t0,t1),outer=turn*side<0||Math.abs(turn)<1e-9&&dot(t0,t1)<0;
  if(!outer){
   // A bend so slight that the two sides overlap by next to nothing: they meet where they cross.
   const q=g&&next&&!g.lost&&!next.lost&&crossings(g,next,0).filter(p=>Math.max(gap(p,A),gap(p,B))<=distance*.05&&within(g,place(g,p),-tol)&&within(next,place(next,p),-tol)).sort((a,b)=>gap(a,A)-gap(b,A))[0];
   if(q){g.s1=place(g,q);g.b=q;next.s0=place(next,q);next.a=q;continue;}
   raw.push({...line(A,B),of:-1});continue;}
  let tip=null;
  if(g&&next&&!g.lost&&!next.lost){
   // Beyond the end of the first side and before the start of the second.
   const tips=crossings(g,next,0).map(p=>{const s=g.c?g.s1+g.sign*wrap((Math.atan2(p.y-g.c.y,p.x-g.c.x)-g.s1)*g.sign):place(g,p),e=next.c?next.s0-next.sign*wrap((next.s0-Math.atan2(p.y-next.c.y,p.x-next.c.x))*next.sign):place(next,p);return {p,s,e,far:gap(p,v)};})
    .filter(q=>q.far<=MITRE*distance*(1+1e-9)&&(g.c?Math.abs(q.s-g.s0)<TAU-1e-6&&Math.abs(q.s-g.s1)<Math.PI:q.s>=g.s1)&&(next.c?Math.abs(next.s1-q.e)<TAU-1e-6&&Math.abs(q.e-next.s0)<Math.PI:q.e<=next.s0));
   tip=tips.sort((a,b)=>a.far-b.far)[0]||null;
  }
  if(tip){
   const e0={...g,s0:g.s1,s1:tip.s,a:g.b,b:tip.p},e1={...next,s0:tip.e,s1:next.s0,a:tip.p,b:next.a};
   regions.push({edges:[line(v,g.b),e0,e1,line(next.a,v)],rim:[e0,e1]});
   push(e0,{of:i,corner:v});push(e1,{of:j,corner:v});
  }else{const from=Math.atan2(A.y-v.y,A.x-v.x),to=Math.atan2(B.y-v.y,B.x-v.x),sweep=-side*wrap(-side*(to-from));raw.push({...arc(v,distance,from,sweep),a:A,b:B,of:-1});}
 }
 return {raw,regions};
}

export function offsetOutline(vertices,closed,distance,sidePoint){
 if(!Array.isArray(vertices)||vertices.length<2||!(distance>0)||!Number.isFinite(distance))return [];
 const reach=Math.max(...vertices.flatMap(v=>[Math.abs(v.x),Math.abs(v.y)])),origin=reach>1e6?{x:vertices[0].x,y:vertices[0].y}:{x:0,y:0},z=vertices[0].z??0;
 const local=vertices.map(v=>({x:v.x-origin.x,y:v.y-origin.y,bulge:Number(v.bulge)||0})),span=Math.max(distance,...local.flatMap(v=>[Math.abs(v.x-local[0].x),Math.abs(v.y-local[0].y)]));
 // What the coordinates of the file can tell apart, and never finer than the sums below.
 const tol=Math.max(reach*2**-52*16,span*1e-11,distance*1e-10,1e-10);
 const sides=[];for(let i=0;i<local.length-(closed?0:1);i++){const a=local[i],b=local[(i+1)%local.length];if(gap(a,b)<=tol)continue;const c=a.bulge?bulgeArc(a,b,a.bulge):null;sides.push(c?{...arc(c.center,c.radius,c.startAngle,c.sweep),a:{x:a.x,y:a.y},b:{x:b.x,y:b.y}}:line({x:a.x,y:a.y},{x:b.x,y:b.y}));}
 if(!sides.length)return [];
 const side=sideOf(sides,closed,{x:sidePoint.x-origin.x,y:sidePoint.y-origin.y},tol),{raw,regions}=moved(sides,closed,distance,side,tol);if(!raw.length)return [];

 // The edge of the zone that is closer than the distance: both parallels of every side and a circle at every vertex.
 const edge=[];
 for(const g of sides){for(const k of [1,-1]){if(!g.c){const v=left(g.t);edge.push(line(along(g.a,v,k*distance),along(g.b,v,k*distance)));}else{const r=g.r-k*g.sign*distance;if(r>tol)edge.push(arc(g.c,r,g.s0,g.s1-g.s0));}}edge.push(arc(g.a,distance,0,TAU));}
 if(!closed)edge.push(arc(sides.at(-1).b,distance,0,TAU));
 const cuts=raw.map(g=>[{s:g.s0,p:g.a},{s:g.s1,p:g.b}]),cut=(i,p)=>{const g=raw[i],s=place(g,p);if(within(g,s,tol))cuts[i].push({s,p});};
 const rawNear=new Near(raw,tol),edgeNear=new Near(edge,tol),sideNear=new Near(sides,distance),mitreNear=new Near(regions,tol,r=>r.edges.map(box).reduce((a,b)=>({x0:Math.min(a.x0,b.x0),x1:Math.max(a.x1,b.x1),y0:Math.min(a.y0,b.y0),y1:Math.max(a.y1,b.y1)})));
 raw.forEach((g,i)=>{const b=box(g);
  rawNear.find(b,tol,(h,j)=>{if(j>i)for(const p of crossings(g,h,tol))if(within(g,place(g,p),tol)&&within(h,place(h,p),tol)){cut(i,p);cut(j,p);}if(j>i)for(const [a,b,k] of [[g,h,i],[h,g,j]])for(const p of [b.a,b.b])if(nearest(a,p).d<=tol)cut(k,p);});
  edgeNear.find(b,tol,h=>{for(const p of crossings(g,h,tol))if(within(h,place(h,p),tol))cut(i,p);});
 });
 const least=distance-Math.max(8*tol,distance*1e-7),same=Math.max(8*tol,distance*1e-7);
 function stays(g,q){
  let ok=true;const feet=[];
  sideNear.find(around(q),distance,h=>{if(!ok)return;const n=nearest(h,q);if(n.d<least)ok=false;else if(n.d<=distance+same)feet.push(sub(n.p,q));});if(!ok)return false;
  // Squeezed between two sides that are exactly two distances apart: a copy without width.
  for(let i=0;i<feet.length;i++)for(let j=i+1;j<feet.length;j++)if(dot(feet[i],feet[j])<-distance*distance*(1-1e-6))return false;
  mitreNear.find(around(q),0,r=>{if(ok&&inside(r,q,same))ok=false;});if(!ok)return false;
  if(g.corner){const l=line(g.corner,q),reachTo=gap(g.corner,q);let clear=true;sideNear.find(box(l),tol,h=>{if(clear&&crossings(l,h,tol).some(p=>gap(p,g.corner)>same&&gap(p,g.corner)<reachTo-same&&within(l,place(l,p),0)&&within(h,place(h,p),tol)))clear=false;});return clear;}
  return true;
 }
 const pieces=[];
 raw.forEach((g,i)=>{const way=Math.sign(g.s1-g.s0),unit=g.c?g.r:1,row=cuts[i].sort((a,b)=>(a.s-b.s)*way);
  for(let k=1,from=row[0];k<row.length;k++){const to=row[k],l=Math.abs(to.s-from.s)*unit;if(l<=4*tol&&k<row.length-1)continue;
   const tiny=l<=4*tol,ok=tiny?null:[.25,.5,.75].every(f=>stays(g,at(g,from.s+(to.s-from.s)*f)));pieces.push({g,s0:from.s,s1:to.s,a:from.p,b:to.p,ok,length:l});from=to;}
 });
 // Two sides in one line overlap where a notch closes: one copy of the overlap is enough.
 const middle=p=>at(p.g,(p.s0+p.s1)/2),kept=new Map(),cell=q=>Math.round(q.x/distance)+','+Math.round(q.y/distance);
 for(const p of pieces){if(!p.ok)continue;const m=middle(p),key=cell(m),row=kept.get(key)||[];if(row.some(q=>gap(q.a,p.a)<=same&&gap(q.b,p.b)<=same&&gap(middle(q),m)<=same))p.ok=false;else{row.push(p);kept.set(key,row);}}
 // Runs of pieces that stay, in the order of the moved path.
 let runs=[],run=null;for(const p of pieces){if(p.ok===false){run=null;continue;}if(p.ok===null&&!run)continue;if(!run)runs.push(run=[]);run.push(p);}
 for(const r of runs)while(r.length&&r.at(-1).ok===null)r.pop();
 const joined=closed&&runs.length>1&&pieces[0].ok&&pieces.at(-1).ok!==false;if(joined&&gap(runs.at(-1).at(-1).b,runs[0][0].a)<=same*4)runs[0].unshift(...runs.pop());
 runs=runs.filter(r=>r.length);
 for(const r of runs)r[0]={...r[0],fresh:true};
 const free=new Set(runs),chains=[],reachable=Math.max(same*4,distance*1e-5);
 for(const start of runs){if(!free.delete(start))continue;const chain=[...start];
  const nextTo=p=>{let best=null,far=reachable;for(const r of free){const d=gap(r[0].a,p);if(d<=far){best=r;far=d;}}return best;};
  let shut=gap(chain.at(-1).b,chain[0].a)<=reachable;
  while(!shut){const r=nextTo(chain.at(-1).b);if(!r)break;free.delete(r);chain.push(...r);shut=gap(chain.at(-1).b,chain[0].a)<=reachable;}
  chains.push({chain,shut});
 }
 // An open chain can begin in the middle: what ends at its start goes in front.
 for(let i=0;i<chains.length;i++){if(chains[i].shut)continue;for(let j=0;j<chains.length;j++)if(j!==i&&!chains[j].shut&&chains[j].chain.length&&chains[i].chain.length&&gap(chains[j].chain.at(-1).b,chains[i].chain[0].a)<=reachable){chains[i].chain.unshift(...chains[j].chain);chains[j].chain=[];j=-1;}}
 // A closed outline that crosses itself gives open copies: between its crossings.
 return chains.filter(({chain})=>chain.length).flatMap(({chain,shut})=>{
  // Neighbouring pieces of one side become one side again.
  const out=[],follows=(p,q)=>p.g.of>=0&&(p.g.of===q.g.of||q.fresh&&!p.g.c&&!q.g.c&&dot(p.g.t,q.g.t)>1-1e-12)&&!p.g.lost&&!q.g.lost&&(p.g.c?p.g.c===q.g.c&&Math.abs(q.s0-p.s1)*p.g.r<=reachable&&Math.abs(q.s1-p.s0)<TAU-1e-6:!q.g.c&&gap(p.b,q.a)<=reachable)||p.g===q.g&&Math.abs(q.s0-p.s1)*(p.g.c?p.g.r:1)<=reachable;
  for(const p of chain){const last=out.at(-1);if(last&&follows(last,p))Object.assign(last,{...(p.g.c||p.g===last.g?{s1:p.s1}:{g:p.g,s0:p.s0,s1:p.s1}),b:p.b,length:last.length+p.length});else if(p.length>4*tol)out.push({...p,fresh:false});}
  if(shut&&out.length>1&&follows(out.at(-1),{...out[0],fresh:true})){const p=out.pop();Object.assign(out[0],{s0:p.s0,a:p.a,length:out[0].length+p.length});}
  const length=out.reduce((n,p)=>n+p.length,0);if(length<=distance*1e-6+16*tol)return [];
  if(shut){let area=0;for(const p of out){area+=cross(p.a,p.b)/2;if(p.g.c){const w=p.s1-p.s0;area+=p.g.r*p.g.r*(w-Math.sin(w))/2;}}if(Math.abs(area)<=length*same)return [];}
  const point=(p,bulge)=>({x:p.x+origin.x,y:p.y+origin.y,z,bulge}),rows=out.map(p=>point(p.a,p.g.c?Math.tan((p.s1-p.s0)/4):0));
  if(!shut)rows.push(point(out.at(-1).b,0));else if(rows.length<2)return [];
  return [{vertices:rows,closed:shut}];
 });
}
