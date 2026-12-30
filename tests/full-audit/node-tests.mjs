// Runs every Node test file of the app on its own and prints each file that fails, with the first lines of why.
import {readdirSync} from 'node:fs';import {spawn} from 'node:child_process';
const files=[];(function w(d){for(const f of readdirSync(d,{withFileTypes:true})){if(['full-audit','site','designer','fixtures'].includes(f.name))continue;const p=d+'/'+f.name;if(f.isDirectory())w(p);else if(/\.(test|smoke)\.mjs$/.test(f.name))files.push(p);}})('tests');
const run=f=>new Promise(r=>{const t=Date.now(),p=spawn(process.execPath,/\.test\./.test(f)?['--test','--test-reporter=tap',f]:[f]);let o='';p.stdout.on('data',d=>o+=d);p.stderr.on('data',d=>o+=d);const k=setTimeout(()=>p.kill('SIGKILL'),240000);p.on('close',c=>{clearTimeout(k);r({f,c,s:(Date.now()-t)/1000,o});});});
const q=[...files],res=[];await Promise.all(Array.from({length:4},async()=>{for(let f;(f=q.shift());)res.push(await run(f));}));
let pass=0,fail=0,skip=0;for(const r of res){pass+=+(r.o.match(/^# pass (\d+)/m)?.[1]||0);fail+=+(r.o.match(/^# fail (\d+)/m)?.[1]||0);skip+=+(r.o.match(/^# skipped (\d+)/m)?.[1]||0);}
console.log('AUDIT files',res.length,'cases pass',pass,'fail',fail,'skipped',skip,'files not ok',res.filter(r=>r.c).length);
for(const r of res.filter(r=>r.c)){console.log('AUDIT-FAIL',r.f,'exit',r.c,r.s+'s');for(const m of r.o.matchAll(/^\s*not ok \d+ - (.*)[\s\S]*?(?=^\s*(?:ok|not ok) \d|$(?![\s\S]))/gm)){if(!/type: 'test'|failureType: 'testCode|error:/.test(m[0]))continue;console.log('   -',m[1],'|',(m[0].match(/error: (?:\|-\s*)?([\s\S]{0,300})/)?.[1]||'').replace(/\s+/g,' '));}if(!/not ok/.test(r.o))console.log('   ',r.o.slice(-600).replace(/\n/g,'\n    '));}
console.log('AUDIT-SLOW',res.sort((a,b)=>b.s-a.s).slice(0,8).map(r=>r.f+' '+r.s).join(', '));
for(const r of res)if(+(r.o.match(/^# skipped (\d+)/m)?.[1]||0))console.log('AUDIT-SKIP',r.f,[...r.o.matchAll(/^\s*ok \d+ - (.*# SKIP.*)$/gm)].map(m=>m[1]).join(' ; '));
