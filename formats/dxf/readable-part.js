/** Gets the readable part out of a drawing that ends too early. */
import { DxfDocumentParser } from './parser/dxf-document-parser.js';
import { drawingProblem, isStructural } from './drawing-damage.js';

/** Whole records from the start, without a block, table or polyline that has lost its end: {keep, open} or null. */
function wholeRecords(records, last) {
  let section = null, group = null, keep = 0;
  for (const r of records.slice(0, last)) {
    if (r.type === 'SECTION') section = String(r.rawTags[1]?.value ?? '').trim().toUpperCase();
    else if (r.type === 'ENDSEC') section = null;
    else if (group) { if (r.type === group) group = null; } else if (r.type === 'TABLE') group = 'ENDTAB';
    else if (r.type === 'BLOCK') group = 'ENDBLK';
    else if (r.type === 'POLYLINE' || (r.type === 'INSERT' && r.rawTags.some(t => t.code === 66 && Number(t.value) === 1))) group = 'SEQEND';
    if (!group) keep = r.ordinal + 1;
  }
  return { keep, section };
}

/**
 * The part of a damaged text DXF that is whole, as a drawing of its own: {bytes, objects}. Null when no object of the
 * drawing itself can be read. Nothing is guessed: a record that is not complete is left out.
 */
export function readablePart(document) {
  const stream = document?.tokenStream, records = document?.raw.records || [];
  if (!stream || stream.binary || !records.length) return null;
  const line = Math.min(...document.diagnostics.filter(d => isStructural(d) && d.line).map(d => d.line), Infinity);
  // A record is whole when the next one has started. The last one of a file without an end may have lost a part.
  let last = records.length - 1;
  while (last > 0 && records[last].rawTags[0].line >= line) last--;
  const { keep } = wholeRecords(records, last), kept = records.slice(0, keep), { section } = wholeRecords(kept, keep);
  const newline = stream.newline === '\r\n' || stream.newline === '\r' ? stream.newline : '\n';
  if (!kept.length) return null;
  const head = stream.byteSlice(0, kept.at(-1).span.end), closing = new TextEncoder().encode([...(section ? ['  0', 'ENDSEC'] : []), ...(kept.at(-1).type === 'EOF' ? [] : ['  0', 'EOF']), ''].join(newline));
  const bytes = new Uint8Array(head.length + closing.length); bytes.set(head); bytes.set(closing, head.length);
  const copy = DxfDocumentParser.parse(bytes);
  return drawingProblem(copy) || copy.readOnly || !copy.entities.length ? null : { bytes, objects: copy.entities.length };
}
