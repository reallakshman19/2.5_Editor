/**
 * js/renderer/cad-line-edit-steps.js
 *
 * The steps of Trim, Extend, Offset, Fillet and Chamfer for CadModifyController. The click itself says which part of an
 * object is meant, so none of them uses a snapped point: a snap would move the click onto a crossing or the line itself.
 */
import {ChamferCommand,ExtendEntitiesCommand,FilletCommand,OffsetCommand,TrimEntitiesCommand} from '../../core/commands/cad/index.js';
import {edgeCandidateIds} from '../../core/geometry/cad-edge-candidates.js';

const changed=result=>{const c=result?.changeSet;return !c||['added','modified','deleted'].some(k=>c[k]?.length);};
/** Runs the command and says so when the drawing stayed as it was. */
function* apply(tool,command,event,details,nothing){
 const result=yield* tool._execModify(command,event,details);
 if(result.ok&&!changed(result)){tool.onPromptChange(nothing);return {...result,noChange:true};}
 return result;
}
const again=(tool,result)=>{if(result.ok&&!result.noChange)tool._updatePrompt();return result;};
const missing=(tool,text)=>{tool.onPromptChange(text);return null;};

export function* trimStep(tool,entity,point){
 if(!entity)return missing(tool,'TRIM: No object here. Click the part to cut away.');
 return again(tool,yield* apply(tool,new TrimEntitiesCommand({entityId:entity.id,cuttingEdgeIds:edgeCandidateIds(tool.cadSession.document,entity),clickPoint:point}),'TRIM_COMMIT',{entityId:entity.id,clickPoint:point},'TRIM: Nothing crosses this object, so nothing was cut. Click another part.'));
}
export function* extendStep(tool,entity,point){
 if(!entity)return missing(tool,'EXTEND: No object here. Click near the end to extend.');
 return again(tool,yield* apply(tool,new ExtendEntitiesCommand({entityId:entity.id,boundaryEdgeIds:edgeCandidateIds(tool.cadSession.document,entity),pickPoint:point}),'EXTEND_COMMIT',{entityId:entity.id,pickPoint:point},'EXTEND: Nothing lies ahead of this end, so nothing was extended. Click another end.'));
}
export function* offsetStep(tool,entity,point){
 if(tool.step===1){
  if(!entity)return missing(tool,'OFFSET: No object here. Click the object to offset.');
  tool.pickedEntity1=entity;tool.step=2;tool._updatePrompt();return {step:2,entity};
 }
 if(tool.step!==2||!tool.pickedEntity1)return null;
 const entityId=tool.pickedEntity1.id,distance=tool.params.offsetDistance,sidePoint=point||{x:0,y:0};
 const result=yield* apply(tool,new OffsetCommand({entityId,distance,sidePoint}),'OFFSET_COMMIT',{entityId,distance,sidePoint},'OFFSET: The distance leaves nothing on this side. Type a smaller distance.');
 tool.step=1;tool.pickedEntity1=null;return again(tool,result);
}
/** Fillet and Chamfer: two lines, two sides of one polyline, or the ends of two outlines. */
export function* cornerStep(tool,entity,point){
 const name=tool.activeTool,fillet=name==='FILLET',side='Click a line or a side of a polyline.';
 if(!entity)return missing(tool,`${name}: No object here. ${side}`);
 if(!['LINE','LWPOLYLINE'].includes(entity.type))return missing(tool,`${name}: This tool works on lines and polylines. ${side}`);
 if(tool.step===1){
  tool.pickedEntity1=entity;tool.pickedPoint1=point?{x:point.x,y:point.y}:null;tool.step=2;tool._updatePrompt();return {step:2,entity1:entity};
 }
 if(tool.step!==2||!tool.pickedEntity1)return null;
 if(entity.id===tool.pickedEntity1.id&&entity.type==='LINE')return missing(tool,`${name}: This is the same line. Click the other side of the corner.`);
 const {filletRadius,chamferDist1,chamferDist2}=tool.params,ids={entity1Id:tool.pickedEntity1.id,entity2Id:entity.id,...(fillet?{radius:filletRadius}:{dist1:chamferDist1,dist2:chamferDist2})};
 const params={...ids,pick1:tool.pickedPoint1,pick2:point};
 const result=yield* apply(tool,fillet?new FilletCommand(params):new ChamferCommand(params),name+'_COMMIT',ids,`${name}: These lines are parallel, so they have no corner. Pick two others.`);
 tool.step=1;tool.pickedEntity1=tool.pickedPoint1=null;return again(tool,result);
}
