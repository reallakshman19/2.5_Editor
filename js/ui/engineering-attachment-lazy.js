// Attachment controls are not startup dependencies. Once acquired, retain the
// actual render function so an already-open editor can transfer ownership in
// the same turn, without a second asynchronous gap or duplicate edit session.
export function createDeferredAttachmentEditor(loadEditor,createElement=tag=>document.createElement(tag)){
 let appendLoaded=null,loading=null;
 function acquire(){
  return loading??=Promise.resolve().then(loadEditor).then(append=>{
   if(typeof append!=='function')throw Error('Invalid attachment editor');
   appendLoaded=append;return append;
  }).catch(e=>{loading=null;throw e;});
 }
 return function appendEngineeringAttachmentEditor(container,component,engine,options={}){
  if(!container||!component||!engine?.executePrepared)return;
  const host=createElement('div'),pending=createElement('p');
  pending.textContent='Loading attachment controls…';host.append(pending);container.append(host);
  let disposed=false,inner=null;const current=()=>!disposed&&host.isConnected&&(options.isCurrent?.()??true);
  const reportError=e=>{
   if(current()){pending.textContent='Attachment controls unavailable: '+e.message;host.replaceChildren(pending);options.onResult?.({kind:'warning',message:pending.textContent});}
  };
  const mount=append=>{
   if(disposed)return;
   host.replaceChildren();
   const mounted=append(host,component,engine,{...options,isCurrent:current});
   if(disposed){mounted?.();return;}
   inner=mounted;
   if(!host.children.length){const note=createElement('p');note.textContent='No editable attachment actions for this selection.';host.append(note);}
  };
  // The warm host may be built off-DOM by an inspector before it is attached.
  // Mount synchronously, while its operation guard still requires live ownership.
  if(appendLoaded){try{mount(appendLoaded);}catch(e){reportError(e);}}
  else acquire().then(append=>{if(current())mount(append);}).catch(reportError);
  const dispose=()=>{if(disposed)return;disposed=true;inner?.();host.remove();};
  dispose.captureIntent=()=>current()?(inner?.captureIntent?.()??options.initialIntent??null):null;
  return dispose;
 };
}
// The forms of guide lines and of typed notes work the same way.
export const openGuideMoveEditor=createDeferredAttachmentEditor(()=>import('./engineering-guide-move-editor.js').then(m=>m.openGuideMoveEditor));
const annotation=createDeferredAttachmentEditor(()=>import('./engineering-annotation-editor.js').then(m=>(host,_,engine,options)=>m.openEngineeringAnnotation(host,engine,options)));
export const openEngineeringAnnotation=(host,engine,options)=>annotation(host,{},engine,options);
export const appendEngineeringAttachmentEditor=createDeferredAttachmentEditor(
 ()=>import('./engineering-attachment-editor.js').then(m=>m.appendEngineeringAttachmentEditor)
);
