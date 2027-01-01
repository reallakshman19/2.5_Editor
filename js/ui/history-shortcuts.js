// Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z for the engineering model. Text fields keep their own undo;
// a list or an empty command line has none, so there the model steps back.
export function historyShortcut(ev){
 if(!(ev.ctrlKey||ev.metaKey)||ev.altKey||ev.defaultPrevented)return null;
 const t=ev.target;if(t?.isContentEditable||t?.closest?.('dialog[open]')||/^(INPUT|TEXTAREA)$/.test(t?.tagName||'')&&!(t.value===''&&t.closest?.('#hifi-cad-cmdbar'))&&!/^(button|checkbox|radio|range|color|file)$/.test(t.type||''))return null;
 const key=String(ev.key||'').toLowerCase();return key==='z'?(ev.shiftKey?'redo':'undo'):key==='y'&&!ev.shiftKey?'redo':null;
}
const NAMES=[[/tee/i,'tee'],[/bend/i,'elbow'],[/branch/i,'branch'],[/delete/i,'deleted parts'],[/guide/i,'guide line'],[/support/i,'support'],[/macro|script/i,'macro'],[/start|segment_?add|polyline|replace_?span|route_?batch/i,'pipe'],[/insert|fitting/i,'fitting'],[/steel/i,'steel'],[/solid/i,'shape'],[/move|stretch|rotate|transform/i,'move']];
/** Undo and Redo of the model, with a word on what went and what came back. `heard` learns what the status line said about a step. */
export function createHistorySteps({engine,status}){
 const said=new Map(),history=()=>engine()?.getState?.().history||{},words=r=>said.get(r?.id)||(t=>NAMES.find(([k])=>k.test(t))?.[1])([r?.command?.type,r?.command?.payload?.type].join(' '))||'the last step';
 return {
  heard(text){const at=String(text).search(/\s*·\s*Ctrl\+Z undoes it/);if(at<1)return;const r=history().undoStack?.at(-1);if(!r?.id)return;said.set(r.id,String(text).slice(0,at));if(said.size>400)said.delete(said.keys().next().value);},
  async step(action){
   const r=history()[action==='undo'?'undoStack':'redoStack']?.at(-1);if(!r)return status(action==='undo'?'Nothing left to undo':'Nothing to redo','idle');
   const text=words(r);try{await engine()[action+'Async']();const now=history()[action==='undo'?'redoStack':'undoStack']?.at(-1);if(now?.id&&said.has(r.id))said.set(now.id,said.get(r.id));status((action==='undo'?'Undone: ':'Done again: ')+text,'ok');}catch(e){status(e.message,'error');}
  },
 };
}
