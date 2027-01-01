// A company's own list of piping classes, read from a file the user picks: one line for each class and size, with the
// schedule or wall, the pipe material, the rating and the corrosion allowance. It fills a class of the project and is
// kept nowhere else.
import {npsToDn,nominalSizeToDn} from './nominal-size.js';
const COLUMNS={name:['pipingclass','class','spec'],size:['size','nps','bore'],schedule:['sch','schedule'],wall:['wallthickness','wall','wallthicknessmm','thickness'],material:['materialname','material','pipematerial'],rating:['rating','pressurerating'],corrosion:['corrosion','corrosionallowance','ca']};
const SCHEDULE=/^(?:SCH\s*)?((?:5|10|20|30|40|60|80|100|120|140|160)S?|STD|XS|XXS)$/i;
const text=v=>String(v??'').trim(),plain=v=>text(v).toLowerCase().replace(/[^a-z]/g,'');
function csvRows(body){
 const mark=(body.split('\n',1)[0].match(/[;\t,]/)||[','])[0],rows=[];let row=[],cell='',quoted=false;
 for(let i=0;i<=body.length;i++){const c=body[i];
  if(quoted){if(c==='"'&&body[i+1]==='"'){cell+='"';i++;}else if(c==='"')quoted=false;else if(c===undefined)throw Error('A quotation mark in the file is not closed');else cell+=c;}
  else if(c==='"'&&!cell)quoted=true;
  else if(c===mark||c==='\n'||c===undefined){row.push(cell.trim());cell='';if(c!==mark){if(row.some(Boolean))rows.push(row);row=[];}}
  else cell+=c;
 }return rows;
}
function rowsOf(source){
 const body=source.replace(/^\uFEFF/,'').trim();if(!body)throw Error('The file is empty');
 if(/^[[{]/.test(body)){const data=JSON.parse(body),rows=Array.isArray(data)?data:Object.values(data).find(Array.isArray);if(!rows)throw Error('The file holds no list of classes');return rows;}
 const [head,...lines]=csvRows(body);return lines.map(l=>Object.fromEntries(head.map((h,i)=>[h,l[i]])));
}
/** Every class of the file by name, each with its lines. Lines without a class name or a size are counted, not used. */
export function readClassList(source){
 const rows=rowsOf(source),keys=[...new Set(rows.slice(0,50).flatMap(r=>Object.keys(r||{})))],column={};
 for(const [field,names] of Object.entries(COLUMNS))column[field]=names.map(n=>keys.find(k=>plain(k)===n)).find(Boolean);
 for(const [field,label] of [['name','Piping Class'],['size','Size'],['material','Material']])if(!column[field])throw Error('The file has no column "'+label+'"');
 const classes=new Map();let skipped=0;
 rows.forEach((row,index)=>{
  const at=f=>column[f]?text(row?.[column[f]]):'',name=at('name'),dn=/^\d*\.?\d+$/.test(at('size'))?npsToDn(at('size')):nominalSizeToDn(/^(?:NPS|DN)/i.test(at('size'))?at('size'):'NPS '+at('size')),size=dn?'DN '+dn:'';
  if(!name||!size){skipped++;return;}
  const entry=classes.get(name)||{name,lines:[]};classes.set(name,entry);
  entry.lines.push({line:index+1,size,schedule:at('schedule').match(SCHEDULE)?.[1].toUpperCase()||'',wallMm:Number(at('wall'))||null,material:at('material'),rating:at('rating').replace(/^(?:CL|CLASS|#)\s*|#$/gi,''),corrosion:at('corrosion')});
 });
 if(!classes.size)throw Error('The file holds no class with a size');
 return {classes,skipped};
}
/** What a class allows for one size of pipe, in words: 'SCH 40 in ASTM A106-B'. */
export const choicesForSize=(entry,dn)=>entry.lines.filter(l=>l.size==='DN '+dn).map(l=>[l.schedule?'SCH '+l.schedule:l.wallMm?l.wallMm+' mm':'',l.material].filter(Boolean).join(' in '));
/** What a class of the list gives: the values all its lines share, and what it allows for each size of pipe. */
export function classFromList(entry,{document,edition}){
 const one=k=>{const all=[...new Set(entry.lines.map(l=>l[k]).filter(Boolean))];return all.length===1?all[0]:'';},notes=[],bySize=new Map();
 for(const l of entry.lines)(bySize.get(l.size)||bySize.set(l.size,[]).get(l.size)).push(l);
 const sections=[],walls=[];
 for(const [size,lines] of bySize){
  const schedules=[...new Set(lines.map(l=>l.schedule).filter(Boolean))],materials=[...new Set(lines.map(l=>l.material).filter(Boolean))],complete=schedules.length>0&&lines.every(l=>l.schedule);
  if(!complete)walls.push(size);if(!complete&&!materials.length)continue;
  sections.push({id:`PIPE-${size.replace(/\s+/g,'-')}`,reference:`Line ${lines.map(l=>l.line).join(', ')} of the list, class ${entry.name}`,component:'PIPE',size,...(complete?{schedules}:{}),...(materials.length?{materials}:{})});
 }
 const values={pipingClass:entry.name},rating=one('rating'),material=one('material'),corrosion=one('corrosion');
 if(rating)values.rating=rating;else notes.push('the rating differs or is missing');
 if(material)values.material=material;else notes.push('the pipe material differs between sizes, so choose it on the line');
 if(walls.length)notes.push(`${walls.length} ${walls.length===1?'size has a wall in mm':'sizes have a wall in mm'} and no schedule (${walls.join(', ')}), so only the material is checked there`);
 if(corrosion)notes.push('corrosion allowance in the list: '+corrosion);
 return {values,qualification:{schemaVersion:1,source:{document,edition},sections,service:[]},notes};
}
