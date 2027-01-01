/** Web address of a catalogue source row. The catalogue sits beside this site's own repository, so its
 *  owner is read from the page address; null where the page is not served from there. A table of another repository of
 *  that owner is written as repository@revision:path. */
export function catalogueSourceUrl(revision,source,row,host=globalThis.location?.hostname||''){
 const owner=/^([a-z\d-]+)\.github\.io$/i.exec(host)?.[1],other=/^([\w.-]+)@([0-9a-f]+):(.+)$/.exec(source||'');
 return owner?`https://github.com/${owner}/${other?`${other[1]}/blob/${other[2]}/${other[3]}`:`PipeComponentData/blob/${revision}/${source}`}#L${row}`:null;
}
