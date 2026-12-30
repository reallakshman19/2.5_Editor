// The 255 colours of a drawing and any true colour, for the colour field of the grid.
import {DXF_ACI_RGB,rgbToHex} from '../../formats/dxf/render/dxf-style-resolver.js';
/** Opens beside the field. `choose` gets "17" for an index or "true:16711680" for a true colour. */
export function openPalette(field,choose){
 document.querySelector('.prop-palette')?.remove();const root=document.createElement('div'),box=document.createElement('div'),label=document.createElement('label'),own=document.createElement('input'),r=field.getBoundingClientRect();
 root.className='prop-palette';root.dataset.geometryControls='true';root.setAttribute('role','dialog');root.setAttribute('aria-label','More colours');
 const close=()=>{root.remove();document.removeEventListener('pointerdown',outside,true);if(field.isConnected)field.focus();},outside=e=>{if(!root.contains(e.target))close();};
 for(let i=1;i<256;i++){const b=document.createElement('button');b.type='button';b.style.background=rgbToHex(DXF_ACI_RGB[i]);b.title='Colour '+i;b.setAttribute('aria-label','Colour '+i);b.onclick=()=>{close();choose(String(i));};box.append(b);}
 own.type='color';own.setAttribute('aria-label','True colour');own.onchange=()=>{const v=parseInt(own.value.slice(1),16);close();choose('true:'+v);};label.append('True colour',own);root.append(box,label);document.body.append(root);
 const w=root.offsetWidth,h=root.offsetHeight;root.style.left=Math.max(8,Math.min(innerWidth-w-8,r.right-w))+'px';root.style.top=Math.max(8,Math.min(innerHeight-h-8,r.bottom+4))+'px';
 root.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();close();}};document.addEventListener('pointerdown',outside,true);box.firstChild.focus();
}
