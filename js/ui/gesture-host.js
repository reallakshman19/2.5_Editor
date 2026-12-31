// Pulling with the right button in 2D Draw and Smart 2D Model starts a command: a ring shows eight of them. A click with the
// right button still opens the menu, and the middle button still moves the view. Switched off, and in the 3D view, the right
// button moves it too.
import {lastOptions,keepOptions} from './last-options.js';
const START=9,OUT=26;
export const GESTURES={draw:['line','trim','move','dim-linear','offset','rectangle','copy','polyline'],model:['pipe','valve','move','support','change','tee','copy','flange']};
export const gestureSettings=()=>lastOptions('gestures',{on:true,draw:[...GESTURES.draw],model:[...GESTURES.model]});
/** The place in the ring: 0 is up, then clockwise. -1 in the middle. */
export const sectorOf=(dx,dy)=>Math.hypot(dx,dy)<OUT?-1:Math.round(((Math.atan2(dx,-dy)*180/Math.PI+360)%360)/45)%8;
export function createGestureHost({shell,mode,macros,say}){
 let ring=null,loading=null,pull=null;const canvas=()=>shell.renderer?._renderer?.domElement,mine=()=>shell.viewMode?.()!=='3d'&&(mode()==='draw'||mode()==='model');
 const load=()=>loading??=import('../edit/index.js').then(m=>{ring=m.createGestureRing({macros});return m;}).catch(e=>{loading=null;say('The gesture ring did not load: '+e.message);});
 const down=e=>{
  const c=canvas();if(e.button!==2||!c||e.target!==c)return;const on=gestureSettings().on&&mine()&&e.pointerType!=='touch'&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey,T=shell.renderer.getThree?.(),buttons=shell.renderer._controls?.mouseButtons;
  // Said again at every press, just before the view hears it.
  if(buttons&&T)buttons.RIGHT=on?null:T.MOUSE.PAN;if(!on)return;pull={id:e.pointerId,x:e.clientX,y:e.clientY,mode:mode(),far:false,at:-1};void load().then(()=>{if(pull?.far)ring?.show(pull,pull.at);});
 };
 const move=e=>{if(!pull||e.pointerId!==pull.id)return;if(!(e.buttons&2))return end();const dx=e.clientX-pull.x,dy=e.clientY-pull.y;if(!pull.far&&Math.hypot(dx,dy)<START)return;pull.far=true;pull.at=sectorOf(dx,dy);ring?.show(pull,pull.at);e.stopPropagation();};
 const end=()=>{pull=null;ring?.hide();};
 // A quick pull works without waiting for the ring.
 const up=e=>{if(!pull||e.button!==2)return;const {far,at,mode:m}=pull;end();if(!far)return;e.stopPropagation();if(at>=0)void load().then(()=>{if(mode()===m)ring?.run(m,at);});};
 const key=e=>{if(pull&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();end();}},menu=e=>{if(mine()&&e.target===canvas())e.preventDefault();};
 const all=[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',end],['blur',e=>{if(e.target===window)end();}],['keydown',key],['contextmenu',menu]];for(const [n,f] of all)window.addEventListener(n,f,true);
 return {settings(){void load().then(m=>m?.openGestureSettings({mode:mode()==='draw'?'draw':'model',macros,changed:()=>keepOptions('gestures')}));return true;},destroy(){for(const [n,f] of all)window.removeEventListener(n,f,true);ring?.destroy();}};
}
