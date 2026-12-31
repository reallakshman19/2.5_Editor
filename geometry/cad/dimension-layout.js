import { DxfEntity } from '../../formats/dxf/model/dxf-entity.js';
import { TICK, dimensionDrawing, roughWidth } from './dimension-drawing.js';
import { angularFrame } from './dimension-measure.js';
/**
 * geometry/cad/dimension-layout.js
 *
 * Where the lines, ticks and text of a dimension go, and the native DIMENSION that is stored. The tools on screen and
 * the macros share it, so that both write the same object.
 */
const extendBeyond = (origin, target, over) => {
  const dx = target.x - origin.x, dy = target.y - origin.y, d = Math.hypot(dx, dy);
  return d < 1e-6 ? { ...target } : { x: target.x + (dx / d) * over, y: target.y + (dy / d) * over, z: target.z ?? 0 };
};

/** The height is given, or found from the points that the dimension spans. */
const heightOf = (height, points) => typeof height === 'function' ? height(points) : height;

export function linearDimensionLayout(mode, p1, p2, p3, { textHeight = 220, format }) {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const z = p1.z ?? 0;
  if(Math.hypot(dx,dy)<1e-4)return null;
  let ext1, ext2, value, rotDeg;

  if (mode === 'DIM_LINEAR') {
    const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    const forceVert = Math.abs(dx) < 1e-3;
    const forceHoriz = Math.abs(dy) < 1e-3;
    const useHoriz = !forceVert && (forceHoriz || Math.abs(p3.y - mid.y) >= Math.abs(p3.x - mid.x));
    if (useHoriz) {
      ext1 = { x: p1.x, y: p3.y, z };
      ext2 = { x: p2.x, y: p3.y, z };
      value = Math.abs(dx);
      rotDeg = 0;
    } else {
      ext1 = { x: p3.x, y: p1.y, z };
      ext2 = { x: p3.x, y: p2.y, z };
      value = Math.abs(dy);
      rotDeg = 90;
    }
  } else {
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) return null;
    const ux = dx / len, uy = dy / len;
    const nx = -uy, ny = ux;
    const offset = (p3.x - p1.x) * nx + (p3.y - p1.y) * ny;
    ext1 = { x: p1.x + offset * nx, y: p1.y + offset * ny, z };
    ext2 = { x: p2.x + offset * nx, y: p2.y + offset * ny, z };
    value = len;
    rotDeg = (Math.atan2(uy, ux) * 180) / Math.PI;
    if (rotDeg > 90 || rotDeg <= -90) rotDeg = ((rotDeg + 180) % 360 + 360) % 360;
  }

  // Lines and ticks keep their proportion to the text.
  const h = heightOf(textHeight, [p1, p2, p3]), over = h * 0.73, tick = h * TICK;

  const extEnd1 = extendBeyond(p1, ext1, over);
  const extEnd2 = extendBeyond(p2, ext2, over);
  const midDim = { x: (ext1.x + ext2.x) / 2, y: (ext1.y + ext2.y) / 2, z };
  const dimDir = { x: ext2.x - ext1.x, y: ext2.y - ext1.y };
  const dLen = Math.hypot(dimDir.x, dimDir.y) || 1;
  const ux = dimDir.x / dLen, uy = dimDir.y / dLen;
  const nx = -uy, ny = ux;
  const textPos = { x: midDim.x + nx * (h * 0.75), y: midDim.y + ny * (h * 0.75), z };

  const tA1 = { x: ext1.x - (ux + nx) * tick * 0.5, y: ext1.y - (uy + ny) * tick * 0.5, z };
  const tA2 = { x: ext1.x + (ux + nx) * tick * 0.5, y: ext1.y + (uy + ny) * tick * 0.5, z };
  const tB1 = { x: ext2.x - (ux + nx) * tick * 0.5, y: ext2.y - (uy + ny) * tick * 0.5, z };
  const tB2 = { x: ext2.x + (ux + nx) * tick * 0.5, y: ext2.y + (uy + ny) * tick * 0.5, z };

  return { p1, p2, ext1, ext2, extEnd1, extEnd2, midDim, textPos, tA1, tA2, tB1, tB2, value, h, rotDeg, text: format(value) };
}

/** A radius, or with `across` a diameter: from the centre or the far side through the near point to the text. */
export function radiusDimensionLayout(curve, p3, { textHeight = 220, format, across = false }) {
  const c = curve.geometry.center;
  const r = curve.geometry.radius;
  let dx = p3.x - c.x, dy = p3.y - c.y;
  let d = Math.hypot(dx, dy);
  if (d < 1e-4) { dx = 1; dy = 0; d = 1; }
  const ux = dx / d, uy = dy / d, z = c.z ?? 0;
  const pEdge = { x: c.x + r * ux, y: c.y + r * uy, z };
  const pFar = { x: c.x - r * ux, y: c.y - r * uy, z };
  const outLen = Math.max(r * 1.45, d);
  const pOut = { x: c.x + outLen * ux, y: c.y + outLen * uy, z };
  const h = heightOf(textHeight, [{ x: c.x - r, y: c.y - r }, { x: c.x + r, y: c.y + r }, pOut]);
  return { center: c, r, pEdge, pFar, pOut, h, across, value: across ? 2 * r : r, text: (across ? 'Ø' : 'R') + format(across ? 2 * r : r) };
}

/** The corner of two lines, and their ends in the sector where the arc is to stand. Null for lines that never meet. */
export function anglePoints(lineA, lineB, at) {
  const [a, b] = [lineA, lineB].map(l => l.geometry), ux = a.end.x - a.start.x, uy = a.end.y - a.start.y, vx = b.end.x - b.start.x, vy = b.end.y - b.start.y;
  const cross = ux * vy - uy * vx;
  if (!(Math.abs(cross) > 1e-9 * Math.hypot(ux, uy) * Math.hypot(vx, vy))) return null;
  const t = ((b.start.x - a.start.x) * vy - (b.start.y - a.start.y) * vx) / cross, z = a.start.z ?? 0;
  const corner = { x: a.start.x + ux * t, y: a.start.y + uy * t, z };
  // The sector that holds the point: both coordinates along the lines say on which side of each it lies.
  const px = at.x - corner.x, py = at.y - corner.y, s = (px * vy - py * vx) / cross, q = (ux * py - uy * px) / cross;
  const end = (g, dx, dy, sign) => {
    const along = p => ((p.x - corner.x) * dx + (p.y - corner.y) * dy) * sign, far = along(g.start) > along(g.end) ? g.start : g.end;
    // A line that ends before the corner is taken further through it.
    return along(far) > 1e-9 ? { x: far.x, y: far.y, z } : { x: corner.x + dx * sign, y: corner.y + dy * sign, z };
  };
  return { corner, p1: end(a, ux, uy, s < 0 ? -1 : 1), p2: end(b, vx, vy, q < 0 ? -1 : 1) };
}

const dimension = (layerId, geometry, attributes) => new DxfEntity({ type: 'DIMENSION', layerId, geometry, attributes, state: { generated: true, modified: true } });
/** The number is not stored: "<>" stands for the measurement, which the drawing shows as it is at that moment. */
const following = (shown, { text = '<>', factor = 1, fixed = false, styleName } = {}) => ({ ...(fixed ? { text: shown } : { text, ...(factor !== 1 ? { linearFactor: factor } : {}) }), ...(styleName ? { styleName } : {}) });
export const linearDimensionEntity = (mode, p1, p2, g, layerId, follow) => dimension(layerId, {
  defPoints: { p10: g.ext2, p11: g.midDim, p13: p1, p14: p2 }, actualMeasurement: g.value, ...(mode === 'DIM_LINEAR' ? { rotation: g.rotDeg } : {}),
}, { dimType: mode === 'DIM_ALIGNED' ? 1 : 0, textHeight: g.h, ...following(g.text, follow) });
export const radiusDimensionEntity = (g, layerId, follow) => stated(dimension(layerId, {
  defPoints: { p10: { ...(g.across ? g.pFar : g.center) }, p15: g.pEdge }, actualMeasurement: g.value, leaderLength: Math.hypot(g.pOut.x - g.pEdge.x, g.pOut.y - g.pEdge.y),
}, { dimType: g.across ? 3 : 4, textHeight: g.h, ...following(g.text, follow) }), g.text);
/** The middle of the text is part of the record, so that another program finds it. */
function stated(entity, text) {
  const drawn = dimensionDrawing(entity, entity.attributes.textHeight); if (!drawn) return null;
  const { position: p, hAlign } = drawn.label, side = hAlign === 'LEFT' ? 0.5 : hAlign === 'RIGHT' ? -0.5 : 0, w = roughWidth(text, drawn.height) * side, a = drawn.label.rotation * Math.PI / 180;
  entity.geometry.defPoints.p11 = { x: p.x + w * Math.cos(a), y: p.y + w * Math.sin(a), z: p.z ?? 0 };
  return entity;
}
/** An angle at a corner. The arc goes through `at`, on its side of the corner. */
export function angularDimensionEntity(corner, p1, p2, at, layerId, { textHeight = 220, follow }) {
  const z = corner.z ?? 0, h = heightOf(textHeight, [corner, p1, p2, at]);
  const e = dimension(layerId, { defPoints: { p10: { ...at, z }, p13: { ...p1, z }, p14: { ...p2, z }, p15: { ...corner, z } } }, { dimType: 5, textHeight: h, ...following('', { styleName: follow?.styleName }) });
  const sweep = angularFrame(e)?.sweep; if (!(sweep > 0)) return null;
  e.geometry.actualMeasurement = sweep;
  return stated(e, '000.00°');
}
/** The distance of a point from a zero point, along X when the text stands above or below the point, else along Y. */
export function ordinateDimensionEntity(zero, point, end, layerId, { textHeight = 220, follow, axis = null, format = String }) {
  const z = point.z ?? 0, dx = end.x - point.x, dy = end.y - point.y;
  if (!(Math.hypot(dx, dy) > 1e-6)) return null;
  const alongX = axis ? axis === 'X' : Math.abs(dy) >= Math.abs(dx), h = heightOf(textHeight, [point, end]), value = alongX ? point.x - zero.x : point.y - zero.y;
  const e = dimension(layerId, { defPoints: { p10: { ...zero, z }, p13: { ...point, z }, p14: { ...end, z } }, actualMeasurement: value }, { dimType: alongX ? 6 | 64 : 6, textHeight: h, ...following(format(value), follow) });
  return stated(e, format(value));
}
