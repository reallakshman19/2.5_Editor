// A sheet is right when a ruler on the paper says so. These tests make PDFs of made-up drawings and measure them in mm.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CadDocumentSession } from '../js/ui/cad/cad-document-session.js';
import { executeCadMacroCommand } from '../macro/macro-cad-bridge.js';
import * as C from '../core/commands/cad/index.js';
import { drawSheet, drawingPicture, paperDash } from '../js/sheets/paper.js';
import { writePdf } from '../js/sheets/pdf.js';
import * as D from '../js/sheets/draft.js';
import { titleBlockFrom, fieldName } from '../js/sheets/title-block-file.js';
import { SHEET_SIZES, fittingScale, plainTitleBlock, readScale, scaleText, sheetSize, viewTransform } from '../geometry/cad/sheet.js';
import { textWidth } from '../geometry/cad/text-width.js';
import { cleanSetup } from '../geometry/cad/drawing-setup.js';
import { long, readPdf } from './fixtures/pdf-paper.mjs';

const near = (a, b, tol = 0.002) => Math.abs(a - b) <= tol, close = (a, b, tol, text) => assert.ok(near(a, b, tol), `${text || ''} ${a} is not ${b}`);
const macro = (s, line) => { const [name, ...args] = line.match(/"[^"]*"|\S+/g).map(t => t.replace(/^"|"$/g, '')); return executeCadMacroCommand(name, args, { cadSession: s, coordinator: null, lastEntities: [] }).cadEntity; };
const blank = () => { const s = new CadDocumentSession(); s.createBlankDocument('sheet.dxf'); return s; };
const pdf = async (s, setup) => { const clean = cleanSetup(setup), picture = drawingPicture(s.document); return readPdf(await writePdf(clean.sheets.map(q => ({ ...sheetSize(q), name: q.name, draw: t => drawSheet(t, picture, clean, q) })), { title: 'Made-up', date: new Date(0) })); };
/** A 10 m line, a 2 m circle and a note, at site coordinates. */
function site(x = 0, y = 0) { const s = blank(), p = (a, b) => `${x + a},${y + b}`; macro(s, `LINE ${p(0, 0)} ${p(10000, 0)}`); macro(s, `CIRCLE ${p(5000, 2500)} R=1000`); macro(s, `MTEXT ${p(0, 4000)} "PUMP" H=175`); return s; }
const sheet = (size, scale, cx, cy, more = {}) => ({ id: 'a', name: 'Plan', size, fields: { TITLE: 'Made-up' }, views: [{ id: 'v', x: 25, y: 70, w: sheetSize({ size, ...more }).w - 40, h: sheetSize({ size, ...more }).h - 90, cx, cy, scale }], ...more });

test('10 m at 1:50 is 200 mm on an A3 sheet, and so for other papers, scales and places', async () => {
  for (const [x, y] of [[0, 0], [512345678.9, 2612345678.9]]) {
    const s = site(x, y), rows = [['A3', 50], ['A1', 20], ['A4', 100], ['A2', 30], ['A0', 12.5], ['A3', 75, { portrait: true }], ['A4', 200, { portrait: true }]];
    const { pages } = await pdf(s, { sheets: rows.map(([size, scale, more], i) => ({ ...sheet(size, scale, x + 5000, y + 2000, more), id: 's' + i })) });
    rows.forEach(([size, scale, more], i) => {
      const page = pages[i], { w, h } = sheetSize({ size, ...more }), at = `${size} 1:${scale} at ${x}`; close(page.w, w, 0.001, at); close(page.h, h, 0.001, at);
      const [clip] = page.clips, line = page.lines.find(l => l.points.length === 2 && near(long(l), 10000 / scale) && near(l.points[0][1], l.points[1][1])); assert.ok(line, at + ': no line of ' + 10000 / scale + ' mm');
      close((line.points[0][0] + line.points[1][0]) / 2, (clip[0][0] + clip[1][0]) / 2, 0.002, at + ' middle'); close(line.points[0][1], (clip[0][1] + clip[1][1]) / 2 - 2000 / scale, 0.002, at + ' height');
      const circle = page.lines.find(l => l.points.length > 100), xs = circle.points.map(p => p[0]), ys = circle.points.map(p => p[1]); for (const v of [xs, ys]) close(Math.max(...v) - Math.min(...v), 2000 / scale, 0.002, at + ' circle');
      close(page.texts.find(t => t.text === 'PUMP').cap, 175 / scale, 0.002, at + ' text');
    });
  }
});

test('a drawing in metres, inches or without a unit', async () => {
  for (const [code, length, paper] of [[6, 10, 200], [1, 100, 50.8], [0, 1000, 20]]) {
    const s = blank(); s.loadDxf(new TextDecoder('latin1').decode(s.saveDxf('u.dxf').bytes).replace(/(\$INSUNITS\r?\n\s*70\r?\n\s*)\d+/, '$1' + code), 'u.dxf');
    macro(s, `LINE 0,0 ${length},0`); const { pages: [page] } = await pdf(s, { sheets: [sheet('A3', 50, length / 2, 0)] }); assert.ok(page.lines.some(l => l.points.length === 2 && near(long(l), paper)), `unit ${code}: ${paper} mm`);
  }
});

test('texts of 2.5, 3.5 and 5 mm have that height on paper, and dimensions too', async () => {
  const s = blank(); macro(s, 'LINE 0,0 12000,0');
  for (const h of [2.5, 3.5, 5]) { s.executeCommand(new C.SetSetupCommand({ currentText: `Text ${h} mm`, currentDim: `Dimension ${h} mm`, scale: 50 })); macro(s, `MTEXT 0,${h * 1000} "N${h}"`); macro(s, `DIM_LINEAR 0,0 ${h * 1000},0 500,-${h * 300}`); }
  const { pages: [page] } = await pdf(s, { ...s.document.setup, sheets: [sheet('A3', 50, 6000, 1500)] });
  for (const h of [2.5, 3.5, 5]) { close(page.texts.find(t => t.text === 'N' + h).cap, h, 0.002, 'note'); close(page.texts.find(t => t.text === `${h * 1000} mm`).cap, h, 0.002, 'dimension'); }
});

test('the frame, the line weights and the title block', async () => {
  const s = site(), base = { shared: { PROJECT: 'Test (demo)' }, sheets: [{ ...sheet('A3', 50, 5000, 2000), fields: { TITLE: 'Pump skid', REV: 'B', SUBTITLE: 'A very long second line that would never fit into its cell at the full width of the letters' } }] };
  const { pages: [page], text } = await pdf(s, base), said = page.texts.map(t => t.text); for (const v of ['Pump skid', 'B', 'Test (demo)', '1:50', '1 / 1', 'A3', 'Drawing no.']) assert.ok(said.includes(v), v);
  const frame = page.lines.filter(l => near(l.width, 0.7, 1e-3)); assert.ok(frame.some(l => near(long(l), 390)) && frame.some(l => near(long(l), 277))); assert.ok(page.lines.some(l => near(l.width, 0.25, 1e-3)));
  const squeezed = page.texts.find(t => t.text.startsWith('A very long')); assert.ok(squeezed.wide < 1 && squeezed.wide >= 0.5); assert.match(text, /\/PrintScaling \/None/);
  // Two scales on one sheet: each view says its own and the block says so.
  const v = base.sheets[0].views[0], two = { sheets: [{ ...base.sheets[0], views: [{ ...v, w: 180, label: 'Plan' }, { ...v, id: 'w', x: 215, w: 180, scale: 20, label: 'Detail' }] }] }, words = (await pdf(s, two)).pages[0].texts.map(t => t.text); for (const w of ['AS SHOWN', 'Plan   SCALE 1:50', 'Detail   SCALE 1:20']) assert.ok(words.includes(w), w);
});

test('nothing outside the view is drawn, and rays, dashes and turned views stay exact', async () => {
  const s = site(); macro(s, 'XLINE 0,1000 1000,1000'); macro(s, 'LINE 0,5000 1e9,5000'.replace('1e9', '900000000')); const view = { ...sheet('A3', 50, 5000, 2000) }; view.views[0].turn = 30;
  const { pages: [page] } = await pdf(s, { sheets: [view] }); const all = page.lines.flatMap(l => l.points.flat()); assert.ok(all.every(v => Math.abs(v) < 700), 'numbers far off the paper'); const line = page.lines.find(l => l.points.length === 2 && near(long(l), 200)); close(Math.atan2(line.points[1][1] - line.points[0][1], line.points[1][0] - line.points[0][0]) * 180 / Math.PI, 30, 0.001); close(page.texts.find(t => t.text === 'PUMP').turn, 30, 0.001);
  assert.deepEqual(paperDash([12.7, -6.35], 1 / 50), [12.7, 6.35], 'too fine at 1:50, so the size on paper'); assert.deepEqual(paperDash([500, -250], 1 / 50), [10, 5]); assert.deepEqual(paperDash([0, -5], 1), [0, 5]); assert.equal(paperDash(null, 1), null);
});

test('scales are read and written as people do', () => {
  assert.deepEqual(['1:50', '1 : 12,5', '2:1', '75', 'x', '0:1'].map(readScale), [50, 12.5, 0.5, 75, null, null]); assert.deepEqual([50, 0.5, 12.5].map(scaleText), ['1:50', '2:1', '1:12.5']);
  assert.equal(fittingScale(10000, 1, 200, 100), 50); assert.equal(fittingScale(10001, 1, 200, 100), 75); assert.equal(fittingScale(10, 1, 200, 100, 1000), 50);
});

test('arranging: moving, resizing and scaling keep what should stay in place', () => {
  const s = site(), picture = drawingPicture(s.document); let { setup, id } = D.addSheet(null, picture); const v = () => D.sheetOf(setup, id).views[0], at = (view, p) => viewTransform(view, 1).toPaper(p), P = { x: 1234, y: 567 };
  assert.ok(D.sheetNotes(setup, D.sheetOf(setup, id), picture).length === 0); const b = v(), before = at(b, P);
  const wide = { ...b, ...D.resizedView(b, 'e', { x: b.x + b.w - 37, y: 0 }, 1) }; close(at(wide, P).x, before.x, 1e-6); close(at(wide, P).y, before.y, 1e-6); assert.equal(wide.w, b.w - 37);
  const moved = { ...b, ...D.pannedView(b, 11, -7, 1) }; close(at(moved, P).x, before.x + 11, 1e-6); close(at(moved, P).y, before.y - 7, 1e-6);
  const zoomed = { ...b, ...D.scaledView(b, 20, 1, before) }; close(at(zoomed, P).x, before.x, 1e-6); close(at(zoomed, P).y, before.y, 1e-6); assert.equal(D.nextScale(50, true), 25); assert.equal(D.nextScale(50, false), 75);
  const copy = D.copySheet(setup, id); assert.equal(D.sheetsOf(copy.setup).length, 2); assert.equal(D.sheetOf(copy.setup, copy.id).name, 'Sheet 2'); assert.equal(D.sheetsOf(D.shiftSheet(copy.setup, copy.id, -1))[0].id, copy.id); assert.equal(D.removeSheet(copy.setup, copy.id).id, id);
  setup = D.changePaper(setup, id, { size: 'A1', portrait: false }, picture); assert.equal(D.sheetOf(setup, id).size, 'A1'); assert.equal(v().scale, b.scale); const { w, h } = sheetSize(D.sheetOf(setup, id)); assert.ok(v().x + v().w <= w && v().y + v().h <= h);
  for (const [size, [w, h]] of Object.entries(SHEET_SIZES)) { const t = plainTitleBlock(w, h); assert.ok(t.fields.every(f => f.x + f.width <= w - 10 && f.y + f.h <= h), size); }
});

test('sheets are one step, kept in the file and after a crash', async () => {
  const { captureRecoveryRecord, restoreRecoveryAuthority } = await import('../runtime/cad/native-recovery-journal.js'), s = site(), { setup, id } = D.addSheet(null, drawingPicture(s.document)), n = s.commandHistory.undoCount;
  s.executeCommand(new C.SetSetupCommand(D.setField(setup, id, 'TITLE', 'Kept'))); assert.equal(s.commandHistory.undoCount, n + 1); const kept = structuredClone(s.document.setup);
  assert.deepEqual(restoreRecoveryAuthority(structuredClone(captureRecoveryRecord(s, 'check'))).document.setup, kept); const t = new CadDocumentSession(); t.loadDxf(s.saveDxf('k.dxf').bytes, 'k.dxf'); assert.deepEqual(t.document.setup, kept);
  s.undo(); assert.equal(s.document.setup ?? null, null); s.redo(); assert.deepEqual(s.document.setup, kept);
});

test('a title block of your own replaces the plain one on every sheet of its size', async () => {
  // Our own sheet, seen as a file of another program: its attributes become the fields again, at the same places.
  const s = site(), first = D.addSheet(null, drawingPicture(s.document)); s.executeCommand(new C.SetSetupCommand(D.setField(first.setup, first.id, 'TITLE', 'Old'))); const file = new TextDecoder('latin1').decode(s.saveDxf('t.dxf').bytes).replace(/999\r?\n[^\n]*\n/g, ''), other = new CadDocumentSession(); other.loadDxf(file, 't.dxf');
  const { block, notes } = titleBlockFrom(other.document, 'Company.dxf', { w: 420, h: 297 }), plain = plainTitleBlock(420, 297); assert.deepEqual(notes, []); assert.equal(block.lines.length, plain.lines.length);
  for (const f of plain.fields) { const g = block.fields.find(q => q.tag === f.tag); assert.ok(g, f.tag); close(g.x, f.x, 1e-6); close(g.y, f.y, 1e-6); close(g.h, f.h, 1e-6); assert.ok(g.width >= f.width); }
  assert.throws(() => titleBlockFrom(other.document, 'Company.dxf', { w: 297, h: 210 }), /420|390/); assert.throws(() => titleBlockFrom(blank().document, 'Empty.dxf', { w: 420, h: 297 }), /empty/);
  let setup = { ...first.setup }; const second = D.addSheet(setup, drawingPicture(s.document)); setup = D.setTitleBlock(second.setup, D.sheetOf(second.setup, second.id), { ...block, texts: [...block.texts, { x: 30, y: 280, h: 5, text: 'COMPANY' }] });
  const { pages } = await pdf(s, setup); assert.equal(pages.length, 2); assert.ok(pages.every(p => p.texts.some(t => t.text === 'COMPANY')));
  assert.deepEqual(['DWG No.', 'Drawn by', 'REVISION', 'SHEET NO', 'TITLE 1', 'CHK', 'AREA'].map(fieldName), ['DRAWING_NO', 'DRAWN', 'REV', 'SHEET', 'TITLE', 'CHECKED', 'AREA']);
});

test('letters that the fonts of a PDF lack are drawn as dots, and widths are those of Helvetica', async () => {
  const s = blank(); macro(s, 'MTEXT 0,0 "مضخة" H=175'); const setup = cleanSetup({ sheets: [sheet('A3', 50, 0, 0)] }), picture = drawingPicture(s.document), asked = [];
  const bytes = await writePdf(setup.sheets.map(q => ({ w: 420, h: 297, name: q.name, draw: t => drawSheet(t, picture, setup, q) })), { picture: text => { asked.push(text); return { dots: new Uint8Array(8), columns: 8, rows: 8, width: 1, height: 1, below: 0.2 }; } }), read = readPdf(bytes); assert.deepEqual(asked, ['مضخة']); assert.equal(read.pages[0].images, 1);
  close(textWidth('AVA', 7.18), (667 + 667 + 667) / 100, 1e-9); assert.equal(textWidth('مضخة', 1), null); close(textWidth('⌀50', 7.18), (778 + 556 + 556) / 100, 1e-9);
});
