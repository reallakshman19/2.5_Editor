// A browser without WebGL can't show the drawing. The page has to say so instead of "Ready".
//   node tests/site/start-problem-browser.mjs --site reports/site
import assert from 'node:assert/strict';
import {openBrowser,option,serve} from './harness.mjs';
const site=await serve(option('--site','_site')),browser=await openBrowser({plain:true}),page=await browser.newPage();
await page.addInitScript(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...rest){return /webgl/i.test(kind)?null:get.call(this,kind,...rest);};});
await page.goto(site.url);
const box=page.locator('#hifi-start-problem');await box.waitFor({timeout:30000});
assert.match(await box.innerText(),/WebGL is off or not available/);assert.match(await page.locator('#hifi-status-text').innerText(),/needs 3D graphics/);
await browser.close();site.close();console.log('ok - the page says that 3D graphics are missing');
