// Gives a change to the open drawing as one step, and shows the result.
export async function giveToDrawing(cad,command){
 const session=cad.session||cad.cadSession,doc=session.document,result=await session.submitCommand(command,{documentId:doc.id,baseRevision:doc.revision});
 if(result.document!==session.document||doc.id!==session.document?.id)throw Error('Another drawing was opened meanwhile');
 (cad._ctx?.renderer||cad.renderer)?.renderCadModel?.(result.renderModel,{autoFit:false,incremental:result.publication==='patch',affectedSourceIds:result.publication==='patch'?result.changeSet?.affectedIds:null});
 const inspector=cad.inspectorController,ids=session.selectionManager.getIds();inspector?.renderSelection?.(ids.map(id=>session.getEntity(id)).filter(e=>e&&!e.state?.deleted));return result;
}
