import {readablePart} from '../../formats/dxf/readable-part.js';
import {readablePcf} from '../../formats/pcf/pcf-problem.js';
import {ownWorkspaceDialog} from '../ui/workspace-overlay-lifecycle.js';
/** "rack.dxf" becomes "rack (readable part).dxf", so that a save never writes over the damaged file. */
export const copyName=name=>String(name).replace(/(\.[^.]*)?$/,(ext='')=>' (readable part)'+ext).trim();
/** What is left of the file: {input,objects} or null. */
export function rescue(readable){
 const part=readable?.kind==='dxf'?readablePart(readable.document):readable?.kind==='pcf'?readablePcf(readable.text):null;
 return part&&{input:part.bytes??part.text,objects:part.objects};
}
/** Says why a file was not opened and, where a part of it can be read, offers that part as a copy. */
export function openDamagedFileDialog({error,name,open}){
 const part=rescue(error.readable),make=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
 const dialog=make('dialog'),row=make('div'),close=make('button','Close');row.className='unsaved-work-actions';
 dialog.className='engineering-dialog engineering-dialog--compact damaged-file-dialog';dialog.setAttribute('aria-label','File not opened');
 const words=error.message;dialog.append(make('h3',name+' was not opened'),make('p',words[0].toUpperCase()+words.slice(1)));
 if(part){
  dialog.append(make('p',`${part.objects} ${part.objects===1?'object':'objects'} at the start of the file can still be read. What came after is lost.`));
  const copy=make('button','Open them as a new copy');copy.type='button';copy.dataset.answer='copy';copy.onclick=()=>{dialog.close();void Promise.resolve(open(part.input,copyName(name))).catch(()=>{});};row.append(copy);
 }
 close.type='button';close.dataset.answer='close';close.onclick=()=>dialog.close();row.append(close);dialog.append(row);
 document.body.append(dialog);ownWorkspaceDialog(dialog);dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();row.firstElementChild.focus();return dialog;
}
