// What a click means for notes, dimensions and hatches. Model coordinates in mm; nothing here knows the screen.
import {sampleConicGuide} from '../../geometry/engineering-conic-guide.js';
import {dimensionDatumChoices} from './associative-dimension.js';
const near=(a,b)=>Boolean(a&&b)&&Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<=.5;
const level=list=>list.length>2&&list.every(p=>Math.abs(p.z-list[0].z)<=1e-6);

/** The outline of a closed guide that lies flat, each corner once; null for everything else. */
export function roundGuide(guide){
 let list=null;
 if(guide?.planar)list=guide.planar.vertices;
 else if(guide?.conic&&guide.conic.kind!=='ARC')list=sampleConicGuide(guide.conic);
 else if(guide?.path?.kind==='POLYLINE'&&guide.path.closed)list=guide.path.definition;
 if(!list)return null;
 const last=list.at(-1),open=list.length>1&&Math.hypot(last.x-list[0].x,last.y-list[0].y,last.z-list[0].z)<=1e-6?list.slice(0,-1):list;
 return level(open)?open.map(p=>({x:p.x,y:p.y,z:open[0].z})):null;
}
const areaOf=list=>Math.abs(list.reduce((sum,p,i)=>{const q=list[(i+1)%list.length];return sum+(p.x-list[0].x)*(q.y-list[0].y)-(q.x-list[0].x)*(p.y-list[0].y);},0))/2;
function inside(list,p){
 let odd=false;
 for(let i=0,j=list.length-1;i<list.length;j=i++){const a=list[i],b=list[j];if(a.y>p.y!==b.y>p.y&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)odd=!odd;}
 return odd;
}
/** The smallest closed guide around a point, as {guide, points}. */
export function closedGuideAt(guides,point){
 let best=null;
 for(const guide of guides||[]){const points=roundGuide(guide);if(!points||!inside(points,point))continue;const area=areaOf(points);if(!best||area<best.area)best={guide,points,area};}
 return best&&{guide:best.guide,points:best.points};
}
/** Along X when the dimension goes above or below the two points, along Y when it goes beside them. */
export function dimensionAxis(a,b,c){
 const out=k=>Math.max(Math.min(a[k],b[k])-c[k],c[k]-Math.max(a[k],b[k]),0);
 if(Math.abs(a.x-b.x)<=1e-6)return 'Y';if(Math.abs(a.y-b.y)<=1e-6)return 'X';
 return out('x')>out('y')?'Y':'X';
}
/** The point of a circle in the direction of a click. */
export function radiusPoint(conic,point){
 const c=conic.center,dx=point.x-c.x,dy=point.y-c.y,l=Math.hypot(dx,dy);
 return l>1e-9?{x:c.x+dx/l*conic.radius,y:c.y+dy/l*conic.radius,z:c.z}:{x:c.x+conic.radius,y:c.y,z:c.z};
}
/** The joint or end of a pipe or fitting at a point, or a face of a piece of equipment. */
function referenceAt(model,point){
 for(const r of model.routes||[]){const node=r.nodes.find(n=>near(n,point));if(node)return {kind:'ROUTE_NODE',routeId:r.id,ownerId:node.id};}
 for(const c of model.components||[])for(const row of dimensionDatumChoices(model,c.id))if(near(row.point,point))return row.ref;
 return null;
}
/** Both ends as references to parts with the offset of the dimension line, or null when it only measures between two places. */
export function dimensionReference(model,ends,place,axis=null){
 const [a,b]=ends,dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy);
 if(!(l>1e-6)||axis==='X'&&Math.abs(dy)>1e-6||axis==='Y'&&Math.abs(dx)>1e-6)return null;
 const refs=[a,b].map(p=>referenceAt(model,p));
 if(refs.some(r=>!r)||JSON.stringify(refs[0])===JSON.stringify(refs[1]))return null;
 return {refs,offsetMm:Math.round(((place.y-a.y)*dx-(place.x-a.x)*dy)/l*1000)/1000};
}
