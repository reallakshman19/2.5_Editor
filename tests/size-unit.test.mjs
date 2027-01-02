// A pipe says DN 150, as the tools ask for it, or NPS 6 where the person chose inches. Only texts follow the choice.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCompleteJob} from './job/complete-job.mjs';
import {liveWorker} from './engineering-live-worker-adapter.mjs';
import {EngineeringInventoryClient} from '../runtime/engineering/inventory-client.js';
import {buyingList} from '../core/engineering/buying-list.js';
import {createRuntimeSettings} from '../core/engineering/runtime-settings.js';
import {nominalSizeLabel,nominalSizeName,showSizesIn,sizeUnit,watchSizeUnit} from '../core/engineering/nominal-size.js';
import {serializeProject,createProject} from '../core/engineering/project-format.js';
import {serializeEngineeringExport} from '../formats/engineering/export-snapshot.js';
import {lineLabelText} from '../geometry/line-label-placement.js';
import {followOverlays} from '../js/renderer/component-root-index.js';
import {isoPartMeta} from '../js/popups/iso/iso-scene-ingest.js';
import {addSizeSwitch,keepSizeUnit} from '../js/ui/size-switch.js';

const job=buildCompleteJob(),inches=async run=>{showSizesIn('NPS');try{return await run();}finally{showSizesIn('DN');}};
const memory=()=>{const kept=new Map();return {getItem:k=>kept.get(k)??null,setItem:(k,v)=>kept.set(k,v)};};
const pipe=(id,size)=>({id,type:'PIPE',attributes:{'PIPELINE-REFERENCE':'L-1',SIZE:size,SCHEDULE:'40'}});

test('a size reads the same however it was typed, in DN and in inches',async()=>{
 const want={150:['DN 150','DN 150 (NPS 6)','NPS 6','NPS 6 (DN 150)'],40:['DN 40','DN 40 (NPS 1-1/2)','NPS 1-1/2','NPS 1-1/2 (DN 40)']};
 for(const [dn,typed] of [[150,['150',150,'DN150','DN 150','NPS6','NPS 6','6"']],[40,['40','DN 40','NPS 1-1/2','NPS 1.5']]])for(const v of typed){
  const [name,both,inch,inchBoth]=want[dn];assert.deepEqual([nominalSizeName(v),nominalSizeLabel(v)],[name,both],String(v));
  await inches(()=>assert.deepEqual([nominalSizeName(v),nominalSizeLabel(v)],[inch,inchBoth],String(v)));
 }
 // What is no pipe size stays as it was typed, and nothing stays nothing.
 for(const v of ['137','special'])assert.deepEqual([nominalSizeName(v),nominalSizeLabel(v)],[v,v]);assert.deepEqual([nominalSizeName(null),nominalSizeLabel('')],['','']);
});

test('the choice is kept, and every menu, view and setting follows it',()=>{
 const storage=memory(),settings=createRuntimeSettings({storage}),stop=keepSizeUnit(settings);assert.equal(sizeUnit(),'DN');
 const before=globalThis.document;class Node{constructor(tag){Object.assign(this,{tag,dataset:{},kids:[],on:{}});}append(...k){this.kids.push(...k);}addEventListener(n,f){this.on[n]=f;}querySelector(){return this.kids.find(k=>'sizeUnit' in k.dataset)||null;}}
 globalThis.document={createElement:tag=>new Node(tag)};
 try{
  const menus=[new Node('div'),new Node('div')];for(const m of menus){addSizeSwitch(m);addSizeSwitch(m);assert.equal(m.kids.length,1,'one switch in a menu');}
  const box=m=>m.kids[0].kids[0],label={textContent:''},drawn={_labelPublication:{lines:new Map([['P',{element:label}]]),invalidate(){this.fresh=true;}},_lastComponents:[pipe('P','150'),pipe('short','150')],invalidatePresentation(){this.asked=true;}},leave=followOverlays(drawn);
  box(menus[0]).checked=true;box(menus[0]).onchange();
  assert.equal(sizeUnit(),'NPS');assert.equal(settings.get().pipeSizeInches,1);assert.equal(label.textContent,'L-1 · NPS 6 SCH 40');assert.ok(drawn._labelPublication.fresh&&drawn.asked,'the view is drawn again');
  menus[1].on.beforetoggle();assert.equal(box(menus[1]).checked,true,'the other menu shows it too');
  // The next start, and the settings window.
  stop();showSizesIn('DN');const again=createRuntimeSettings({storage}),stopAgain=keepSizeUnit(again);assert.equal(sizeUnit(),'NPS');
  again.update({pipeSizeInches:0});assert.equal(sizeUnit(),'DN');assert.equal(label.textContent,'L-1 · DN 150 SCH 40');leave();stopAgain();
  let told=0;const off=watchSizeUnit(()=>told++);showSizesIn('DN');assert.equal(told,0,'no news, no work');off();
 }finally{globalThis.document=before;showSizesIn('DN');}
});

test('the DXF and the buying list follow the choice, also where a worker writes them',async()=>{
 const model=(await job).model(),texts=policy=>serializeEngineeringExport('dxf',{asShown:true,model,policy}).text.split('\n').filter(t=>/^L-10\d (DN|NPS) /.test(t));
 const dn=texts({pipeSizeInches:0}),nps=texts({pipeSizeInches:1});assert.ok(dn.length>3);assert.equal(nps.length,dn.length);assert.ok(dn.includes('L-101 DN 200 SCH 40')&&nps.includes('L-101 NPS 8 SCH 40'));assert.ok(!dn.some(t=>/NPS/.test(t))&&!nps.some(t=>/DN/.test(t)));
 // The file goes by the settings it is given and not by what the worker showed before.
 assert.deepEqual(await inches(()=>texts({pipeSizeInches:0})),dn);assert.deepEqual(await inches(()=>texts(undefined)),nps);
 const client=new EngineeringInventoryClient({workerFactory:()=>liveWorker('../runtime/engineering/inventory-worker.js')}),sizes=async()=>[...new Set((await client.report(model,{buying:buyingList})).buying.rows.filter(r=>r.cells[2]==='Pipe').map(r=>r.cells[3]))];
 try{assert.deepEqual(await sizes(),['DN 200 (NPS 8)','DN 150 (NPS 6)','DN 100 (NPS 4)']);assert.deepEqual(await inches(sizes),['NPS 8 (DN 200)','NPS 6 (DN 150)','NPS 4 (DN 100)']);assert.equal((await sizes())[0],'DN 200 (NPS 8)');}finally{client.dispose();}
});

test('the project, the PCF and the UXML are the same in both units',async()=>{
 const model=(await job).model(),files=()=>[serializeProject(createProject({model,selection:{ids:[]}},'job')).replace(/"(savedAt|createdAt|exportedAt)":"[^"]*"/g,''),...['pcf','uxml'].map(k=>serializeEngineeringExport(k,{model,projectName:'job',policy:{pipeSizeInches:sizeUnit()==='NPS'?1:0}}).text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g,''))];
 const a=files(),b=await inches(files);for(const [i,name] of ['project','PCF','UXML'].entries()){assert.ok(a[i].length>1000,name);assert.equal(b[i],a[i],name);}
});

test('the sheets have the DN number of a size typed in inches',()=>{
 const of=(type,a)=>isoPartMeta({id:'x',type,geometry:{},attributes:a}).meta;
 assert.equal(String(of('PIPE',{SIZE:'NPS 8'}).NominalBore),'200');const t=of('TEE',{SIZE:'NPS8',BRANCH_SIZE:'NPS 1-1/2'});assert.deepEqual([t.NominalBore,t.BranchBore].map(String),['200','40']);
 assert.equal(of('PIPE',{SIZE:'200'}).NominalBore,'200');assert.equal(lineLabelText(pipe('p','NPS 8')),'L-1 · DN 200 SCH 40');
});
