/**
 * Spoiled files leave the open drawing and the open model as they were, and work that was not
 * saved is offered again after the page was closed.
 *   node tests/site/damaged-files-browser.mjs --site _site
 */
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {frame,drawLine,openBrowser,openEditor,openProject,option,ready,serve,download} from './harness.mjs';
import {drawing,spoiled} from '../spoiled/files.mjs';

const site=await serve(option('--site','_site')),browser=await openBrowser(),done=text=>console.log('ok - '+text),shots='reports/damaged-files';mkdirSync(shots,{recursive:true});
const click=(page,id)=>page.evaluate(id=>document.getElementById(id).click(),id),newDrawing=async page=>{await click(page,'hifi-btn-new-dxf');await page.waitForFunction(()=>window.__cadCoordinator.session.hasDocument());};
const drawn=page=>page.evaluate(()=>{const s=window.__cadCoordinator.session;return {name:s.sourceName,entities:s.document?.entities.length??null,dirty:s.isDirty()};});
const routes=page=>page.evaluate(()=>window.__viewerShell.getRouteEngine().getState().model.routes.length),status=page=>page.locator('#hifi-status-text').innerText();
const more=[['cut.uxml',Buffer.from('<?xml version="1.0"?><UXML><Components><Component'),/its end is missing/],['other.uxml',Buffer.from('<?xml version="1.0"?><note>hello</note>'),/does not hold what its name says/],['cut.sjson',Buffer.from('[{"type":"BRANCH","name":'),/its end is missing/]];
const files=[...spoiled,...more];

async function refused(kind){
 const {page,context,errors}=await openEditor(browser,site.url);
 if(kind==='drawing'){await newDrawing(page);await drawLine(page);}else await openProject(page);
 const state=async()=>JSON.stringify([kind==='drawing'?await drawn(page):null,await routes(page)]),before=await state();
 for(const [name,buffer,says,left] of files){
  await page.setInputFiles('#hifi-input-pcf',{name,mimeType:'application/octet-stream',buffer});
  if(kind==='drawing'&&/\.dxf$/.test(name))await page.locator('.unsaved-work-dialog').getByRole('button',{name:"Don't save"}).click();
  await page.waitForFunction(n=>{const t=document.getElementById('hifi-status-text').textContent;return t.includes(n)&&/^Load failed|was not opened/.test(t);},name,{timeout:20000}).catch(async()=>assert.fail(name+': '+await status(page)));
  const text=await status(page);assert.match(text,says,name);assert.match(text,/Your open work was not changed/,name);assert.equal(await state(),before,name);
  if(/\.(dxf|pcf)$/.test(name)){
   const dialog=page.locator('.damaged-file-dialog');await dialog.waitFor();assert.ok((await dialog.innerText()).includes(name+' was not opened'));
   assert.equal(await dialog.getByRole('button',{name:'Open them as a new copy'}).count(),left?1:0,name);
   if(name==='cut-90.dxf')await page.screenshot({path:shots+'/damaged-'+kind+'.png'});
   await dialog.getByRole('button',{name:'Close'}).click();await dialog.waitFor({state:'detached'});
  }
 }
 assert.deepEqual(errors,[]);done(files.length+' spoiled files leave the open '+kind+' as it was');
 // The part that can still be read opens beside the damaged file, under a name of its own.
 await page.setInputFiles('#hifi-input-pcf',{name:'rack.dxf',mimeType:'application/dxf',buffer:drawing.subarray(0,Math.floor(drawing.length*.9))});
 if(kind==='drawing')await page.locator('.unsaved-work-dialog').getByRole('button',{name:"Don't save"}).click();
 await page.getByRole('button',{name:'Open them as a new copy'}).click();
 await page.waitForFunction(()=>window.__cadCoordinator.session.sourceName==='rack (readable part).dxf');assert.equal((await drawn(page)).entities,69);if(kind==='model')assert.equal(await routes(page),11);
 assert.deepEqual(errors,[]);done('The readable part opens as a new copy over the '+kind);await context.close();
}
async function closed(){
 const {page,context,errors,dialogs}=await openEditor(browser,site.url);
 assert.equal(await page.locator('.recovery-offer').count(),0);
 const move=p=>p.evaluate(async()=>{const e=window.__viewerShell.getRouteEngine();await e.executeAsync({type:'EDIT_STEEL_MEMBERS',payload:{operation:'move',routeIds:['C1'],delta:{x:100,y:0,z:0},joined:'FOLLOW'}});}),x=p=>p.evaluate(()=>window.__viewerShell.getRouteEngine().getState().model.routes.find(r=>r.id==='C1')?.nodes[0].x);
 await openProject(page);await page.waitForTimeout(1500);
 // An opened project that was not changed is on a file already.
 await page.mouse.click(500,450);await page.reload();await ready(page);assert.deepEqual(dialogs,[]);await page.waitForTimeout(1500);assert.equal(await page.locator('.recovery-offer').count(),0);done('Nothing is asked or offered when nothing was changed');
 await openProject(page);await move(page);assert.equal(await x(page),100);await newDrawing(page);await drawLine(page);await drawLine(page,'LINE 0,0 500,1000');
 // The browser goes away three seconds after the last change, with no chance to save.
 await page.waitForTimeout(3000);await page.close({runBeforeUnload:false});
 const next=await context.newPage(),faults=[],asked=[];next.on('pageerror',e=>faults.push(e.message));next.on('dialog',d=>{asked.push(d.type());d.accept();});await next.goto(site.url);await ready(next);
 const card=next.locator('.recovery-offer');await card.waitFor({timeout:15000});const words=await card.innerText();assert.match(words,/Unsaved work from last time/);assert.match(words,/Drawing drawing-2d\.dxf, .*\d/);assert.match(words,/Model Steel frame sample, .*\d/);await next.screenshot({path:shots+'/offer.png'});
 await card.locator('[data-recover=model]').click();await next.waitForFunction(()=>window.__viewerShell.getRouteEngine().getState().model.routes.length===11);assert.equal(await x(next),100);
 await card.locator('[data-recover=draw]').click();await next.waitForFunction(()=>window.__cadCoordinator.session.document?.entities.length===2);assert.equal((await drawn(next)).dirty,true);await card.waitFor({state:'detached'});
 done('A closed browser offers the drawing and the model with their last changes');
 // Leaving asks in Smart 2D Model too, until the model is on a file.
 await click(next,'hifi-btn-export-dxf').catch(()=>{});await next.waitForTimeout(500);await click(next,'hifi-btn-piping');await next.waitForFunction(()=>!window.__cadCoordinator.session.hasDocument());
 await next.mouse.click(500,450);await next.keyboard.press('Escape');await next.waitForTimeout(1500);await next.reload();await ready(next);assert.deepEqual(asked,['beforeunload']);done('Leaving Smart 2D Model asks when the model is not saved');
 // The offer never lies over new work: it goes with the first change and is back at the next start.
 await card.waitFor({timeout:15000});await newDrawing(next);await card.waitFor({state:'detached'});await next.reload();await ready(next);
 await card.waitFor({timeout:15000});await card.getByRole('button',{name:'Not now'}).click();await card.waitFor({state:'detached'});await next.reload();await ready(next);await next.waitForTimeout(1500);assert.equal(await card.count(),0);
 await click(next,'hifi-btn-project-recover');const list=next.locator('dialog').filter({hasText:'Recover authored piping project'});await list.waitFor();assert.ok(await list.locator('option').count()>0);await next.screenshot({path:shots+'/recover.png'});await list.getByRole('button',{name:'Cancel'}).click();done('Not now is remembered, and File > Recover still lists the copies');
 await openProject(next);await move(next);await download(next,'hifi-btn-project-save');await next.waitForTimeout(1500);asked.length=0;await next.mouse.click(500,450);await next.reload();await ready(next);assert.deepEqual(asked,[]);await next.waitForTimeout(1500);assert.equal(await card.count(),0);done('A saved model is neither asked about nor offered');
 assert.deepEqual([...errors,...faults],[]);await context.close();
}
await refused('drawing');await refused('model');await closed();
await browser.close();site.close();
