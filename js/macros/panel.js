// Recording, saving and running macros on the screen: the bar while a macro is recorded, the form that saves it with the
// values it should ask for, the questions before it runs, and the list of saved ones.
import {createRecorder} from './recorder.js';
import {askFor,fill,fromClick,openValues,questions,repeatSteps} from './template.js';
import {attachCompletion} from './completion.js';
import {ownWorkspaceDialog} from '../ui/workspace-overlay-lifecycle.js';
import {keyText} from '../ui/key-names.js';
import {keepOptions,lastOptions} from '../ui/last-options.js';
import {cadPointerNdc} from '../renderer/cad-entity-pick.js';
import {onKey} from '../commands/keys.js';
import {tidyKey} from '../ui/macro-host.js';
const CSS=`
.macro-bar{position:absolute;z-index:64;left:50%;bottom:14px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;max-width:calc(100% - 24px);box-sizing:border-box;padding:6px 8px 6px 12px;border:1px solid var(--steel-light);border-radius:9px;background:var(--bg-1);color:var(--text-primary);box-shadow:var(--shadow);font-size:13px}
.macro-bar i{width:10px;height:10px;border-radius:50%;background:#e5484d;flex:none}.macro-bar span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.macro-bar input{width:120px}.macro-bar :is(button,input),.macro-form :is(button,input,select){height:30px;box-sizing:border-box;padding:2px 10px;border:1px solid var(--steel);border-radius:6px;background:var(--bg-0);color:var(--text-primary);font:inherit}
.macro-bar button,.macro-form button{cursor:pointer;white-space:nowrap}.macro-form button.is-main,.macro-bar button.is-main{border-color:var(--amber);font-weight:600}
.macro-form{margin:auto;width:min(600px,calc(100vw - 32px));max-height:min(86vh,760px);box-sizing:border-box;padding:16px 18px;border:1px solid var(--steel-light);border-radius:12px;background:var(--bg-1);color:var(--text-primary);box-shadow:var(--shadow);font-size:13px;overflow:auto}.macro-form::backdrop{background:rgba(0,0,0,.45)}
.macro-form h2{margin:0 0 12px;font-size:15px}.macro-form p{margin:0 0 10px;color:var(--text-secondary);line-height:1.45}.macro-form .is-problem{color:var(--red-err)}
.macro-form label.macro-line{display:grid;grid-template-columns:150px minmax(0,1fr);align-items:center;gap:10px;margin-bottom:8px}.macro-form label.macro-tick{display:flex;align-items:center;gap:8px;margin-bottom:8px}.macro-form input[type=checkbox]{width:16px;height:16px;padding:0;flex:none}
.macro-form textarea{width:100%;box-sizing:border-box;min-height:120px;padding:8px;border:1px solid var(--steel);border-radius:6px;background:var(--bg-0);color:var(--text-primary);font:12px/1.5 ui-monospace,monospace;resize:vertical}
.macro-form footer{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}.macro-form table{width:100%;border-collapse:collapse;margin-bottom:10px}.macro-form td{padding:4px 6px 4px 0;vertical-align:middle}.macro-form td:last-child{text-align:right;white-space:nowrap}.macro-form td input:not([type]){width:100%}.macro-form td button+button{margin-left:6px}
.macro-form ::placeholder,.macro-bar ::placeholder{color:var(--text-secondary);opacity:1}.macro-form fieldset{margin:0 0 10px;padding:0;border:0}.macro-form legend{padding:0 0 6px;font-weight:600}`;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;},button=(text,run,cls)=>{const b=el('button',text,cls);b.type='button';b.onclick=run;return b;};
const line=(text,input)=>{const l=el('label',undefined,'macro-line');input.setAttribute('aria-label',text);l.append(el('span',text),input);return l;},field=(value='')=>{const i=el('input');i.value=value;i.autocomplete='off';i.spellcheck=false;return i;};
const kept=()=>lastOptions('macros',{keys:{},buttons:[],answers:{}}),plural=(n,w)=>n+' '+w+(n===1?'':'s');
export function createMacroTools({shell,terminal,mode,host,changed=()=>{},reserved=()=>null}){
 if(!document.getElementById('macro-tools-style')){const s=el('style',CSS);s.id='macro-tools-style';document.head.append(s);}
 const status=(t,tone='ok')=>shell.setViewerStatus(t,tone),drawing=()=>shell.drawing(),components=()=>shell.getComponents().concat(shell.getRouteEngine()?.getDerivedComponents()||[]);
 const recorder=createRecorder({engine:shell.getRouteEngine,cad:drawing,terminal,components,changed:()=>draw()});let bar=null,busy=false;
 const input=document.getElementById('macro-input'),help=input&&attachCompletion(input,{mode:()=>mode()==='draw'?'d':'m',resolver:()=>shell.getCatalogueResolver?.()});
 function openBar(...parts){bar?.remove();bar=el('section',undefined,'macro-bar');bar.dataset.geometryControls='true';bar.setAttribute('role','status');for(const e of ['pointerdown','pointerup','click','dblclick','wheel','contextmenu'])bar.addEventListener(e,ev=>ev.stopPropagation());bar.append(...parts);host().append(bar);return bar;}
 const closeBar=()=>{bar?.remove();bar=null;};
 function dialog(title,build){
  const d=el('dialog',undefined,'macro-form'),problem=el('p',undefined,'is-problem');problem.setAttribute('role','alert');problem.hidden=true;d.setAttribute('aria-label',title);d.append(el('h2',title));const say=t=>{problem.textContent=t||'';problem.hidden=!t;};build(d,say);d.querySelector('footer').before(problem);
  d.addEventListener('keydown',e=>e.stopPropagation());d.onclose=()=>d.remove();document.body.append(d);ownWorkspaceDialog(d);d.showModal();return d;
 }
 /* ---- recording ---- */
 function draw(){
  document.querySelector('[data-macro-do=record]')?.classList.toggle('is-on',recorder.on);if(!recorder.on)return;const n=recorder.steps,last=recorder.script().split('\n').at(-1);
  const text='Recording: '+plural(n,'step')+(last?' · '+last:'');if(bar?.dataset.kind==='record'){bar.querySelector('span').textContent=text;bar.querySelector('span').title=last||'';return;}
  openBar(el('i'),el('span',text),button('Stop and save',stop,'is-main'),button('Discard',()=>{recorder.stop();closeBar();status('Nothing was saved','idle');}));bar.dataset.kind='record';
 }
 function start(){if(!['draw','model'].includes(mode()))return status('Macros are recorded in 2D Draw and Smart 2D Model','active');recorder.start();status('Recording. What you do now becomes a macro','active');}
 function stop(){const missing=recorder.missing,script=recorder.stop();closeBar();if(!script.split('\n').some(l=>l.trim()&&!l.startsWith(';')))return status(missing.length?'Nothing could be recorded: '+missing[0]:'Nothing was recorded','active');edit({name:'',script},missing);}
 const toggle=()=>{if(recorder.on)stop();else start();return true;};

 /* ---- saving ---- */
 /** The form for a new or a saved macro. */
 function edit(entry,missing=[]){
  dialog(entry.id?'Macro '+entry.name:'Save macro',(d,say)=>{
   const name=field(entry.name),key=field(keyText(kept().keys[entry.id])),chip=el('input'),area=el('textarea'),asks=el('fieldset'),where=el('input'),turns=field('1'),dx=field('0'),dy=field('0'),askTurns=el('input'),rows=new Map();let plain=entry.script;name.required=true;key.readOnly=true;key.placeholder='Press Ctrl or Alt with a key';chip.type=where.type=askTurns.type='checkbox';chip.checked=entry.id?kept().buttons.includes(entry.id):true;area.value=plain;area.setAttribute('aria-label','Steps');area.spellcheck=false;
   key.onkeydown=e=>{if(e.key==='Tab'||e.key==='Escape'&&!key.dataset.key)return;e.preventDefault();e.stopPropagation();if(['Backspace','Delete','Escape'].includes(e.key)){key.dataset.key='';key.value='';return say('');}const k=tidyKey(e);if(!k)return;const taken=reserved(k,entry.id);if(taken)return say(keyText(k)+' is used for '+taken);key.dataset.key=k;key.value=keyText(k);say('');};key.dataset.key=kept().keys[entry.id]||'';
   const tick=(box,text)=>{const l=el('label',undefined,'macro-tick');l.append(box,el('span',text));return l;};
   const build=()=>{let text=plain;const asked={};for(const [id,r] of rows)if(r.box.checked)asked[id]=r.name.value.trim()||r.label;text=askFor(text,asked);if(where.checked)text=fromClick(text,'Start point').script;const n=Number(turns.value),by=[dx,dy].map(i=>Number(i.value.replace(',','.'))||0);far.hidden=!(n>1);if(n>1&&Number.isInteger(n))text=repeatSteps(text,n,...by,askTurns.checked?'How many times':'');area.value=text;};
   const list=()=>{rows.clear();asks.replaceChildren(el('legend','Ask for these when it runs'));const open=openValues(plain);if(!open.length&&/\{/.test(plain))asks.append(el('p','The values in { } are asked for.'));const t=el('table');for(const o of open.slice(0,40)){const tr=el('tr'),box=el('input'),label=field(o.label),a=el('td'),b=el('td'),c=el('td',o.text+(o.count>1?' · '+o.count+' times':''));box.type='checkbox';box.setAttribute('aria-label','Ask for '+o.label);label.setAttribute('aria-label','Question for '+o.label);a.append(box);b.append(label);tr.append(a,b,c);t.append(tr);rows.set(o.id,{box,name:label,label:o.label});box.onchange=label.onchange=build;}asks.append(t);};
   list();const anywhere=tick(where,'Ask for the start point, and keep all other places relative to it');anywhere.hidden=!/-?\d,-?\d/.test(plain)||/:point\}/.test(plain);const far=el('div'),many=line('Run the steps',turns);turns.inputMode=dx.inputMode=dy.inputMode='decimal';many.append(el('span','times'));many.style.gridTemplateColumns='150px 90px 1fr';far.hidden=true;far.append(line('Each time further by X',dx),line('and by Y',dy),tick(askTurns,'Ask how many times when it runs'));for(const i of [where,turns,dx,dy,askTurns])i.onchange=build;for(const i of [turns,dx,dy])i.oninput=build;area.oninput=()=>{plain=area.value;where.checked=false;turns.value='1';far.hidden=true;list();anywhere.hidden=!/-?\d,-?\d/.test(plain)||/:point\}/.test(plain);};
   d.append(line('Name',name),line('Shortcut',key),tick(chip,'Show a button above the macro terminal'),asks,anywhere,many,far,el('p','A length that is asked for moves the end of its line. Places that come later keep the position that was recorded.'));
   if(missing.length)d.append(el('p','Not in this macro: '+[...new Set(missing)].join('; ')+'.','is-problem'));const more=el('details');more.open=Boolean(entry.id);more.append(el('summary','Steps ('+plain.split('\n').filter(l=>l.trim()&&!l.startsWith(';')).length+')'),area);d.append(more);
   const save=run=>{try{if(!name.value.trim())throw Error('Give it a name');questions(area.value);}catch(e){return say(e.message);}
    const same=terminal().getScriptLibrary().find(x=>x.name.toLowerCase()===name.value.trim().toLowerCase()&&x.id!==entry.id);if(same)return say('There is already a macro with this name');
    const saved=terminal().saveScript({...(entry.id?{id:entry.id,createdAt:entry.createdAt,tags:entry.tags}:{tags:[mode()==='draw'?'2d-draw':'smart-2d']}),name:name.value.trim(),script:area.value}),k=kept(),keys={...k.keys};if(key.dataset.key)keys[saved.id]=key.dataset.key;else delete keys[saved.id];
    keepOptions('macros',{keys,buttons:[...k.buttons.filter(x=>x!==saved.id),...(chip.checked?[saved.id]:[])]});changed();d.close();status('Macro “'+saved.name+'” saved'+(key.dataset.key?' · '+keyText(key.dataset.key):''));if(run)void play(saved.id);};
   const foot=el('footer');foot.append(button('Cancel',()=>d.close()),button('Save and run',()=>save(true)),button('Save',()=>save(false),'is-main'));d.append(foot);setTimeout(()=>name.focus(),0);
  });
 }
 /* ---- running ---- */
 const selected=()=>mode()==='draw'?drawing().session.selectionManager?.getIds?.()||[]:(shell.getSharedSelection?.()||[]).filter(Boolean);
 /** The values that a macro asks for, with the last answers in the fields. Null when it is called off. */
 const askValues=(entry,list)=>new Promise(done=>{let result=null;const last=kept().answers[entry.id]||{},d=dialog(entry.name,(d,say)=>{const fields=list.map(q=>{const i=field(last[q.name]??q.first),l=line(q.name,i);if(last[q.name]!==undefined&&last[q.name]!==q.first)l.title='Last time '+last[q.name]+'; recorded with '+q.first;d.append(l);i.onfocus=()=>i.select();return [q.name,i];});
   const go=()=>{const empty=fields.find(([,i])=>!i.value.trim());if(empty){say('Enter “'+empty[0]+'”');return empty[1].focus();}result=Object.fromEntries(fields.map(([n,i])=>[n,i.value.trim()]));d.close();};d.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'){e.preventDefault();go();}});
   const foot=el('footer');foot.append(button('Cancel',()=>d.close()),button('Run',go,'is-main'));d.append(foot);setTimeout(()=>fields[0][1].focus(),0);});d.addEventListener('close',()=>done(result));});
 /** One point: a click with the snaps of the view, or typed. */
 function askPoint(name){
  return new Promise(done=>{
   let open=true;const typed=field(),off=[];typed.placeholder='or x,y,z';typed.setAttribute('aria-label',name);const finish=p=>{if(!open)return;open=false;for(const f of off)f();closeBar();done(p);};
   typed.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape')finish(null);if(e.key!=='Enter')return;const v=typed.value.split(',').map(x=>Number(x.trim()||NaN));if(v.length>1&&v.length<4&&v.every(Number.isFinite))finish({x:v[0],y:v[1],z:v[2]||0});else typed.setAttribute('aria-invalid','true');};
   const cancel=()=>finish(null);
   if(mode()==='draw'){
    const cad=drawing(),canvas=shell.renderer._renderer.domElement,box=canvas.parentElement;let down=null;cad.retireCommand?.();
    const at=e=>{const n=cadPointerNdc(e,shell.renderer,box),raw=n&&shell.renderer.pickPlane?.(n.x,n.y,0);if(!raw)return null;const s=cad.snapController?.shouldResolvePoint?.(e.shiftKey)??cad.snapController?.isSnapEnabled?.();return (s&&cad.snapController.resolveSnap(raw,null,{shiftKey:e.shiftKey})?.point)||raw;};
    const press=e=>{if(e.button===0&&e.target===canvas){down={x:e.clientX,y:e.clientY};e.stopImmediatePropagation();}},release=e=>{if(e.button===0&&down)e.stopImmediatePropagation();},click=e=>{if(!down||e.target!==canvas)return;e.preventDefault();e.stopImmediatePropagation();const far=Math.hypot(e.clientX-down.x,e.clientY-down.y)>5;down=null;const p=!far&&at(e);if(p)finish({x:p.x,y:p.y,z:p.z||0});};
    for(const [n,f] of [['pointerdown',press],['pointerup',release],['click',click]]){window.addEventListener(n,f,true);off.push(()=>window.removeEventListener(n,f,true));}
    off.push(onKey(e=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();finish(null);}}));
   }else{
    const hud=shell.getHudApi();let got=null;off.push(()=>{if(hud.getState().pathOwner===owner)hud.cancel();});
    const owner={tool:'macro-point',cursor:()=>({prompt:'Point for the macro'}),points:()=>1,level:()=>0,next:()=>[],update(){},async commit(list){got=list[0];setTimeout(()=>finish({x:got.x,y:got.y,z:got.z||0}),0);return true;},closed(){if(!got)finish(null);}};hud.showPathMode(owner);
   }
   openBar(el('span','Click “'+name+'” in the view'),typed,button('Cancel',cancel));
  });
 }
 const askParts=name=>{const now=selected();if(now.length)return Promise.resolve(now);return new Promise(done=>{const text=el('span','Pick “'+name+'” in the view'),use=button('Use them',()=>finish(selected()),'is-main');let timer=0;const finish=v=>{clearInterval(timer);off();closeBar();done(v?.length?v:null);},off=onKey(e=>{if(e.key==='Enter'&&selected().length){e.preventDefault();e.stopImmediatePropagation();finish(selected());}});
  use.disabled=true;openBar(text,use,button('Cancel',()=>finish(null)));timer=setInterval(()=>{const n=selected().length;use.disabled=!n;use.textContent=n?'Use '+plural(n,'part'):'Use them';},150);});};
 async function play(id){
  const entry=terminal().getScriptLibrary().find(e=>e.id===id);if(!entry)return status('This macro is not in the list any more','error');if(busy)return status('A macro is waiting for its answers','active');if(!['draw','model'].includes(mode()))return status('Macros run in 2D Draw and Smart 2D Model','active');
  busy=true;const answers={},off=()=>status('“'+entry.name+'” was called off. Nothing was changed','idle');
  try{
   let list;try{list=questions(entry.script);}catch(e){return status(entry.name+': '+e.message,'error');}
   const values=list.filter(q=>q.kind==='value');if(values.length){const got=await askValues(entry,values);if(!got)return off();Object.assign(answers,got);keepOptions('macros',{answers:{...kept().answers,[id]:got}});}
   for(const q of list.filter(q=>q.kind==='parts')){const got=await askParts(q.name);if(!got)return off();answers[q.name]=got;}
   for(const q of list.filter(q=>q.kind==='point')){const got=await askPoint(q.name);if(!got)return off();answers[q.name]=got;}
   const report=await terminal().runScriptAsync(fill(entry.script,answers),{stopOnError:true,lintBeforeRun:true,sourceName:entry.name}),bad=report.results?.find(r=>r.ok===false);
   status(report.ok?'“'+entry.name+'” done · '+plural(report.linesTotal??0,'line')+(mode()==='model'?' · Ctrl+Z undoes it':''):'“'+entry.name+'” stopped'+(bad?' at '+bad.command+': '+(bad.error?.message||bad.issues?.[0]?.message||''):'')+(report.rolledBack?'. Nothing was changed':''),report.ok?'ok':'error');return report;
  }catch(e){status('“'+entry.name+'”: '+e.message,'error');}finally{busy=false;}
 }
 /* ---- the list ---- */
 function manage(){
  dialog('My macros',d=>{const list=terminal().getScriptLibrary(),t=el('table');for(const m of list){const tr=el('tr'),name=el('td',m.name),key=el('td',keyText(kept().keys[m.id])),does=el('td');does.append(button('Run',()=>{d.close();void play(m.id);}),button('Edit',()=>{d.close();edit(m);}));tr.append(name,key,does);t.append(tr);}
   d.append(el('p',list.length?'Saved in this browser. The macro terminal can export them as a file.':'There is no macro yet. Press Record, work as usual, and press Stop.'),t);const foot=el('footer');foot.append(button('Record a new one',()=>{d.close();if(!recorder.on)start();}),button('Close',()=>d.close(),'is-main'));d.append(foot);});return true;
 }
 return {toggle,play,manage,get recording(){return recorder.on;},destroy(){recorder.stop();closeBar();help?.destroy();}};
}
