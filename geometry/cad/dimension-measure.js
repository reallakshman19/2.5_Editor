/**
 * What a DIMENSION measures and the number it shows. The stored text holds "<>" where the measurement goes, as DXF
 * defines it, so that the number follows every change of the drawing. Text without "<>" was typed and stays.
 */
import { nativeTags } from '../../formats/dxf/parser/dxf-source-index.js';
import { nativeMeasurementUnits } from '../../formats/dxf/native-units.js';
import { hasFixedDimensionText, linearDimension } from './linear-dimension.js';
import { dimStyleCodes, ownDimStyle } from './drawing-setup.js';

export const kindOf = entity => (entity?.attributes?.dimType ?? 0) & 7;
const PREFIX = { 3: 'Ø', 4: 'R' };
/** Whether somebody put the text somewhere else by hand. */
export const isTextPlaced = entity => Boolean((entity?.attributes?.dimType ?? 0) & 128);
const turn = a => { const t = a % (2 * Math.PI); return t < 0 ? t + 2 * Math.PI : t; };

/** Corner, radius and sector of an angular dimension: given by its corner (5) or by two lines (2). */
export function angularFrame(entity) {
  const dp = entity?.geometry?.defPoints || {}, kind = kindOf(entity), { p10, p13, p14, p15, p16 } = dp;
  if (![p10, p13, p14, p15].every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y))) return null;
  let center = p15, on = p10, ends = [p13, p14];
  if (kind === 2) {
    if (!p16) return null;
    const ux = p14.x - p13.x, uy = p14.y - p13.y, vx = p10.x - p15.x, vy = p10.y - p15.y, cross = ux * vy - uy * vx;
    if (Math.abs(cross) <= 1e-9 * Math.hypot(ux, uy) * Math.hypot(vx, vy)) return null;
    const t = ((p15.x - p13.x) * vy - (p15.y - p13.y) * vx) / cross;
    center = { x: p13.x + ux * t, y: p13.y + uy * t, z: p13.z ?? 0 }; on = p16; ends = null;
    // Two lines cross in four sectors; the point on the arc says which one is meant.
    const a = turn(Math.atan2(uy, ux)), b = turn(Math.atan2(vy, vx)), at = turn(Math.atan2(on.y - center.y, on.x - center.x));
    const rays = [a, turn(a + Math.PI), b, turn(b + Math.PI)].sort((x, y) => x - y);
    let i = rays.findIndex((r, k) => at >= r && at < (rays[k + 1] ?? 7)); if (i < 0) i = 3;
    const start = rays[i], sweep = turn(rays[(i + 1) % 4] - start), far = ray => {
      let best = 0; const d = { x: Math.cos(ray), y: Math.sin(ray) };
      for (const p of [p13, p14, p15, p10]) { const x = p.x - center.x, y = p.y - center.y, s = x * d.x + y * d.y; if (s > best && Math.abs(x * d.y - y * d.x) < 1e-6 * Math.max(1, s)) best = s; }
      return best;
    };
    return { center, radius: Math.hypot(on.x - center.x, on.y - center.y), start, sweep, first: far(start), second: far(start + sweep) };
  }
  const radius = Math.hypot(on.x - center.x, on.y - center.y), angle = p => Math.atan2(p.y - center.y, p.x - center.x), reach = p => Math.hypot(p.x - center.x, p.y - center.y);
  if (!(radius > 0) || !(reach(ends[0]) > 0) || !(reach(ends[1]) > 0)) return null;
  const a = angle(ends[0]), sweep = turn(angle(ends[1]) - a), at = turn(angle(on) - a);
  if (!(sweep > 1e-9)) return null;
  return at <= sweep ? { center, radius, start: a, sweep, first: reach(ends[0]), second: reach(ends[1]) }
    : { center, radius, start: angle(ends[1]), sweep: 2 * Math.PI - sweep, first: reach(ends[1]), second: reach(ends[0]) };
}

/** Length in drawing units, an angle in radians, or null for a kind that states too little to be measured. */
export function dimensionValue(entity) {
  const kind = kindOf(entity), dp = entity?.geometry?.defPoints || {}, stated = entity?.geometry?.actualMeasurement;
  if (kind <= 1) return linearDimension(entity)?.length ?? stated ?? null;
  if (kind === 2 || kind === 5) return angularFrame(entity)?.sweep ?? stated ?? null;
  // The near point is code 15. Earlier versions of this editor wrote it as 13.
  const near = dp.p15 || (kind === 4 ? dp.p13 : null);
  if ((kind === 3 || kind === 4) && dp.p10 && near) return Math.hypot(near.x - dp.p10.x, near.y - dp.p10.y);
  if (kind === 6 && dp.p10 && dp.p13) return (entity.attributes.dimType & 64) ? dp.p13.x - dp.p10.x : dp.p13.y - dp.p10.y;
  return stated ?? null;
}

/** Per-dimension style overrides are typed code/value pairs in ACAD DSTYLE XDATA. */
export function dimensionStyleOverrides(dimension) {
  const values = new Map(), raw = dimension?.source?.rawTags ?? [];
  const start = raw.findIndex((tag, i) => tag.code === 1000 && String(tag.value).trim() === 'DSTYLE' &&
    raw[i + 1]?.code === 1002 && String(raw[i + 1].value).trim() === '{');
  if (start >= 0) {
    for (let i = start + 2; raw[i]?.code === 1070 && raw[i + 1]?.code >= 1000; i += 2) {
      values.set(Number(raw[i].value), raw[i + 1].value);
    }
  }
  return values;
}

/** The fields of a named style: from the tables of the file, else from the styles of this editor. */
function styleTags(document, wanted) {
  const record = document?.tables?.dimStyles?.getRecord?.(wanted || 'STANDARD');
  if (record) return nativeTags(record.source?.rawTags ?? []).map(t => [t.code, t.value]);
  const own = ownDimStyle(document, wanted);
  return own ? dimStyleCodes(own) : [];
}
export function dimensionStyleFields(document, dimension) {
  const values = new Map([...styleTags(document, dimension.attributes?.styleName), ...dimensionStyleOverrides(dimension)]);
  for (const [code, value] of ownStyleOverrides(document, dimension)) values.set(code, value);
  return values;
}
/** Ticks or arrows at the ends of a dimension line. Without a style of this editor they stay ticks, as ever. */
export const dimensionEnds = (document, dimension) => ownDimStyle(document, dimension?.attributes?.styleName)?.ends ?? 'tick';

const ANGLE_PLACES = 2;
/** What a dimension made here states beyond its style: the factor of another unit, and the scale that gives its text height. */
export function ownStyleOverrides(document, dimension) {
  const { linearFactor, textHeight } = dimension.attributes || {}, out = [];
  if (textHeight > 0) {
    const text = Number(new Map(styleTags(document, dimension.attributes.styleName)).get(140)) || 2.5;
    out.push([40, Number((textHeight / text).toPrecision(12))], [140, text]);
  }
  if (linearFactor > 0) out.push([144, linearFactor]);
  if ([2, 5].includes(kindOf(dimension))) out.push([179, ANGLE_PLACES], [79, 2]); // decimals of an angle, no zeros at its end
  return out;
}

/** The number for a length, by the style of the dimension. */
export function measuredNumber(length, fields) {
  const value = length * (Math.abs(Number(fields.get(144))) || 1);
  const rounding = Number(fields.get(45));
  const measured = rounding > 0 ? Math.round(value / rounding) * rounding : value;
  const precision = fields.has(271) ? Math.max(0, Math.min(8, Number(fields.get(271)) || 0)) : 4;
  let number = measured.toFixed(precision);
  const suppress = Number(fields.get(78)) || 0;
  if ((!fields.has(271) || (suppress & 8)) && number.includes('.')) number = number.replace(/\.?0+$/, '');
  if (suppress & 4) number = number.replace(/^(-?)0\./, '$1.');
  const separator = Number(fields.get(278));
  if (separator > 0 && separator < 65536 && separator !== 46) number = number.replace('.', String.fromCharCode(separator));
  return number;
}

/** An angle in degrees with the decimals of its style. */
function measuredAngle(value, fields) {
  const own = Number(fields.get(179)), places = fields.has(179) && own >= 0 ? Math.min(8, own) : ANGLE_PLACES, zeros = fields.has(79) ? Number(fields.get(79)) & 2 : 2;
  let number = (value * 180 / Math.PI).toFixed(places);
  if (zeros && number.includes('.')) number = number.replace(/\.?0+$/, '');
  const separator = Number(fields.get(278));
  return (separator > 0 && separator < 65536 && separator !== 46 ? number.replace('.', String.fromCharCode(separator)) : number) + '°';
}

export function measuredText(text, length, fields, kind = 0) {
  const angular = kind === 2 || kind === 5, number = angular ? measuredAngle(length, fields) : (PREFIX[kind] || '') + measuredNumber(length, fields), format = text || fields.get(3)?.trim() || '<>';
  return format.includes('<>') ? format.replaceAll('<>', () => number) : number + format;
}

/** What the drawing shows for a dimension: its typed text, or the measurement as it is now. */
export function dimensionLabel(entity, document) {
  const text = String(entity?.attributes?.text ?? '');
  if (text === ' ') return '';
  if (hasFixedDimensionText(text)) return text;
  const value = dimensionValue(entity);
  return Number.isFinite(value) ? measuredText(text, value, dimensionStyleFields(document, entity), kindOf(entity)) : text.replaceAll('<>', '').trim();
}

/** Text and scale factor of a new dimension in the unit that was asked for ('doc', 'mm', 'm', 'in' or none). */
export function followingText(document, requested = 'doc') {
  const source = document ? nativeMeasurementUnits(document) : { unit: 'drawing units', mmPerUnit: null };
  const target = { mm: 1, m: 1000, in: 25.4 }[requested], known = target && source.mmPerUnit != null;
  const unit = requested === '' || requested === 'none' ? '' : known ? requested : source.unit;
  const factor = known ? source.mmPerUnit / target : 1;
  // The factor of another unit is stored under ACAD. A drawing without that name can only hold the number itself.
  const fixed = factor !== 1 && !document?.tables?.appIds?.hasRecord?.('ACAD');
  return { text: unit ? `<> ${unit}` : '<>', factor, fixed };
}

/** The number in a typed text such as "12000", "12000 mm" or "R250", else null. */
const typedNumber = text => { const m = /^\s*[RØ]?\s*(\d+(?:[.,]\d+)?)\s*(?:mm|m|in|drawing units)?\s*$/i.exec(String(text)); return m ? Number(m[1].replace(',', '.')) : null; };

/**
 * Earlier versions of this editor wrote the number of a new dimension as fixed text. Such a dimension states no
 * measured value, no style and no picture, which files of other programs always do. While its text still equals what
 * it measures it follows from its next change on; one that differs by then stays as it is, because it may be typed.
 */
export function adoptOwnDimension(entity) {
  const a = entity?.attributes, text = a?.text;
  if (entity?.type !== 'DIMENSION' || !hasFixedDimensionText(text) || a.styleName || a.blockName || (a.dimType ?? 0) & 32) return false;
  if (entity.geometry?.actualMeasurement != null) return false;
  const value = dimensionValue(entity), own = /^(R?)(\d+(?:\.\d+)?)((?: (?:mm|m|in|drawing units))?)$/.exec(text);
  if (!own || !Number.isFinite(value) || Number(own[2]) !== Number(value.toPrecision(10))) return false;
  a.text = '<>' + own[3];
  return true;
}

/** Typed numbers that no longer say what the dimension measures. */
export function differsFromMeasurement(entity, document) {
  if (entity?.type !== 'DIMENSION' || !hasFixedDimensionText(entity.attributes?.text)) return false;
  const typed = typedNumber(entity.attributes.text), value = dimensionValue(entity);
  if (typed === null || !(value > 0)) return false;
  const shown = value * (Math.abs(Number(dimensionStyleFields(document, entity).get(144))) || 1);
  // A number in another unit is a choice, not a mistake.
  return ![1, 0.001, 1000, 25.4, 1 / 25.4].some(f => Math.abs(typed - shown * f) <= Math.max(0.51 * (Number.isInteger(typed) ? 1 : 0.1), shown * f * 1e-6));
}

/** Keeps the stated value of a dimension true after its points were moved. */
export function refreshMeasurement(entity, scale = 1) {
  const g = entity?.geometry; if (entity?.type !== 'DIMENSION') return;
  if (g.leaderLength > 0) g.leaderLength *= scale;
  if (g.actualMeasurement == null) return;
  const kind = kindOf(entity);
  if (kind !== 3 && kind !== 4 || g.defPoints?.p15 || (kind === 4 && g.defPoints?.p13)) g.actualMeasurement = dimensionValue({ ...entity, geometry: { ...g, actualMeasurement: null } }) ?? g.actualMeasurement * ([2, 5].includes(kind) ? 1 : scale);
  else g.actualMeasurement *= scale;
}

/** A linear dimension keeps its direction in the drawing, so that turning or scaling it does not change what it measures. */
export function turnDimension(entity, turn) {
  if (entity.type !== 'DIMENSION') return;
  if (kindOf(entity) === 6) { // an ordinate always reads along X or along Y of the drawing
    const alongX = entity.attributes.dimType & 64, d = turn(alongX ? { x: 1, y: 0 } : { x: 0, y: 1 });
    if (Math.abs(alongX ? d.x : d.y) < Math.SQRT1_2 - 1e-9) entity.attributes.dimType ^= 64;
    return;
  }
  if (kindOf(entity) !== 0) return;
  const frame = linearDimension(entity), g = entity.geometry;
  if (!frame) return;
  const d = turn({ x: frame.ux, y: frame.uy }), deg = Math.atan2(d.y, d.x) * 180 / Math.PI;
  g.rotation = Math.abs(deg - Math.round(deg)) < 1e-9 ? Math.round(deg) : deg;
}

/** Said when a drawing opens: how many dimensions show a typed number that is not what they measure. */
export function typedNumberNotice(document) {
  const count = (document?.entities || []).filter(entity => !entity.state?.deleted && differsFromMeasurement(entity, document)).length;
  return count ? ` · ${count === 1 ? '1 dimension shows a typed number that differs' : `${count} dimensions show typed numbers that differ`} from the measurement` : '';
}
