// Snapping while something is dragged: one of its own points meets a point of something else on
// screen. Without a match the distance is rounded to a value that is easy to read.
import {KEYS,add,minus} from './view-frame.js';
import {niceStep,roundTo} from '../renderer/easy-length.js';
export {niceStep,roundTo};
const CELL=12,REACH=10,MAX_TARGETS=60000;

export function createDragSnap(frame,own,targets){
 const r=frame.rect(),grid=new Map(),cell=(x,y)=>x*73856093^y*19349663;let count=0;
 for(const t of targets){
  if(++count>MAX_TARGETS)break;const s=frame.screen(t.point,r);if(!s||s.x<r.left-REACH||s.x>r.right+REACH||s.y<r.top-REACH||s.y>r.bottom+REACH)continue;
  const k=cell(Math.floor(s.x/CELL),Math.floor(s.y/CELL)),row={...t,s};const list=grid.get(k);if(list)list.push(row);else grid.set(k,[row]);
 }
 const f=frame.facing(),flat=Object.keys(f).find(k=>f[k]>.999)?.toLowerCase()||null;
 /** The match nearest to the pointer's own idea of where to go. `axis` limits the move to one axis. */
 function find(delta,axis=null){
  let best=null;
  for(const from of own){
   const p=add(from,delta),s=frame.screen(p,r);if(!s)continue;const cx=Math.floor(s.x/CELL),cy=Math.floor(s.y/CELL);
   for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const t of grid.get(cell(cx+i,cy+j))||[]){
    const px=Math.hypot(t.s.x-s.x,t.s.y-s.y);if(px>REACH||best&&px>=best.px)continue;
    let d=minus(t.point,from);
    if(axis){const only=Object.fromEntries(KEYS.map(k=>[k,k===axis?d[k]:0])),q=frame.screen(add(from,only),r);if(!q||Math.hypot(t.s.x-q.x,t.s.y-q.y)>2)continue;d=only;}
    // In a straight view the depth is not visible, so it stays as it was.
    else if(flat)d={...d,[flat]:delta[flat]};
    best={px,delta:d,point:add(from,d),kind:t.kind};
   }
  }
  return best;
 }
 return {find,size:count};
}
