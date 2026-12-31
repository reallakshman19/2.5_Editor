// Diameter, angular and ordinate dimensions: by clicks and by macro they are the same object, they show what they measure,
// and they stay right after scaling, turning, saving and Undo. The expected numbers were worked out by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CadDocumentSession } from '../js/ui/cad/cad-document-session.js';
import { CadAnnotateController } from '../js/renderer/cad-annotate-controller.js';
import { executeCadMacroCommand } from '../macro/macro-cad-bridge.js';
import { dimensionLabel } from '../geometry/cad/dimension-measure.js';
import { drawingLines } from '../js/macros/from-drawing.js';
import * as C from '../core/commands/cad/index.js';
import { splitMacroScript } from '../macro/macro-script-report.js';

const P = (x, y) => ({ x, y, z: 0 }), blank = () => { const s = new CadDocumentSession(); s.createBlankDocument('kinds.dxf'); return s; };
const macro = (s, line) => { const [name, ...args] = line.match(/"[^"]*"|\S+/g).map(t => t.replace(/^"|"$/g, '')); return executeCadMacroCommand(name, args, { cadSession: s, coordinator: null, lastEntities: [] }).cadEntity; };
const dims = s => s.document.entities.filter(e => e.type === 'DIMENSION' && !e.state?.deleted), label = (s, i = 0) => dimensionLabel(dims(s)[i], s.document);
const reopen = s => { const t = new CadDocumentSession(); t.loadDxf(s.saveDxf('kinds.dxf').bytes, 'kinds.dxf'); return t; };
const click = (s, tool, ...points) => { const a = new CadAnnotateController({ cadSession: s }); a.activateTool(tool); let r; for (const [p, id] of points) r = a.processAction(p, id ? s.document.getEntity(id) : null); assert.equal(r?.ok, true, r?.error); return dims(s).at(-1); };
const same = (a, b) => { const plain = e => JSON.stringify([e.geometry.defPoints, e.attributes.dimType, e.attributes.textHeight]); assert.equal(plain(a), plain(b)); };

test('an angle between two lines, by clicks and by macro', () => {
  const s = blank(), a = macro(s, 'LINE 0,0 4000,0').id, b = macro(s, 'LINE 0,0 3000,3000').id;
  same(click(s, 'DIM_ANGULAR', [P(3000, 0), a], [P(2000, 2000), b], [P(2000, 900)]), macro(s, `DIM_ANGULAR ${a} ${b} 2000,900`)); assert.deepEqual([label(s), label(s, 1)], ['45°', '45°']);
  // On the other side of the first line the same two lines make the angle that is left to 180.
  macro(s, `DIM_ANGULAR ${a} ${b} -1500,700`); assert.equal(label(s, 2), '135°');
});

test('an angle of an arc, and at a corner', () => {
  const s = blank(); const arc = macro(s, 'ARC 0,0 R=1000 START=0 END=60').id; click(s, 'DIM_ANGULAR', [P(866, 500), arc], [P(1200, 600)]); assert.equal(label(s), '60°');
  macro(s, 'DIM_ANGULAR 0,0 1000,0 0,1000 500,500'); assert.equal(label(s, 1), '90°'); macro(s, 'DIM_ANGULAR 0,0 1000,0 0,1000 -500,-500'); assert.equal(label(s, 2), '270°');
  const p = macro(s, 'LINE 0,0 1000,0').id, q = macro(s, 'LINE 0,500 1000,500').id; assert.throws(() => macro(s, `DIM_ANGULAR ${p} ${q} 500,250`), /parallel/);
});

test('a diameter goes across the circle and follows it', () => {
  const s = blank(), c = macro(s, 'CIRCLE 1000,1000 R=600').id; same(click(s, 'DIM_DIAMETER', [P(1600, 1000), c], [P(2200, 2200)]), macro(s, `DIM_DIAMETER ${c} 2200,2200`)); assert.equal(label(s), 'Ø1200 mm');
  const { p10, p15 } = dims(s)[0].geometry.defPoints; assert.ok(Math.abs(Math.hypot(p10.x - p15.x, p10.y - p15.y) - 1200) < 1e-6);
  s.executeCommand(new C.ScaleEntitiesCommand([dims(s)[0].id], P(0, 0), 2)); assert.equal(label(s), 'Ø2400 mm'); s.undo(); assert.equal(label(s), 'Ø1200 mm');
});

test('an ordinate reads along X or Y from its zero point, also after a turn', () => {
  const s = blank(); same(click(s, 'DIM_ORDINATE', [P(100, 200)], [P(4100, 1700)], [P(4100, 3000)]), macro(s, 'DIM_ORDINATE 100,200 4100,1700 4100,3000')); assert.equal(label(s), '4000 mm');
  macro(s, 'DIM_ORDINATE 100,200 4100,1700 6000,1700'); assert.equal(label(s, 2), '1500 mm'); macro(s, 'DIM_ORDINATE 100,200 4100,1700 6000,1700 AXIS=X'); assert.equal(label(s, 3), '4000 mm');
  // A quarter turn about the zero point: what lay 4000 along X now lies 4000 along Y.
  s.executeCommand(new C.RotateEntitiesCommand([dims(s)[0].id], P(100, 200), 90)); assert.equal(label(s), '4000 mm');
});

test('saved and opened again they are the same, and a recorded macro makes them again', () => {
  const s = blank(), lines = []; const c = macro(s, 'CIRCLE 1000,1000 R=600').id; macro(s, `DIM_DIAMETER ${c} 2200,2200`);
  const run = s.executeCommand.bind(s); s.executeCommand = command => { lines.push(...(drawingLines(command, { known: id => s.document.getEntity(id) })?.lines || ['?'])); return run(command); };
  macro(s, 'DIM_ANGULAR 0,0 1000,0 0,1000 500,500'); macro(s, 'DIM_ORDINATE 0,0 4000,1500 4000,3000 AXIS=X'); assert.ok(!lines.includes('?'), lines.join('\n'));
  const again = blank(); for (const { command } of splitMacroScript(lines.join('\n'))) macro(again, command); assert.deepEqual([label(again), label(again, 1)], ['90°', '4000 mm']); same(dims(again)[0], dims(s)[1]); same(dims(again)[1], dims(s)[2]);
  const t = reopen(s); assert.deepEqual([0, 1, 2].map(i => label(t, i)), ['Ø1200 mm', '90°', '4000 mm']); assert.deepEqual(dims(t).map(e => e.attributes.dimType & 7), [3, 5, 6]);
  assert.deepEqual(Buffer.from(reopen(t).saveDxf('kinds.dxf').bytes), Buffer.from(t.saveDxf('kinds.dxf').bytes));
});
