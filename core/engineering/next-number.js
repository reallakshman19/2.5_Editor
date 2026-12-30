// The next free line number or tag, worked out from the ones the project has. It is only a proposal.
import {isSteelRoute} from './steel-member-edit.js';
import {routeLineNumber} from './line-number.js';
const digits=/\d+/g;
/**
 * The number that counts in names such as 150-CW-1001-CS: the group in which names of the same kind differ; with one name
 * the longest group that is not the pipe size. Null when the names hold no number.
 */
function counting(name,others,size){
 const parts=[...name.matchAll(digits)].filter(m=>!(name[m.index+m[0].length]==='"'));if(!parts.length)return null;
 const frame=text=>text.replace(digits,'#'),same=others.filter(o=>o!==name&&frame(o)===frame(name)).map(o=>[...o.matchAll(digits)]);
 const all=[...name.matchAll(digits)],at=m=>all.findIndex(a=>a.index===m.index);
 // The one that takes the most different values among names of the same kind.
 const spread=m=>new Set([m[0],...same.map(o=>o[at(m)][0])]).size,able=parts.filter(m=>Number(m[0])!==Number(size)||parts.length===1);
 return (able.length?able:parts).reduce((a,b)=>spread(b)>spread(a)||spread(b)===spread(a)&&b[0].length>=a[0].length?b:a);
}
/** The next free name after `like`, or null. */
export function nextName(names,like,{size=''}={}){
 const list=[...new Set(names.map(n=>String(n??'').trim()).filter(Boolean))],base=String(like||list.at(-1)||'').trim();if(!base)return null;
 const m=counting(base,list,size);if(!m)return null;const taken=new Set(list.map(n=>n.toUpperCase())),before=base.slice(0,m.index),after=base.slice(m.index+m[0].length);
 for(let n=Number(m[0])+1,i=0;i<100000;n++,i++){const next=before+String(n).padStart(m[0].length,'0')+after;if(!taken.has(next.toUpperCase()))return next;}
 return null;
}
// Every line is read once per state of the model, however often the form is drawn.
const read=new WeakMap();
function following(routes){
 let v=read.get(routes);if(v)return v;const lines=routes.filter(r=>!isSteelRoute(r)&&routeLineNumber(r)),last=lines.at(-1),was=String(last?.spec?.size??'');
 v={was,next:last?nextName(lines.map(routeLineNumber),routeLineNumber(last),{size:was}):null};read.set(routes,v);return v;
}
/** A line number for a line that has none: like the last line that got one, with the size of this line in it. */
export function nextLineNumber(model,route=null){
 const {was,next}=following(model.routes||[]);if(!next)return null;const now=String(route?.spec?.size??'');
 // "150-CW-1002" for a DN 80 line becomes "80-CW-1002", when the size stands at the front.
 return was&&now&&was!==now&&new RegExp('^'+was.replace(/\W/g,'\\$&')+'(?=\\D)').test(next)?now+next.slice(was.length):next;
}
