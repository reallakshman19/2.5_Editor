import { DxfEntity } from '../../formats/dxf/model/dxf-entity.js';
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

/** The length of a tick for a text height of 1. */
export const TICK = 0.68;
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

export function radiusDimensionLayout(curve, p3, { textHeight = 220, format }) {
  const c = curve.geometry.center;
  const r = curve.geometry.radius;
  let dx = p3.x - c.x, dy = p3.y - c.y;
  let d = Math.hypot(dx, dy);
  if (d < 1e-4) { dx = 1; dy = 0; d = 1; }
  const ux = dx / d, uy = dy / d;
  const pEdge = { x: c.x + r * ux, y: c.y + r * uy, z: c.z ?? 0 };
  const outLen = Math.max(r * 1.45, d);
  const pOut = { x: c.x + outLen * ux, y: c.y + outLen * uy, z: c.z ?? 0 };
  const h = heightOf(textHeight, [{ x: c.x - r, y: c.y - r }, { x: c.x + r, y: c.y + r }, pOut]);
  return { center: c, r, pEdge, pOut, h, text: `R${format(r)}` };
}

const dimension = (layerId, geometry, attributes) => new DxfEntity({ type: 'DIMENSION', layerId, geometry, attributes, state: { generated: true, modified: true } });
/** The number is not stored: "<>" stands for the measurement, which the drawing shows as it is at that moment. */
const following = (shown, { text = '<>', factor = 1, fixed = false } = {}) => (fixed ? { text: shown } : { text, ...(factor !== 1 ? { linearFactor: factor } : {}) });
export const linearDimensionEntity = (mode, p1, p2, g, layerId, follow) => dimension(layerId, {
  defPoints: { p10: g.ext2, p11: g.midDim, p13: p1, p14: p2 }, actualMeasurement: g.value, ...(mode === 'DIM_LINEAR' ? { rotation: g.rotDeg } : {}),
}, { dimType: mode === 'DIM_ALIGNED' ? 1 : 0, textHeight: g.h, ...following(g.text, follow) });
export const radiusDimensionEntity = (g, layerId, follow) => dimension(layerId, { defPoints: { p10: g.center, p11: g.pOut, p13: g.pEdge, p14: g.pOut }, actualMeasurement: g.r }, { dimType: 4, textHeight: g.h, ...following(g.text, follow) });
