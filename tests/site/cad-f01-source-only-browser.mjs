// Actual browser file-input import, visible menu actions and downloaded bytes. No model injection.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {openBrowser,openEditor,option,serve} from './harness.mjs';
const site=await serve(option('--site','reports/site')),browser=await openBrowser({plain:true}),out=option('--shots','reports/cad-fixes');
await mkdir(out,{recursive:true});
const header='ISOGEN-FILES\nUNITS-BORE MM\nUNITS-CO-ORDS MM\nUNITS-WEIGHT KGS\nPIPELINE-REFERENCE P1\n';
const tee='TEE-SET-ON\n    CENTRE-POINT 500 0 0 100\n    BRANCH1-POINT 500 500 0 50 BW\n    SKEY TESO\n';
const pipe='PIPE\n    END-POINT 0 0 0 100\n    END-POINT 1000 0 0 100\n';
const bend='BEND\n    END-POINT -500 0 0 100\n    END-POINT 0 500 500 100\n    CENTRE-POINT 0 0 0\n    CENTRE-POINT 0 500 0\n    SKEY BMFL\n';
const results=[];
async function open(page,name,buffer,project=false){
 await page.locator(project?'#hifi-input-project':'#hifi-input-pcf').setInputFiles({name,mimeType:'application/octet-stream',buffer:Buffer.from(buffer)});
 await page.waitForFunction(()=>{const r=window.__viewerShell.getRouteEngine().getState().model.reference;return !!r?.graph&&Object.keys(r.graph.components||{}).length>0;},null,{timeout:30000});
 await page.waitForTimeout(300);
 await page.getByText(/PCF source-only record\(s\) retained/).first().waitFor({state:'visible',timeout:10000});
}
async function download(page,menu,button){
 await page.getByRole('button',{name:menu,exact:true}).click();
 const [d]=await Promise.all([page.waitForEvent('download',{timeout:30000}),page.locator(button).click()]);
 return readFile(await d.path());
}
try{
 for(const [name,body,raw] of [['tee-only',tee,tee],['tee-before',tee+pipe,tee],['tee-after',pipe+tee,tee],['two-centres',bend,bend]]){
  const {page,context,errors}=await openEditor(browser,site.url);await open(page,name+'.pcf',header+body);
  const actual=await page.evaluate(()=>{const g=window.__viewerShell.getRouteEngine().getState().model.reference.graph;return Object.values(g.components).map(c=>({type:c.type,diagnostics:c.diagnostics,anchorIds:c.anchorIds,source:c.derived?.pcfSource,attributes:c.attributes}));});
  const held=actual.filter(c=>c.type==='PCF_SOURCE_RECORD');assert.equal(held.length,1);assert.equal(held[0].anchorIds.length,0);assert.ok(held[0].diagnostics.some(x=>x.includes('not evaluated')));
  for(const c of actual.filter(x=>x.type==='PIPE'))assert.notEqual(c.attributes.SKEY,'TESO');
  const pcf=await download(page,'Export','#hifi-btn-export-pcf');assert.ok(pcf.toString().includes(raw));await writeFile(out+'/'+name+'.pcf',pcf);
  const native=await download(page,'File','#hifi-btn-project-save');await writeFile(out+'/'+name+'.solidplan',native);
  await page.screenshot({path:out+'/'+name+'.png'});
  const next=await openEditor(browser,site.url);await open(next.page,name+'.solidplan',native,true);
  const out2=await download(next.page,'Export','#hifi-btn-export-pcf');assert.ok(out2.toString().includes(raw));assert.deepEqual(errors,[]);assert.deepEqual(next.errors,[]);
  results.push({name,sourceOnly:held.length,anchors:0,warning:held[0].diagnostics,pcfRetained:true,nativeReopenRetained:true});
  await next.context.close();await context.close();
 }
 console.log(JSON.stringify(results,null,2));await writeFile(out+'/cad-f01-browser.json',JSON.stringify(results,null,2));
}finally{await browser.close();site.close();}
