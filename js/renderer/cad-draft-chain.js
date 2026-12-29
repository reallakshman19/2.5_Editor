/**
 * js/renderer/cad-draft-chain.js
 *
 * The points of a half drawn line, polyline or spline: a repeated point, the second click of a double click, one point
 * back, and a typed length in the direction of the cursor.
 */
import {finishNativeAction,queueNativeControllerInput} from './cad-interactive-transaction.js';
import {pickEventWorldPoint} from './cad-camera-fit.js';
import {pointerReach} from './cad-pointer-reach.js';

const SAME=1e-6,gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,(a.z||0)-(b.z||0));
/** Two clicks at one place are one point; a line of no length is never drawn. */
export const repeats=(a,b)=>Boolean(a&&b)&&gap(a,b)<=SAME;
/** The second press of a double click has already added its point. It goes when it stands on the one before it. */
export function dropDoubleClickPoint(draft){
 const points=draft.chainPoints,n=points.length,near=Math.max(SAME,pointerReach(draft,0)/3);
 if(n>1&&gap(points[n-1],points[n-2])<=near){points.pop();draft.anchorPoint={...points.at(-1)};}
 return points.length;
}
function show(draft){
 const tool=String(draft.activeTool).toUpperCase(),n=draft.chainPoints.length;
 if(!n){draft._clearPreview();draft.onPromptChange(`${tool}: Specify first point [Esc to cancel]`);return;}
 draft.currentPreviewPoint={...draft.anchorPoint};draft._updatePreview();
 draft.onPromptChange(`${tool}: Last point taken back. Specify the next point${['LINE','POLYLINE','SPLINE'].includes(tool)?` (${n} so far) [U=Back, Enter=Finish, C=Close]`:' [U=Back]'}`);
}
/**
 * Takes back the last point while drawing. A line is one object for every two points, so its last object is undone too.
 * Returns false when there is no point to take back; the drawing's own Undo is meant then.
 */
export function takeBackPoint(draft,undo){
 if(!draft?.activeTool||!draft.chainPoints.length)return false;
 return queueNativeControllerInput(draft,()=>{
  const back=()=>{draft.chainPoints.pop();draft.chainIds?.pop();draft.anchorPoint=draft.chainPoints.length?{...draft.chainPoints.at(-1)}:null;show(draft);return true;};
  if(draft.activeTool!=='line'||draft.chainPoints.length<2)return back();
  const last=draft.chainIds?.at(-1),drew=c=>c?.entity?.id===last||(c?.commands||[]).some(drew),added=draft.cadSession?.commandHistory?.undoStack?.at(-1);
  // Something else was done since: then that is the last step, and the line stays.
  if(!last||!drew(added))return finishNativeAction(undo(),result=>Boolean(result));
  return finishNativeAction(undo(),result=>result?back():false);
 });
}
/** Where a typed length ends: from the anchor towards the cursor, with ortho, angle guide and snap as they are shown. */
export function pointTowardsCursor(draft,anchor,length){
 const ev=draft?.lastPointer;if(!ev||!anchor||!Number.isFinite(length))return null;
 const raw=pickEventWorldPoint(draft.renderer,draft.container,ev,anchor);if(!raw)return null;
 const snap=draft.snapController,point=(snap?.shouldResolvePoint?.(ev.shiftKey)?snap.resolveSnap(raw,anchor,{shiftKey:ev.shiftKey})?.point:null)??raw;
 const dx=point.x-anchor.x,dy=point.y-anchor.y,d=Math.hypot(dx,dy);if(!(d>SAME))return null;
 const clean=v=>Math.abs(v-Math.round(v*1e6)/1e6)<1e-9?Math.round(v*1e6)/1e6:v;
 return {x:clean(anchor.x+dx/d*length),y:clean(anchor.y+dy/d*length),z:anchor.z||0};
}
