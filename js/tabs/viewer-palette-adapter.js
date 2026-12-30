import {hudTools} from '../ui/hud-tools.js';
import {engineeringModifyIntent} from '../ui/shared-palette-intents.js';
const BAR=new Set(['MOVE','COPY','ROTATE','STRETCH']);
export function createViewerModifyAdapter({cad,hud,model,selected,open,openBar,deleteSelected,status}){
 return tool=>{
  if(cad.hasDocument())return cad.activateModifyTool(tool)!==false;
  if(tool==='DELETE'&&selected()&&deleteSelected){hud()?.cancel?.();return deleteSelected();}
  const intent=engineeringModifyIntent(tool,model(),selected());
  const shared=()=>{
   if(intent.kind==='shared')return open(selected(),intent.operation)!==false;
   status('Selected source does not support '+tool+'; choose an applicable geometry owner','active');return false;
  };
  // A guide that is picked is measured as a whole; otherwise two points, or the corners of an outline.
  const measured=component=>tool==='DIST'?component?.path?.kind==='LINE':Boolean(component);
  if(hudTools.measure&&(tool==='DIST'||tool==='AREA')&&!(intent.kind==='shared'&&measured(model().guides.find(g=>g.id===selected()?.id)))){hud()?.cancel?.();return hudTools.measure(tool);}
  // What the selection bar does with a drag it also does from here, with the same typed values.
  if(openBar&&BAR.has(tool)&&['shared','unsupported-source'].includes(intent.kind)){hud()?.cancel?.();return openBar(tool.toLowerCase(),shared);}
  if(intent.kind==='shared'||intent.kind==='unsupported-source'){hud()?.cancel?.();return shared();}
  if(intent.kind==='unimplemented'){hud()?.cancel?.();status(tool+' is not yet implemented for engineering geometry; native DXF command remains available','active');return false;}
  return hud()?.activateModifyTool?.(tool)!==false;
 };
}
