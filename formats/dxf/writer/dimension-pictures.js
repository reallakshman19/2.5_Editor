import { dimensionDrawing } from '../../../geometry/cad/dimension-drawing.js';
import { dimensionEnds, dimensionLabel } from '../../../geometry/cad/dimension-measure.js';
import { statedTextHeight } from '../../../geometry/cad/dimension-size.js';
import { ownDimStyle } from '../../../geometry/cad/drawing-setup.js';

const n = v => { const r = Number(v.toPrecision(16)); return Object.is(r, -0) ? 0 : r; };
const xyz = (p, code, z) => [code, n(p.x), code + 10, n(p.y), code + 20, n(p.z ?? z ?? 0)];
/** Signs that every code page can hold, as DXF spells them. */
export const plainSigns = text => String(text).replace(/[Øø⌀]/g, '%%c').replace(/°/g, '%%d').replace(/±/g, '%%p');

/**
 * Other programs do not work out what a dimension looks like: they show the block that comes with it. These are the
 * records of that block for one dimension, as group codes, or null when it cannot be drawn.
 */
export function pictureRecords(entity, document) {
  const extrusion = entity.geometry?.extrusion; if (extrusion && (extrusion.x || extrusion.y || extrusion.z !== 1)) return null;
  const drawing = dimensionDrawing(entity, statedTextHeight(entity, document), 1, dimensionEnds(document, entity)); if (!drawing) return null;
  const z = entity.geometry.defPoints.p10?.z ?? 0, out = [];
  for (const [a, b] of drawing.lines) out.push(['LINE', 'AcDbLine', ...xyz(a, 10, z), ...xyz(b, 11, z)]);
  for (const { center, radius, start, sweep } of drawing.arcs) {
    const deg = a => n(((a * 180 / Math.PI) % 360 + 360) % 360);
    out.push(['ARC', 'AcDbCircle', ...xyz(center, 10, z), 40, n(radius), 100, 'AcDbArc', 50, deg(start), 51, deg(start + sweep)]);
  }
  for (const [a, b, c] of drawing.fills) out.push(['SOLID', 'AcDbTrace', ...xyz(a, 10, z), ...xyz(b, 11, z), ...xyz(c, 12, z), ...xyz(c, 13, z)]);
  const text = dimensionLabel(entity, document), { label, height } = drawing;
  if (text && label) {
    const across = { LEFT: 0, CENTER: 1, RIGHT: 2 }[label.hAlign], up = label.vAlign === 'MIDDLE' ? 2 : 0, own = ownDimStyle(document, entity.attributes.styleName)?.textStyle;
    out.push(['TEXT', 'AcDbText', ...xyz(label.position, 10, z), 40, n(height), 1, plainSigns(text), 50, n(label.rotation), 7, own || 'STANDARD', ...(across ? [72, across] : []), ...(across || up ? xyz(label.position, 11, z) : []), 100, 'AcDbText', ...(up ? [73, up] : [])]);
  }
  return out;
}
