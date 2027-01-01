// The PCF that people hand to another program: the common basic layout. One head for each line, the names and units
// that readers expect, and nothing that only this editor understands. The project file keeps the rest.
import {engineeringPcfBlocks} from './engineering-pcf-writer.js';
import {componentQuantities} from '../../core/engineering/engineering-quantities.js';
import {boltInchesToMm} from '../../core/engineering/bolt-size.js';
const HEAD='PIPELINE-REFERENCE',keyOf=line=>line.trim().split(/\s+/)[0],valueOf=line=>line.trim().slice(keyOf(line).length).trim();
/** What a part drawn in the editor says in the file. Parts read from a PCF keep every line they came with. */
const KEYS=['END-POINT','CO-ORDS','CENTRE-POINT','BRANCH1-POINT','TEXT','SKEY','ANGLE','FLAT-DIRECTION','ITEM-CODE','SCHEDULE','RATING','MATERIAL','WEIGHT','NAME','TAG','SUPPORT-KIND','BOLT-DIA','BOLT-LENGTH','BOLT-QUANTITY'],rank=l=>KEYS.indexOf(keyOf(l));
const NOT_PIPING={NOZZLE:'nozzle','EQUIPMENT-SHELL':'equipment shell','DERIVED-SOLID':'solid',SHAPE:'wall, slab or object','PLACED-OBJECT':'placed object','STEEL-MEMBER':'steel member'};
const internalName=v=>/[0-9a-f]{8}-[0-9a-f]{4}-|^(?:route|part|inline|engineering|attachment):/i.test(v),lineOf=c=>{const v=String(c?.attributes?.[HEAD]??'').trim();return v==='ROUTE-AUTHORED'?'':v;};
/** The turn between the two ends of an elbow, in hundredths of a degree as PCF has it. */
function hundredths(lines){
 const at=key=>lines.filter(l=>keyOf(l)===key).map(l=>valueOf(l).split(/\s+/).slice(0,3).map(Number)),[a,b]=at('END-POINT'),[c]=at('CENTRE-POINT');if(!a||!b||!c)return null;
 const u=c.map((v,i)=>v-a[i]),v=b.map((x,i)=>x-c[i]),n=Math.hypot(...u)*Math.hypot(...v);
 return n?Math.round(Math.acos(Math.max(-1,Math.min(1,u.reduce((s,x,i)=>s+x*v[i],0)/n)))*18000/Math.PI):null;
}
/** An outlet stands on its pipe: the file gives the point on the axis of that pipe and the open end of the branch. */
function outletEnds(c,graph,ends){
 const a=c.attributes||{};let at;try{at=JSON.parse(a['ENGINEERING-ATTACHMENT']||'null');}catch{}
 const host=at&&graph.components['route:'+a.ROUTE_ID+':seg:'+at.segmentId],[p,q]=(host?.anchorIds||[]).map(id=>graph.anchors[id]?.point),face=ends.at(-1);if(!q||!face||!(at.fraction>=0))return null;
 const centre=['x','y','z'].map(k=>Number((p[k]+(q[k]-p[k])*at.fraction).toFixed(6))),bore=v=>v>0?' '+v:'';
 return ['    CENTRE-POINT '+centre.join(' ')+bore(host.derived?.bore),'    BRANCH1-POINT '+valueOf(face).split(/\s+/).slice(0,3).join(' ')+bore(Number(a.BRANCH_SIZE||a.SIZE))];
}
const pounds=graph=>(graph.document?.pcf?.headerLines||[]).some(l=>/^\s*UNITS-WEIGHT\s+LB/i.test(l));
function commonBlock(text,c,graph){
 const [first,...rest]=text.trimEnd().split('\n'),lines=rest.filter(l=>!/^\s*ENGINEERING-/.test(l)),authored=!c.derived?.pcfSource,type=first.trim();
 if(!authored)return [first,...lines.filter(l=>keyOf(l)!==HEAD)];
 const a=c.attributes||{},out=lines.filter(l=>rank(l)>=0&&!(keyOf(l)==='NAME'&&internalName(valueOf(l)))&&valueOf(l)!=='UNSPECIFIED'&&!['ANGLE','MATERIAL'].includes(keyOf(l))&&!(/^(?:SUPPORT|BOLT)$/.test(type)&&/^(?:SCHEDULE|RATING)$/.test(keyOf(l)))),sub=String(a.SUBTYPE||'').toUpperCase();
 // A place worked out along a pipe can end in 999.9999999999999.
 for(const [i,l] of out.entries())if(rank(l)<4)out[i]=l.replace(/-?\d+\.\d{7,}(?:e-?\d+)?/g,v=>String(Number(Number(v).toFixed(6))));
 const ends=type==='OLET'&&outletEnds(c,graph,out.filter(l=>keyOf(l)==='END-POINT'));if(ends)out.splice(0,out.length,...ends,...out.filter(l=>rank(l)>3));
 if(type==='ELBOW'||type==='BEND'){const angle=hundredths(lines);if(angle)out.push('    ANGLE '+angle);}
 // The weight that the buying list has. Pipe is weighed by its length, and its file says none. A bolt set says none
 // either: readers differ on whether that weight is one bolt or the whole set.
 const kg=type==='PIPE'||type==='BOLT'?null:componentQuantities({type:c.type,attributes:a,geometry:c.derived?.engineeringGeometry||{}}).dryMassKg,at=out.findIndex(l=>keyOf(l)==='WEIGHT');if(kg!==null)out.splice(at<0?out.length:at,at<0?0:1,'    WEIGHT '+Number((pounds(graph)?kg/.45359237:kg).toFixed(3)));
 const inches=type==='BOLT'&&boltInchesToMm(a['BOLT-SIZE-UNC']),dia=out.findIndex(l=>keyOf(l)==='BOLT-DIA');if(inches&&dia>=0)out[dia]='    BOLT-DIA '+Number((Number(valueOf(out[dia]))*inches/Number(a['BOLT-DIA'])).toFixed(4));
 const material=a['MATERIAL-GRADE']||a.MATERIAL;if(material&&type!=='SUPPORT')out.push('    MATERIAL '+String(material).replace(/[\r\n]+/g,' '));
 return [type==='REDUCER'?(/ECC/.test(sub)?'REDUCER-ECCENTRIC':'REDUCER-CONCENTRIC'):type,...out.sort((x,y)=>rank(x)-rank(y))];
}
/** The parts line by line, in the order in which the lines were drawn. Parts without a line number come first: a head would give them one. */
function byLine(graph){
 const lines=new Map([['',[]]]);for(const [id,c] of Object.entries(graph.components||{})){const line=lineOf(c);if(!lines.has(line))lines.set(line,[]);lines.get(line).push([id,c]);}
 return {...graph,components:Object.fromEntries([...lines.values()].flat())};
}
export function* commonPcfBlocks(graph,warnings=[]){
 const foreign=Boolean(graph.document?.pcf),all=foreign?graph:byLine(graph),notes=[],left={},without={'an item code':{},'a weight':{}};let head=null,line='',unnumbered=0;
 const heading=(name,c)=>{line=name;const spec=String(c?.attributes?.['PIPING-CLASS']||c?.attributes?.['PIPING-SPEC']||'').trim();return HEAD+' '+name.replace(/[\r\n]+/g,' ')+'\n'+(spec?'    PIPING-SPEC '+spec+'\n':'');};
 for(const text of engineeringPcfBlocks(all,notes)){
  if(!head){
   // The first piece is the head of the file, as read or as this editor writes it.
   head=text.replace(/^ISOGEN-FILES[ \t]*$/m,'ISOGEN-FILES ISOGEN.FLS');line=valueOf(head.split('\n').find(l=>keyOf(l)===HEAD)||'');yield head;continue;
  }
  const id=/^\s*ENGINEERING-ID (.+)$/m.exec(text)?.[1],c=id&&all.components[id];
  if(!c){if(keyOf(text)===HEAD)line=valueOf(text.split('\n')[0]);yield text;continue;}
  const kind=NOT_PIPING[String(c.type).toUpperCase()];if(kind&&!c.derived?.pcfSource){left[kind]=(left[kind]||0)+1;continue;}
  const own=lineOf(c);if(own&&own!==line)yield heading(own,c);else if(!own)unnumbered++;
  // A record that this editor does not know goes out as it came in.
  if(c.derived?.pcfSource?.sourceOnly){yield text;continue;}
  const block=commonBlock(text,c,all);yield block.join('\n')+'\n';
  if(!c.derived?.pcfSource)for(const [key,what] of [['ITEM-CODE','an item code'],['WEIGHT','a weight']])if(!block.some(l=>keyOf(l)===key)){const name=block[0]==='BOLT'?'bolt set':block[0].toLowerCase();without[what][name]=(without[what][name]||0)+1;}
 }
 // What the parts of a line still lack, once for each line and kind of part.
 const said={};for(const n of notes){if(/application|portable|carried as INSTRUMENT/.test(n))continue;const id=Object.hasOwn(all.components,n.split(': ')[0])?n.split(': ')[0]:null,c=id&&all.components[id],t=c?[lineOf(c),String(c.type).toLowerCase()].filter(Boolean).join(' ')+n.slice(id.length):n;said[t]=(said[t]||0)+1;}
 for(const [t,n] of Object.entries(said))warnings.push(t+(n>1?' ('+n+' times)':''));
 for(const [what,kinds] of Object.entries(without)){const list=Object.entries(kinds).map(([kind,n])=>n+' '+kind+(n===1?'':'s')).join(', ');if(list)warnings.push('Without '+what+(what==='an item code'?', as no catalogue record is given: ':': ')+list);}
 for(const [kind,n] of Object.entries(left))warnings.push(n+' '+kind+(n===1?'':'s')+' left out: a PCF holds pipe and its parts');
 if(unnumbered)warnings.push(unnumbered+(unnumbered===1?' part has':' parts have')+' no line number');
}
