// A saved macro can leave values open. In a line, {Length=3000} is asked for with 3000 as the first answer, {Start:point} is
// clicked in the view, {Start+100,50,0} is a point beside it, and {Parts:parts} is picked. The questions come before the
// macro runs, so that it runs in one go and stays one step.
const PLACE=/^(?:-?\d+(?:\.\d+)?|\[[^[\],]*\])(?:,(?:-?\d+(?:\.\d+)?|\[[^[\],]*\])){1,2}$/;
const SLOT=/\{([^{}]*)\}/g,POINT=/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?(?:,-?\d+(?:\.\d+)?)?$/,num=v=>String(Math.round(v*1000)/1000+0),read=t=>{const [x,y,z]=t.split(',').map(Number);return {x,y,z:z??0,flat:z===undefined};};
const parse=body=>{
 let m=/^([^=:+]+):(point|parts)$/i.exec(body);if(m)return {name:m[1].trim(),kind:m[2].toLowerCase()};
 m=/^([^=:+]+)\+(.+)$/.exec(body);if(m&&PLACE.test(m[2].trim()))return {name:m[1].trim(),kind:'point',by:m[2].trim()};
 const at=body.indexOf('=');return at<0?{name:body.trim(),kind:'value',again:true}:{name:body.slice(0,at).trim(),kind:'value',first:body.slice(at+1).trim()};
};
const code=line=>{let quote=false;for(let i=0;i<line.length;i++){if(line[i]==='"')quote=!quote;if(line[i]===';'&&!quote)return line.slice(0,i);}return line;};
/** The questions of a macro in the order in which they come: [{name, kind:'value'|'point'|'parts', first}]. */
export function questions(script){
 const out=new Map();for(const line of String(script||'').split(/\r?\n/))for(const [,body] of code(line).matchAll(SLOT)){const s=parse(body);if(!s.name)throw Error('A { } in the macro has no name');const now=out.get(s.name);
  if(!now)out.set(s.name,{name:s.name,kind:s.kind,first:s.first??''});else if(now.kind!==s.kind)throw Error('“'+s.name+'” is used as a '+now.kind+' and as a '+s.kind);else if(s.first!==undefined&&!now.first)now.first=s.first;}
 return [...out.values()];
}
/** The macro with its answers: a text for a value, {x,y,z} for a point, ids for parts. */
export function fill(script,answers={}){
 return String(script||'').split(/\r?\n/).map(line=>{const live=code(line),rest=line.slice(live.length);return live.replace(SLOT,(all,body)=>{
  const s=parse(body),a=answers[s.name];if(a===undefined||a===null||a==='')throw Error('“'+s.name+'” has no value');
  if(s.kind==='parts'){if(!a.length)throw Error('Nothing was picked for “'+s.name+'”');return 'ID='+a.join(',');}
  if(s.kind==='point'&&s.by&&/\[/.test(s.by)){const own=[a.x,a.y,a.z||0];return s.by.split(',').map((v,i)=>/^\[/.test(v)?'['+num(own[i])+'+('+v.slice(1,-1)+')]':num(own[i]+Number(v))).join(',');}
  if(s.kind==='point'){const by=s.by?read(s.by):{x:0,y:0,z:0,flat:Math.abs(a.z||0)<5e-4};return [a.x+by.x,a.y+by.y,...(by.flat?[]:[(a.z||0)+by.z])].map(num).join(',');}
  const text=String(a).trim();if(/[\r\n;"{}]/.test(text))throw Error('“'+s.name+'” may not hold quotes, ; or { }');return text;
 })+rest;}).join('\n');
}
/* ---- turning a recorded macro into one that asks ---- */
const TOKEN=/"[^"]*"|\S+/g,DELTA=/^(MOVE|COPY|STRETCH|MOVE_PART|COPY_PART|STRETCH_PART|SCALE)$/;
/** Every number of a macro that can become a question: {id, text, label, key, count}. The same option with the same value is one question. */
export function openValues(script){
 const out=new Map(),used=new Map();String(script||'').split(/\r?\n/).forEach((line,row)=>{const tokens=code(line).match(TOKEN)||[],name=(tokens[0]||'').toUpperCase();
  if(name==='REPEAT'&&/^\d+$/.test(tokens[1]||'')){const n=(used.get('How many')||0)+1;used.set('How many',n);out.set(row+':1',{id:row+':1',text:tokens[1],label:n>1?'How many '+n:'How many',command:name,line:row,count:1});}
  tokens.forEach((t,i)=>{if(!i||name==='REPEAT')return;const raw=t.replace(/^"|"$/g,''),o=/^([A-Z_0-9]+)=(.+)$/i.exec(raw),run=/^([XYZ])(-?)(\d+(?:\.\d+)?)$/i.exec(raw);let key,label,text;
   if(o&&!/[{}]/.test(o[2])&&!POINT.test(o[2])&&!/^(START|ID|WALL|FROM|WITH|PIVOT|POINT|AT|PICK\d|BOX|LAYER)$/i.test(o[1])&&!/PICKED/i.test(o[2])){key=o[1].toUpperCase()+'='+o[2];text=o[2];label=nice(o[1]);}
   else if(run){key=row+':'+i;text=run[3];label='Length';}else return;
   if(out.has(key))out.get(key).count++;else{const n=(used.get(label)||0)+1;used.set(label,n);out.set(key,{id:key,text,label:n>1?label+' '+n:label,command:name,line:row,count:1});}});});
 return [...out.values()];
}
const nice=k=>({OD:'Outside diameter',ID:'Name',R:'Radius',D:'Distance',SCH:'Schedule',CLASS:'Class',PIPELINE:'Line number',NAME:'Tag'}[k.toUpperCase()]||k.toLowerCase().replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()));
/** `asked` maps the id of an open value to the name of its question. */
export function askFor(script,asked){
 return String(script||'').split(/\r?\n/).map((line,row)=>{const live=code(line);const again=/^\s*REPEAT\s/i.test(live);let i=-1;return live.replace(TOKEN,t=>{i++;if(!i)return t;if(again)return i===1&&asked[row+':1']?'"{'+asked[row+':1']+'='+t+'}"':t;const raw=t.replace(/^"|"$/g,''),o=/^([A-Z_0-9]+)=(.+)$/i.exec(raw),run=/^([XYZ])(-?)(\d+(?:\.\d+)?)$/i.exec(raw);
  if(o&&asked[o[1].toUpperCase()+'='+o[2]])return '"'+o[1]+'={'+asked[o[1].toUpperCase()+'='+o[2]]+'='+o[2]+'}"';if(run&&asked[row+':'+i])return '"'+run[1]+run[2]+'{'+asked[row+':'+i]+'='+run[3]+'}"';return t;})+line.slice(live.length);}).join('\n');
}
/** The first place of a macro becomes a click, and every other place keeps its distance from it. */
export function fromClick(script,name='Start'){
 let base=null;const out=String(script||'').split(/\r?\n/).map(line=>{const live=code(line),head=(/\S+/.exec(live)||[''])[0].toUpperCase();let i=-1;return live.replace(TOKEN,t=>{i++;
  if(!i||t.startsWith('"')||t.startsWith('@')||DELTA.test(head)&&!/=/.test(t)&&!(head==='SCALE'&&i>1))return t;const o=/^([A-Z_0-9]+)=(.+)$/i.exec(t);if(o&&/^(DIRECTION|DELTA|BOX)$/i.test(o[1]))return t;const p=o?o[2]:t;if(!POINT.test(p)&&!PLACE.test(p))return t;
  if(!POINT.test(p)){base??={x:0,y:0,z:0};return (o?o[1]+'=':'')+'{'+name+'+'+p.split(',').map((v,i)=>{const b=[base.x,base.y,base.z][i];return /^\[/.test(v)?b?'['+v.slice(1,-1)+(b<0?'+':'-')+num(Math.abs(b))+']':v:num(Number(v)-b);}).join(',')+'}';}
  const q=read(p);base??=q;const d=[q.x-base.x,q.y-base.y,...(q.flat?[]:[q.z-base.z])];return (o?o[1]+'=':'')+'{'+name+(d.some(v=>Math.abs(v)>5e-4)||!q.flat?'+'+d.map(num).join(','):':point')+'}';})+line.slice(live.length);}).join('\n');
 return {script:out,base};
}
/**
 * The steps `count` times, each time further by dx and dy: in one repeat, so that the number can be changed or asked for.
 */
export function repeatSteps(script,count,dx=0,dy=0,ask=''){
 const text=String(script||'').trimEnd();if(!(count>1)||!text)return String(script||'');const used=new Set([...text.matchAll(/^\s*REPEAT\b.*?\bAS=([A-Z_0-9]+)/gim)].map(m=>m[1].toUpperCase()));if(/^\s*REPEAT\b(?!.*\bAS=)/im.test(text))used.add('N');const as=['N','R','S','T'].find(n=>!used.has(n));
 const by=d=>d?(d<0?'-':'+')+'('+as+'-1)*'+num(Math.abs(d)):'',shift=(v,d)=>!d?v:/^\[/.test(v)?'['+v.slice(1,-1)+by(d)+']':'['+v+by(d)+']';
 // A place that is asked for keeps its question and gets the distance added to it.
 const asked=[],hold=t=>'\u0001'+(asked.push(t)-1)+'\u0002',place=(x,y,z)=>[shift(x,dx),shift(y,dy),...z].join(',');
 const lines=text.split(/\r?\n/).map(line=>{const live=code(line),head=(/\S+/.exec(live)||[''])[0].toUpperCase();let i=-1;return '  '+live.replace(SLOT,(all,body)=>{const s=parse(body);if(s.kind!=='point'||!dx&&!dy)return hold(all);const [x,y,...z]=(s.by||'0,0').split(',');return hold('{'+s.name+'+'+place(x,y,z)+'}');}).replace(TOKEN,t=>{i++;
  if(!i||t.startsWith('"')||t.startsWith('@')||head==='REPEAT'||DELTA.test(head)&&!/=/.test(t)&&!(head==='SCALE'&&i>1))return t;const o=/^([A-Z_0-9]+)=(.+)$/i.exec(t);if(o&&/^(DIRECTION|DELTA|BOX)$/i.test(o[1]))return t;const p=o?o[2]:t;if(!PLACE.test(p))return t;
  const [x,y,...z]=p.split(',');return (o?o[1]+'=':'')+place(x,y,z);}).replace(/\u0001(\d+)\u0002/g,(_,n)=>asked[n])+line.slice(live.length);});
 return ['REPEAT '+(ask?'"{'+ask+'='+count+'}"':count)+(as==='N'?'':' AS='+as),...lines,'END_REPEAT'].join('\n');
}
