// The values at the cursor while something is drawn: what comes next, the length and the angle as the mouse gives them,
// and fields to type others. Tab goes to the next field and keeps what was typed; Enter or a click uses it; Esc clears it.
import {compose,fieldsOf,readTools} from './spec.js';
const CSS=`
.cursor-input{position:fixed;z-index:62;display:grid;gap:4px;padding:6px 8px;border:1px solid var(--steel-light);border-radius:8px;background:color-mix(in srgb,var(--bg-1) 94%,transparent);color:var(--text-primary);box-shadow:var(--shadow);font-size:12px;pointer-events:none;white-space:nowrap}
.cursor-input[hidden]{display:none}.cursor-input p{margin:0;color:var(--text-secondary)}.cursor-input p.is-problem{color:var(--red-err);white-space:normal;max-width:240px}
.cursor-input div{display:flex;gap:8px}.cursor-input label{display:flex;align-items:center;gap:4px}
.cursor-input input{box-sizing:border-box;width:84px;height:24px;padding:1px 6px;border:1px solid var(--steel);border-radius:4px;background:var(--bg-0);color:var(--text-secondary);font:inherit;font-variant-numeric:tabular-nums}
.cursor-input input.is-typed{color:var(--text-primary);border-color:var(--amber);font-weight:600}.cursor-input input:focus{outline:2px solid var(--amber);outline-offset:-1px}
`;
export function createCursorInput({canvas,cad,hud,view,submit,isOn=()=>true,cancel=()=>{}}){
 if(!document.getElementById('cursor-input-style')){const s=document.createElement('style');s.id='cursor-input-style';s.textContent=CSS;document.head.append(s);}
 const root=document.createElement('section'),prompt=document.createElement('p'),row=document.createElement('div'),note=document.createElement('p');root.className='cursor-input';root.hidden=true;root.dataset.geometryControls='true';root.setAttribute('role','group');root.setAttribute('aria-label','Values at the cursor');note.className='is-problem';note.setAttribute('role','alert');note.hidden=true;root.append(prompt,row,note);document.body.append(root);
 let state=null,shape='',inputs=new Map(),typed={},pointer=null,inside=false,busy=false,queued=false,swallow=false;
 const read=()=>isOn()&&!document.querySelector('dialog:modal,.hifi-menu:popover-open')?readTools({cad:cad(),hud:hud(),plan:view()}):null;
 const problem=text=>{note.textContent=text||'';note.hidden=!text;},any=()=>Object.values(typed).some(v=>String(v).trim()),own=e=>{e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();};
 function forget(){typed={};problem('');for(const i of inputs.values())i.classList.remove('is-typed');}
 function build(list){
  inputs=new Map();row.replaceChildren(...list.map(f=>{const w=document.createElement('label'),i=document.createElement('input');i.type='text';i.inputMode='decimal';i.autocomplete='off';i.spellcheck=false;i.setAttribute('aria-label',f.label+' at the cursor');w.append(f.label,i,...(f.unit?[f.unit]:[]));inputs.set(f.key,i);
   i.oninput=()=>{typed[f.key]=i.value;i.classList.toggle('is-typed',Boolean(i.value.trim()));problem('');};i.onfocus=()=>i.select();i.onkeydown=e=>keys(e,f.key);return w;}));
 }
 function keys(e,key){
  if(e.isComposing)return;e.stopPropagation();const list=[...inputs.keys()],at=list.indexOf(key);
  if(e.key==='Enter'){own(e);void use();}
  else if(e.key==='Tab'){own(e);const next=inputs.get(list[(at+(e.shiftKey?-1:1)+list.length)%list.length]);next.focus();next.select();}
  else if(e.key==='Escape'){own(e);const had=any();forget();document.activeElement?.blur?.();draw();if(!had)cancel();}
  else if(e.key===','&&at===0&&!/[,@]/.test(inputs.get(key).value)&&list.length>1&&['point','size'].includes(state?.kind)){own(e);inputs.get(list[1]).focus();}
 }
 async function use(){
  if(busy||!state)return;const out=compose(state,typed,{unit:cad()?.hasDocument?.()?'':'mm'});if(out.error){problem(out.error);inputs.get(out.key)?.focus();return;}
  busy=true;try{const done=await submit(out.text);if(done?.ok===false){problem(done.error||'This value does not fit here');return;}if(root.contains(document.activeElement))document.activeElement.blur();forget();}
  catch(e){problem(e.message);}finally{busy=false;later();}
 }
 function draw(){
  state=read();const show=Boolean(state&&(inside||root.contains(document.activeElement)));root.hidden=!show;if(!show){if(!state&&any())forget();return;}
  const list=fieldsOf(state),key=state.tool+':'+state.kind+':'+list.map(f=>f.key);if(key!==shape){shape=key;typed={};problem('');build(list);}
  prompt.textContent=state.prompt+(state.axis?' · locked to '+state.axis:'');for(const f of list){const i=inputs.get(f.key);if(!String(typed[f.key]??'').trim()&&document.activeElement!==i)i.value=f.live;}
  if(pointer){const w=root.offsetWidth,h=root.offsetHeight;root.style.left=(pointer.x+22+w>innerWidth-4?pointer.x-w-18:pointer.x+22)+'px';root.style.top=(pointer.y+24+h>innerHeight-4?pointer.y-h-18:pointer.y+24)+'px';}
 }
 const later=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>requestAnimationFrame(()=>{queued=false;draw();}));};
 const move=e=>{inside=e.target===canvas()||Boolean(canvas()?.parentElement?.contains(e.target))&&!e.target.closest?.('[data-geometry-controls],button,input,select,.hud-overlay');pointer={x:e.clientX,y:e.clientY};later();};
 // A click after a value was typed uses the value: the mouse then only gives what was not typed.
 const press=e=>{if(e.type==='pointerdown')swallow=e.button===0&&any()&&inside&&!root.hidden&&!root.contains(e.target);if(!swallow)return;own(e);if(e.type==='click'){swallow=false;void use();}};
 // Esc ended the tool: the box goes at once, not two pictures later, which is long where pictures come slowly.
 const key=()=>{if(!root.hidden&&!read())draw();else later();};
 const listeners=[['pointermove',move],['pointerdown',press],['pointerup',press],['click',press],['keyup',key]];for(const [n,f] of listeners)window.addEventListener(n,f,true);
 return {refresh:later,isOpen:()=>!root.hidden,
  /** A number typed over the view. False when nothing here can take it. */
  type(text){draw();const [first]=inputs.values();if(root.hidden||!first||!/^[\d.,@+\-]/.test(text))return false;first.focus();first.value=text;typed[[...inputs.keys()][0]]=text;first.classList.add('is-typed');first.setSelectionRange(text.length,text.length);return true;},
  destroy(){for(const [n,f] of listeners)window.removeEventListener(n,f,true);root.remove();}};
}
