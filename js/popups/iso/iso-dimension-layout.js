// Finds room on the sheet for each dimension of an isometric. One that finds none is named, never left out silently.
import { approxWMm, rectOverlap, segHitsRect } from './iso-annotations.js';

const offsetText = c => (c.offsets.length ? ` (${c.offsets.map(o => `${o.name} ${o.mm}`).join(', ')})` : '');
export const omittedText = o => `${o.line}: ${o.txt}, ${o.from} to ${o.to}`;

export function placeDimensions(vp, occupied, allGeoSegs, dimChains, w3p, st) {
  const placedDims = [], omittedDims = []; let undimensioned = 0;
  if (st.dimMode === 'off' || !dimChains.length) return { placedDims, omittedDims, undimensioned, gaskets: [] };
  const x0 = vp.x + 1.5, y0 = vp.y + 1.5, x1 = vp.x + vp.w - 1.5, y1 = vp.y + vp.h - 8.5;
  const penalty = r => {
    if (r[0] < x0 || r[2] > x1 || r[1] < y0 || r[3] > y1) return 1e6;
    let p = 0; for (const o of occupied) if (rectOverlap(r, o, 0.7)) p += 1e4;
    for (let i = 0; i < allGeoSegs.length; i += 2) if (segHitsRect(...allGeoSegs[i], r, 0.7)) p += 120;
    return p;
  };
  const chains = st.dimMode === 'overall' ? [...dimChains].sort((a, b) => b.overallMm - a.overallMm).slice(0, 6) : dimChains;
  undimensioned = dimChains.length - chains.length;
  const baseOff = Math.max(4, Number(st.dimOffsetMm) || 14), stepOff = Math.max(3.5, Number(st.dimStepMm) || 10);
  const dimFz = Math.max(1.4, Number(st.dimFontSizeMm) || 2.8), tickSz = Math.max(0.5, Number(st.dimTickSizeMm) || 1.8);
  /** One dimension: its line at `off` from the pipe, its number on that line or, when that is too tight, beside it with a leader. */
  const place = (chain, seg, normal, offs, fz, isChain) => {
    const p0 = w3p(seg.a), p1 = w3p(seg.b), dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy), txt = `${seg.mm}${seg.extra || ''}`;
    const leftOut = why => { omittedDims.push({ line: chain.line, txt, mm: seg.mm, from: seg.from, to: seg.to, why }); return null; };
    if (L < 0.8) return leftOut('the view looks along it, or it is too short to draw');
    const tx = dx / L, ty = dy / L, pw = Math.max(approxWMm(txt, fz, true) + (isChain ? 2.2 : 2.8), fz * 1.4), ph = fz + (isChain ? 1.4 : 1.8);
    let best = null;
    const tryAt = (nx, ny, off, slide, lift, cost) => {
      const cx = (p0[0] + p1[0]) / 2 + nx * (off + lift) + tx * slide, cy = (p0[1] + p1[1]) / 2 + ny * (off + lift) + ty * slide;
      const rect = [cx - pw / 2, cy - ph / 2, cx + pw / 2, cy + ph / 2], pen = penalty(rect) + cost;
      if (!best || pen < best.pen) best = { pen, rect, cx, cy, nx, ny, off, leader: Boolean(slide || lift) };
      return best.pen < 1;
    };
    // The box of the number, measured across the dimension line, must leave some of that line to be seen.
    const reach = Math.abs(tx) * pw + Math.abs(ty) * ph, clear = (Math.abs(ty) * pw + Math.abs(tx) * ph) / 2 + 0.8, tight = L < reach + 2, aside = L / 2 + reach / 2 + 1.2;
    search: for (const [nx, ny, off] of offs(normal)) {
      if (!tight && tryAt(nx, ny, off, 0, 0, 0)) break;
      for (const [slide, lift] of [[0, clear], [aside, 0], [-aside, 0], [0, -clear], [aside, clear], [-aside, clear], [0, clear * 2 + 1], [aside * 1.6, clear], [-aside * 1.6, clear], [0, clear * 3 + 2]]) if (tryAt(nx, ny, off, slide, lift, 0.5)) break search;
    }
    if (best.pen >= 9000) return leftOut('no free place for its number');
    const d0 = [p0[0] + best.nx * best.off, p0[1] + best.ny * best.off], d1 = [p1[0] + best.nx * best.off, p1[1] + best.ny * best.off];
    let ux = tx, uy = ty; if (ux < -0.15 || (Math.abs(ux) < 0.15 && uy < 0)) { ux = -ux; uy = -uy; }
    occupied.push(best.rect);
    placedDims.push({ p0, p1, d0, d1, mx: best.cx, my: best.cy, ux: tx, uy: ty, nx: best.nx, ny: best.ny, rect: best.rect, txt, tickSz: tickSz * (isChain ? 0.82 : 1), dimFz: fz, color: chain.repPipe.color, isChain,
      leader: best.leader ? [(d0[0] + d1[0]) / 2, (d0[1] + d1[1]) / 2, best.cx, best.cy] : null });
    return best;
  };
  const both = steps => ([nx, ny]) => steps.flatMap(o => [[nx, ny, o], [-nx, -ny, o]]);
  const oneSide = steps => ([nx, ny]) => steps.map(o => [nx, ny, o]);
  for (const ch of chains) {
    const p0 = w3p(ch.pStart), p1 = w3p(ch.pEnd), l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    const normal = l < 1e-6 ? [0, 1] : [-(p1[1] - p0[1]) / l, (p1[0] - p0[0]) / l], inner = Math.max(4, baseOff - stepOff * 0.55);
    const over = place(ch, { a: ch.pStart, b: ch.pEnd, mm: ch.overallMm, extra: offsetText(ch), from: ch.from, to: ch.to }, normal, both([1, 1.38, 1.82, 2.4, 3.1].map(m => baseOff * m)), dimFz, false);
    if (st.dimMode !== 'full') continue;
    const side = over ? [over.nx, over.ny] : normal;
    for (const seg of ch.segments) place(ch, seg, side, oneSide([inner]), dimFz * 0.86, true);
    // Supports go on the other side of the pipe.
    for (const seg of ch.supports) place(ch, seg, [-side[0], -side[1]], oneSide([inner, inner + stepOff * 0.6, inner + stepOff * 1.2]), dimFz * 0.86, true);
  }
  return { placedDims, omittedDims, undimensioned, gaskets: chains.flatMap(c => c.gaskets) };
}

/** Lines of the note that names what the sheet leaves out. */
export function dimensionNotes(result, limit = 10) {
  const out = [], { omittedDims: gone, undimensioned, gaskets } = result;
  if (gone.length) {
    out.push(`NOT DIMENSIONED HERE (mm)`, ...gone.slice(0, limit).map(omittedText));
    if (gone.length > limit) out.push(`and ${gone.length - limit} more, listed in the ISO Studio window`);
  }
  if (undimensioned) out.push(`${undimensioned} shorter run${undimensioned === 1 ? '' : 's'} without a dimension: see the line sheets`);
  if (gaskets.length) out.push(`Flange joints: gasket of ${[...new Set(gaskets)].join(' / ')} mm between the faces, not dimensioned`);
  return out;
}

/** The place for the note that covers the least of the drawing. */
export function placeNotes(lines, vp, occupied, allGeoSegs, fz = 2.1) {
  if (!lines.length) return null;
  const w = Math.max(...lines.map(l => approxWMm(l, fz, false))) + 4, lh = fz + 1.3, h = lines.length * lh + 2.4;
  let best = null;
  for (let j = 0; j <= 6; j++) for (let i = 0; i <= 8; i++) {
    const x = vp.x + 3 + (vp.w - 6 - w) * (i / 8), y = vp.y + 3 + Math.max(0, vp.h - 14 - h) * (j / 6), r = [x, y, x + w, y + h];
    let pen = i * 0.01 + j * 0.1; for (const o of occupied) if (rectOverlap(r, o, 0.5)) pen += 1e4;
    for (const s of allGeoSegs) if (segHitsRect(...s, r, 0.5)) pen += 50;
    if (!best || pen < best.pen) best = { pen, rect: r };
  }
  occupied.push(best.rect);
  return { rect: best.rect, lines, fz, lh };
}
