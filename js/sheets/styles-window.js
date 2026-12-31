// Text and dimension styles: their height on paper, their font and the ends of a dimension line. Which of them new
// objects take, and giving one to what is picked.
import {BUILT_IN,DEFAULT_TEXT,cleanSetup,dimStyles,sameSetup,textStyles} from '../../geometry/cad/drawing-setup.js';
import {annotationScale,scaleText} from '../../geometry/cad/sheet.js';
import {ownWorkspaceDialog} from '../ui/workspace-overlay-lifecycle.js';
import {el} from '../ui/steel-fields.js';
import {giveToDrawing} from './give.js';
import {applyStyle,checkStyles,styleCommand,usersOf} from './style-plan.js';
import {holdFocus,sheetStyle} from './window-style.js';
const FONTS=['Arial','Arial Narrow','Calibri','Courier New','Segoe UI','Tahoma','Times New Roman','Verdana'];
/** `draft` {get, set} lets the sheets window keep the styles with its own changes instead of giving them to the drawing. */
export function openStyles({cad,status=()=>{},draft=null}){
 sheetStyle();const session=cad.session||cad.cadSession,doc=session.document,start=draft?draft.get():doc.setup??null,from={setup:start,tables:doc.tables};
 const rows={text:textStyles(from).map(s=>({...s,was:s.name})),dim:dimStyles(from).map(s=>({...s,was:s.name}))},current={text:start?.currentText||'',dim:start?.currentDim||''};
 const d=el('dialog'),head=el('header'),x=el('button','×'),body=el('div'),foot=el('footer'),note=el('p'),done=el('button','Done');d.className='sheet-window is-styles';d.setAttribute('aria-label','Text and dimension styles');body.className='style-body';note.setAttribute('role','status');x.type=done.type='button';x.setAttribute('aria-label','Close');done.className='is-main';
 head.append(el('h2','Text and dimension styles'),x);foot.append(note,done);d.append(head,body,foot);const say=(t='',bad=false)=>{note.textContent=t;note.classList.toggle('is-problem',bad);};
 const picked=()=>session.selectionManager.getIds().map(id=>session.getEntity(id)).filter(e=>e&&!e.state?.deleted);
 function table(kind){
  const list=rows[kind],dim=kind==='dim',part=el('section'),t=el('table'),tr=el('tr'),b=el('tbody');part.append(el('h3',dim?'Dimensions':'Texts and leaders'),t);const h=el('thead');h.append(tr);t.append(h,b);
  for(const c of dim?['New ones','Name','Height (mm)','Text style','Ends','Decimals','']:['New ones','Name','Height (mm)','Font','Width','']){const th=el('th',c);th.scope='col';tr.append(th);}
  const cell=(row,node,label)=>{const td=el('td');node.setAttribute('aria-label',label);td.append(node);row.append(td);return node;},input=(row,label,value,set,mode='text')=>{const i=el('input');i.type='text';i.inputMode=mode;i.value=value??'';i.placeholder='–';i.oninput=()=>set(mode==='text'?i.value:i.value.trim()===''?null:Number(i.value.replace(',','.')));return cell(row,i,label);},choose=(row,label,options,value,set)=>{const i=el('select');for(const [v,n] of options){const o=el('option',n);o.value=v;i.append(o);}i.value=value;i.onchange=()=>set(i.value);return cell(row,i,label);};
  const radio=(row,name,label)=>{const i=el('input');i.type='radio';i.name='style-new-'+kind;i.checked=current[kind]===name;i.onchange=()=>{current[kind]=name;};return cell(row,i,label);};
  const none=el('tr');radio(none,'','New ones without a style');const words=el('td','No style: '+DEFAULT_TEXT+' mm, the look of earlier versions');words.colSpan=dim?6:5;none.append(words);b.append(none);
  list.forEach((s,i)=>{const row=el('tr'),r=radio(row,s.name,'New ones take '+s.name);b.append(row);
   input(row,'Name',s.name,v=>{const on=current[kind]===s.name;s.name=v.trim();if(on)current[kind]=s.name;r.onchange=()=>{current[kind]=s.name;};});input(row,'Height in mm',s.height,v=>{s.height=v;},'decimal');
   if(dim){choose(row,'Text style',rows.text.map(q=>[q.name,q.name]),s.textStyle,v=>{s.textStyle=v;});choose(row,'Ends',[['tick','Ticks'],['arrow','Arrows']],s.ends,v=>{s.ends=v;});choose(row,'Decimals',[['','as needed'],...[0,1,2,3].map(n=>[String(n),String(n)])],s.decimals==null?'':String(s.decimals),v=>{s.decimals=v===''?null:Number(v);});}
   else{choose(row,'Font',[...new Set([...FONTS,s.font])].map(f=>[f,f]),s.font,v=>{s.font=v;});input(row,'Width of the letters',s.width,v=>{s.width=v;},'decimal');}
   const gone=el('button','×');gone.type='button';gone.title='Delete this style';gone.onclick=()=>{const n=s.was?usersOf(doc,kind,s.was).length:0;if(n)return say((n===1?'One object uses ':n+' objects use ')+s.name+'. Give them another style first',true);if(list.length===1)return say('One style stays, so that new ones can take it',true);if(current[kind]===s.name)current[kind]='';list.splice(i,1);draw();};cell(row,gone,'Delete '+s.name);});
  const ways=el('div');ways.className='sheet-ways';part.append(ways);const add=el('button','Add a style');add.type='button';ways.append(add);add.onclick=()=>{let n=1;const stem=dim?'Dimension ':'Text ';while(list.some(s=>s.name.toUpperCase()===(stem+n).toUpperCase()))n++;list.push({...BUILT_IN[dim?'dimStyles':'textStyles'][1],...(dim?{textStyle:rows.text[0].name}:{}),name:stem+n,was:null});draw();body.querySelectorAll('section')[dim?1:0].querySelector('tbody tr:last-child input[type=text]')?.select();};
  const some=picked().filter(e=>dim?e.type==='DIMENSION':['TEXT','MTEXT'].includes(e.type));
  if(some.length&&!draft){const give=el('button',`Give to ${some.length===1?'the picked one':'the '+some.length+' picked ones'}`),which=el('select');give.type='button';which.setAttribute('aria-label','Style to give');for(const s of list){const o=el('option',s.name);o.value=s.name;which.append(o);}ways.append(which,give);give.onclick=()=>void save(kind,which.value);}
  return part;
 }
 const draw=()=>{say();body.replaceChildren(table('text'),table('dim'),sized());};
 function sized(){const p=el('p'),s=annotationScale({setup:start});p.className='style-note';p.textContent=s?`New texts are sized for ${scaleText(s)}, the scale of the sheet. Texts that use a style follow when its height changes.`:'Without a sheet, new texts are sized for the scale at which the drawing fits an A3 sheet. Texts that use a style follow when its height changes.';return p;}
 const record=()=>{checkStyles(rows.text,'text');checkStyles(rows.dim,'dim');const strip=({was,...s})=>s;for(const s of rows.dim){const t=rows.text.find(q=>q.name===s.textStyle)||rows.text.find(q=>q.was===s.textStyle);s.textStyle=t?t.name:rows.text[0].name;}return {...(start||{}),textStyles:rows.text.map(strip),dimStyles:rows.dim.map(strip),currentText:current.text||undefined,currentDim:current.dim||undefined};};
 const names=()=>Object.fromEntries(['text','dim'].map(k=>[k,Object.fromEntries(rows[k].filter(r=>r.was).map(r=>[r.name,r.was]))]));let busy=false;
 async function save(kind=null,name=null){
  if(busy)return;try{
   const setup=record(),same=sameSetup(cleanSetup(setup),cleanSetup(start));if(draft){if(!same){const moved=styleCommand(doc,setup,names());if(moved.commands)throw Error('Objects of the drawing use these styles. Press Done in Sheets first, then change the styles there or from the settings');draft.set(setup);}return d.close();}
   if(session.document!==doc)throw Error('Another drawing was opened meanwhile');busy=done.disabled=true;
   if(!same)await giveToDrawing(cad,styleCommand(doc,setup,names()));
   if(kind){const c=applyStyle(session.document,session.renderModel?.bounds,kind,name,picked());if(c)await giveToDrawing(cad,c);}
   if(!same||kind)status((kind?name+' given to what is picked':'Styles changed')+' · Ctrl+Z undoes it','ok');d.close();
  }catch(e){say(e.message,true);}finally{busy=done.disabled=false;}
 }
 done.onclick=()=>void save();x.onclick=()=>d.close();d.onclose=()=>d.remove();for(const n of ['keydown','wheel'])d.addEventListener(n,e=>e.stopPropagation());draw();document.body.append(d);ownWorkspaceDialog(d,()=>d.close());holdFocus(d);d.showModal();return d;
}
