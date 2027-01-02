// The ten-column buying list: the complete job against the hand list, and what it says when a value is missing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCompleteJob} from './job/complete-job.mjs';
import {PIECE_KG,PIECES,PIPE,PIPE_KG} from './job/hand-list.mjs';
import {EngineeringInventoryClient} from '../runtime/engineering/inventory-client.js';
import {liveWorker} from './engineering-live-worker-adapter.mjs';
import {BUYING_COLUMNS,buyingList} from '../core/engineering/buying-list.js';
import {buyingCsv} from '../formats/engineering/export-buying-list.js';
import {inventorySheets} from '../formats/engineering/export-mto-xlsx.js';
import {inventoryCsv,MTO_COLUMNS} from '../formats/engineering/export-mto-csv.js';
import {STEEL_MEMBER_COLUMNS,steelCsv} from '../formats/engineering/export-steel-mto.js';

const sum=a=>a.reduce((x,y)=>x+y,0),near=(got,want,tol,what)=>assert.ok(Math.abs(got-want)<=tol,`${what}: ${got} for ${want}`);
const job=buildCompleteJob(),report=(async()=>{const client=new EngineeringInventoryClient({workerFactory:()=>liveWorker('../runtime/engineering/inventory-worker.js')});try{return await client.report((await job).model(),{buying:buyingList});}finally{client.dispose();}})();
const kg=v=>typeof v==='number'?v:0;

test('ten columns, one row for each thing to buy, a total for each line',async()=>{
 const r=await report,{columns,rows}=r.buying,items=rows.filter(x=>!x.total).map(x=>x.cells);assert.equal(r.source,'worker');
 assert.deepEqual(columns,['Item','Line','Description','Size','Schedule or class','Material','Quantity','Unit','Unit weight (kg)','Total weight (kg)']);assert.equal(columns.length,BUYING_COLUMNS.length);
 for(const row of rows)assert.equal(row.cells.length,10);assert.deepEqual(items.map(c=>c[0]),items.map((_,i)=>i+1));assert.ok(items.every(c=>c.every(v=>v!==''&&v!=null)),'no empty field');
 const find=(line,text,size)=>items.filter(c=>c[1]===line&&c[2].startsWith(text)&&(!size||c[3].startsWith(size)));
 for(const [dn,line,size] of [[200,'L-101','DN 200'],[150,'L-102','DN 150'],[100,'L-102','DN 100']]){const [pipe,...rest]=find(line,'Pipe',size);assert.equal(rest.length,0);assert.equal(pipe[7],'m');near(pipe[6],sum(PIPE[dn])/1000,.003,'m of DN '+dn);near(pipe[9],PIPE_KG[dn],.1,'kg of DN '+dn);assert.equal(pipe[4],'SCH 40');}
 for(const [line,text,size,key] of [['L-101','Elbow 90°, long radius','DN 200','ELBOW 200'],['L-101','Reducing tee','DN 200 (NPS 8) x DN 150 (NPS 6)','TEE 200'],['L-102','Concentric reducer','DN 150 (NPS 6) x DN 100 (NPS 4)','REDUCER 150'],['L-101','Weld neck flange','DN 200','FLANGE 200'],['L-102','Weld neck flange','DN 150','FLANGE 150'],['L-102','Weld neck flange','DN 100','FLANGE 100'],['L-101','Gate valve','DN 200','VALVE 200'],['L-102','Swing check valve','DN 150','VALVE 150'],['L-101','Spiral wound gasket','DN 200','GASKET 200'],['L-102','Spiral wound gasket','DN 150','GASKET 150']]){
  const [c,...rest]=find(line,text,size);assert.ok(c,key);assert.equal(rest.length,0,key);assert.equal(c[6],PIECES[key],key);near(c[8],PIECE_KG[key],.0011,key);near(c[9],PIECES[key]*PIECE_KG[key],.006,key);
  assert.equal(c[4],/FLANGE|VALVE|GASKET/.test(key)?'CL150':'SCH 40');
 }
 assert.deepEqual(find('L-101','Stud bolt 3/4 in, 110 mm long, with 2 nuts')[0].slice(6),[16,'pcs',.392,6.27],'two sets of eight');
 const totals=rows.filter(x=>x.total).map(x=>x.cells);assert.deepEqual(totals.map(c=>c[1]),['L-101','L-102','']);
 for(const t of totals.slice(0,2))near(t[9],sum(items.filter(c=>c[1]===t[1]).map(c=>kg(c[9]))),.03,'total '+t[1]);
 near(totals[2][9],sum(Object.entries(PIECES).map(([k,n])=>n*PIECE_KG[k]))+sum(Object.values(PIPE_KG)),.1,'total');assert.match(totals[2][2],/without the 2 items whose weight is not stated/);
});
test('the file and the first sheet of the workbook carry the list; the full data stays beside it',async()=>{
 const r=await report,csv=buyingCsv(r.buying),[head]=csv.replace('\ufeff','').split('\r\n');assert.equal(head,BUYING_COLUMNS.join(','));assert.match(csv,/\r\n1,L-101,Pipe,DN 200 \(NPS 8\),SCH 40,/);
 const sheets=inventorySheets(r);assert.deepEqual(sheets.slice(0,2).map(s=>s.name),['Buying list','MTO']);assert.equal(sheets[1].columns.length>70,true);assert.equal(sheets.at(-1).rows[0][0],'Buying list');
 assert.equal(inventoryCsv(r).split('\n')[0].split('","').length,sheets[1].columns.length);
});
test('what is not known is said, lines are in natural order, and an unnumbered pipe is last',()=>{
 const pipe=(id,line,x)=>({id,type:'PIPE',geometry:{ep1:{x:0,y:0,z:0},ep2:{x,y:0,z:0}},attributes:{SIZE:'80',...(line?{'PIPELINE-REFERENCE':line}:{})}});
 const {rows}=buyingList([pipe('a','L-10',1000),pipe('b','',500),pipe('c','L-2',250),pipe('d','L-10',500)]);
 assert.deepEqual(rows.filter(r=>!r.total).map(r=>[r.cells[1],r.cells[6]]),[['L-2',.25],['L-10',1.5],['No line number',.5]]);
 assert.deepEqual(rows[0].cells.slice(3),['DN 80 (NPS 3)','not stated','not stated',.25,'m','not stated','not stated']);
 assert.deepEqual(buyingList([]).rows,[]);
});
test('names that begin like a formula are written as text in every material file',async()=>{
 const bad='=HYPERLINK("http://x","y")',pipe={id:'a',type:'PIPE',geometry:{ep1:{x:0,y:0,z:0},ep2:{x:1000,y:0,z:0}},attributes:{SIZE:'80','PIPELINE-REFERENCE':bad,'MATERIAL-GRADE':'@SUM(A1)','INSULATION-SPEC':'-2+3'}};
 const list=buyingCsv(buyingList([pipe]));assert.match(list,/"'=HYPERLINK\(""http/);assert.match(list,/'@SUM\(A1\)/);
 const {EngineeringInventory}=await import('../core/engineering/inventory.js'),inv=new EngineeringInventory();inv.updateInline([pipe]);const full=inventoryCsv(inv.result(),MTO_COLUMNS);
 assert.match(full,/"'@SUM\(A1\)"/);assert.match(full,/"'-2\+3"/);assert.doesNotMatch(full,/,"[=@]/);
 assert.match(steelCsv(STEEL_MEMBER_COLUMNS.slice(0,1),[{mark:'+B1'}]),/"'\+B1"/);
});
