// Worker-safe shared numerical geometry. No DOM or document import map.
import {sceneXYZ} from '../../core/engineering/scene-axes.js';
import {componentWallBuffers} from '../../geometry/annular-wall-kernel.js';
import {normalizeRuntimeSettings} from '../../core/engineering/runtime-settings.js';
import {indexedNormals} from '../../geometry/shared/mesh.mjs';
export {indexedNormals};
export function buildSolidGeometryPacket(components,policy,{render=false}={}){
 policy=normalizeRuntimeSettings(policy);const records=[],transfers=[];
 for(const c of components){
  const b=componentWallBuffers(c,policy,{precision:render?Float32Array:Float64Array});
  if(!b){records.push({id:c.id,geometries:[],parts:[],fallback:true});continue;}
  const positions=render?b.positions:Float64Array.from(b.positions),indices=b.indices,bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
  for(let i=0;i<positions.length;i++){const k=i%3,v=positions[i];bounds[k]=Math.min(bounds[k],v);bounds[k+3]=Math.max(bounds[k+3],v);}
  const normals=render?indexedNormals(positions,indices):null;
  const origin=b.origin,translation=origin?sceneXYZ(origin.x,origin.y,origin.z):[0,0,0];
  records.push({id:c.id,geometryBasis:b.basis||null,...(b.boundaryWarnings?{boundaryWarnings:b.boundaryWarnings}:{}),volumeEligible:b.closed!==false,geometries:[{positions,indices,bounds,...(normals?{normals}:{})}],parts:[{geometry:0,matrix:[1,0,0,0,0,1,0,0,0,0,1,0,...translation,1]}]});transfers.push(positions.buffer,indices.buffer,...(normals?[normals.buffer]:[]));
 }
 return {records,transfers};
}
