/**
 * Every tool of 2D Draw, used as a person uses it: the button, real mouse clicks and typed values. Then Undo, Redo, Save
 * and Open again, and the same work through the macro terminal, which must give the same drawing.
 *   node tests/site/cad-2d-tools-browser.mjs --site reports/site [--only trim,extend] [--report] [--shots folder]
 * --report writes every result and never fails, to see the state of a site before a change.
 */
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {openBrowser,openEditor,option,serve} from './harness.mjs';
import {Person} from '../designer/person.mjs';
import {CASES,SAME} from './cad-2d-tools-cases.mjs';
import {command} from '../../js/commands/list.js';
const flag=name=>process.argv.includes(name),after=name=>{const i=process.argv.indexOf(name);return i<0?null:process.argv[i+1];};
const only=after('--only')?.split(','),shots=option('--shots',null),report=flag('--report'),WORKERS=Number(after('--workers'))||3;
const site=await serve(option('--site','_site')),browser=await openBrowser();if(shots)mkdirSync(shots,{recursive:true});

/** The drawing in plain numbers. */
const read=page=>page.evaluate(()=>(window.__cadSession.document?.entities||[]).filter(e=>!e.state?.deleted).map(e=>{
 const g=e.geometry||{},a=e.attributes||{},p=q=>q?[q.x,q.y]:[],out={type:e.type,id:e.handle||e.id,layer:e.layerId};
 if(e.type==='LINE')out.n=[...p(g.start),...p(g.end)];
 else if(e.type==='CIRCLE')out.n=[...p(g.center),g.radius];
 else if(e.type==='ARC')out.n=[...p(g.center),g.radius,g.startAngle,g.endAngle];
 else if(e.type==='ELLIPSE')out.n=[...p(g.center),...p(g.majorAxis),g.ratio];
 else if(e.type==='INSERT')Object.assign(out,{name:a.blockName||g.blockName,n:[...p(g.insertionPoint),g.rotation||0]});
 else if(e.type==='MTEXT'||e.type==='TEXT')Object.assign(out,{text:a.text??g.text,n:[...p(g.insertionPoint)]});
 else if(e.type==='DIMENSION')Object.assign(out,{text:window.__cadSession.renderModel?.primitives.find(q=>q.sourceEntityId===e.id&&q.text!=null)?.text??a.text,rotation:g.rotation??0,kind:(a.dimType||0)&7,n:['p10','p13','p14'].flatMap(k=>p(g.defPoints?.[k]))});
 else if(e.type==='HATCH'){const b=g.boundaries?.[0]||{},pts=b.points||[];Object.assign(out,{edges:(b.edges||[]).map(x=>x.type).join(),corners:pts.length,bulged:pts.some(x=>x.bulge)});}
 if(Array.isArray(g.vertices)||Array.isArray(g.controlPoints))Object.assign(out,{closed:Boolean(g.closed),v:(g.vertices||g.controlPoints).map(q=>[q.x,q.y,q.bulge||0])});
 return out;}));
const close=(a,b,tol)=>a.length===b.length&&a.every((x,i)=>Math.abs(x-b[i])<=tol),turn=a=>((a%360)+360)%360,angles=(a,b)=>Math.min(Math.abs(turn(a)-turn(b)),360-Math.abs(turn(a)-turn(b)));
const corners=(a,b,tol)=>a.length===b.length&&a.every((x,i)=>Math.hypot(x[0]-b[i][0],x[1]-b[i][1])<=tol&&Math.abs(x[2]-b[i][2])<=.01);
const backwards=v=>v.map((x,i)=>[x[0],x[1],-(v[i-1]?.[2]||0)]).reverse();
/** The same object, whichever end it starts at. */
function alike(want,got,tol){
 if(want.type!==got.type||want.name&&want.name!==got.name||want.text!==undefined&&want.text!==got.text)return false;
 if(want.v)return Boolean(want.closed)===Boolean(got.closed)&&(corners(want.v,got.v,tol)||corners(backwards(want.v),got.v,tol));
 const w=want.n||[],g=got.n||[];
 if(want.type==='LINE')return close(w,g,tol)||close([w[2],w[3],w[0],w[1]],g,tol);
 if(want.type==='ARC')return close(w.slice(0,3),g.slice(0,3),tol)&&angles(w[3],g[3])<.6&&angles(w[4],g[4])<.6;
 if(want.type==='INSERT')return close(w.slice(0,2),g.slice(0,2),tol)&&angles(w[2],g[2])<.6;
 if(want.type==='DIMENSION')return close(w,g,tol)&&angles(want.rotation,got.rotation)<.1&&want.kind===got.kind;
 if(want.type==='HATCH')return want.edges===got.edges&&want.corners===got.corners&&want.bulged===got.bulged;
 return close(w,g,tol);
}
const brief=s=>s.map(e=>e.type+(e.text!==undefined?' "'+e.text+'"':'')+' '+JSON.stringify((e.v||e.n||[e.edges]).flat().map(x=>typeof x==='number'?Math.round(x*100)/100:x))+(e.closed?' closed':'')).join('; ')||'nothing';
function compare(want,got,tol,what){
 const left=[...got],missing=[];
 for(const w of want){const i=left.findIndex(g=>alike(w,g,tol));if(i<0)missing.push(w);else left.splice(i,1);}
 if(missing.length||left.length)throw Error(what+': '+(missing.length?'missing '+brief(missing):'')+(missing.length&&left.length?' | ':'')+(left.length?'there is '+brief(left):''));
}

/** One person at one page. */
class Hand extends Person{
 settle(){return this.page.waitForFunction(()=>!window.__cadSession?.getTransactionStatus?.().pending,null,{timeout:8000}).then(()=>this.page.waitForTimeout(60));}
 at(x,y){return this.page.evaluate(([x,y])=>{const r=window.__viewerShell.renderer,c=r._renderer.domElement.getBoundingClientRect(),n=r.projectWorldToNdc(x,y,0);return {x:c.left+(n.x+1)*c.width/2,y:c.top+(1-n.y)*c.height/2};},[x,y]);}
 async free(x,y){const p=await this.at(x,y);const over=await this.page.evaluate(p=>{const e=document.elementFromPoint(p.x,p.y),c=document.getElementById('hifi-viewer-canvas');return !e?'outside the window':c.contains(e)&&!e.closest('.hud-overlay')?null:(e.closest('[id]')?.id||e.className||e.localName);},p);if(over)throw Error('The point '+x+','+y+' is covered by '+over+'. View now '+await this.frame()+(this.fitted?', after FIT '+this.fitted:''));return p;}
 /** What the view shows, for the message of a miss: size on the page, zoom and the panels. */
 frame(){return this.page.evaluate(()=>{const r=window.__viewerShell.renderer,b=r._renderer.domElement.getBoundingClientRect(),c=r._orthoCamera;return [b.x,b.y,b.width,b.height].map(Math.round).join(' ')+' radius '+r._orthoRadius.toFixed(3)+' zoom '+c.zoom.toFixed(3)+' at '+c.position.x.toFixed(1)+' '+c.position.y.toFixed(1)+' inspector '+document.getElementById('hifi-inspector-toggle')?.getAttribute('aria-expanded')+' macro '+document.getElementById('hifi-macro-tray').classList.contains('open');});}
 async unit(){const a=await this.at(0,0),b=await this.at(1000,0);return 1000/Math.hypot(a.x-b.x,a.y-b.y);}
 async click(x,y,keys=[]){const p=await this.free(x,y);await this.page.mouse.move(p.x-9,p.y+7,{steps:2});await this.page.mouse.move(p.x,p.y,{steps:2});for(const k of keys)await this.page.keyboard.down(k);await this.page.mouse.down();await this.page.mouse.up();for(const k of keys)await this.page.keyboard.up(k);await this.settle();}
 async double(x,y){const p=await this.free(x,y);await this.page.mouse.move(p.x,p.y,{steps:4});await this.page.mouse.dblclick(p.x,p.y,{delay:20});await this.settle();}
 async move(x,y){const p=await this.free(x,y);await this.page.mouse.move(p.x,p.y,{steps:5});await this.page.waitForTimeout(40);}
 async drag(x,y,x2,y2){const a=await this.free(x,y),b=await this.free(x2,y2);await this.page.mouse.move(a.x,a.y,{steps:3});await this.page.mouse.down();await this.page.mouse.move(b.x,b.y,{steps:8});await this.page.mouse.up();await this.page.waitForTimeout(350);await this.settle();}
 pick(x,y,more){return this.click(x,y,more?['Shift']:[]);}
 async type(text){await super.type(text);await this.settle();}
 async key(k){await super.key(k);await this.settle();}
 async tool(id=this.toolId){const run=command(id).runs.draw,sel=run.startsWith('tool:')?'#'+({'auto-bend':'hifi-btn-convert-bend','auto-tee':'hifi-btn-convert-tee',ocr:'hifi-btn-convert-ocr'}[id]||'hifi-tool-'+run.slice(5)):'#'+run.slice(7);await this.page.locator(sel).click();await this.page.waitForTimeout(80);}
 async press(sel){await this.page.locator(sel).click();await this.settle();}
 async choose(label,value,button){const d=this.page.locator('dialog[open]');await d.getByLabel(label).last().selectOption(value);await d.getByRole('button',{name:button}).click();await this.page.waitForTimeout(80);}
 async note(text){const box=this.page.locator('.cad-inline-data-input');await box.waitFor();await box.fill(text);await box.press('Enter');await this.settle();}
 async panel(name){await this.page.locator('.hud-overlay').getByRole('button',{name,exact:true}).first().click();await this.page.waitForTimeout(150);await this.settle();}
 /** Waits until the drawing stands still on the screen: a slow computer still moves it when the next step comes. */
 async still(limit=6000){const look=async()=>JSON.stringify([await this.at(0,0),await this.at(400,100)].map(p=>[Math.round(p.x*10),Math.round(p.y*10)]));let last=await look(),same=0;for(const t=Date.now();same<3&&Date.now()-t<limit;){await this.page.waitForTimeout(70);const now=await look();same=now===last?same+1:0;last=now;}}
 async fit(){await this.still();this.fitted='before '+await this.frame();await this.type('FIT');await this.says(/View fitted/);this.fitted+=', fitted '+await this.frame();await this.still();await this.wheel(120);await this.wheel(120);this.fitted+=', zoomed '+await this.frame();}
 /** Over the middle of the view: a point of the drawing can lie behind a panel, which then takes the wheel. */
 async wheel(d){const p=await this.page.evaluate(()=>{const r=document.getElementById('hifi-viewer-canvas').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};}),before=await this.unit();await this.page.mouse.move(p.x,p.y);await this.page.mouse.wheel(0,d);await this.until(()=>this.unit(),u=>Math.abs(u/before-1)>.005,'the wheel to zoom',4000);await this.still();}
 idle(){return this.page.waitForTimeout(700);}
 says(want){return this.until(()=>this.page.evaluate(()=>document.getElementById('hifi-status-text').textContent),t=>want.test(t),'a message like '+want,3000);}
 selected(n){return this.until(()=>this.page.evaluate(()=>window.__cadSession.selectionManager.getIds().length),c=>c===n,n+' picked objects',3000);}
 hidden(names){return this.until(()=>this.page.evaluate(()=>window.__cadSession.document.getAllLayers().filter(l=>l.off||l.frozen).map(l=>l.name)),l=>JSON.stringify(l)===JSON.stringify(names),'hidden layers '+names,3000);}
 shown(sel,want){return this.until(()=>this.page.evaluate(s=>[...document.querySelectorAll(s)].some(e=>e.checkVisibility()),sel),v=>v===want,sel+' on the screen',4000);}
 aid(name,want){return this.until(()=>this.page.evaluate(n=>window.__cadCoordinator.getSnapController()[n],name),v=>v===want,name+' '+want,3000);}
 on(sel){return this.page.evaluate(s=>{const e=document.querySelector(s),b=e?.getBoundingClientRect();return e?.getAttribute('aria-expanded')+'/'+Boolean(e?.closest('.collapsed'))+'/'+Math.round(b?.x);},sel);}
 async download(run){const [d]=await Promise.all([this.page.waitForEvent('download',{timeout:15000}),run()]);return {name:d.suggestedFilename(),text:readFileSync(await d.path(),'utf8')};}
 async until(look,ok,what,limit=8000){if(typeof ok==='string')[ok,what]=[Boolean,ok];const t=Date.now();for(;;){const v=await look();if(ok(v)!==false&&(ok(v)===undefined||ok(v)))return v;if(Date.now()-t>limit)throw Error('Waited for '+what+'. Last seen: '+JSON.stringify(v)?.slice(0,200));await this.page.waitForTimeout(60);}}
}
/** Shows or hides the macro terminal with its own button. */
const tray=async(page,open)=>{if(await page.evaluate(()=>document.getElementById('hifi-macro-tray').classList.contains('open'))!==open){await page.locator('#hifi-btn-macro-toggle').click();await page.waitForTimeout(350);await page.waitForFunction(()=>!document.getElementById('hifi-macro-tray').getAnimations().length);/* a computer that draws late has the tray still closing after that time */}if(open)await page.locator('#macro-input').waitFor();};
const macroLine=async(page,line,ids)=>{
 const text=line.replace(/\$(\d+)/g,(_,n)=>ids[n-1]),before=await page.evaluate(()=>document.getElementById('macro-output').childElementCount);
 await page.fill('#macro-input',text);await page.press('#macro-input','Enter');
 await page.waitForFunction(n=>{const o=[...document.getElementById('macro-output').children].slice(n).map(e=>e.textContent);return o.some(t=>/^[✓✗•]/.test(t));},before,{timeout:10000});
 await page.waitForFunction(()=>!window.__cadSession?.getTransactionStatus?.().pending);
 const said=await page.evaluate(n=>[...document.getElementById('macro-output').children].slice(n).map(e=>e.textContent),before),bad=said.find(t=>t.startsWith('✗'));
 if(bad)throw Error(text+' '+bad);return said.join(' ');
};
const blank=page=>page.evaluate(()=>{const c=window.__cadCoordinator,s=c.getSnapController();c._deactivateAllTools();c.newBlankDocument('audit.dxf');s.setSnapEnabled(true);s.setGridEnabled(false);s.setOrthoEnabled(false);s.setPolarEnabled(false);});
async function setUp(page,c){await tray(page,true);await blank(page);const ids=[];for(const line of c.setup||[]){await macroLine(page,line,ids);ids.length=0;ids.push(...(await read(page)).map(e=>e.id));}return ids;}
const steps=(kind,n)=>Array.from({length:n},()=>kind);
const wants=(c,state,before,tol)=>{if(typeof c.want==='function')c.want(state,{tol});else compare(c.want===SAME?before:c.want,state,tol,'wrong result');};

async function onScreen(t,c){
 const {page}=t,row={};t.toolId=c.tool;t.fitted='';
 await setUp(page,c);await tray(page,false);if(c.fit)await t.fit();
 const before=await read(page),tol=c.exact?1e-6:1.6*await t.unit();
 await c.screen(t);await page.keyboard.press('Escape');await page.keyboard.press('Escape');await t.settle();
 const done=await read(page);if(shots&&c.shot!==false)await page.screenshot({path:`${shots}/${c.tool}-${c.name.replace(/\W+/g,'-')}.png`});
 wants(c,done,before,tol);row.state=done;row.tol=tol;
 const n=c.steps??1;
 try{
  for(const _ of steps('z',n))await t.key('Control+z');if(n)compare(before,await read(page),1e-6,'after Undo');
  for(const _ of steps('y',n))await t.key('Control+y');if(n)compare(done,await read(page),1e-6,'after Redo');row.undo=n?'passed':'not needed';
 }catch(e){row.undo='failed: '+e.message;}
 try{
  const file=await t.download(()=>t.key('Control+s'));
  await page.setInputFiles('#hifi-input-pcf',{name:'again.dxf',mimeType:'application/dxf',buffer:Buffer.from(file.text)});
  await page.waitForFunction(()=>window.__cadSession.sourceName==='again.dxf',null,{timeout:10000});await t.settle();
  compare(done,await read(page),1e-5,'after Save and Open');row.file='passed';
 }catch(e){row.file='failed: '+e.message;}
 return row;
}
async function byMacro(t,c,screen){
 const {page}=t,ids=await setUp(page,c),before=await read(page);let said='';
 for(const line of c.macro)said+=await macroLine(page,line,ids)+' ';
 const state=await read(page);wants(c,state,before,.01);
 if(c.macroSays&&!c.macroSays.test(said))throw Error('The terminal said: '+said.slice(0,200));
 if(c.macroSelected)await t.selected(c.macroSelected);
 if(screen?.state&&c.compare!==false)compare(state,screen.state,screen.tol,'macro and screen differ');
 const n=c.macroSteps??c.steps??1;
 for(const _ of steps('u',n))await macroLine(page,'UNDO',ids);if(n)compare(before,await read(page),1e-6,'after macro UNDO');
 for(const _ of steps('r',n))await macroLine(page,'REDO',ids);if(n)compare(state,await read(page),1e-6,'after macro REDO');
}
const attempt=async(run,page,t)=>{try{return {ok:true,value:await run()};}catch(e){await page.keyboard.press('Escape').catch(()=>{});await page.evaluate(()=>{for(const d of document.querySelectorAll('dialog[open]'))d.close();window.__cadCoordinator?._deactivateAllTools?.();}).catch(()=>{});return {ok:false,error:String(e.message).split('\n')[0].slice(0,700)};}};

const queue=CASES.filter(c=>!only||only.includes(c.tool)),results=[];
await Promise.all(Array.from({length:Math.min(WORKERS,queue.length)},async(_,w)=>{
 const {page,context,errors}=await openEditor(browser,site.url,{width:1600,height:1000});page.setDefaultTimeout(8000);const t=new Hand(page,{seed:w+3});
 while(queue.length){
  const c=queue.shift(),row={tool:c.tool,name:c.name,at:CASES.indexOf(c)},seen=errors.length,began=Date.now();results.push(row);
  const screen=await attempt(()=>onScreen(t,c),page,t);row.screen=screen.ok?'passed':'failed: '+screen.error;row.undo=screen.value?.undo||'not reached';row.file=screen.value?.file||'not reached';
  const macro=c.macro?await attempt(()=>byMacro(t,c,screen.value),page,t):null;row.macro=macro?macro.ok?'passed':'failed: '+macro.error:'no macro: '+c.why;
  if(errors.length>seen)row.errors=errors.slice(seen).map(e=>e.slice(0,200));row.ms=Date.now()-began;
  if(!screen.ok&&shots)await page.screenshot({path:`${shots}/failed-${c.tool}-${c.name.replace(/\W+/g,'-')}.png`}).catch(()=>{});
 }
 await context.close();
}));
await browser.close();site.close();results.sort((a,b)=>a.at-b.at);
const failed=r=>['screen','undo','file','macro'].filter(k=>r[k].startsWith('failed')||r[k]==='not reached').concat(r.errors?['page error']:[]);
for(const r of results){const bad=failed(r);console.log((bad.length?'not ok - ':'ok - ')+r.tool+': '+r.name+(bad.length?'':' ('+r.ms+' ms)'));for(const k of ['screen','undo','file','macro'])if(r[k]!=='passed')console.log('    '+k+' '+r[k]);for(const e of r.errors||[])console.log('    page error '+e);}
const bad=results.filter(r=>failed(r).length);
console.log(`${results.length-bad.length} of ${results.length} passed`);
console.log('AUDIT-JSON '+JSON.stringify(results.map(({at,ms,...r})=>r)));
if(shots)writeFileSync(shots+'/results.json',JSON.stringify(results,null,1));
process.exit(bad.length&&!report?1:0);
