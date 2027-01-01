/**
 * What belongs to a drawing beside its objects: its text and dimension styles, its sheets and its title block. It is one
 * plain record that is never changed in place, so that a command can put it back and a save can carry it.
 */
/** Text heights on paper in mm, as ISO 3098 has them. */
export const PAPER_TEXT = [2.5, 3.5, 5];
export const DEFAULT_TEXT = 3.5;
export const SETUP_VERSION = 1;
const name = (kind, h) => `${kind} ${h} mm`;
/** Styles that every drawing offers until it has its own. `ends` is tick or arrow, `decimals` null keeps what is needed. */
export const BUILT_IN = Object.freeze({
  textStyles: PAPER_TEXT.map(h => Object.freeze({ name: name('Text', h), height: h, font: 'Arial', width: 1 })),
  dimStyles: PAPER_TEXT.map(h => Object.freeze({ name: name('Dimension', h), height: h, textStyle: name('Text', h), ends: 'tick', decimals: null })),
});
export const textStyles = document => document?.setup?.textStyles ?? BUILT_IN.textStyles;
export const dimStyles = document => document?.setup?.dimStyles ?? BUILT_IN.dimStyles;
const find = (list, wanted) => { const key = String(wanted || '').trim().toUpperCase(); return key ? list.find(s => s.name.toUpperCase() === key) ?? null : null; };
/** A style of this editor. One of the same name in the tables of the file goes first. */
export const ownTextStyle = (document, wanted) => document?.tables?.textStyles?.hasRecord?.(wanted) ? null : find(textStyles(document), wanted);
export const ownDimStyle = (document, wanted) => document?.tables?.dimStyles?.hasRecord?.(wanted) ? null : find(dimStyles(document), wanted);
/** The styles that new objects take, or null for the plain look. */
export const currentStyles = document => ({ dim: ownDimStyle(document, document?.setup?.currentDim), text: ownTextStyle(document, document?.setup?.currentText) });

/** What a dimension style says, by the group codes of DXF, for a text height of `height`. */
export function dimStyleCodes(style) {
  const h = style.height, out = [[40, 1], [41, h * 0.75], [42, h * 0.18], [43, h * 2], [44, h * 0.73], [73, 0], [74, 0], [77, 1], [78, 8], [79, 2], [140, h],
    [142, style.ends === 'arrow' ? 0 : h * 0.34], [147, h * 0.25], [178, 0], [179, 2], [271, style.decimals ?? 4], [277, 2], [278, 46]];
  return out.map(([code, v]) => [code, Number(v.toPrecision(12))]);
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const text = (v, max = 200) => String(v ?? '').replace(/[\r\n\0]+/g, ' ').slice(0, max);
const num = (v, lo, hi, or) => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : or; };
const list = (v, max) => Array.isArray(v) ? v.slice(0, max) : [];
const clean = {
  textStyle: s => ({ name: text(s?.name, 80).trim(), height: num(s?.height, 0.5, 50, DEFAULT_TEXT), font: text(s?.font || 'Arial', 60).replace(/["';\\]/g, ''), width: num(s?.width, 0.3, 3, 1) }),
  dimStyle: s => ({ name: text(s?.name, 80).trim(), height: num(s?.height, 0.5, 50, DEFAULT_TEXT), textStyle: text(s?.textStyle, 80), ends: s?.ends === 'arrow' ? 'arrow' : 'tick', decimals: s?.decimals == null ? null : Math.round(num(s.decimals, 0, 6, 0)) }),
  fields: f => Object.fromEntries(Object.entries(f && typeof f === 'object' ? f : {}).slice(0, 200).map(([k, v]) => [text(k, 60).toUpperCase(), text(v)])),
  view: v => ({ id: text(v?.id, 40), x: num(v?.x, -1e4, 1e4, 0), y: num(v?.y, -1e4, 1e4, 0), w: num(v?.w, 5, 1e4, 100), h: num(v?.h, 5, 1e4, 100), cx: num(v?.cx, -1e15, 1e15, 0), cy: num(v?.cy, -1e15, 1e15, 0),
    scale: num(v?.scale, 1e-6, 1e9, 1), ...(v?.turn ? { turn: num(v.turn, -360, 360, 0) } : {}), ...(v?.label ? { label: text(v.label, 80) } : {}), ...(v?.hideFrame === false ? { hideFrame: false } : {}) }),
  sheet: s => ({ id: text(s?.id, 40), name: text(s?.name, 60).trim() || 'Sheet', size: text(s?.size, 10) || 'A3', ...(s?.portrait ? { portrait: true } : {}), ...(s?.color ? { color: true } : {}), fields: clean.fields(s?.fields), views: list(s?.views, 40).map(clean.view) }),
  rect: r => r ? { x: num(r.x, -1e4, 1e4, 0), y: num(r.y, -1e4, 1e4, 0), w: num(r.w, 0, 1e4, 0), h: num(r.h, 0, 1e4, 0) } : null,
  words: t => ({ x: num(t?.x, -1e4, 1e4, 0), y: num(t?.y, -1e4, 1e4, 0), h: num(t?.h, 0.1, 500, 2.5), ...(t?.turn ? { turn: num(t.turn, -360, 360, 0) } : {}), ...(['CENTER', 'RIGHT'].includes(t?.align) ? { align: t.align } : {}), ...(t?.width > 0 ? { width: num(t.width, 0.1, 1e4, null) } : {}) }),
  titleBlock: b => b && b.w > 0 && b.h > 0 ? {
    name: text(b.name, 80), w: num(b.w, 10, 5000, 420), h: num(b.h, 10, 5000, 297), lines: list(b.lines, 50000).map(l => list(l, 5).map(v => num(v, -1e4, 1e4, 0))).filter(l => l.length === 5),
    texts: list(b.texts, 2000).map(t => ({ ...clean.words(t), text: text(t?.text) })), fields: list(b.fields, 200).map(f => ({ tag: text(f?.tag, 60).toUpperCase(), ...clean.words(f), ...(f?.prompt ? { prompt: text(f.prompt, 80) } : {}) })).filter(f => f.tag),
    box: clean.rect(b.box), area: clean.rect(b.area) || { x: 0, y: 0, w: b.w, h: b.h },
  } : null,
};
/** A setup as this editor keeps it: known parts only, in their limits. Null for one that says nothing. */
export function cleanSetup(setup) {
  if (!setup || typeof setup !== 'object') return null;
  const out = { v: SETUP_VERSION }, unique = l => { const seen = new Set(); return l.filter(s => s.name && !seen.has(s.name.toUpperCase()) && seen.add(s.name.toUpperCase())); };
  for (const key of ['textStyles', 'dimStyles']) if (setup[key]) { const l = unique(list(setup[key], 100).map(clean[key.slice(0, -1)])); if (l.length && !same(l, BUILT_IN[key])) out[key] = l; }
  for (const key of ['currentText', 'currentDim']) if (setup[key]) out[key] = text(setup[key], 80);
  if (setup.sheets?.length) out.sheets = list(setup.sheets, 200).map(clean.sheet);
  const blocks = Object.entries(setup.titleBlocks || {}).slice(0, 20).map(([key, b]) => [text(key, 20), clean.titleBlock(b)]).filter(([, b]) => b);
  if (blocks.length) out.titleBlocks = Object.fromEntries(blocks);
  if (setup.scale) out.scale = num(setup.scale, 1e-6, 1e9, null);
  if (setup.shared && Object.keys(setup.shared).length) out.shared = clean.fields(setup.shared);
  return Object.keys(out).length > 1 ? out : null;
}
export const sameSetup = same;
