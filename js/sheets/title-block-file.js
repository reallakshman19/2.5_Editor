// Reads a title block of your own from a DXF: its lines, its texts, and as fields its attribute definitions or, in a file
// that shows a filled one, its attributes. It is kept with the drawing for one size of paper; the sheets stay as they are.
import {DxfRenderAdapter} from '../../formats/dxf/render/dxf-render-adapter.js';
import {resolveTextGeometry} from '../../formats/dxf/render/dxf-text-renderer.js';
import {unitMm} from '../../geometry/cad/sheet.js';
import {textStarts} from './paper.js';
import {textWidth} from '../../geometry/cad/text-width.js';
/** Other names that the usual fields have in title blocks. */
const SAME={DRAWING_NO:/^(DRAWING|DRG|DWG|DOC(UMENT)?)_?(NO|NUM(BER)?|NR)?$|^NUMBER$/,REV:/^REV(ISION)?(_?(NO|NUM(BER)?))?$/,TITLE:/^(DRAWING_?|DWG_?)?TITLE(_?1|_?LINE_?1)?$/,SUBTITLE:/^SUB_?TITLE$|^(DRAWING_?|DWG_?)?TITLE(_?2|_?LINE_?2)$/,DATE:/^(DRAWN_?|ISSUE_?)?DATE$/,DRAWN:/^DRAWN(_?BY)?$|^DRN$/,CHECKED:/^(CHECKED|CHKD?|CHECK)(_?BY)?$/,APPROVED:/^(APPROVED|APPD?|APVD)(_?BY)?$/,PROJECT:/^PROJECT(_?(NAME|TITLE))?$/,CLIENT:/^(CLIENT|CUSTOMER)(_?NAME)?$/,SCALE:/^SCALE$/,SHEET:/^(SHEET|SHT)(_?(NO|NUM(BER)?))?$/,SHEETS:/^(SHEETS|OF|TOTAL_?SHEETS|SHEET_?COUNT)$/,SIZE:/^((PAPER|SHEET)_?)?SIZE$/};
export function fieldName(tag){const t=String(tag||'').trim().toUpperCase().replace(/[^A-Z0-9_]+/g,'_').replace(/^_+|_+$/g,'');return Object.keys(SAME).find(k=>SAME[k].test(t))||t;}
const MOST=20000;
/** The parts of a file that can hold a title block: its layouts, then the drawing itself. */
function places(doc){
 const own=doc.entities.filter(e=>!e.state?.deleted),paper=own.filter(e=>e.space==='paper'),blocks=[...(doc.blocks?.values?.()||[])].filter(b=>/^\*PAPER_SPACE/i.test(b.name)).map(b=>b.entities||[]);
 return [paper,...blocks].map(l=>l.filter(e=>e.type!=='VIEWPORT')).filter(l=>l.length).map(entities=>({entities,k:1})).concat({entities:own.filter(e=>e.space!=='paper'),k:unitMm(doc)}).filter(p=>p.entities.length);
}
/**
 * `paper` is {w, h} of the sheet it is for, in mm. Throws in plain words when the file can not be a title block for it.
 * Gives {block, notes}.
 */
export function titleBlockFrom(doc,name,paper){
 const all=places(doc);if(!all.length)throw Error(name+' is empty');let first=null;
 for(const place of all)try{return read(doc,place,name,paper);}catch(e){first??=e;}throw first;
}
function read(doc,{entities,k:unit},name,paper){
 const view=Object.create(doc,{entities:{value:entities}}),model=DxfRenderAdapter.buildRenderModel(view,{includePaperSpace:true,arcSegments:48}),lines=[],texts=[],fields=[],notes=[],tagged=new Set();let left=0,k=unit;
 // A layout in inches: far too small for its paper, and right at 25.4 mm to the inch.
 const b=model.bounds;if(b?.size&&Math.max(b.size.x,b.size.y)*k<Math.max(paper.w,paper.h)/20)k*=25.4;
 const p=q=>[q.x*k,q.y*k],add=(pts,w)=>{for(let i=0;i+1<pts.length;i++){const [a,b]=[p(pts[i]),p(pts[i+1])];if([...a,...b].every(Number.isFinite)&&Math.hypot(a[0]-b[0],a[1]-b[1])>1e-6)lines.push([...a,...b,w]);}};
 // A text of several lines becomes one text for each.
 const word=t=>{const h=t.height*k,starts=textStarts({lines:t.lines||[t.text],hAlign:t.hAlign,vAlign:t.vAlign,turn:t.rotationRad||0,wide:t.widthFactor||1,bold:t.fontMeta?.bold},h),[x,y]=p(t.position),turn=(t.rotationRad||0)*180/Math.PI;return starts.map(s=>({x:x+s.x,y:y+s.y,h,...(Math.abs(turn)>.01?{turn}:{}),text:s.line}));};
 const filled=new Set([...entities,...entities.flatMap(e=>e.attributes?.attribs||[]),...[...(doc.blocks?.values?.()||[])].flatMap(b=>b.entities||[])].filter(e=>e.type==='ATTDEF'||e.type==='ATTRIB').map(e=>e.id));
 for(const q of model.primitives){
  const w=Math.max(.13,Number(q.style?.lineWeight)||.25);
  if(q.type==='text'){if(filled.has(q.occurrence?.leafEntityId))continue;for(const t of word(q))if(t.text.trim())texts.push(t);}
  else if(q.type==='hatch'||q.type==='solid')left++;
  else if(q.type==='dimension'){for(const s of q.segments||[])add(s,w);}
  else if(!q.unbounded&&q.points?.length>1)add(q.closed?[...q.points,q.points[0]]:q.points,w);
 }
 // The fields: definitions of the file itself or of the block that is placed in it.
 const field=(a,at)=>{
  const tag=fieldName(a.attributes?.tag);if(!tag||tagged.has(tag))return;tagged.add(tag);
  const g=resolveTextGeometry(a),h=g.height*k*at.size,turn=(g.rotationRad||0)+at.turn,[start]=textStarts({lines:[''],hAlign:'LEFT',vAlign:g.vAlign,turn},h),pt=at.place(g.position),align=['CENTER','MIDDLE'].includes(g.hAlign)?'CENTER':g.hAlign==='RIGHT'?'RIGHT':null;
  fields.push({tag,x:pt.x*k+start.x,y:pt.y*k+start.y,h,...(align?{align}:{}),...(Math.abs(turn)>1e-4?{turn:turn*180/Math.PI}:{}),...(a.attributes?.prompt?{prompt:a.attributes.prompt}:{})});
 };
 const flat={size:1,turn:0,place:q=>q};
 for(const e of entities){
  if(e.type==='ATTDEF')field(e,flat);
  if(e.type!=='INSERT')continue;for(const a of e.attributes?.attribs||[])field(a,flat);
  const block=doc.getBlock?.(e.attributes?.blockName),g=e.geometry||{},s=g.scale||{x:1,y:1},r=(Number(g.rotation)||0)*Math.PI/180,o=g.insertionPoint||{x:0,y:0},b=block?.basePoint||{x:0,y:0};
  for(const a of block?.entities||[])if(a.type==='ATTDEF')field(a,{size:Math.abs(s.y??1),turn:r,place:q=>{const x=(q.x-b.x)*(s.x??1),y=(q.y-b.y)*(s.y??1);return {x:o.x+x*Math.cos(r)-y*Math.sin(r),y:o.y+x*Math.sin(r)+y*Math.cos(r)};}});
 }
 if(!lines.length)throw Error(name+' has no lines that could be a title block');
 if(lines.length>MOST)throw Error(name+' has '+lines.length+' lines. A title block has far fewer; choose a file that holds only the title block');
 const box={x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity};for(const [a,b,c,d] of lines){box.x0=Math.min(box.x0,a,c);box.x1=Math.max(box.x1,a,c);box.y0=Math.min(box.y0,b,d);box.y1=Math.max(box.y1,b,d);}
 const w=box.x1-box.x0,h=box.y1-box.y0;
 if(w>paper.w+.5||h>paper.h+.5)throw Error(`${name} is ${Math.round(w)} x ${Math.round(h)} mm and this sheet ${paper.w} x ${paper.h} mm. Choose the paper that it was drawn for, or draw it at 1:1 in mm`);
 // Where it lies on the paper: as drawn when that is inside the sheet, else in the middle, or at the right for a small box.
 const inside=box.x0>=-.5&&box.y0>=-.5&&box.x1<=paper.w+.5&&box.y1<=paper.h+.5,small=w<paper.w*.7||h<paper.h*.7,dx=inside?0:small?paper.w-10-box.x1:(paper.w-w)/2-box.x0,dy=inside?0:small?10-box.y0:(paper.h-h)/2-box.y0;
 const moved=t=>({...t,x:t.x+dx,y:t.y+dy}),outLines=lines.map(([a,b,c,d,z])=>[a+dx,b+dy,c+dx,d+dy,z]);
 const upright=outLines.filter(([a,b,c,d])=>Math.abs(a-c)<.01&&Math.abs(b-d)>1).map(([a,b,,d])=>[a,Math.min(b,d),Math.max(b,d)]);
 const outFields=fields.map(moved).map(f=>{ // As wide as its cell: up to the next upright line on each side.
  if(f.turn)return f;const mid=f.y+f.h/2,right=Math.min(paper.w,...upright.filter(([x,a,b])=>x>f.x+.01&&a<=mid&&b>=mid).map(l=>l[0])),leftEdge=Math.max(0,...upright.filter(([x,a,b])=>x<f.x-.01&&a<=mid&&b>=mid).map(l=>l[0]));
  const room=f.align==='RIGHT'?f.x-leftEdge:f.align==='CENTER'?2*Math.min(f.x-leftEdge,right-f.x):right-f.x;return room>2?{...f,width:Math.max(2,room-1)}:f;});
 const frame={x:box.x0+dx,y:box.y0+dy,w,h},own=[...outFields,...texts.map(moved)];
 // The part with the words is the box; the views get the room beside or above it.
 let area=small?{x:20,y:10,w:paper.w-30,h:paper.h-20}:frame,titleBox=small?frame:null;
 if(!small&&own.length){const ends=own.map(f=>({x0:f.x-(f.align==='RIGHT'?f.width||0:0),x1:f.x+(f.align==='RIGHT'?0:f.width||textWidth(f.text||'',f.h)||0),y0:f.y,y1:f.y+f.h})),low=ends.filter(e=>e.y1<frame.y+frame.h*.45),u=low.length?low:ends;const x0=Math.max(frame.x,Math.min(...u.map(e=>e.x0))-5),y1=Math.min(frame.y+frame.h,Math.max(...u.map(e=>e.y1))+5);titleBox={x:x0,y:frame.y,w:frame.x+frame.w-x0,h:y1-frame.y};if(titleBox.h>frame.h*.6&&titleBox.w>frame.w*.6)titleBox=null;}
 if(left)notes.push(left===1?'One filled area is left out':left+' filled areas are left out');
 if(!fields.length)notes.push('It has no attributes, so the sheet fills in nothing. Attribute definitions such as TITLE, DRAWING_NO, REV and SCALE become fields');
 return {block:{name:String(name).replace(/\.[^.]*$/,''),w:paper.w,h:paper.h,lines:outLines,texts:texts.map(moved),fields:outFields,box:titleBox,area},notes};
}
