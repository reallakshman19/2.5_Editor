// A dimension placed in 2D Draw shows what it measures after every change of the drawing. Typed text stays as typed.
// Every expected number below is the plain distance between the two points named in the test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CadDocumentSession } from '../js/ui/cad/cad-document-session.js';
import { CadAnnotateController, CadAnnotateTool } from '../js/renderer/cad-annotate-controller.js';
import * as C from '../core/commands/cad/index.js';
import { DxfEntity } from '../formats/dxf/model/dxf-entity.js';
import { formatCadInspectorSections } from '../js/ui/cad/cad-inspector-adapter.js';
import { dimensionLabel, differsFromMeasurement, typedNumberNotice } from '../geometry/cad/dimension-measure.js';

const P = (x, y) => ({ x, y, z: 0 });
const blank = () => { const s = new CadDocumentSession(); s.createBlankDocument('test.dxf'); return s; };
const dims = s => s.document.entities.filter(e => e.type === 'DIMENSION' && !e.state?.deleted);
const label = (s, i = 0) => dimensionLabel(dims(s)[i], s.document);
/** The number as drawn, not as stored. */
const drawn = s => s.renderModel.primitives.filter(p => /^(dimension|text|mtext)$/.test(p.type)).map(p => p.text);
const saved = (s, options) => { const { bytes } = s.saveDxf('again.dxf', options); return typeof bytes === 'string' ? bytes : new TextDecoder().decode(bytes); };
const reopen = s => { const t = new CadDocumentSession(); t.loadDxf(saved(s), 'again.dxf'); return t; };

function place(tool, ...points) {
  const s = blank(), annotate = new CadAnnotateController({ cadSession: s });
  annotate.activateTool(tool);
  let r; for (const p of points) r = annotate.processAction(p);
  assert.equal(r?.ok, true);
  return s;
}

test('scale, stretch, turn, mirror, undo, save and reopen: the number is the distance each time', () => {
  const s = place(CadAnnotateTool.DIM_LINEAR, P(0, 0), P(12000, 0), P(6000, 1500));
  let id = dims(s)[0].id; const seen = expected => { assert.equal(label(s), expected); assert.deepEqual(drawn(s), [expected]); };
  seen('12000 mm');
  s.executeCommand(new C.ScaleEntitiesCommand([id], P(0, 0), 2)); seen('24000 mm');
  s.executeCommand(new C.EditGeometryCommand(id, { end: { x: 9000, y: 0 } })); seen('9000 mm');
  s.executeCommand(new C.RotateEntitiesCommand([id], P(0, 0), 90)); seen('9000 mm');
  s.executeCommand(new C.RotateEntitiesCommand([id], P(0, 0), 30)); seen('9000 mm');
  s.executeCommand(new C.MirrorEntitiesCommand([id], P(0, 0), P(0, 1000), { eraseSource: true })); seen('9000 mm');
  id = dims(s)[0].id;
  s.executeCommand(new C.MoveEntitiesCommand([id], 500, 700, 0)); seen('9000 mm');
  s.executeCommand(new C.ScaleEntitiesCommand([id], P(0, 0), 3)); seen('27000 mm'); s.undo(); seen('9000 mm');
  const again = reopen(s); assert.equal(label(again), '9000 mm'); assert.deepEqual(drawn(again), ['9000 mm']);
  for (let i = 0; i < 6; i++) s.undo();
  seen('12000 mm');
});

test('aligned dimension on a 3-4-5 slope', () => {
  const s = place(CadAnnotateTool.DIM_ALIGNED, P(0, 0), P(3000, 4000), P(0, 3000));
  assert.equal(label(s), '5000 mm');
  s.executeCommand(new C.ScaleEntitiesCommand([dims(s)[0].id], P(0, 0), 0.5)); assert.equal(label(s), '2500 mm');
  assert.equal(label(reopen(s)), '2500 mm');
});

test('a horizontal dimension over sloping points still shows the horizontal distance after a turn', () => {
  const s = place(CadAnnotateTool.DIM_LINEAR, P(0, 0), P(4000, 1000), P(2000, 5000));
  assert.equal(label(s), '4000 mm');
  s.executeCommand(new C.RotateEntitiesCommand([dims(s)[0].id], P(0, 0), 90)); assert.equal(label(s), '4000 mm');
  assert.equal(label(reopen(s)), '4000 mm');
});

test('a unit other than the drawing unit keeps following, also in a saved file', () => {
  const s = blank(), annotate = new CadAnnotateController({ cadSession: s });
  annotate.activateTool(CadAnnotateTool.DIM_LINEAR, { unitSuffix: 'm' });
  for (const p of [P(0, 0), P(12000, 0), P(6000, 1500)]) annotate.processAction(p);
  assert.match(label(s), /^12 m$/);
  s.executeCommand(new C.ScaleEntitiesCommand([dims(s)[0].id], P(0, 0), 2));
  assert.equal(label(s), '24 m'); assert.equal(label(reopen(s)), '24 m');
});

test('typed text stays as typed, and is named as different from the measurement', () => {
  const s = place(CadAnnotateTool.DIM_LINEAR, P(0, 0), P(12000, 0), P(6000, 1500));
  const id = dims(s)[0].id;
  s.executeCommand(new C.EditTextCommand(id, '11500'));
  assert.equal(label(s), '11500'); assert.equal(differsFromMeasurement(dims(s)[0], s.document), true);
  s.executeCommand(new C.ScaleEntitiesCommand([id], P(0, 0), 2));
  assert.equal(label(s), '11500');
  const again = reopen(s);
  assert.equal(label(again), '11500');
  assert.match(typedNumberNotice(again.document), /1 dimension shows a typed number that differs from the measurement/);
  assert.match(JSON.stringify(formatCadInspectorSections(dims(again)[0], null, again.document)), /differs from the measurement/);
  // Words are not a number and are never called wrong.
  s.executeCommand(new C.EditTextCommand(id, 'BY SITE')); assert.equal(typedNumberNotice(s.document), '');
});

/** A dimension as this editor wrote it before: the number itself, no style, no picture and no measured value, and nothing added for other programs. */
function oldDrawing(text, end = 12000) {
  const s = place(CadAnnotateTool.DIM_LINEAR, P(0, 0), P(end, 0), P(6000, 1500));
  const lines = saved(s, { plain: true }).split(/\r?\n/), at = lines.indexOf('DIMENSION'), out = [];
  for (let i = 0; i < lines.length - 1; i += 2) {
    const code = lines[i].trim();
    if (i > at && i < at + 60 && code === '42') continue;
    out.push(lines[i], i > at && i < at + 60 && code === '1' ? text : lines[i + 1]);
  }
  const t = new CadDocumentSession(); t.loadDxf(out.join('\n') + '\n', 'old.dxf'); return t;
}

test('old drawing, number still right: unchanged on opening, follows from the first change on', () => {
  const s = oldDrawing('12000 mm');
  assert.equal(dims(s)[0].attributes.text, '12000 mm'); assert.equal(dims(s)[0].geometry.actualMeasurement ?? null, null);
  assert.equal(typedNumberNotice(s.document), '');
  s.executeCommand(new C.ScaleEntitiesCommand([dims(s)[0].id], P(0, 0), 2));
  assert.equal(label(s), '24000 mm');
  s.undo(); assert.equal(dims(s)[0].attributes.text, '12000 mm');
});

test('old drawing, number already wrong: it may be typed, so it stays and is counted on opening', () => {
  const s = oldDrawing('12000 mm', 24000);
  assert.match(typedNumberNotice(s.document), /1 dimension shows/);
  s.executeCommand(new C.ScaleEntitiesCommand([dims(s)[0].id], P(0, 0), 0.25));
  assert.equal(label(s), '12000 mm');
});

test('a radius follows a scale', () => {
  const s = blank();
  s.executeCommand(new C.AddEntityCommand(new DxfEntity({ type: 'CIRCLE', layerId: '0', geometry: { center: P(1000, 1000), radius: 600 } })));
  const annotate = new CadAnnotateController({ cadSession: s });
  annotate.activateTool(CadAnnotateTool.DIM_RADIUS);
  let r = annotate.processAction(P(1600, 1000)); if (!dims(s).length) r = annotate.processAction(P(2200, 1400));
  assert.equal(label(s), 'R600 mm');
  s.executeCommand(new C.ScaleEntitiesCommand([dims(s)[0].id], P(0, 0), 2)); assert.equal(label(s), 'R1200 mm');
  assert.equal(label(reopen(s)), 'R1200 mm');
});
