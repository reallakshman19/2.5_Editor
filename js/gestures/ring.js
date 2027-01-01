// The ring of eight commands around the place where the right button went down, and the form that changes them.
import {commands,commandsFor,command,MODES} from '../commands/index.js';
import {commandName} from '../ui/find-command.js';
import {GESTURES,gestureSettings} from '../ui/gesture-host.js';
import {ownWorkspaceDialog} from '../ui/workspace-overlay-lifecycle.js';
const CSS=`
.gesture-ring{position:fixed;z-index:80;width:0;height:0;pointer-events:none;font-size:12px}.gesture-ring[hidden]{display:none}
.gesture-ring b{position:absolute;left:-4px;top:-4px;width:8px;height:8px;border-radius:50%;background:var(--amber)}.gesture-ring span{position:absolute;transform:translate(-50%,-50%);padding:6px 10px;border:1px solid var(--steel-light);border-radius:8px;background:var(--bg-1);color:var(--text-primary);box-shadow:var(--shadow);white-space:nowrap;max-width:130px;overflow:hidden;text-overflow:ellipsis}
.gesture-ring span.is-at{background:var(--amber);border-color:var(--amber);color:#1b1200;font-weight:600}.gesture-ring span.is-empty{color:var(--text-secondary);opacity:.6}
.gesture-form{margin:auto;width:min(560px,calc(100vw - 32px));box-sizing:border-box;padding:16px 18px;border:1px solid var(--steel-light);border-radius:12px;background:var(--bg-1);color:var(--text-primary);box-shadow:var(--shadow);font-size:13px}.gesture-form::backdrop{background:rgba(0,0,0,.45)}.gesture-form h2{margin:0 0 10px;font-size:15px}.gesture-form p{margin:0 0 12px;color:var(--text-secondary);line-height:1.45}
.gesture-form>label{display:flex;align-items:center;gap:8px;margin-bottom:12px}.gesture-form div{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:12px}.gesture-form div label{display:grid;gap:3px;color:var(--text-secondary)}.gesture-form div i{align-self:center;text-align:center;color:var(--text-secondary);font-style:normal}
.gesture-form :is(select,button){height:30px;box-sizing:border-box;min-width:0;padding:2px 8px;border:1px solid var(--steel);border-radius:6px;background:var(--bg-0);color:var(--text-primary);font:inherit}.gesture-form footer{display:flex;justify-content:flex-end;gap:8px}`;
const style=()=>{if(document.getElementById('gesture-style'))return;const s=document.createElement('style');s.id='gesture-style';s.textContent=CSS;document.head.append(s);},el=(t,text)=>{const n=document.createElement(t);if(text!==undefined)n.textContent=text;return n;};
const WHERE=['Up','Up right','Right','Down right','Down','Down left','Left','Up left'];
/** What a place holds: a command of this mode, a saved macro, or nothing. */
export function held(id,mode,macros){if(!id)return null;if(id.startsWith('macro:')){const m=macros.list().find(m=>'macro:'+m.id===id);return m?{label:m.name,run:()=>macros.play(m.id)}:null;}const c=command(id);return c?.runs[mode]?{label:commandName(c,mode),run:()=>commands.run(c,mode)}:null;}
export function createGestureRing({macros}){
 style();const root=el('section');root.className='gesture-ring';root.hidden=true;root.setAttribute('aria-hidden','true');document.body.append(root);let shown='';
 return {show({x,y,mode},at){
   const slots=gestureSettings()[mode],key=mode+JSON.stringify(slots);if(shown!==key||root.hidden){shown=key;root.replaceChildren(el('b'),...slots.map((id,i)=>{const h=held(id,mode,macros),s=el('span',h?.label||'—'),a=i*Math.PI/4;s.classList.toggle('is-empty',!h);s.style.left=Math.sin(a)*(i%4===0?0:i%2?88:112)+'px';s.style.top=-Math.cos(a)*(i%2?56:78)+'px';return s;}));}
   root.hidden=false;const w=175,h=100;root.style.left=Math.max(w,Math.min(x,innerWidth-w))+'px';root.style.top=Math.max(h,Math.min(y,innerHeight-h))+'px';[...root.querySelectorAll('span')].forEach((s,i)=>s.classList.toggle('is-at',i===at));},
  hide(){root.hidden=true;},run(mode,at){const h=held(gestureSettings()[mode][at],mode,macros);if(h){commands.cancel();h.run();}},destroy(){root.remove();}};
}
export function openGestureSettings({mode,macros,changed}){
 style();const d=el('dialog'),now=gestureSettings(),on=el('input'),onLabel=el('label'),which=el('select'),whichLabel=el('label','Commands in '),grid=el('div'),foot=el('footer'),reset=el('button','First settings'),close=el('button','Close');d.className='gesture-form';d.setAttribute('aria-label','Mouse gestures');on.type='checkbox';on.checked=now.on;reset.type=close.type='button';
 which.setAttribute('aria-label','Commands in');for(const m of ['draw','model']){const o=el('option',MODES[m]);o.value=m;which.append(o);}which.value=mode;onLabel.append(on,el('span','Pull with the right button to start a command'));whichLabel.append(which);
 const fill=()=>{const m=which.value,list=[['','Nothing'],...commandsFor(m).map(c=>[c.id,commandName(c,m)]),...macros.list().map(x=>['macro:'+x.id,'Macro: '+x.name])],cells=[7,0,1,6,-1,2,5,4,3].map(i=>{if(i<0)return el('i','Press here');const l=el('label',WHERE[i]),s=el('select');s.setAttribute('aria-label',WHERE[i]);for(const [v,t] of list){const o=el('option',t);o.value=v;s.append(o);}s.value=now[m][i]||'';s.onchange=()=>{now[m][i]=s.value;changed();};l.append(s);return l;});grid.replaceChildren(...cells);grid.style.opacity=now.on?1:.5;};
 on.onchange=()=>{now.on=on.checked;changed();fill();};which.onchange=fill;reset.onclick=()=>{now[which.value]=[...GESTURES[which.value]];changed();fill();};close.onclick=()=>d.close();foot.append(reset,close);
 d.append(el('h2','Mouse gestures'),el('p','Hold the right button, pull in a direction and let go. Let go in the middle to call it off. The middle button moves the view. Without gestures the right button moves it too.'),onLabel,whichLabel,grid,foot);d.addEventListener('keydown',e=>e.stopPropagation());d.onclose=()=>d.remove();fill();document.body.append(d);ownWorkspaceDialog(d);d.showModal();
}
