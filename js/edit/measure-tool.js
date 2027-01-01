// Distance between two points and the area of an outline, on whatever the model shows. Points come from the canvas,
// with the snaps, or from the command line. Nothing in the model changes.
import {guideMeasurement} from '../../geometry/engineering-guide-line-edit.js';
import {resolveEngineeringEditOwner} from '../../editor/engineering-edit-owner.js';
import {distanceText,areaText,outlineText} from '../../core/engineering/measure.js';
import {createModelGhost} from './model-ghost.js';
import {toolPanel} from './tool-panel.js';
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite);
export function openMeasureTool({kind,host,hud,renderer,getEngine,status}){
 const area=kind==='AREA',name=area?'Area':'Distance',{root,hint,problem}=toolPanel(host,name,{close:()=>hud().cancel()}),ghost=createModelGhost(renderer);let result='';
 const show=text=>{result=text;status(name+' '+text,'ok');};
 const owner={
  tool:area?'area':'dist',cursor:list=>({prompt:area?list.length?'Next corner':'First corner':list.length?'Second point':'First point'}),level:()=>0,points:list=>area?list.length+1:2,next:()=>[],
  update(state){
   const points=state.draftPoints||[],at=state.currentPreviewPoint;problem.textContent=(state.errors||[]).join(' ');
   if(points.length&&finite(at))ghost.line(area&&points.length>1?[...points,at,points[0]]:[...points,at]);else if(points.length>1)ghost.line(points);else ghost.clear();
   const now=points.length&&finite(at)&&!area?distanceText(points[0],at):'';
   hint.textContent=(result&&!points.length?name+' '+result+'. ':'')+(!points.length?area?'Click the corners of the outline, or a closed guide, or type x,y,z below.':'Click the first point, or type x,y,z below.':area?points.length<3?'Click the next corner.':'Click the next corner. Enter or a double click closes the outline.':'Click the second point, or type @dx,dy,dz. '+now)+(points.length?'':' Esc finishes.');
  },
  /** A closed guide that is clicked first gives its own area. */
  pick({point,snapped,last,ev,hit}){
   if(!area||last||snapped||ev.type!=='click')return point;
   const part=hit()?.comp,guide=part&&resolveEngineeringEditOwner(getEngine().getState().model,part)?.guide;if(!guide)return point;
   try{show(areaText(guideMeasurement(guide,'area').value));owner.update({});return false;}catch{return point;}
  },
  finish:list=>area&&list.length>2?list:null,
  async commit(list){
   show(area?outlineText(list):distanceText(list[0],list[1]));return true;
  },
  closed(){ghost.clear();root.remove();},
 };
 hud().showPathMode(owner);
}
