// The sheets while they are arranged: every step gives a new record and changes nothing in place, so that the window can
// throw it away and the drawing gets one step at the end. Nothing in here knows the page.
import {SCALES,SHEET_SIZES,SHARED_FIELDS,fittingScale,scaleText,sheetId,sheetSize,titleBlockKey,titleBlockOf,viewArea,viewTransform} from '../../geometry/cad/sheet.js';
const SMALLEST=20,round=v=>Math.round(v*100)/100;
export const sheetsOf=setup=>setup?.sheets||[];
export const sheetOf=(setup,id)=>sheetsOf(setup).find(s=>s.id===id)||null;
const withSheets=(setup,sheets)=>({...(setup||{}),sheets}),change=(setup,id,f)=>withSheets(setup,sheetsOf(setup).map(s=>s.id===id?f(s):s));
export const changeSheet=(setup,id,patch)=>change(setup,id,s=>({...s,...patch}));
export const changeView=(setup,id,view,patch)=>change(setup,id,s=>({...s,views:s.views.map(v=>v.id===view?{...v,...patch}:v)}));
const freeName=(setup,stem='Sheet')=>{const names=new Set(sheetsOf(setup).map(s=>s.name.toUpperCase()));let n=1;while(names.has((stem+' '+n).toUpperCase()))n++;return stem+' '+n;};

/** Where a drawing of this extent goes: the free place beside or above the title box that lets it be largest. */
export function bestPlace(block,bounds,mm,wanted=null,gap=5){
 const a=block.area,b=block.box,inset=r=>({x:r.x+gap,y:r.y+gap,w:r.w-2*gap,h:r.h-2*gap}),W=bounds?Math.max(bounds.x1-bounds.x0,1e-9):0,H=bounds?Math.max(bounds.y1-bounds.y0,1e-9):0,M=10;
 const places=[viewArea(block,gap)];if(b)places.push(inset({x:a.x,y:b.y+b.h,w:a.w,h:a.y+a.h-b.y-b.h}),inset({x:a.x,y:a.y,w:b.x-a.x,h:a.h}));
 const good=places.filter(r=>r.w>=SMALLEST&&r.h>=SMALLEST).map(r=>({r,scale:W?fittingScale(W,H,Math.max(1,r.w-2*M),Math.max(1,r.h-2*M),mm):1}));
 if(!good.length)good.push({r:inset(a),scale:1});
 const top=good.reduce((x,y)=>y.scale<x.scale||y.scale===x.scale&&y.r.w*y.r.h>x.r.w*x.r.h?y:x);return {rect:top.r,scale:wanted||top.scale};
}
export function newView(setup,sheet,picture,scale=null){
 const block=titleBlockOf(setup,sheet),b=picture.bounds,{rect,scale:s}=bestPlace(block,b,picture.mm,scale);
 return {id:sheetId(),...Object.fromEntries(Object.entries(rect).map(([k,v])=>[k,round(v)])),cx:b?(b.x0+b.x1)/2:0,cy:b?(b.y0+b.y1)/2:0,scale:s};
}
/** A new sheet with the whole drawing at the largest usual scale that fits. */
export function addSheet(setup,picture,{size='A3',portrait=false}={}){
 const like=sheetsOf(setup).at(-1),sheet={id:sheetId(),name:freeName(setup),size:like?.size||size,...(like?.portrait||portrait?{portrait:true}:{}),fields:like?Object.fromEntries(Object.entries(like.fields).filter(([k])=>!['DRAWING_NO','SUBTITLE'].includes(k))):{},views:[]};
 sheet.views=[newView(setup,sheet,picture)];return {setup:withSheets(setup,[...sheetsOf(setup),sheet]),id:sheet.id};
}
export function copySheet(setup,id){
 const at=sheetsOf(setup).findIndex(s=>s.id===id),s=sheetsOf(setup)[at],copy={...s,id:sheetId(),name:freeName(setup),fields:{...s.fields},views:s.views.map(v=>({...v,id:sheetId()}))},sheets=[...sheetsOf(setup)];sheets.splice(at+1,0,copy);
 return {setup:withSheets(setup,sheets),id:copy.id};
}
export function removeSheet(setup,id){const sheets=sheetsOf(setup),at=sheets.findIndex(s=>s.id===id),left=sheets.filter(s=>s.id!==id);return {setup:withSheets(setup,left),id:left[Math.min(at,left.length-1)]?.id||null};}
export function shiftSheet(setup,id,by){const sheets=[...sheetsOf(setup)],at=sheets.findIndex(s=>s.id===id),to=at+by;if(to<0||to>=sheets.length)return setup;sheets.splice(to,0,...sheets.splice(at,1));return withSheets(setup,sheets);}
/** Another paper: each view keeps its scale and what it shows; a single view takes the free room of the new paper. */
export function changePaper(setup,id,{size,portrait},picture){
 const s=sheetOf(setup,id),next={...s,size:SHEET_SIZES[size]?size:s.size,portrait:Boolean(portrait)};if(!next.portrait)delete next.portrait;const old=sheetSize(s),now=sheetSize(next);
 if(next.views.length===1){const v=next.views[0],{rect}=bestPlace(titleBlockOf(setup,next),picture.bounds,picture.mm,v.scale);next.views=[{...v,x:round(rect.x),y:round(rect.y),w:round(rect.w),h:round(rect.h)}];}
 else next.views=next.views.map(v=>({...v,x:round(Math.max(0,Math.min(v.x,now.w-v.w))),y:round(Math.max(0,Math.min(v.y+now.h-old.h,now.h-v.h)))}));
 return changeSheet(setup,id,next.portrait?next:{...next,portrait:undefined});
}
/** One corner or side is pulled to a place on the paper. The drawing stays where it is there; only the edge moves. */
export function resizedView(view,side,to,mm){
 const r={x0:view.x,y0:view.y,x1:view.x+view.w,y1:view.y+view.h};if(side.includes('w'))r.x0=Math.min(to.x,r.x1-SMALLEST);if(side.includes('e'))r.x1=Math.max(to.x,r.x0+SMALLEST);if(side.includes('s'))r.y0=Math.min(to.y,r.y1-SMALLEST);if(side.includes('n'))r.y1=Math.max(to.y,r.y0+SMALLEST);
 const box={x:round(r.x0),y:round(r.y0),w:round(r.x1-r.x0),h:round(r.y1-r.y0)},c=viewTransform(view,mm).toDrawing({x:box.x+box.w/2,y:box.y+box.h/2});return {...box,cx:c.x,cy:c.y};
}
export function pannedView(view,dx,dy,mm){const t=viewTransform(view,mm),mid={x:view.x+view.w/2,y:view.y+view.h/2},c=t.toDrawing({x:mid.x-dx,y:mid.y-dy});return {cx:c.x,cy:c.y};}
/** Another scale. The point of the drawing under `at` stays there; without one the middle does. */
export function scaledView(view,scale,mm,at=null){
 if(!at)return {scale};const p=viewTransform(view,mm).toDrawing(at),t=viewTransform({...view,scale,cx:0,cy:0},mm).toDrawing(at);return {scale,cx:p.x-t.x,cy:p.y-t.y};
}
export const nextScale=(scale,larger)=>larger?[...SCALES].reverse().find(s=>s<scale*(1-1e-9))??scale:SCALES.find(s=>s>scale*(1+1e-9))??scale;
export function fittedView(view,picture){
 const b=picture.bounds;if(!b)return {};const a=(view.turn||0)*Math.PI/180,W=b.x1-b.x0,H=b.y1-b.y0,w=Math.abs(W*Math.cos(a))+Math.abs(H*Math.sin(a)),h=Math.abs(W*Math.sin(a))+Math.abs(H*Math.cos(a));
 return {cx:(b.x0+b.x1)/2,cy:(b.y0+b.y1)/2,scale:fittingScale(Math.max(w,1e-9),h,Math.max(1,view.w-10),Math.max(1,view.h-10),picture.mm)};
}
export function setField(setup,id,tag,value){
 if(SHARED_FIELDS.includes(tag))return {...setup,shared:{...(setup.shared||{}),[tag]:value}};
 return change(setup,id,s=>({...s,fields:{...s.fields,[tag]:value}}));
}
export const fieldValue=(setup,sheet,tag)=>(SHARED_FIELDS.includes(tag)?setup?.shared?.[tag]:sheet.fields[tag])??'';
/** The fields that are filled in by hand, in the order of the title block from the top. */
export const openFields=(setup,sheet)=>titleBlockOf(setup,sheet).fields.filter(f=>!['SCALE','SHEET','SHEETS','SIZE'].includes(f.tag)).sort((a,b)=>b.y-a.y||a.x-b.x);
export function setTitleBlock(setup,sheet,block){const {w,h}=sheetSize(sheet),key=titleBlockKey(w,h),titleBlocks={...(setup.titleBlocks||{})};if(block)titleBlocks[key]=block;else delete titleBlocks[key];return {...setup,titleBlocks};}
export const hasOwnBlock=(setup,sheet)=>{const {w,h}=sheetSize(sheet);return Boolean(setup?.titleBlocks?.[titleBlockKey(w,h)]);};

/** The heights of the texts that a view shows, in mm of paper: {least, most}, or null. */
export function textHeights(picture,view){
 const {toPaper,factor}=viewTransform(view,picture.mm);let least=Infinity,most=0;
 for(const o of picture.items)if(o.kind==='text'){const p=toPaper(o.at);if(p.x<view.x||p.x>view.x+view.w||p.y<view.y||p.y>view.y+view.h)continue;const h=o.h*factor;if(h<least)least=h;if(h>most)most=h;}
 return most?{least,most}:null;
}
/** What is worth knowing about a sheet before it is printed. */
export function sheetNotes(setup,sheet,picture){
 const out=[],{w,h}=sheetSize(sheet);
 for(const [i,v] of sheet.views.entries()){
  const name=v.label||(sheet.views.length>1?'View '+(i+1):'The view'),t=textHeights(picture,v);
  if(t&&t.least<1.8)out.push(`${name}: the smallest text is ${t.least.toFixed(1)} mm high on the paper at ${scaleText(v.scale)}`);
  if(v.x<0||v.y<0||v.x+v.w>w||v.y+v.h>h)out.push(name+' reaches over the edge of the paper');
 }
 if(!sheet.views.length)out.push('This sheet has no view of the drawing yet');return out;
}
