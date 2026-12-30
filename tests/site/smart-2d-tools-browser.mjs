/**
 * Every tool of Smart 2D Model, used as a person uses it: the button, real mouse clicks and typed values. Then Undo, Redo,
 * Save and Open again, the same parts in 3D Edit and in the MTO, and the same work through the macro terminal, which must
 * give the same model.
 *   node tests/site/smart-2d-tools-browser.mjs --site reports/site [--only valve,tee] [--part 1/2] [--report] [--shots folder]
 * --report writes every result and never fails, to see the state of a site before a change.
 */
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {openBrowser,openEditor,option,serve} from './harness.mjs';
import {Person} from '../designer/person.mjs';
import {CASES,SAME} from './smart-2d-tools-cases.mjs';
import {compare,modelState} from './smart-2d-tools-state.mjs';
import {createProject,serializeProject} from '../../core/engineering/project-format.js';
import {command} from '../../js/commands/list.js';
const flag=name=>process.argv.includes(name),after=name=>{const i=process.argv.indexOf(name);return i<0?null:process.argv[i+1];};
const only=after('--only')?.split(','),shots=option('--shots',null),report=flag('--report'),WORKERS=Number(after('--workers'))||4,[share,shares]=(after('--part')||'1/1').split('/').map(Number);
const site=await serve(option('--site','_site')),browser=await openBrowser();if(shots)mkdirSync(shots,{recursive:true});

const COMMAND='#hifi-cad-cmdbar input';
/** One person at one page. Points are in model mm: east, north, up. */
class Hand extends Person{
 constructor(page,options){super(page,options);this.strip=page.locator('.edit-strip');this.form=page.locator('.edit-to-model');this.dock=page.locator('.shared-engineering-edit-panel,#hifi-stage-top-left .designer-context-menu');}
 async state(){return modelState(await this.page.evaluate(()=>{const e=window.__viewerShell.getRouteEngine();return {parts:e.getDerivedComponents(),model:e.getState().model};}));}
 raw(){return this.page.evaluate(()=>JSON.stringify(window.__viewerShell.getRouteEngine().getState().model));}
 /** Waits until the model stands still. */
 async settle(){let last=null;for(let i=0;i<40;i++){const now=await this.page.evaluate(()=>window.__viewerShell.getRouteEngine().getModelRevision?.()??window.__viewerShell.getRouteEngine().getState().history.undoStack.length+'/'+window.__viewerShell.getRouteEngine().getState().history.redoStack.length);if(now===last&&i>1)return;last=now;await this.page.waitForTimeout(60);}}
 async spot(x,y,z=0){const p=await this.at([x,y,z]);const over=await this.page.evaluate(p=>{const e=document.elementFromPoint(p.x,p.y),c=document.getElementById('hifi-viewer-canvas');return !e?'outside the window':c.contains(e)&&!e.closest('.hud-overlay,.edit-strip,.edit-to-model,.change-panel,.edit-bar')?null:(e.closest('[id]')?.id||e.className||e.localName);},p);if(over)throw Error('The point '+[x,y,z]+' is covered by '+over);return p;}
 async unit(){const a=await this.at([0,0,0]),b=await this.at([1000,0,0]);return 1000/Math.hypot(a.x-b.x,a.y-b.y);}
 /** dx and dy are pixels beside the point, as an unsteady hand would be. */
 async click(x,y,{z=0,dx=0,dy=0,keys=[]}={}){const p=await this.spot(x,y,z);p.x+=dx;p.y+=dy;await this.page.mouse.move(p.x-9,p.y+7,{steps:2});await this.page.mouse.move(p.x,p.y,{steps:3});await this.page.waitForTimeout(60);for(const k of keys)await this.page.keyboard.down(k);await this.page.mouse.down();await this.page.mouse.up();for(const k of keys)await this.page.keyboard.up(k);await this.page.waitForTimeout(120);await this.settle();}
 async double(x,y,z=0){const p=await this.spot(x,y,z);await this.page.mouse.move(p.x,p.y,{steps:4});await this.page.waitForTimeout(60);await this.page.mouse.dblclick(p.x,p.y,{delay:20});await this.page.waitForTimeout(150);await this.settle();}
 async move(x,y,{z=0,dx=0,dy=0}={}){const p=await this.spot(x,y,z);await this.page.mouse.move(p.x+dx,p.y+dy,{steps:5});await this.page.waitForTimeout(120);}
 async drag(x,y,x2,y2,z=0){const a=await this.spot(x,y,z),b=await this.spot(x2,y2,z);await this.page.mouse.move(a.x,a.y,{steps:3});await this.page.mouse.down();await this.page.mouse.move(b.x,b.y,{steps:10});await this.page.mouse.up();await this.page.waitForTimeout(300);await this.settle();}
 async type(text){await super.type(text);await this.page.waitForTimeout(120);await this.settle();}
 async key(k){await super.key(k);await this.page.waitForTimeout(80);await this.settle();}
 async press(sel){await this.page.locator(sel).click();await this.page.waitForTimeout(80);await this.settle();}
 /** Picks what is at a point; no tool is active. */
 async pick(x,y,o){await this.click(x,y,o);await this.until(()=>this.picked(),ids=>ids.length>0,'something picked at '+[x,y]);}
 /** Starts a tool from its button on the rail, or by its short name. */
 async tool(id=this.toolId,{typed=false}={}){
  const c=command(id),run=c.runs.model,at=run.indexOf(':'),kind=run.slice(0,at),arg=run.slice(at+1);
  if(typed||!['tool','button'].includes(kind)){await this.page.keyboard.type(c.words[1]||c.words[0]);await this.page.keyboard.press('Enter');}
  else await this.page.locator('#'+(kind==='button'?arg:{'auto-bend':'hifi-btn-convert-bend','auto-tee':'hifi-btn-convert-tee'}[arg]||'hifi-tool-'+arg)).click();
  await this.page.waitForTimeout(200);
 }
 async ready(){await this.strip.waitFor();await this.until(()=>this.hint(),h=>!/Loading/.test(h),'the options of the tool',15000);}
 hint(){return this.strip.getByRole('status').first().textContent();}
 tip(){return this.page.evaluate(()=>[...document.querySelectorAll('.edit-tip:not([hidden])>*')].map(x=>x.textContent));}
 async set(label,value){const f=this.strip.getByLabel(label,{exact:true});if(await f.evaluate(e=>e.tagName)==='SELECT')await f.selectOption({label:value});else{await f.fill(String(value));}await this.page.waitForTimeout(80);}
 /** A field of the form of a steel, tray or room tool. */
 async put(label,value,host=this.form){const f=host.getByLabel(label,{exact:true}).first();if(await f.evaluate(e=>e.tagName)==='SELECT')await f.selectOption(value);else{await f.fill(String(value));await f.dispatchEvent('change');}await this.page.waitForTimeout(40);}
 async fill(values,button){const host=this.page.locator('.shared-engineering-edit-panel');await host.waitFor();for(const [k,v] of Object.entries(values))await this.put(k,v,host);if(button){await host.getByRole('button',{name:button,exact:true}).click();await this.page.waitForTimeout(150);await this.settle();}}
 async bar(name){await this.page.locator('.edit-bar:visible').getByRole('button',{name,exact:true}).click();await this.page.waitForTimeout(150);}
 /** Move, Copy, Rotate and Stretch ask for their values beside the part; the bar loads on first use. */
 values(){return this.until(()=>this.page.evaluate(()=>Boolean(document.activeElement?.matches('.edit-box input'))),v=>v,'the fields beside the part',6000);}
 async change(values,button='Apply'){const p=this.page.locator('.change-panel');await p.waitFor();for(const [k,v] of Object.entries(values)){const f=p.getByLabel(k,{exact:true});await f.waitFor();if(await f.evaluate(e=>e.tagName)==='SELECT')await f.selectOption(v);else{await f.fill(v);await f.press('Tab');}await this.page.waitForTimeout(80);}
  const b=p.getByRole('button',{name:button,exact:true});await this.until(()=>b.isEnabled(),v=>v,'the button '+button+' ('+await p.locator('footer p').textContent()+')');await b.click();await p.waitFor({state:'detached'});await this.settle();}
 async says(want){return this.until(()=>this.said(),t=>want.test(t),'a message like '+want,4000);}
 said(){return this.page.evaluate(()=>['#hifi-status-text','#hifi-viewer-status','.edit-strip [role=status]','.edit-to-model','.hud-overlay','.shared-engineering-edit-panel'].flatMap(s=>[...document.querySelectorAll(s)]).filter(e=>e.checkVisibility()).map(e=>e.innerText).join(' | '));}
 selected(n){return this.until(()=>this.picked(),l=>l.length===n,n+' picked parts',4000);}
 aid(name,want){return this.until(()=>this.page.evaluate(n=>window.__hudApi.getSnapController()[n],name),v=>v===want,name+' '+want,3000);}
 shown(sel,want=true){return this.until(()=>this.page.evaluate(s=>[...document.querySelectorAll(s)].some(e=>e.checkVisibility()),sel),v=>v===want,sel+(want?'':' not')+' on the screen',6000);}
 async workspace(id){await this.page.click('#hifi-workspace-button');await this.page.click('[data-workspace="'+id+'"]');await this.page.waitForFunction(id=>document.getElementById('hifi-shell').dataset.workspace===id,id);}
 async view(name){await this.page.evaluate(n=>document.querySelector('[data-view="'+n+'"]').click(),name);await this.page.waitForTimeout(500);}
 async wheel(d,x=0,y=0){const p=await this.at([x,y,0]);await this.page.mouse.move(p.x,p.y);await this.page.mouse.wheel(0,d);await this.page.waitForTimeout(250);}
 async fit(){await this.page.locator('#hifi-btn-fit-main').click();await this.page.waitForTimeout(400);}
 async download(run){const [d]=await Promise.all([this.page.waitForEvent('download',{timeout:20000}),run()]);return {name:d.suggestedFilename(),bytes:readFileSync(await d.path())};}
 async until(look,ok,what,limit=8000){const t=Date.now();let v;for(;;){v=await look();const r=ok(v);if(r||r===undefined)return v;if(Date.now()-t>limit)throw Error('Waited for '+what+'. Last seen: '+JSON.stringify(v)?.slice(0,260));await this.page.waitForTimeout(60);}}
 /** What the MTO list says: its first line and its rows. */
 async mto(){await this.page.evaluate(()=>document.getElementById('hifi-btn-engineering-inventory').click());const d=this.page.locator('dialog.engineering-dialog--report[open]');await d.waitFor();const line=await this.until(()=>d.locator('.engineering-report-summary').textContent(),t=>/ items? /.test(t),'the MTO',15000),text=await d.innerText();await d.getByRole('button',{name:'Close',exact:true}).last().click();await d.waitFor({state:'detached'});return {line,text};}
 /** The parts that 3D Edit draws, by id. */
 async three(){await this.page.locator('#hifi-tab-three-edit').click();await this.page.waitForFunction(()=>window.__threeEdit?.renderer?._camera);const want=await this.page.evaluate(()=>window.__viewerShell.getRouteEngine().getDerivedComponents().length);await this.until(()=>this.page.evaluate(()=>window.__threeEdit.getComponents().length),n=>n===want,want+' parts in 3D Edit');await this.page.waitForTimeout(300);const ids=await this.page.evaluate(()=>window.__threeEdit.getComponents().map(c=>c.id).sort());await this.page.locator('#hifi-btn-piping').click();await this.page.waitForFunction(()=>document.getElementById('hifi-shell').dataset.mode==='model');return ids;}
}
const project=(c,name)=>({name:name+'.solidplan',mimeType:'application/json',buffer:Buffer.from(serializeProject(createProject({model:{routes:[],components:[],guides:[],...structuredClone(typeof c.setup==='function'?c.setup():c.setup||{})},selection:{ids:[]}},name)))});
/** Opens a project as a person does; what is open now is not saved. */
async function open(t,file){
 const {page}=t,input=await page.evaluate(()=>document.getElementById('hifi-input-project').id),model=JSON.parse(file.buffer).model;await page.setInputFiles('#'+input,file);
 const same=()=>page.evaluate(()=>{const m=window.__viewerShell.getRouteEngine().getState().model;return [m.routes.map(r=>r.id),m.components.map(c=>c.id),(m.guides||[]).map(g=>g.id)];}),want=JSON.stringify([model.routes.map(r=>r.id),model.components.map(c=>c.id),(model.guides||[]).map(g=>g.id)]);
 await t.until(async()=>{const ask=page.locator('.unsaved-work-dialog').getByRole('button',{name:"Don't save"});if(await ask.count())await ask.click();return JSON.stringify(await same());},v=>v===want,'the project '+file.name,15000);await page.waitForTimeout(300);
}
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
/** Shows or hides the macro terminal with its own button. */
const tray=async page=>{if(!await page.evaluate(()=>document.getElementById('hifi-macro-tray').classList.contains('open'))){await page.locator('#hifi-btn-macro-toggle').click();await page.waitForTimeout(350);}await page.locator('#macro-input').waitFor();};
async function macroLine(page,text){
 const before=await page.evaluate(()=>document.getElementById('macro-output').childElementCount);await page.fill('#macro-input',text);await page.press('#macro-input','Enter');
 await page.waitForFunction(n=>[...document.getElementById('macro-output').children].slice(n).some(e=>/^[✓✗•]/.test(e.textContent)),before,{timeout:15000});
 const said=await page.evaluate(n=>[...document.getElementById('macro-output').children].slice(n).map(e=>e.textContent),before),bad=said.find(s=>s.startsWith('✗'));if(bad)throw Error(text+' '+bad);return said.join(' ');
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
