// Starts the macro tools when they are first needed: Record, the list, a button or a shortcut of a saved macro.
import {lastOptions} from './last-options.js';
import {onKey} from '../commands/keys.js';
const kept=()=>lastOptions('macros',{keys:{},buttons:[],answers:{}}),terminal=()=>globalThis.window?.__macroTerminal||null;
/** A key with Ctrl or Alt as it is kept, or '' while only Ctrl, Alt or Shift is down. */
export const tidyKey=e=>/^(Control|Alt|Shift|Meta|AltGraph|Dead)/.test(e.key)||!e.code||!(e.ctrlKey||e.metaKey||e.altKey||/^F\d+$/.test(e.code))?'':[(e.ctrlKey||e.metaKey)&&'ctrl',e.altKey&&'alt',e.shiftKey&&'shift',e.code].filter(Boolean).join('+');
// What the page and the browser use themselves.
const TAKEN=/^(ctrl\+(shift\+)?Key[ACFKLNPRSTVWXYZOH]|ctrl\+Digit\d|alt\+Digit[123]|alt\+F4|ctrl\+F4|F(1|3|5|8|9|10|11|12)|ctrl\+shift\+Key[IJ])$/;
export function createMacroHost({shell,mode,say}){
 let tools=null,loading=null;const saved=()=>terminal()?.getScriptLibrary?.()||[];
 const load=()=>loading??=import('../edit/index.js').then(m=>tools=m.createMacroTools({shell,terminal,mode,host:()=>document.getElementById('hifi-viewer-canvas'),changed:draw,reserved:(k,id)=>TAKEN.test(k)?'the page or the browser':saved().find(m=>m.id!==id&&kept().keys[m.id]===k)?.name||null})).catch(e=>{loading=null;say('The macro tools did not load: '+e.message);return null;});
 const run=(what,...a)=>{void load().then(t=>t?.[what](...a));return true;};
 /** The buttons of saved macros, above the terminal. */
 function draw(){const row=document.getElementById('macro-buttons');if(!row)return;const list=saved().filter(m=>kept().buttons.includes(m.id));row.hidden=!list.length;row.replaceChildren(...list.map(m=>{const b=document.createElement('button');b.type='button';b.className='mt-btn';b.textContent=m.name;b.dataset.macroRun=m.id;return b;}));}
 const click=e=>{const b=e.target.closest?.('[data-macro-do],[data-macro-run]');if(!b)return;if(b.dataset.macroRun)run('play',b.dataset.macroRun);else run(b.dataset.macroDo==='record'?'toggle':'manage');},focus=e=>{if(e.target.id==='macro-input')void load();};
 document.addEventListener('click',click);document.addEventListener('focusin',focus);
 const off=onKey(e=>{if(e.repeat||!mode()||document.querySelector('dialog:modal'))return;const k=tidyKey(e),m=k&&saved().find(m=>kept().keys[m.id]===k);if(m){e.preventDefault();e.stopImmediatePropagation();run('play',m.id);}});
 setTimeout(draw,0);
 return {toggle:()=>run('toggle'),manage:()=>run('manage'),play:id=>run('play',id),list:saved,destroy(){off();document.removeEventListener('click',click);document.removeEventListener('focusin',focus);tools?.destroy();}};
}
