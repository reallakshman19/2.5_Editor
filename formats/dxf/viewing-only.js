/** What a drawing that opens for viewing only has to say, or ''. */
export function viewingOnlyNotice(document) {
  const fault = document?.diagnostics.find(d => d.severity === 'error');
  if (!fault) return '';
  const line = fault.line ?? document.raw.records[fault.recordOrdinal]?.rawTags[0]?.line;
  return ` · opened for viewing only, because the file has a value that cannot be read${line ? ' at line ' + line : ''}`;
}
