// Prepared-source revision replay: independently frozen public IHNF plan paths,
// optional exact previously exported native audit files. Actual UI exports only.
import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createRouteEngine} from '../../editor/route-engine.js';
import {projectFile} from '../designer/files.mjs';
import {openBrowser,openEditor,openProject,option,serve} from './harness.mjs';
const site=await serve(option('--site','reports/site')),browser=await openBrowser({plain:true}),out=option('--shots','reports/cad-f04'),auditDir=option('--audit-dir',null);
await mkdir(out,{recursive:true});
const fixtures=JSON.parse(await readFile(new URL('../fixtures/cad-f04/ihnf-planar-oracles.json',import.meta.url),'utf8'));
function rows(csv){return csv.trimEnd().split(/\r?\n/).map(l=>[...l.matchAll(/"(?:[^"]|"")*"/g)].map(x=>x[0].slice(1,-1).replaceAll('""','"')));}
const results=[];
try{
 for(const f of fixtures){
  const e=createRouteEngine();let file;
  try{if(auditDir)file=path.join(auditDir,'RUN-'+f.case,'plan.solidplan');else{for(const r of f.routes)e.createPolyline(r.map(([x,y,z])=>({x,y,z})),{});file=projectFile(e,f.case);}}finally{e.dispose();}
  const {page,context,errors}=await openEditor(browser,site.url);await openProject(page,file,f.expected_routes);await page.locator('#hifi-btn-piping').click();await page.waitForTimeout(150);
  await page.getByRole('button',{name:'Check',exact:true}).click();await page.locator('#hifi-btn-engineering-inventory').click();
  const dialog=page.getByRole('dialog').filter({hasText:'Authored piping material and support inventory'});const save=dialog.getByRole('button',{name:'Download occurrence MTO CSV',exact:true});await save.waitFor();
  const headline=await dialog.locator('.engineering-report-summary').innerText();assert.match(headline,new RegExp((f.expected_spans+f.expected_corners)+' warnings'));
  assert.match(await dialog.innerText(),/not stated/);await dialog.getByText('Full data, all columns',{exact:true}).click();assert.ok((await dialog.innerText()).includes('Unknown'));
  const [d]=await Promise.all([page.waitForEvent('download',{timeout:30000}),save.click()]);const csv=await readFile(await d.path(),'utf8');await writeFile(path.join(out,f.case+'-mto.csv'),csv);
  const [keys,...data]=rows(csv),v=key=>keys.indexOf(key);assert.equal(data.length,f.expected_spans+f.expected_corners);assert.ok(data.every(r=>r[v('Size')]===''&&r[v('Warnings')]==='1'));
  const pipes=data.filter(r=>r[v('Component')]==='PIPE');assert.equal(pipes.length,f.expected_spans);assert.ok(pipes.every(r=>r[v('Actual OD (mm)')]===''&&r[v('Warning detail')].includes('OD unavailable')));
  assert.ok(data.every(r=>r[v('Dry mass (kg)')]===''&&r[v('Catalogue pipe stock mass (kg)')]===''));
  const length=pipes.reduce((s,r)=>s+Number(r[v('Pipe length (m)')]),0);assert.ok(Math.abs(length*1000-f.expected_length_mm)<1e-5);
  await page.screenshot({path:path.join(out,f.case+'-mto.png')});await dialog.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'Check',exact:true}).click();await page.getByRole('button',{name:'Diagnostics',exact:true}).click();
  const diag=page.getByRole('dialog').filter({hasText:new RegExp(f.expected_spans+' missing OD')});await diag.waitFor({timeout:30000});
  const summary=await diag.innerText();assert.ok(summary.includes(f.expected_spans+' missing OD'));await page.screenshot({path:path.join(out,f.case+'-diagnostics.png')});assert.deepEqual(errors,[]);
  results.push({id:f.case,source:auditDir?'exact prior native audit':'independent public source oracle',rows:data.length,missingNominal:data.length,warningCount:data.length,pipeSpans:pipes.length,missingOD:f.expected_spans,lengthMm:length*1000,headline});await context.close();
 }
 await writeFile(path.join(out,'f04-browser-results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));
}finally{await browser.close();site.close();}
