// The side panel: the property grid at the top, and under it what else can be done with the selection. The grid itself is
// loaded on first use; it stays the same element while the selection changes, so that a value can be typed without a break.
export function createPropertyPanel({status=()=>{},pick,change}={}){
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
  model({engine,ids,components,resolver}){
   if(engine&&watched!==engine){watched=engine;engine.subscribe?.(later);}
   want=!engine?null:lib=>{if(!ids.length)return lib.defaultsSubject({engine,resolver:resolver(),refresh:draw,cache:defaults});
    const by=new Map(components().map(c=>[c.id,c])),own=ids.map(id=>by.get(id)).filter(Boolean);return !own.length||lib.allRoomParts(own)?null:lib.modelSubject({engine,components:own,resolver:resolver(),change,pick,refresh:draw,basisCache:cache});};
   if(want)want.live=true;draw();
  },
  drawing(session,entities,commit){want=session?.document?lib=>entities.length?lib.drawSubject({session,entities,commit,pick}):lib.drawingSettings({session,refresh:draw}):null;draw();},
  focus:key=>grid?.focus(key),refresh:draw,settled:async()=>{await load();await grid?.settled();},get grid(){return grid;},
 };
}
