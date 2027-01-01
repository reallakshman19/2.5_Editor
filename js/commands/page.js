// Connects the command list to the page: how each kind of command is started, and where a typed letter goes.
import {commands,MODES} from './index.js';
import {typedKeys} from './keys.js';
import {belongsElsewhere} from '../../core/workspaces/index.js';
import {keepOptions} from '../ui/last-options.js';
import {openingTool} from '../ui/tool-opening.js';
import {createCursorHost} from '../ui/cursor-input-host.js';
import {createMacroHost} from '../ui/macro-host.js';
import {createGestureHost} from '../ui/gesture-host.js';
import {createTouchView} from '../ui/touch-view.js';
import {COMMON_PALETTE} from '../ui/shared-palette-intents.js';
import {commandOf} from './list.js';
const SWITCH={draw:'hifi-mode-draw',model:'hifi-btn-piping',edit:'hifi-tab-three-edit'};
/** Its button is there and shown; one inside a closed menu counts. */
export const isShown=b=>Boolean(b&&!b.disabled&&!b.closest('[hidden]')&&getComputedStyle(b).display!=='none');
export function attachCommands({shell,edit,members,startDrawing}){
 const el=id=>document.getElementById(id),say=text=>{if(mode()==='edit')edit().say(text);else shell.setViewerStatus(text,'active');return false;};
 const mode=()=>{const m=el('hifi-shell').dataset.mode;return m in MODES?m:null;};
 const elsewhere=(tool,c,m)=>{const other=belongsElsewhere(tool,m);return other&&!say(c.name+' is a tool of the '+other.label+' workspace');};
 const bar=()=>mode()==='edit'?edit().selectionBar():shell.selectionBar();
 const page={
  mode,cancel:()=>shell.cancelTool(),startDrawing,
  offered(run,m){const [kind,arg]=run.split(':');return kind==='button'?isShown(el(arg)):!['tool','place','steel'].includes(kind)||!belongsElsewhere(kind==='tool'?arg:kind==='steel'?'profile':'valve',m);},
  tool(id,c,m){if(elsewhere(id,c,m))return false;startDrawing();return shell.launchTool(id);},
  place(arg,c,m){if(elsewhere('valve',c,m))return false;const [kind,type]=arg.split('/');if(type)keepOptions('place.'+kind.toLowerCase(),{type});shell.getHudApi().showInsertMode(kind);return true;},
  steel:role=>{void members.openSteel(role);return true;},
  button(id,c){const b=el(id);if(!isShown(b))return say(c.name+' is not part of this workspace');
   // Typed, Details shows the values. Only its own button closes them again.
   if(c.id==='details'&&mode()==='model'&&b.getAttribute('aria-expanded')==='true')return true;b.click();return true;},
  bar:kind=>bar()?.change(kind)??false,
  pick(kind){const at=mode()==='edit'?edit():shell.selectionBar();at?.widen(kind);return Boolean(at);},
  word:word=>shell.drawing().commandBar?.submit(word),
  aid:name=>({cursor:()=>cursor.toggle(),record:()=>macros.toggle(),macros:()=>macros.manage(),gestures:()=>gestures.settings(),repeat:()=>commands.repeat()||say('There is no command to repeat yet')})[name](),
  '3d':id=>{void edit().run(id);return true;},
 };
 const running=()=>{if(openingTool())return true;const cad=shell.drawing();if(cad.hasDocument())return cad.isAnyToolActive();const h=shell.getHudApi()?.getState?.();return Boolean(h&&!['idle','cad-tool',undefined].includes(h.mode));};
 const type=text=>{if(mode()==='edit')edit().openCommands(text);else if(!cursor.type(text))shell.drawing().commandBar?.type(text);},cursor=createCursorHost({shell,running,mode});
 const macros=createMacroHost({shell,mode,say}),gestures=createGestureHost({shell,mode,macros,say}),touch=createTouchView({shell,running,grabbed:()=>Boolean(shell.selectionBar()?.isOpen()||shell.drawing().gripController?.isDragging)}),byButton=new Map(COMMON_PALETTE.map(d=>[d.elementId,'tool:'+d.id]));commands.macros=()=>mode()==='edit'?[]:macros.list().map(m=>({id:'macro:'+m.id,label:m.name,from:'Macros',also:'Saved macro',run:()=>macros.play(m.id)}));
 // Repeat also knows the tools that were started from their buttons.
 const pressed=e=>{const id=e.target.closest?.('button[id]')?.id,m=id&&mode();if(m)commands.note(commandOf(byButton.get(id)||'button:'+id,m));};document.addEventListener('click',pressed,true);
 const off=[()=>document.removeEventListener('click',pressed,true),commands.attach(page),typedKeys({mode,running,type,run:id=>commands.run(id),goTo:m=>el(SWITCH[m]).click()})];
 return {destroy(){for(const f of off)f();cursor.destroy();macros.destroy();gestures.destroy();touch.destroy();}};
}
