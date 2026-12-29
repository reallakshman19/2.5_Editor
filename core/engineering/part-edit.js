// What picked parts of the Smart 2D model can do (move, turn, copy, stretch, delete) and the one engine command for it.
// The selection bar and the macro terminal both work through this, so that they give the same model.
import {createCommand,CommandTypes} from '../../editor/command-types.js';
import {uid} from '../../editor/route-engine-utils.js';
import {engineeringEditCapabilities} from '../../editor/engineering-edit-capabilities.js';
import {viewportEndpointCommand} from '../../editor/viewport-endpoint-intent.js';
import {isVisualRouteCorner} from './visual-route-corner.js';
import {isSolidRecord} from './solid-edit.js';
import {slideOf} from './slide-part.js';
import './delete-parts.js'; // adds the operation deleteParts
const STEEL_RULES={joined:'FOLLOW',columns:'PLUMB'},KEYS=['x','y','z'],finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite),xyz=p=>({x:p.x,y:p.y,z:p.z}),plus=(a,b)=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const nothing=Object.freeze({move:false,rotate:false,copy:false,stretch:false,delete:false});
const pointsOf=c=>[c.geometry?.ep1,c.geometry?.ep2,c.geometry?.origin,...(c.type==='GUIDE'?c.geometry?.points||[]:[])].filter(finite).map(xyz);

/** refs: the records behind the parts, as pick-scope.js finds them. Null when a part has no owner in the model. */
export function editablePart(model,parts,refs){
 const part=parts.at(-1),owners=parts.map(c=>isSolidRecord(c)?{owner:{kind:'solid'}}:isVisualRouteCorner(c)?{owner:{kind:'corner'}}:engineeringEditCapabilities(model,c)),{owner,placement,equipment}=owners.at(-1);if(!owner)return null;
 const steel=owners.every(o=>o.owner?.kind==='steel'),one=parts.length===1,kind=steel?'steel':one?owner.kind:'mixed',extent=parts.flatMap(pointsOf);if(!extent.length)return null;
 const min={},max={};for(const k of KEYS){min[k]=Math.min(...extent.map(p=>p[k]));max[k]=Math.max(...extent.map(p=>p[k]));}
 const middle={x:(min.x+max.x)/2,y:(min.y+max.y)/2,z:(min.z+max.z)/2},ends=one&&(kind==='steel'||kind==='span')?owner.nodes.map(xyz):null,anchor=!ends&&one&&finite(part.geometry?.origin)?xyz(part.geometry.origin):middle;
 const shell=equipment&&part.type==='EQUIPMENT-SHELL',free=kind==='inline'&&placement,[ref]=one&&kind==='attachment'?refs:[],slide=ref?.routeId?slideOf(model,ref):null;
 const can=steel?{move:true,rotate:true,copy:true,stretch:one,delete:true}:kind==='span'?{move:true,rotate:true,copy:true,stretch:true,delete:true}:kind==='guide'?{move:true,rotate:true,copy:true,stretch:false,delete:true}
  :kind==='mixed'?{...nothing,delete:refs.length>0}:kind==='inline'?{...nothing,move:shell||free,rotate:free,delete:!equipment}:kind==='attachment'?{...nothing,move:Boolean(slide),delete:true}:nothing;
 return {part,owners,owner,kind,steel,one,extent,min,max,ends,anchor,shell,slide,ref,can,routeIds:steel?[...new Set(owners.map(o=>o.owner.route.id))]:owner.route?[owner.route.id]:[]};
}
/** The command of an intent: {steel} and {command} go through executeAsync, {network} through executeNetwork. */
export function partEditCommand(target,intent,{copyId=null,source='selection-bar'}={}){
 const {part,owner,kind,steel,ends,anchor,shell,slide,routeIds}=target,{kind:op,delta,axis,angle,end=1}=intent,pivot=intent.pivot||anchor,send=(type,payload)=>({command:createCommand(type,payload,{source})}),d=delta&&{dx:delta.x,dy:delta.y,dz:delta.z};
 if(steel){
  const c={operation:op,routeIds,...(op==='copy'?{delta,count:1,newMarks:true,copyId:copyId??globalThis.crypto.randomUUID()}:op==='delete'?{}:op==='rotate'?{pivot,axis,angle,...STEEL_RULES}:op==='stretch'?{end:end?'end':'start',delta,...STEEL_RULES}:{delta,...STEEL_RULES})};
  return {steel:c,...send(CommandTypes.EDIT_STEEL_MEMBERS,c)};
 }
 if(kind==='span')return {network:op==='stretch'?viewportEndpointCommand(owner,end,plus(ends[end],delta)):op==='rotate'?{type:'rotateNetwork',routeId:owner.route.id,pivot,axis,angle}:op==='copy'?{type:'copyNetwork',copyId:copyId??uid('copy'),routeId:owner.route.id,...d}:{type:'translate',routeId:owner.route.id,...d}};
 if(slide){const mm=delta.x*slide.axis.x+delta.y*slide.axis.y+delta.z*slide.axis.z,c=slide.command(mm);return slide.kind==='SUPPORT'?send(CommandTypes.EDIT_INLINE_COMPONENT,c):{network:c};}
 if(kind==='guide')return op==='delete'?send(CommandTypes.GUIDE_DELETE,{id:part.id}):send(CommandTypes.GUIDE_TRANSFORM,{id:part.id,...(op==='copy'?{copyIds:[copyId??uid('guide')]}:{}),transform:op==='rotate'?{kind:op,pivot,axis:{x:+(axis==='X'),y:+(axis==='Y'),z:+(axis==='Z')},angle}:{kind:op,delta}});
 if(shell)return send(CommandTypes.EDIT_AUTHORED_EQUIPMENT,{id:part.id,operation:'translate',delta,releasePipe:false});
 return send(CommandTypes.EDIT_INLINE_COMPONENT,{id:part.id,...(op==='rotate'?{operation:'rotate',pivot,axis,angle}:{operation:'translate',delta})});
}
