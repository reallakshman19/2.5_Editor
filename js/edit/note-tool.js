// Text, leaders, dimensions and hatches of the model, placed by clicks. Points can be typed too, as for every drawing tool.
// The form with typed coordinates and exact faces is one press away, and side views go straight to it.
import {createCommand,CommandTypes} from '../../editor/command-types.js';
import {uid} from '../../editor/route-engine-utils.js';
import {createGuideAnnotation} from '../../geometry/engineering-guide-annotation.js';
import {closedGuideAt,dimensionAxis,dimensionReference,radiusPoint,roundGuide} from '../../core/engineering/note-geometry.js';
import {resolveEngineeringEditOwner} from '../../editor/engineering-edit-owner.js';
import {modelSnapTolerance} from '../renderer/engineering-hud-snap.js';
import {el,number,row,select} from '../ui/steel-fields.js';
import {inField,onKey} from '../commands/keys.js';
import {keepOptions,lastOptions} from '../ui/last-options.js';
import {createModelGhost} from './model-ghost.js';
import {niceStep} from './drag-snap.js';
import {drawnPoint,mm,toolPanel} from './tool-panel.js';
const NAME={MTEXT:'Text',LEADER:'Leader',HATCH:'Hatch',DIM_RADIUS:'Radius dimension',DIM_LINEAR:'Linear dimension',DIM_ALIGNED:'Aligned dimension'};
const TOOL={MTEXT:'mtext',LEADER:'leader',HATCH:'hatch',DIM_RADIUS:'dim-radius',DIM_LINEAR:'dim-linear',DIM_ALIGNED:'dim-aligned'};
const ASKS={MTEXT:['Where the text starts'],LEADER:['Tip of the arrow','Where the text goes'],DIM_RADIUS:['Centre of the circle','A point on the circle'],
 DIM_LINEAR:['First point','Second point','Where the dimension goes'],DIM_ALIGNED:['First point','Second point','Where the dimension goes']};
const SAYS={MTEXT:['Click where the text starts.'],LEADER:['Click what the note is about.','Click where the text goes.'],DIM_RADIUS:['Click a circle or an arc, or its centre.','Click a point on the circle.'],
 DIM_LINEAR:['Click the first point.','Click the second point.','Click where the dimension goes: above or below for the length along X, beside it for Y.'],DIM_ALIGNED:['Click the first point.','Click the second point.','Click where the dimension goes.']};
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);

export function openNoteTool({kind,host,hud,renderer,getEngine,status,openForm}){
 // A note lies in the plan. In a side view the form measures levels instead.
 if((renderer.constructionPlaneForView?.()||'XY')!=='XY')return openForm();
 const worded=['MTEXT','LEADER'].includes(kind),sized=/^DIM_(LINEAR|ALIGNED)$/.test(kind),hatch=kind==='HATCH';
 const options=lastOptions('note',{heightMm:0}),engine=getEngine(),canvas=renderer._renderer.domElement;
 // The first note of all gets letters that can be read as the view is now.
 if(!(options.heightMm>0))options.heightMm=niceStep(modelSnapTolerance(renderer,renderer._camera,canvas.clientHeight,14,null));
 const {form,hint,problem,root}=toolPanel(host,NAME[kind],{close:()=>hud().cancel()}),ghost=createModelGhost(renderer);
 let made=0,points=[],at=null,waiting=null,circle=null,way=(engine.getState().model.guides||[]).some(g=>roundGuide(g))?'INSIDE':'POINTS';
 const words=worded?el('textarea'):null;
 if(words){words.rows=2;words.placeholder='Type the text here';row(form,'Text',words);}
 const height=hatch?null:number(form,'Height of the letters (mm)',options.heightMm);
 if(hatch)select(form,'Fill',[['INSIDE','A closed shape, by a click inside it'],['POINTS','An outline, corner by corner']],way).addEventListener('change',e=>{way=e.target.value;hud().showPathMode(owner);say();draw();});
 const more=el('button',sized?'Pick faces and levels':'Type the coordinates');more.type='button';more.className='edit-plain';more.onclick=()=>{hud().cancel();openForm();};form.append(more);
 // A point on the circle that is pointed at is enough; typed coordinates are taken as they are.
 const round=list=>circle&&list.length===1&&Math.abs(Math.hypot(list[0].x-circle.center.x,list[0].y-circle.center.y)-circle.radius)<=1e-6?circle:null;
 const outline=()=>hatch&&way==='POINTS',text=()=>words?.value.trim()||'';
 function letters(){const n=Number(height.value);if(!height.value.trim()||!(n>0))throw Error('Enter how high the letters are, in mm');options.heightMm=n;return n;}
 const flat=list=>list.map(p=>({x:p.x,y:p.y,z:list[0].z}));
 /** What the points so far would make, or null while they make nothing. */
 function shape(list){
  try{
   if(hatch)return createGuideAnnotation(kind,outline()?flat(list):closedGuideAt(engine.getState().model.guides,list[0])?.points||[]);
   const given=kind==='LEADER'||kind==='MTEXT'?list:round(list)?[circle.center,list[0]]:flat(list);
   return createGuideAnnotation(kind,given,{height:letters(),...(worded?{text:text()||'Text'}:{}),...(kind==='DIM_LINEAR'&&list.length===3?{axis:dimensionAxis(...given)}:{})});
  }catch{return null;}
 }
 /** About the room the words take: they start at the point and stand half above and half below it. */
 const frame=({x,y,z},words,h)=>{const lines=words.split('\n'),w=.6*h*Math.max(...lines.map(l=>l.length)),up=.65*h*lines.length;return [{x,y,z},{x,y:y+up,z},{x:x+w,y:y+up,z},{x:x+w,y:y-up,z},{x,y:y-up,z},{x,y,z}];};
 function draw(){
  const list=waiting||(finite(at)?[...points,at]:points);if(!list.length){ghost.clear();return;}
  const now=shape(list);
  if(now&&worded&&(kind==='MTEXT'||list.length>1)){ghost.line([...(kind==='LEADER'?list:[]),...frame(list.at(-1),now.text,now.height)]);return;}
  if(now?.segments.length)ghost.line(sized?[now.definition[0],...(now.segments.at(-1)),now.definition[1]]:hatch?[...now.boundary,now.boundary[0]]:now.segments.flat());
  else if(list.length>1)ghost.line(list);else ghost.clear();
 }
 function say(){
  const count=made?made+' added. ':'';
  if(waiting){hint.textContent='Type the text, then press Enter. Shift and Enter starts a new line.';return;}
  const now=!finite(at)||worded||hatch?null:sized&&points.length===1&&kind==='DIM_ALIGNED'?{value:Math.hypot(at.x-points[0].x,at.y-points[0].y)}:shape([...points,at]);
  hint.textContent=count+(hatch?outline()?points.length<3?'Click the corners of the area.':'Click the next corner. Enter or a double click closes it.':'Click inside a closed shape.':SAYS[kind][Math.min(points.length,SAYS[kind].length-1)])
   +(now?.value?' '+mm(now.value)+'.':'')+(points.length?'':' Esc finishes.');
 }
 const send=(type,payload,isCurrent=()=>getEngine()===engine)=>engine.executeAsync(createCommand(type,payload,{source:'note-tool'}),{isCurrent});
 async function add(list,isCurrent){
  const model=engine.getState().model,id=uid('guide');let done,follows=false;
  if(hatch){const found=outline()?null:closedGuideAt(model.guides,list[0]);if(!outline()&&!found)throw Error('There is no closed shape here. Choose “corner by corner” to click the outline.');
   done=await send(CommandTypes.GUIDE_CREATE,{id,guideType:kind,points:found?found.points:flat(list),options:{}},isCurrent);}
  else{
   const heightMm=letters(),given=worded?list:round(list)?[circle.center,list[0]]:flat(list),axis=kind==='DIM_LINEAR'?dimensionAxis(...given):null;
   // Between two ends of parts the dimension belongs to them, and follows when they move.
   const ref=sized&&engine.getRuntimeSettings?.()?.vesselAndDimensionAuthoring!==0?dimensionReference(model,list,given[2],axis):null;
   if(ref){follows=true;done=await send(CommandTypes.GUIDE_ASSOCIATE,{id:uid('dimension'),association:{version:1,mode:'LINEAR',plane:'XY',unit:'mm',labelOffsetMm:0,heightMm,...ref}},isCurrent);}
   else done=await send(CommandTypes.GUIDE_CREATE,{id,guideType:kind,points:given,options:{height:heightMm,...(worded?{text:text()}:{}),...(axis==='Y'?{axis}:{})}},isCurrent);
  }
  if(!done)return false;
  made++;circle=null;waiting=null;if(words)words.value='';keepOptions('note');
  status(NAME[kind]+' added'+(follows?', it follows the parts':'')+' · Ctrl+Z undoes it','ok');return true;
 }
 const owner={
  tool:TOOL[kind],anyLevel:true,get straight(){return outline();},level:()=>0,
  cursor:list=>waiting?null:{prompt:hatch?outline()?list.length?'Next corner':'First corner':'A point inside the shape':ASKS[kind][Math.min(list.length,ASKS[kind].length-1)]},
  points:list=>hatch?outline()?list.length+1:1:round(list)?1:ASKS[kind].length,
  next:()=>[],
  ...(hatch?{finish:list=>outline()&&list.length>2?list:null}:{}),
  pick({point,raw,snapped,straight,last,hit}){
   if(!point)return null;if(hatch&&!outline())return raw||point;
   if(kind==='DIM_RADIUS'&&!last){
    const part=hit()?.comp,guide=part&&resolveEngineeringEditOwner(engine.getState().model,part)?.guide;circle=null;
    if(['CIRCLE','ARC'].includes(guide?.conic?.kind)&&Math.abs(guide.conic.normal?.z??1)>.999999){circle=guide.conic;return radiusPoint(circle,point);}
   }
   const z=last?.z??(snapped?point.z:0);return snapped?{...point}:{...drawnPoint(renderer,{point,snapped,straight,last},z),z};
  },
  update(state){points=state.draftPoints||[];at=state.currentPreviewPoint;problem.textContent=(state.errors||[]).join(' ');say();draw();},
  async commit(list,isCurrent){
   if(worded&&!text()){waiting=list;say();draw();words.focus();return false;}
   return add(list,isCurrent);
  },
  closed(){offKeys();ghost.clear();root.remove();keepOptions('note');},
 };
 const offKeys=onKey(ev=>{
  if(ev.key!=='Enter'||!outline()||points.length<3||ev.target?.tagName!=='SELECT'&&inField(ev.target)||ev.target?.tagName==='BUTTON')return;
  ev.preventDefault();ev.stopImmediatePropagation();void hud().finishPath();
 });
 if(words)words.addEventListener('keydown',async e=>{
  if(e.key!=='Enter'||e.shiftKey||e.isComposing)return;e.preventDefault();
  if(!text()){problem.textContent='Type the text first';return;}
  if(!waiting){words.blur();return;}
  try{if(await add(waiting))void hud().finishPath();}catch(error){problem.textContent=error.message;}
 });
 form.addEventListener('input',()=>{problem.textContent='';draw();});
 hud().showPathMode(owner);say();
}
