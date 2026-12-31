/**
 * core/commands/cad/edit-commands/corner-plan.js
 *
 * The corner that Fillet and Chamfer make: which part of each picked line stays, and what stands between them.
 * They only calculate; the commands apply them.
 *
 * Invariant: Does NOT import Three.js, DOM APIs, or CEG.
 */
import {intersectLineLine,pointDistance} from '../../../geometry/cad-intersections.js';
import {nearestOnPolyline,reversePolyline,segmentArc} from './polyline-parts.js';

const EPSILON=1e-6,clean=n=>Math.round(n*1e10)/1e10;
/** The part of a line that stays: the one on the picked side of the corner, without a pick the longer one. */
export function cornerArm(start,end,corner,pick=null){
 const dx=end.x-start.x,dy=end.y-start.y,length=Math.hypot(dx,dy)||1,along=p=>((p.x-corner.x)*dx+(p.y-corner.y)*dy)/length;
 const s=along(start),e=along(end),side=pick?along(pick):0;
 let keepStart=Math.abs(e)<Math.abs(s);
 if(pick&&Math.abs(side)>EPSILON){const fits=v=>v*side>0&&Math.abs(v)>EPSILON;if(fits(s)!==fits(e))keepStart=fits(s);else if(fits(s))keepStart=Math.abs(s)>=Math.abs(e);}
 const far=keepStart?start:end,size=pointDistance(far,corner);
 return {far,nearEnd:keepStart,length:size,u:size<EPSILON?null:{x:(far.x-corner.x)/size,y:(far.y-corner.y)/size}};
}
/**
 * Where the two parts end and what joins them. style is {radius} or {dist1,dist2}.
 * bulge is the polyline bulge from p1 to p2; centre is given for a round corner.
 */
export function cornerCut(corner,arm1,arm2,style){
 const {u:a}=arm1,{u:b}=arm2;if(!a||!b)return null;
 const at=(u,d)=>({x:clean(corner.x+u.x*d),y:clean(corner.y+u.y*d)});
 if(style.radius===undefined){
  const {dist1:d1,dist2:d2}=style;if(d1===0&&d2===0)return {sharp:true,p1:corner,p2:corner,bulge:0};
  if(!Number.isFinite(d1)||!Number.isFinite(d2)||d1>=arm1.length||d2>=arm2.length)throw Error('Chamfer distances exceed available line lengths. Choose smaller distances.');
  return {p1:at(a,d1),p2:at(b,d2),bulge:0};
 }
 if(style.radius===0)return {sharp:true,p1:corner,p2:corner,bulge:0};
 const angle=Math.acos(Math.max(-1,Math.min(1,a.x*b.x+a.y*b.y)));if(angle<1e-4||Math.PI-angle<1e-4)return null;
 const d=style.radius/Math.tan(angle/2);
 if(!Number.isFinite(d)||d<0||d>=Math.min(arm1.length,arm2.length))throw Error('Fillet radius exceeds the available line lengths. Choose a smaller radius.');
 const mx=a.x+b.x,my=a.y+b.y,m=Math.hypot(mx,my),c=style.radius/Math.sin(angle/2),turn=a.y*b.x-a.x*b.y>=0?1:-1;
 return {p1:at(a,d),p2:at(b,d),bulge:clean(turn*Math.tan((Math.PI-angle)/4)),center:{x:clean(corner.x+mx/m*c),y:clean(corner.y+my/m*c)}};
}

const straight=(a,b)=>!segmentArc(a,b);
const between=(cut,z)=>cut.sharp?[{x:cut.p1.x,y:cut.p1.y,...z,bulge:0}]:[{x:cut.p1.x,y:cut.p1.y,...z,bulge:cut.bulge},{x:cut.p2.x,y:cut.p2.y,...z,bulge:0}];
/** A corner inside one polyline, picked on both its sides. A round corner that is already there is replaced. */
export function planPolylineCorner(polyline,pick1,pick2,style){
 const g=polyline.geometry,v=g.vertices,n=v.length,closed=Boolean(g.closed);
 if(!pick1||!pick2)throw Error('Pick the two sides of the corner.');
 let i=nearestOnPolyline(pick1,v,closed).segIdx,j=nearestOnPolyline(pick2,v,closed).segIdx,first=true;
 if(i===j)throw Error('Both picks are on the same side. Pick the two sides of the corner.');
 const next=k=>closed?(k+1)%n:k+1,seg=k=>[v[k],v[(k+1)%n]],meets=(a,b)=>next(a)===b||next(next(a))===b&&!straight(...seg(next(a)));
 if(!meets(i,j)){[i,j]=[j,i];first=false;}
 if(!meets(i,j))throw Error('These two sides do not meet. Pick two sides of one corner.');
 if(!straight(...seg(i))||!straight(...seg(j)))throw Error('Pick two straight sides.');
 const [a,b]=seg(i),[c,d]=seg(j),hit=intersectLineLine(a,b,c,d);if(!hit)return null;
 const arms=[{far:a,...toward(hit.point,a)},{far:d,...toward(hit.point,d)}],cut=cornerCut(hit.point,arms[0],arms[1],first?style:{...style,...(style.radius===undefined?{dist1:style.dist2,dist2:style.dist1}:{})});if(!cut)return null;
 const z=b.z!==undefined?{z:b.z}:{},corner=between(cut,z),out=[],drop=new Set();for(let k=next(i);;k=next(k)){drop.add(k);if(k===j)break;}
 corner[corner.length-1]={...v[j],...corner.at(-1),bulge:0};
 let placed=false;for(let k=0;k<n;k++){if(!drop.has(k))out.push({...v[k]});else if(!placed&&k===next(i)){out.push(...corner);placed=true;}}
 return out;
}
function toward(corner,far){const length=pointDistance(corner,far);return {length,u:length<EPSILON?null:{x:(far.x-corner.x)/length,y:(far.y-corner.y)/length}};}

/** A line or an open polyline, with the picked end side last. free: both its ends are open, so either side of the corner can stay. */
function chain(entity,pick){
 const g=entity.geometry;
 if(entity.type==='LINE')return {vertices:[g.start,g.end].map(p=>({x:p.x,y:p.y,bulge:0})),free:true};
 const v=g.vertices,n=v.length;if(g.closed)throw Error('Pick the two sides of the corner on the closed outline itself.');
 const s=nearestOnPolyline(pick||v[n-1],v,false).segIdx;
 if(s!==0&&s!==n-2)throw Error('Pick the first or last side of the polyline.');
 const vertices=s===n-2?v.map(p=>({...p})):reversePolyline(v);
 if(!straight(vertices[n-2],vertices[n-1]))throw Error('Pick two straight sides.');
 return {vertices,free:n===2};
}
/**
 * Leaves in the chain what is on the picked side of the corner, its cut end last, and returns that arm.
 * The end side of a longer polyline keeps the rest of the polyline, unless the piece behind the crossing was picked.
 */
function keepArm(c,corner,pick){
 const [a,b]=c.vertices.slice(-2),arm=cornerArm(a,b,corner,pick||(c.free?null:a));if(arm.nearEnd)return arm;
 if(!c.free&&(corner.x-a.x)*(b.x-a.x)+(corner.y-a.y)*(b.y-a.y)<0)throw Error('The two sides meet behind the picked side. Pick a side that points to the other one.');
 c.vertices=reversePolyline(c.vertices.slice(-2));return arm;
}
/** A line and the end of a polyline, or the ends of two polylines, become one open polyline. */
export function planJoinedCorner(entity1,entity2,pick1,pick2,style){
 const A=chain(entity1,pick1),B=chain(entity2,pick2),ends=c=>c.vertices.slice(-2),[a,b]=ends(A),[c,d]=ends(B),hit=intersectLineLine(a,b,c,d);if(!hit)return null;
 const cut=cornerCut(hit.point,keepArm(A,hit.point,pick1),keepArm(B,hit.point,pick2),style);if(!cut)return null;
 const head=A.vertices.slice(0,-1),tail=reversePolyline(B.vertices).slice(1);
 return [...head,...between(cut,{}),...tail];
}
