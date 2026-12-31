import {tryStableLineProjection} from './stable-line-projection.js';
import {projectStructuralChange} from './structural-projection.js';
import {DxfRenderAdapter,adoptShares} from '../../../formats/dxf/render/dxf-render-adapter.js';
/** Reproject touched roots using the full projection policy: the model afterwards is the one a full pass gives. */
export class IncrementalUpdater {
  static reconcile(changeSet,renderModel,spatialIndex,document,selectionManager=null,options={}) {
    const started=performance.now(),ids=new Set(changeSet?.affectedIds || []);
    const report={durationMs:0,addedCount:changeSet?.added.length || 0,modifiedCount:changeSet?.modified.length || 0,deletedCount:changeSet?.deleted.length || 0,primitivesAdded:0,primitivesRemoved:0};
    if(!ids.size)return report;
    const project=roots=>{const view=Object.create(document);view.entities=roots;return DxfRenderAdapter.buildRenderModel(view,options);};
    if(renderModel){
      // Lines that only moved or changed their look keep their place in the drawing.
      const same=!report.addedCount&&!report.deletedCount&&!changeSet.resources?.length,partial=same?project([...ids].map(id=>document.entityIndex.get(id)).filter(e=>e&&!e.state.deleted&&!e.definitionId)):null;
      if(partial&&tryStableLineProjection(renderModel,partial,ids)){
        report.primitivesRemoved=ids.size;report.primitivesAdded=ids.size;report.stableSlots=true;
      }else{
        const before=renderModel.primitives.length,gone=[...ids].reduce((n,id)=>n+(renderModel.primitivesByEntityId.get(id)?.length||0),0);
        report.canonical=projectStructuralChange(renderModel,ids,document,project);
        if(!report.canonical){const full=project(document.entities);Object.assign(renderModel,full);adoptShares(renderModel,full);}
        report.primitivesRemoved=gone;report.primitivesAdded=renderModel.primitives.length-before+gone;
      }
    }
    if (spatialIndex && typeof spatialIndex.loadFromDocument === 'function' && ids.size > 256) {
      spatialIndex.loadFromDocument(document);
      if (selectionManager) {
        for (const id of ids) {
          const entity = document.entityIndex.get(id);
          if ((!entity || entity.state.deleted) && selectionManager.has(id)) selectionManager.remove(id);
        }
      }
    } else {
      for(const id of ids) {
        spatialIndex?.remove(id);
        const entity=document.entityIndex.get(id);
        if(entity && !entity.state.deleted)spatialIndex?.insertFromEntity(entity,document);
        else if(selectionManager?.has(id))selectionManager.remove(id);
      }
    }
    report.durationMs=performance.now()-started;return report;
  }
}
