// Runs every Node test file of the repository, each in a process of its own, so that no file is left out of the checks.
//   node tools/run-node-tests.mjs                 all files
//   node tools/run-node-tests.mjs --part 2/4      every fourth file, for checks that run side by side
//   node tools/run-node-tests.mjs --only text     files with this text in their path
//   node tools/run-node-tests.mjs --list          names only
// A new *.test.mjs or *.smoke.mjs under tests/ is found by itself. A skipped case is named with its reason: it is a
// check that did not happen.
import {readdirSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {spawn} from 'node:child_process';
import {availableParallelism} from 'node:os';
const after=name=>{const i=process.argv.indexOf(name);return i<0?null:process.argv[i+1];};
/** Made-up drawings and helpers are no tests; tests/site and tests/designer have runners of their own. */
const NOT_TESTS=new Set(['fixtures','node_modules','full-audit']),MINUTES=6;
export function nodeTestFiles(root='tests'){
 const out=[],walk=dir=>{for(const f of readdirSync(dir,{withFileTypes:true})){const path=dir+'/'+f.name;if(f.isDirectory()){if(!NOT_TESTS.has(f.name))walk(path);}else if(/\.(test|smoke)\.mjs$/.test(f.name))out.push(path);}};
 walk(root);return out.sort();
}
const {NODE_TEST_CONTEXT:_,...env}=process.env;
/** One file: its exit code, seconds, counts, failed and skipped cases. */
function runFile(file){
 return new Promise(resolve=>{
  const start=Date.now(),child=spawn(process.execPath,['--test','--test-reporter=tap',file],{env});let text='',late=false;
  for(const s of [child.stdout,child.stderr])s.on('data',d=>{text+=d;});
  const timer=setTimeout(()=>{late=true;child.kill('SIGKILL');},MINUTES*60e3);
  child.on('close',code=>{clearTimeout(timer);const count=k=>Number(new RegExp('^# '+k+' (\\d+)','m').exec(text)?.[1]||0);
   const failed=[...text.matchAll(/^ *not ok \d+ - (.*)$/gm)].map(m=>m[1]),skipped=[...text.matchAll(/^ *ok \d+ - (.*?) # SKIP ?(.*)$/gm)].map(m=>[m[1],m[2]]);
   resolve({file,ok:code===0&&count('tests')>0,late,seconds:Math.round((Date.now()-start)/100)/10,pass:count('pass'),fail:count('fail'),skip:count('skipped'),failed,skipped,text});});
 });
}
if(process.argv[1]?.endsWith('run-node-tests.mjs')){
 const [part,parts]=(after('--part')||'1/1').split('/').map(Number),only=after('--only'),files=nodeTestFiles().filter(f=>!only||f.includes(only)).filter((_,i)=>i%parts===part-1);
 if(process.argv.includes('--list')){console.log(files.join('\n'));process.exit();}
 if(!files.length)throw Error('No test files found');
 const queue=[...files],results=[];
 await Promise.all(Array.from({length:Number(after('--workers'))||availableParallelism()},async()=>{for(let f;(f=queue.shift());){const r=await runFile(f);results.push(r);if(!r.ok)console.log(`\n=== ${r.file}${r.late?` stopped after ${MINUTES} minutes`:''}\n${r.text.split('\n').filter(l=>!/^\s*(duration_ms|# Subtest)/.test(l)).slice(-140).join('\n')}`);}}));
 results.sort((a,b)=>a.file<b.file?-1:1);const total=k=>results.reduce((n,r)=>n+r[k],0),bad=results.filter(r=>!r.ok);
 console.log(`\n${results.length} files: ${total('pass')} cases pass, ${total('fail')} fail, ${total('skip')} skipped`);
 for(const r of results)for(const [name,why] of r.skipped)console.log(`skipped: ${r.file}: ${name}${why?' ('+why+')':''}`);
 for(const r of bad)console.log(`FAILED: ${r.file}: ${r.failed.filter(n=>!n.endsWith(r.file)).join(' | ')||'the file itself'}`);
 const out=after('--json');if(out){mkdirSync(dirname(out),{recursive:true});writeFileSync(out,JSON.stringify(results.map(({text,...r})=>r),null,1));}
 process.exitCode=bad.length?1:0;
}
