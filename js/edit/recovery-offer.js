import {openNativeRecoveryDb,readRecoveryRecord} from '../../runtime/cad/native-recovery-journal.js';
import {restoreCoordinatorRecord} from '../ui/cad/native-recovery-dialog.js';
import {settleRecovery} from '../ui/recovery-marks.js';
import {mayCloseDrawing} from '../ui/unsaved-work-dialog.js';
import {drawingDirty} from '../tabs/drawing-park.js';
const when=at=>new Date(at).toLocaleString([], {dateStyle:'medium',timeStyle:'short'});
async function openDrawing(id,{cad,beginSourceIntent,status}){
 if(drawingDirty(cad)&&!await mayCloseDrawing(cad))return false;
 const current=beginSourceIntent(),db=await openNativeRecoveryDb();let row;try{row=await readRecoveryRecord(db,id);}finally{db.close();}
 if(!current()||!await restoreCoordinatorRecord(cad,row,current))return false;
 status(row.warning||'Recovered '+row.sourceName+' as it was at '+when(row.updatedAt)+'. Save it to keep it.','active');return true;
}
/** The card on the start screen: what was not saved last time, with its name and time. */
export function showRecoveryOffer(work,host){
 const {stage=document.getElementById('hifi-viewer-stage')||document.body,workspace,status}=host,make=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
 const card=make('section'),later=make('button','Not now');card.className='recovery-offer';card.setAttribute('aria-label','Unsaved work');
 card.append(make('h3','Unsaved work from last time'));
 let left=work.length;
 for(const w of work){
  const row=make('p'),open=make('button','Open');open.type='button';open.dataset.recover=w.kind;open.setAttribute('aria-label','Open '+w.name);
  row.append(make('span',(w.kind==='draw'?'Drawing ':'Model ')+w.name+', '+when(w.at)),open);card.append(row);
  open.onclick=async()=>{
   open.disabled=true;
   try{
    if(!await(w.kind==='draw'?openDrawing(w.id,host):workspace().openRecovery(w.id)))return;
    if(w.kind==='draw')settleRecovery(w.id);row.remove();if(!--left)card.remove();
   }catch(e){status('This copy cannot be opened: '+e.message,'error');}finally{open.disabled=false;}
  };
 }
 later.type='button';later.dataset.recover='later';later.title='The copies stay under File > Recover';
 later.onclick=()=>{for(const w of work)settleRecovery(w.id);card.remove();status('The copies stay under File > Recover','idle');};
 card.append(later);stage.append(card);return card;
}
