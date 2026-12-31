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
const placement='FUTURE-SUPPORT\n    CO-ORDS 1 2 3 100\n    SKEY HELD\n    ENGINEERING-ID held-placement\n';
const cross=(branch2='0 -100 0 80 BW')=>'CROSS\n    END-POINT -150 0 0 100 BW\n    END-POINT 150 0 0 100 BW\n    CENTRE-POINT 0 0 0\n    BRANCH1-POINT 0 100 0 80 BW\n'+(branch2===null?'':'    BRANCH2-POINT '+branch2+'\n')+'    SKEY CRBW\n';
const crossCases=[
 ['cross-only',cross(),cross(),header,{pointMm:{x:0,y:-100,z:0},nominalBoreMm:80,endTokens:['BW']}],
 ['cross-distinct',pipe+cross('0 -125 0 50 SW'),cross('0 -125 0 50 SW'),header,{pointMm:{x:0,y:-125,z:0},nominalBoreMm:50,endTokens:['SW']}],
 ['cross-inch',cross('0 -5 0 2SW'),cross('0 -5 0 2SW'),header.replace('UNITS-BORE MM','UNITS-BORE INCH').replace('UNITS-CO-ORDS MM','UNITS-CO-ORDS INCH'),{pointMm:{x:0,y:-127,z:0},nominalBoreMm:50,endTokens:['SW'],attached:true}],
 ['cross-malformed',cross('0 bad 0 80 BW'),cross('0 bad 0 80 BW'),header,{pointMm:null,status:'UNRESOLVED'}],
];
/** The parts of the file: in the model when it holds pipe, and in the picture beside it when it does not. */
const records=()=>{const e=window.__viewerShell.getRouteEngine(),g=e.getState().model.reference?.graph;return g?Object.values(g.components).map(c=>({id:c.id,type:c.type,diagnostics:c.diagnostics,anchorIds:c.anchorIds,source:c.derived?.pcfSource,attributes:c.attributes})):e.getDerivedComponents().map(c=>({id:c.id,type:c.type,diagnostics:c.metadata?.warnings||[],anchorIds:[c.geometry?.ep1,c.geometry?.ep2].filter(Boolean),source:c.metadata?.pcf,attributes:c.attributes}));};
const results=[];
async function open(page,name,buffer,project=false,held=true){
 await page.locator(project?'#hifi-input-project':'#hifi-input-pcf').setInputFiles({name,mimeType:'application/octet-stream',buffer:Buffer.from(buffer)});
 await page.waitForFunction(()=>{const m=window.__viewerShell.getRouteEngine().getState().model,r=m.reference;return m.routes.length>0||!!r?.graph&&Object.keys(r.graph.components||{}).length>0;},null,{timeout:30000});
 await page.waitForTimeout(300);
 if(held)await page.getByText(/PCF source-only record\(s\) retained|record of an unknown kind kept as read/).first().waitFor({state:'visible',timeout:10000});
}
async function download(page,menu,button){
 await page.getByRole('button',{name:menu,exact:true}).click();
 const [d]=await Promise.all([page.waitForEvent('download',{timeout:30000}),page.locator(button).click()]);
 return readFile(await d.path());
}
try{
 for(const [name,body,raw,fileHeader=header,expected] of [['tee-only',tee,tee],['tee-before',tee+pipe,tee],['tee-after',pipe+tee,tee],['two-centres',bend,bend],['distinct-centres',bend.replace('CENTRE-POINT 0 0 0','CENTRE-POINT -100 0 0'),bend.replace('CENTRE-POINT 0 0 0','CENTRE-POINT -100 0 0')],['unknown-only',tee.replace('TEE-SET-ON','FUTURE-FITTING'),tee.replace('TEE-SET-ON','FUTURE-FITTING')],['unknown-placement',placement+pipe,placement],...crossCases]){
  const {page,context,errors}=await openEditor(browser,site.url);await open(page,name+'.pcf',fileHeader+body);
  const actual=await page.evaluate(records);assert.equal(await page.evaluate(()=>window.__viewerShell.getRouteEngine().getState().model.routes.length),(fileHeader+body).split('\n').includes('PIPE')?1:0,'a file with pipe opens for editing');
  const held=actual.filter(c=>c.type==='PCF_SOURCE_RECORD');assert.equal(held.length,1);assert.equal(held[0].anchorIds.length,0);assert.ok(held[0].diagnostics.some(x=>x.includes('not evaluated')));
  for(const c of actual.filter(x=>x.type==='PIPE'))assert.ok(!['TESO','CRBW','HELD'].includes(c.attributes.SKEY));
  if(name==='unknown-placement'){assert.equal(held[0].id,'held-placement');assert.equal(held[0].attributes['PIPELINE-REFERENCE'],'P1');}
  if(expected){const rows=held[0].source.sourcePortRows;assert.deepEqual(rows.map(x=>x.role),['EP1','EP2','BRANCH1','BRANCH2']);for(const [k,v] of Object.entries(expected))assert.deepEqual(rows[3][k],v);assert.ok(held[0].diagnostics.some(x=>x.includes('four-port')));}
  const pcf=await download(page,'Export','#hifi-btn-export-pcf');assert.ok(pcf.toString().includes(raw));await writeFile(out+'/'+name+'.pcf',pcf);
  const native=await download(page,'File','#hifi-btn-project-save');await writeFile(out+'/'+name+'.solidplan',native);
  await page.screenshot({path:out+'/'+name+'.png'});
  const next=await openEditor(browser,site.url);await open(next.page,name+'.solidplan',native,true);
  if(expected){const preserved=await next.page.evaluate(records);assert.deepEqual(preserved.find(c=>c.type==='PCF_SOURCE_RECORD').source.sourcePortRows,held[0].source.sourcePortRows);}
  const out2=await download(next.page,'Export','#hifi-btn-export-pcf');assert.ok(out2.toString().includes(raw));assert.deepEqual(errors,[]);assert.deepEqual(next.errors,[]);
  results.push({name,sourceOnly:held.length,anchors:0,warning:held[0].diagnostics,pcfRetained:true,nativeReopenRetained:true,...(expected?{sourcePortRows:held[0].source.sourcePortRows}: {})});
  await next.context.close();await context.close();
 }
 // Isolated OLET: independent host nominal and branch bore from actual PCF.
 const o=await openEditor(browser,site.url),source=header.replace('UNITS-BORE MM','UNITS-BORE INCH')+'OLET\n    CENTRE-POINT 1000 0 0 6\n    BRANCH1-POINT 1000 500 0 2BW\n';
 await open(o.page,'isolated-olet.pcf',source,false,false);
 const og=await o.page.evaluate(()=>Object.values(window.__viewerShell.getRouteEngine().getState().model.reference.graph.components).find(c=>c.type==='OLET').derived);
 assert.equal(og.bore,150);assert.equal(og.branchBore,50);
 const opcf=await download(o.page,'Export','#hifi-btn-export-pcf');assert.match(opcf.toString(),/CENTRE-POINT 1000 0 0 6/);assert.match(opcf.toString(),/BRANCH1-POINT 1000 500 0 2BW/);
 await writeFile(out+'/isolated-olet.pcf',opcf);
 const onative=await download(o.page,'File','#hifi-btn-project-save');await writeFile(out+'/isolated-olet.solidplan',onative);await o.page.screenshot({path:out+'/isolated-olet.png'});
 const oo=await openEditor(browser,site.url);await open(oo.page,'isolated-olet.solidplan',onative,true,false);
 const out3=await download(oo.page,'Export','#hifi-btn-export-pcf');assert.match(out3.toString(),/CENTRE-POINT 1000 0 0 6/);assert.match(out3.toString(),/BRANCH1-POINT 1000 500 0 2BW/);
 assert.deepEqual(o.errors,[]);assert.deepEqual(oo.errors,[]);await o.context.close();await oo.context.close();
 results.push({name:'isolated-olet',hostBoreMm:150,branchBoreMm:50,pcfRetained:true,nativeReopenRetained:true});
 console.log(JSON.stringify(results,null,2));await writeFile(out+'/cad-f01-browser.json',JSON.stringify(results,null,2));
}finally{await browser.close();site.close();}
