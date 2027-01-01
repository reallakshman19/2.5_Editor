import { DxfEntity } from '../../formats/dxf/model/dxf-entity.js';
import { textWidth } from './text-width.js';
/** Notes and leaders as they are stored. The tools on screen and the macros share it, so that both write the same object. */
const flat = { direction: { x: 1, y: 0, z: 0 }, extrusion: { x: 0, y: 0, z: 1 } };
const made = params => new DxfEntity({ ...params, state: { generated: true, modified: true } });
/** Wide enough for its longest line, so that other programs don't break it, and not narrower than a few letters. */
const room = (text, h) => Math.max(h * 5.5, Math.max(...String(text).split(/\r?\n|\\P/).map(l => (textWidth(l, h) ?? l.length * h) * 1.1)));
export function noteEntity(point, text, height, layerId, styleName = null, attachmentPoint = 1) {
  const clean = String(text || 'NOTE'), h = Number(height), width = room(clean, h);
  return made({ type: 'MTEXT', layerId, geometry: { insertionPoint: { ...point }, ...flat }, attributes: { text: clean, height: h, rotation: 0, attachmentPoint, rectWidth: width, width, ...(styleName ? { styleName } : {}) } });
}
/** The arrow of a leader keeps its proportion to the text. */
export const LEADER_ARROW = 0.75;
export function leaderEntity(tip, landing, text, height, layerId, styleName = null) {
  const right = landing.x >= tip.x, h = Number(height), z = landing.z || 0;
  return {
    leader: made({ type: 'LEADER', layerId, geometry: { vertices: [{ ...tip }, { ...landing }] }, attributes: { arrowSize: h * LEADER_ARROW } }),
    note: noteEntity({ x: landing.x + (right ? h : -h) * 0.18, y: landing.y + h * 0.5, z }, text, h, layerId, styleName, right ? 1 : 3),
  };
}
