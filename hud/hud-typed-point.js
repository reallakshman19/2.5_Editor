/**
 * hud/hud-typed-point.js
 * WT-01 SP-11 (E-03): a point typed in the CAD command bar for the HUD route Line tool.
 *   x,y,z      absolute (x,y alone keeps the current elevation)
 *   @dx,dy,dz  relative to the last point (the line anchor; the origin before the first point)
 *   2500       that length towards the mouse, or along the locked direction (after the first point)
 *   X2500      along an axis; R500 and D500 go up and down; @2500<45 at an angle (after the first point)
 * Returns {point} or {error}; null when the text is not a point (so it can go elsewhere).
 */
import {parseDraftCommand} from '../editor/draft-command-parser.js';
const NUM = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[+-]?\\d+)?';
const POINT = new RegExp(`^(@)?\\s*(${NUM})\\s*[, ]\\s*(${NUM})(?:\\s*[, ]\\s*(${NUM}))?$`, 'i');
const LENGTH = new RegExp(`^${NUM}$`, 'i'), ALONG = new RegExp(`^(?:[XYZRD]${NUM}|@${NUM}\\s*<\\s*${NUM})$`, 'i');
/** A length, or a length along an axis or at an angle: a point only when there is one to start from. */
export function isTypedStep(text) { const t = String(text ?? '').trim(); return LENGTH.test(t) || ALONG.test(t); }
const tidy = v => Math.round(v * 1e6) / 1e6 + 0;
const finite = p => Boolean(p) && [p.x, p.y, p.z].every(Number.isFinite);
/** The point that a typed step leads to. `toward` is where the mouse is; `axis` is the locked direction, or null, and `sign` its side when the mouse shows none. */
export function parseTypedStep(text, last, { toward = null, axis = null, sign = 1 } = {}) {
  const t = String(text ?? '').trim();
  if (!isTypedStep(t)) return null;
  if (!finite(last)) return { error: 'Click or type the first point first' };
  if (!LENGTH.test(t)) {
    const parsed = parseDraftCommand(t, last, { axisLock: axis || 'X' });
    return parsed.ok ? { point: { x: tidy(parsed.toPoint.x), y: tidy(parsed.toPoint.y), z: tidy(parsed.toPoint.z) }, relative: true } : { error: 'Type a length, X2500 or @2500<45' };
  }
  const length = Number(t);
  if (!Number.isFinite(length) || !length) return { error: 'Type a length above 0' };
  const d = finite(toward) ? { x: toward.x - last.x, y: toward.y - last.y, z: toward.z - last.z } : { x: 0, y: 0, z: 0 };
  const k = axis?.toLowerCase(), far = Math.hypot(d.x, d.y, d.z);
  // A locked direction keeps the side on which the mouse is.
  const way = k ? { x: 0, y: 0, z: 0, [k]: Math.abs(d[k]) > 1e-6 ? Math.sign(d[k]) : sign < 0 ? -1 : 1 } : far > 1e-6 ? { x: d.x / far, y: d.y / far, z: d.z / far } : { x: 1, y: 0, z: 0 };
  return { point: { x: tidy(last.x + way.x * length), y: tidy(last.y + way.y * length), z: tidy(last.z + way.z * length) }, relative: true };
}
export function isTypedPoint(text) { return POINT.test(String(text ?? '').trim()); }
export function parseTypedPoint(text, last, elevation = 0) {
  const m = String(text ?? '').trim().match(POINT);
  if (!m) return null;
  const [x, y] = [Number(m[2]), Number(m[3])], z = m[4] == null ? null : Number(m[4]);
  if (![x, y, z ?? 0].every(Number.isFinite)) return { error: 'Coordinates must be finite numbers' };
  if (m[1]) {
    const base = last && [last.x, last.y, last.z].every(Number.isFinite) ? last : { x: 0, y: 0, z: Number(elevation) || 0 };
    return { point: { x: base.x + x, y: base.y + y, z: base.z + (z ?? 0) }, relative: true };
  }
  return { point: { x, y, z: z ?? (last && Number.isFinite(last.z) ? last.z : Number(elevation) || 0) }, relative: false };
}
