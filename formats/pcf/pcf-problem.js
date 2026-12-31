// Tells a PCF from a file that only has its name, and a whole one from one that was cut off.
import {PCF_BLOCK_TYPES,splitPcfBlocks} from '../../js/vendor/splitPcfBlocks.js';
const POSITION=/^\s*(?:END-POINT|CENTRE-POINT|BRANCH[1-9]\d*-POINT|CO-ORDS|COORDS)(?=\s|$)(.*)$/,numbers=text=>(text.trim().split(/\s+/).slice(0,3).filter(v=>v!==''&&Number.isFinite(Number(v)))).length;
/** Parts that always have two ends. A cut in the last one leaves it with one, or with half a coordinate. */
const TWO_ENDS=new Set(['PIPE','ELBOW','BEND','TEE','REDUCER','REDUCER-CONCENTRIC','REDUCER-ECCENTRIC','VALVE','FLANGE','GASKET','COUPLING']);
/** Why this text cannot be opened as a PCF: {code,reason}, or null when it can. */
export function pcfProblem(text){
 if(!String(text??'').trim())return {code:'EMPTY',reason:'the file is empty'};
 const blocks=splitPcfBlocks(text),rows=b=>b.lines.map(l=>POSITION.exec(l)).filter(Boolean);
 if(!blocks.some(b=>rows(b).some(m=>numbers(m[1])===3)))return {code:'NOT_A_PCF',reason:'the file has no piping parts with a position, so it is not a PCF'};
 // A value that cannot be read inside the file is the business of its part. Only the very last line can be cut off.
 const last=blocks.at(-1),end=POSITION.exec(String(text).trimEnd().split(/\r?\n/).at(-1)),cutLine=end&&end[1].trim().split(/\s+/).filter(Boolean).length<3,ends=rows(last).filter(m=>/^\s*END-POINT/.test(m[0]));
 if(cutLine||TWO_ENDS.has(last.type)&&ends.length<2)return {code:'CUT_OFF',reason:`the file stops in the middle of its last part, ${String(last.type).toLowerCase()} ${blocks.length} of the file`};
 return null;
}
/** The text without its unfinished last part: {text,objects}, or null when no part is left. */
export function readablePcf(text){
 const lines=String(text).split(/\r?\n/),at=lines.findLastIndex(l=>PCF_BLOCK_TYPES.has(l.trim().split(/\s+/)[0]));if(at<1)return null;
 const part=lines.slice(0,at).join('\n')+'\n';return pcfProblem(part)?null:{text:part,objects:splitPcfBlocks(part).length};
}
