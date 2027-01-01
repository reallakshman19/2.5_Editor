// The property grid beside the view, the same for the drawing and for the model. It shows one part or many; every value is
// changed where it stands. It keeps its fields while the values change, so that typing and the focus are never lost.
import {readNumber,showNumber} from './number-input.js';
import {SOURCES,kindsOf,mergeGroups,search} from './rows.js';
import {gridStyle} from './grid-style.js';
import {lastOptions,keepOptions} from '../ui/last-options.js';
import {during} from '../macros/live.js';
import {setLine} from '../macros/words.js';
import {commands} from '../commands/index.js';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const VARIES='varies',plural=(n,w)=>n+' '+w+(n===1?'':'s'),sameSet=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
let ids=0;
/**
 * `subject()` gives what is selected, or null:
 *  {key, title, parts:[{id,kind}], groups(part), apply(row,input), pick?(ids), actions?:[{label,run}], any?}
 * `apply` gets the row with the parts it belongs to and {value} or {apply(old)}; it is one undo step.
 */
export function createPropertyGrid(host,{status=()=>{},view='model'}={}){
 gridStyle();const kept=()=>lastOptions('properties',{open:{},pinned:[]}),me='prop-'+ ++ids;
 const root=el('section','prop-grid'),head=el('header'),title=el('strong'),kind=el('select'),only=el('button','prop-only','Pick only these'),find=el('input'),body=el('div','prop-groups'),foot=el('p','prop-status');
 root.dataset.geometryControls='true';root.setAttribute('aria-label','Properties');kind.setAttribute('aria-label','Show kind');find.type='search';find.placeholder='Find a property';find.setAttribute('aria-label','Find a property');foot.setAttribute('role','status');only.type='button';
 head.append(title,kind,only);root.append(head,find,body,foot);host.append(root);
 let subject=null,filter='',shown=[],rows=new Map(),queue=Promise.resolve(),gone=false,running=0;const views=new Map(),groups=new Map();
 const say=(text='',problem=false)=>{foot.textContent=text;foot.classList.toggle('is-problem',problem);foot.hidden=!text;};
 find.oninput=()=>draw();find.onkeydown=e=>{if(e.key==='Escape'&&find.value){e.stopPropagation();find.value='';draw();}};
 for(const n of ['pointerenter','focusin'])root.addEventListener(n,()=>subject?.wake?.());
 kind.onchange=()=>{filter=kind.value;draw();};only.onclick=()=>subject?.pick?.(shown.map(p=>p.id));

 /* ---- one field ---- */
 const problem=(v,text)=>{v.error.textContent=text||'';v.error.hidden=!text;v.root.classList.toggle('is-problem',Boolean(text));v.input?.setAttribute('aria-invalid',String(Boolean(text)));};
 /** Sends a value. Changes wait for each other, and each is worked out from the values of its own moment. */
 function send(v,input){
  const id=v.row.id,at=subject?.key;problem(v,'');v.sent=input.text??null;running++;root.setAttribute('aria-busy','true');
  queue=queue.then(async()=>{
   const row=rows.get(id);if(gone||!row||subject?.key!==at)return;
   const s=subject,done=await during(()=>setLine(row,input),row.parts.map(p=>p.at?.id||p.part),()=>s.apply(row,input));if(done===false)throw Error('Nothing was changed');
   const text=typeof done==='string'?done:done?.text||row.label+(row.parts.length>1?' changed on '+plural(row.parts.length,'part'):' changed');if(done!==null){say(text+' · Ctrl+Z undoes it');status(text+' · Ctrl+Z undoes it');}
  }).catch(e=>{problem(v,e.message);}).finally(()=>{v.sent=null;if(!--running)root.removeAttribute('aria-busy');v.dirty=false;if(!gone)draw(v.root.classList.contains('is-problem')?v:null);});
  return queue;
 }
 function commit(v){
  const row=v.row,text=v.input.value;if(!v.dirty||v.sent===text||row.fixed)return;
  if(row.type==='number'){
   const read=readNumber(text,{unit:row.unit==='mm'?'mm':'',min:row.min??null,max:row.max??null,above:row.above??null,integer:row.integer});
   if(read.empty&&!row.empty){v.dirty=false;return draw();}if(read.error)return problem(v,read.error);
   if(read.empty)return row.varies||row.value!==null&&row.value!==undefined&&row.value!==''?send(v,{value:null,text}):void(v.dirty=false);
   if(!read.each&&!row.varies&&showNumber(read.value,9)===showNumber(row.value,9)){v.dirty=false;return draw();}
   try{for(const p of row.parts)read.apply(p.value);}catch(e){return problem(v,e.message);}
   return send(v,{...read,text});
  }
  const value=row.keep?text:text.trim();if(!row.varies&&value===String(row.value??'')){v.dirty=false;return;}if(!value&&!row.empty){v.dirty=false;return draw();}
  return send(v,{value:value===''?null:value,text});
 }
 function build(row){
  const v={row,root:el(row.type==='button'?'div':'label','prop-row'),name:el('span','prop-name'),box:el('span','prop-value'),source:el('button','prop-source'),pin:el('button','prop-pin','☆'),error:el('span','prop-error'),dirty:false,sent:null,shape:shapeOf(row)};
  v.error.hidden=true;v.error.id=me+'-'+row.id.replace(/\W/g,'-')+'-error';v.source.type=v.pin.type='button';v.pin.onclick=e=>{e.preventDefault();const k=kept(),on=k.pinned.includes(v.row.id);keepOptions('properties',{pinned:on?k.pinned.filter(x=>x!==v.row.id):[...k.pinned,v.row.id]});draw();};
  v.source.onclick=e=>{e.preventDefault();if(!v.source.disabled)void send(v,{value:null,clear:true});};
  if(row.type==='button'){v.input=el('button','prop-button',row.text||row.label);v.input.type='button';v.input.onclick=()=>void send(v,{value:true});}
  else if(row.fixed){v.input=null;v.text=el('output');v.box.append(v.text);}
  else if(row.options&&row.type!=='text'&&row.type!=='number'){v.input=el('select');v.input.onchange=()=>{if(v.input.value===VARIES)return;if(v.input.value==='…'){v.input.value=String(v.row.value??'');v.row.more?.(v.input,value=>void send(v,{value}));return;}v.dirty=true;void send(v,{value:v.input.value,text:v.input.value});};}
  else{
   v.input=el(row.type==='long'?'textarea':'input');if(row.type!=='long'){v.input.type='text';v.input.inputMode=row.type==='number'?'decimal':'text';}else v.input.rows=row.lines||3;v.input.autocomplete='off';v.input.spellcheck=false;
   v.input.oninput=()=>{v.dirty=true;problem(v,'');};v.input.onfocus=()=>{if(row.type==='number'||v.row.varies)v.input.select?.();};
   v.input.onchange=()=>commit(v);v.input.onblur=()=>commit(v);
   v.input.onkeydown=e=>{if(e.isComposing)return;
    // With nothing typed yet, Undo and Redo mean the model, not the text of the field.
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&/^[zy]$/i.test(e.key)&&!v.dirty){e.preventDefault();e.stopPropagation();v.input.blur();return void queue.then(()=>commands.run(e.key.toLowerCase()==='y'||e.shiftKey?'redo':'undo'));}
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(v.dirty){v.dirty=false;problem(v,'');draw();v.input.select?.();}else v.input.blur();return;}
    if(e.key==='Enter'&&(row.type!=='long'||e.ctrlKey)){e.preventDefault();e.stopPropagation();v.dirty=true;commit(v);}};
   if(row.options){v.list=el('datalist');v.list.id=me+'-'+row.id.replace(/\W/g,'-');v.input.setAttribute('list',v.list.id);v.box.append(v.list);}
  }
  if(v.input){v.input.setAttribute('aria-describedby',v.error.id);v.box.prepend(v.input);}
  if(row.dot){v.dot=el('i','prop-dot');v.box.prepend(v.dot);}
  if(row.button){const b=el('button','prop-extra',row.button.label);b.type='button';b.onclick=e=>{e.preventDefault();v.row.button.run((value)=>void send(v,{value}));};v.extra=b;v.box.append(b);}
  v.root.append(v.name,v.box,v.source,v.pin,v.error);return v;
 }
 /** What makes a field another field: with the same shape only its value is written. */
 const shapeOf=r=>[r.type,r.fixed?1:0,r.options&&r.type!=='text'&&r.type!=='number'?'list':r.options?'near':'',r.button?.label||'',r.dot?1:0].join('|');
 function write(v,row,force){
  v.row=row;const {root:line,name,source,input}=v;line.dataset.key=row.id;name.textContent=row.label+(row.unit?' ('+row.unit+')':'');line.title=row.help||'';line.classList.toggle('is-axis',Boolean(row.axis));if(row.axis)name.dataset.axis=row.axis;
  line.classList.toggle('is-varied',row.varies);line.classList.toggle('is-guess',row.source?.id==='guess');
  if(input){input.setAttribute('aria-label',row.name||row.label);if(row.field)input.setAttribute('data-cad-field',row.field);input.dataset.property=row.id;}
  const value=row.type==='number'?showNumber(row.value,row.digits??3):String(row.value??''),count=row.has<row.of?' · '+row.has+' of '+row.of:'';
  if(v.text)v.text.textContent=row.sum!==undefined?showNumber(row.sum,row.digits??3)+' in all':row.varies?VARIES:row.shown??(value||'—');
  else if(input?.tagName==='SELECT'){
   const choices=[...(row.varies?[[VARIES,'*'+VARIES+'*']]:[]),...row.options];const now=row.varies?VARIES:value;if(!row.varies&&!choices.some(([x])=>String(x)===now))choices.unshift([now,now?String(row.shown??now):row.none||'—']);
   const key=JSON.stringify(choices);if(v.choices!==key){v.choices=key;input.replaceChildren(...choices.map(([x,t])=>{const o=el('option','',t);o.value=x;return o;}));}
   if(!v.dirty||force)input.value=now;
  }else if(input&&row.type!=='button'){
   if(v.list){const key=JSON.stringify(row.options);if(v.choices!==key){v.choices=key;v.list.replaceChildren(...row.options.map(([x,t])=>{const o=el('option');o.value=x;if(t&&t!==x)o.label=t;return o;}));}}
   if(!v.dirty||force){input.value=row.varies?'':value;if(document.activeElement===input&&row.type==='number')input.select?.();}input.placeholder=row.varies?'*'+VARIES+'*':row.hint||'Not given';
  }
  if(v.dot){v.dot.style.background=row.varies?'transparent':row.dot||'transparent';v.dot.hidden=row.varies||!row.dot;}
  const s=row.source,known=s&&(SOURCES[s.id]||[s.id]);source.hidden=(!s||s.id==='none')&&!count;source.textContent=(s?.text&&s.id==='mixed'?'mixed':known?.[0]||'')+count;source.disabled=!row.clear||row.fixed;source.dataset.source=s?.id||'';source.title=(s?.text||known?.[1]||'')+(row.clear&&!row.fixed?'\nPress to '+row.clear:'')+(row.varies?'\n'+row.values.slice(0,8).map(x=>x||'not set').join(', ')+(row.values.length>8?' …':''):'');
  if(row.clear&&!row.fixed)source.setAttribute('aria-label',row.label+': '+(known?.[0]||'')+'. Press to '+row.clear);else source.removeAttribute('aria-label');
  const on=kept().pinned.includes(row.id);v.pin.textContent=on?'★':'☆';v.pin.setAttribute('aria-label',(on?'Unpin ':'Pin ')+row.label);v.pin.setAttribute('aria-pressed',String(on));v.pin.title=on?'Take it off the top':'Keep it at the top';
 }

 /* ---- the whole list ---- */
 function groupView(g){
  let v=groups.get(g.id);if(v)return v;v={root:el('details','prop-group'),name:el('summary'),rows:el('div','prop-rows')};v.root.dataset.group=g.id;v.root.append(v.name,v.rows);
  v.name.addEventListener('click',()=>{setTimeout(()=>{if(!find.value.trim())keepOptions('properties',{open:{...kept().open,[g.id]:v.root.open}});},0);});groups.set(g.id,v);return v;
 }
 function draw(keep=null){
  if(gone)return;if(!subject){root.hidden=true;return;}root.hidden=false;
  const kinds=kindsOf(subject.parts);if(filter&&!kinds.some(k=>k.kind===filter))filter='';shown=filter?subject.parts.filter(p=>p.kind===filter):subject.parts;
  title.textContent=subject.title(shown);kind.hidden=kinds.length<2;only.hidden=!filter||!subject.pick;
  if(!kind.hidden){const list=[['','All '+subject.parts.length],...kinds.map(k=>[k.kind,k.kind+' ('+k.count+')'])],key=JSON.stringify(list);if(kind.dataset.key!==key){kind.dataset.key=key;kind.replaceChildren(...list.map(([x,t])=>{const o=el('option','',t);o.value=x;return o;}));}kind.value=filter;}
  let list;try{list=subject.merged?.(shown)||mergeGroups(shown.map(p=>subject.groups(p)),{any:subject.any});}catch(e){say(e.message,true);return;}
  for(const g of list)for(const r of g.rows){r.id=g.id+'/'+(r.key??r.label);r.parts=r.parts||[r];}
  rows=new Map(list.flatMap(g=>g.rows.map(r=>[r.id,r])));list=search(list,find.value);
  const pinned=kept().pinned,top=list.flatMap(g=>g.rows).filter(r=>pinned.includes(r.id));if(top.length)list=[{id:'pinned',title:'Pinned',rows:top},...list.map(g=>({...g,rows:g.rows.filter(r=>!pinned.includes(r.id))})).filter(g=>g.rows.length)];
  const wanted=new Set(),order=[];
  for(const g of list){
   const v=groupView(g);v.name.textContent=g.title;v.root.open=find.value.trim()?true:kept().open[g.id]??!g.closed;const lines=[];
   for(const row of g.rows){let x=views.get(row.id);if(x&&x.shape!==shapeOf(row)&&!(x.dirty&&document.activeElement===x.input)){x.root.remove();x=null;}if(!x){x=build(row);views.set(row.id,x);}if(x!==keep)write(x,row,false);else x.row=row;wanted.add(row.id);lines.push(x.root);}
   place(v.rows,lines);order.push(v.root);
  }
  for(const [id,x] of views)if(!wanted.has(id)){x.root.remove();views.delete(id);}
  place(body,order);if(!list.length)body.replaceChildren(el('p','prop-empty',find.value.trim()?'No property fits “'+find.value.trim()+'”':shown.length>1?'These parts have no value in common. Choose one kind above to see its values.':'No values for this part'));
 }
 /** Moves only what stands elsewhere, because a field that is moved loses the focus. */
 function place(parent,wanted){if(sameSet([...parent.children],wanted))return;for(const n of [...parent.children])if(!wanted.includes(n))n.remove();wanted.forEach((n,i)=>{if(parent.children[i]!==n)parent.insertBefore(n,parent.children[i]||null);});}
 return {root,
  /** A selection with another key starts with clean fields; the same one only gets its new values. */
  show(next){const other=next?.key!==subject?.key;if(other){flush();for(const v of views.values()){v.dirty=false;problem(v,'');}say('');}subject=next;draw();},
  refresh:()=>draw(),flush,settled:()=>queue,focus(id){const v=[...views.values()].find(x=>x.row.id===id||x.row.key===id);if(!v?.input)return false;v.root.closest('details').open=true;v.input.focus();v.root.scrollIntoView?.({block:'nearest'});return true;},
  say,destroy(){gone=true;root.remove();views.clear();groups.clear();}};
 /** A value that was typed and not left yet still counts when the selection changes. */
 function flush(){for(const v of views.values())if(v.dirty&&v.input&&v.sent===null&&!v.row.fixed&&v.input.tagName!=='SELECT')commitNow(v);}
 function commitNow(v){const row=v.row,s=subject;if(!s)return;const text=v.input.value.trim();v.dirty=false;if(!text)return;let input={value:text};if(row.type==='number'){const read=readNumber(text,{unit:row.unit==='mm'?'mm':'',min:row.min??null,max:row.max??null,above:row.above??null,integer:row.integer});if(read.error||read.empty)return;input=read;}
  if(!input.each&&!row.varies&&String(input.value)===String(row.value??''))return;queue=queue.then(()=>during(()=>setLine(row,input),row.parts.map(p=>p.at?.id||p.part),()=>s.apply(row,input))).catch(e=>status(e.message,'error'));}
}
