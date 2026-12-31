// Repeats inside a macro:
//   REPEAT 5            the lines up to END_REPEAT run five times, and N counts them from 1
//   REPEAT 5 AS=M FROM=0 STEP=2     another name, start and step of the count
//   LINE [N*1000],0 [N*1000],500    [ ] is worked out for each turn: + - * / % and ( )
//   MTEXT 0,0 "P-[N:000]"           a : gives the digits, P-001
// A repeat may stand inside another one. The lines are written out before the macro runs, so that a mistake in them
// stops it before anything was drawn.
import { splitMacroScript } from './macro-script-report.js';

export const MOST_TURNS = 5000, MOST_LINES = 20000;
const OPEN = /^REPEAT(?=\s|$)/i, CLOSE = /^END[_ ]?REPEAT$/i, BRACKET = /\[([^[\]]*)\]/g, NAME = /[A-Za-z_][A-Za-z_0-9]*/g;
export const isRepeatWord = word => OPEN.test(String(word).trim()) || CLOSE.test(String(word).trim());

/** Works out a sum such as (N-1)*500 with the counts of the repeats around it. */
export function workOut(text, counts) {
  const tokens = String(text).match(/\d+(?:\.\d+)?|\.\d+|[A-Za-z_][A-Za-z_0-9]*|[-+*/%()]|\S/g) || []; let at = 0;
  const fail = why => { throw new Error(`[${text}]: ${why}`); };
  const sum = () => { let v = product(); while (tokens[at] === '+' || tokens[at] === '-') { const op = tokens[at++], r = product(); v = op === '+' ? v + r : v - r; } return v; };
  const product = () => { let v = one(); while (['*', '/', '%'].includes(tokens[at])) { const op = tokens[at++], r = one(); if (op !== '*' && r === 0) fail('it divides by 0'); v = op === '*' ? v * r : op === '/' ? v / r : v - r * Math.floor(v / r); } return v; };
  const one = () => {
    const t = tokens[at++]; if (t === undefined) fail('something is missing at its end'); if (t === '-') return -one(); if (t === '+') return one();
    if (t === '(') { const v = sum(); if (tokens[at++] !== ')') fail('a ) is missing'); return v; }
    if (/^[\d.]/.test(t)) return Number(t); const name = t.toUpperCase(); if (!counts.has(name)) fail(`${t} is not a number and not the count of a repeat`); return counts.get(name);
  };
  const v = sum(); if (at < tokens.length) fail(`"${tokens[at]}" does not belong there`); if (!Number.isFinite(v)) fail('it gives no number'); return v;
}
/** 7 with 000 is 007, 2.5 with 0.00 is 2.50. */
function written(value, digits) {
  if (!digits) return String(Number(value.toFixed(6)) + 0);
  const [whole, part = ''] = digits.split('.'), text = Math.abs(value).toFixed(part.length), [w, d] = text.split('.');
  return (value < 0 && Number(text) ? '-' : '') + w.padStart(whole.length, '0') + (d ? '.' + d : '');
}
function filled(text, counts) {
  return text.replace(BRACKET, (all, body) => {
    // Brackets in a note that have nothing to do with the count stay as they are.
    const m = /^(.*?)(?::(0+(?:\.0+)?))?$/.exec(body); if (!(m[1].match(NAME) || []).some(n => counts.has(n.toUpperCase())) && !/^[\s\d.+\-*/%()]+$/.test(m[1])) return all;
    return written(workOut(m[1], counts), m[2]);
  });
}
function head(entry, outer) {
  const words = entry.command.split(/\s+/).slice(1).map(w => w.replace(/^"|"$/g, '')), out = { count: null, as: null, from: 1, step: 1 }, sum = v => /^\[.*\]$/.test(v) ? workOut(v.slice(1, -1), outer) : Number(v);
  for (const w of words) {
    const m = /^(AS|FROM|STEP|TIMES)=(.+)$/i.exec(w), key = m?.[1].toUpperCase();
    if (key === 'AS') { if (!/^[A-Za-z_][A-Za-z_0-9]*$/.test(m[2])) throw new Error(`REPEAT: ${m[2]} can not be a name`); out.as = m[2].toUpperCase(); }
    else if (key === 'FROM' || key === 'STEP') { const v = sum(m[2]); if (!Number.isFinite(v)) throw new Error(`REPEAT: ${key}= needs a number`); out[key.toLowerCase()] = v; }
    else if (out.count === null) out.count = sum(m ? m[2] : w); else throw new Error(`REPEAT: ${w} does not belong there`);
  }
  if (!Number.isInteger(out.count) || out.count < 0) throw new Error('REPEAT needs a whole number of turns, as in REPEAT 5');
  if (out.count > MOST_TURNS) throw new Error(`REPEAT: at most ${MOST_TURNS} turns`);
  out.as ??= 'N'; if (outer.has(out.as)) throw new Error(`REPEAT: ${out.as} counts the repeat around it already. Give this one another name, as in AS=${out.as === 'M' ? 'K' : 'M'}`);
  return out;
}
/** Finds the pairs of REPEAT and END_REPEAT: a tree of lines, and what is wrong with it. */
function nest(entries) {
  const root = { lines: [] }, open = [root], problems = [];
  for (const entry of entries) {
    if (OPEN.test(entry.command)) { const block = { entry, lines: [] }; open.at(-1).lines.push(block); open.push(block); }
    else if (CLOSE.test(entry.command)) { if (open.length > 1) open.pop(); else problems.push({ entry, message: 'END_REPEAT has no REPEAT before it' }); }
    else open.at(-1).lines.push({ entry });
  }
  for (const block of open.slice(1)) problems.push({ entry: block.entry, message: 'REPEAT has no END_REPEAT after it' });
  return { root, problems };
}
/**
 * The lines of a macro with its repeats written out. `problems` [{entry, message}] says why it can not run; it is found
 * before the first line runs. A line of a repeat knows its turn, for the message when it fails.
 */
export function macroScriptEntries(script) {
  const entries = splitMacroScript(script); if (!entries.some(e => isRepeatWord(e.command))) return { entries, problems: [] };
  const { root, problems } = nest(entries), out = [];
  const walk = (lines, counts, turn) => {
    for (const { entry, lines: inner } of lines) {
      if (problems.length) return;
      try {
        if (!inner) { if (out.length >= MOST_LINES) throw new Error(`This macro would run more than ${MOST_LINES} lines`); out.push(counts.size ? { ...entry, command: filled(entry.command, counts), turn } : entry); continue; }
        const r = head(entry, counts); for (let i = 0; i < r.count && !problems.length; i++) { const value = r.from + i * r.step; walk(inner, new Map([...counts, [r.as, value]]), `${turn ? turn + ', ' : ''}${r.as} = ${written(value)}`); }
      } catch (e) { problems.push({ entry, message: (turn ? turn + ': ' : '') + e.message }); return; }
    }
  };
  if (!problems.length) walk(root.lines, new Map(), ''); return { entries: problems.length ? [] : out, problems };
}
/** What is wrong with the repeats of a macro. One that still asks for values is only checked for its pairs. */
export function repeatProblems(script) { return /\{[^{}]*\}/.test(script) ? nest(splitMacroScript(script)).problems : macroScriptEntries(script).problems; }
/** An error of a line in a repeat says in which turn it came. */
export const inTurn = (entry, error) => entry.turn ? { ...error, message: `${entry.turn}: ${error.message}` } : error;
