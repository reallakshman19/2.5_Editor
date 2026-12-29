/**
 * js/ui/cad/cad-step-back.js
 *
 * U and Ctrl+Z while a tool is at work: first the point that was picked last goes, and the tool stays. Only when
 * nothing is half done they undo the last change of the drawing.
 */
import {resetCadActiveToolStep} from '../../tabs/viewer-cad-esc.js';
import {takeBackPoint} from '../../renderer/cad-draft-chain.js';

export function stepBack(coord){
 const undo=()=>coord.undo?.(),sync=tool=>coord._ctx?.syncCadHud?.('',tool);
 const draft=coord.draftController;
 if(draft?.isToolActive?.()){const back=takeBackPoint(draft,undo);sync(draft.activeTool);return back===false?undo():back;}
 const notes=coord.annotateController;
 if(notes?.isToolActive?.()&&notes.points?.length){notes.points.pop();notes._clearPreview?.();notes._updatePrompt?.();sync(notes.activeTool?.toLowerCase?.());return true;}
 const edit=coord.modifyController,area=edit?.utilityController;
 if(area?.activeTool==='AREA'&&area.areaPoints?.length>1){area.areaPoints.pop();area._updatePrompt?.();sync(area.activeTool);return true;}
 const half=edit?.isToolActive?.()&&(edit.transformController?.basePoint||edit.pickedEntity1||edit.breakJoinController?.breakPoint1||edit.breakJoinController?.targetEntity||edit.breakJoinController?.pickedIds?.length||edit.routingModifyController?.pickedEntity1||area?.firstPoint||area?.areaPoints?.length);
 return half?resetCadActiveToolStep(coord):undo();
}
