// The closed side panel opens for what is picked and goes away with it again. Whoever closes it while a part is picked
// keeps it closed, and whoever opens it by hand keeps it open.
import {lastOptions,keepOptions} from './last-options.js';
import {panView} from '../renderer/view-move.js';
const WAIT=280,ROOM=70,kept=()=>lastOptions('panel',{follow:true});
export function createPanelFollow({isOpen,open,busy=()=>false,renderer=()=>null}){
 let now=0,mine=false,since=-1e9,timer=0,press=null,down=false,listening=false;
 const shell=()=>document.getElementById('hifi-inspector-shell'),later=()=>{clearTimeout(timer);timer=setTimeout(step,WAIT);};
 // A double click and a drag are finished first: the panel must not come under the mouse in the middle of them.
 function listen(){
  if(listening)return;listening=true;
  window.addEventListener('pointerdown',e=>{down=true;press=e.target===renderer()?._renderer?.domElement&&!(e.shiftKey||e.ctrlKey||e.metaKey)?{x:e.clientX,y:e.clientY}:null;if(timer)later();},true);
  for(const n of ['pointerup','pointercancel'])window.addEventListener(n,()=>{down=false;if(timer)later();},true);
  // Nor may it move a button away from a hand that is on its way there: it waits until the mouse rests.
  window.addEventListener('pointermove',()=>{if(timer&&now&&!isOpen())later();},{capture:true,passive:true});
 }
 function step(){
  timer=0;if(down||now&&!isOpen()&&document.querySelector('.edit-bar:hover'))return later();
  if(now&&!isOpen()&&!busy()&&kept().follow&&innerWidth>760){mine=true;since=Infinity;open(true);uncover();requestAnimationFrame(()=>requestAnimationFrame(()=>{since=performance.now();}));}
  else if(!now&&mine){mine=false;if(isOpen())open(false);}
 }
 /** A part that was clicked where the panel opens now is moved beside it. While parts are added with Shift or Ctrl the view stands still:
  * the hand is on its way to the next part. */
 function uncover(){const r=shell()?.getBoundingClientRect(),c=renderer()?._renderer?.domElement.getBoundingClientRect();if(press&&r&&c&&r.left<c.right-30&&press.x>r.left-ROOM&&press.y>r.top)panView(renderer(),r.left-ROOM-press.x,0);press=null;}
 // Who picks a part and goes for the button at once wants the panel, although it came by itself a moment before
 // the press. The moment counts from when the panel can be seen.
 return {picked(count){if(typeof window==='undefined'||count===now&&!timer)return;listen();now=count;later();},
  hand(on){if(!on&&mine&&performance.now()-since<700){mine=false;queueMicrotask(()=>open(true));return;}mine=false;if(on||now)keepOptions('panel',{follow:on});}};
}
