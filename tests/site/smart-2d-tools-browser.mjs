/**
 * Every tool of Smart 2D Model, used as a person uses it: the button, real mouse clicks and typed values. Then Undo, Redo,
 * Save and Open again, the same parts in 3D Edit and in the MTO, and the same work through the macro terminal, which must
 * give the same model.
 *   node tests/site/smart-2d-tools-browser.mjs --site reports/site [--only valve,tee] [--part 1/2] [--report] [--shots folder]
 * --report writes every result and never fails, to see the state of a site before a change.
 */
import {mkdirSync,writeFileSync} from 'node:fs';
import {openBrowser,openEditor,option,serve} from './harness.mjs';
import {Hand,macroLine,open,project,tray} from './hand.mjs';
import {CASES,SAME} from './smart-2d-tools-cases.mjs';
import {compare} from './smart-2d-tools-state.mjs';
const flag=name=>process.argv.includes(name),after=name=>{const i=process.argv.indexOf(name);return i<0?null:process.argv[i+1];};
const only=after('--only')?.split(','),shots=option('--shots',null),report=flag('--report'),WORKERS=Number(after('--workers'))||4,[share,shares]=(after('--part')||'1/1').split('/').map(Number);
const site=await serve(option('--site','_site')),browser=await openBrowser();if(shots)mkdirSync(shots,{recursive:true});

async function start(c,seed){
 const e=await openEditor(browser,site.url,{width:1600,height:1000}),t=new Hand(e.page,{seed,shake:0});e.page.setDefaultTimeout(8000);t.toolId=c.tool;Object.assign(t,{errors:e.errors,context:e.context});
 await open(t,project(c,'audit'));await e.page.locator('#hifi-btn-piping').click();await e.page.waitForFunction(()=>document.getElementById('hifi-shell').dataset.mode==='model');if(c.workspace)await t.workspace(c.workspace);
 await t.view(c.view||'plan');await t.fit();await t.wheel(120,...(c.centre||[3000,0]));if(c.wide)for(let i=0;i<c.wide;i++)await t.wheel(120,...(c.centre||[3000,0]));return t;
}
const steps=n=>Array.from({length:n});
const wants=(c,state,before,tol)=>{if(typeof c.want==='function')c.want(state,{tol,before});else compare(c.want===SAME?before.list:c.want,state.list,tol,'wrong result');};
async function onScreen(t,c){
 const {page}=t,row={},before=await t.state(),opening=await t.raw(),tol=c.exact?.01:2.2*await t.unit();
 await c.screen(t);t.before=await t.said().catch(()=>'');await page.keyboard.press('Escape');await page.waitForTimeout(80);await page.keyboard.press('Escape');await t.settle();
 const done=await t.state(),after=await t.raw();if(shots&&c.shot!==false)await page.screenshot({path:`${shots}/${c.tool}-${c.name.replace(/\W+/g,'-')}.png`});
 wants(c,done,before,tol);row.state=done;row.tol=tol;const n=c.steps??1;
 try{
  for(const _ of steps(n))await t.key('Control+z');if(n&&await t.raw()!==opening)compare(before.list,(await t.state()).list,.01,'after Undo');
  for(const _ of steps(n))await t.key('Control+y');if(n&&await t.raw()!==after)compare(done.list,(await t.state()).list,.01,'after Redo');row.undo=n?'passed':'not needed';
 }catch(e){row.undo='failed: '+e.message;}
 if(c.outputs!==false&&n)try{
  const ids=done.parts.map(p=>p.id).sort(),drawn=await t.three();if(JSON.stringify(ids)!==JSON.stringify(drawn))throw Error('3D Edit has '+drawn.length+' parts, the model '+ids.length);
  if(!c.workspace){const {line}=await t.mto(),pipe=done.pipeMm/1000,said=Number(/([\d.]+) m pipe/.exec(line)?.[1]);if(!(Math.abs(said-pipe)<.002))throw Error('The MTO says '+line+', the model has '+pipe.toFixed(3)+' m pipe');}
  row.outputs='passed';
 }catch(e){row.outputs='failed: '+e.message.split('\n')[0];await page.evaluate(()=>{for(const d of document.querySelectorAll('dialog[open]'))d.close();document.getElementById('hifi-btn-piping').click();}).catch(()=>{});}
 else row.outputs='not needed';
 try{
  const file=await t.download(()=>t.key('Control+s'));if(!/\.solidplan/.test(file.name))throw Error('Save gave '+file.name);await open(t,{name:'again.solidplan',mimeType:'application/json',buffer:file.bytes});
  compare(done.list,(await t.state()).list,.001,'after Save and Open');row.file='passed';
 }catch(e){row.file='failed: '+e.message.split('\n')[0];}
 return row;
}
async function byMacro(t,c,screen){
 const {page}=t,before=await t.state();await tray(page);let said='';for(const line of c.macro){said+=await macroLine(page,line)+' ';await t.settle();}
 const state=await t.state();wants(c,state,before,.02);
 if(c.macroSays&&!c.macroSays.test(said))throw Error('The terminal said: '+said.slice(0,200));if(c.macroPicked)await t.selected(c.macroPicked);
 if(screen?.state&&c.compare!==false)compare(state.list,screen.state.list,screen.tol,'macro and screen differ');
 const n=c.macroSteps??c.steps??1;
 for(const _ of steps(n)){await macroLine(page,'UNDO');await t.settle();}if(n)compare(before.list,(await t.state()).list,.01,'after macro UNDO');
 for(const _ of steps(n)){await macroLine(page,'REDO');await t.settle();}if(n)compare(state.list,(await t.state()).list,.01,'after macro REDO');
}
const attempt=async(run,c,name)=>{let t=null;try{t=await start(c,CASES.indexOf(c)+3);return {ok:true,value:await run(t),errors:t.errors};}catch(e){if(shots&&t)await t.page.screenshot({path:`${shots}/failed-${name}-${c.tool}-${c.name.replace(/\W+/g,'-')}.png`}).catch(()=>{});return {ok:false,error:String(e.message).split('\n')[0].slice(0,460),said:await Promise.resolve(t?.before||t?.said()).then(s=>(s||'').replace(/\s+/g,' ').slice(0,300)).catch(()=>''),errors:t?.errors||[]};}finally{await t?.context.close().catch(()=>{});}};

const queue=CASES.filter((c,i)=>(!only||only.includes(c.tool))&&i%shares===share-1),results=[];
await Promise.all(Array.from({length:Math.min(WORKERS,queue.length)},async()=>{
 while(queue.length){
  const c=queue.shift(),row={tool:c.tool,name:c.name,at:CASES.indexOf(c)},began=Date.now();results.push(row);
  const screen=await attempt(t=>onScreen(t,c),c,'screen');row.screen=screen.ok?'passed':'failed: '+screen.error;for(const k of ['undo','outputs','file'])row[k]=screen.value?.[k]||'not reached';if(screen.said)row.said=screen.said;
  const macro=c.macro?await attempt(t=>byMacro(t,c,screen.value),c,'macro'):null;row.macro=macro?macro.ok?'passed':'failed: '+macro.error:'no macro: '+c.why;
  const errors=[...screen.errors,...(macro?.errors||[])];if(errors.length)row.errors=[...new Set(errors)].slice(0,4).map(e=>e.slice(0,200));row.ms=Date.now()-began;
 }
}));
await browser.close();site.close();results.sort((a,b)=>a.at-b.at);
const KINDS=['screen','undo','outputs','file','macro'],failed=r=>KINDS.filter(k=>r[k].startsWith('failed')||r[k]==='not reached').concat(r.errors?['page error']:[]);
for(const r of results){const bad=failed(r);console.log((bad.length?'not ok - ':'ok - ')+r.tool+': '+r.name+' ('+r.ms+' ms)');for(const k of KINDS)if(r[k]!=='passed')console.log('    '+k+' '+r[k]);if(r.said&&bad.includes('screen'))console.log('    the page said '+r.said);for(const e of r.errors||[])console.log('    page error '+e);}
const bad=results.filter(r=>failed(r).length);
console.log(`${results.length-bad.length} of ${results.length} passed`);
console.log('AUDIT-JSON '+JSON.stringify(results.map(({ms,...r})=>r)));
if(shots)writeFileSync(shots+'/results.json',JSON.stringify(results,null,1));
process.exit(bad.length&&!report?1:0);
