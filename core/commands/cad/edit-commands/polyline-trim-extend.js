/**
 * core/commands/cad/edit-commands/polyline-trim-extend.js
 *
 * Plans for Trim on polylines and for Extend on polylines and arcs. They only calculate; the commands apply them.
 *
 * Invariant: Does NOT import Three.js, DOM APIs, or CEG.
 */
import {findEntityIntersections,findLineBoundaryIntersections,normalizeAngle,pointDistance} from '../../../geometry/cad-intersections.js';
import {nearestOnPolyline,parameterOnSegment,pointOnSegment,segmentArc,segmentCount,segmentLength,slicePolyline} from './polyline-parts.js';

const TOUCH=1e-4,degrees=(c,p)=>normalizeAngle(Math.atan2(p.y-c.y,p.x-c.x)*180/Math.PI);
/** One segment as an object of its own, for the shared intersection code. */
function segmentEntity(a,b,z){
 const arc=segmentArc(a,b);if(!arc)return {type:'LINE',geometry:{start:{x:a.x,y:a.y,z},end:{x:b.x,y:b.y,z}},attributes:{}};
 const end=arc.start+arc.sweep,[startAngle,endAngle]=arc.sweep>0?[arc.start,end]:[end,arc.start];
 return {type:'ARC',geometry:{center:{...arc.center,z},radius:arc.radius,startAngle:normalizeAngle(startAngle),endAngle:normalizeAngle(endAngle)},attributes:{}};
}
const elevation=g=>g.elevation??g.vertices[0]?.z??0;

/**
 * What is left of a polyline when the part under the pick is cut away between its crossings.
 * Returns no pieces when nothing crosses it.
 */
export function planPolylineTrim(target,cutters,pick){
 const g=target.geometry,v=g.vertices,closed=Boolean(g.closed),n=v.length,count=segmentCount(v,closed),z=elevation(g),cuts=[];
 for(let i=0;i<count;i++){
  const a=v[i],b=v[(i+1)%n],part=segmentEntity(a,b,z);if(pointDistance(a,b)<1e-9)continue;
  for(const cutter of cutters)for(const hit of findEntityIntersections(part,cutter,{asSegments:true})){
   const t=parameterOnSegment(a,b,hit),p=pointOnSegment(a,b,t),u=closed?(i+t)%count:i+t;
   if(!closed&&(pointDistance(p,v[0])<TOUCH&&u<1||pointDistance(p,v[n-1])<TOUCH&&u>count-1))continue;
   if(!cuts.some(c=>pointDistance(c.p,p)<TOUCH&&(Math.abs(c.u-u)<1||closed&&Math.abs(Math.abs(c.u-u)-count)<1)))cuts.push({u,p});
  }
 }
 if(!cuts.length)return [];
 if(closed&&cuts.length<2)throw Error('A closed outline must be crossed at two places before a part can be cut away.');
 const at=cuts.map(c=>c.u).sort((a,b)=>a-b),place=nearestOnPolyline(pick,v,closed).u;
 if(closed){
  // Everything except the interval that holds the pick, as one open outline.
  let k=at.findIndex((from,j)=>place>=from&&place<(at[j+1]??Infinity));if(k<0)k=at.length-1;
  const from=at[(k+1)%at.length],to=at[k];
  return [slicePolyline(v,from,to>from?to:to+count)];
 }
 const ends=[0,...at,count],k=Math.max(0,ends.findIndex((from,j)=>j<ends.length-1&&place>=from&&(place<ends[j+1]||j===ends.length-2)));
 return [...(k>0?[slicePolyline(v,0,ends[k])]:[]),...(k<ends.length-2?[slicePolyline(v,ends[k+1],count)]:[])].filter(p=>p.length>1);
}

/** How many degrees an arc has to grow at one end before it meets a boundary, or null. */
function arcGrowth(center,radius,end,direction,room,boundaries,z){
 const circle={type:'CIRCLE',geometry:{center:{x:center.x,y:center.y,z},radius},attributes:{}},least=Math.min(1e-3,TOUCH/radius*180/Math.PI);let best=null;
 for(const boundary of boundaries)for(const hit of findEntityIntersections(circle,boundary,{asSegments:true})){
  const more=normalizeAngle(direction*(degrees(center,hit)-end));
  if(more>least&&more<=room&&(best==null||more<best))best=more;
 }
 return best;
}
/** The nearest boundary ahead of a straight end. */
export function rayHit(from,through,boundaries){
 const length=pointDistance(from,through);if(length<1e-9)return null;
 const ahead={x:through.x+(through.x-from.x)/length,y:through.y+(through.y-from.y)/length,z:through.z??0};let best=null;
 for(const boundary of boundaries)for(const hit of findLineBoundaryIntersections(through,ahead,boundary))if(hit.t>TOUCH&&(!best||hit.t<best.t))best=hit;
 return best?.point||null;
}
/** The new geometry of an arc or an open polyline whose end nearest the pick grows to the first boundary, or null. */
export function planCurveExtend(target,boundaries,pick){
 const g=target.geometry;
 if(target.type==='ARC'){
  const sweep=normalizeAngle(g.endAngle-g.startAngle)||360,off=normalizeAngle(degrees(g.center,pick)-g.startAngle),atEnd=off<=sweep?off>=sweep/2:off-sweep<360-off;
  const more=arcGrowth(g.center,g.radius,atEnd?g.endAngle:g.startAngle,atEnd?1:-1,360-sweep-1e-6,boundaries,g.center.z??0);if(more==null)return null;
  return atEnd?{...g,endAngle:normalizeAngle(g.endAngle+more)}:{...g,startAngle:normalizeAngle(g.startAngle-more)};
 }
 const v=g.vertices,n=v.length;if(g.closed)throw Error('A closed outline has no end to extend.');if(n<2)return null;
 const place=nearestOnPolyline(pick,v,false),lengths=v.slice(1).map((b,i)=>segmentLength(v[i],b)),total=lengths.reduce((a,b)=>a+b,0);
 const before=lengths.slice(0,place.segIdx).reduce((a,b)=>a+b,0)+place.t*lengths[place.segIdx],atEnd=before>=total/2,z=elevation(g);
 const a=atEnd?v[n-2]:v[1],b=atEnd?v[n-1]:v[0],first=atEnd?n-2:0,arc=segmentArc(v[first],v[first+1]),out=v.map(p=>({...p}));let end;
 if(arc){
  const direction=atEnd?Math.sign(arc.sweep):-Math.sign(arc.sweep),angle=atEnd?arc.start+arc.sweep:arc.start;
  const more=arcGrowth(arc.center,arc.radius,angle,direction,360-Math.abs(arc.sweep)-1e-6,boundaries,z);if(more==null)return null;
  const w=(angle+direction*more)*Math.PI/180;end={x:arc.center.x+arc.radius*Math.cos(w),y:arc.center.y+arc.radius*Math.sin(w)};
  out[first].bulge=Math.sign(arc.sweep)*Math.tan((Math.abs(arc.sweep)+more)*Math.PI/720);
 }else end=rayHit(a,{...b,z},boundaries);
 if(!end)return null;
 Object.assign(out[atEnd?n-1:0],{x:end.x,y:end.y});return {...g,vertices:out};
}
