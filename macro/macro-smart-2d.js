// The tools of Smart 2D Model as macro commands. What a command does is in macro-smart-2d-run.js and is loaded
// with the editing tools on first use, so that the page still starts without the catalogue and the planning of changes. A drawing of 2D Draw keeps its own commands.
import {ASYNC_ROUTE_CONTEXT} from './macro-prepared-route.js';
/** Commands that exist only here. */
export const SMART_2D_ONLY=Object.freeze(['PLACE','TRAY','STEEL','WALL','SLAB','EXTRUDE','OPENING','MATERIAL','CHANGE','MATCH','SWAP','MOVE_PART','COPY_PART','ROTATE_PART','STRETCH_PART','DELETE_PART','GUIDE_EDIT','SELECTLINE']);
/** Commands of 2D Draw that also work in the model, on construction guides and notes. */
export const SMART_2D_SHARED=Object.freeze(['RECTANGLE','RECT','POLYGON','ELLIPSE','MTEXT','LEADER','DIM_LINEAR','DIM_ALIGNED','DIM_RADIUS','HATCH','AREA','SELECTSIMILAR']);
/** Commands the model had already: with the terminal they do what the tool on the screen does. */
const CHANGED=['CIRCLE','ARC','SELALL','DIST','AUTO_BEND','AUTOBEND','AUTO_TEE','AUTOTEE'];
export function registerSmart2dCommands(register,getHandler){
 const run=(name,args,ctx,before)=>import('../js/edit/index.js').then(m=>m.runSmart2d(name,args,ctx,before));
 for(const name of [...SMART_2D_ONLY,...SMART_2D_SHARED])register(name,(args,ctx)=>{
  if(!ctx?.getRouteEngine?.())throw Error(name+(SMART_2D_SHARED.includes(name)?' requires an active 2D CAD document (click New 2D or run CAD_NEW)':' works in Smart 2D Model'));
  if(!ctx[ASYNC_ROUTE_CONTEXT])throw Error(name+' runs in the macro terminal, one line after the other');
  if(SMART_2D_ONLY.includes(name)&&ctx.getCadCoordinator?.()?.hasDocument?.())throw Error(name+' works in Smart 2D Model, not on a flat drawing');
  return run(name,args,ctx);
 });
 // PICK and SET work in both modes.
 for(const [name,does] of [['PICK','runPick'],['SET','runSet']])register(name,(args,ctx)=>{if(!ctx?.[ASYNC_ROUTE_CONTEXT])throw Error(name+' runs in the macro terminal, one line after the other');return import('../js/edit/index.js').then(m=>m[does](args,ctx));});
 for(const name of CHANGED){const before=getHandler(name);if(before)register(name,(args,ctx)=>ctx?.[ASYNC_ROUTE_CONTEXT]&&ctx.getRouteEngine?.()?.executeAsync?run(name.replace('AUTOBEND','AUTO_BEND').replace('AUTOTEE','AUTO_TEE'),args,ctx,before):before(args,ctx));}
}
