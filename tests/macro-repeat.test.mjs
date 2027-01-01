// REPEAT … END_REPEAT in a macro: the count places and numbers things, a mistake stops the macro before it draws, and the
// form that saves a macro can write the repeat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inTurn, macroScriptEntries, workOut } from '../macro/macro-repeat.js';
import { executeMacroScriptReport, executeMacroScriptReportAsync, lintMacroScript } from '../macro/macro-engine.js';
import { askFor, fill, fromClick, openValues, questions, repeatSteps } from '../js/macros/template.js';
import { CadDocumentSession } from '../js/ui/cad/cad-document-session.js';

const lines = s => { const r = macroScriptEntries(s); assert.deepEqual(r.problems, []); return r.entries.map(e => e.command); }, wrong = s => { const r = macroScriptEntries(s); assert.equal(r.entries.length, 0); return r.problems.map(p => p.entry.lineNo + ' ' + p.message).join('\n'); };
const drawing = () => { const s = new CadDocumentSession(); s.createBlankDocument('r.dxf'); return { s, ctx: { cadSession: s, getCadCoordinator: () => null } }; };

test('the lines are written out with the count worked out', () => {
  assert.deepEqual(lines('FIT\nREPEAT 3 ; three bays\n  LINE [N*1000],0 [N*1000],500\n  MTEXT [(N-1)*10],0 "P-[N:000] [see note] [N/4:0.00]"\nEND_REPEAT\nFIT'), ['FIT', 'LINE 1000,0 1000,500', 'MTEXT 0,0 "P-001 [see note] 0.25"', 'LINE 2000,0 2000,500', 'MTEXT 10,0 "P-002 [see note] 0.50"', 'LINE 3000,0 3000,500', 'MTEXT 20,0 "P-003 [see note] 0.75"', 'FIT']);
  assert.deepEqual(lines('REPEAT 2 FROM=0 STEP=5\nREPEAT [N/5+1] AS=M\nCIRCLE [N],[M] R=5\nEND REPEAT\nENDREPEAT'), ['CIRCLE 0,1 R=5', 'CIRCLE 5,1 R=5', 'CIRCLE 5,2 R=5']); assert.deepEqual(lines('REPEAT 0\nLINE 0,0 1,1\nEND_REPEAT\nFIT'), ['FIT']);
  assert.deepEqual(['2+3*4', '(2+3)*4', '-3%4', '10/4', '2--1'].map(t => workOut(t, new Map())), [14, 20, 1, 2.5, 3]); assert.deepEqual(lines('LINE [N],0 1,1'), ['LINE [N],0 1,1'], 'outside a repeat nothing is worked out');
});

test('mistakes are found before the first line runs, with their line', () => {
  for (const [script, why] of [['LINE 0,0 1,1\nREPEAT 2\nFIT', /^2 REPEAT has no END_REPEAT/], ['END_REPEAT', /^1 END_REPEAT has no REPEAT/], ['REPEAT\nEND_REPEAT', /whole number/], ['REPEAT 1.5\nEND_REPEAT', /whole number/], ['REPEAT 2\nREPEAT 2\nFIT\nEND_REPEAT\nEND_REPEAT', /^2 .*AS=M/], ['REPEAT 2\nLINE [N+],0 1,1\nEND_REPEAT', /^2 .*missing/], ['REPEAT 2\nLINE [N*Q],0 1,1\nEND_REPEAT', /Q is not a number/], ['REPEAT 9999\nFIT\nEND_REPEAT', /at most 5000/], ['REPEAT 200\nREPEAT 200 AS=M\nFIT\nEND_REPEAT\nEND_REPEAT', /more than 20000/], ['REPEAT 2\nLINE [1/(N-1)],0 1,1\nEND_REPEAT', /divides by 0/]]) assert.match(wrong(script), why, script);
  assert.deepEqual(inTurn({ turn: 'N = 2' }, { message: 'x' }), { message: 'N = 2: x' });
});

test('both runners draw it, and a mistake draws nothing at all', async () => {
  for (const run of [executeMacroScriptReport, executeMacroScriptReportAsync]) {
    const { s, ctx } = drawing(), script = 'REPEAT 3\nCIRCLE [N*1000],0 R=100\nMTEXT [N*1000],200 "P-[N:00]"\nEND_REPEAT', r = await run(script, ctx); assert.equal(r.ok, true); assert.equal(r.linesTotal, 6);
    assert.deepEqual(s.document.entities.map(e => e.attributes.text || e.geometry.center.x), [1000, 'P-01', 2000, 'P-02', 3000, 'P-03']);
    const bad = await run('CIRCLE 0,0 R=1\n' + script.replace('END_REPEAT', ''), ctx); assert.equal(bad.ok, false); assert.equal(s.document.entities.length, 6); assert.match(bad.results[0].error.message, /END_REPEAT/);
    const late = await run('REPEAT 2\nCIRCLE [N],0 R=[2-N]\nEND_REPEAT', ctx); assert.equal(late.ok, false); assert.match(late.results.at(-1).error.message, /^N = 2: .*radius/); assert.equal(late.results.at(-1).lineNo, 2);
  }
});

test('the check before a run knows repeats, also while values are still asked for', () => {
  assert.equal(lintMacroScript('REPEAT {How many=5}\nLINE 0,0 1,1\nEND_REPEAT').ok, true); assert.deepEqual(lintMacroScript('REPEAT 5\nLINNE 0,0 1,1\nEND_REPEAT').issues.map(i => i.lineNo + ' ' + i.message), ['2 Unknown macro command: LINNE']); assert.equal(lintMacroScript('REPEAT 5\nLINE 0,0 1,1').ok, false);
});

test('the form writes a repeat that moves on, asks how many and can start at a click', () => {
  const plain = 'LINE 100,100 X500\nCIRCLE 200,300 R=50\nMOVE @10,0', twice = repeatSteps(plain, 4, 1000, -250); assert.deepEqual(lines(twice).slice(3, 6), ['LINE 1100,-150 X500', 'CIRCLE 1200,50 R=50', 'MOVE @10,0']); assert.equal(repeatSteps(plain, 1, 5, 5), plain);
  assert.equal(openValues(twice)[0].label, 'How many'); assert.match(askFor(twice, { [openValues(twice)[0].id]: 'Bays' }), /^REPEAT "\{Bays=4\}"/);
  const asks = repeatSteps(fromClick(plain, 'Start point').script, 3, 1000, 0, 'How many times'); assert.deepEqual(questions(asks).map(q => q.name + ':' + q.kind), ['How many times:value', 'Start point:point']);
  assert.deepEqual(lines(fill(asks, { 'How many times': '2', 'Start point': { x: -5000, y: 7, z: 0 } })), ['LINE -5000,7 X500', 'CIRCLE -4900,207 R=50', 'MOVE @10,0', 'LINE -4000,7 X500', 'CIRCLE -3900,207 R=50', 'MOVE @10,0']);
  assert.equal(lines(repeatSteps(twice, 2, 0, 5000)).length, 24, 'a repeat around a repeat');
});
