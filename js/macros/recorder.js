// Records what is done on the screen as lines of the macro language, in the drawing and in the model. Steps come from three
// places: a tool that names its own step (live.js), a line that runs in the terminal, and otherwise the change itself.
import {listen,openStep} from './live.js';
import {modelLines} from './from-model.js';
import {drawingLines} from './from-drawing.js';
import {pickLine} from './words.js';
const MISSING='; Not recorded: ';
export function createRecorder({engine,cad,terminal,components,changed=()=>{}}){
 let steps=[],undone=[],running=0,model=null,route=null,session=null,known=new Map(),off=[],depth=0,on=false,mode=null;
 const add=step=>{undone=[];const last=steps.at(-1);if(step.group&&last?.group===step.group)steps.pop();if(step.lines.length||step.group)steps.push(step);changed();},fail=what=>add({lines:[MISSING+what]});
 const partsOf=m=>{const e=engine();return e?e.getDerivedComponents(m):[];},history=s=>s?.history?.undoStack?.length||0;
 const isDrawing=()=>Boolean(cad()?.hasDocument?.());
 /** PICK for the parts as they are before the step, and then the line of the tool. */
 const prepare=(line,ids)=>{
  if(!ids?.length)return [line];const plan=isDrawing(),all=plan?null:components(),list=ids.map(id=>plan?known.get(id):all.find(c=>c.id===id));if(list.some(x=>!x))throw Error('A picked part is gone');return [pickLine(list,plan),line];
 };
 /** The step of a tool counts once, also when the tool needs several commands for it. */
 const fromTool=()=>{const s=openStep();if(!s)return false;if(!s.used){s.used=true;add({lines:s.lines});}return true;};
 function onModel(state,command){
  const before=model,back=history(state)<depth;model=state.model;depth=history(state);if(!before||state.model===before||running)return;
  if(command?.type==='ROUTE_UNDO'){const s=steps.pop();if(s)undone.push(s);return changed();}if(command?.type==='ROUTE_REDO'){const s=undone.pop();if(s)steps.push(s);return changed();}
  if(back||fromTool())return;let r=null;try{r=modelLines(command,before,state.model,partsOf);}catch{r=null;}
  if(!r)return fail(nameOf(command));
  // A pipe that was there before the recording goes on: only its new part is known, and the language has no word for that.
  if(r.only&&steps.at(-1)?.group!==r.group&&!steps.some(s=>s.group===r.group))return fail('an existing pipe was drawn further');add(r);
 }
 const nameOf=c=>{const list=c?.payload?.commands||[c],t=c?.type==='NETWORK_TRANSACTION'?c.payload?.type:list[0]?.type;return String(t||'a change').replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' ').toLowerCase()+' (the macro language has no command for it)';};
 const keep=ids=>{const doc=session.document;for(const id of ids){const e=doc?.getEntity?.(id);if(e&&!e.state?.deleted)known.set(id,{id,type:e.type,geometry:structuredClone(e.geometry)});else known.delete(id);}};
 function onDrawing(event){
  const reason=event.reason??event.type,ids=()=>{const c=event.changeSet;return c?['added','modified','deleted'].flatMap(k=>(c[k]||[]).map(r=>r.entityId)):[];};
  if(reason==='load'||reason==='clear'){remember();return;}if(!['execute','undo','redo'].includes(reason))return;
  if(!running){
   if(reason==='undo'){const s=steps.pop();if(s)undone.push(s);changed();}else if(reason==='redo'){const s=undone.pop();if(s)steps.push(s);changed();}
   else if(!fromTool()&&event.changeSet?.hasChanges?.()!==false){let r=null;try{r=event.command&&drawingLines(event.command,{known:id=>known.get(id),layer:session.activeLayer||'0'});}catch{r=null;}if(r)add(r);else fail(String(event.command?.description||event.command?.name||'a change').toLowerCase()+' (the macro language has no command for it)');}
  }
  keep(ids());
 }
 function remember(){known=new Map();session=cad()?.session||null;const doc=session?.document;if(doc)keep((doc.entities||[]).map(e=>e.id));}
 function start(){
  if(on)return;on=true;steps=[];undone=[];mode=isDrawing()?'draw':'model';const e=engine(),s=cad()?.session;
  if(e){const now=e.getState();model=now.model;depth=history(now);off.push(e.subscribe(onModel));}
  if(s){remember();off.push(s.subscribe((a,b)=>onDrawing(typeof a==='string'?{...b,reason:a}:a)));}
  off.push(listen({prepare}));
  if(terminal()?.watch)off.push(terminal().watch(script=>{running++;const e=engine(),before=isDrawing()?session?.document?.revision:e?.getState().model;return ()=>{running--;const after=isDrawing()?session?.document?.revision:e?.getState().model;const lines=String(script).split(/\r?\n/).filter(l=>l.trim());if(after!==before||/^\s*(PICK|SET|LAYER_USE|ORIGIN|ALIGN|SELALL|SELECTLINE|SELECTSIMILAR)\b/i.test(lines[0]||''))add({lines});};}));
  changed();
 }
 function stop(){if(!on)return '';on=false;for(const f of off.splice(0))f();changed();return script();}
 const script=()=>steps.flatMap(s=>s.lines).join('\n');
 return {start,stop,script,get on(){return on;},get steps(){return steps.filter(s=>s.lines.length).length;},get missing(){return steps.filter(s=>s.lines[0]?.startsWith(MISSING)).map(s=>s.lines[0].slice(MISSING.length));},get mode(){return mode;}};
}
