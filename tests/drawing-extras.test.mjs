// What a saved DXF holds for other programs (pictures of dimensions, styles, sheets as layouts) is put on when it is saved
// and taken off when it is opened, to the byte. A file that somebody else changed in between is left as it is.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CadDocumentSession } from '../js/ui/cad/cad-document-session.js';
import { executeCadMacroCommand } from '../macro/macro-cad-bridge.js';
import { SetSetupCommand } from '../core/commands/cad/index.js';
import { undressDrawing } from '../formats/dxf/writer/drawing-extras.js';
import { addSheet, setField } from '../js/sheets/draft.js';
import { drawingPicture } from '../js/sheets/paper.js';
import { computeHatchPatternLines, hatchSpacing } from '../core/geometry/cad-primitive-generators.js';

const macro = (s, line) => { const [name, ...args] = line.match(/"[^"]*"|\S+/g).map(t => t.replace(/^"|"$/g, '')); return executeCadMacroCommand(name, args, { cadSession: s, coordinator: null, lastEntities: [] }).cadEntity; };
const text = b => new TextDecoder('latin1').decode(b), open = (b, name = 'x.dxf') => { const s = new CadDocumentSession(); s.loadDxf(b, name); return s; }, save = (s, o) => s.saveDxf('x.dxf', o).bytes;
function drawing(sheets = true) {
  const s = new CadDocumentSession(); s.createBlankDocument('x.dxf'); macro(s, 'LINE 0,0 12000,0'); macro(s, 'DIM_LINEAR 0,0 12000,0 6000,-900'); macro(s, 'MTEXT 0,900 "PUMP Ø50 ±2"');
  if (sheets) { const { setup, id } = addSheet({ currentDim: 'Dimension 3.5 mm', currentText: 'Text 3.5 mm' }, drawingPicture(s.document)); s.executeCommand(new SetSetupCommand(setField(setup, id, 'TITLE', 'Made-up skid'))); macro(s, 'DIM_LINEAR 0,0 5000,0 2500,900'); macro(s, 'MTEXT 0,1500 STYLED'); }
  return s;
}
/** The pairs of a DXF. */
const pairs = t => { const l = t.split(/\r?\n/), out = []; for (let i = 0; i + 1 < l.length; i += 2) out.push([Number(l[i]), l[i + 1]]); return out; };

test('it comes off again to the byte, and an untouched drawing saves the same file', () => {
  const s = drawing(), file = save(s), plain = save(s, { plain: true }); assert.ok(file.length > plain.length + 5000);
  assert.deepEqual(Buffer.from(undressDrawing(file).source), Buffer.from(plain)); const t = open(file); assert.deepEqual(Buffer.from(save(t)), Buffer.from(file)); assert.equal(t.document.entities.length, s.document.entities.length);
  assert.deepEqual(t.document.setup, s.document.setup);
});

test('the file names its styles, holds a picture for each dimension and has the sheet as a layout', () => {
  const all = pairs(text(save(drawing()))), after = (type, code) => all.flatMap(([c, v], i) => { if (c !== 0 || v !== type) return []; for (let k = i + 1; k < all.length && all[k][0] !== 0; k++) if (all[k][0] === code) return [all[k][1]]; return []; });
  assert.ok(after('STYLE', 2).includes('Text 3.5 mm')); assert.ok(after('DIMSTYLE', 2).includes('Dimension 3.5 mm')); assert.deepEqual(after('DIMENSION', 2), ['*D1', '*D2']); for (const n of ['*D1', '*D2']) assert.ok(after('BLOCK', 2).includes(n));
  assert.ok(after('LAYOUT', 1).includes('Sheet 1') || all.some(([c, v]) => c === 1 && v === 'Sheet 1')); assert.ok(all.some(([c, v]) => c === 1 && v === 'Made-up skid'));
  // 12 m at 1:50: the view of the layout shows its height times the scale.
  const at = all.findIndex(([c, v], i) => c === 0 && v === 'VIEWPORT' && all.slice(i, i + 40).some(([k, w]) => k === 69 && w === '2')), port = all.slice(at + 1, all.findIndex(([c], i) => i > at && c === 0)), get = c => Number(port.find(([k]) => k === c)[1]); assert.ok(Math.abs(get(45) / get(41) - 50) < 1e-9);
  // Every handle once, and the next free one above them all.
  const handles = all.slice(all.findIndex(([c, v]) => c === 0 && v === 'ENDSEC')).filter(([c]) => c === 5 || c === 105).map(([, v]) => v), used = new Set(handles); used.delete('0'); const seed = all[all.findIndex(([c, v]) => c === 9 && v === '$HANDSEED') + 1][1]; assert.ok(Math.max(...[...used].map(h => parseInt(h, 16))) < parseInt(seed, 16));
});

test('a file that was changed elsewhere stays as it is: nothing is taken off, and its dimensions keep their pictures', () => {
  const file = text(save(drawing())), other = Uint8Array.from(file.replace('Made-up skid', 'Changed skid'), c => c.charCodeAt(0)); assert.equal(undressDrawing(other).setup ?? null, null);
  const t = open(other); assert.equal(t.document.setup ?? null, null); const e = t.document.entities.find(e => e.type === 'DIMENSION'); assert.equal(e.attributes.blockName, '*D1'); assert.deepEqual(Buffer.from(save(t, { plain: true })), Buffer.from(other));
});

test('a drawing of another program without any of this is not touched on the way in', () => {
  const s = drawing(false), plain = save(s, { plain: true }); assert.deepEqual(Buffer.from(undressDrawing(plain).source), Buffer.from(plain)); const t = open(plain); assert.equal(t.document.setup ?? null, null);
});

test('letters outside the code page of the file survive', () => {
  const s = drawing(false); macro(s, 'MTEXT 0,2000 "مضخة ⌀50"'); const t = open(save(s)); assert.ok(t.document.entities.some(e => e.attributes?.text === 'مضخة ⌀50'));
});

test('an older version of the file keeps the pictures and leaves out the sheets', () => {
  const s = open(['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '0', 'ENDSEC', '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '1', '0', 'LAYER', '2', '0', '70', '0', '62', '7', '6', 'CONTINUOUS', '0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'BLOCKS', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', '0', 'ENDSEC', '0', 'EOF', ''].join('\r\n'), 'old.dxf'); s.executeCommand(new SetSetupCommand(addSheet({}, drawingPicture(s.document)).setup)); macro(s, 'LINE 0,0 12000,0'); macro(s, 'DIM_LINEAR 0,0 12000,0 6000,-900'); const f = text(save(s)); assert.match(f, /\*D1/); assert.doesNotMatch(f, /LAYOUT/);
  const t = open(save(s)); assert.equal(t.document.entities.filter(e => e.type === 'DIMENSION').length, 1);
});

test('a hatch carries the lines that the screen shows, for programs that do not know them by name', () => {
  for (const [far, scale, angle] of [[0, 1, 45], [2612345000, 2, 30]]) {
    const s = new CadDocumentSession(), at = (x, y) => (far + x) + ',' + (far + y); s.createBlankDocument('x.dxf'); macro(s, `HATCH ${at(0, 0)} ${at(4000, 0)} ${at(4000, 3000)} ${at(0, 3000)} PATTERN=ANSI31 SCALE=${scale} ANGLE=${angle}`); macro(s, `HATCH ${at(5000, 0)} ${at(6000, 0)} ${at(6000, 900)} PATTERN=SOLID`);
    const file = save(s), all = pairs(text(file)), from = all.findIndex(([c, v]) => c === 0 && v === 'HATCH'), one = all.slice(from + 1, all.findIndex(([c], i) => i > from && c === 0)), k = one.findIndex(([c]) => c === 78), get = c => Number(one.slice(k).find(([q]) => q === c)[1]);
    assert.equal(all.filter(([c]) => c === 78).filter(([, v]) => Number(v) === 1).length, 1); assert.deepEqual(one.slice(k).map(([c]) => c).slice(0, 7), [78, 53, 43, 44, 45, 46, 79]);
    // Every line on the screen lies a whole number of steps from the first one, and at the angle that the file names.
    const { x, y } = { x: get(45), y: get(46) }, gap = Math.hypot(x, y), shown = computeHatchPatternLines([{ points: [[0, 0], [4000, 0], [4000, 3000], [0, 3000]].map(([a, b]) => ({ x: far + a, y: far + b })) }], { angleDeg: angle, spacing: hatchSpacing(scale) });
    assert.ok(Math.abs(gap - 120 * scale) < 1e-6 && shown.length > 10); assert.equal(get(53), angle);
    for (const [a, b] of shown) { const n = ((a.x - get(43)) * x + (a.y - get(44)) * y) / gap ** 2; assert.ok(Math.abs(n - Math.round(n)) < 1e-4, String(n)); assert.ok(Math.abs((b.x - a.x) * x + (b.y - a.y) * y) / gap ** 2 < 1e-3); }
    assert.deepEqual(Buffer.from(undressDrawing(file).source), Buffer.from(save(s, { plain: true }))); const t = open(file); assert.deepEqual(Buffer.from(save(t)), Buffer.from(file)); assert.equal(t.document.entities[0].attributes.scale, scale);
  }
});
