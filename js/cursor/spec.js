// What a running tool asks for at the cursor: a prompt, the fields that fit it, and the text that the command line gets.
// Everything typed here goes through the command line, so a value means the same at the cursor, in the line and in a macro.
import {calculate} from '../properties/number-input.js';
const deg=v=>v*180/Math.PI,round=(v,n=3)=>Math.round(v*10**n)/10**n+0,ok=p=>p&&[p.x,p.y].every(Number.isFinite);
/** A point or step in the words of the command line: 100,200 · @5,0 · X500 · 500<30. */
const RAW=/[,@<]|^[xyzrd]\s*[+-]?\d|^(?:rot|s|n|r)\s*=/i;
const length=(from,to)=>ok(from)&&ok(to)?Math.hypot(to.x-from.x,to.y-from.y,(to.z||0)-(from.z||0)):null,angle=(from,to)=>ok(from)&&ok(to)&&length(from,to)>1e-9?(deg(Math.atan2(to.y-from.y,to.x-from.x))+360)%360:null;
const PROMPT={line:['Start of the line','Next point'],polyline:['Start of the polyline','Next point'],spline:['Start of the curve','Next point'],circle:['Centre of the circle','Radius'],rectangle:['First corner','Opposite corner'],polygon:['Centre of the polygon','A corner'],arc:['Centre of the arc','Start of the arc','End of the arc'],ellipse:['Centre of the ellipse','End of an axis','Half the width across it']};
const across=s=>{const l=length(s.from,s.by)||1;return {x:-(s.by.y-s.from.y)/l,y:(s.by.x-s.from.x)/l};};
/** From the state of the tools: {prompt, kind, from, to, plan}. Null when nothing can be typed at the cursor. */
export function readTools({cad,hud,plan=true}){
 if(cad?.hasDocument?.()){
  const d=cad.draftController,a=cad.annotateController,t=cad.modifyController?.transformController,say=String(cad.commandBar?.promptEl?.title||'');
  if(d?.isToolActive?.()){const from=d.anchorPoint,tool=String(d.activeTool).toLowerCase(),words=PROMPT[tool]||['First point','Next point'];return {kind:from?tool==='circle'?'radius':tool==='rectangle'?'size':'step':'point',tool,prompt:words[from?Math.min(Math.max(1,d.chainPoints?.length||1),words.length-1):0],from,to:d.currentPreviewPoint,plan:true};}
  if(t?.activeTool&&t.step){const tool=String(t.activeTool).toUpperCase(),from=t.step===2?t.basePoint:null;if(from&&/^(ROTATE|SCALE)$/.test(tool))return {kind:tool==='ROTATE'?'turn':'factor',tool,prompt:tool==='ROTATE'?'Angle':'Factor',from,to:null,plan:true};
   return {kind:from?'step':'point',tool,prompt:from?tool==='MIRROR'?'Second point of the mirror line':'To which point':tool==='MIRROR'?'First point of the mirror line':tool==='ROTATE'?'Turn about which point':'From which point',from,to:null,plan:true};}
  if(a?.isToolActive?.()&&/^DIM/i.test(a.activeTool||'')){const from=a.points?.at?.(-1)||null;return {kind:from?'step':'point',tool:a.activeTool,prompt:say.replace(/\s*\[.*$/,'').replace(/^[A-Z_ ]+:\s*/,'')||'Next point',from,to:null,plan:true};}
  return null;
 }
 const s=hud?.getState?.();if(!s||s.pathOwner?.pointer||['applying','review','choice','run-owner','preparing'].includes(s.pipeConnection?.phase))return null;const d=s.draft||{};
 if(s.mode==='line-draw'){const from=s.awaitingAnchorClick?null:d.anchorPoint||null;return {kind:from?'step':'point',tool:'pipe',prompt:from?'Next point of the pipe':'Start of the pipe',from,to:s.currentPreviewPoint||d.previewPoint,plan,axis:s.lockedAxis};}
 const last=s.draftPoints?.at(-1)||null,to=s.currentPreviewPoint;
 if(s.mode==='polyline-draw')return {kind:last?'step':'point',tool:'run',prompt:last?'Next point of the run':'Start of the run',from:last,to:d.previewPoint||to,plan,axis:s.lockedAxis};
 if(['planar-guide','circle-draw','arc-draw','spline-draw'].includes(s.mode)){
  const list=s.draftPoints||[],flat=plan&&(s.guidePlane||'XY')==='XY',own=s.pathOwner?.cursor?.(list);if(s.pathOwner)return own?{kind:own.kind==='size'&&!flat||!own.kind?last?'step':'point':own.kind,tool:s.pathOwner.tool,prompt:own.prompt,from:last,to,plan:flat}:null;
  const tool=String(s.guideType||s.mode.replace('-draw','')).toLowerCase(),words=PROMPT[tool]||['First point','Next point'],o={tool,prompt:words[Math.min(list.length,words.length-1)],from:last,to,plan:flat};
  if(!last)return {...o,kind:'point'};if(tool==='circle')return {...o,kind:'radius'};if(tool==='rectangle'&&flat)return {...o,kind:'size'};
  // The third point of an arc gives only its direction from the centre, and of an ellipse only how wide it is.
  if(list.length===2&&(tool==='arc'||tool==='ellipse'))return {...o,kind:flat?tool==='arc'?'sweep':'across':'none',from:list[0],by:list[1]};
  return {...o,kind:'step'};
 }
 return null;
}
/** The fields of a state, each with the value the mouse gives now. */
export function fieldsOf(s){
 const len=length(s.from,s.to),n=v=>v===null||v===undefined?'':String(round(v)),turn=v=>v===null?'':String(round(v,2)%360);
 if(s.kind==='none')return [];
 if(s.kind==='sweep')return [{key:'v',label:'Direction',unit:'°',live:turn(angle(s.from,s.to))}];
 if(s.kind==='across'){const u=across(s);return [{key:'r',label:'Half width',live:ok(s.to)?n(Math.abs((s.to.x-s.from.x)*u.x+(s.to.y-s.from.y)*u.y)):''}];}
 if(s.kind==='point')return [{key:'x',label:'X',live:ok(s.to)?n(s.to.x):''},{key:'y',label:'Y',live:ok(s.to)?n(s.to.y):''}];
 if(s.kind==='size')return [{key:'w',label:'Width',live:ok(s.to)?n(s.to.x-s.from.x):''},{key:'h',label:'Height',live:ok(s.to)?n(s.to.y-s.from.y):''}];
 if(s.kind==='radius')return [{key:'r',label:'Radius',live:n(len)},{key:'d',label:'Diameter',live:len===null?'':n(2*len)}];
 if(s.kind==='turn')return [{key:'v',label:'Angle',unit:'°',live:''}];if(s.kind==='factor')return [{key:'v',label:'Factor',live:''}];
 return [{key:'l',label:'Length',live:n(len)},...(s.plan&&!s.axis?[{key:'a',label:'Angle',unit:'°',live:turn(angle(s.from,s.to))}]:[])];
}
/** What the command line gets for the typed values, as {text}, or {error, key}. `typed` holds only what was typed. */
export function compose(s,typed,{unit=''}={}){
 const read=(key,o={})=>{const t=String(typed[key]??'').trim();if(!t)return null;const r=calculate(t.replace(/°$/,''),{unit:o.angle?'':unit});if(r.error)throw Object.assign(Error(r.error),{key});return r.value;},live=Object.fromEntries(fieldsOf(s).map(f=>[f.key,f.live===''?null:Number(f.live)]));
 const first=fieldsOf(s)[0]?.key,raw=String(typed[first]??'').trim();
 try{
  if(raw&&RAW.test(raw))return {text:/^[^@]*</.test(raw)?'@'+raw:raw};
  const need=(v,key,what)=>{if(v===null)throw Object.assign(Error('Type '+what),{key});return v;};
  if(s.kind==='point'){const x=read('x'),y=read('y');return {text:need(x??live.x,'x','X')+','+need(y??live.y,'y','Y')};}
  if(s.kind==='size'){const w=read('w')??live.w,h=read('h')??live.h;return {text:'@'+need(w,'w','the width')+','+need(h,'h','the height')};}
  if(s.kind==='radius'){const d=read('d'),r=read('r')??(d===null?null:d/2);if(!(need(r,'r','a radius')>0))throw Object.assign(Error('Enter more than 0'),{key:'r'});return {text:String(r)};}
  if(s.kind==='turn'||s.kind==='factor')return {text:String(need(read('v',{angle:true}),'v',s.kind==='turn'?'an angle':'a factor'))};
  if(s.kind==='sweep'||s.kind==='across'){
   const v=s.kind==='sweep'?need(read('v',{angle:true}),'v','a direction'):need(read('r'),'r','half the width'),r=s.kind==='sweep'?length(s.from,s.by):v,u=s.kind==='sweep'?{x:Math.cos(v/180*Math.PI),y:Math.sin(v/180*Math.PI)}:across(s);if(s.kind==='across'&&!(v>0))throw Object.assign(Error('Enter more than 0'),{key:'r'});
   return {text:round(s.from.x+u.x*r,6)+','+round(s.from.y+u.y*r,6)+','+(s.from.z||0)};
  }
  const l=read('l'),a=read('a',{angle:true});if(l===0)throw Object.assign(Error('Type a length above 0'),{key:'l'});if(a===null)return {text:String(need(l,'l','a length'))};
  return {text:'@'+need(l??live.l,'l','a length')+'<'+a};
 }catch(e){return {error:e.message,key:e.key||first};}
}
