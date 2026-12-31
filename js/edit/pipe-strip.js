// The strip of the pipe tools: size, schedule, class and corners, always as they were used last.
import {isSteelRoute} from '../../core/engineering/steel-member-edit.js';
import {createCommand,CommandTypes} from '../../editor/command-types.js';
import {pipeValues} from '../../core/engineering/place-on-pipe.js';
import {dnText} from '../../core/engineering/part-change-records.js';
import {routeName} from '../../core/engineering/part-names.js';
import {activeSettings} from '../../core/workspaces/index.js';
import {lastOptions,keepOptions} from '../ui/last-options.js';
import {openStrip} from './strip.js';
import {comparePipeSchedules} from '../../core/engineering/pipe-selection-order.js';
import {nextLineNumber} from '../../core/engineering/next-number.js';
const CORNERS={manual:['manual','',''],LR:['catalogue','LR','BW'],SR:['catalogue','SR','BW']},by=(a,b)=>Number(a)-Number(b),rate=v=>String(v??'').replace(/\D/g,'');
export function openPipeStrip({selected,host,hud,getEngine,resolver,status}){
 const run=hud().getState().mode==='polyline-draw',names=activeSettings().tools.model.names[run?'polyline':'line'],strip=openStrip({host,name:names?.[1]||names?.[0]||'Pipe',image:run?'run':'pipe',close:()=>hud().cancel(),changed});let ready=false,key='',closed=false,stepMm='',stepping=false;const chosen=new Set();
 const last=()=>lastOptions('pipe',{size:'',schedule:'',rating:'',cornerMode:'',elbowSubtype:'',elbowEndType:''}),rows=f=>resolver().library.rows(f)||[],draft=()=>hud().getState().draft||{};
 /** The line that can go on: the active one, else the one whose pipe is picked, as in a project that was just opened. */
 const picked=()=>{const id=selected?.()?.attributes?.ROUTE_ID;return id&&getEngine().getRoutes().find(r=>r.id===id&&!isSteelRoute(r))||null;};
 const end=()=>getEngine().getActiveRoute?.()||picked(),route=()=>{const d=draft();return run||d.newLine||!d.routeId?null:getEngine().getRoutes().find(r=>r.id===d.routeId)||null;};
 const values=()=>{const r=route(),l=last(),d=draft(),defaults=getEngine().getProjectDefaults?.()||{};return r?pipeValues(r,r.segments.at(-1)):{size:dnText(run?(l.size||defaults.size):(d.size||l.size||defaults.size)),schedule:run?(l.schedule||defaults.schedule||''):(d.schedule||l.schedule||defaults.schedule||''),rating:rate(run?(l.rating||defaults.rating):(d.rating||l.rating||defaults.rating))};};
 const schedules=size=>[...new Set(rows('PIPE').filter(r=>dnText(r.size)===size&&r.wallThicknessMm>0).map(r=>String(r.schedule)))].sort(comparePipeSchedules);
 /** Which of the values nobody chose for this pipe, and where they came from. */
 const source=k=>{if(route())return 'from the line';const d=draft(),l=last(),defaults=getEngine().getProjectDefaults?.()||{};if(chosen.has(k))return '';return (run?l[k]:l[k]||d[k])?'last used':defaults[k]?'project':'';};
 /** The number that a new line will get, and the next free one as a proposal. */
 const proposed=()=>nextLineNumber(getEngine().getState().model,{spec:{size:values().size}});
 function corner(){const d=draft();return d.cornerMode!=='catalogue'?'manual':d.elbowSubtype==='SR'?'SR':'LR';}
 async function changed(name,value){
  if(name==='snapAction'){hud().setPipeSnapGeometryOnly(value==='geometry');return;}
  if(name==='snapTarget'){hud().setPipeSnapTarget(value);return;}
  if(name==='pipelineRef'){hud().patchLine({pipelineRef:String(value).trim()});return show(true);}
  if(name==='verticalStep'){stepMm=String(value);return;}
  if(name==='line'){const r=end(),n=r?.nodes.at(-1);hud().patchLine(value==='NEW'||!n?{newLine:true,routeId:null,pipelineRef:'',anchorPoint:null,previewPoint:null,awaitingAnchorClick:true}:{newLine:false,routeId:r.id,anchorPoint:{...n},awaitingAnchorClick:false});return show(true);}
  if(name==='corner'){const [cornerMode,elbowSubtype,elbowEndType]=CORNERS[value],v={cornerMode,elbowSubtype,elbowEndType};keepOptions('pipe',v);hud().patchLine(v);return show(true);}
  const now=values(),next={...now,[name]:value},r=route();chosen.add(name);if(name==='size'&&next.schedule&&!schedules(value).includes(next.schedule))next.schedule='';keepOptions('pipe',next);
  // A line without the value gets it. A line that has another one stays as it is: the new value starts a new line.
  if(r&&!now[name]&&value){try{await getEngine().executeAsync(createCommand(CommandTypes.SET_ENGINEERING_PROPERTY,{routeId:r.id,key:name,value},{source:'pipe-strip'}));}catch(e){status(e.message,'error');}}
  else if(!run)hud().patchLine({...next,...(r&&value!==now[name]?{newLine:true,routeId:null,pipelineRef:''}:{})});
  show(true);
 }
 async function step(direction){
  if(stepping||closed)return;
  const distance=Number(stepMm.replace(',','.'));
  if(!Number.isFinite(distance)||distance<=0){status('Enter a positive vertical step in mm','active');strip.input('verticalStep')?.focus();return;}
  stepping=true;
  try{const result=await hud().submitTypedPoint('@0,0,'+(direction*distance));if(!result?.ok)status(result?.error||'Choose the start of the pipe run first','active');}
  catch(error){status(error.message,'error');}finally{stepping=false;}
 }
 function show(force=false,state=hud().getState()){
  if(closed)return;const d=state.draft||{},r=route(),v=values(),count=state.draftPoints?.length||0,connection=state.pipeConnection||{},phase=connection.phase;
  const k=JSON.stringify([ready,v,d.pipelineRef,r?.id,end()?.id,d.newLine,state.awaitingAnchorClick,Boolean(d.anchorPoint),corner(),count,connection,state.pipeSpecWarnings,state.lockedAxis,state.errors]);if(k===key&&!force)return;key=k;
  const choosing=phase==='choice'||phase==='run-owner',locked=choosing||['preparing','review','applying','blocked'].includes(phase);
  const sizes=[...new Set(rows('PIPE').map(x=>dnText(x.size)))].sort(by),ratings=[...new Set(rows('FLANGE').filter(x=>!v.size||dnText(x.size)===v.size).map(x=>rate(x.rating)))].filter(Boolean).sort(by),own=(list,x)=>x&&!list.includes(x)?[x,...list]:list;
  const waitsForName=!connection.message,fresh=run||!r,next=fresh&&!d.pipelineRef?proposed():null;
  const pipeFields=[...(!run&&end()?[{key:'line',name:'Line',options:[['ON','Continue '+routeName(end()).replace(/^Line without a number$/,'this line')],['NEW','New line']],value:r?'ON':'NEW'}]:[]),
   {key:'size',name:'Size',options:[['','DN ?'],...own(sizes,v.size).map(x=>[x,'DN '+x])],value:v.size,source:v.size&&source('size')},{key:'schedule',name:'Schedule',options:[['','Sch ?'],...own(schedules(v.size),v.schedule).map(x=>[x,'Sch '+x])],value:v.schedule,source:v.schedule&&source('schedule')},
   {key:'rating',name:'Class',options:[['','Class ?'],...own(ratings,v.rating).map(x=>[x,'CL'+x])],value:v.rating,source:v.rating&&source('rating')},...(run?count&&!locked?[{key:'verticalStep',below:true,number:true,keep:true,label:'Vertical step (mm)',value:stepMm,input:value=>{stepMm=value;}}]:[]:[{key:'corner',name:'Corners',options:[['manual','Corners without elbow'],['LR','Long radius elbows'],['SR','Short radius elbows']],value:corner()}]),
   ...(fresh?[{key:'pipelineRef',below:true,label:'Line number',placeholder:next?next+' ?':'none yet',title:next?next+' is the next free number. It is used only when you take it':'',value:d.pipelineRef||''}]:[])];
  strip.fields([...pipeFields.map(field=>({...field,fixed:locked})),
    {key:'snapAction',name:'Snap action',options:[['connect','Connect pipe ends'],['geometry','Geometry only']],value:connection.geometryOnly?'geometry':'connect',fixed:phase==='applying'},
    ...(choosing?[{key:'snapTarget',name:phase==='run-owner'?'Run owner and elevation':'Pipe end and elevation',
      value:connection.selectedKey,options:[['','Choose one'],...connection.choices.map(choice=>[choice.key,choice.label])]}]:[]),
  ]);
  const ways=[];if(next&&!locked&&waitsForName)ways.push({label:'Use '+next,run:()=>void changed('pipelineRef',next)});
  if(phase==='choice')ways.push({label:'Use this face',run:()=>hud().choosePipeSnap()});
  if(phase==='run-owner')ways.push({label:'Open tee for selected run',run:()=>hud().choosePipeSnap()},
    {label:'Place point only',run:()=>hud().placePipeSnapPoint()});
  if(phase==='review')ways.push({label:'Apply pipe connection',run:()=>void hud().applyPipeSnap()});
  if(locked&&phase!=='applying')ways.push({label:'Cancel connection',run:()=>hud().cancelPipeSnap()});
  if(!locked&&run&&count)ways.push({label:'+Z',run:()=>step(1)},{label:'−Z',run:()=>step(-1)});
  strip.ways(ways);
  if(connection.message){strip.say(connection.message,phase==='blocked'?'problem':choosing?'ask':'');return;}
  if(!run&&!d.newLine&&state.pipeSpecWarnings?.length){strip.say(state.pipeSpecWarnings.join('; ')+' · Continue drawing or choose a source pipe.','ask');return;}
  if(state.errors?.length){strip.say(state.errors.join(' '),'problem');return;}
  if(state.lockedAxis){strip.say('Locked to '+state.lockedAxis+' for the next point. Click it, or type a length. '+state.lockedAxis+' again lets go.');return;}
  const waits=run?!count:state.awaitingAnchorClick||!d.anchorPoint,missing=[['size','size'],['schedule','schedule'],['rating','class']].filter(([x])=>!v[x]).map(([,t])=>t);
  strip.say(!ready?'Loading the catalogue…':(waits?'Click the start, or type x,y,z below. ':d.newLine&&!run?'A new line starts here. Click its next point. ':'Click the next point, or type a length or @dx,dy,dz below. ')+(missing.length?'Choose the '+missing.join(missing.length>2?', ':' and ').replace(/, ([^,]*)$/,' and $1')+' too, so that valves and elbows can be found for this pipe.':'X, Y or Z locks the direction. '+(run?'Double-click ends the run.':'Esc finishes.')),!missing.length||!ready?'':'ask');
 }
 Promise.all(['PIPE','FLANGE'].map(f=>resolver().library.loadFamily(f))).then(()=>{ready=true;show(true);}).catch(e=>{ready=true;show(true);strip.say('The catalogue is not available: '+e.message,'problem');});
 show(true);
 return {update:state=>show(false,state),close(){if(closed)return;closed=true;strip.destroy();}};
}
