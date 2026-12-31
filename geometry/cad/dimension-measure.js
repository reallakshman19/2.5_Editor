/**
 * What a DIMENSION measures and the number it shows. The stored text holds "<>" where the measurement goes, as DXF
 * defines it, so that the number follows every change of the drawing. Text without "<>" was typed and stays.
 */
import { nativeTags } from '../../formats/dxf/parser/dxf-source-index.js';
import { nativeMeasurementUnits } from '../../formats/dxf/native-units.js';
import { hasFixedDimensionText, linearDimension } from './linear-dimension.js';

const kindOf = entity => (entity?.attributes?.dimType ?? 0) & 7;
const PREFIX = { 3: 'Ø', 4: 'R' };

/** Length in drawing units, or null for a kind that this editor cannot measure and that states no value. */
export function dimensionValue(entity) {
  const kind = kindOf(entity), dp = entity?.geometry?.defPoints || {}, stated = entity?.geometry?.actualMeasurement;
  if (kind <= 1) return linearDimension(entity)?.length ?? stated ?? null;
  if (kind === 4 && dp.p10 && dp.p13) return Math.hypot(dp.p13.x - dp.p10.x, dp.p13.y - dp.p10.y);
  return kind === 3 || kind === 4 ? stated ?? null : null;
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

export function dimensionStyleFields(document, dimension) {
  const name = dimension.attributes?.styleName || 'STANDARD';
  const tags = document?.tables?.dimStyles?.getRecord?.(name)?.source?.rawTags ?? [];
  const values = new Map([...nativeTags(tags).map(t => [t.code, t.value]), ...dimensionStyleOverrides(dimension)]);
  for (const [code, value] of ownStyleOverrides(document, dimension)) values.set(code, value);
  return values;
}

/** What a dimension made here states beyond its style: the factor of another unit, and the scale that gives its text height. */
export function ownStyleOverrides(document, dimension) {
  const { linearFactor, textHeight } = dimension.attributes || {}, out = [];
  if (textHeight > 0) {
    const tags = document?.tables?.dimStyles?.getRecord?.(dimension.attributes.styleName || 'STANDARD')?.source?.rawTags ?? [];
    const text = Number(nativeTags(tags).find(t => t.code === 140)?.value) || 2.5;
    out.push([40, Number((textHeight / text).toPrecision(12))], [140, text]);
  }
  if (linearFactor > 0) out.push([144, linearFactor]);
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

export function measuredText(text, length, fields, kind = 0) {
  const number = (PREFIX[kind] || '') + measuredNumber(length, fields), format = text || fields.get(3)?.trim() || '<>';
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
  const g = entity?.geometry; if (entity?.type !== 'DIMENSION' || g?.actualMeasurement == null) return;
  const kind = kindOf(entity);
  if (kind <= 1 || (kind === 4 && g.defPoints?.p13)) g.actualMeasurement = dimensionValue({ ...entity, geometry: { ...g, actualMeasurement: null } }) ?? g.actualMeasurement * scale;
  else if (kind === 3 || kind === 4) g.actualMeasurement *= scale;
}

/** A linear dimension keeps its direction in the drawing, so that turning or scaling it does not change what it measures. */
export function turnDimension(entity, turn) {
  if (entity.type !== 'DIMENSION' || kindOf(entity) !== 0) return;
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
