// Own geometry for judging the 2D Draw edit tools: samples every entity to points, finds crossings from the samples. Imports only the commands under test.
import {CadDocumentSession} from '../../js/ui/cad/cad-document-session.js';
import * as C from '../../core/commands/cad/index.js';
import {DxfEntity} from '../../formats/dxf/model/dxf-entity.js';
export {C,DxfEntity};
export const doc=()=>{const s=new CadDocumentSession();s.createBlankDocument();return s;};
export const add=(s,type,geometry,x={})=>{s.executeCommand(new C.AddEntityCommand(new DxfEntity({type,layerId:'0',geometry,...x})));return s.document.entities.at(-1);};
const D=Math.PI/180;
export function pieces(e){const g=e.geometry||e;const t=e.type;
 if(t==='LINE')return [{k:'L',a:[g.start.x,g.start.y],b:[g.end.x,g.end.y]}];
 if(t==='CIRCLE')return [{k:'A',c:[g.center.x,g.center.y],r:g.radius,s:0,w:2*Math.PI}];
 if(t==='ARC'){let w=((g.endAngle-g.startAngle)%360+360)%360||360;return [{k:'A',c:[g.center.x,g.center.y],r:g.radius,s:g.startAngle*D,w:w*D}];}
 if(/POLYLINE/.test(t)){const v=g.vertices,o=[];for(let i=0;i<v.length-(g.closed?0:1);i++){const a=v[i],b=v[(i+1)%v.length],q=a.bulge||0;if(!q){o.push({k:'L',a:[a.x,a.y],b:[b.x,b.y]});continue;}const th=4*Math.atan(q),dx=b.x-a.x,dy=b.y-a.y,ch=Math.hypot(dx,dy);if(!ch)continue;const r=ch/2/Math.sin(Math.abs(th)/2),h=(1-q*q)/(4*q),cx=(a.x+b.x)/2-dy*h,cy=(a.y+b.y)/2+dx*h;o.push({k:'A',c:[cx,cy],r:Math.abs(r),s:Math.atan2(a.y-cy,a.x-cx),w:th});}return o;}
 return [];}
export const at=(p,t)=>p.k==='L'?[p.a[0]+(p.b[0]-p.a[0])*t,p.a[1]+(p.b[1]-p.a[1])*t]:[p.c[0]+p.r*Math.cos(p.s+p.w*t),p.c[1]+p.r*Math.sin(p.s+p.w*t)];
export const len=p=>p.k==='L'?Math.hypot(p.b[0]-p.a[0],p.b[1]-p.a[1]):Math.abs(p.r*p.w);
export function distP(p,q){if(p.k==='L'){const dx=p.b[0]-p.a[0],dy=p.b[1]-p.a[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((q[0]-p.a[0])*dx+(q[1]-p.a[1])*dy)/l)):0;return Math.hypot(p.a[0]+dx*t-q[0],p.a[1]+dy*t-q[1]);}
 const an=Math.atan2(q[1]-p.c[1],q[0]-p.c[0]);let d=(an-p.s)*Math.sign(p.w);d=((d%(2*Math.PI))+2*Math.PI)%(2*Math.PI);if(d<=Math.abs(p.w)+1e-9)return Math.abs(Math.hypot(q[0]-p.c[0],q[1]-p.c[1])-p.r);const e0=at(p,0),e1=at(p,1);return Math.min(Math.hypot(e0[0]-q[0],e0[1]-q[1]),Math.hypot(e1[0]-q[0],e1[1]-q[1]));}
export const dist=(es,q)=>Math.min(...es.flatMap(pieces).map(p=>distP(p,q)),Infinity);
export const total=es=>es.flatMap(pieces).reduce((a,p)=>a+len(p),0);
/** Points along an entity with the length from its start. */
export function walk(e,n=4000){const ps=pieces(e),L=ps.reduce((a,p)=>a+len(p),0),o=[];let s=0;for(const p of ps){const l=len(p),m=Math.max(2,Math.ceil(n*l/L));for(let i=0;i<=m;i++)o.push({s:s+l*i/m,p:at(p,i/m)});s+=l;}return {pts:o,L,closed:e.type==='CIRCLE'||(e.type==='ARC'&&Math.abs(pieces(e)[0].w)>6.2831)||!!e.geometry?.closed};}
/** Lengths along e where it crosses the others, by sign change of an implicit function per piece of the other. */
export function crossings(e,others){const w=walk(e,3000),ps=pieces(e),out=[];const pos=s=>{let r=s;for(const p of ps){const l=len(p);if(r<=l+1e-12)return at(p,l?Math.min(1,r/l):0);r-=l;}return at(ps.at(-1),1);};
 for(const o of others.flatMap(pieces)){const f=q=>o.k==='L'?((q[0]-o.a[0])*(o.b[1]-o.a[1])-(q[1]-o.a[1])*(o.b[0]-o.a[0]))/len(o):Math.hypot(q[0]-o.c[0],q[1]-o.c[1])-o.r;
  for(let i=1;i<w.pts.length;i++){let a=w.pts[i-1].s,b=w.pts[i].s;if(b<=a)continue;let fa=f(pos(a)),fb=f(pos(b));if(fa===0)fa=1e-15;if(fa*fb>0)continue;for(let k=0;k<60;k++){const m=(a+b)/2;if(f(pos(m))*fa>0)a=m;else b=m;}const q=pos((a+b)/2);if(distP(o,q)<1e-6)out.push((a+b)/2);}}
 return [...new Set(out.map(v=>+v.toFixed(6)))].sort((a,b)=>a-b);}
export {walk as _walk};
export const rng=seed=>()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
