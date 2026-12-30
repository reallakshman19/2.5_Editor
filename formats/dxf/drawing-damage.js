/** Tells a drawing from a file that only has its name. A damaged file is never shown as if it were the drawing. */

/** Faults after which nothing of the file was read. The parser gives an empty document for them. */
const STRUCTURE = {
  EOF_MISSING: 'the end of the file is missing', UNTERMINATED_SECTION: 'the file stops in the middle of a section',
  INVALID_GROUP_CODE: 'the file holds text where a DXF code has to be', MISSING_GROUP_VALUE: 'the file stops in the middle of a record',
  NESTED_SECTION: 'a section starts before the one before it has ended', SECTION_NAME_MISSING: 'a section has no name',
  UNEXPECTED_ENDSEC: 'a section ends that never started', DATA_AFTER_EOF: 'there is more data after the end of the drawing',
  ORPHAN_TAG: 'there is data outside the sections', INVALID_BINARY_TAG: 'the file holds an unreadable binary record',
};
export const isStructural = d => d.severity === 'error' && Object.hasOwn(STRUCTURE, d.code);

/** Why this document cannot be opened as a drawing: {code, reason}, or null when it can. */
export function drawingProblem(document) {
  if (!document) return null;
  const size = document.tokenStream?.byteLength ?? 0, records = document.raw.records;
  if (!size) return { code: 'EMPTY', reason: 'the file is empty' };
  // Every DXF starts with a section. Text, a picture or another drawing format with this name has none.
  if (!records.some(r => r.type === 'SECTION')) return { code: 'NOT_A_DRAWING', reason: 'the file is not a DXF drawing' };
  const found = document.diagnostics.filter(isStructural);
  if (!found.length) return null;
  const ends = found.find(d => d.code === 'EOF_MISSING' || d.code === 'UNTERMINATED_SECTION' || d.code === 'MISSING_GROUP_VALUE');
  const first = found.find(d => d.line && !['MISSING_GROUP_VALUE', 'UNTERMINATED_SECTION'].includes(d.code)) || ends || found[0];
  if (first.code === 'UNTERMINATED_SECTION' || first.code === 'MISSING_GROUP_VALUE') return { code: 'EOF_MISSING', reason: STRUCTURE.EOF_MISSING };
  return { code: first.code, reason: STRUCTURE[first.code] + (first.line ? `, at line ${first.line}` : '') };
}

/** What a drawing that opens for viewing only has to say, or ''. */
export function viewingOnlyNotice(document) {
  const fault = document?.diagnostics.find(d => d.severity === 'error');
  if (!fault) return '';
  const line = fault.line ?? document.raw.records[fault.recordOrdinal]?.rawTags[0]?.line;
  return ` · opened for viewing only, because the file has a value that cannot be read${line ? ' at line ' + line : ''}`;
}
