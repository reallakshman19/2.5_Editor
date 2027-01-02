// The switch between DN and NPS for the pipe sizes that the editor writes, with the settings that keep it.
import {showSizesIn,sizeUnit,unitOfPolicy,watchSizeUnit} from '../../core/engineering/nominal-size.js';
/** Starts with the kept unit and keeps every later choice. @returns {Function} stops */
export function keepSizeUnit(settings){
 const read=()=>showSizesIn(unitOfPolicy(settings.get()));read();
 const off=[settings.subscribe(read),watchSizeUnit(unit=>{if(unitOfPolicy(settings.get())!==unit)settings.update({pipeSizeInches:unit==='NPS'?1:0});})];
 return ()=>{for(const stop of off)stop();};
}
/** One row in a display menu. Every menu that has it shows the same choice. */
export function addSizeSwitch(menu,{after=null}={}){
 if(!menu||menu.querySelector('[data-size-unit]'))return;
 const label=document.createElement('label'),input=document.createElement('input');label.className='hifi-toggle hifi-model-only';label.dataset.sizeUnit='';
 label.title='Labels, the texts of a DXF and the buying list name a pipe NPS 6 instead of DN 150. The tools keep asking for DN.';
 input.type='checkbox';input.checked=sizeUnit()==='NPS';input.onchange=()=>showSizesIn(input.checked?'NPS':'DN');label.append(input,'Pipe sizes in inches (NPS)');
 if(after)after.after(label);else menu.append(label);menu.addEventListener('beforetoggle',()=>{input.checked=sizeUnit()==='NPS';});
}
