/**
 * macro/macro-cad-bridge-edit.js
 *
 * CAD macros that do what a tool on screen does with a click: FILLET, CHAMFER, OFFSET, TRIM, EXTEND, ROTATE, SCALE,
 * ARRAY, the dimensions, SELECTSIMILAR and the drawing aids. Both use the same commands, so both give the same drawing.
 */
import {ArrayEntitiesCommand,ChamferCommand,ExtendEntitiesCommand,FilletCommand,OffsetCommand,RotateEntitiesCommand,ScaleEntitiesCommand,TrimEntitiesCommand} from '../core/commands/cad/index.js';
import {edgeCandidateIds} from '../core/geometry/cad-edge-candidates.js';
import {followingText} from '../geometry/cad/dimension-measure.js';
import {formatDimensionLength} from '../core/geometry/cad-unit-format.js';
import {newTextHeight,noteTextHeight} from '../geometry/cad/dimension-size.js';
import {angularDimensionEntity,anglePoints,linearDimensionEntity,linearDimensionLayout,ordinateDimensionEntity,radiusDimensionEntity,radiusDimensionLayout} from '../geometry/cad/dimension-layout.js';
import {currentStyles} from '../geometry/cad/drawing-setup.js';
import {dimensionLabel} from '../geometry/cad/dimension-measure.js';
import {angleSide} from '../js/renderer/cad-dimension-steps.js';
import {runDraftingAidCommand} from '../js/ui/cad/cad-drafting-aid-commands.js';
import {collectSimilarEntities} from '../js/ui/cad/cad-selection-helpers.js';
import {resolveIds} from './macro-cad-bridge-modify.js';

const ORIGIN={x:0,y:0,z:0};
const NOTHING={
 TRIM:'TRIM: Nothing crosses this object there, so nothing was cut',EXTEND:'EXTEND: Nothing lies ahead of this end, so nothing was extended',
 FILLET:'FILLET: Nothing changed, these two sides have no corner',CHAMFER:'CHAMFER: Nothing changed, these two sides have no corner',OFFSET:'OFFSET: Nothing was drawn, the distance leaves no shape on this side',
};
const AIDS={ORTHO:'Ortho',GRID:'Snap to grid',SNAP:'Snap to grid',POLAR:'Angle guide',OSNAP:'Object snap'};
const listed=token=>String(token||'').split(',').map(s=>s.trim()).filter(Boolean);

export function executeEditMacroCommand(cmdName,ctx,{target,values,opts,layerId,parseCadPoint,commitCommand,commitEntity}){
 const {coordinator,session}=target,doc=session.document,number=(...v)=>Number(v.find(x=>x!=null)??NaN),params=coordinator?.modifyController?.params;
 const isIds=token=>{const ids=listed(token);return ids.length>0&&ids.every(id=>doc.getEntity(id));};
 const run=(command,message)=>commitCommand(target,command,ctx,(res,out)=>{
  const c=res.changeSet;return NOTHING[cmdName]&&c&&!['added','modified','deleted'].some(k=>c[k]?.length)?NOTHING[cmdName]:typeof message==='function'?message(out):message;
 });
 const pick=key=>opts[key]?parseCadPoint(opts[key],ORIGIN):null;

 if(AIDS[cmdName]){
  if(!coordinator)throw new Error(cmdName+' needs the drawing page');
  const result=runDraftingAidCommand(coordinator,cmdName,[cmdName,...values]);
  if(!result)throw new Error(`${cmdName} takes ON or OFF${cmdName==='POLAR'?', or an angle up to 90':''}`);
  return {message:`${AIDS[cmdName]} ${result.enabled?'on':'off'}${result.angleDeg?` (${result.angleDeg}°)`:''}`};
 }
 if(cmdName==='SELECTSIMILAR'){
  const seed=doc.getEntity(values[0]||session.selectionManager?.getIds?.()?.[0]);
  if(!seed)throw new Error('SELECTSIMILAR needs an object: SELECTSIMILAR <id>');
  const found=coordinator?.selectSimilar?coordinator.selectSimilar(seed):collectSimilarEntities(doc,seed);
  if(!coordinator?.selectSimilar)session.selectionManager?.select?.(found.map(e=>e.id));
  return {message:`SELECTSIMILAR: ${found.length} ${seed.type} selected`};
 }
 if(cmdName==='FILLET'){
  const radius=number(opts.R,opts.RADIUS,values.length===1?values[0]:null);
  if(Number.isFinite(radius)&&values.length<2){coordinator?.modifyController?.setParam?.('filletRadius',radius);return {message:`FILLET radius set to ${radius} mm`};}
  return run(new FilletCommand({entity1Id:values[0],entity2Id:values[1],radius:Number.isFinite(radius)?radius:(params?.filletRadius??50),pick1:pick('PICK1'),pick2:pick('PICK2')}),'FILLET applied');
 }
 if(cmdName==='CHAMFER'){
  const d1=number(opts.D1,opts.D,values.length===1?values[0]:null),d2=number(opts.D2,d1);
  if(Number.isFinite(d1)&&values.length<2){coordinator?.modifyController?.setParam?.('chamferDist1',d1);coordinator?.modifyController?.setParam?.('chamferDist2',d2);return {message:`CHAMFER D1=${d1}, D2=${d2} mm`};}
  return run(new ChamferCommand({entity1Id:values[0],entity2Id:values[1],dist1:Number.isFinite(d1)?d1:(params?.chamferDist1??50),dist2:Number.isFinite(d2)?d2:(params?.chamferDist2??50),pick1:pick('PICK1'),pick2:pick('PICK2')}),'CHAMFER applied');
 }
 if(cmdName==='OFFSET'){
  const distance=number(opts.D,opts.DISTANCE,values.length===1?values[0]:null);
  if(Number.isFinite(distance)&&values.length<2){coordinator?.modifyController?.setParam?.('offsetDistance',distance);return {message:`OFFSET distance set to ${distance} mm`};}
  return run(new OffsetCommand({entityId:values[0],distance:Number.isFinite(distance)?distance:(params?.offsetDistance??100),sidePoint:values[1]?parseCadPoint(values[1],ORIGIN):{x:0,y:100,z:0}}),'OFFSET applied');
 }
 if(cmdName==='TRIM'||cmdName==='EXTEND'){
  if(values.length<2)throw new Error(`${cmdName} requires entityId [edgeId,edgeId2] pickX,pickY`);
  const entity=doc.getEntity(values[0]);if(!entity)throw new Error(`${cmdName}: No object ${values[0]}`);
  // Without edges every visible object can cut or stop it, as on screen.
  const edges=values.length>2?listed(values[1]):edgeCandidateIds(doc,entity),point=parseCadPoint(values.at(-1),ORIGIN);
  return run(cmdName==='TRIM'?new TrimEntitiesCommand({entityId:entity.id,cuttingEdgeIds:edges,clickPoint:point}):new ExtendEntitiesCommand({entityId:entity.id,boundaryEdgeIds:edges,pickPoint:point}),`${cmdName} applied to ${values[0]}`);
 }
 if(cmdName==='ROTATE'){
  // An object can have a number for its name: it is one here only when an angle follows.
  const own=values.length>=2&&isIds(values[0])&&Number.isFinite(Number(values[1])),rest=own?values.slice(1):values,angle=Number(rest[0]);
  if(!Number.isFinite(angle))throw new Error('ROTATE requires numeric angle: ROTATE [id,id2] angle [px,py]');
  return run(new RotateEntitiesCommand(resolveIds(doc,session,ctx,own?values[0]:null),rest[1]?parseCadPoint(rest[1],ORIGIN):{...ORIGIN},angle),`ROTATE (${angle}°) applied`);
 }
 if(cmdName==='SCALE'||cmdName==='SCALE_ENT'){
  const own=values.length>=2&&isIds(values[0]),rest=own?values.slice(1):values,axis=String(rest[0]).split(',');
  const factor=axis.length===2||axis.length===3?{x:Number(axis[0]),y:Number(axis[1]),z:Number(axis[2]??1)}:Number(rest[0]);
  return run(new ScaleEntitiesCommand(resolveIds(doc,session,ctx,own?values[0]:null),rest[1]?parseCadPoint(rest[1],ORIGIN):{...ORIGIN},factor),`SCALE (${axis.join(',')}x) applied`);
 }
 if(cmdName==='ARRAY'){
  const own=values[0]&&!/^(RECT|POLAR)$/i.test(values[0])&&isIds(values[0]),rest=own?values.slice(1):values,ids=resolveIds(doc,session,ctx,own?values[0]:null);
  if(!ids.length)throw new Error('ARRAY requires source entities');
  const mode=String(rest[0]||'RECT').toUpperCase(),turn=!values.some(v=>/NOROTATE/i.test(v));
  const shape=mode==='POLAR'
   ?{mode:'POLAR',count:Number(rest[1]),center:parseCadPoint(rest[2]||'0,0',ORIGIN),fillAngleDeg:rest[3]&&!/NOROTATE/i.test(rest[3])?Number(rest[3]):360,rotateItems:turn}
   :{mode:'RECT',rows:Number(rest[1]??1),cols:Number(rest[2]??2),rowSpacing:Number(rest[3]??500),colSpacing:Number(rest[4]??500)};
  return run(new ArrayEntitiesCommand(ids,shape),`ARRAY (${mode}) created copies`);
 }
 const typed=Number(opts?.H??opts?.HEIGHT),style=()=>{const s=drawingStyle();return typed>0?{...s,textHeight:typed}:s;};
 const drawingStyle=()=>coordinator?.annotateController?._dimensionStyle?.()||{textHeight:points=>newTextHeight(doc,session.renderModel?.bounds,points),format:value=>formatDimensionLength(value,doc,'doc'),follow:{...followingText(doc),styleName:currentStyles(doc).dim?.name}};
 if(cmdName==='DIM_LINEAR'||cmdName==='DIM_ALIGNED'){
  if(values.length<3)throw new Error(`${cmdName} requires 3 points: p1 p2 placement`);
  const p1=parseCadPoint(values[0],ctx.lastPoint||ORIGIN),p2=parseCadPoint(values[1],p1),p3=parseCadPoint(values[2],p2);
  const layout=linearDimensionLayout(cmdName,p1,p2,p3,style());if(!layout)throw new Error(`${cmdName}: zero-length span`);
  return commitEntity(target,linearDimensionEntity(cmdName,p1,p2,layout,layerId,style().follow),ctx,`CAD ${cmdName} created (${layout.text})`,{lastPoint:p3});
 }
 if(cmdName==='DIM_RADIUS'||cmdName==='DIM_DIAMETER'){
  if(values.length<2)throw new Error(`${cmdName} requires curveId and placement point`);
  const curve=doc.getEntity(values[0]);if(!curve||!['CIRCLE','ARC'].includes(curve.type))throw new Error(`${cmdName} requires a CIRCLE or ARC entity ID`);
  const layout=radiusDimensionLayout(curve,parseCadPoint(values[1],curve.geometry.center),{...style(),across:cmdName==='DIM_DIAMETER'});
  return commitEntity(target,radiusDimensionEntity(layout,layerId,style().follow),ctx,`CAD ${cmdName} created (${layout.text})`,{lastPoint:layout.pOut});
 }
 if(cmdName==='DIM_ANGULAR'){
  // Two lines or an arc by name, or a corner and a point on each side; the last point says where the arc goes.
  const at=parseCadPoint(values.at(-1),ORIGIN),objects=values.slice(0,-1).map(v=>doc.getEntity(v));
  let q=null;
  if(objects.length===1&&objects[0]?.type==='ARC')q=angleSide(objects[0],at).arc;
  else if(objects.length===2&&objects.every(Boolean)){const sides=objects.map(e=>angleSide(e,at));if(sides.some(s=>!s?.geometry))throw new Error('DIM_ANGULAR takes two lines, or one arc');q=anglePoints(sides[0],sides[1],at);if(!q)throw new Error('DIM_ANGULAR: These lines are parallel, so they have no angle');}
  else if(values.length===4){const corner=parseCadPoint(values[0],ORIGIN);q={corner,p1:parseCadPoint(values[1],corner),p2:parseCadPoint(values[2],corner)};}
  const e=q&&angularDimensionEntity(q.corner,q.p1,q.p2,at,layerId,style());
  if(!e)throw new Error('DIM_ANGULAR takes two lines, an arc, or a corner and two points, and then where the arc goes');
  return commitEntity(target,e,ctx,`CAD DIM_ANGULAR created (${dimensionLabel(e,doc)})`,{lastPoint:at});
 }
 if(cmdName==='DIM_ORDINATE'){
  if(values.length<3)throw new Error('DIM_ORDINATE requires zero point, point to measure and text point');
  const zero=parseCadPoint(values[0],ORIGIN),point=parseCadPoint(values[1],zero),end=parseCadPoint(values[2],point),axis=['X','Y'].includes(String(opts.AXIS).toUpperCase())?String(opts.AXIS).toUpperCase():null;
  const e=ordinateDimensionEntity(zero,point,end,layerId,{...style(),axis});if(!e)throw new Error('DIM_ORDINATE: the text point must lie away from the point');
  return commitEntity(target,e,ctx,`CAD DIM_ORDINATE created (${dimensionLabel(e,doc)})`,{lastPoint:end});
 }
 return null;
}
/** The height that a note without H= takes, the same as on screen. */
export function nextNoteHeight(target,points){return target.coordinator?.annotateController?.noteTextHeight?.(points)??noteTextHeight(target.session.document,target.session.renderModel?.bounds,points);}
