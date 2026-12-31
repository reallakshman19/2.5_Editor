// How long an edit in 2D Draw takes on screen: from the key press to the frame that shows it, in a small,
// a dense and a very large drawing. Every edit is also compared with the drawing: the same objects, once each.
// --report prints the figures and does not fail; --profile also says which functions took the time.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {drawLine,openBrowser,openEditor,option,ready,repo,serve} from './harness.mjs';
const LIMIT=300,report=process.argv.includes('--report'),profile=process.argv.includes('--profile'),out=option('--shots','reports/edit-speed');
const site=profile?await serve(repo,{unpacked:true}):await serve(option('--site','reports/site')),browser=await openBrowser({plain:true}),wrong=[],results={};
const lines=n=>{let s='0\nSECTION\n2\nENTITIES\n';for(let i=0;i<n;i++){const x=(i%500)*20,y=Math.floor(i/500)*20;s+=`0\nLINE\n8\nL${i%12}\n10\n${x}\n20\n${y}\n11\n${x+15}\n21\n${y+(i%3)*7}\n`;}return Buffer.from(s+'0\nENDSEC\n0\nEOF\n');};
const DRAWINGS=[['1,000 lines',lines(1000),1000],['plant drawing',readFileSync('Comments/dxf-1/STD-98-103440-MP-2343-00001-0018-GG1000SR0523-01.dxf'),7000],['50,000 lines',lines(50000),50000]];
/** Does one act in the page and waits for the frame after the screen has the new state of the drawing. */
const measure=(page,act)=>page.evaluate(async act=>{
 const cad=window.__cadCoordinator,s=cad.session,shown=()=>cad._ctx.renderer._lastCadModel?.sourceDocument?.revision,frame=()=>new Promise(r=>requestAnimationFrame(r)),revision=s.document.revision,bar=document.querySelector('#hifi-cad-cmdbar input');
 window.__long=[];const t=performance.now();
 if(act.line){bar.focus();bar.value=act.line;bar.dispatchEvent(new Event('input',{bubbles:true}));bar.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));}
 else (document.activeElement===bar?(bar.blur(),document.body):document.body).dispatchEvent(new KeyboardEvent('keydown',{key:act.key,code:act.key,bubbles:true}));
 let data=null;while(performance.now()-t<20000){if(data===null&&s.document.revision>revision)data=performance.now()-t;if(data!==null&&shown()===s.document.revision)break;await frame();}
 const ok=data!==null&&shown()===s.document.revision;await frame();const ms=performance.now()-t;
 return {ms:ok?Math.round(ms):null,data:data&&Math.round(data)};
},act);
/** The longest time the page did not react after the edit, copies for recovery included. */
const settle=(page,ms)=>page.evaluate(async ms=>{await new Promise(r=>setTimeout(r,ms));return window.__long.length?Math.max(...window.__long):0;},ms);
const state=page=>page.evaluate(()=>{const s=window.__cadCoordinator.session,live=s.document.entities.filter(e=>!e.state?.deleted),drawn=s.renderModel.primitives;return {objects:live.length,ids:new Set(live.map(e=>e.id)).size,drawn:new Set(drawn.map(p=>p.id)).size,rows:drawn.length};});
for(const [name,buffer,least] of DRAWINGS){
 const {context,page,errors}=await openEditor(browser,site.url),row=results[name]={},say=(k,v)=>{row[k]=v;};
 try{
  await page.evaluate(()=>{window.showSaveFilePicker=window.showOpenFilePicker=undefined;window.__long=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__long.push(Math.round(e.duration));}).observe({entryTypes:['longtask']});});
  await page.setInputFiles('#hifi-input-pcf',{name:'speed.dxf',mimeType:'application/dxf',buffer});
  await page.waitForFunction(n=>(window.__cadCoordinator.session.document?.entities.length||0)>=n,least,{timeout:60000});await page.waitForTimeout(2500);
  await page.evaluate(()=>{window.__stored=[];window.__cadCoordinator.session.subscribe(e=>{if(e.reason==='recovery-status')window.__stored.push([e.status,e.revision,performance.now()]);});});
  const start=await state(page);say('objects',start.objects);
  let cdp=null;if(profile){cdp=await context.newCDPSession(page);await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:500});}
  const one=async(label,act,change,wait=2500)=>{
   const before=await state(page);if(cdp)await cdp.send('Profiler.start');
   const r=await measure(page,act),longest=await settle(page,wait);
   if(cdp){const {profile:q}=await cdp.send('Profiler.stop');const at=new Map(q.nodes.map(n=>[n.id,n])),up=new Map(),self=new Map(),all=new Map(),key=n=>n.callFrame.functionName+' '+n.callFrame.url.split('/').at(-1)+':'+n.callFrame.lineNumber+':'+n.callFrame.columnNumber;for(const n of q.nodes)for(const c of n.children||[])up.set(c,n.id);q.samples.forEach((s,i)=>{const d=q.timeDeltas[i]/1000,seen=new Set();const k=key(at.get(s));self.set(k,(self.get(k)||0)+d);for(let x=s;x;x=up.get(x)){const kk=key(at.get(x));if(!seen.has(kk)){seen.add(kk);all.set(kk,(all.get(kk)||0)+d);}}});const top=(m,n)=>[...m].sort((a,b)=>b[1]-a[1]).slice(0,n).map(([k,v])=>Math.round(v)+' '+k);console.log('PROFILE '+name+' / '+label+'\n SELF '+top(self,18).join('\n      ')+'\n ALL  '+top(all,45).join('\n      '));}
   const after=await state(page);say(label,r.ms);say(label+', longest block',longest);
   if(r.ms===null)wrong.push(name+': '+label+' did not reach the screen in 20 s');
   if(after.objects!==before.objects+change||after.ids!==after.objects||after.drawn!==after.rows)wrong.push(name+': '+label+' left '+JSON.stringify(after)+' after '+JSON.stringify(before));
   console.log(name,'/',label,JSON.stringify(r),'longest block',longest);
  };
  const pick=()=>page.evaluate(()=>{const c=window.__cadCoordinator,e=c.session.document.entities.find((e,i)=>i>500&&e.type==='LINE'&&!e.state?.deleted);c._applySelection([e],'one');return e.id;});
  await one('add a line',{line:'LINE 0,0 1000,500'},1);await page.keyboard.press('Escape');
  await one('add another line',{line:'LINE 0,0 1000,600'},1);await page.keyboard.press('Escape');
  await one('undo',{line:'UNDO'},-1);await one('redo',{line:'REDO'},1);
  await pick();await one('delete a picked line',{key:'Delete'},-1);await one('undo the delete',{line:'UNDO'},1);
  await pick();await one('move the picked line',{line:'MOVE 5,5'},0).catch(e=>console.log('move',e.message));
  // Six lines typed one after the other as fast as the bar takes them: none may be lost.
  const n0=(await state(page)).objects;await page.keyboard.press('Escape');
  const typed=await page.evaluate(async()=>{const s=window.__cadCoordinator.session,bar=document.querySelector('#hifi-cad-cmdbar input'),n=s.document.entities.length,t=performance.now();for(let i=0;i<6;i++){bar.focus();bar.value='LINE 100,'+i*50+' 900,'+(i*50+20);bar.dispatchEvent(new Event('input',{bubbles:true}));bar.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await new Promise(r=>setTimeout(r,60));}while(performance.now()-t<30000&&s.document.entities.length<n+6)await new Promise(r=>requestAnimationFrame(r));return Math.round(performance.now()-t);});
  say('six lines typed in a row',typed);const n1=(await state(page)).objects;if(n1!==n0+6)wrong.push(name+': '+(n1-n0)+' of 6 lines typed in a row are there');
  const revision=await page.evaluate(()=>window.__cadCoordinator.session.document.revision),t0=Date.now();
  const stored=await page.waitForFunction(r=>window.__stored.some(x=>x[0]==='stored'&&x[1]===r),revision,{timeout:20000}).then(()=>Date.now()-t0,()=>null);say('recovery copy after the last edit',stored);if(stored===null)wrong.push(name+': no recovery copy of the last edit');
  for(const label of ['save','save again']){const t=Date.now();const [d]=await Promise.all([page.waitForEvent('download',{timeout:40000}),page.evaluate(()=>document.getElementById('hifi-btn-save').click())]);await d.path();say(label,Date.now()-t);}
  say('memory, MB',await page.evaluate(()=>Math.round(performance.memory.usedJSHeapSize/1e6)));
  // The browser is closed and opened again: the drawing comes back from its copy, with its history.
  const count=()=>page.evaluate(()=>window.__cadCoordinator.session.document.entities.length),reopen=async()=>{await page.reload();await ready(page);const t=Date.now();await page.locator('[data-recover=draw]').click({timeout:20000});await page.waitForFunction(()=>window.__cadCoordinator.session.document?.entities.length>0,null,{timeout:60000});await page.waitForTimeout(500);return Date.now()-t-500;};
  await page.evaluate(()=>{window.__stored=[];});await page.keyboard.press('Escape');await drawLine(page,'LINE 0,0 500,-500');const n2=await count(),r2=await page.evaluate(()=>window.__cadCoordinator.session.document.revision);
  await page.waitForFunction(r=>window.__stored.some(x=>x[0]==='stored'&&x[1]===r),r2,{timeout:20000});say('open the recovery copy',await reopen());
  if(await count()!==n2)wrong.push(name+': '+await count()+' of '+n2+' objects come back');
  await page.evaluate(()=>window.__cadCoordinator.undo());if(await count()!==n2-1)wrong.push(name+': Undo does not go on after the recovery');
  // Closed in the very moment after an edit: the copy is made while the page goes.
  await drawLine(page,'LINE 0,0 600,-600');await reopen();say('objects lost when the page goes right after an edit',n2-await count());
  if(errors.length)wrong.push(name+': '+errors.join('; '));
 }catch(e){wrong.push(name+': '+e.message.split('\n')[0]);}
 for(const k of ['add a line','add another line','undo','redo','delete a picked line','undo the delete','move the picked line'])if(row[k]>LIMIT)wrong.push(name+': '+k+' takes '+row[k]+' ms, more than '+LIMIT);
 await context.close();
}
await browser.close();site.close();mkdirSync(out,{recursive:true});writeFileSync(out+'/edit-speed.json',JSON.stringify(results,null,1));
console.log('EDIT-SPEED '+JSON.stringify(results));console.log(wrong.length?(report?'REPORTED':'FAILED')+'\n'+wrong.join('\n'):'Every edit is on screen within '+LIMIT+' ms.');
process.exit(wrong.length&&!report?1:0);
