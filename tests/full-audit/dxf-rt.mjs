// Opens every sample DXF, moves one object, saves, and compares all other tags of the file with an own tag reader.
import {readdirSync,readFileSync,statSync} from 'node:fs';import {CadDocumentSession} from '../../js/ui/cad/cad-document-session.js';import * as C from '../../core/commands/cad/index.js';
const files=[];(function w(d){for(const f of readdirSync(d,{withFileTypes:true})){if(['node_modules','.git','.pcd-upstream'].includes(f.name))continue;const p=d+'/'+f.name;f.isDirectory()?w(p):/\.dxf$/i.test(f.name)&&files.push(p);}})('.');
const part=+(process.argv[2]||0),of=+(process.argv[3]||1);const tags=b=>{const t=Buffer.from(b).toString('latin1').split(/\r?\n/),o=[];for(let i=0;i+1<t.length;i+=2)o.push(t[i].trim()+'|'+t[i+1].trim());return o;};
let ok=0,noent=0;const bad={};const B=(k,f,x='')=>{(bad[k]??=[]).push(f+' '+x);};
for(const f of files.filter((_,i)=>i%of===part)){let s;const src=readFileSync(f);if(src.length>6e6){B('skipped, larger than 6 MB',f);continue;}
 try{s=new CadDocumentSession();s.loadDxf(new Uint8Array(src),'f.dxf');}catch(e){B('does not open: '+e.message.slice(0,90),f);continue;}
 const same=()=>Buffer.from(s.saveDxf().bytes??s.saveDxf());let u;try{u=same();}catch(e){B('unedited save throws '+e.message.slice(0,90),f);continue;}
 if(!u.equals(src)){const a=tags(src),b=tags(u);let i=0;while(i<a.length&&a[i]===b[i])i++;if(i<Math.max(a.length,b.length))B('unedited save differs',f,i+': '+a.slice(i,i+3)+' / '+b.slice(i,i+3));}
 const e=s.document.entities.find(e=>e.type==='LINE')||s.document.entities[0];if(!e){noent++;continue;}
 try{s.executeCommand(new C.MoveEntitiesCommand([e.id],10,0));}catch(x){B('move refused: '+x.message.slice(0,70),f);continue;}
 let m;try{m=same();}catch(x){B('save after move throws '+x.message.slice(0,90),f);continue;}const a=tags(src),b=tags(m);const cnt=new Map();for(const t of a)cnt.set(t,(cnt.get(t)||0)+1);for(const t of b)cnt.set(t,(cnt.get(t)||0)-1);const lost=[...cnt].filter(([,n])=>n>0).reduce((x,[,n])=>x+n,0),added=[...cnt].filter(([,n])=>n<0).reduce((x,[,n])=>x-n,0);
 if(lost>14||added>14)B('one move changes more than the object',f,'lost '+lost+' added '+added+' '+e.type+' '+[...cnt].filter(([,n])=>n>0).slice(0,5).map(x=>x[0]));else ok++;}
console.log('files',files.length,'ok',ok,'no objects',noent);for(const [k,v] of Object.entries(bad))console.log(v.length,k,'\n    '+v.slice(0,4).join('\n    ').slice(0,900));
