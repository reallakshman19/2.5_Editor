// After an edit the screen changes only what the edit changed. The projection keeps the very same primitive for
// every object that stayed as it was, so comparing the two lists tells what is gone and what is new, whoever asks
// for the redraw and however many edits came in between.
import * as THREE from 'three';
import {captureCadRenderPublication} from './cad-render-publication.js';
import {buildCadScene} from './cad-scene-builder.js';
const MOST=2000;
/** The primitives that are gone and new, or null when they are too many to change one by one. */
export function changedPrimitives(before,after,most=MOST){
 let from=0,a=before.length,b=after.length;const shortest=Math.min(a,b);
 while(from<shortest&&before[from]===after[from])from++;
 while(a>from&&b>from&&before[a-1]===after[b-1]){a--;b--;}
 const old=new Set();for(let i=from;i<a;i++)old.add(before[i]);
 const come=[];for(let i=from;i<b;i++)if(!old.delete(after[i])){come.push(after[i]);if(come.length>most)return null;}
 return old.size>most?null:{gone:[...old],come};
}
const lineTypes=new Set(['line','polyline','lwpolyline','arc','circle','ellipse','spline','point','dimension']);
const box=p=>{let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const q of [...(p.points||[]),...(p.boundaries||[]).flatMap(b=>b.points||[]),...(p.vertices||[]),...(p.bounds?.corners||[]),p.position])if(q){x0=Math.min(x0,q.x);y0=Math.min(y0,q.y);x1=Math.max(x1,q.x);y1=Math.max(y1,q.y);}return [x0,y0,x1,y1];};
/** Fills and texts are blended in drawing order. A new one that lies under an older one needs the whole order anew. */
function underOlder(rows,come){
 const fresh=new Set(come.filter(p=>!lineTypes.has(p.type)));if(!fresh.size)return false;
 const seen=[];
 for(const p of rows){
  if(fresh.has(p)){seen.push(box(p));continue;}
  if(!seen.length||lineTypes.has(p.type))continue;
  const b=box(p);if(seen.some(a=>a[0]<=b[2]&&b[0]<=a[2]&&a[1]<=b[3]&&b[1]<=a[3]))return true;
 }
 return false;
}
export function publishCadChange(renderer,model,options={}){
 const before=renderer._lastCadModel,a=before?.sourceDocument,b=model?.sourceDocument;
 if(options.autoFit!==false||options.prepared||!renderer._isCadMode||model===before||!a?.documentId||a.documentId!==b?.documentId||!(b.revision>a.revision)||before.hasUnboundedProjection||!Array.isArray(model.primitives))return null;
 if(renderer._activeHeatmapField&&renderer._activeHeatmapField!=='none')return null;
 const pages=renderer._cadLinePages,root=renderer._meshGroup.getObjectByName('cad-unbatched-root')||renderer._meshGroup.children.find(c=>c.name==='cad-scene-root'&&c!==pages?.root);
 if(!root)return null;
 const change=changedPrimitives(before.primitives,model.primitives);
 if(!change||change.come.some(p=>p.unbounded||!p.id||!p.sourceEntityId)||underOlder(model.primitives,change.come))return null;
 const ids=new Set();for(const p of change.gone)ids.add(p.sourceEntityId);for(const p of change.come)ids.add(p.sourceEntityId);
 const rows=[];if(ids.size)for(const p of model.primitives)if(ids.has(p.sourceEntityId))rows.push(p);
 if(rows.length>MOST*2)return null;
 const {lines,other}=pages?pages.partitionSource(rows):{lines:[],other:rows};
 // One name for two lines: only the full pass sorts that out.
 const named=new Set();for(const p of lines){const owner=pages.entries.get(p.id)?.prim.sourceEntityId;if(named.has(p.id)||owner!==undefined&&!ids.has(owner))return null;named.add(p.id);}
 const drawn=buildCadScene({primitives:other},THREE,{theme:renderer._theme,labelsVisible:renderer._labelsVisible,textAtlas:renderer._cadTextAtlas});
 const dispose=node=>renderer._disposeObjectTree(node);
 if(other.length&&!drawn.children.length&&!lines.length){dispose(drawn);return null;}
 renderer._hoverHighlighter?.clear();renderer._highlighter?.clear();
 pages?.replaceSources(ids,lines);
 for(const id of ids){renderer._cadPlanarPages?.removeSource(id,dispose);renderer._compIndex.delete(id);}
 for(const node of root.children.slice())if(ids.has(node.userData?.sourceEntityId)){
  node.traverse(child=>renderer._meshIndex.delete(child.uuid));node.removeFromParent();dispose(node);
 }
 for(const node of drawn.children.slice()){
  root.add(node);
  node.traverse(child=>{
   const id=child.userData?.sourceEntityId||child.userData?.compId;
   if(id){renderer._meshIndex.set(child.uuid,child.userData);renderer._compIndex.set(id,child.userData);}
  });
 }
 if(other.length&&root.children.length>1){
  const shown=new Set(root.children.map(c=>c.userData?.primitiveId)),order=new Map();
  model.primitives.forEach((p,i)=>{if(shown.has(p.id))order.set(p.id,i);});
  root.children.sort((x,y)=>(order.get(x.userData?.primitiveId)??0)-(order.get(y.userData?.primitiveId)??0));
 }
 if(renderer._cadUnbatchedPrimitives)renderer._cadUnbatchedPrimitives=model.primitives.filter(p=>!pages?.entries.has(p.id));
 renderer._lastCadModel=captureCadRenderPublication(model,{knownBounded:true});
 renderer.updateGrid();renderer._highlightEngineeringIds?.(renderer._highlighter,renderer._selectedEntityIds||[]);
 renderer.invalidatePresentation();
 return pages?.root||root;
}
