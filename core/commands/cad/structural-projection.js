// An edit that adds, removes or redraws objects changes their part of the projection and nothing else.
// The result is the projection a full pass over the document gives, in the same order and with the same counts.
import {addStats,describeSource,projectionShares,shareOf,summarizeLayers} from '../../../formats/dxf/render/dxf-render-adapter.js';
import {resolveLayerStyle} from '../../../formats/dxf/render/dxf-style-resolver.js';
const layerKey=p=>String(p.layer||'0').trim().toUpperCase();
const LOOK=['colorIndex','color','lineType','lineWeight','visible'];
/** True when the resources of a change can only show in the objects the change names. */
export function resourcesAreLocal(resources,model,document){
 for(const {kind,name} of resources||[]){
  // The picture of a dimension is a block of its own.
  if(String(kind).toUpperCase()==='BLOCK'){if(/^\*D/i.test(name))continue;return false;}
  if(String(kind).toUpperCase()!=='LAYER'||!model)return false;
  // A layer that comes, goes or changes without another look changes no object on it.
  const key=String(name).trim().toUpperCase(),before=model.layers.find(l=>String(l.name).toUpperCase()===key)||resolveLayerStyle(null),after=resolveLayerStyle(document.getLayer(name));
  if(LOOK.some(k=>before[k]!==after[k]))return false;
 }
 return true;
}
const empty=()=>[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
const put=(b,p)=>{if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))return;const z=Number.isFinite(p.z)?p.z:0;b[0]=Math.min(b[0],p.x);b[1]=Math.min(b[1],p.y);b[2]=Math.min(b[2],z);b[3]=Math.max(b[3],p.x);b[4]=Math.max(b[4],p.y);b[5]=Math.max(b[5],z);};
function extent(rows){
 const b=empty();
 for(const p of rows){for(const q of p.points||[])put(b,q);for(const t of p.strokeTriangles||[])for(const q of t)put(b,q);put(b,p.start);put(b,p.end);put(b,p.position);for(const q of p.bounds?.corners||[])put(b,q);}
 return b;
}
/** The extent of the drawing after the change, or null when an object that set it is gone. */
function changedBounds(old,gone,come,left){
 const min=[old.min.x,old.min.y,old.min.z],max=[old.max.x,old.max.y,old.max.z];
 if(!left||min.every((v,k)=>v===max[k]))return null;
 for(let k=0;k<3;k++)if(min[k]!==max[k]&&(gone[k]<=min[k]||gone[k+3]>=max[k]))return null;
 for(let k=0;k<3;k++){min[k]=Math.min(min[k],come[k]);max[k]=Math.max(max[k],come[k+3]);}
 const p=a=>({x:a[0],y:a[1],z:a[2]});
 return {min:p(min),max:p(max),size:p(max.map((v,k)=>v-min[k])),center:p(max.map((v,k)=>(min[k]+v)/2))};
}
/** Puts the new projection of the objects in `ids` into the model. False when only a full pass can tell. */
export function projectStructuralChange(model,ids,document,project){
 const shares=projectionShares(model);if(!shares)return false;
 const roots=[];for(const e of document.entities)if(ids.has(e.id))roots.push(e);
 const partial=project(roots),own=projectionShares(partial);if(!own)return false;
 const gone=[...ids].flatMap(id=>model.primitivesByEntityId.get(id)||[]),come=partial.primitives,rows=[],byEntity=model.primitivesByEntityId;
 let unbounded=false,notes=partial.diagnostics.length>0||model.diagnostics.length>0;
 for(const e of document.entities){
  const list=ids.has(e.id)?partial.primitivesByEntityId.get(e.id):byEntity.get(e.id);
  if(list)for(const p of list){rows.push(p);if(p.unbounded)unbounded=true;}
 }
 // Every primitive has one owner in the drawing. If the sums differ, the model is not what this pass takes it for.
 if(rows.length!==model.primitives.length-gone.length+come.length)return false;
 const stats={...model.stats};for(const id of ids){const s=shareOf(model,id);if(s)addStats(stats,s.stats,-1);}addStats(stats,partial.stats);
 const layers=new Map(model.primitivesByLayer),touched=new Set([...gone,...come].map(layerKey));
 const names=new Map(),keyOf=p=>{let k=names.get(p.layer);if(k===undefined)names.set(p.layer,k=layerKey(p));return k;};
 if(touched.size){const lists=new Map([...touched].map(k=>[k,[]]));for(const p of rows)lists.get(keyOf(p))?.push(p);for(const [k,list] of lists)if(list.length)layers.set(k,list);else layers.delete(k);}
 for(const id of ids){byEntity.delete(id);shares.delete(id);}
 for(const [id,list] of partial.primitivesByEntityId)byEntity.set(id,list);
 for(const [id,s] of own)shares.set(id,s);
 model.primitives=rows;model.primitivesByLayer=layers;model.stats=stats;
 model.diagnostics=notes?document.entities.flatMap(e=>shares.get(e.id)?.diagnostics||[]):[];
 model.layers=summarizeLayers(document,layers);
 model.sourceDocument=describeSource(document,document.entities.length);
 const bounds=unbounded||gone.some(p=>p.unbounded)?null:changedBounds(model.bounds,extent(gone),extent(come),rows.length-come.length);
 if(bounds)model.bounds=bounds;else model.recomputeBounds();
 return true;
}
