// The text of a new dimension suits the drawing: 3.5 mm on A3 at the scale that holds it. What is drawn already keeps its size.
// Expected heights are worked out by hand in the comments.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CadDocumentSession } from '../js/ui/cad/cad-document-session.js';
import { CadAnnotateController } from '../js/renderer/cad-annotate-controller.js';
import * as C from '../core/commands/cad/index.js';
import { DxfEntity } from '../formats/dxf/model/dxf-entity.js';
import { drawnTextHeight, sheetScale } from '../geometry/cad/dimension-size.js';
import { executeMacro } from '../macro/macro-engine.js';

const P = (x, y) => ({ x, y, z: 0 }), blank = () => { const s = new CadDocumentSession(); s.createBlankDocument('size.dxf'); return s; };
const line = (s, a, b) => s.executeCommand(new C.AddEntityCommand(new DxfEntity({ type: 'LINE', layerId: '0', geometry: { start: a, end: b } })));
const dims = s => s.document.entities.filter(e => e.type === 'DIMENSION'), drawn = (s, i = 0) => s.renderModel.primitives.filter(p => p.type === 'dimension')[i]?.textHeight;
const place = (s, points, tool = 'DIM_LINEAR', setup = () => {}) => { const a = new CadAnnotateController({ cadSession: s }); a.activateTool(tool); setup(a); let r; for (const p of points) r = a.processAction(p); assert.equal(r?.ok, true); return dims(s).at(-1); };
const reopen = s => { const { bytes } = s.saveDxf('size.dxf'), t = new CadDocumentSession(); t.loadDxf(typeof bytes === 'string' ? bytes : new TextDecoder().decode(bytes), 'size.dxf'); return t; };

test('the scale is the smallest usual one that holds the drawing on A3', () => {
  for (const [w, h, scale] of [[380, 270, 1], [381, 100, 2], [400, 200, 2], [270, 380, 1], [12000, 5000, 50], [19000, 1, 50], [19100, 1, 100], [100000, 60000, 500], [12, 5, 0.05], [0, 0, 1]]) assert.ok(Math.abs(sheetScale(w, h) - scale) < 1e-12, `${w} x ${h}: ${sheetScale(w, h)}`);
});

test('a 400 mm detail, a 12 m line and a 100 m site get text that suits them, and a saved file keeps it', () => {
  for (const [length, height] of [[400, 7], [12000, 175], [100000, 1750]]) {
    const s = blank(); line(s, P(0, 0), P(length, 0));
    place(s, [P(0, 0), P(length, 0), P(length / 2, length / 10)]);
    assert.equal(drawn(s), height); assert.equal(drawn(reopen(s)), height);
    const t = reopen(s); line(t, P(0, 0), P(0, 1)); assert.equal(drawn(reopen(t)), height);
  }
});

test('a radius and a short dimension in the same drawing have the same height', () => {
  const s = blank(); line(s, P(0, 0), P(12000, 0));
  s.executeCommand(new C.AddEntityCommand(new DxfEntity({ type: 'CIRCLE', layerId: '0', geometry: { center: P(3000, 2000), radius: 200 } })));
  const circle = s.document.entities.at(-1).id;
  place(s, [P(0, 0), P(12000, 0), P(6000, 900)]); place(s, [P(0, 0), P(300, 0), P(150, 500)]);
  const a = new CadAnnotateController({ cadSession: s }); a.activateTool('DIM_RADIUS'); a.processAction(P(3200, 2000), s.document.getEntity(circle)); a.processAction(P(3500, 2300));
  assert.deepEqual([0, 1, 2].map(i => drawn(s, i)), [175, 175, 175]);
});

test('a drawing that grows a little keeps one height; one that grows much gets a new one', () => {
  const s = blank(); line(s, P(0, 0), P(18000, 0)); place(s, [P(0, 0), P(18000, 0), P(9000, 900)]); assert.equal(drawn(s, 0), 175);
  line(s, P(0, 0), P(25000, 0)); place(s, [P(0, 0), P(25000, 0), P(9000, 1800)]); assert.equal(drawn(s, 1), 175);
  line(s, P(0, 0), P(150000, 0)); place(s, [P(0, 0), P(150000, 0), P(9000, 5000)]); assert.equal(drawn(s, 2), 1750); assert.equal(drawn(s, 0), 175);
});

test('dimensions of earlier versions look as before, also after an edit, and new ones beside them match', () => {
  const s = blank(); line(s, P(0, 0), P(12000, 0));
  // As earlier versions stored it: no height anywhere.
  s.executeCommand(new C.AddEntityCommand(new DxfEntity({ type: 'DIMENSION', layerId: '0', geometry: { defPoints: { p10: P(12000, 900), p11: P(6000, 900), p13: P(0, 0), p14: P(12000, 0) }, actualMeasurement: 12000, rotation: 0 }, attributes: { dimType: 0, text: '<> mm' } })));
  assert.equal(drawn(s) ?? null, null); assert.equal(drawnTextHeight(dims(s)[0], s.document), 220);
  const t = reopen(s); assert.equal(drawn(t) ?? null, null);
  place(t, [P(0, 0), P(5000, 0), P(2500, -900)]); assert.equal(drawn(t, 1), 220);
  t.executeCommand(new C.EditGeometryCommand(dims(t)[0].id, { end: { x: 9000, y: 0 } }));
  const text = t.document.getBlock(dims(t)[0].attributes.blockName).entities.find(e => e.type === 'MTEXT'); assert.equal(text.attributes.height, 220);
  assert.ok(Math.abs(text.geometry.insertionPoint.y - 900 - 220 * 0.75) < 1e-6);
});

test('a typed height holds for this drawing, on screen and in a macro', () => {
  const s = blank(); line(s, P(0, 0), P(400, 0)); place(s, [P(0, 0), P(400, 0), P(200, 40)], 'DIM_LINEAR', a => { a.setDimensionTextHeight(12); assert.equal(a.dimensionTextHeight(), 12); a.setDimensionTextHeight(0); assert.equal(a.dimensionTextHeight(), 7); a.setDimensionTextHeight(12); });
  assert.equal(drawn(s), 12);
  const m = blank(); line(m, P(0, 0), P(400, 0)); const ctx = { getCadSession: () => m, getCadCoordinator: () => ({ session: m, hasDocument: () => true }) };
  executeMacro('DIMLINEAR 0,0 400,0 200,40', ctx); executeMacro('DIMLINEAR 0,0 400,0 200,80 H=12', ctx);
  assert.deepEqual([drawn(m, 0), drawn(m, 1)], [7, 12]);
});
