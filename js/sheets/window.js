// Sheets: the drawing on paper, to scale, with a title block, as PDF or to the printer. Everything is tried out on a copy;
// Done gives it to the drawing as one step that Undo takes back.
import {SetSetupCommand} from '../../core/commands/cad/index.js';
import {FIELD_NAMES,SCALES,SHARED_FIELDS,SHEET_SIZES,readScale,scaleText,sheetSize} from '../../geometry/cad/sheet.js';
import {sameSetup,cleanSetup} from '../../geometry/cad/drawing-setup.js';
import {ownWorkspaceDialog} from '../ui/workspace-overlay-lifecycle.js';
import {el} from '../ui/steel-fields.js';
import {icon} from '../ui/icons.js';
import {giveToDrawing} from './give.js';
import {drawingPicture,drawSheet} from './paper.js';
import {letterDots,paintSheet} from './screen.js';
import {writePdf} from './pdf.js';
import {addSheet,changePaper,changeSheet,changeView,copySheet,fieldValue,fittedView,hasOwnBlock,newView,nextScale,openFields,pannedView,removeSheet,resizedView,scaledView,setField,setTitleBlock,sheetNotes,sheetOf,sheetsOf,shiftSheet} from './draft.js';
import {titleBlockFrom} from './title-block-file.js';
import {openStyles} from './styles-window.js';
import {holdFocus,sheetStyle} from './window-style.js';
const plain=name=>String(name||'drawing').replace(/\.[a-z0-9]{2,9}$/i,'').replace(/[\\/:*?"<>|\u0000-\u001f]+/g,' ').trim()||'drawing',SIDES=['nw','n','ne','e','se','s','sw','w'];
const PICTURES=new Set(['copy','trash']),tidy=v=>v===null||v===undefined||v===''?'':String(Math.round(v*100)/100);
export function openSheets({cad,status=()=>{}}){
 sheetStyle();const session=cad.session||cad.cadSession,doc=session.document,picture=drawingPicture(doc);let setup=doc.setup??null,at=null,view=null,busy=false;
 if(!sheetsOf(setup).length)({setup,id:at}=addSheet(setup,picture));else at=sheetsOf(setup)[0].id;view=sheetOf(setup,at).views[0]?.id??null;const started=setup;
 const d=el('dialog'),head=el('header'),title=el('h2','Sheets'),x=el('button','×'),body=el('div'),list=el('nav'),stage=el('div'),paper=el('div'),canvas=el('canvas'),marks=el('div'),hint=el('p'),side=el('div'),foot=el('footer'),note=el('p'),file=el('input');
 d.className='sheet-window';d.setAttribute('aria-label','Sheets');body.className='sheet-body';list.className='sheet-list';list.setAttribute('aria-label','Sheets of this drawing');stage.className='sheet-stage';paper.className='sheet-paper';marks.className='sheet-marks';hint.className='sheet-hint';side.className='sheet-side';note.setAttribute('role','status');x.setAttribute('aria-label','Close');file.type='file';file.accept='.dxf';file.hidden=true;
 const button=(text,run,parent=foot,cls='')=>{const b=el('button',text);b.type='button';if(cls)b.className=cls;b.onclick=run;parent.append(b);return b;};x.type='button';
 head.append(title,x);paper.append(canvas,marks);stage.append(paper,hint);body.append(list,stage,side);foot.append(note);d.append(head,body,foot,file);
 const pdf=button('Save as PDF',()=>void make('pdf')),print=button('Print…',()=>void make('print')),done=button('Done',()=>void keep().then(ok=>ok&&close()),foot,'is-main');
 const say=(text='',bad=false)=>{note.textContent=text;note.classList.toggle('is-problem',bad);},sheet=()=>sheetOf(setup,at),shown=()=>sheet()?.views.find(v=>v.id===view)||null,patch=p=>{const v=shown();if(v)put(changeView(setup,at,v.id,p));};
 let drawing=0;const paint=()=>{if(!drawing)drawing=requestAnimationFrame(()=>{drawing=0;show();});};
 function put(next,{fields=true}={}){setup=next;paint();if(fields)panel();rows();}

 /* ---- the paper ---- */
 let px=1;
 function show(){
  const s=sheet();paper.hidden=!s;if(!s||!d.isConnected)return;const {w,h}=sheetSize(s),room=stage.getBoundingClientRect();px=Math.max(.2,Math.min((room.width-32)/w,(room.height-64)/h));const ratio=Math.min(3,globalThis.devicePixelRatio||1);
  paper.style.width=w*px+'px';paper.style.height=h*px+'px';paintSheet(canvas,{picture,setup,sheet:s,w,h,px:px*ratio});
  // The frames of the views lie over the picture; the picked one has handles.
  const keep=document.activeElement?.dataset?.view;marks.replaceChildren(...s.views.map((v,i)=>{const m=el('div');m.className='sheet-view'+(v.id===view?' is-picked':'');m.tabIndex=0;m.dataset.view=v.id;m.setAttribute('role','button');m.setAttribute('aria-label',(v.label||'View '+(i+1))+', '+scaleText(v.scale));m.setAttribute('aria-pressed',String(v.id===view));Object.assign(m.style,{left:v.x*px+'px',top:(h-v.y-v.h)*px+'px',width:v.w*px+'px',height:v.h*px+'px'});
   if(v.id===view){const tab=el('span','Move the view');tab.className='sheet-tab';tab.dataset.side='move';m.append(tab,...SIDES.map(side=>{const b=el('i');b.dataset.side=side;return b;}));}return m;}));
  if(keep)marks.querySelector(`[data-view="${keep}"]`)?.focus({preventScroll:true});
  const notes=sheetNotes(setup,s,picture);hint.textContent=!s.views.length?'':notes.length?notes.join('. '):'Drag to move the drawing in its view. Turn the wheel for another scale.';hint.classList.toggle('is-problem',notes.length>0);
 }
 const place=e=>{const r=paper.getBoundingClientRect(),{h}=sheetSize(sheet());return {x:(e.clientX-r.left)/px,y:h-(e.clientY-r.top)/px};};let pull=null;
 marks.addEventListener('pointerdown',e=>{
  const m=e.target.closest('[data-view]');if(!m||e.button)return;e.preventDefault();const id=m.dataset.view,sideOf=e.target.dataset.side||'pan';if(id!==view){view=id;panel();show();}
  pull={side:sideOf,from:place(e),view:shown(),pointer:e.pointerId};marks.setPointerCapture(e.pointerId);marks.querySelector(`[data-view="${id}"]`)?.focus({preventScroll:true});});
 marks.addEventListener('pointermove',e=>{
  if(!pull||e.pointerId!==pull.pointer)return;const p=place(e),v=pull.view,dx=p.x-pull.from.x,dy=p.y-pull.from.y,step=n=>Math.round(n);
  const next=pull.side==='pan'?pannedView(v,dx,dy,picture.mm):pull.side==='move'?{x:step(v.x+dx),y:step(v.y+dy)}:resizedView(v,pull.side,{x:step(p.x),y:step(p.y)},picture.mm);setup=changeView(setup,at,v.id,next);paint();});
 for(const n of ['pointerup','pointercancel'])marks.addEventListener(n,()=>{if(!pull)return;pull=null;panel();rows();});
 marks.addEventListener('wheel',e=>{const m=e.target.closest('[data-view]');if(!m)return;e.preventDefault();if(m.dataset.view!==view)view=m.dataset.view;const v=shown(),s=nextScale(v.scale,e.deltaY<0);if(s!==v.scale)patch(scaledView(v,s,picture.mm,place(e)));},{passive:false});
 marks.addEventListener('keydown',e=>{const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key],v=shown();if(!v)return;
  if(step){e.preventDefault();const n=e.shiftKey?10:1;patch({x:v.x+step[0]*n,y:v.y+step[1]*n});}else if(e.key==='Delete'){e.preventDefault();dropView();}else if(e.key==='Enter'||e.key===' '){e.preventDefault();view=e.target.dataset.view||view;paint();panel();}});
 function dropView(){const s=sheet(),v=shown();if(!v)return;const views=s.views.filter(o=>o.id!==v.id);view=views.at(-1)?.id??null;put(changeSheet(setup,at,{views}));}

 /* ---- the list and the values ---- */
 function rows(){
  const sheets=sheetsOf(setup);list.replaceChildren(...sheets.map((s,i)=>{const b=el('button'),name=el('b',s.name),what=el('span',`${s.size}${s.portrait?' portrait':''} · ${s.views.length?[...new Set(s.views.map(v=>scaleText(v.scale)))].join(', '):'empty'}`);b.type='button';b.append(name,what);b.setAttribute('aria-current',String(s.id===at));b.onclick=()=>{at=s.id;view=s.views[0]?.id??null;put(setup);};return b;}));
  const tools=el('div');tools.className='sheet-list-tools';list.append(tools);const i=sheets.findIndex(s=>s.id===at),small=(text,label,run,off=false)=>{const b=button(PICTURES.has(text)?'':text,run,tools);if(PICTURES.has(text))b.innerHTML=icon(text,16);b.setAttribute('aria-label',label);b.title=label;b.disabled=off;};
  small('+','New sheet',()=>{const r=addSheet(setup,picture);at=r.id;view=sheetOf(r.setup,at).views[0]?.id;put(r.setup);});small('copy','Copy this sheet',()=>{const r=copySheet(setup,at);at=r.id;view=sheetOf(r.setup,at).views[0]?.id??null;put(r.setup);},i<0);
  small('↑','Earlier',()=>put(shiftSheet(setup,at,-1)),i<1);small('↓','Later',()=>put(shiftSheet(setup,at,1)),i<0||i>=sheets.length-1);small('trash','Delete this sheet',()=>{const r=removeSheet(setup,at);at=r.id;view=at&&sheetOf(r.setup,at).views[0]?.id||null;put(r.setup);say('The sheet is gone from the list. It comes back with Undo after Done.');},i<0);
  for(const b of [pdf,print])b.disabled=busy||!sheets.length;done.disabled=busy;title.textContent='Sheets'+(sheets.length>1?' ('+sheets.length+')':'');
 }
 function panel(){
  const had=document.activeElement?.dataset?.key;side.replaceChildren();const s=sheet();if(!s){side.append(el('p','This drawing has no sheet. Add one with + in the list.'));return;}const v=shown();
  const group=name=>{const g=el('fieldset');g.append(el('legend',name));side.append(g);return g;},row=(g,label,input,key)=>{const w=el('label');w.append(el('span',label),input);input.dataset.key=key;input.setAttribute('aria-label',label);g.append(w);return input;};
  const text=(g,label,key,value,set,more={})=>{const i=el('input');i.type='text';i.autocomplete='off';i.value=value;i.placeholder='–';Object.assign(i,more);i.onchange=()=>{try{set(i.value.trim());say();}catch(e){say(e.message,true);i.value=value;}};i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();i.blur();}};return row(g,label,i,key);};
  const number=(g,label,key,value,set,lo=-1e4)=>text(g,label,key,tidy(value),t=>{const n=Number(t.replace(',','.'));if(t===''||!Number.isFinite(n)||n<lo)throw Error('Enter a number'+(lo>0?' of '+lo+' or more':'')+' for: '+label);set(n);},{inputMode:'decimal'});
  const pick=(g,label,key,options,value,set)=>{const i=el('select');for(const [o,t] of options){const p=el('option',t);p.value=o;i.append(p);}i.value=value;i.onchange=()=>set(i.value);return row(g,label,i,key);};
  const tick=(g,label,key,on,set)=>{const i=el('input');i.type='checkbox';i.checked=on;i.onchange=()=>set(i.checked);const r=row(g,label,i,key);r.parentNode.classList.add('is-tick');return r;};
  const a=group('Sheet');text(a,'Name','name',s.name,t=>put(changeSheet(setup,at,{name:t||s.name})));
  pick(a,'Paper','size',Object.entries(SHEET_SIZES).map(([k,[w,h]])=>[k,`${k} · ${w} x ${h}`]),s.size,size=>put(changePaper(setup,at,{size,portrait:s.portrait},picture)));pick(a,'Lies','portrait',[['','Landscape'],['1','Portrait']],s.portrait?'1':'',t=>put(changePaper(setup,at,{size:s.size,portrait:Boolean(t)},picture)));tick(a,'Print the colours of the drawing','color',Boolean(s.color),on=>put(changeSheet(setup,at,{color:on})));
  const b=group(s.views.length>1&&v?'View '+(s.views.indexOf(v)+1)+' of '+s.views.length:'View');
  if(v){
   const known=SCALES.includes(v.scale);pick(b,'Scale','scale',[...SCALES.map(n=>[String(n),scaleText(n)]),...(known?[]:[[String(v.scale),scaleText(v.scale)]]),['…','Another…']],String(v.scale),t=>{if(t==='…')return put(setup),other();patch(scaledView(v,Number(t),picture.mm));});
   text(b,'Name under the view','label',v.label||'',t=>patch({label:t}),{placeholder:'none'});const four=el('div');four.className='sheet-four';b.append(four);number(four,'X (mm)','x',v.x,n=>patch({x:n}));number(four,'Y (mm)','y',v.y,n=>patch({y:n}));number(four,'Width (mm)','w',v.w,n=>patch({w:n}),5);number(four,'Height (mm)','h',v.h,n=>patch({h:n}),5);
   number(b,'Turned by (degrees)','turn',v.turn||0,n=>patch({turn:n}));tick(b,'Line around the view','frame',v.hideFrame===false,on=>patch({hideFrame:on?false:undefined}));
  }
  const ways=el('div');ways.className='sheet-ways';b.append(ways);if(v)button('Fit the drawing',()=>patch(fittedView(v,picture)),ways);button('Add a view',()=>{const n=newView(setup,s,picture),k=s.views.length;if(k){n.w=Math.round(n.w/2);n.h=Math.round(n.h/2);n.x+=k%2*n.w;Object.assign(n,fittedView(n,picture));}view=n.id;put(changeSheet(setup,at,{views:[...s.views,n]}));},ways);if(v)button('Remove the view',dropView,ways);
  const t=group('Title block');for(const f of openFields(setup,s))text(t,(FIELD_NAMES[f.tag]||f.prompt||f.tag.replaceAll('_',' ').toLowerCase().replace(/^./,c=>c.toUpperCase()))+(SHARED_FIELDS.includes(f.tag)?' (all sheets)':''),'f-'+f.tag,fieldValue(setup,s,f.tag),value=>put(setField(setup,at,f.tag,value),{fields:false}));
  const mine=el('div');mine.className='sheet-ways';t.append(mine);button(hasOwnBlock(setup,s)?'Another title block…':'Use your own title block…',()=>{file.value='';file.click();},mine).title='A DXF with the title block at 1:1 in mm. Its attributes become the fields, on every sheet of this paper size';if(hasOwnBlock(setup,s))button('Use the plain one',()=>put(setTitleBlock(setup,s,null)),mine);
  const g=group('Texts');pick(g,'New texts are sized for','textscale',[['','the first view'],...SCALES.map(n=>[String(n),scaleText(n)])],setup.scale?String(setup.scale):'',t=>put({...setup,scale:t?Number(t):undefined}));const more=el('div');more.className='sheet-ways';g.append(more);button('Text and dimension styles…',()=>openStyles({cad,status,draft:{get:()=>setup,set:next=>put(next)}}).addEventListener('close',()=>back()),more);
  if(had)side.querySelector(`[data-key="${had}"]`)?.focus({preventScroll:true});
 }
 /** A scale that is not in the list. */
 function other(){const i=side.querySelector('[data-key=scale]'),t=el('input');t.type='text';t.dataset.key='scale';t.placeholder='1:30';t.setAttribute('aria-label','Scale');i.replaceWith(t);t.focus();t.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();t.blur();}};t.onblur=()=>{const n=readScale(t.value),v=shown();if(t.value.trim()&&!n)say('Enter a scale such as 1:30',true);if(n&&v)patch(scaledView(v,n,picture.mm));else panel();};}
 file.onchange=async()=>{const [f]=file.files;if(!f)return;say('Reading '+f.name+'…');
  try{const {CadDocumentSession}=await import('../ui/cad/cad-document-session.js'),s=new CadDocumentSession();s.loadDxf(new Uint8Array(await f.arrayBuffer()),f.name);const {w,h}=sheetSize(sheet()),{block,notes}=titleBlockFrom(s.document,f.name,{w,h});put(setTitleBlock(setup,sheet(),block));say([block.name+' is the title block of every '+sheet().size+' sheet now',...notes].join('. '));}
  catch(e){say(e.message,true);}};

 /* ---- giving it to the drawing ---- */
 async function keep(){
  if(sameSetup(cleanSetup(setup),cleanSetup(doc.setup)))return true;if(session.document!==doc){say('Another drawing was opened meanwhile',true);return false;}
  busy=true;rows();try{await giveToDrawing(cad,new SetSetupCommand(setup,'Change sheets'));status('Sheets are kept with the drawing · Ctrl+Z undoes it','ok');return true;}catch(e){say(e.message,true);return false;}finally{busy=false;rows();}
 }
 async function make(way){
  if(!sheetsOf(setup).length||!await keep())return;busy=true;rows();say('Making the PDF…');
  try{
   const name=plain(session.fileName||doc.source?.fileName),clean=cleanSetup(setup),bytes=await writePdf(clean.sheets.map(s=>({...sheetSize(s),name:s.name,draw:t=>drawSheet(t,picture,clean,s)})),{title:name,picture:letterDots}),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),pages=clean.sheets.length===1?'1 sheet':clean.sheets.length+' sheets';
   if(way==='pdf'){const a=el('a');a.href=url;a.download=name+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),6e4);say(`${name}.pdf saved with ${pages}. Print it at its actual size, not fitted to the page`);status(name+'.pdf saved with '+pages,'ok');}
   else{const f=el('iframe');f.className='sheet-print';f.title='Print';f.onload=()=>{try{f.contentWindow.focus();f.contentWindow.print();say('Choose "Actual size" at the printer, so that the scale holds');}catch{globalThis.open?.(url,'_blank','noopener');say('The PDF is open in a new tab. Print it at its actual size');}};document.querySelectorAll('.sheet-print').forEach(o=>o.remove());f.src=url;document.body.append(f);}
  }catch(e){say('The PDF could not be made: '+e.message,true);}finally{busy=false;rows();}
 }
 function close(){watch?.disconnect();if(d.open)d.close();}
 let asked=null;
 /** Closing without Done asks when something was arranged; asking to close once more goes back to the sheets. */
 function leave(){if(asked){for(const b of asked)b.remove();asked=null;for(const b of [pdf,print,done])b.hidden=false;return say();}if(busy||sameSetup(setup,started)||sameSetup(cleanSetup(setup),cleanSetup(doc.setup)))return close();say('Keep these sheets with the drawing?');const yes=button('Keep them',()=>void keep().then(ok=>ok&&close()),foot,'is-main');asked=[yes,button('Leave as before',close)];for(const b of [pdf,print,done])b.hidden=true;yes.focus();}
 /** Escape in the field of another scale only leaves that field. */
 const own=()=>ownWorkspaceDialog(d,why=>{if(why!=='escape')return close();if(document.activeElement?.matches?.('input[data-key=scale]'))panel();else leave();if(d.open)own();});
 x.onclick=leave;d.addEventListener('cancel',e=>{e.preventDefault();leave();});d.onclose=()=>d.remove();for(const n of ['keydown','wheel'])d.addEventListener(n,e=>e.stopPropagation());
 document.body.append(d);own();const back=holdFocus(d);d.showModal();const watch=typeof ResizeObserver==='function'?new ResizeObserver(paint):null;watch?.observe(stage);rows();panel();show();return d;
}
