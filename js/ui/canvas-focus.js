import {onKey} from '../commands/keys.js';
// Fullscreen is a presentation-only action. Preserve existing panel state and
// command bar; native Escape restores the workspace without resetting views.
export function attachCanvasFocus(button,shell){
 if(!button||!shell)return ()=>{};
 const update=()=>{
  const active=document.fullscreenElement===shell||shell.classList.contains('canvas-focus-fallback');
  shell.classList.toggle('canvas-focus',active);
  button.setAttribute('aria-pressed',String(active));
  const label=active?'Exit fullscreen canvas':'Fullscreen canvas';
  button.setAttribute('aria-label',label);button.title=label;
 };
 const toggle=async()=>{
  if(document.fullscreenElement===shell){await document.exitFullscreen();return;}
  if(shell.classList.contains('canvas-focus-fallback')){shell.classList.remove('canvas-focus-fallback');update();return;}
  try{if(!shell.requestFullscreen)throw Error('Fullscreen unavailable');await shell.requestFullscreen();}
  catch{shell.classList.add('canvas-focus-fallback');update();}
 };
 const escape=e=>{if(e.key==='Escape'&&shell.classList.contains('canvas-focus-fallback')){shell.classList.remove('canvas-focus-fallback');update();}};
 const click=()=>void toggle().catch(()=>update());
 button.addEventListener('click',click);document.addEventListener('fullscreenchange',update);const offKey=onKey(escape);update();
 return ()=>{button.removeEventListener('click',click);document.removeEventListener('fullscreenchange',update);offKey();};
}
