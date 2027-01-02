// One person at one page of the built site: real clicks, typed values, and what the screen says. Shared by the on-screen tests.
import {readFileSync} from 'node:fs';
import {Person} from '../designer/person.mjs';
import {modelState} from './smart-2d-tools-state.mjs';
import {createProject,serializeProject} from '../../core/engineering/project-format.js';
import {command} from '../../js/commands/list.js';
const COMMAND='#hifi-cad-cmdbar input';
/** One person at one page. Points are in model mm: east, north, up. */
export class Hand extends Person{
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
 /** What the right button offers at a point while a tool runs. */
 async menu(name,x,y){const p=await this.spot(x,y);await this.page.mouse.move(p.x,p.y,{steps:3});await this.page.mouse.click(p.x,p.y,{button:'right'});const m=this.page.locator('.designer-context-menu[role=menu]');await m.waitFor();await this.offered?.(name);await m.getByRole('menuitem',{name,exact:true}).click();await m.waitFor({state:'detached'});await this.page.waitForTimeout(120);await this.settle();}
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
export const project=(c,name)=>({name:name+'.solidplan',mimeType:'application/json',buffer:Buffer.from(serializeProject(createProject({model:{routes:[],components:[],guides:[],...structuredClone(typeof c.setup==='function'?c.setup():c.setup||{})},selection:{ids:[]}},name)))});
/** Opens a project as a person does; what is open now is not saved. */
export async function open(t,file){
 const {page}=t,input=await page.evaluate(()=>document.getElementById('hifi-input-project').id),model=JSON.parse(file.buffer).model;await page.setInputFiles('#'+input,file);
 const same=()=>page.evaluate(()=>{const m=window.__viewerShell.getRouteEngine().getState().model;return [m.routes.map(r=>r.id),m.components.map(c=>c.id),(m.guides||[]).map(g=>g.id)];}),want=JSON.stringify([model.routes.map(r=>r.id),model.components.map(c=>c.id),(model.guides||[]).map(g=>g.id)]);
 await t.until(async()=>{const ask=page.locator('.unsaved-work-dialog').getByRole('button',{name:"Don't save"});if(await ask.count())await ask.click();return JSON.stringify(await same());},v=>v===want,'the project '+file.name,15000);await page.waitForTimeout(300);
}
/** Shows or hides the macro terminal with its own button. */
export const tray=async page=>{if(!await page.evaluate(()=>document.getElementById('hifi-macro-tray').classList.contains('open'))){await page.locator('#hifi-btn-macro-toggle').click();await page.waitForTimeout(350);}await page.locator('#macro-input').waitFor();};
export async function macroLine(page,text){
 const before=await page.evaluate(()=>document.getElementById('macro-output').childElementCount);await page.fill('#macro-input',text);await page.press('#macro-input','Enter');
 await page.waitForFunction(n=>[...document.getElementById('macro-output').children].slice(n).some(e=>/^[✓✗•]/.test(e.textContent)),before,{timeout:15000});
 const said=await page.evaluate(n=>[...document.getElementById('macro-output').children].slice(n).map(e=>e.textContent),before),bad=said.find(s=>s.startsWith('✗'));if(bad)throw Error(text+' '+bad);return said.join(' ');
}
