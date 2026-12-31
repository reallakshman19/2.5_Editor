/**
 * How high the text of a dimension is. New dimensions take it from the scale of the drawing: 3.5 mm on an A3 sheet at the
 * smallest usual scale that holds the drawing. The height is stored with the dimension as DXF does it, as a style
 * override (DIMSCALE and DIMTXT), so that it stays as it is when the drawing grows, is saved and is opened again.
 * Dimensions without a stored height keep the look that earlier versions gave them.
 */
import { dimensionStyleFields, dimensionStyleOverrides } from './dimension-measure.js';
import { linearDimension } from './linear-dimension.js';

const PAPER = { width: 380, height: 270, text: 3.5 }, SCALES = [1, 2, 5];
/** The height that earlier versions drew, whatever the drawing: 120 to 220 by the length of the dimension. */
export const earlierHeight = span => Math.max(120, Math.min(span * 0.075, 220));

/** 50 for a drawing that fits A3 at 1:50, 0.5 for one that fits at 2:1. */
export function sheetScale(width, height) {
  const need = Math.max(Math.max(width, height) / PAPER.width, Math.min(width, height) / PAPER.height);
  if (!(need > 0) || !Number.isFinite(need)) return 1;
  const decade = 10 ** Math.floor(Math.log10(need) + 1e-9);
  return decade * ([...SCALES, 10].find(s => s * decade >= need * (1 - 1e-9)) ?? 10);
}

/** The height that a dimension states: its own, its override, or that of the style it names. Null when it states none. */
export function statedTextHeight(entity, document) {
  const own = Number(entity?.attributes?.textHeight);
  if (own > 0) return own;
  const over = dimensionStyleOverrides(entity), named = Boolean(entity?.attributes?.styleName);
  if (!named && !over.has(140)) return null;
  const fields = named ? dimensionStyleFields(document, entity) : over, text = Number(fields.get(140)), scale = Number(fields.get(40)) || 1;
  return text > 0 && scale > 0 ? text * scale : null;
}

/** The height that a dimension is drawn with, also when its picture holds it. */
export function drawnTextHeight(entity, document) {
  const label = document?.getBlock?.(entity.attributes?.blockName)?.entities.find(e => e.type === 'TEXT' || e.type === 'MTEXT');
  if (Number(label?.attributes.height) > 0) return Number(label.attributes.height);
  return statedTextHeight(entity, document) ?? earlierHeight(linearDimension(entity)?.length ?? entity.geometry?.actualMeasurement ?? 0);
}

/**
 * The height for a new dimension through these points. As long as it suits the scale, the newest dimension of the drawing
 * sets it, so that one drawing does not end up with two heights because it grew a little.
 */
export function newTextHeight(document, bounds, points) {
  const all = points.filter(p => Number.isFinite(p?.x) && Number.isFinite(p?.y));
  if (bounds?.size && (bounds.size.x || bounds.size.y)) all.push(bounds.min, bounds.max);
  if (!all.length) return PAPER.text;
  const span = axis => { let lo = Infinity, hi = -Infinity; for (const p of all) { lo = Math.min(lo, p[axis]); hi = Math.max(hi, p[axis]); } return hi - lo; };
  const height = PAPER.text * sheetScale(span('x'), span('y')), entities = document?.entities || [];
  for (let i = entities.length - 1; i >= 0; i--) {
    const e = entities[i]; if (e.type !== 'DIMENSION' || e.state?.deleted || e.space === 'paper') continue;
    // Earlier dimensions vary with their length; 220 is what they share.
    const last = e.attributes?.blockName || statedTextHeight(e, document) !== null ? drawnTextHeight(e, document) : 220;
    return last >= height / 2.5 && last <= height * 2.5 ? last : height;
  }
  return height;
}
