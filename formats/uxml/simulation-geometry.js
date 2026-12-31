import {publishAssembly} from '../../geometry/shared/assembly.js';

function attribute(data) {
  return JSON.stringify(data).replaceAll('&','&amp;').replaceAll('"','&quot;')
    .replaceAll('<','&lt;').replaceAll('>','&gt;');
}

export function writeGeometry(snapshot,project,revision) {
  if (!project?.trim() || !String(revision??'').trim()) throw Error('Project and revision required');
  const assembly=publishAssembly(snapshot);
  const xml=[
    '<UXML schemaVersion="uxml-geometry-v1" profile="UXML-GEOMETRY">',
    '<Header data="'+attribute({project,revision:String(revision)})+'"/>',
    '<Units data="'+attribute({length:'m',upAxis:'Y_UP',time:'s'})+'"/>',
    '<Adapter data="'+attribute(assembly)+'"/>',
    '</UXML>'
  ].join('\n');
  if (new TextEncoder().encode(xml).length>64*1024*1024) throw Error('Geometry exceeds 64 MiB');
  return xml;
}
