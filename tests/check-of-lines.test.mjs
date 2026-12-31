// Check on the complete job of the audit: only its true open ends, and every planted fault found with its line and its place.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCompleteJob,openJob} from './job/complete-job.mjs';
import {liveWorker} from './engineering-live-worker-adapter.mjs';
import {ClearanceReviewClient,clearanceBasis} from '../runtime/engineering/clearance-review-client.js';
import {describeFinding,findingTitle} from '../core/engineering/finding-words.js';

/** What the Check window shows: the sentence on top and the rows of both tables. */
async function check(model){
 const client=new ClearanceReviewClient({workerFactory:()=>liveWorker('../runtime/engineering/diagnostics-worker.js')});
 try{
  const summary=await client.begin(clearanceBasis(model),1);let progress=summary.progress;while(!progress.complete)progress=await client.advance(summary.reviewId);
  const rows=async kind=>(await client.page(summary.reviewId,kind,0,100)).rows;
  return {words:progress.words,lacks:summary.lacks,groups:summary.networkCount,rows:[...await rows('topology'),...await rows('clearance')]};
 }finally{client.dispose();}
}
const faults=r=>r.rows.filter(x=>x.code!=='OPEN_END').map(x=>x.code).sort(),find=(r,code)=>r.rows.find(x=>x.code===code);
const L9='PIPELINE=L-900 SIZE=150 SCHEDULE=40 RATING=150',far=(...p)=>p.map(([x,y=0,z=0])=>[x,y+20000,z].join()).join(' ');

test('the complete job has only its three flange faces open',async()=>{
 const job=await buildCompleteJob();
 try{
  assert.equal(job.model().connections.length,1,'the branch is joined to the tee as it is drawn');
  const r=await check(job.model());assert.equal(r.words,'Nothing to correct · 3 open ends');assert.equal(r.groups,1);assert.equal(r.lacks.includes('outside diameter'),false);
  assert.deepEqual(r.rows.map(x=>x.code),['OPEN_END','OPEN_END','OPEN_END']);
  assert.deepEqual(r.rows.map(x=>x.line).sort(),['L-101','L-101','L-102']);for(const x of r.rows){assert.match(x.place,/weld neck flange \d · X \d+  Y \d+  Z \d+$/);assert.equal(x.partIds.length,1);}
 }finally{job.engine.dispose();}
});

const PLANTED=[
 ['a line number used twice','LINE_NUMBER_TWICE',[`POLYLINE ${far([0],[2000])} ${L9.replace('L-900','L-101')}`],/L-101/,/2 lines that are not connected/],
 ['a support tag used twice','SUPPORT_TAG_TWICE',[`POLYLINE ${far([0],[2000])} ${L9}`,`PLACE SUPPORT ${far([500])} TYPE=REST NAME=PS-77`,`PLACE SUPPORT ${far([1500])} TYPE=REST NAME=PS-77`],/L-900/,/PS-77/],
 ['a pipe drawn over another','PIPE_TWICE',[`POLYLINE ${far([0],[2000])} ${L9}`,`POLYLINE ${far([500],[1500])} ${L9.replace('L-900','L-901')}`],/L-900, L-901/,/1000 mm of pipe/],
 ['a gap of 3 mm','GAP',[`POLYLINE ${far([0],[2000])} ${L9}`,`POLYLINE ${far([2003],[4000])} ${L9}`],/L-900/,/3 mm between/],
 ['class 300 on class 150','CLASS_AT_JOINT',[`POLYLINE ${far([0],[2000])} ${L9}`,`POLYLINE ${far([2000],[4000])} PIPELINE=L-901 SIZE=150 SCHEDULE=40 RATING=300`],/L-900, L-901/,/(?=.*CL150)(?=.*CL300)/],
];
test('five planted faults are found, each with its line and its place',async t=>{
 for(const [name,code,lines,line,said] of PLANTED)await t.test(name,async()=>{
  const job=await buildCompleteJob();
  try{
   for(const x of lines)await job.run(x);
   const r=await check(job.model()),row=find(r,code);assert.deepEqual(faults(r),[code]);
   assert.match(row.line,line);assert.match(row.said,said);assert.ok(row.advice);assert.ok(row.place);assert.match(r.words,/^1 thing to look at · /);
   // Show selects parts that are in the view.
   const shown=new Set(job.engine.getDerivedComponents().map(c=>c.id));assert.ok(row.partIds.length>=1);for(const id of row.partIds)assert.ok(shown.has(id),id);
   // Ids and code words stay inside.
   assert.doesNotMatch([row.title,row.place,row.said,row.advice].join(' '),/[A-Z]{3,}_[A-Z]|route[-:]|[0-9a-f]{8}-[0-9a-f]{4}/);
  }finally{job.engine.dispose();}
 });
});
test('the five faults together are five findings',async()=>{
 const job=await buildCompleteJob();
 try{
  let n=0;for(const [,,lines] of PLANTED){n++;for(const x of lines)await job.run(x.replaceAll(/(-?\d+),20000,/g,(_,x)=>`${x},${20000+n*3000},`).replace(/L-90/g,'L-9'+n));}
  const r=await check(job.model());assert.deepEqual(faults(r),PLANTED.map(p=>p[1]).sort());assert.match(r.words,/^5 things to look at/);
 }finally{job.engine.dispose();}
});
test('pipes that cross, sizes that meet and ends that only touch',async()=>{
 const job=await openJob();
 try{
  await job.run('POLYLINE 0,0,0 2000,0,0 PIPELINE=A SIZE=150 SCHEDULE=40');
  assert.match(await job.run('POLYLINE 2000,0,0 4000,0,0 PIPELINE=B SIZE=100 SCHEDULE=40'),/not joined: .*sizes differ/);
  assert.match(await job.run('POLYLINE 0,0,0 -2000,0,0 PIPELINE=C SIZE=150 SCHEDULE=40'),/joined to A pipe 1/);
  let r=await check(job.model());assert.deepEqual(faults(r),['ENDS_NOT_JOINED','SIZE_AT_JOINT']);
  await job.run('POLYLINE 1000,-500,0 1000,500,0 PIPELINE=D SIZE=150 SCHEDULE=40');
  r=await check(job.model());// Pipe with a diameter runs into the other; pipe without one crosses it.
  assert.equal((find(r,'CENTERLINE_INTERSECTION')||find(r,'PIPE_OVERLAP')).place,'A pipe 1 and D pipe 1 · X 1000  Y 0  Z 0');
  const undo=job.model();await job.run('UNDO');assert.notEqual(job.model(),undo);assert.equal(job.model().routes.length,3);
 }finally{job.engine.dispose();}
});
test('a finding without a sentence of its own still reads as words',()=>{
 assert.equal(findingTitle('SOME_NEW_CODE'),'Some new code');
 assert.equal(describeFinding({code:'SOME_NEW_CODE',routeId:'gone',entityId:'x',detail:'what the engine said'},{routes:new Map()}).said,'what the engine said');
});
