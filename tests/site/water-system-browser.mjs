import assert from 'node:assert/strict';
import {serve,openBrowser,openEditor,option} from './harness.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
const site=await serve(option('--site','reports/site')),browser=await openBrowser({plain:true});
try{
  const {page,errors}=await openEditor(browser,site.url);
  page.setDefaultTimeout(25000);
  page.removeAllListeners('dialog');
  page.on('dialog',d=>d.accept('Water system'));
  await page.locator('#hifi-btn-piping').click();
  await page.locator('#hifi-btn-equipment-3d').click();
  await page.getByText('Process palette',{exact:true}).click();
  await page.getByText('Insert into model',{exact:true}).click();
  await page.waitForFunction(()=>window.__viewerShell.getRouteEngine().getState().model.components.length===12);
  await page.getByText('Show in canvas',{exact:true}).click();
  await page.locator('#hifi-menu-export-button').click();
  await page.locator('#hifi-btn-export-geometry').click();
  await page.getByText(/Moving parts ·/).waitFor();
  const saved=page.waitForEvent('download');
  await page.getByText('Export Geometry.uxml',{exact:true}).click();
  const xml=readFileSync(await (await saved).path(),'utf8');
  assert.equal(xml.match(/prismatic/g)?.length,2);
  assert.equal(xml.match(/revolute/g)?.length,1);
  assert.deepEqual(errors,[]);
  const destination=option('--save',null);
  if(destination)writeFileSync(destination,xml,{flag:'wx'});
  console.log('Water system geometry exported',xml.length);
}finally{await browser.close();site.close();}
