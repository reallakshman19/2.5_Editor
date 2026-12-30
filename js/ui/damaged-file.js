import {drawingProblem} from '../../formats/dxf/drawing-damage.js';
import {pcfProblem} from '../../formats/pcf/pcf-problem.js';
// A damaged, empty or foreign file never replaces the open work. It is refused here, before anything on screen changes.
const refuse=(problem,readable)=>{throw Object.assign(Error(problem.reason+'. Your open work was not changed.'),{code:'DAMAGED_FILE',problem:problem.code,readable});};
export function refuseDamagedDrawing(document,{converted=false}={}){
 const problem=drawingProblem(document);if(!problem)return;
 refuse(converted?{code:problem.code,reason:'this DWG could not be read'}:problem,converted?null:{kind:'dxf',document});
}
export function refuseDamagedPcf(text){const problem=pcfProblem(text);if(problem)refuse(problem,problem.code==='CUT_OFF'?{kind:'pcf',text}:null);}
/** Offers what can still be read as a new copy, beside the message in the status line. */
export function offerReadablePart(error,name,open,status){
 if(error?.code!=='DAMAGED_FILE'||!globalThis.document?.body)return;
 void import('../edit/index.js').then(m=>m.openDamagedFileDialog({error,name,open})).catch(e=>status?.('The readable part could not be prepared: '+e.message,'error'));
}
/** A UXML that holds no part at all does not replace the model. */
export function refuseEmptyModel(model){if(!['routes','components','guides'].some(k=>model?.[k]?.length)&&!model?.reference?.components?.length)refuse({code:'NOTHING_IN_IT',reason:'the file has no piping parts'},null);}
const KEPT=' Your open work was not changed.';
const CUT=/end of JSON|unterminated|expected .*(?:after|or|property)|end of (?:data|input)|unexpected EOF|incomplete (?:UXML|indexed|XRECORD)|directory (?:bounds|checksum)/i;
const FOREIGN=/JSON|UXML root element not found|Unsupported engineering project|valid UXML|staged SJSON (?:branch|source)/i;
/** The fault of a file in plain words, in place of the words of the program. */
export function plainReason(error){
 const text=String(error?.message||error);if(error?.code==='DAMAGED_FILE')return text;
 return CUT.test(text)?'the file is damaged, its end is missing.'+KEPT:FOREIGN.test(text)||error?.name==='SyntaxError'?'the file does not hold what its name says.'+KEPT:text;
}
export const projectFault=(error,name)=>{const reason=plainReason(error);return name+' was not opened: '+reason+(reason.endsWith(KEPT)||reason.endsWith(KEPT.trim())?'':'.'+KEPT);};
