import {onKey} from '../commands/keys.js';
import {sceneXYZ} from '../../core/engineering/scene-axes.js';
import {parseTypedPoint} from '../../hud/hud-typed-point.js';
import {planQualifiedPolyline} from '../../hud/prepared-route-actions.js';
import {pipeOptions,keepPipeOption} from '../../hud/hud-memory.js';

const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const distinct=(a,b)=>!a||Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)>1e-6;
// New authored route, explicitly geometry-only until a physical connection is confirmed.
// Use WCS plane intersections for cursor acquisition and the same pinned spec/commit as Smart 2D.
export function openThreeEditPipe({canvas,renderer,engine,shellApi,isCurrent,onCancel,onResult,onChange}){
 const basis=engine.getState().model,defaults=engine.getProjectDefaults?.()||{},kept=pipeOptions(),T=renderer.getThree(),dom=renderer._renderer.domElement;
 const root=el('section');root.className='three-edit-pipe-draft';root.setAttribute('aria-label','3D Pipe routing');
 const title=el('strong','Pipe route · WCS mm'),form=el('div');form.className='three-edit-pipe-fields';root.append(title,form);
 const field=(label,control)=>{const row=el('label',label);control.setAttribute('aria-label',label);row.append(control);form.append(row);return control;};
 const select=(label,options)=>{const c=el('select');for(const [v,t] of options){const o=el('option',t);o.value=v;c.append(o);}return field(label,c);};
 const input=(label,value,type='text')=>{const c=el('input');c.type=type;c.value=value??'';return field(label,c);};
 const size=select('Nominal pipe size',[['','Choose DN']]),schedule=select('Pipe schedule',[['','Choose Sch']]),rating=input('Pressure class',kept.rating||defaults.rating||'');
 const plane=select('Working plane',[['XY','XY (Z fixed)'],['XZ','XZ (Y fixed)'],['YZ','YZ (X fixed)']]);plane.value=renderer.constructionPlaneForView();
 const offset=input('Plane offset (mm)',defaults.startElevationMm??0,'number'),grid=input('Cursor grid (mm)',0,'number');grid.min=0;
 const coord=input('XYZ / @dX,dY,dZ','');coord.placeholder='0,0,1000';
 const info=el('p','Click start and next point, or drag to draw. Typed XYZ may change elevation.'),list=el('ol'),actions=el('div');actions.className='three-edit-pipe-actions';root.append(info,list,actions);canvas.append(root);
 const button=(label,fn)=>{const b=el('button',label);b.type='button';b.className='hifi-btn';b.onclick=fn;actions.append(b);return b;};
 let points=[],pending=null,preview=null,group=new T.Group(),active=true,busy=false,generation=0,rows=[];
 group.name='Pipe route draft preview';renderer.addOverlayGroup(group,{quiet:true});
 const live=()=>active&&root.isConnected&&isCurrent()&&engine.getState().model===basis;
 const say=s=>{info.textContent=s;};
 const clearPreview=()=>{for(const obj of [...group.children]){group.remove(obj);obj.geometry?.dispose();obj.material?.dispose();}};
 function draw(next=null){clearPreview();const all=[...points,...(pending&&!points.length?[pending.start]:[]),...(next&&distinct(points.at(-1)||pending?.start,next)?[next]:[])];
  if(all.length){const vertices=all.map(p=>new T.Vector3(...sceneXYZ(p.x,p.y,p.z)));const geom=new T.BufferGeometry().setFromPoints(vertices);group.add(new T.Line(geom,new T.LineBasicMaterial({color:0x22d3ee,depthTest:false})));const dots=new T.BufferGeometry().setFromPoints(vertices);group.add(new T.Points(dots,new T.PointsMaterial({color:0x22d3ee,size:7,sizeAttenuation:false,depthTest:false})));}
  renderer.invalidatePresentation();
 }
 function render(){list.replaceChildren(...points.map(p=>el('li',[p.x,p.y,p.z].map(v=>Number(v.toFixed(3))).join(', '))));finish.disabled=busy||points.length<2;draw();}
 function add(p){if(!p||!Object.values(p).every(Number.isFinite)||!distinct(points.at(-1),p))return false;points.push({x:p.x+0,y:p.y+0,z:p.z+0});generation++;render();return true;}
 const point=ev=>{const r=dom.getBoundingClientRect(),v=offset.value.trim()?Number(offset.value):NaN,g=grid.value.trim()?Number(grid.value):NaN;if(!(r.width&&r.height)||!Number.isFinite(v)||!Number.isFinite(g)||g<0)return null;
  const p=renderer.pickConstructionPlane((ev.clientX-r.left)/r.width*2-1,1-(ev.clientY-r.top)/r.height*2,plane.value,v);if(!p)return null;
  const fixed={XY:'z',XZ:'y',YZ:'x'}[plane.value];return Object.fromEntries(['x','y','z'].map(k=>[k,k===fixed?v:g>0?Math.round(p[k]/g)*g:Math.round(p[k]*100)/100]));};
 const consume=e=>{e.preventDefault();e.stopImmediatePropagation();};
 const down=e=>{if(!live()||busy||e.target!==dom||e.button!==0||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;const p=point(e);if(!p){say('No intersection with the chosen working plane. Change plane or view.');return;}consume(e);pending={id:e.pointerId,start:p,x:e.clientX,y:e.clientY};dom.setPointerCapture?.(e.pointerId);draw(p);};
 const move=e=>{if(!pending||pending.id!==e.pointerId)return;consume(e);preview=point(e);draw(preview);};
 const release=()=>{const id=pending?.id;pending=null;if(id!==undefined&&dom.hasPointerCapture?.(id))dom.releasePointerCapture(id);preview=null;};
 const up=e=>{if(!pending||pending.id!==e.pointerId)return;consume(e);const start=pending.start,end=point(e),drag=Math.hypot(e.clientX-pending.x,e.clientY-pending.y)>4;release();if(!live()||busy)return;if(!points.length)add(start);if(drag&&end)add(end);else if(points.length&&end)add(end);render();};
 const cancel=e=>{if(pending?.id===e.pointerId){release();draw();}};
 const listen=[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',cancel],['lostpointercapture',cancel]];
 for(const [name,fn] of listen)canvas.addEventListener(name,fn,true);
 const addTyped=()=>{if(!live()||busy)return;const p=parseTypedPoint(coord.value,points.at(-1),Number(offset.value)||0);if(!p||p.error||!add(p.point)){say(p?.error||'Enter a distinct finite XYZ point.');return;}coord.value='';coord.focus();};
 coord.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();addTyped();}});
 button('Add XYZ',addTyped);button('Undo point',()=>{if(!busy&&points.length){points.pop();generation++;render();}});button('Cancel',()=>onCancel());
 const finish=button('Finish pipe',async()=>{if(!live()||busy||points.length<2)return;busy=true;render();const ticket=generation,current=()=>live()&&generation===ticket;
  try{const values={size:size.value,schedule:schedule.value,rating:rating.value};const plan=await planQualifiedPolyline({points:points.map(p=>({...p}))},values,shellApi,current);if(!plan||!current())return;
   const route=await engine.executePrepared(plan.commands,{isCurrent:current});if(!route)return;
   const warnings=[...plan.warnings,'Geometry-only route; review physical end connections and fit catalogue elbows at changes of direction.'];
   onResult({kind:'warning',message:warnings.join('; ')});onChange();
  }catch(error){if(live())say(error.message);}finally{busy=false;if(active)render();}
 });
 function options(c,values,selected,label){c.replaceChildren();for(const v of ['',...values]){const o=el('option',v?label+v:'Choose '+label.trim());o.value=v;c.append(o);}c.value=values.includes(String(selected))?String(selected):'';}
 function refreshSchedules(selected){const values=[...new Set(rows.filter(r=>String(r.size)===size.value).map(r=>String(r.schedule)).filter(Boolean))];options(schedule,values,selected,'Sch ');}
 size.onchange=()=>{refreshSchedules(schedule.value);keepPipeOption('size',{size:size.value});generation++;};schedule.onchange=()=>{keepPipeOption('schedule',{schedule:schedule.value});generation++;};rating.oninput=()=>{keepPipeOption('rating',{rating:rating.value});generation++;};plane.onchange=()=>generation++;offset.oninput=grid.oninput=()=>generation++;
 Promise.resolve(shellApi.prepareCatalogue('PIPE')).then(result=>{if(!live())return;rows=result||[];options(size,[...new Set(rows.map(r=>String(r.size)).filter(Boolean))].sort((a,b)=>Number(a)-Number(b)),kept.size||defaults.size,'DN ');refreshSchedules(kept.schedule||defaults.schedule);}).catch(e=>{if(live())say('Catalogue unavailable: '+e.message);});
 const escape=e=>{if(active&&e.key==='Escape'){consume(e);onCancel();}};
 const offKey=onKey(escape);render();coord.focus();
 return ()=>{active=false;generation++;release();for(const [name,fn] of listen)canvas.removeEventListener(name,fn,true);offKey();clearPreview();renderer.removeOverlayGroup(group);root.remove();};
}
