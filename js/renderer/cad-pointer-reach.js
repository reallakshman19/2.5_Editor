/**
 * js/renderer/cad-pointer-reach.js
 *
 * What a click means on a drawing: how near is near enough, and which object is meant.
 * Every tool uses the same reach as object snap, in pixels, so it is the same at any zoom.
 */
import {cadPointerNdc,isRendererPlanView} from './cad-entity-pick.js';

/** The reach around the pointer in drawing units. `without` is for callers that have no camera, such as scripts. */
export function pointerReach(controller,without){
 const camera=controller.renderer?._camera,reach=camera?controller.snapController?.calculateWorldTolerance?.(camera,controller.container?.clientHeight||800):null;
 return reach>0?reach:without;
}
/** The object nearest to a point, among those the tool accepts. */
export function nearestObject(controller,point,without,accepts=()=>true){
 const session=controller.cadSession;if(!point||!session?.hasDocument?.())return null;
 for(const id of session.spatialIndex?.searchPoint?.(point.x,point.y,pointerReach(controller,without),{preferSmallest:true})||[]){
  const entity=session.getEntity(id);if(entity&&!entity.state?.deleted&&accepts(entity))return entity;
 }
 return null;
}
/**
 * The object under a click. Seen from above, the one whose line is nearest to the pointer: the 3D picking would
 * return any line within its own reach, which at a crossing can be the other one. It still finds text and fills.
 */
export function objectUnderPointer(controller,ev,point,without,accepts=()=>true){
 const {renderer,container,cadSession:session}=controller;
 if(renderer?._camera&&isRendererPlanView(renderer)){const near=nearestObject(controller,point,without,accepts);if(near)return near;}
 const ndc=renderer&&container&&ev?cadPointerNdc(ev,renderer,container):null,hit=ndc?renderer.pick?.(ndc.x,ndc.y):null;
 if(hit?.comp&&session?.hasDocument?.()){const entity=session.getEntity(hit.comp.sourceEntityId||hit.comp.id);if(entity&&!entity.state?.deleted&&accepts(entity))return entity;}
 return nearestObject(controller,point,without,accepts);
}
