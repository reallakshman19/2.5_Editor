/**
 * core/commands/cad/edit-commands/polyline-parts.js
 *
 * Places on a polyline as one number: 2.25 is a quarter of the way along the third segment, bulges included.
 * Break, Trim, Extend, Fillet and Chamfer cut and rebuild outlines with it.
 *
 * Invariant: Does NOT import Three.js, DOM APIs, or CEG.
 */
import {pointDistance,normalizeAngle,bulgeToArc} from '../../../geometry/cad-intersections.js';

const SAME=1e-9,degrees=(c,p)=>normalizeAngle(Math.atan2(p.y-c.y,p.x-c.x)*180/Math.PI);

/** Centre, radius and signed sweep (degrees, positive is counter-clockwise) of a bulged segment, or null when straight. */
export function segmentArc(a,b,bulge=a.bulge){
 if(!(Math.abs(Number(bulge)||0)>SAME))return null;
 const arc=bulgeToArc(a,b,bulge);
 return arc&&{center:arc.center,radius:arc.radius,start:degrees(arc.center,a),sweep:4*Math.atan(bulge)*180/Math.PI};
}
export const segmentCount=(vertices,closed)=>closed?vertices.length:Math.max(0,vertices.length-1);
export function pointOnSegment(a,b,t){
 if(t<=0)return {x:a.x,y:a.y};if(t>=1)return {x:b.x,y:b.y};
 const arc=segmentArc(a,b);if(!arc)return {x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y)};
 const w=(arc.start+t*arc.sweep)*Math.PI/180;return {x:arc.center.x+arc.radius*Math.cos(w),y:arc.center.y+arc.radius*Math.sin(w)};
}
/** Where along the segment a point lies, 0 to 1. Points beside it go to the nearest place. */
export function parameterOnSegment(a,b,p){
 const arc=segmentArc(a,b);
 if(arc){
  const size=Math.abs(arc.sweep),off=normalizeAngle(arc.sweep>0?degrees(arc.center,p)-arc.start:arc.start-degrees(arc.center,p));
  return off<=size?off/size:off-size<360-off?1:0;
 }
 const dx=b.x-a.x,dy=b.y-a.y,size=dx*dx+dy*dy;return size<1e-24?0:Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/size));
}
/** The nearest place on the whole polyline: {segIdx,t,u,dist,point}. */
export function nearestOnPolyline(p,vertices,closed){
 let best=null;
 for(let i=0,n=segmentCount(vertices,closed);i<n;i++){
  const a=vertices[i],b=vertices[(i+1)%vertices.length],t=parameterOnSegment(a,b,p),point=pointOnSegment(a,b,t),dist=pointDistance(p,point);
  if(!best||dist<best.dist)best={segIdx:i,t,u:i+t,dist,point};
 }
 return best;
}
export function segmentLength(a,b){const arc=segmentArc(a,b);return arc?arc.radius*Math.abs(arc.sweep)*Math.PI/180:pointDistance(a,b);}

/** The vertices between two places. On a closed outline `to` may go once round. Bulges and widths keep their shape. */
export function slicePolyline(vertices,from,to,tolerance=1e-9){
 const n=vertices.length,out=[],vertex=(p,source,bulge,t0,t1)=>{
  const v={x:p.x,y:p.y,...(source.z!==undefined?{z:source.z}:{}),bulge};
  if(source.startWidth||source.endWidth){const w=t=>(source.startWidth||0)+t*((source.endWidth||0)-(source.startWidth||0));v.startWidth=w(t0);v.endWidth=w(t1);}
  return v;
 };
 let i=Math.floor(from+tolerance),last=null;
 for(;i<to-tolerance;i++){
  const a=vertices[i%n],b=vertices[(i+1)%n],t0=Math.max(0,from-i),t1=Math.min(1,to-i);
  const bulge=Number(a.bulge)||0;
  out.push(vertex(t0<=tolerance?a:pointOnSegment(a,b,t0),a,t0<=tolerance&&t1>=1-tolerance?bulge:Math.tan((t1-t0)*Math.atan(bulge)),t0,t1));
  last={p:t1>=1-tolerance?b:pointOnSegment(a,b,t1),source:b};
 }
 if(last)out.push({x:last.p.x,y:last.p.y,...(last.source.z!==undefined?{z:last.source.z}:{}),bulge:0});
 return out;
}
/** The same outline, drawn from its other end. */
export function reversePolyline(vertices){
 return vertices.map((v,i)=>{const s=vertices[i-1],out={x:v.x,y:v.y,...(v.z!==undefined?{z:v.z}:{}),bulge:s?.bulge?-s.bulge:0};if(s&&(s.startWidth||s.endWidth)){out.startWidth=s.endWidth||0;out.endWidth=s.startWidth||0;}return out;}).reverse();
}
