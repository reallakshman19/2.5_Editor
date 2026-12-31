import {sceneXYZ} from '../../core/engineering/scene-axes.js';
import {geometryVersion,validateMesh} from './mesh.mjs';

// Consume detached engineering snapshots. IDs must come from the source model.
export function publishAssembly(snapshot) {
  if (snapshot.excluded?.length)
    throw Error('Incomplete geometry: '+snapshot.excluded.map(x=>x.id+' '+x.reason).join(', '));
  const ids = new Set(), meshes = [], parts = [], lookup = new Map();
  for (const entity of snapshot.entities) {
    if (!entity.id || ids.has(entity.id) || !entity.parts.length || entity.unresolvedJoint)
      throw Error('Missing or ambiguous geometry: '+entity.id);
    ids.add(entity.id);
    const ports = (entity.ports ?? []).map(({x,y,z})=>sceneXYZ(x,y,z));
    if (ports.some(p=>!p.every(Number.isFinite))) throw Error('Invalid port on '+entity.id);
    for (const [i,part] of entity.parts.entries()) {
      const g = snapshot.geometries[part.geometry];
      if (!lookup.has(g)) {
        const positions = Array.from(g.positions);
        const indices = g.indices ? Array.from(g.indices) :
          Array.from({length:positions.length/3},(_,k)=>k);
        lookup.set(g, meshes.push({positions,indices})-1);
      }
      const mesh = lookup.get(g), matrix = Array.from(part.matrix);
      validateMesh({...meshes[mesh],matrix});
      parts.push({
        id:JSON.stringify([entity.id,part.id ?? i]), component:entity.id, type:entity.type,
        mesh, matrix, ports, portKeys:entity.portNodeKeys ?? [],
        basis:entity.geometryBasis ?? 'unspecified', motion:part.motion ?? null
      });
    }
  }
  if (!parts.length || new Set(parts.map(p=>p.id)).size !== parts.length)
    throw Error('Empty or duplicate part identities');
  return {version:geometryVersion, meshes, parts};
}
