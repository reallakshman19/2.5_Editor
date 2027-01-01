/**
 * What a dimension without a picture looks like: its lines, arcs, arrows and text, for every kind DXF knows. The screen,
 * the pick, the sheet and the picture that goes into a saved file all take it from here, so that they agree.
 */
import { linearDimension } from './linear-dimension.js';
import { angularFrame, isTextPlaced, kindOf } from './dimension-measure.js';

/** The length of a tick for a text height of 1. */
export const TICK = 0.68;
const ARROW = 0.75, OVER = 0.73, GAP = 0.35;
/** The height that earlier versions drew, whatever the drawing: 120 to 220 by the length of the dimension. */
export const earlierHeight = span => Math.max(120, Math.min(span * 0.075, 220));

const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const toward = (a, b) => { const d = dist(a, b); return d > 1e-12 ? { x: (b.x - a.x) / d, y: (b.y - a.y) / d } : { x: 1, y: 0 }; };
const go = (p, d, s, n = 0) => ({ x: p.x + d.x * s - d.y * n, y: p.y + d.y * s + d.x * n, z: p.z ?? 0 });
/** Text is read from below or from the right. */
export const readable = deg => { const d = ((deg % 360) + 360) % 360; return d > 90 + 1e-6 && d <= 270 + 1e-6 ? d - 180 : d > 270 ? d - 360 : d; };
const degrees = d => Math.atan2(d.y, d.x) * 180 / Math.PI;
const arrow = (tip, d, h) => [tip, go(tip, d, h * ARROW, h * ARROW / 6), go(tip, d, h * ARROW, -h * ARROW / 6)];
/** About how wide a text is; enough to state its middle, which other programs ask for. */
export const roughWidth = (text, h) => String(text || '').length * h * 0.7;

/**
 * @returns {{lines:Array,arcs:Array,fills:Array,label:object|null,height:number}|null} in the coordinates of the entity.
 * `height` is what the dimension states; without one it keeps the look of earlier versions. `size` is the scale it is shown
 * at, `ends` says whether its line ends in ticks or in arrows.
 */
export function dimensionDrawing(entity, height = null, size = 1, ends = 'tick') {
  const g = entity?.geometry || {}, dp = g.defPoints || {}, kind = kindOf(entity), lines = [], arcs = [], fills = [];
  const tall = span => height > 0 ? height : earlierHeight(span * size) / size;
  const label = (position, rotation = 0, hAlign = 'CENTER', vAlign = 'MIDDLE') => ({ position, rotation, hAlign, vAlign });
  const done = (h, text) => ({ lines, arcs, fills, label: text, height: h });

  if (kind === 2 || kind === 5) {
    const f = angularFrame(entity); if (!f) return null;
    const h = tall(f.radius * 2), over = h * OVER;
    for (const [far, a] of [[f.first, f.start], [f.second, f.start + f.sweep]]) {
      const d = { x: Math.cos(a), y: Math.sin(a) }, from = far, to = f.radius + over;
      if (to > from + over) lines.push([go(f.center, d, from + h * 0.18), go(f.center, d, to)]);
      else if (from > f.radius + over) lines.push([go(f.center, d, from), go(f.center, d, f.radius - over)]);
      // The arrow lies on the arc; turned a little it follows it.
      const s = a === f.start ? 1 : -1, bend = Math.min(0.6, h * ARROW / f.radius / 2);
      fills.push(arrow(go(f.center, d, f.radius), { x: -Math.sin(a + s * bend) * s, y: Math.cos(a + s * bend) * s }, h));
    }
    arcs.push({ center: f.center, radius: f.radius, start: f.start, sweep: f.sweep });
    const mid = f.start + f.sweep / 2, up = Math.sin(mid) >= -1e-9, out = { x: Math.cos(mid), y: Math.sin(mid) };
    const at = isTextPlaced(entity) && dp.p11 ? dp.p11 : go(f.center, out, f.radius + h * 0.75);
    return done(h, label(at, readable(mid * 180 / Math.PI + (up ? -90 : 90))));
  }
  if (kind === 6) {
    if (!dp.p13 || !dp.p14) return null;
    const a = dp.p13, b = dp.p14, alongX = Boolean((entity.attributes?.dimType ?? 0) & 64), h = tall(dist(a, b)), z = a.z ?? 0;
    // An X value stands on a line upwards, a Y value on a line to the side. A line that would run askew gets a bend.
    const main = alongX ? { x: 0, y: Math.sign(b.y - a.y) || 1 } : { x: Math.sign(b.x - a.x) || 1, y: 0 };
    const len = Math.abs(alongX ? b.y - a.y : b.x - a.x), side = alongX ? b.x - a.x : b.y - a.y, gap = Math.min(h * 0.18, len / 4);
    const from = go(a, main, gap);
    if (Math.abs(side) < 1e-9 * Math.max(1, len)) lines.push([from, b]);
    else {
      const leg = Math.min(h * 1.5, len / 3), k1 = go(b, main, -2 * leg), k2 = go(b, main, -leg);
      if (alongX) k1.x = a.x; else k1.y = a.y;
      lines.push([from, k1], [k1, k2], [k2, b]);
    }
    const deg = alongX ? 90 : 0, end = alongX ? main.y > 0 : main.x > 0;
    return done(h, label({ ...go(b, main, h * GAP), z }, deg, end ? 'LEFT' : 'RIGHT'));
  }
  if (kind === 3 || (kind === 4 && dp.p15)) {
    const near = dp.p15, far = dp.p10; if (!near || !far) return null;
    // From the centre, or from the far side of the circle, through the near point to where the text stands.
    const d = toward(far, near), out = Math.max(0, Number(g.leaderLength) || 0), h = tall(dist(far, near) + out), tip = go(near, d, out);
    lines.push([far, out > 0 ? tip : near]);
    fills.push(arrow(near, { x: -d.x, y: -d.y }, h));
    if (kind === 3) fills.push(arrow(far, d, h));
    if (isTextPlaced(entity) && dp.p11) return done(h, label(dp.p11));
    const right = d.x > -1e-9;
    if (!(out > 0)) { const deg = readable(degrees(d)), n = { x: -Math.sin(deg * Math.PI / 180), y: Math.cos(deg * Math.PI / 180) }; return done(h, label(go(go(far, d, dist(far, near) / 2), n, h * 0.75), deg)); }
    return done(h, label(go(tip, { x: right ? 1 : -1, y: 0 }, h * GAP), 0, right ? 'LEFT' : 'RIGHT'));
  }
  if (kind === 4) {
    const tip = dp.p14 || dp.p11; if (!dp.p10 || !tip) return null;
    lines.push([dp.p10, tip]);
    return done(tall(dist(dp.p10, tip) || 600), label(tip, 0, 'LEFT', 'BASELINE'));
  }
  if (kind > 1 || !dp.p13 || !dp.p14 || !dp.p10) return null;
  const { p10, p13, p14 } = dp, z = p10.z ?? 0, frame = linearDimension(entity);
  const horiz = kind === 0 && Math.abs(p10.x - p14.x) < 1e-3 && Math.abs(p10.y - p14.y) >= 1e-3;
  const vert = kind === 0 && Math.abs(p10.y - p14.y) < 1e-3 && Math.abs(p10.x - p14.x) >= 1e-3;
  const a = frame?.start ?? (horiz ? { x: p13.x, y: p10.y, z } : vert ? { x: p10.x, y: p13.y, z } : { x: p13.x + (p10.x - p14.x), y: p13.y + (p10.y - p14.y), z });
  const b = frame?.end ?? p10, span = dist(a, b) || 500 / size, h = tall(span), d = toward(a, b);
  const tick = (height > 0 ? h * TICK : Math.max(70, Math.min(span * size * 0.04, 150)) / size) / 2;
  lines.push([p13, a], [p14, b], [a, b]);
  if (ends !== 'arrow') for (const p of [a, b]) lines.push([go(p, d, -tick, -tick), go(p, d, tick, tick)]);
  // Arrows that would touch each other point inwards from outside.
  else for (const [p, s] of [[a, 1], [b, -1]]) { const out = span < h * ARROW * 2.5 ? -s : s, v = { x: d.x * out, y: d.y * out }; fills.push(arrow(p, v, h)); if (out !== s) lines.push([p, go(p, v, h * ARROW * 2)]); }
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z };
  if (isTextPlaced(entity) && dp.p11) return done(h, label(dp.p11, readable(degrees(d))));
  return done(h, label(go(middle, d, 0, h * 0.75), readable(degrees(d))));
}

/** The arc of a dimension as points, fine enough for a sheet. */
export function arcPoints({ center, radius, start, sweep }, step = Math.PI / 90) {
  const n = Math.max(2, Math.ceil(Math.abs(sweep) / step));
  return Array.from({ length: n + 1 }, (_, i) => { const a = start + sweep * i / n; return { x: center.x + radius * Math.cos(a), y: center.y + radius * Math.sin(a), z: center.z ?? 0 }; });
}
/** Every stroke of a drawing as pairs of points: straight ones as they are, arcs in short pieces. */
export function strokes(drawing) {
  const out = [...drawing.lines];
  for (const arc of drawing.arcs) { const p = arcPoints(arc); for (let i = 1; i < p.length; i++) out.push([p[i - 1], p[i]]); }
  return out;
}
