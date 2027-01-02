// What a click does to guide lines: Trim, Extend, Offset, Fillet, Chamfer, Join, Mirror, Scale and Array. Trim to Join
// are the commands of 2D Draw, run on a drawing of a few objects, so that both tabs act alike. Model mm; nothing here knows the screen.
import {DxfDocument} from '../../formats/dxf/model/dxf-document.js';
import {DxfEntity} from '../../formats/dxf/model/dxf-entity.js';
import {ChamferCommand,ExtendEntitiesCommand,FilletCommand,JoinCommand,OffsetCommand,TrimEntitiesCommand} from '../commands/cad/index.js';
import {bulgeToArc} from '../geometry/cad-intersections.js';
import {createPathGuide,samplePathGuide} from '../../geometry/engineering-path-guide.js';
import {createClosedPlanarGuide,sampleClosedPlanarGuide} from '../../geometry/engineering-planar-guide.js';
import {sampleConicGuide} from '../../geometry/engineering-conic-guide.js';
import {transformConstructionGuide} from '../../geometry/engineering-guide-transform.js';
import {isSteelRoute} from './steel-member-edit.js';
const DEG=180/Math.PI,TAU=2*Math.PI,turn=a=>((a%TAU)+TAU)%TAU,xy=p=>({x:p.x,y:p.y,z:0}),far=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const upright=g=>g.normal.z>1-1e-9,level=list=>list.every(p=>Math.abs(p.z-list[0].z)<=1e-6);
/** The height a guide lies at, or null when it is not level. */
export function guideLevel(g){
 const list=g.conic?upright(g.conic)?[g.conic.center]:null:g.planar?.vertices||g.path?.definition;return list?.length&&level(list)?list[0].z:null;
}
/** The same shape as an object of 2D Draw, or null for notes, dimensions and guides that are not level. */
function drawn(g){
 if(guideLevel(g)===null)return null;const c=g.conic,p=g.path;
 if(c){const center=xy(c.center);if(c.kind==='CIRCLE')return ['CIRCLE',{center,radius:c.radius}];if(c.kind==='ARC')return ['ARC',{center,radius:c.radius,startAngle:turn(c.startAngle)*DEG,endAngle:turn(c.startAngle+c.sweep)*DEG}];return ['ELLIPSE',{center,majorAxis:xy(c.majorAxis),ratio:c.ratio,startParam:0,endParam:TAU}];}
 if(p?.kind==='LINE')return ['LINE',{start:xy(p.definition[0]),end:xy(p.definition[1])}];
 if(p?.kind==='SPLINE')return ['LWPOLYLINE',{closed:false,vertices:samplePathGuide(p).map(q=>({x:q.x,y:q.y,bulge:0}))}];
 const list=g.planar?.vertices||(p.closed?p.definition.slice(0,-1):p.definition);return ['LWPOLYLINE',{closed:Boolean(g.planar||p.closed),vertices:list.map(q=>({x:q.x,y:q.y,bulge:0}))}];
}
const bare=g=>{const {path,planar,conic,annotation,association,...rest}=g;return rest;};
const shaped=(seed,id,type,basis)=>({...bare(seed),id,type,...basis,points:basis.path?samplePathGuide(basis.path):basis.planar?sampleClosedPlanarGuide(basis.planar):sampleConicGuide(basis.conic),attributes:{...seed.attributes,guideType:type}});
/** A copy has no source record of its own. */
function copied(g,id){const attributes={...g.attributes};for(const k of ['SOURCE-ID','CREF','ROUTE_ID','SEGMENT_ID'])delete attributes[k];return {...g,id,attributes:{...attributes,SOURCE:'guide-layer'}};}
/** An object of 2D Draw as guides again. A rounded outline is a row of lines and arcs, because guide outlines have straight sides. */
function guides(e,seed,z,ids){
 const at=p=>({x:p.x+0,y:p.y+0,z}),arc=(c,radius,from,to)=>({conic:{kind:'ARC',center:at(c),normal:{x:0,y:0,z:1},radius,startAngle:turn(from/DEG),sweep:turn((to-from)/DEG)||TAU}}),path=list=>({path:createPathGuide(list.length===2?'LINE':'POLYLINE',list)}),g=e.geometry;
 if(e.type==='LINE')return [shaped(seed,ids(),'LINE',path([at(g.start),at(g.end)]))];
 if(e.type==='CIRCLE')return [shaped(seed,ids(),'CIRCLE',{conic:{kind:'CIRCLE',center:at(g.center),normal:{x:0,y:0,z:1},radius:g.radius,startAngle:0,sweep:TAU}})];
 if(e.type==='ARC')return [shaped(seed,ids(),'ARC',arc(g.center,g.radius,g.startAngle,g.endAngle))];
 if(e.type!=='LWPOLYLINE')throw Error('This shape can’t be made of guide lines');
 const v=g.vertices,n=v.length,closed=g.closed,sides=closed?n:n-1;
 if(!v.some((p,i)=>p.bulge&&i<sides)){
  const was=seed.planar;
  if(closed&&was&&!was.oriented&&was.vertices.length===n){
   const planar=was.kind==='RECTANGLE'?createClosedPlanarGuide('RECTANGLE',[at(v[0]),at(v[2])]):createClosedPlanarGuide('POLYGON',[{...was.definition[0]},at(v[0])],{sides:n});
   if(planar.vertices.every((p,i)=>far(p,v[i])<=1e-6))return [shaped(seed,ids(),was.kind,{planar})];
  }
  const list=v.map(at);if(closed)list.push({...list[0]});else if(straight(list))list.splice(1,list.length-2);return [shaped(seed,ids(),list.length===2?'LINE':'POLYLINE',path(list))];
 }
 const out=[];let row=[];const flush=()=>{if(row.length>1)out.push(shaped(seed,ids(),row.length===2?'LINE':'POLYLINE',path(row)));row=[];};
 // A closed outline starts behind a round corner, so that its straight part stays in one piece.
 const first=closed?(v.findIndex(p=>p.bulge)+1)%n:0;
 for(let k=0;k<sides;k++){const a=v[(first+k)%n],b=v[(first+k+1)%n];if(!a.bulge){if(!row.length)row.push(at(a));row.push(at(b));continue;}flush();const c=bulgeToArc(a,b,a.bulge);out.push(shaped(seed,ids(),'ARC',arc(c.center,c.radius,c.startAngle,c.endAngle)));}
 flush();return out;
}
/** What can cut or stop a guide, as it is seen from above: every level guide and the centre lines of the pipes. */
function edges(model,own,near){
 const list=(model.guides||[]).filter(g=>!own.includes(g)).map(drawn).filter(Boolean),box=near&&[Math.min,Math.max].map(f=>['x','y'].map(k=>f(...near.map(p=>p[k]))));
 for(const r of model.routes||[]){if(isSteelRoute(r))continue;const at=new Map(r.nodes.map(n=>[n.id,n]));for(const s of r.segments){const a=at.get(s.from),b=at.get(s.to);if(!a||!b||far(a,b)<1e-6||box&&(Math.max(a.x,b.x)<box[0][0]||Math.max(a.y,b.y)<box[0][1]||Math.min(a.x,b.x)>box[1][0]||Math.min(a.y,b.y)>box[1][1]))continue;list.push(['LINE',{start:xy(a),end:xy(b)}]);}}
 return list;
}
/** All points lie on the way from the first to the last one. */
function straight(list){const a=list[0],b=list.at(-1),l=far(a,b),on=list.map(p=>((p.x-a.x)*(b.x-a.x)+(p.y-a.y)*(b.y-a.y))/l);return l>1e-6&&list.every((p,i)=>away(p,a,b)<=1e-6&&(!i||on[i]>on[i-1]));}
const WORKS={TRIM:'Trim',EXTEND:'Extend',OFFSET:'Offset',FILLET:'Fillet',CHAMFER:'Chamfer',JOIN:'Join'};
function command(op,ids,others){
 const at=op.point&&xy(op.point),two=op.point2&&xy(op.point2),[entityId,entity2Id]=ids;
 switch(op.kind){
  case 'TRIM':return new TrimEntitiesCommand({entityId,cuttingEdgeIds:others,clickPoint:at});
  case 'EXTEND':return new ExtendEntitiesCommand({entityId,boundaryEdgeIds:others,pickPoint:at});
  case 'OFFSET':return new OffsetCommand({entityId,distance:op.distance,sidePoint:at});
  case 'FILLET':return new FilletCommand({entity1Id:entityId,entity2Id,radius:op.radius,pick1:at,pick2:two});
  case 'CHAMFER':return new ChamferCommand({entity1Id:entityId,entity2Id,dist1:op.distance1,dist2:op.distance2,pick1:at,pick2:two});
  default:return new JoinCommand(ids);
 }
}
const NOTHING={TRIM:'Nothing crosses this one, so nothing was cut. Click another part.',EXTEND:'Nothing lies ahead of this end. Click another end.',OFFSET:'The distance leaves nothing on this side. Use a smaller one.',FILLET:'These lines are parallel, so they have no corner.',CHAMFER:'These lines are parallel, so they have no corner.',JOIN:'These do not meet at an end. Join needs a common end.'};
const SAID=[[/two places/i,'A closed shape has to be crossed in two places.'],[/Disconnected or branching/i,NOTHING.JOIN],[/parallel/i,NOTHING.FILLET]];
/**
 * What a click makes of the guides: {gone:[ids], rows:[guides]}, where a row with the id of an old guide takes its place.
 * It throws a sentence for the reader when it can't be done.
 *   op {kind, ids, point, point2, distance, distance1, distance2, radius, from, to, keep, pivot, factor, delta, count}
 */
export function editGuides(model,op,newId){
 const all=model.guides||[],own=op.ids.map(id=>all.find(g=>g.id===id));if(!own.length||own.some(g=>!g))throw Error('This guide line is not there any more');
 if(['MIRROR','SCALE','ARRAY'].includes(op.kind))return moved(own,op,newId);
 const name=WORKS[op.kind],shapes=own.map(drawn),z=guideLevel(own[0]);
 if(own.some(g=>g.annotation))throw Error(name+' works on lines and shapes, not on notes');
 if(shapes.some(s=>!s)||own.some(g=>Math.abs(guideLevel(g)-z)>1e-6))throw Error(own.length>1?'These lie at different heights.':'This line is not level. Pick it and type the values.');
 if(['FILLET','CHAMFER'].includes(op.kind)){if(own[0]===own[1]&&shapes[0][0]==='LINE')throw Error('This is the same line. Click the other side of the corner.');if(shapes.some(s=>!['LINE','LWPOLYLINE'].includes(s[0]))||own.some(g=>g.path?.kind==='SPLINE'))throw Error(name+' works on straight sides.');}
 if(op.kind!=='OFFSET'&&shapes.some(s=>s[0]==='ELLIPSE')||own.some(g=>g.path?.kind==='SPLINE'||g.conic?.kind==='ELLIPSE'))throw Error(name+' does not work on '+(own.some(g=>g.conic)?'an ellipse':'a spline')+'.');
 const doc=new DxfDocument(),put=([type,geometry])=>{const e=new DxfEntity({type,layerId:'0',geometry:structuredClone(geometry)});doc.addEntity(e);return e;},unique=[...new Set(own)],made=new Map(unique.map(g=>[g,put(drawn(g))])),ids=own.map(g=>made.get(g).id);
 const need=op.kind==='TRIM'||op.kind==='EXTEND',around=op.kind==='TRIM'?[...new Set(own)].flatMap(g=>g.points):null,others=need?edges(model,own,around).map(s=>put(s).id):[];
 const before=new Map([...made].map(([,e])=>[e.id,JSON.stringify([e.type,e.geometry])]));
 try{command(op,ids,others).execute(doc);}catch(e){throw Error(SAID.find(([r])=>r.test(e.message))?.[1]||e.message);}
 const rest=new Set(others),gone=[],rows=[];
 for(const [g,e] of made){const now=doc.getEntity(e.id);if(!now||now.state?.deleted){gone.push(g);continue;}if(JSON.stringify([now.type,now.geometry])===before.get(e.id))continue;let first=true;rows.push(...guides(now,g,z,()=>{if(first){first=false;return g.id;}return newId();}).map((r,i)=>i?copied(r,r.id):r));}
 const fresh=doc.entities.filter(e=>!before.has(e.id)&&!rest.has(e.id)&&!e.state?.deleted);
 for(const e of fresh){const seed=gone[0]||own[0];let heir=op.kind==='OFFSET'?null:gone.shift();rows.push(...guides(e,seed,z,()=>{if(heir){const id=heir.id;heir=null;return id;}return newId();}).map(r=>own.some(g=>g.id===r.id)?r:copied(r,r.id)));}
 if(!rows.length&&!gone.length)throw Error(NOTHING[op.kind]);
 return {gone:gone.map(g=>g.id),rows};
}
function moved(own,op,newId){
 const name={MIRROR:'Mirror',SCALE:'Scale',ARRAY:'Array'}[op.kind],apply=(g,t)=>{try{return transformConstructionGuide(g,t);}catch(e){throw Error(/^Annotation|associative/.test(e.message)?name+' does not work on notes and dimensions.':e.message);}};
 if(op.kind==='ARRAY'&&!Math.hypot(op.delta.x,op.delta.y,op.delta.z||0))throw Error('The copies would lie on the line itself. Click further away.');
 if(op.kind==='SCALE'&&op.factor===1)throw Error('The size stays as it is.');
 if(op.kind==='ARRAY')return {gone:[],rows:own.flatMap(g=>Array.from({length:op.count},(_,i)=>copied(apply(g,{kind:'copy',delta:{x:op.delta.x*(i+1),y:op.delta.y*(i+1),z:(op.delta.z||0)*(i+1)}}),newId())))};
 if(op.kind==='SCALE')return {gone:[],rows:own.map(g=>apply(g,{kind:'scale',pivot:op.pivot,factor:op.factor}))};
 if(far(op.from,op.to)<1e-6)throw Error('The two points of the mirror line are the same.');
 const angle=Math.atan2(op.to.y-op.from.y,op.to.x-op.from.x)*DEG;return {gone:[],rows:own.map(g=>{const r=apply(g,{kind:'mirror',pivot:op.from,angle});return op.keep?copied(r,newId()):r;})};
}
/** The guide nearest to a point, seen from above and within `reach`: {guide, distance}. */
export function guideAt(guidesOfModel,point,reach,fits=()=>true){
 let best=null;
 for(const guide of guidesOfModel||[]){if(!fits(guide))continue;const list=guide.points||[];for(let i=1;i<list.length;i++){const d=away(point,list[i-1],list[i]);if(d<=reach&&(!best||d<best.distance))best={guide,distance:d};}}
 return best;
}
function away(p,a,b){const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l)):0;return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);}
/** The pieces of `list` that `others` do not cover, as pairs of points: what a trim takes away, or what an extend adds. */
export function uncovered(list,others){
 const rows=others.map(o=>o.points),ends=rows.flatMap(r=>[r[0],r.at(-1)]),out=[];
 for(const {points} of list)for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],l=far(a,b),tol=Math.max(1e-3,l*2e-3),cuts=[0,1,...ends.filter(p=>away(p,a,b)<=tol).map(p=>((p.x-a.x)*(b.x-a.x)+(p.y-a.y)*(b.y-a.y))/(l*l||1))].filter(t=>t>=0&&t<=1).sort((x,y)=>x-y);
  for(let k=1;k<cuts.length;k++){if(cuts[k]-cuts[k-1]<1e-6)continue;const on=t=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z}),m=on((cuts[k]+cuts[k-1])/2);if(!rows.some(r=>r.some((q,j)=>j&&away(m,r[j-1],q)<=tol)))out.push([on(cuts[k-1]),on(cuts[k])]);}
 }
 return out;
}
/** How far a point is from a guide, for an offset that passes through it. */
export const distanceTo=(guide,point)=>{const c=guide.conic;if(c&&c.kind!=='ELLIPSE')return Math.abs(far(point,c.center)-c.radius);return guide.points.reduce((m,p,i,l)=>i?Math.min(m,guide.path?.kind==='LINE'?Math.abs(((l[1].x-l[0].x)*(point.y-l[0].y)-(l[1].y-l[0].y)*(point.x-l[0].x))/(far(l[0],l[1])||1)):away(point,l[i-1],p)):m,Infinity);};
/** One engine command, and one step to undo, for what a click makes. */
export function clickCommand(model,op,newId){
 const {gone,rows}=editGuides(model,op,newId),had=new Set((model.guides||[]).map(g=>g.id)),old=rows.filter(r=>had.has(r.id)),ids=rows.filter(r=>!had.has(r.id)).map(r=>r.id);
 return {id:[...gone,...old.map(r=>r.id)],copyIds:ids,transform:{kind:'replace',rows,edit:op}};
}
