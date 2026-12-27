import assert from 'node:assert/strict';
import {inspector} from '../inspector-browser.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {serve,openBrowser,openEditor,option} from './harness.mjs';
const site=await serve(option('--site','reports/site')),browser=await openBrowser({plain:true}),out=option('--shots',null);
if(out)await mkdir(out,{recursive:true});
const results=[];
const model=p=>p.evaluate(()=>window.__viewerShell.getRouteEngine().getRoutes());
const measure=(p,id)=>p.evaluate(id=>{const el=document.querySelector(id+' canvas'),r=el.getBoundingClientRect();let clear=0,total=0;for(let i=0;i<40;i++)for(let j=0;j<30;j++){const x=r.x+(i+.5)*r.width/40,y=r.y+(j+.5)*r.height/30;total++;if(document.elementFromPoint(x,y)===el)clear++;}const gross=r.width*r.height/(innerWidth*innerHeight)*100;return {gross,usable:gross*clear/total,window:[innerWidth,innerHeight],canvas:[r.width,r.height]};},id);
try{
 for(const [width,height] of [[1280,720],[1440,900],[1920,1080]]){
  const {page,context,errors}=await openEditor(browser,site.url,{width,height});
  const r={width,height};results.push(r);
  try{await page.locator('#hifi-btn-piping').click();await page.waitForTimeout(400);r.viewer=await measure(page,'#hifi-viewer-canvas');assert.ok(r.viewer.usable>=70,JSON.stringify(r.viewer));
   if(width<=1600){const aperture=()=>page.locator('#hifi-viewer-canvas canvas').boundingBox();const before=await aperture();await inspector(page);assert.deepEqual(await aperture(),before,'Property popup must not shift camera aperture');await inspector(page,false);assert.deepEqual(await aperture(),before);r.inspectorStable=true;}
   await page.locator('#hifi-btn-canvas-focus').click();await page.waitForTimeout(350);r.full=await measure(page,'#hifi-viewer-canvas');assert.ok(r.full.gross>=r.viewer.gross-1);await page.locator('#hifi-btn-canvas-focus').click();await page.waitForTimeout(350);
   await page.locator('#hifi-tab-three-edit').click();await page.waitForFunction(()=>window.__threeEdit?.renderer?._camera);await page.waitForTimeout(300);r.three=await measure(page,'#hifi-three-edit-canvas');assert.ok(r.three.usable>=70,JSON.stringify(r.three));
   if(width===1440){
    const input=page.locator('#hifi-cad-cmd-input');
    await page.keyboard.type('p');await page.keyboard.press('Enter');const panel=page.locator('.three-edit-pipe-draft');await panel.waitFor();await panel.getByLabel('Nominal pipe size').locator('option[value="100"]').waitFor({state:'attached'});
    await panel.getByLabel('Nominal pipe size').selectOption('100');await panel.getByLabel('Pipe schedule').selectOption('40');await panel.getByLabel('Pressure class').fill('150');
    await page.locator('.three-edit-views').getByRole('button',{name:'Top',exact:true}).click();
    await panel.getByLabel('Working plane').selectOption('XY');await panel.getByLabel('Plane offset (mm)').fill('1000');await panel.getByLabel('Cursor grid (mm)').fill('100');
    const screen=point=>page.evaluate(q=>{const rr=window.__threeEdit.renderer,c=rr._renderer.domElement.getBoundingClientRect(),v=rr.projectWorldToNdc(q[0]/1000,q[2]/1000,-q[1]/1000);return [c.left+(v.x+1)*c.width/2,c.top+(1-v.y)*c.height/2];},point);
    const [a,b]=await Promise.all([screen([0,0,1000]),screen([1000,0,1000])]);r.projected=[a,b];assert.ok(a.every(Number.isFinite)&&b.every(Number.isFinite));
    await panel.getByLabel('Cursor grid (mm)').fill('0');
    await page.mouse.move(...a);await page.mouse.down();await page.mouse.move(a[0]+2,a[1]);await page.mouse.up();
    assert.equal(await panel.locator('ol li').count(),1,'A click with slight movement must add only its starting point');
    assert.equal(await panel.getByRole('button',{name:'Finish pipe'}).isDisabled(),true);
    await panel.getByRole('button',{name:'Undo point'}).click();
    await panel.getByLabel('Cursor grid (mm)').fill('100');
    await page.mouse.move(...a);await page.mouse.down();await page.mouse.move(...b,{steps:8});await page.mouse.up();await panel.locator('ol li').nth(1).waitFor();
    await panel.getByLabel('XYZ / @dX,dY,dZ').fill('@0,0,500');await panel.getByLabel('XYZ / @dX,dY,dZ').press('Enter');assert.equal(await panel.locator('ol li').count(),3);
    if(out)await page.screenshot({path:out+'/direct-preview.png'});
    await panel.getByRole('button',{name:'Finish pipe'}).click();await page.waitForFunction(()=>window.__viewerShell.getRouteEngine().getRoutes().length===1);const rr=(await model(page))[0];
    r.direct={coords:rr.nodes.map(n=>[n.x,n.y,n.z]),spec:rr.spec};assert.deepEqual(r.direct.coords,[[0,0,1000],[1000,0,1000],[1000,0,1500]]);assert.equal(rr.spec.custom['CATALOGUE-RECORD-ID'],'PIPE|NPS4|SCH40');
    if(out)await page.screenshot({path:out+'/direct-finished.png'});
    await page.keyboard.press('Control+z');await page.waitForFunction(()=>window.__viewerShell.getRouteEngine().getRoutes().length===0);assert.equal((await model(page)).length,0);
    await page.locator('#hifi-btn-piping').click();await page.waitForTimeout(250);
    await page.keyboard.type('PL');await page.keyboard.press('Enter');const strip=page.locator('.edit-strip');await strip.waitFor();await strip.getByLabel('Size',{exact:true}).selectOption({label:'DN 150'});await strip.getByLabel('Schedule',{exact:true}).selectOption({label:'Sch 40'});
    for(const value of ['0,0,0','@3000,0,0','@0,0,2000','DONE']){await input.fill(value);await input.press('Enter');await page.waitForTimeout(120);}
    await page.waitForFunction(()=>window.__viewerShell.getRouteEngine().getRoutes().length===1);const run=(await model(page))[0];r.run={coords:run.nodes.map(n=>[n.x,n.y,n.z]),spec:run.spec};assert.deepEqual(r.run.coords,[[0,0,0],[3000,0,0],[3000,0,2000]]);assert.equal(run.spec.custom['CATALOGUE-RECORD-ID'],'PIPE|NPS6|SCH40');
   }
   assert.deepEqual(errors,[]);r.pass=true;
  }catch(e){r.failure=e.message;if(out)await page.screenshot({path:out+'/failed-'+width+'.png'}).catch(()=>{});throw e;}finally{r.errors=errors;if(out)await writeFile(out+'/receipts.json',JSON.stringify(results,null,2));console.log(JSON.stringify(r));await context.close();}
 }
}finally{await browser.close();site.close();}
