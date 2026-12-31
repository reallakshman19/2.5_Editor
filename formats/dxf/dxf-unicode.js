/** Characters that a file names by number, as in \U+2264, are read as what they stand for. */
export const readDxfText = value => /\\U\+/i.test(value) ? value.replace(/\\U\+([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))) : value;
