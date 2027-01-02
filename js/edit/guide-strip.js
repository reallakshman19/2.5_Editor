// The strip of the tools that draw guide lines and curves, and of the tools that wait for the part to change.
import {command} from '../commands/list.js';
import {openStrip} from './strip.js';
const STEPS={LINE:['Click where the guide line starts.','Click where it ends.'],POLYLINE:['Click the first point.','Click the next point. Enter or a double click ends it.'],SPLINE:['Click the first point.','Click the next point. Enter or a double click ends it.'],
 RECTANGLE:['Click the first corner.','Click the opposite corner.'],POLYGON:['Click the centre.','Click a corner.'],ELLIPSE:['Click the centre.','Click the end of the first axis.','Click how wide it is across that.'],
 CIRCLE:['Click the centre.','Click a point on the circle.'],ARC:['Click the centre.','Click where the arc starts.','Click where the arc ends.']};
const PICKS={MOVE:'Click the part to move.',COPY:'Click the part to copy.',ROTATE:'Click the part to turn.',STRETCH:'Click the pipe or member whose end moves.',BREAK:'Click a pipe or a guide line where it is to be cut.',DELETE:'Click the part to delete.',EXPLODE:'Click the guide polyline or shape to take apart.',MATCHPROP:'Click the part whose values are to be copied.'};
const mm=v=>Math.round(v*10)/10+' mm';
export function openGuideStrip({host,hud}){
 const at=hud().getState(),picks=at.mode==='modify-tool',shape={'circle-draw':'CIRCLE','arc-draw':'ARC','spline-draw':'SPLINE'}[at.mode]||at.guideType,c=command((picks?String(at.activeTool):shape).toLowerCase()),plane=!picks&&!['LINE','POLYLINE','SPLINE'].includes(shape);
 const name=picks?c?.name||String(at.activeTool):'Guide '+(shape==='POLYLINE'?'polyline':shape.toLowerCase()),strip=openStrip({host,name,image:c?.id||shape.toLowerCase(),close:()=>hud().cancel(),changed:(key,value)=>{hud().setToolField(key,String(value));}});let closed=false;
 function update(state=hud().getState()){
  if(closed)return;const points=(shape==='SPLINE'&&!picks?state.draft?.points:state.draftPoints)||[],a=points.at(-1),b=state.currentPreviewPoint||state.draft?.previewPoint,far=!picks&&a&&b?Math.hypot(b.x-a.x,b.y-a.y,(b.z||0)-(a.z||0)):0,now=hud().toolActions?.();
  if(plane)strip.fields([{key:'guidePlane',name:'Working plane',title:'The plane the shape lies in',options:[['XY','Flat (XY)'],['XZ','Upright along X (XZ)'],['YZ','Upright along Y (YZ)']],value:state.guidePlane||'XY'},{key:'guidePlaneOffset',label:{XY:'Level (mm)',XZ:'At Y (mm)',YZ:'At X (mm)'}[state.guidePlane]||'Level (mm)',number:true,value:state.guidePlaneOffset??'0'},...(shape==='POLYGON'?[{key:'guideSides',label:'Sides (3 to 64)',number:true,value:state.guideSides??'6'}]:[])]);
  strip.ways(picks?[]:[...(now?.finish&&points.length?[{label:'Finish',run:()=>void hud().toolActions()?.finish?.()}]:[]),...(points.length?[{label:'Undo last point',run:()=>void hud().toolActions()?.undo?.()}]:[])]);
  if(state.errors?.length)return strip.say(state.errors.join(' '),'problem');
  const steps=STEPS[shape];strip.say(picks?(PICKS[at.activeTool]||'Click the guide line to change; its form then asks for the values.')+' Esc ends it.':steps[Math.min(points.length,steps.length-1)]+(far>.05?' '+mm(far)+'.':'')+(points.length?'':' It is a guide line, not a pipe. Esc finishes.'));
 }
 update();return {update,close(){if(closed)return;closed=true;strip.destroy();}};
}
