// Trim, Extend, Offset, Join, Fillet, Chamfer, Mirror, Array and Scale of the guide lines in the model, by clicks as in 2D Draw.
// Every step is shown before the click that makes it. What it means is worked out in core/engineering/guide-clicks.js.
import {createCommand,CommandTypes} from '../../editor/command-types.js';
import {uid} from '../../editor/route-engine-utils.js';
import {clickCommand,distanceTo,editGuides,guideAt,guideLevel,uncovered} from '../../core/engineering/guide-clicks.js';
import {engineeringModifyIntent} from '../ui/shared-palette-intents.js';
import {modelSnapTolerance} from '../renderer/engineering-hud-snap.js';
import {keepOptions,lastOptions} from '../ui/last-options.js';
import {modelDirection} from '../../core/engineering/scene-axes.js';
import {createModelGhost} from './model-ghost.js';
import {openStrip} from './strip.js';
import {drawnPoint,mm} from './tool-panel.js';
const TOOLS={TRIM:['Trim','Trimmed'],EXTEND:['Extend','Extended'],OFFSET:['Offset','Offset copy made'],JOIN:['Join','Joined'],FILLET:['Fillet','Corner rounded'],CHAMFER:['Chamfer','Corner cut'],MIRROR:['Mirror','Mirrored'],ARRAY:['Array','Copied'],SCALE:['Scale','Scaled']};
const FIRST={distance:null,radius:100,distance1:100,distance2:null,keep:'YES',count:3,factor:''},GONE=0xff4d4d;
export const GUIDE_CLICKS=Object.freeze(Object.keys(TOOLS));
const given=v=>v!==''&&v!==null;
const positive=(v,what)=>{if(!(Number(v)>0))throw Error('Enter '+what);return Number(v);};
/**
 * The click a list of points means: {op} when it is complete, else {waits:'line'|'point'}. `guides` are those picked before the tool began.
 * A point that picked a guide holds its id.
 */
export function clicksToEdit(kind,points,values,guides,model){
 const whole=['MIRROR','ARRAY','SCALE'].includes(kind),[a,b]=points,of=p=>p.guide;
 if(!whole){
  if(!a)return {waits:'line'};
  if(kind==='TRIM'||kind==='EXTEND')return {op:{kind,ids:[of(a)],point:a}};
  if(kind==='OFFSET'){if(!b)return {waits:'side'};const line=model.guides.find(g=>g.id===of(a));return {op:{kind,ids:[of(a)],point:b,distance:!given(values.distance)?Math.round(distanceTo(line,b)*1000)/1000:positive(values.distance,'a distance')}};}
  if(!b)return {waits:'line'};
  const ids=[of(a),of(b)];if(kind==='JOIN')return {op:{kind,ids}};
  return {op:{kind,ids,point:a,point2:b,...(kind==='FILLET'?{radius:Number(values.radius)||0}:{distance1:positive(values.distance1,'the first distance'),distance2:!given(values.distance2)?Number(values.distance1):positive(values.distance2,'the second distance')})}};
 }
 const ids=guides.length?guides:a?[of(a)]:[],[p,q]=guides.length?points:points.slice(1);
 if(!ids.length)return {waits:'line'};if(!p)return {waits:'first'};
 if(kind==='SCALE'){
  const typed=given(values.factor)&&positive(values.factor,'a factor');if(!typed&&!q)return {waits:'second',ids,pivot:p};
  const size=reach(ids,p,model),factor=typed||Math.round(Math.hypot(q.x-p.x,q.y-p.y)/size*1000)/1000;return {op:{kind,ids,pivot:bare(p),factor}};
 }
 if(!q)return {waits:'second',ids};
 return {op:kind==='MIRROR'?{kind,ids,from:bare(p),to:bare(q),keep:values.keep==='YES'}:{kind,ids,delta:{x:q.x-p.x,y:q.y-p.y,z:q.z-p.z},count:Math.round(positive(values.count,'the number of copies'))}};
}
const bare=({x,y,z})=>({x,y,z});
/** How far the guides go from the fixed point: where the pointer is that far away, the size stays as it is. */
function reach(ids,p,model){return Math.max(1e-6,...model.guides.filter(g=>ids.includes(g.id)).flatMap(g=>g.points.map(q=>Math.hypot(q.x-p.x,q.y-p.y))));}

export function openGuideEditTool({kind,host,hud,renderer,getEngine,selected,status,otherwise,openForm}){
 const plan=(renderer.constructionPlaneForView?.()||'XY')==='XY',engine=getEngine(),model=()=>engine.getState().model,find=id=>model().guides?.find(g=>g.id===id);
 // A side view shows the lines on edge; there the typed form goes on.
 if(!plan)return otherwise();
 const [name,done]=TOOLS[kind],whole=['MIRROR','ARRAY','SCALE'].includes(kind),options=lastOptions('guide.'+kind.toLowerCase(),FIRST),canvas=renderer._renderer.domElement,fromAbove=()=>{const c=renderer._camera,d=c?.isOrthographicCamera&&modelDirection(c.getWorldDirection(new (renderer.getThree().Vector3)()));return Boolean(d)&&Math.abs(d.z)>.9999;};
 options.factor='';
 const strip=openStrip({host,name,image:kind.toLowerCase(),close:()=>hud().cancel(),changed}),result=createModelGhost(renderer),gone=createModelGhost(renderer,{color:GONE});
 const first=selected?.(),chosen=whole&&first&&find(first.id)?[first.id]:[];let points=[],at=null,made=0,failure='',seen='',shown=null,closed=false;
 const FIELDS={OFFSET:[{key:'distance',label:'Distance (mm)',placeholder:'by a click',title:'Empty: the copy goes through the point you click',number:false}],FILLET:[{key:'radius',label:'Radius (mm)',number:true,title:'0 makes a sharp corner'}],
  CHAMFER:[{key:'distance1',label:'Cut of the first line (mm)',number:true},{key:'distance2',label:'Of the second (mm)',placeholder:'the same'}],MIRROR:[{key:'keep',name:'The original',options:[['YES','Keep the original'],['NO','Move it']]}],
  ARRAY:[{key:'count',label:'Copies',number:true}],SCALE:[{key:'factor',label:'Factor',placeholder:'by a click',title:'Empty: the size follows the pointer'}]};
 const fields=()=>strip.fields((FIELDS[kind]||[]).map(f=>({...f,value:options[f.key]??''})));
 function changed(key,value){
  const text=String(value).replace(',','.').trim();if(!['keep'].includes(key)&&text!==''&&!(Number(text)>=0)){failure='Enter a number';return say();}
  options[key]=value===''||key==='keep'?value:Number(text);failure='';keepOptions('guide.'+kind.toLowerCase());
  // With a factor the fixed point is all that is needed.
  if(key==='factor'&&value!==''&&meaning(points).op){void hud().finishPath();return;}
  draw();say();
 }
 const meaning=list=>{try{return clicksToEdit(kind,list,options,chosen,model());}catch(e){return {waits:'value',problem:e.message};}};
 const wants=list=>{const m=meaning(list);return m.op?null:m.waits;};
 /** The guide under the pointer and the place on it. In the 3D view the picture decides, in the plan the distance. */
 function onGuide({raw,point,ev,hit}){
  const flat=fromAbove(),seenFrom=raw||point,reach=modelSnapTolerance(renderer,renderer._camera,canvas.clientHeight,9,seenFrom),part=ev&&hit?.()?.comp,direct=part&&find(part.id);
  const found=seenFrom&&(flat||!ev)?guideAt(model().guides,seenFrom,ev?reach:1,g=>!g.annotation)?.guide:null,guide=found||(direct&&!direct.annotation?direct:null);
  if(!guide)return {part};if(!flat&&ev){const r=canvas.getBoundingClientRect(),z=guideLevel(guide)??0,p=renderer.pickPlane?.((ev.clientX-r.left)/r.width*2-1,1-(ev.clientY-r.top)/r.height*2,z);if(p)return {guide,point:p};}
  return {guide,point:seenFrom};
 }
 /** The result for these points, worked out once while the pointer stays on the same place. */
 function outcome(list){
  const m=meaning(list);if(!m.op)return m;const key=JSON.stringify(m.op);if(key===seen)return shown;seen=key;
  try{const made=editGuides(model(),m.op,()=>'preview:'+Math.random());shown={op:m.op,...made};}catch(e){shown={op:m.op,problem:e.message};}
  return shown;
 }
 const line=g=>({id:g.id,type:'GUIDE',geometry:{points:g.points}}),pieces=list=>list.map((p,i)=>({id:'piece:'+i,type:'GUIDE',geometry:{points:p}}));
 function draw(){
  if(closed)return;const list=at?[...points,at]:points,r=outcome(list),ids=new Set([...chosen,...points.map(p=>p.guide).filter(Boolean),...(at?.guide?[at.guide]:[])]),own=[...ids].map(find).filter(Boolean);
  const old=r.op&&!r.problem?model().guides.filter(g=>r.gone.includes(g.id)||r.rows.some(x=>x.id===g.id)):[];
  // Red goes away, blue is new.
  const away=old.length&&!whole?uncovered(old,r.rows):[],fresh=r.op&&!r.problem?r.rows:[];
  if(away.length)gone.follow(pieces(away));else gone.clear();
  const axis=kind==='MIRROR'&&list.length>(chosen.length?1:2)?[list.at(-2),list.at(-1)]:null;
  const blue=[...(fresh.length?fresh:own).map(line),...(axis?pieces([axis.map(bare)]):[])];if(blue.length)result.follow(blue);else result.clear();
 }
 const ASKS={TRIM:{line:'Click the part to cut away. Other lines and pipes are the cutting edges.'},EXTEND:{line:'Click the line near the end that goes on to the next line.'},
  OFFSET:{line:'Click the line to copy.',side:'Click the side for the copy.'},JOIN:{line:['Click the first line.','Click the line that meets it.']},
  FILLET:{line:['Click the first side of the corner.','Click the other side.']},CHAMFER:{line:['Click the first side of the corner.','Click the other side.']},
  MIRROR:{line:'Click the guide line to mirror.',first:'Click a point of the mirror line.',second:'Click a second point of the mirror line.'},
  ARRAY:{line:'Click the guide line to repeat.',first:'Click any point to measure from.',second:'Click where the first copy of it goes.'},
  SCALE:{line:'Click the guide line to scale.',first:'Click the point that stays where it is.',second:'Click how far the outer end goes, or type a factor.'}};
 function say(problem=''){
  if(closed)return;const wrong=problem||failure,waits=wants(points),ask=ASKS[kind][waits],now=at&&outcome([...points,at]),count=made?made+' done. ':'';
  strip.ways(typed()?[{label:'Type the values',run(){const form=typed();hud().cancel();if(form)openForm(...form);}}]:[]);if(wrong)return strip.say(wrong,'problem');
  // What the next click would make, or why it would make nothing.
  const last=points.at(-1),moved=!last||!at||Math.hypot(at.x-last.x,at.y-last.y)>modelSnapTolerance(renderer,renderer._camera,canvas.clientHeight,9,at);
  const what=!moved?'':now?.problem&&at&&wants([...points,at])===null?' '+now.problem:now?.op?{OFFSET:' '+mm(now.op.distance||0)+' away.',SCALE:' '+now.op.factor+' times as big.',ARRAY:now.op.delta?' '+now.op.count+' copies, '+mm(Math.hypot(now.op.delta.x,now.op.delta.y))+' apart.':''}[kind]||'':'';
  strip.say(count+(Array.isArray(ask)?ask[Math.min(points.length,1)]:ask||meaning(points).problem||'')+what+(points.length?'':' Esc finishes.'),moved&&now?.problem&&waits!=='line'?'ask':'');
 }
 /** The form with typed values of the line at hand, where that kind of line has one. */
 function typed(){const id=points.find(p=>p.guide)?.guide||chosen[0]||first?.id,g=find(id),intent=g&&engineeringModifyIntent(kind,model(),{id,type:'GUIDE'});return intent?.kind==='shared'?[id,intent.operation]:null;}
 const owner={
  tool:kind.toLowerCase(),anyLevel:true,get straight(){return ['first','second'].includes(wants(points))&&kind!=='SCALE';},level:()=>guideLevel(find(points[0]?.guide||chosen[0])||{points:[]})??0,
  /** A line is taken where it is clicked, so nothing snaps there. */
  get free(){const w=wants(points);return w==='line'||w==='side'&&given(options.distance);},
  cursor:list=>{const w=wants(list);return ['first','second'].includes(w)?{...(w==='first'?{kind:'point'}:{}),prompt:{MIRROR:w==='first'?'Mirror line from':'Mirror line to',ARRAY:w==='first'?'Measure from':'First copy at',SCALE:w==='first'?'Fixed point':'New size'}[kind]}:null;},
  points:list=>[null,'value'].includes(wants(list))?list.length:list.length+1,
  next:()=>[],
  pick(p){
   const w=wants(points);if(w==='line'||w===null){
    const on=onGuide(p);if(on.guide)return {...bare({z:0,...on.point}),guide:on.guide.id};
    // A wall, a slab or an object is repeated and scaled by its own form.
    if(p.ev?.type==='click'){const intent=on.part&&engineeringModifyIntent(kind,model(),on.part);if(intent?.kind==='shared'&&!find(on.part.id)){hud().cancel();openForm(on.part.id,intent.operation);}else failure=on.part?name+' works on guide lines. This is '+(on.part.type==='PIPE'?'a pipe.':'a part.'):'There is no guide line here.';say();}
    at=null;draw();return false;
   }
   if(!p.point)return null;if(w==='side')return bare({...(p.snapped?p.point:p.raw||p.point),z:0});
   const last=points.filter(q=>!q.guide).at(-1),z=p.snapped?p.point.z:last?.z??owner.level();return p.snapped?bare(p.point):{...drawnPoint(renderer,{...p,last},z),z};
  },
  /** A number typed while the tool runs is its value, not a point. */
  typed(text){const key={OFFSET:'distance',FILLET:'radius',CHAMFER:'distance1',ARRAY:'count',SCALE:'factor'}[kind],t=String(text).trim().replace(',','.');if(!key||!/^\d*\.?\d+$/.test(t))return null;changed(key,t);fields();return {ok:true,mode:'value'};},
  update(state){if(state.draftPoints!==points){points=state.draftPoints||[];seen='';}at=state.currentPreviewPoint;if(state.errors?.length||at?.guide)failure='';draw();say((state.errors||[]).join(' '));},
  finish:list=>meaning(list).op?list:null,
  /** A step was taken back with the right button. */
  undone(){made=Math.max(0,made-1);seen='';},
  async commit(list,isCurrent){
   const m=meaning(list.map(p=>p.guide===undefined&&wants(list.slice(0,list.indexOf(p)))==='line'?{...p,guide:onGuide({raw:p}).guide?.id}:p));if(m.problem)throw Error(m.problem);if(!m.op)throw Error('There is no guide line here.');
   if(m.op.ids.some(id=>!id))throw Error('There is no guide line here.');
   if(!await engine.executeAsync(createCommand(CommandTypes.GUIDE_TRANSFORM,clickCommand(model(),m.op,()=>uid('guide')),{source:'guide-clicks'}),{isCurrent}))return false;
   made++;failure='';seen='';at=null;if(kind==='SCALE'){options.factor='';fields();}status(done+' · Ctrl+Z undoes it','ok');return true;
  },
  closed(){closed=true;result.clear();gone.clear();strip.destroy();options.factor='';keepOptions('guide.'+kind.toLowerCase());},
 };
 fields();hud().showPathMode(owner);say();
}
