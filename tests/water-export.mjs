import {waterComponents,assignProcessMotion} from '../core/engineering/water-system.js';
import {projectEquipmentJoints} from '../core/engineering/equipment-joint-projection.js';
import {captureSolidContactSnapshot} from '../js/renderer/engineering-solid-snapshot.js';
import {buildSolidGeometryPacket} from '../runtime/engineering/solid-geometry-packet.js';
import {buildMesh} from '../domains/piping/geometry-builder.js';
import {writeGeometry} from '../formats/uxml/simulation-geometry.js';

export async function exportWater(records=waterComponents()){
  const components=projectEquipmentJoints(records);
  const geometryClient={async *batches(components){
    yield {components,...buildSolidGeometryPacket(components,{})};
  }};
  const snapshot=await captureSolidContactSnapshot(components,{name:'piping',buildMesh},null,
    {geometryClient,asShown:true,engineeringModel:{components,routes:[]}});
  assignProcessMotion(snapshot,records);
  return writeGeometry(snapshot,'Water system','1');
}
