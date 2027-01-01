/** Sheets: paper sizes, where a view of the drawing lands on the paper, and the plain title block. All lengths are mm on paper. */
import { nativeMeasurementUnits } from '../../formats/dxf/native-units.js';

export const SHEET_SIZES = Object.freeze({ A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] });
/** The usual scales: 1:1 and smaller as the number behind the colon, larger ones as a fraction. */
export const SCALES = Object.freeze([0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 200, 250, 500, 1000, 2000, 2500, 5000, 10000]);
export const scaleText = s => s >= 1 ? `1:${Number(s.toPrecision(6))}` : `${Number((1 / s).toPrecision(6))}:1`;
export function readScale(value) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(?::\s*(\d+(?:[.,]\d+)?))?\s*$/.exec(String(value ?? '')); if (!m) return null;
  const a = Number(m[1].replace(',', '.')), b = m[2] === undefined ? null : Number(m[2].replace(',', '.')), s = b === null ? a : b / a;
  return s > 0 && Number.isFinite(s) ? s : null;
}
export function sheetSize(sheet) { const [w, h] = SHEET_SIZES[sheet?.size] || SHEET_SIZES.A3; return sheet?.portrait ? { w: h, h: w } : { w, h }; }
export const paperName = sheet => { const { w, h } = sheetSize(sheet), f = v => v.toFixed(2); return `ISO_${SHEET_SIZES[sheet.size] ? sheet.size : 'A3'}_(${f(w)}_x_${f(h)}_MM)`; };
/** Millimetres that one unit of the drawing stands for. A drawing without a unit counts as one in mm. */
export const unitMm = document => nativeMeasurementUnits(document).mmPerUnit || 1;

/** How a view puts the drawing on the paper: paper = middle + factor * turned (point - centre). */
export function viewTransform(view, mmPerUnit = 1) {
  const k = mmPerUnit / view.scale, a = (view.turn || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), mx = view.x + view.w / 2, my = view.y + view.h / 2;
  return {
    factor: k, angle: a,
    toPaper: p => { const x = p.x - view.cx, y = p.y - view.cy; return { x: mx + k * (x * c - y * s), y: my + k * (x * s + y * c) }; },
    toDrawing: q => { const x = (q.x - mx) / k, y = (q.y - my) / k; return { x: view.cx + x * c + y * s, y: view.cy - x * s + y * c }; },
  };
}
/** The smallest usual scale at which this much of the drawing fits the paper. */
export function fittingScale(width, height, w, h, mmPerUnit = 1) {
  const need = Math.max(width / w, height / h) * mmPerUnit;
  return need > 0 && Number.isFinite(need) ? SCALES.find(s => s >= need * (1 - 1e-9)) ?? Math.ceil(need / 1000) * 1000 : 1;
}

const MARGIN = { left: 20, other: 10 }, BOX = 180;
// The rows of the title box from the bottom up: height, then the cells with their tag, label, width and text height.
const ROWS = [
  [12, ['DRAWING_NO', 'Drawing no.', 110, 5], ['REV', 'Rev.', 20, 5], ['SHEET', 'Sheet', 25, 3.5], ['SIZE', 'Size', 25, 3.5]],
  [10, ['SUBTITLE', '', 130, 3.5], ['SCALE', 'Scale', 50, 3.5]],
  [12, ['TITLE', 'Title', 130, 5], ['DATE', 'Date', 50, 3.5]],
  [9, ['DRAWN', 'Drawn', 60, 2.5], ['CHECKED', 'Checked', 60, 2.5], ['APPROVED', 'Approved', 60, 2.5]],
  [10, ['PROJECT', 'Project', 110, 3.5], ['CLIENT', 'Client', 70, 3.5]],
];
/** What the fields are called where they are filled in. SCALE, SHEET and SIZE fill themselves. */
export const FIELD_NAMES = Object.freeze({ TITLE: 'Title', SUBTITLE: 'Second line', DRAWING_NO: 'Drawing no.', REV: 'Rev.', DATE: 'Date', DRAWN: 'Drawn', CHECKED: 'Checked', APPROVED: 'Approved', PROJECT: 'Project', CLIENT: 'Client' });
export const SHARED_FIELDS = Object.freeze(['PROJECT', 'CLIENT']);
export const AUTO_FIELDS = Object.freeze(['SCALE', 'SHEET', 'SHEETS', 'SIZE']);

/** A frame with a plain title box at the lower right. Another title block is a record of the same form. */
export function plainTitleBlock(w, h) {
  const x0 = MARGIN.left, y0 = MARGIN.other, x1 = w - MARGIN.other, y1 = h - MARGIN.other, lines = [], texts = [], fields = [], left = x1 - BOX;
  const line = (ax, ay, bx, by, weight) => lines.push([ax, ay, bx, by, weight]);
  line(x0, y0, x1, y0, 0.7); line(x1, y0, x1, y1, 0.7); line(x1, y1, x0, y1, 0.7); line(x0, y1, x0, y0, 0.7);
  let y = y0;
  for (const [height, ...cells] of ROWS) {
    let x = left;
    for (const [tag, label, width, size] of cells) {
      if (x > left) line(x, y, x, y + height, 0.25);
      if (label) texts.push({ x: x + 1, y: y + height - 2.6, h: 1.8, text: label });
      fields.push({ tag, x: x + 2, y: y + (label ? 1.6 : 2.6), h: size, width: width - 4 }); x += width;
    }
    y += height; line(left, y, x1, y, y - y0 > 52 ? 0.7 : 0.25);
  }
  line(left, y0, left, y, 0.7);
  return { name: 'Plain', w, h, lines, texts, fields, box: { x: left, y: y0, w: BOX, h: y - y0 }, area: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
}
const blockKey = (w, h) => `${Math.round(w)}x${Math.round(h)}`;
/** The title block of a sheet: the one that was given for this size of paper, else the plain one. */
export function titleBlockOf(setup, sheet) { const { w, h } = sheetSize(sheet); return setup?.titleBlocks?.[blockKey(w, h)] || plainTitleBlock(w, h); }
export const titleBlockKey = blockKey;

/** Free room for a first view: beside or above the title box, whichever is larger. */
export function viewArea(block, gap = 5) {
  const { area: a, box: b } = block, inset = r => ({ x: r.x + gap, y: r.y + gap, w: Math.max(10, r.w - 2 * gap), h: Math.max(10, r.h - 2 * gap) });
  if (!b) return inset(a);
  const above = { x: a.x, y: b.y + b.h, w: a.w, h: a.y + a.h - b.y - b.h }, beside = { x: a.x, y: a.y, w: b.x - a.x, h: a.h };
  return inset(above.w * above.h >= beside.w * beside.h ? above : beside);
}

/** What the fields of a sheet say. */
export function fieldValues(setup, sheet) {
  const sheets = setup?.sheets || [], scales = [...new Set(sheet.views.map(v => scaleText(v.scale)))], at = Math.max(0, sheets.findIndex(s => s.id === sheet.id));
  return { ...(setup?.shared || {}), ...sheet.fields, SCALE: scales.length > 1 ? 'AS SHOWN' : scales[0] || '', SHEET: `${at + 1} / ${Math.max(1, sheets.length)}`, SHEETS: String(Math.max(1, sheets.length)), SIZE: sheet.portrait ? `${sheet.size} portrait` : sheet.size };
}
/** The line under a view: its name, and its scale where the sheet has more than one. */
export function viewCaption(sheet, view) {
  const many = new Set(sheet.views.map(v => scaleText(v.scale))).size > 1, parts = [view.label, many ? `SCALE ${scaleText(view.scale)}` : ''].filter(Boolean);
  return parts.length ? { text: parts.join('   '), x: view.x + view.w / 2, y: view.y - 5, h: 3.5 } : null;
}
export const sheetId = () => globalThis.crypto?.randomUUID?.().slice(0, 8) ?? Math.random().toString(36).slice(2, 10);

/** The scale that texts are sized for: the one that was set, else that of the first view of the first sheet. Null when neither says. */
export const annotationScale = document => { const s = document?.setup; return s?.scale || s?.sheets?.find(x => x.views.length)?.views[0].scale || null; };
