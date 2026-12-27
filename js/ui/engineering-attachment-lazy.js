// Attachment controls are editor UI, not startup dependencies. Preserve the
// synchronous owning-shell disposer and capture-intent contract while loading.
export function appendEngineeringAttachmentEditor(container,component,engine,options={}){
 if(!container||!component||!engine?.executePrepared)return;
 const host=document.createElement('div'),pending=document.createElement('p');
 pending.textContent='Loading attachment controls…';host.append(pending);container.append(host);
 let disposed=false,inner=null;const current=()=>!disposed&&host.isConnected&&(options.isCurrent?.()??true);
 import('./engineering-attachment-editor.js').then(({appendEngineeringAttachmentEditor:append})=>{
  if(!current())return;
  host.replaceChildren();inner=append(host,component,engine,{...options,isCurrent:current});
  if(!host.children.length){const note=document.createElement('p');note.textContent='No editable attachment actions for this selection.';host.append(note);}
 }).catch(e=>{if(current()){pending.textContent='Attachment controls unavailable: '+e.message;host.replaceChildren(pending);options.onResult?.({kind:'warning',message:pending.textContent});}});
 const dispose=()=>{disposed=true;inner?.();host.remove();};
 dispose.captureIntent=()=>current()?(inner?.captureIntent?.()??options.initialIntent??null):null;
 return dispose;
}
