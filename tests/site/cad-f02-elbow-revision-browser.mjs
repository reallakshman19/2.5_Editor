// Prepared authoritative two-elbow input; actual visible select/change/apply/export/undo.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {openBrowser,openEditor,openProject,option,serve} from './harness.mjs';
import {Person} from '../designer/person.mjs';
import {newEngine,drawLine,routeOf,at} from '../designer/models.mjs';
import {projectFile} from '../designer/files.mjs';
import {loadCatalogue} from '../designer/catalogue.mjs';
import {pipeCatalogueProperties} from '../../core/engineering/catalogue-authoring.js';
const site=await serve(option('--site','reports/site')),browser=await openBrowser({plain:true}),out=option('--shots','reports/cad-fixes');
await mkdir(out,{recursive:true});
const {byId}=await loadCatalogue(),engine=newEngine();
await drawLine(engine,{id:'R',points:[at(0,0,0),at(3000,0,0),at(3000,2000,0),at(4500,2000,0)],spec:pipeCatalogueProperties({},byId('PIPE|NPS4|SCH40')),elbow:'SR'});
const file=projectFile(engine,'sr-elbows'),initial=routeOf(engine,'R').engineering.filter(x=>x.type==='ELBOW'),first=initial[0],second=initial[1];
const e=await openEditor(browser,site.url),{page,context,errors}=e,me=new Person(page,{shake:0});
try{
 await openProject(page,file,1);await page.keyboard.press('Escape');await page.locator('#hifi-btn-fit-main').click();await page.waitForTimeout(300);
 // Fit Arc midpoint is independently constructed from 102 mm, not copied from candidate projection.
 const mid=[2898+102/Math.sqrt(2),102-102/Math.sqrt(2),0];await me.click(await me.at(mid));
 await me.until(()=>me.picked(),ids=>ids.length===1&&ids[0]===first.id,'first SR only');
 const change=page.getByRole('button',{name:'Change selection',exact:true}).locator('visible=true');
 await me.press(change,'Change');const panel=page.locator('.change-panel');await panel.getByLabel('Elbow',{exact:true}).waitFor();
 await panel.getByLabel('Elbow',{exact:true}).selectOption('LR');
 await me.until(()=>panel.innerText(),x=>/One undo step/.test(x),'LR preview');
 await page.screenshot({path:out+'/sr-lr-preview.png'});
 await panel.getByRole('button',{name:'Apply',exact:true}).click();
 const after=await me.until(()=>me.model(),m=>m.routes[0].engineering.find(c=>c.id===first.id).payload.subtype==='LR','LR applied');
 const r=after.routes[0],part=r.engineering.find(x=>x.id===first.id);assert.deepEqual(r.engineering.find(x=>x.id===second.id),second);
 const id=part.payload.catalogueRecordId;assert.ok(id.startsWith('FITTING|'));assert.notEqual(part.payload.custom?.['CATALOGUE-RECORD-ID'],'PIPE|NPS4|SCH40');
 await page.getByRole('button',{name:'Export',exact:true}).click();const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#hifi-btn-export-pcf').click()]);const text=await readFile(await d.path(),'utf8');assert.ok(text.includes('ITEM-CODE '+id));await writeFile(out+'/sr-lr.pcf',text);
 await page.screenshot({path:out+'/sr-lr-applied.png'});
 await page.keyboard.press('Control+z');await me.until(()=>me.model(),m=>m.routes[0].engineering.find(c=>c.id===first.id).payload.subtype==='SR','undo');
 assert.deepEqual(errors,[]);const receipt={first:first.id,second:second.id,catalogueRecordId:id,secondUnchanged:true,pcfItemCode:id,undo:true};await writeFile(out+'/cad-f02-browser.json',JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt,null,2));
}finally{await context.close();engine.dispose();await browser.close();site.close();}
