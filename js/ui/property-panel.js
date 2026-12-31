// The side panel: the property grid at the top, and under it what else can be done with the selection. The grid itself is
// loaded on first use; it stays the same element while the selection changes, so that a value can be typed without a break.
import {createPanelFollow} from './panel-follow.js';
export function createPropertyPanel({status=()=>{},pick,change,side=null}={}){
 const follow=side&&createPanelFollow(side);
 const cache={},defaults={};let top=null,rest=null;
 let lib=null,loading=null,grid=null,want=null,watched=null,queued=false;
 const load=()=>loading??=import('../edit/index.js').then(m=>{lib=m;grid=m.createPropertyGrid(top,{status:text=>status(text,'ok')});draw();}).catch(e=>{loading=null;status('The properties could not be loaded: '+e.message,'error');});
 function draw(){
  if(!want||!top)return grid?.show(null);if(!lib)return void load();
  try{const s=want(lib);if(s){const apply=s.apply;s.apply=async(...a)=>{const done=await apply(...a);draw();return done;};}grid.show(s);}catch(e){grid.say(e.message,true);}
 }
 // Undo, macros and other tools change values too.
 const later=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;if(want?.live&&top.isConnected)draw();});};
 return {
  /** Takes the side panel over and gives the place for everything that is not a value. */
  attach(side){if(!top){top=document.createElement('div');rest=document.createElement('div');top.className='property-panel-grid';rest.className='property-panel-rest';}if(side.firstChild!==top||side.childNodes.length!==2){side.replaceChildren(top,rest);}side.classList.remove('empty');return rest;},
  /** `find` looks up one part. The list of all parts is never asked for: a large plant takes a second to build it. */
  model({engine,ids,find,first=null,resolver}){
   follow?.picked(ids.length);
   if(engine&&watched!==engine){watched=engine;engine.subscribe?.(later);}
   // The part that was just picked may not be drawn yet.
   let fresh=true;want=!engine?null:lib=>{if(!ids.length)return lib.defaultsSubject({engine,resolver:resolver(),refresh:draw,cache:defaults});
    const own=ids.map(id=>find(id)||(fresh&&first?.id===id?first:null)).filter(Boolean);fresh=false;return !own.length||lib.allRoomParts(own)?null:lib.modelSubject({engine,components:own,resolver:resolver(),change,pick,refresh:draw,basisCache:cache});};
   if(want)want.live=true;draw();
  },
  drawing(session,entities,commit,cad=null){follow?.picked(session?.document?entities.length:0);want=session?.document?lib=>entities.length?lib.drawSubject({session,entities,commit,pick}):lib.drawingSettings({session,refresh:draw,commit,cad}):null;draw();},
  /** Somebody opened or closed the side panel. */
  byHand:open=>follow?.hand(open),focus:key=>grid?.focus(key),refresh:draw,settled:async()=>{await load();await grid?.settled();},get grid(){return grid;},
 };
}
