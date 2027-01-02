import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shapeRecord, shapeSolid, shapeProblem, shapeCorners } from '../core/engineering/shape-solid.js';
import { NAMED_MATERIALS, namedMaterial, anySolidMaterial } from '../core/engineering/named-materials.js';
import { planSolidEdit, applySolidPlan } from '../core/engineering/solid-edit.js';
import { buildShape } from '../geometry/solid-record-mesh.js';
import { serializeEngineeringUxml } from '../formats/engineering/export-uxml.js';
import { uxmlToCeg } from '../formats/uxml/ceg-uxml-bridge.js';
import { hydrateEditableUxml } from '../formats/uxml/editable-uxml-import.js';

const P = (x, y, z = 0) => ({ x, y, z });
const AX = { xAxis: { x: 1, y: 0, z: 0 }, zAxis: { x: 0, y: 0, z: 1 } };

test('REVOLVE, TUBE, COIL and MESH_GRID build valid solids, meshes and round-trip through General 3D UXML', () => {
  const rev = shapeRecord('rev:1', {
    kind: 'REVOLVE', origin: P(0, 0, 0), xAxis: { x: 0, y: 1, z: 0 }, zAxis: { x: 1, y: 0, z: 0 },
    profile: [[0, -600], [900, -420], [1300, 0], [1255, 0], [870, -390], [0, -560]],
    phiStartDeg: 25, phiLengthDeg: 250, segments: 24,
  }, { name: 'Dished Head', material: 'Brushed steel' });

  const tube = shapeRecord('tube:1', {
    kind: 'TUBE', origin: P(0, 0, 0), ...AX,
    path: [[2574, 0, -1260], [2574, 0, -1950], [4500, 0, -1950]],
    radiusMm: 110, bendRadiusMm: 260, cornerMode: 'fillet_elbow', tubularSegments: 24,
  }, { name: 'Oil Outlet Elbow', material: 'Oil' });

  const coil = shapeRecord('coil:1', {
    kind: 'COIL', origin: P(990, 0, 2400), ...AX,
    radiusMm: 100, wireRadiusMm: 18, heightMm: 560, turns: 6,
  }, { name: 'PSV Spring', material: 'Process amber' });

  const grid = shapeRecord('grid:1', {
    kind: 'MESH_GRID', origin: P(2380, 0, 120), ...AX,
    widthMm: 480, depthMm: 1600, heightMm: 960,
  }, { name: 'Demister Pad', material: 'Demister mesh' });

  const comps = [rev, tube, coil, grid];
  for (const c of comps) {
    assert.equal(shapeProblem(c), '');
    const solid = shapeSolid(c);
    assert.ok(solid && solid.volumeMm3 > 0, c.id + ' volume');
    assert.equal(shapeCorners(c).length, 8);
    const mesh = buildShape(c, 'NavisDark', 'solid');
    assert.ok(mesh, c.id + ' mesh');
  }

  // Named materials test stays intact while process materials resolve cleanly
  assert.equal(NAMED_MATERIALS.length, 28);
  assert.equal(namedMaterial('S355'), null);
  assert.ok(anySolidMaterial('Water') && anySolidMaterial('Oil') && anySolidMaterial('Demister mesh'));

  // Solid edits (translate, rotate, scale, set)
  const scaled = applySolidPlan(comps, planSolidEdit(comps, { operation: 'scale', ids: ['tube:1', 'coil:1'], pivot: P(0, 0, 0), factor: 0.5 }));
  assert.equal(scaled[1].geometry.radiusMm, 55);
  assert.equal(scaled[2].geometry.heightMm, 280);

  // UXML export & re-import preserves General 3D workspace + every new geometry field
  const { text, warnings } = serializeEngineeringUxml({
    model: { routes: [], components: comps, guides: [] },
    workspace: 'general-3d',
    policy: {},
  });
  assert.deepEqual(warnings, []);
  const back = hydrateEditableUxml(uxmlToCeg(text, { name: 'g3d-sep.uxml' }), 'g3d-sep.uxml');
  assert.equal(back.project.workspace, 'general-3d');
  assert.equal(back.project.model.components.length, 4);
  for (let i = 0; i < 4; i++) {
    assert.equal(back.project.model.components[i].geometry.kind, comps[i].geometry.kind);
    assert.ok(shapeSolid(back.project.model.components[i]).volumeMm3 > 0);
  }
  assert.deepEqual(back.project.model.components[0].geometry.profile, rev.geometry.profile);
  assert.equal(back.project.model.components[0].geometry.phiLengthDeg, 250);
  assert.deepEqual(back.project.model.components[1].geometry.path, tube.geometry.path);
  assert.equal(back.project.model.components[2].geometry.turns, 6);
  assert.equal(back.project.model.components[3].geometry.widthMm, 480);
});
