/**
 * Safe changes on the built site. The model is the finished line L-101 with the frame of the designer jobs.
 *  - The class preview names every joint that would no longer agree.
 *  - A change of size, and a change of columns, run through the browser's worker and give the model of the engine tests.
 *  - A class is filled from a company's class list, the pressure limits and the materials of the parts, and saved.
 *   node tests/site/safe-changes-browser.mjs --site reports/site [--shots folder]
 */
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {openBrowser,openEditor,openProject,option,serve} from './harness.mjs';
import {lineAndFrame} from '../designer/files.mjs';
import {loadCatalogue} from '../designer/catalogue.mjs';
import {planPartChange} from '../../core/engineering/part-change-plan.js';
import {partsAgree} from '../../core/engineering/parts-agree.js';
import {createCommand,CommandTypes} from '../../editor/command-types.js';

const site=await serve(option('--site','_site')),browser=await openBrowser(),done=text=>console.log('ok - '+text),shots=option('--shots',null);
const plain=v=>JSON.parse(JSON.stringify(v)),model=page=>page.evaluate(()=>{const m=window.__viewerShell.getRouteEngine().getState().model;return {routes:m.routes,connections:m.connections};});
try{
 const {engine,file,routes}=await lineAndFrame(),{page,errors}=await openEditor(browser,site.url,{deviceScaleFactor:shots?2:1});page.setDefaultTimeout(10000);await openProject(page,file,routes);
 const start=await model(page),first=start.routes;

 // The class panel of today: a class that only gives the pipe size.
 await page.evaluate(()=>window.__viewerShell.getRouteEngine().executeNetwork({type:'saveSpecification',specId:'BIG',values:{size:'200',schedule:'40',rating:'150',catalogueRules:[{component:'PIPE',size:'200',fields:{schedule:'40'}}]}}));
 await page.evaluate(()=>{const r=window.__viewerShell.getRouteEngine().getRoutes().find(r=>r.id==='L-101');window.__viewerShell.setSharedSelection(['route:'+r.id+':seg:'+r.segments[2].id]);});
 const panel=page.locator('details',{has:page.locator('summary',{hasText:'Project piping specifications'})}).last(),last=page.locator('summary',{hasText:'Class-wide source replacement preview'}).last();
 await last.waitFor({state:'attached'});await last.evaluate(e=>{for(let d=e.parentElement;d;d=d.parentElement)if(d.tagName==='DETAILS')d.open=true;});
 // At this width the inspector starts closed.
 if(await page.locator('#hifi-inspector-shell.collapsed').count())await page.locator('#hifi-inspector-toggle').click();await last.waitFor();
 await panel.locator('select').filter({has:page.locator('option',{hasText:'BIG'})}).first().selectOption({label:await panel.locator('option',{hasText:'BIG'}).first().textContent()});
 const preview=page.locator('details',{has:page.locator('summary',{hasText:'Class-wide source replacement preview'})}).last();
 await preview.locator('select').selectOption('assignSpecification');await panel.getByLabel('Keep existing route overrides').uncheck();
 await preview.getByRole('button',{name:'Preview actual source replacements'}).click();
 await page.waitForFunction(()=>/NOT FOLLOWING|lines?, \d+ part/.test([...document.querySelectorAll('details pre')].map(p=>p.textContent).join()));
 const text=(await preview.locator('pre').textContent());assert.match(text,/^NOT FOLLOWING: \d+ joints would no longer agree/);assert.match(text,/L-101 pipe 3 is DN 200, HV-07 is DN 150/);assert.match(text,/L-101 pipe 2 is DN 200, L-101 elbow 1 is DN 150/);assert.doesNotMatch(text,/[0-9a-f]{8}-[0-9a-f]{4}/,'no internal IDs');
 if(shots){await preview.locator('pre').scrollIntoViewIfNeeded();await page.screenshot({path:shots+'/class-preview.png'});}
 assert.ok(isDeepStrictEqual((await model(page)).routes,first),'a preview changes nothing');done('the class preview names the joints that would no longer agree');

 // J3 through the worker of the browser, against the engine without a screen.
 const plan=await planPartChange(engine.getState().model,{parts:[{routeId:'L-101',id:engine.getRoutes().find(r=>r.id==='L-101').segments[2].id}],scope:'LINE',to:{size:'200'}},(await loadCatalogue()).resolver);assert.equal(plan.blocked,false);
 await engine.executeNetwork(plan.command);const sent=plain(plan.command),took=await page.evaluate(async c=>{const t=performance.now(),r=await window.__viewerShell.getRouteEngine().executeNetwork(c);return {ms:performance.now()-t,warnings:r?.warnings};},sent);
 assert.deepEqual((await model(page)).routes,plain(engine.getRoutes()));assert.deepEqual(took.warnings,['5 supports made for DN 150 kept: check them']);done('DN 150 to DN 200 through the worker gives the same model ('+Math.round(took.ms)+' ms)');

 // J9, columns: every beam end is cut again in the same step.
 const columns={operation:'assign',routeIds:engine.getRoutes().filter(r=>r.id.startsWith('steel:C')).map(r=>r.id),values:{section:'UC 254x254x73'}};
 await engine.executeAsync(createCommand(CommandTypes.EDIT_STEEL_MEMBERS,columns,{source:'test'}));
 await page.evaluate(p=>window.__viewerShell.getRouteEngine().executeAsync({id:'steel-test',type:'EDIT_STEEL_MEMBERS',payload:p,meta:{source:'test'}}),columns);
 const after=await model(page);assert.deepEqual(after.routes,plain(engine.getRoutes()));assert.deepEqual(partsAgree({...engine.getState().model,...after}).map(f=>f.kind),Array(5).fill('SUPPORT'));done('new columns through the browser: every beam end is cut again');
 for(let i=0;i<2;i++)await page.evaluate(()=>window.__viewerShell.getRouteEngine().undoAsync());assert.ok(isDeepStrictEqual((await model(page)).routes,first));done('two undo steps give the start');

 // A class from a list of classes, the limits of its flanges and the materials of its parts.
 await page.evaluate(()=>{const s=window.__viewerShell,r=s.getRouteEngine().getRoutes().find(r=>r.id==='L-101');s.setSharedSelection([],null);s.setSharedSelection(['route:'+r.id+':seg:'+r.segments[0].id]);});
 const list=page.getByLabel('Piping class list file').last();await list.waitFor({state:'attached'});await list.evaluate(e=>{for(let d=e.parentElement;d;d=d.parentElement)if(d.tagName==='DETAILS')d.open=true;});await list.waitFor();
 const rows=[['2','80'],['6','40'],['8','40']].map(([Size,SCH])=>({'Piping Class':'TEST-1',Size,SCH,Material_Name:'ASTM A106-B',Rating:'150',Corrosion:'3 mm'}));
 await list.setInputFiles({name:'classes.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(rows))});
 const said=text=>page.waitForFunction(t=>[...document.querySelectorAll('details p[aria-live]')].some(p=>p.textContent.includes(t)),text);
 await said('1 class read');await page.locator('[data-action=fill-class-list]').last().click();await said('For DN 150 the list allows SCH 40 in ASTM A106-B');
 await page.locator('[data-action=fill-b16-5]').last().click();await said('Choose the flange material first');
 await page.getByLabel('Flange material group').last().selectOption('1.1');await page.locator('[data-action=fill-b16-5]').last().click();await said('Limits of class 150 filled from -29 to');
 await page.locator('input[data-part=FLANGE]').last().fill('ASTM A105');if(shots){await list.scrollIntoViewIfNeeded();await page.screenshot({path:shots+'/class-sources.png'});}
 await page.getByRole('button',{name:'Save specification defaults'}).last().click();
 await page.waitForFunction(()=>window.__viewerShell.getRouteEngine().getState().model.specifications?.some(s=>s.id==='TEST-1'));
 const saved=await page.evaluate(()=>window.__viewerShell.getRouteEngine().getState().model.specifications.find(s=>s.id==='TEST-1').values);
 assert.deepEqual([saved.rating,saved.material,saved.partMaterials,saved.qualification.sections.map(s=>s.size)],['150','ASTM A106-B',{FLANGE:'ASTM A105'},['DN 50','DN 150','DN 200']]);assert.ok(saved.qualification.service.length>40);assert.match(saved.qualification.source.document,/classes\.json \+ ASME B16\.5/);done('a class filled from a list, the flange limits and the part materials is saved with its sources');
 assert.deepEqual(errors,[]);
}finally{await browser.close();site.close();}
