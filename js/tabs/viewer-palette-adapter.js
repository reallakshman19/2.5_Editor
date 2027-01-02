import {hudTools} from '../ui/hud-tools.js';
import {command} from '../commands/list.js';
import {engineeringModifyIntent} from '../ui/shared-palette-intents.js';
const BAR=new Set(['MOVE','COPY','ROTATE','STRETCH']),GUIDE=new Set(['TRIM','EXTEND','OFFSET','JOIN','FILLET','CHAMFER','MIRROR','ARRAY','SCALE']);
export function createViewerModifyAdapter({cad,hud,model,selected,open,openBar,deleteSelected,status}){
 const run=(tool,typed=false)=>{
  if(cad.hasDocument())return cad.activateModifyTool(tool)!==false;
  if(tool==='DELETE'&&selected()&&deleteSelected){hud()?.cancel?.();return deleteSelected();}
  const intent=engineeringModifyIntent(tool,model(),selected());
  const shared=()=>{
   if(intent.kind==='shared')return open(selected(),intent.operation)!==false;
   const name=(command(tool.toLowerCase())||{name:tool}).name;status(name+' works on a guide line. Pick one first, then start '+name+' again','active');return false;
  };
  // Guide lines are changed by clicks. A wall or an object that is picked has its own form for the same word.
  if(hudTools.guide&&!typed&&GUIDE.has(tool)&&!(intent.kind==='shared'&&!intent.operation.startsWith('guide-'))){hud()?.cancel?.();return hudTools.guide(tool,()=>run(tool,true));}
  // A guide that is picked is measured as a whole; otherwise two points, or the corners of an outline.
  const measured=component=>tool==='DIST'?component?.path?.kind==='LINE':Boolean(component);
  if(hudTools.measure&&(tool==='DIST'||tool==='AREA')&&!(intent.kind==='shared'&&measured(model().guides.find(g=>g.id===selected()?.id)))){hud()?.cancel?.();return hudTools.measure(tool);}
  // What the selection bar does with a drag it also does from here, with the same typed values.
  if(openBar&&BAR.has(tool)&&['shared','unsupported-source'].includes(intent.kind)){hud()?.cancel?.();return openBar(tool.toLowerCase(),shared);}
  if(intent.kind==='shared'||intent.kind==='unsupported-source'){hud()?.cancel?.();return shared();}
  if(intent.kind==='unimplemented'){hud()?.cancel?.();status((command(tool.toLowerCase())||{name:tool}).name+' works in 2D Draw, not in the model','active');return false;}
  return hud()?.activateModifyTool?.(tool)!==false;
 };
 return tool=>run(tool);
}
