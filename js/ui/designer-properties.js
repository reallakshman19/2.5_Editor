import {isRoomPart} from '../../core/engineering/shape-solid.js';
import {appendInlineEditor} from './designer-inline-editor.js';
import {appendNativeCopyPorts} from './designer-native-copy-ports.js';
import {appendElbowEditor} from './designer-elbow-editor.js';
import {appendSceneOverview} from './designer-scene-overview.js';
import {appendEquipmentEditor} from './designer-equipment-editor.js';
import {appendSpanDesigner} from './designer-span-editor.js';
import {appendDesignerTerminalActions} from './designer-terminal-actions.js';
import {routeDependencies,routeSegment} from '../../core/engineering/route-dependencies.js';
import {appendEndpointElevationEditor} from './designer-endpoint-elevation.js';
import {appendValveOperatorEditor} from './valve-operator-editor.js';
import {isVisualRouteCorner} from '../../core/engineering/visual-route-corner.js';
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
function targetFor(component,engine){
 const a=component?.attributes||{},routeId=a.ROUTE_ID,segmentId=a.SEGMENT_ID,id=a.ENGINEERING_ATTACHMENT_ID;
 if(!routeId||(!id&&!segmentId))return null;
 const route=engine?.getRoutes()?.find(r=>r.id===routeId),record=route?(id?route.engineering?.[routeDependencies(route).attachments.get(id)]:routeSegment(route,segmentId)):null;
 return record?{routeId,...(id?{id}:{segmentId}),route,record}:null;
}
export function renderDesignerProperties(container,component,engine,{isCurrent,onChange,onCatalogue,prepareCatalogue,resolveComponent,onStatus,onViewPreset,onSelectScene,getSelectionIds,includeEquipmentControls=true}){
 container.replaceChildren();container.classList.remove('empty');
 const a=component.attributes||{},g=component.geometry||{},t=targetFor(component,engine),root=el('section'),steel=component.type==='STEEL-MEMBER';
 root.className='designer-properties';root.dataset.componentId=component.id;
 if(isRoomPart(component)){
  // Walls, slabs and placed objects have their own form; it is loaded on first use.
  const form=el('div');root.append(el('h3',{WALL:'Wall',SLAB:'Slab',EXTRUSION:'Extrusion',REVOLVE:'Revolve',TUBE:'Tube',COIL:'Coil',MESH_GRID:'Mesh grid'}[g.kind]||'Object'),form);container.append(root);const openTool=includeEquipmentControls?id=>document.getElementById('hifi-tool-'+id)?.click():null;
  void import('../edit/index.js').then(m=>{if(form.isConnected)m.appendShapeEditor(form,component,engine,{isCurrent,onChange,onStatus,getSelectionIds,openTool});}).catch(e=>onStatus?.('The properties could not be loaded: '+e.message,'error'));return;
 }
 // The values themselves stand in the property grid above; here is what else can be done with the part.
 appendSceneOverview(root,component,engine,{onSelectScene,onViewPreset,isCurrent,onChange,onStatus});
 if(engine?.executeAsync){if(includeEquipmentControls)appendEquipmentEditor(root,component,engine,{isCurrent,onChange,onStatus});appendElbowEditor(root,component,engine,{isCurrent,onChange,onStatus});appendNativeCopyPorts(root,component,engine,{isCurrent,onChange,onStatus});appendInlineEditor(root,component,engine,{isCurrent,onChange,onStatus});}
 if(t?.record.kind==='PIPE'&&engine?.executeNetwork)appendSpanDesigner(root,t,engine,{isCurrent,onChange,onStatus,onViewPreset});
 if(t?.record.kind==='PIPE'&&engine?.executePrepared){appendEndpointElevationEditor(root,t,engine,{isCurrent,onChange});if(engine.executeNetwork)appendDesignerTerminalActions(root,t,engine,{isCurrent,onChange,prepareCatalogue,resolveComponent,onStatus,onViewPreset});}
 if(t&&engine?.executePrepared)appendValveOperatorEditor(root,component,engine,{isCurrent,onChange,onStatus});
 if(!steel&&!isVisualRouteCorner(component)){const browse=el('button','Find in catalogue');browse.type='button';browse.onclick=()=>onCatalogue?.(component.type);root.append(browse);}if(a.ENGINEERING_ATTACHMENT_ID&&['VALVE','FLANGE','TEE','REDUCER'].includes(component.type)){const replace=el('button','Replace from catalogue');replace.type='button';replace.onclick=()=>onCatalogue?.(component.type,'replace');root.append(replace);}container.append(root);
}
export function propertyDetails(label){const root=el('details');root.className='designer-details';root.dataset.section=label.toLowerCase().replaceAll(' ','-');root.append(el('summary',label));return root;}
