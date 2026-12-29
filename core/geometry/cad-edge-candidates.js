import {sourcePlaneZ} from './cad-source-plane.js';
import {eligibleSnapEntity} from './cad-snap-candidates.js';

const EDGES=['LINE','CIRCLE','ARC','ELLIPSE','SPLINE','LWPOLYLINE','POLYLINE'];
/** Every object that can cut or stop another one: on its plane, in its space, and visible. */
export function edgeCandidateIds(document,target){
 const z=sourcePlaneZ(target),space=target.space||'model';if(z==null)return [];
 return (document?.entities||[]).filter(e=>{
  if(!e||e.id===target.id||!EDGES.includes(e.type)||(e.space||'model')!==space||!eligibleSnapEntity(e,document,{includePaperSpace:true,activeSpace:space}))return false;
  const other=sourcePlaneZ(e);return other!=null&&Math.abs(other-z)<=1e-8;
 }).map(e=>e.id);
}
