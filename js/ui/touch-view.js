// Fingers on the drawing: one moves the view, two move and zoom it, and a tap picks or places like a click. While a tool
// runs, the point is placed where the finger is lifted, so that a second finger can still turn the touch into a zoom.
import {openingTool} from './tool-opening.js';
import {panView,zoomView} from '../renderer/view-move.js';
const START=10;
export function createTouchView({shell,running,grabbed}){
 const fingers=new Map();let mode='',last=null,from=null,held=false,own=false,spent=-1e9;
 const canvas=()=>shell.renderer?._renderer?.domElement,stop=e=>{e.preventDefault();e.stopImmediatePropagation();};
 const middle=()=>{const [a,b=a]=[...fingers.values()];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};};
 const send=(name,e,Kind=PointerEvent)=>{own=true;try{canvas()?.dispatchEvent(new Kind(name,{bubbles:true,cancelable:true,composed:true,view:window,pointerId:e.pointerId,pointerType:'touch',isPrimary:true,clientX:e.clientX,clientY:e.clientY,button:0,buttons:name==='pointerdown'?1:0,detail:name==='click'?1:0}));}finally{own=false;}};
 function down(e){
  if(own||e.pointerType!=='touch'||e.target!==canvas())return;fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(fingers.size===1){mode='';from={x:e.clientX,y:e.clientY,pointerId:e.pointerId};held=running();if(held)e.stopImmediatePropagation();return;}
  stop(e);if(fingers.size>2)return;if(!mode&&!held)send('pointercancel',{...from,clientX:from.x,clientY:from.y});held=false;mode='zoom';last=middle();
 }
 function move(e){
  const f=fingers.get(e.pointerId);if(own||!f)return;f.x=e.clientX;f.y=e.clientY;
  if(!mode){
   if(held||Math.hypot(f.x-from.x,f.y-from.y)<START)return;
   // A grip or a picked part that is being dragged keeps the finger.
   if(grabbed()){mode='theirs';return;}send('pointercancel',e);mode='move';last={...from,d:0};
  }
  if(mode==='theirs')return;stop(e);const now=middle(),r=shell.renderer;
  panView(r,now.x-last.x,now.y-last.y);if(mode==='zoom'&&last.d>1&&now.d>1)zoomView(r,now.d/last.d,now.x,now.y);last=now;
 }
 function up(e){
  if(own||!fingers.delete(e.pointerId))return;
  if(mode==='zoom'||mode==='move'){stop(e);if(fingers.size){mode='move';last=middle();}else{mode='';spent=e.timeStamp;}return;}
  mode='';if(!held)return;held=false;if(e.type!=='pointerup')return;
  const far=Math.hypot(e.clientX-from.x,e.clientY-from.y)>START,opening=openingTool(),place=()=>{if(far)send('mousemove',e,MouseEvent);send('pointerdown',e);if(far||opening)setTimeout(()=>send('click',e,MouseEvent),0);};
  // A tool that is still loading gets the tap when it is ready. After a longer way the browser makes no click of its own.
  if(opening){spent=e.timeStamp;opening.then(place,()=>{});}else place();
 }
 const click=e=>{if(!own&&e.target===canvas()&&e.timeStamp-spent<350)stop(e);};
 const all=[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',up],['click',click]];for(const [n,f] of all)window.addEventListener(n,f,true);
 return {destroy(){for(const [n,f] of all)window.removeEventListener(n,f,true);}};
}
