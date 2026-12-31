// What a sheet looks like, in mm of paper. The PDF, the print and the preview in the window all draw from here, so that
// they can not differ. A target takes lines, areas and texts in mm from the lower left corner of the sheet:
//   clip(rect) · unclip() · lines(paths, {w, c, dash}) · areas(polygons, c) · text(string, {x, y, h, turn, wide, c, bold, italic, slant})
// where x and y are the start of the base line and h is the height of a capital letter.
import {DxfRenderAdapter} from '../../formats/dxf/render/dxf-render-adapter.js';
import {computeHatchPatternLines} from '../../core/geometry/cad-primitive-generators.js';
import {fieldValues,titleBlockOf,unitMm,viewCaption,viewTransform} from '../../geometry/cad/sheet.js';
import {fitFactor,textWidth} from '../../geometry/cad/text-width.js';
const BLACK=0,GREY=0xc2c2c2,THIN=.13,DOT=.5,FAR=1e9;
/** Colours that would not be seen on white paper are drawn black. */
const seen=(c,index)=>index===7||((c>>16&255)*.3+(c>>8&255)*.59+(c&255)*.11)>235?BLACK:c;
const pale=c=>[16,8,0].reduce((n,s)=>n|Math.round(255-(255-(c>>s&255))*.24)<<s,0);
const unplotted=(doc,name)=>doc.getLayer?.(name)?.source?.rawTags?.some(t=>t.code===290&&Number(t.value)===0);
/**
 * The objects of a drawing as lines, areas and texts in its own coordinates. It holds for any sheet and scale, so it is
 * made once for a state of the drawing.
 */
export function drawingPicture(doc){
 const model=DxfRenderAdapter.buildRenderModel(doc,{arcSegments:180,splineSegments:96}),under=[],items=[],hidden=new Map();let last=null;
 const shown=n=>{if(!hidden.has(n))hidden.set(n,!unplotted(doc,n));return hidden.get(n);};
 const box=(o,pts)=>{for(const p of pts){if(p.x<o.x0)o.x0=p.x;if(p.x>o.x1)o.x1=p.x;if(p.y<o.y0)o.y0=p.y;if(p.y>o.y1)o.y1=p.y;}return o;},none=()=>({x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity});
 for(const p of model.primitives){
  const s=p.style||{},c=seen(Number(s.color)||0,s.colorIndex),w=Math.max(THIN,Number(s.lineWeight)||0),dash=s.lineTypePattern?.pattern?.length?s.lineTypePattern.pattern:null;if(!shown(p.layer))continue;
  // Lines that look alike are one item, up to a size that still lets a view leave out what it doesn't show.
  const line=(pts,width=w,pattern=dash)=>{pts=pts.filter(q=>Number.isFinite(q?.x)&&Number.isFinite(q?.y));if(pts.length<2)return;
   if(!(last&&last.kind==='lines'&&last.w===width&&last.c===c&&last.dash===pattern&&last.paths.length<200))items.push(last={kind:'lines',w:width,c,dash:pattern,paths:[],...none()});last.paths.push(pts);box(last,pts);};
  const area=(polygons,to=items,color=c)=>{if(polygons.length){last=null;to.push({kind:'areas',c:color,pale:to===under,polygons,...box(none(),polygons.flat())});}};
  const text=(at,h,lines,more)=>{if(!lines.some(t=>t.trim())||!(h>0))return;last=null;const r=h*1.7*(Math.max(...lines.map(t=>t.length))+lines.length*2);items.push({kind:'text',c,at,h,lines,...more,x0:at.x-r,x1:at.x+r,y0:at.y-r,y1:at.y+r});};
  switch(p.type){
   case 'line':if(p.unbounded){const {origin:o,direction:d,ray}=p.unbounded;last=null;items.push({kind:'endless',w,c,dash,o,d,ray});}else line(p.points);break;
   case 'text':{const m=p.fontMeta||{};text(p.position,p.height,p.lines||String(p.text||'').split('\n'),{turn:p.rotationRad||0,wide:p.widthFactor||1,hAlign:p.hAlign,vAlign:p.vAlign,bold:Boolean(m.bold),italic:Boolean(m.italic),slant:Number(m.oblique??p.obliqueAngle)||0});break;}
   case 'dimension':for(const pair of p.segments||[])line(pair,w,null);area(p.fills||[]);if(p.label&&p.text)text(p.label.position,p.label.height,String(p.text).split('\n'),{turn:p.label.rotationRad||0,wide:1,hAlign:p.label.hAlign,vAlign:p.label.vAlign});break;
   case 'leader':line(p.points);if(p.arrow)area([[p.arrow.tip,p.arrow.left,p.arrow.right]]);break;
   case 'polyline':if(p.strokeTriangles?.length){area(p.strokeTriangles);for(const g of p.strokeCenterlineSegments||[])line(g.points);}else line(p.closed&&p.points.length>2?[...p.points,p.points[0]]:p.points);break;
   case 'solid':area(p.triangles||[]);(p.points||[]).forEach((a,i,all)=>{const bit=all.length===4&&i===2?3:i;if(i+1<all.length&&!p.hiddenEdges?.[i]&&!((p.invisibleEdges??0)&(1<<bit)))line([a,all[i+1]]);});break;
   case 'hatch':{const rims=(p.boundaries?.length?p.boundaries:[{points:p.points||[]}]).map(b=>b.points).filter(b=>b.length>2);for(const b of rims)line([...b,b[0]],THIN);
    if(p.isSolid)area(rims,under,pale(c));else for(const pair of computeHatchPatternLines(rims.map(points=>({points})),{angleDeg:p.angle??45,spacing:Math.max(10,120*(Number(p.scale)||1))}))line(pair,THIN,null);break;}
   case 'point':case 'unknown':if(p.position){last=null;items.push({kind:'dot',c,at:p.position,...box(none(),[p.position])});}break;
   default:line(p.points||[]);
  }
 }
 const b=model.bounds;return {doc,items:[...under,...items],mm:unitMm(doc),bounds:b?.size&&Number.isFinite(b.min?.x)?{x0:b.min.x,y0:b.min.y,x1:b.max.x,y1:b.max.y}:null};
}
/** The part of a line inside a rectangle, or null. */
function within(a,b,r){
 let t0=0,t1=1;const dx=b.x-a.x,dy=b.y-a.y;
 for(const [p,q] of [[-dx,a.x-r.x0],[dx,r.x1-a.x],[-dy,a.y-r.y0],[dy,r.y1-a.y]]){if(p===0){if(q<0)return null;continue;}const t=q/p;if(p<0){if(t>t1)return null;if(t>t0)t0=t;}else{if(t<t0)return null;if(t<t1)t1=t;}}
 const at=t=>t===0?a:t===1?b:{x:a.x+t*dx,y:a.y+t*dy};return [at(t0),at(t1)];
}
/** Lines that end far outside are cut a little outside of the view: a PDF holds no such numbers. */
function near(path,r){
 if(path.every(p=>p.x>=r.x0&&p.x<=r.x1&&p.y>=r.y0&&p.y<=r.y1))return [path];const out=[];let run=null;
 for(let i=0;i+1<path.length;i++){const s=within(path[i],path[i+1],r);if(!s){run=null;continue;}if(run&&s[0]===path[i])run.push(s[1]);else out.push(run=[...s]);if(s[1]!==path[i+1])run=null;}return out;
}
/** The dashes on paper: as drawn while they can be told apart there, else in the size that the line type has on paper. */
export function paperDash(pattern,factor){
 if(!pattern)return null;const total=pattern.reduce((n,v)=>n+Math.abs(v),0);if(!(total>0))return null;
 const drawn=total*factor,k=drawn>=1.5&&drawn<=80?factor:total<3?25.4:1,out=[];
 for(const v of pattern){const n=Math.abs(v)*k;if(out.length%2===(v<0?1:0))out.push(n);else if(out.length)out[out.length-1]+=n;else out.push(0,n);}
 if(out.length%2)out.push(0);return out;
}
/** Where the lines of a text start, for a text with capitals of height h. */
export function textStarts(t,h){
 const step=h*5/3,n=t.lines.length,v=String(t.vAlign||'BASELINE').toUpperCase(),a=String(t.hAlign||'LEFT').toUpperCase(),block=h+(n-1)*step;
 const first=v==='TOP'?-h:v==='MIDDLE'?block/2-h:v==='BOTTOM'?block-h:0,c=Math.cos(t.turn||0),s=Math.sin(t.turn||0);
 return t.lines.map((line,i)=>{const w=(textWidth(line,h,t.bold)??line.length*h*.8)*(t.wide||1),x=a==='CENTER'||a==='MIDDLE'?-w/2:a==='RIGHT'?-w:0,y=first-i*step;return {line,x:x*c-y*s,y:x*s+y*c};});
}
/** Draws one view of the drawing at its place on the sheet. */
export function drawView(target,picture,view,{color=false}={}){
 const {toPaper,toDrawing,factor,angle}=viewTransform(view,picture.mm),rect={x:view.x,y:view.y,w:view.w,h:view.h},edge={x0:view.x-20,y0:view.y-20,x1:view.x+view.w+20,y1:view.y+view.h+20};
 const corners=[[edge.x0,edge.y0],[edge.x1,edge.y0],[edge.x1,edge.y1],[edge.x0,edge.y1]].map(([x,y])=>toDrawing({x,y})),lo=k=>Math.min(...corners.map(p=>p[k])),hi=k=>Math.max(...corners.map(p=>p[k])),seenBox={x0:lo('x'),y0:lo('y'),x1:hi('x'),y1:hi('y')},ink=c=>color?c:BLACK;
 target.clip(rect);
 for(const o of picture.items){
  if(o.x0>seenBox.x1||o.x1<seenBox.x0||o.y0>seenBox.y1||o.y1<seenBox.y0)continue;
  if(o.kind==='lines'){const paths=o.paths.flatMap(p=>near(p.map(toPaper),edge));if(paths.length)target.lines(paths,{w:o.w,c:ink(o.c),dash:paperDash(o.dash,factor)});}
  else if(o.kind==='areas')target.areas(o.polygons.map(p=>p.map(toPaper)),color?o.c:o.pale?GREY:BLACK);
  else if(o.kind==='text'){const at=toPaper(o.at),h=o.h*factor,turn=(o.turn||0)+angle;for(const q of textStarts({...o,turn},h))if(q.line.trim())target.text(q.line,{x:at.x+q.x,y:at.y+q.y,h,turn,wide:o.wide||1,c:ink(o.c),bold:o.bold,italic:o.italic,slant:o.slant});}
  else if(o.kind==='dot'){const p=toPaper(o.at);target.lines([[p,p]],{w:DOT,c:ink(o.c),dash:null});}
  else{const p=toPaper(o.o),q=toPaper({x:o.o.x+o.d.x,y:o.o.y+o.d.y}),n=Math.hypot(q.x-p.x,q.y-p.y);if(!(n>0))continue;const ux=(q.x-p.x)/n*FAR,uy=(q.y-p.y)/n*FAR,s=within(o.ray?p:{x:p.x-ux,y:p.y-uy},{x:p.x+ux,y:p.y+uy},edge);if(s)target.lines([s],{w:o.w,c:ink(o.c),dash:paperDash(o.dash,factor)});}
 }
 target.unclip();
 if(view.hideFrame===false)target.lines([[[0,0],[1,0],[1,1],[0,1],[0,0]].map(([x,y])=>({x:view.x+x*view.w,y:view.y+y*view.h}))],{w:.25,c:BLACK,dash:null});
}
/** The frame, the title block with its filled fields and the lines under the views. */
export function drawFrame(target,setup,sheet){
 const title=titleBlockOf(setup,sheet),values=fieldValues(setup,sheet),pen=new Map();
 for(const [ax,ay,bx,by,w] of title.lines){if(!pen.has(w))pen.set(w,[]);pen.get(w).push([{x:ax,y:ay},{x:bx,y:by}]);}
 for(const [w,paths] of pen)target.lines(paths,{w,c:BLACK,dash:null});
 const word=(t,text,wide=1)=>{if(!String(text).trim())return;const turn=(t.turn||0)*Math.PI/180,[q]=textStarts({lines:[String(text)],hAlign:t.align,vAlign:'BASELINE',turn,wide},t.h);target.text(q.line,{x:t.x+q.x,y:t.y+q.y,h:t.h,turn,wide,c:BLACK});};
 for(const t of title.texts)word(t,t.text,t.width?fitFactor(t.text,t.h,t.width):1);
 for(const f of title.fields){const v=values[f.tag]||'';word(f,v,fitFactor(v,f.h,f.width));}
 for(const v of sheet.views){const c=viewCaption(sheet,v);if(c)word({...c,align:'CENTER'},c.text);}
}
/** Everything of a sheet. */
export function drawSheet(target,picture,setup,sheet){for(const v of sheet.views)drawView(target,picture,v,{color:Boolean(sheet.color)});drawFrame(target,setup,sheet);}
