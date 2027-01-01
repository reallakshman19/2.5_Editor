// The values at the cursor are loaded when a tool runs for the first time. DYN on the command line switches them off and on.
import {hudTools} from './hud-tools.js';
import {lastOptions,keepOptions} from './last-options.js';
const kept=()=>lastOptions('cursor',{on:true});
export function createCursorHost({shell,running,mode}){
 let input=null,loading=null;const canvas=()=>shell.renderer?._renderer?.domElement;
 const load=()=>loading??=import('../edit/index.js').then(m=>{input=m.createCursorInput({canvas,cad:()=>shell.drawing(),hud:()=>shell.getHudApi(),view:()=>['plan',null,undefined].includes(shell.renderer?._activeViewPreset),isOn:()=>kept().on&&mode()!=='edit',submit:text=>shell.drawing().commandBar.submit(text),cancel:()=>shell.cancelTool()});input.refresh();}).catch(()=>{loading=null;});
 const move=()=>{if(input)return window.removeEventListener('pointermove',move,true);if(kept().on&&mode()!=='edit'&&running())void load();};window.addEventListener('pointermove',move,true);hudTools.cursor=()=>input?.refresh();
 return {type:text=>Boolean(input?.type(text)),toggle(){const on=!kept().on;keepOptions('cursor',{on});input?.refresh();shell.setViewerStatus(on?'Values at the cursor are on':'Values at the cursor are off','idle');return true;},destroy(){hudTools.cursor=null;window.removeEventListener('pointermove',move,true);input?.destroy();}};
}
