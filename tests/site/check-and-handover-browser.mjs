/**
 * Check and hand-over on the built site, with the complete piping job of the audit.
 *  - Check shows the three open ends and a planted fault in plain words, and Show picks the part.
 *  - The material list opens with the ten-column buying list; its file has the same rows.
 *  - The PCF of the job opens again as a model that can be edited, with the same lines, parts and pipe length.
 *  - Plan Studio shows no steel checks for a model of pipe.
 *   node tests/site/check-and-handover-browser.mjs --site reports/site [--shots folder]
 */
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {download,openBrowser,openEditor,openProject,option,serve} from './harness.mjs';
import {projectFile} from '../designer/files.mjs';
import {modelState} from './smart-2d-tools-state.mjs';
import {buildCompleteJob} from '../job/complete-job.mjs';

const site=await serve(option('--site','_site')),browser=await openBrowser(),shots=option('--shots',null),done=text=>console.log('ok - '+text);if(shots)mkdirSync(shots,{recursive:true});
const INNER_ID=/[0-9a-f]{8}-[0-9a-f]{4}/;
// Bolts are left out: a flange set of the editor holds its own, a PCF names them one by one.
const facts=async page=>{
 const {parts,model}=await page.evaluate(()=>{const e=window.__viewerShell.getRouteEngine();return {parts:e.getDerivedComponents(),model:e.getState().model};}),s=modelState({parts,model}),count={};
 for(const c of parts)if(c.type!=='BOLT')count[c.type]=(count[c.type]||0)+1;
 return {count,pipe:Math.round(s.pipeMm*10)/10,lines:[...new Set(model.routes.map(r=>r.spec?.pipelineRef||r.spec?.pipeline))].sort()};
};
try{
 const job=await buildCompleteJob();await job.run('POLYLINE 0,9000,0 2000,9000,0 PIPELINE=L-900 SIZE=150 SCHEDULE=40 RATING=150');await job.run('POLYLINE 2003,9000,0 4000,9000,0 PIPELINE=L-900 SIZE=150 SCHEDULE=40 RATING=150');
 const faulty=projectFile(job.engine,'faulty'),routes=job.engine.getRoutes().length,{page,errors}=await openEditor(browser,site.url);page.setDefaultTimeout(15000);await openProject(page,faulty,routes);

 await page.evaluate(()=>document.getElementById('hifi-btn-engineering-diagnostics').click());
 const check=page.locator('dialog.engineering-dialog--diagnostics[open]');await check.waitFor();const gap=check.locator('tr[data-finding="ENDS_NOT_JOINED"]');await gap.first().waitFor();
 await page.waitForFunction(()=>/things? to look at/.test(document.querySelector('.engineering-check-result')?.textContent||'')&&!/so far/.test(document.querySelector('.engineering-check-result').textContent));
 const said=await check.innerText();if(shots)await page.screenshot({path:shots+'/check.png'});
 assert.match(said,/L-900/);assert.match(said,/3 mm/);assert.doesNotMatch(said,INNER_ID);assert.doesNotMatch(said,/[A-Z]+_[A-Z]+/,'no code words');
 await gap.first().getByRole('button',{name:'Show',exact:true}).click();await check.waitFor({state:'detached'});
 assert.ok((await page.evaluate(()=>[...window.__viewerShell.getSharedSelection()].length))>0,'Show picks the part');done('Check names the fault with its line and place, and shows the part');

 const clean=await buildCompleteJob();await openProject(page,projectFile(clean.engine,'job'),clean.engine.getRoutes().length);const start=await facts(page);
 await page.evaluate(()=>document.getElementById('hifi-btn-engineering-inventory').click());
 const list=page.locator('dialog.engineering-dialog--report[open]');await list.waitFor();const save=list.getByRole('button',{name:'Download buying list (CSV)'});await save.waitFor();
 const heads=await list.locator('table').first().locator('thead th').allTextContents();assert.equal(heads.length,10,heads.join());if(shots)await page.screenshot({path:shots+'/buying-list.png'});
 const [file]=await Promise.all([page.waitForEvent('download'),save.click()]),csv=readFileSync(await file.path(),'utf8');for(const h of heads)assert.ok(csv.includes(h),h);
 for(const row of await list.locator('table').first().locator('tbody tr').all())assert.ok(csv.includes((await row.locator('td').nth(1).textContent()).trim().slice(0,12)),'every row is in the file');
 await list.getByRole('button',{name:'Close',exact:true}).last().click();await list.waitFor({state:'detached'});done('the buying list has ten columns on screen and in its file');

 const pcf=await download(page,'hifi-btn-export-pcf'),text=pcf.bytes.toString();assert.match(text,/^PIPELINE-REFERENCE L-101/m);assert.ok(Math.max(...text.split(/\r?\n/).map(l=>l.length))<=132);assert.doesNotMatch(text,/^\s*\{/m);
 const back=await openEditor(browser,site.url);back.page.setDefaultTimeout(15000);await back.page.setInputFiles('#hifi-input-pcf',{name:'from-elsewhere.pcf',mimeType:'text/plain',buffer:Buffer.from(text)});
 await back.page.waitForFunction(()=>window.__viewerShell.getRouteEngine().getRoutes().length>0);await back.page.waitForTimeout(500);assert.deepEqual(await facts(back.page),start);if(shots)await back.page.screenshot({path:shots+'/pcf-opened.png'});
 const moved=await back.page.evaluate(async()=>{
  const e=window.__viewerShell.getRouteEngine(),r=e.getRoutes()[0],was=JSON.stringify(e.getState().model.routes);
  await e.executeAsync({id:'edit',type:'SET_ENGINEERING_PROPERTY',payload:{routeId:r.id,key:'fluid',value:'WATER'},meta:{source:'test'}});const changed=JSON.stringify(e.getState().model.routes)!==was;await e.undoAsync();return {changed,same:JSON.stringify(e.getState().model.routes)===was};
 });assert.equal(moved.changed,true);assert.equal(moved.same,true);
 assert.deepEqual(back.errors,[]);done('the PCF opens again as a model with the same lines, parts and pipe length');

 await page.evaluate(()=>document.getElementById('hifi-btn-plan-studio').click());const plan=page.frameLocator('.plan-studio-dialog iframe');await plan.locator('#syncEditorAllBtn').click();
 await plan.locator('#ruleGateBadge').filter({hasText:'No steel in this model'}).waitFor();assert.equal(await plan.locator('#kpiRolled').isVisible(),false);assert.equal(await plan.locator('#quickClickActions').isVisible(),false);if(shots)await page.screenshot({path:shots+'/plan-pipe.png'});
 await plan.locator('#sampleSwitch [data-sample="sample4"]').click();assert.equal(await plan.locator('#kpiRolled').isVisible(),true);done('Plan Studio shows steel checks only when there is steel');
 assert.deepEqual(errors,[]);
}finally{await browser.close();site.close();}
