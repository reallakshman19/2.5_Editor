// Help while a command is typed in the macro terminal: the commands that fit, their options, and what comes next.
import {complete} from './words.js';
import {listMacroCommands} from '../../macro/macro-engine.js';
const CSS=`.macro-help{position:fixed;z-index:200;min-width:260px;max-width:min(680px,calc(100vw - 16px));max-height:260px;overflow:auto;border:1px solid var(--steel-light);border-radius:8px;background:var(--bg-1);color:var(--text-primary);box-shadow:var(--shadow);font:12px/1.4 ui-monospace,monospace}.macro-help[hidden]{display:none}
.macro-help p{margin:0;padding:6px 10px;color:var(--text-secondary);border-bottom:1px solid var(--line)}.macro-help p b{color:var(--text-primary);background:var(--bg-3);border-radius:3px;padding:0 3px}.macro-help div{display:flex;justify-content:space-between;gap:18px;padding:4px 10px;cursor:pointer}.macro-help div[aria-selected=true]{background:var(--bg-3)}.macro-help small{color:var(--text-secondary);font-family:inherit}`;
export function attachCompletion(input,{mode,resolver=()=>null}){
 if(!document.getElementById('macro-help-style')){const s=document.createElement('style');s.id='macro-help-style';s.textContent=CSS;document.head.append(s);}
 const box=document.createElement('section');box.className='macro-help';box.id='macro-help';box.hidden=true;box.setAttribute('role','listbox');document.body.append(box);input.setAttribute('role','combobox');input.setAttribute('aria-controls','macro-help');let now={items:[]},at=-1,values={},asked=false;const names=listMacroCommands();
 /** Sizes, schedules and classes of the catalogue, once it is there. */
 const catalogue=()=>{const lib=resolver()?.library;if(asked||!lib)return;asked=true;void Promise.all(['PIPE','FLANGE'].map(f=>lib.loadFamily(f))).then(()=>{const u=(f,k)=>[...new Set((lib.rows(f)||[]).map(k).filter(Boolean).map(String))].sort((a,b)=>Number(a)-Number(b));values={SIZE:u('PIPE',r=>String(r.size).replace(/^DN\s*/i,'')),SCHEDULE:u('PIPE',r=>r.schedule),CLASS:u('FLANGE',r=>String(r.rating).replace(/\D/g,''))};values.BRANCH=values.SIZE;}).catch(()=>{asked=false;});};
 const close=()=>{box.hidden=true;at=-1;input.setAttribute('aria-expanded','false');};
 function show(){
  const text=input.value.slice(0,input.selectionStart??input.value.length);now=complete(text,{mode:mode(),names,values});at=-1;if(!now.items.length&&!now.usage)return close();const parts=[];
  if(now.usage){const p=document.createElement('p');(now.usage.match(/<[^>]*>|\S+/g)||[]).forEach((w,i)=>{const b=document.createElement(i===now.at?'b':'span');b.textContent=w;p.append(b,' ');});parts.push(p);}
  parts.push(...now.items.map((it,i)=>{const r=document.createElement('div'),s=document.createElement('small');r.setAttribute('role','option');r.textContent=it.label;s.textContent=it.hint||'';r.append(s);r.onpointerdown=e=>{e.preventDefault();take(i);};return r;}));box.replaceChildren(...parts);box.hidden=false;input.setAttribute('aria-expanded','true');mark();
  const r=input.getBoundingClientRect(),h=box.offsetHeight;box.style.left=Math.max(8,Math.min(r.left,innerWidth-box.offsetWidth-8))+'px';box.style.top=(r.top-h-6>4?r.top-h-6:r.bottom+6)+'px';
 }
 const mark=()=>[...box.querySelectorAll('div')].forEach((r,i)=>{r.setAttribute('aria-selected',String(i===at));if(i===at)r.scrollIntoView({block:'nearest'});});
 function take(i){const it=now.items[i];if(!it)return;const end=input.selectionStart??input.value.length,left=input.value.slice(0,now.from)+it.text;input.value=left+input.value.slice(end);input.setSelectionRange(left.length,left.length);input.focus();show();}
 // The arrows choose here only after something was typed; in an empty line they still go through the history.
 const keys=e=>{if(box.hidden||e.isComposing)return;const own=()=>{e.preventDefault();e.stopImmediatePropagation();};if(e.key==='Tab'&&now.items.length){own();take(Math.max(0,at));}else if((e.key==='ArrowDown'||e.key==='ArrowUp')&&now.items.length){own();at=(at+(e.key==='ArrowDown'?1:at<0?0:-1)+now.items.length)%now.items.length;mark();}else if(e.key==='Escape'){own();close();}else if(e.key==='Enter'){if(at>=0){own();take(at);}else close();}};
 const listeners=[['input',()=>{catalogue();show();}],['click',()=>{if(input.value)show();}],['blur',close],['focus',catalogue]];for(const [n,f] of listeners)input.addEventListener(n,f);input.addEventListener('keydown',keys,true);
 return {destroy(){for(const [n,f] of listeners)input.removeEventListener(n,f);input.removeEventListener('keydown',keys,true);box.remove();}};
}
