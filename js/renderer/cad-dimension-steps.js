/** The clicks of the angular and the ordinate dimension. The annotate tool hands its points on to these. */
import {anglePoints,angularDimensionEntity,ordinateDimensionEntity} from '../../geometry/cad/dimension-layout.js';
import {dimensionDrawing,strokes} from '../../geometry/cad/dimension-drawing.js';
import {dimensionLabel} from '../../geometry/cad/dimension-measure.js';
import {nearestObject} from './cad-pointer-reach.js';

const at=(c,a)=>({x:c.center.x+c.radius*Math.cos(a*Math.PI/180),y:c.center.y+c.radius*Math.sin(a*Math.PI/180),z:c.center.z??0});
/** The straight side that a click means: a line, or the nearest straight part of a polyline. An arc brings both sides at once. */
export function angleSide(entity,p){
 const g=entity?.geometry;if(!g)return null;
 if(entity.type==='LINE')return {geometry:{start:g.start,end:g.end}};
 if(entity.type==='ARC')return {arc:{corner:g.center,p1:at(g,g.startAngle??0),p2:at(g,g.endAngle??0)}};
 const v=g.vertices||[];let best=null;
 for(let i=0;i<(g.closed?v.length:v.length-1);i++){
  const a=v[i],b=v[(i+1)%v.length];if(a.bulge||Math.hypot(b.x-a.x,b.y-a.y)<1e-9)continue;
  const dx=b.x-a.x,dy=b.y-a.y,t=Math.min(1,Math.max(0,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy))),d=Math.hypot(a.x+t*dx-p.x,a.y+t*dy-p.y);if(!best||d<best.d)best={d,geometry:{start:{x:a.x,y:a.y,z:g.elevation??0},end:{x:b.x,y:b.y,z:g.elevation??0}}};
 }
 return best;
}
const SIDES=['LINE','ARC','LWPOLYLINE','POLYLINE'];
const angular=(c,p)=>{
 const [a,b]=c.sides,q=a?.arc||(a&&b?anglePoints(a,b,p):null);
 return q?angularDimensionEntity(q.corner,q.p1,q.p2,p,c.cadSession.activeLayer||'0',c._dimensionStyle()):null;
};
export const DIMENSION_STEPS={
 DIM_ANGULAR:{
  prompt:c=>!c.sides.length?'DIM ANGULAR: Click the first line, or an arc [Esc: Cancel]':c.sides.length===1&&!c.sides[0].arc?'DIM ANGULAR: Click the second line [Esc: Cancel]':'DIM ANGULAR: Click where the arc goes [Esc: Cancel]',
  target:(c,p)=>c.sides.length<(c.sides[0]?.arc?1:2)?nearestObject(c,p,280,e=>SIDES.includes(e.type)):null,
  preview:(c,p)=>c.sides[0]?.arc||c.sides.length===2?angular(c,p):null,
  *step(c,p,hit){
   if(!c.sides[0]?.arc&&c.sides.length<2){
    const side=angleSide(hit??this.target(c,p),p);
    if(!side||side.arc&&c.sides.length){c.onPromptChange(`DIM ANGULAR: No ${c.sides.length?'line':'line or arc'} here.`);return null;}
    if(c.sides.length&&!anglePoints(c.sides[0],side,p)){c.onPromptChange('DIM ANGULAR: These lines are parallel, so they have no angle. Click another second line.');return {ok:false,error:'Parallel lines have no angle'};}
    c.sides.push(side);c._updatePrompt();return {step:c.sides.length+1,point:p};
   }
   const e=angular(c,p);if(!e){c.onPromptChange('DIM ANGULAR: Click further from the corner.');return {ok:false,error:'The arc needs a radius'};}
   const result=yield* c._commitEntity(e,'DIM_ANGULAR_COMMIT',{text:dimensionLabel(e,c.cadSession.document)});if(result.ok)c.sides=[];return result;
  },
 },
 DIM_ORDINATE:{
  prompt:c=>!c.zero?'DIM ORDINATE: Click the zero point [Esc: Cancel]':!c.points.length?'DIM ORDINATE: Click the point to measure [Esc: Cancel]':'DIM ORDINATE: Click where the value goes: above or below for X, beside for Y [Esc: Cancel]',
  preview:(c,p)=>c.zero&&c.points.length?ordinate(c,p):null,
  *step(c,p){
   if(!c.zero){c.zero=p;c._updatePrompt();return {step:2,point:p};}
   if(!c.points.length){c.points.push(p);c._updatePrompt();return {step:3,point:p};}
   const e=ordinate(c,p);if(!e){c.onPromptChange('DIM ORDINATE: Click further from the point.');return {ok:false,error:'The value needs room'};}
   // The zero point stays for the next value.
   const result=yield* c._commitEntity(e,'DIM_ORDINATE_COMMIT',{text:dimensionLabel(e,c.cadSession.document)});if(result.ok)c.points=[];return result;
  },
 },
};
function ordinate(c,p){return ordinateDimensionEntity(c.zero,c.points[0],p,c.cadSession.activeLayer||'0',c._dimensionStyle());}
/** The lines of a dimension that is not placed yet. */
export function previewStrokes(entity){const d=dimensionDrawing(entity,entity.attributes.textHeight);return d?[...strokes(d),...d.fills.flatMap(([a,b,e])=>[[a,b],[b,e],[e,a]])]:[];}
