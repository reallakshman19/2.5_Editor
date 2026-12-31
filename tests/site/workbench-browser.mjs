/**
 * The workbench around the tools, used as a person uses it in both modes: the attributes panel, the values at the cursor,
 * what is filled in beforehand, macros made on the screen, and the gesture ring. Every job takes pictures.
 *   node tests/site/workbench-browser.mjs --site reports/site [--only panel] [--report] [--shots folder]
 */
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {openBrowser,openEditor,option,serve} from './harness.mjs';
import {Hand,open,project} from './hand.mjs';
import {JOBS as TOOLS} from './workbench-jobs.mjs';
import {PAGE_JOBS} from './workbench-page-jobs.mjs';
import {LOOK_JOBS} from './workbench-look-jobs.mjs';
import {SHEET_JOBS} from './workbench-sheet-jobs.mjs';
import {look} from './look.mjs';
const JOBS=[...TOOLS,...PAGE_JOBS,...LOOK_JOBS,...SHEET_JOBS],looks=[];
const after=name=>{const i=process.argv.indexOf(name);return i<0?null:process.argv[i+1];},only=after('--only')?.split(','),shots=option('--shots','reports/workbench'),report=process.argv.includes('--report');
const site=await serve(option('--site','_site')),browser=await openBrowser(),queue=JOBS.filter(j=>!only||only.some(o=>j.name.includes(o))),results=[];mkdirSync(shots,{recursive:true});

async function start(job){
 const e=await openEditor(browser,site.url,{width:job.width||1600,height:job.height||1000,asNew:Boolean(job.asNew),hasTouch:Boolean(job.touch)}),{page}=e,t=new Hand(page,{seed:5,shake:0});page.setDefaultTimeout(8000);Object.assign(t,{errors:e.errors,context:e.context});
 let n=0;t.shot=async(name=job.name)=>{if(!name.startsWith('failed')){const l=await look(page);looks.push({at:job.at,name:job.name+', '+name,...l});
  // The old box of a tool keeps its small letters for now; everything else has to be fine.
  const other=/material list|check window/.test(name);if(other&&l.bad.length)t.note(name+', how it looks: '+l.bad.slice(0,12).join(' | '));
  if(!other)for(const f of l.bad)if(!f.includes('hud-overlay.is-active'))(t.faults??=[]).push(name+': '+f);}return page.screenshot({path:`${shots}/${String(job.at+1).padStart(2,'0')}-${name.replace(/\W+/g,'-').slice(0,60)}${n++?'-'+n:''}.png`});};
 if(job.mode==='model'){await open(t,project({setup:job.setup},'workbench'));await page.locator('#hifi-btn-piping').click();await page.waitForFunction(()=>document.getElementById('hifi-shell').dataset.mode==='model');await t.view('plan');await t.fit();await t.wheel(240,...(job.centre||[3000,0]));}
 else{await page.locator('#hifi-btn-mode-draft2d').click();for(const line of job.drawing||[]){const n=await page.evaluate(()=>window.__cadCoordinator.session.document?.entities.length??0);const bar=page.locator('#hifi-cad-cmdbar input').first();await bar.fill(line);await bar.press('Enter');await page.waitForFunction(n=>(window.__cadCoordinator.session.document?.entities.length??0)>n,n);}await t.fit();
  // In a drawing the points are its own coordinates; the model is drawn in metres with its height upwards.
  t.at=p=>page.evaluate(p=>{const r=window.__viewerShell.renderer,c=r._renderer.domElement.getBoundingClientRect(),n=r.projectWorldToNdc(p[0],p[1],p[2]||0);return {x:c.left+(n.x+1)*c.width/2,y:c.top+(1-n.y)*c.height/2};},p);}
 return t;
}
await Promise.all(Array.from({length:3},async()=>{while(queue.length){
 const job=queue.shift(),row={at:JOBS.indexOf(job),name:job.name},began=Date.now();job.at=row.at;results.push(row);let t=null;
 try{t=await start(job);t.note=text=>{row.note=(row.note?row.note+'\n':'')+text;};await job.run(t,assert);assert.deepEqual(t.errors,[],'page errors');assert.deepEqual(t.faults||[],[],'how it looks');}catch(e){row.error=String(e.stack||e).split('\n').slice(0,14).join('\n');if(t){await t.shot('failed '+job.name).catch(()=>{});row.said=await t.said().catch(()=>'');}}
 finally{await t?.context.close().catch(()=>{});row.ms=Date.now()-began;}
}}));
await browser.close();site.close();results.sort((a,b)=>a.at-b.at);
for(const r of results){console.log((r.error?'not ok - ':'ok - ')+r.name+' ('+r.ms+' ms)'+(r.note?'\n'+r.note.replace(/^/gm,'    '):''));if(r.error)console.log(r.error.replace(/^/gm,'    ')+'\n    the page said '+r.said);}
looks.sort((a,b)=>a.at-b.at);for(const l of looks)console.log('look '+l.name+' ['+l.seen.join(', ')+']: '+(l.bad.length?l.bad.length+' faults\n    '+l.bad.slice(0,40).join('\n    '):'fine'));
const bad=results.filter(r=>r.error).length;console.log(`${results.length-bad} of ${results.length} passed`);process.exit(bad&&!report?1:0);
