// The rows of the property grid, without a page. A row says what a property is, which value the parts have, where the value
// came from and how it is changed. This file brings the rows of many parts together into one list.
/** Where a value came from, in the words of the grid. The long text is the tooltip. */
export const SOURCES=Object.freeze({
 own:['own','Entered for this part'],line:['line','Comes from the line; a value of its own goes before it'],catalogue:['catalogue','Comes from a record of the catalogue'],
 calculated:['worked out','Worked out from the model'],layer:['layer','Comes from the layer'],none:['not set','Nobody has entered a value'],guess:['check','Proposed only; confirm it before you rely on it'],
});
const same=(a,b)=>a===b||typeof a==='number'&&typeof b==='number'&&Math.abs(a-b)<=1e-6*Math.max(1,Math.abs(a),Math.abs(b))||(a??'')===(b??'');
const key=r=>r.key??r.label;
/**
 * One list for many parts. `lists` holds the groups of each part: [{id,title,rows}]. A property is shown when every part
 * has it, or, with `any`, when some have it; it then says how many. Values that differ become `varies`.
 */
export function mergeGroups(lists,{any=false}={}){
 if(!lists.length)return [];if(lists.length===1)return lists[0].map(g=>({...g,rows:g.rows.map(r=>({...r,fixed:r.fixed||!r.set,parts:[r],has:1,of:1}))}));
 const order=[],groups=new Map();
 for(const groupsOfOne of lists)for(const g of groupsOfOne){let at=groups.get(g.id);if(!at){at={id:g.id,title:g.title,closed:g.closed,rows:new Map()};groups.set(g.id,at);order.push(at);}
  for(const r of g.rows){const k=key(r);if(!at.rows.has(k))at.rows.set(k,[]);at.rows.get(k).push(r);}}
 return order.map(g=>({id:g.id,title:g.title,closed:g.closed,rows:[...g.rows.values()].filter(parts=>parts[0].many!==false&&(any||parts[0].partly||parts.length===lists.length)).map(parts=>merge(parts,lists.length))})).filter(g=>g.rows.length);
}
function merge(parts,of){
 const first=parts[0],varies=parts.some(r=>!same(r.value,first.value)),sources=new Set(parts.map(r=>r.source?.id)),values=[...new Set(parts.map(r=>String(r.shown??r.value??'')))];
 // A list only offers what every part can take.
 const options=first.options&&first.options.filter(([v])=>parts.every(r=>r.options?.some(([w])=>String(w)===String(v))));
 const editable=parts.every(r=>r.set&&!r.fixed);
 return {...first,parts,has:parts.length,of,options,varies,values,fixed:!editable,value:varies?null:first.value,shown:varies?undefined:first.shown,sum:first.sum&&!varies?first.sum:first.total?parts.reduce((n,r)=>n+(Number(r.value)||0),0):undefined,
  source:sources.size===1?first.source:sources.size?{id:'mixed',text:'The parts have it from different places'}:undefined,clear:parts.some(r=>r.clear)?first.clear:undefined};
}
/** The kinds in a selection with their number, the most frequent first: for the list above the grid. */
export function kindsOf(parts){const n=new Map();for(const p of parts)n.set(p.kind,(n.get(p.kind)||0)+1);return [...n].map(([kind,count])=>({kind,count})).sort((a,b)=>b.count-a.count||a.kind.localeCompare(b.kind));}
/** The rows that fit what was typed in the search field: the name of the property, its group or its value. */
export function search(groups,query){
 const words=String(query||'').toLowerCase().split(/\s+/).filter(Boolean);if(!words.length)return groups;
 return groups.map(g=>({...g,closed:false,rows:g.rows.filter(r=>{const text=[r.label,r.key,g.title,r.shown??r.value,...(r.words||[])].join(' ').toLowerCase();return words.every(w=>text.includes(w));})})).filter(g=>g.rows.length);
}
