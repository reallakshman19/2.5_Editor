// Text and dimension styles: what new objects take, what follows when a style changes, and the same in the second worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { CadDocumentSession } from '../js/ui/cad/cad-document-session.js';
import { executeCadMacroCommand } from '../macro/macro-cad-bridge.js';
import { applyStyle, checkStyles, styleCommand } from '../js/sheets/style-plan.js';
import { drawSubject, drawingSettings } from '../js/properties/draw-rows.js';
import { BUILT_IN, cleanSetup } from '../geometry/cad/drawing-setup.js';
import { dimensionLabel } from '../geometry/cad/dimension-measure.js';
import * as C from '../core/commands/cad/index.js';

const macro = (s, line) => { const [name, ...args] = line.match(/"[^"]*"|\S+/g).map(t => t.replace(/^"|"$/g, '')); return executeCadMacroCommand(name, args, { cadSession: s, coordinator: null, lastEntities: [] }).cadEntity; };
const blank = options => { const s = new CadDocumentSession(options); s.createBlankDocument('style.dxf'); return s; }, of = (s, type) => s.document.entities.filter(e => e.type === type && !e.state?.deleted);
const bounds = s => s.renderModel.bounds;

test('new texts, leaders and dimensions share one rule: paper height times the scale', () => {
  const s = blank(); macro(s, 'LINE 0,0 12000,0'); macro(s, 'MTEXT 0,0 A'); macro(s, 'LEADER 0,0 500,500 B'); macro(s, 'DIM_LINEAR 0,0 12000,0 6000,-900'); assert.deepEqual([...of(s, 'MTEXT').map(e => e.attributes.height), of(s, 'DIMENSION')[0].attributes.textHeight], [175, 175, 175]);
  assert.equal(of(s, 'LEADER')[0].attributes.arrowSize, 175 * 0.75); s.executeCommand(new C.SetSetupCommand({ scale: 100, currentText: 'Text 2.5 mm', currentDim: 'Dimension 5 mm' }));
  macro(s, 'MTEXT 0,0 C'); macro(s, 'DIM_LINEAR 0,0 12000,0 6000,-1900'); const t = of(s, 'MTEXT').at(-1), d = of(s, 'DIMENSION').at(-1); assert.deepEqual([t.attributes.height, t.attributes.styleName, d.attributes.textHeight, d.attributes.styleName], [250, 'Text 2.5 mm', 500, 'Dimension 5 mm']);
  macro(s, 'MTEXT 0,0 D H=60'); assert.equal(of(s, 'MTEXT').at(-1).attributes.height, 60, 'a typed height goes first');
});

test('objects of a style follow its height and its name in one step', () => {
  const s = blank(); s.executeCommand(new C.SetSetupCommand({ scale: 50, currentText: 'Text 3.5 mm', currentDim: 'Dimension 3.5 mm' })); macro(s, 'MTEXT 0,0 A'); macro(s, 'DIM_LINEAR 0,0 1234.5,0 600,-400'); macro(s, 'MTEXT 0,0 OTHER H=60');
  const n = s.commandHistory.undoCount, setup = { ...s.document.setup, textStyles: BUILT_IN.textStyles.map(t => t.height === 3.5 ? { ...t, height: 7 } : t), dimStyles: BUILT_IN.dimStyles.map(d => d.height === 3.5 ? { ...d, name: 'Mine', height: 5, decimals: 0, ends: 'arrow' } : d) };
  s.executeCommand(styleCommand(s.document, cleanSetup(setup), { text: {}, dim: { Mine: 'Dimension 3.5 mm' } })); assert.equal(s.commandHistory.undoCount, n + 1); const [a] = of(s, 'MTEXT'), d = () => of(s, 'DIMENSION')[0];
  assert.equal(a.attributes.height, 350); assert.equal(of(s, 'MTEXT')[1].attributes.height, 120, 'a typed height keeps its proportion'); assert.deepEqual([d().attributes.styleName, d().attributes.textHeight], ['Mine', 250]); assert.match(dimensionLabel(d(), s.document), /^123[45] mm$/);
  assert.ok(s.renderModel.primitives.find(p => p.type === 'dimension').fills.length === 2, 'arrows at its ends'); s.undo(); assert.deepEqual([d().attributes.styleName, d().attributes.textHeight, of(s, 'MTEXT')[0].attributes.height], ['Dimension 3.5 mm', 175, 175]);
});

test('names and heights that can not be are refused in plain words', () => {
  const t = BUILT_IN.textStyles[0]; for (const [rows, why] of [[[{ ...t, name: '' }], /needs a name/], [[t, { ...t }], /Two text styles/], [[{ ...t, name: 'Standard' }], /STANDARD/], [[{ ...t, height: 0 }], /0\.5 to 50/], [[{ ...t, height: null }], /0\.5 to 50/]]) assert.throws(() => checkStyles(rows, 'text'), why); checkStyles(BUILT_IN.dimStyles, 'dim');
});

test('the side panel gives a style to what is picked and sets what comes next', async () => {
  const s = blank(); macro(s, 'LINE 0,0 12000,0'); const d = macro(s, 'DIM_LINEAR 0,0 12000,0 6000,-900'), t = macro(s, 'MTEXT 0,0 A'), commit = async c => { s.executeCommand(c); return true; };
  const put = async (sub, key, value) => { const p = sub.parts[0], g = sub.groups(p).find(g => g.rows.some(r => r.key === key)), row = g.rows.find(r => r.key === key); await sub.apply({ ...row, id: g.id + '/' + key, parts: [row] }, { value }); };
  await put(drawingSettings({ session: s, commit }), 'scale', '100'); await put(drawSubject({ session: s, entities: [s.getEntity(d.id)], commit }), 'dimStyle', 'Dimension 2.5 mm'); await put(drawSubject({ session: s, entities: [s.getEntity(t.id)], commit }), 'styleName', 'Text 5 mm');
  assert.deepEqual([s.getEntity(d.id).attributes.textHeight, s.getEntity(t.id).attributes.height], [250, 500]); await put(drawSubject({ session: s, entities: [s.getEntity(d.id)], commit }), 'dimTextHeight', 333); assert.equal(s.getEntity(d.id).attributes.textHeight, 333);
  s.executeCommand(applyStyle(s.document, bounds(s), 'dim', '', [s.getEntity(d.id)])); assert.deepEqual([s.getEntity(d.id).attributes.styleName, s.getEntity(d.id).attributes.textHeight], [undefined, 333]);
});

test('the second worker makes the same drawing, history and file', { timeout: 60000 }, async () => {
  const far = blank({ transactionWorkerFactory: () => new Worker(new URL('./cad/A04/real-worker-entry.mjs', import.meta.url), { workerData: 'document' }) }), here = blank(); far.interactiveWorkerTransactions = true; const bytes = s => Buffer.from(s.authority.save().bytes);
  try {
    for (const make of [() => new C.SetSetupCommand({ scale: 50, currentText: 'Text 5 mm', sheets: [{ id: 'a', name: 'One', size: 'A3', fields: { TITLE: 'X' }, views: [{ id: 'v', x: 30, y: 80, w: 300, h: 150, cx: 1, cy: 2, scale: 50 }] }] }), () => new C.SetSetupCommand({ scale: 20 })]) { await far.submitCommand(make()); here.executeCommand(make()); assert.deepEqual(far.document.setup, here.document.setup); assert.deepEqual(bytes(far), bytes(here)); }
    await far.submitUndo(); here.undo(); assert.deepEqual(far.document.setup, here.document.setup); assert.equal(far.document.setup.sheets[0].name, 'One'); assert.deepEqual(bytes(far), bytes(here)); await far.submitRedo(); here.redo(); assert.deepEqual(far.document.setup, here.document.setup);
  } finally { far.clear(); here.clear(); }
});
