/**
 * What this editor adds to a finished DXF so that other CAD programs show the same drawing: the picture of each dimension,
 * the lines of each hatch, the styles, and the sheets as real layouts with viewports and title block. The additions are inserted into the bytes of
 * the file, and a comment at its end says where. undressDrawing takes them out again byte for byte, so the editor always
 * works on the drawing itself. When another program has written the file anew, the comment is gone and all of it is
 * ordinary content of that file.
 */
import { DxfTokenStream } from '../parser/dxf-token-stream.js';
import { encodeNativeTagBlock, encodeNativeValue } from './dxf-native-encoding.js';
import { escapeDxfText } from './dxf-encoding.js';
import { composeBytes } from './dxf-field-overlays.js';
import { cleanSetup, dimStyleCodes, dimStyles, ownDimStyle, ownTextStyle, textStyles } from '../../../geometry/cad/drawing-setup.js';
import { layoutTags } from '../blank-drawing.js';
import { pictureRecords, plainSigns } from './dimension-pictures.js';
import { hatchLineFamily, hatchSpacing } from '../../../core/geometry/cad-primitive-generators.js';
import { sampleHatchBoundary } from '../../../geometry/cad/native-hatch.js';
import { fitFactor } from '../../../geometry/cad/text-width.js';
import { fieldValues, paperName, sheetSize, titleBlockOf, unitMm, viewCaption } from '../../../geometry/cad/sheet.js';

const MARK = '2D-DRAW-EXTRAS', CHUNK = 240, ascii = new TextEncoder(), latin = new TextDecoder('latin1');
let table;
export function crc32(bytes) {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  let c = ~0; for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 255] ^ (c >>> 8); return ~c >>> 0;
}
const toBase64 = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
const fromBase64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/** Dimensions that are to get a picture, and hatches that are to get their lines: what was drawn or changed here, and what had one of ours when the file was opened. */
function unpictured(document) {
  const ours = new Set(document.ownPictures || []), out = new Map();
  for (const list of [document.entities, ...document.blockRecords.map(b => b.entities)]) for (const e of list) {
    if (!['DIMENSION', 'HATCH'].includes(e.type) || e.state?.deleted || !e.handle || e.type === 'HATCH' && e.attributes.isSolid) continue;
    if (e.type === 'DIMENSION' && e.attributes.blockName && document.getBlock(e.attributes.blockName)) continue;
    if (!e.source?.span || e.state?.modified || ours.has(e.handle)) out.set(e.handle.toUpperCase(), e);
  }
  return out;
}

/**
 * @param {Uint8Array} bytes the drawing as the writer made it
 * @param {object} options `sheets` false leaves the layouts out, `comment` false writes no note for a later undress
 */
export function dressDrawing(bytes, document, { sheets = true, comment = true } = {}) {
  const setup = cleanSetup(document.setup), dimensions = unpictured(document), pages = sheets ? setup?.sheets || [] : [];
  const usedDim = new Set(), usedText = new Set(), use = (list, name) => { if (name) list.add(name); };
  for (const list of [document.entities, ...document.blockRecords.map(b => b.entities)]) for (const e of list) {
    if (e.state?.deleted || !e.attributes?.styleName) continue;
    if (e.type === 'DIMENSION') use(usedDim, ownDimStyle(document, e.attributes.styleName)?.name); else use(usedText, ownTextStyle(document, e.attributes.styleName)?.name);
  }
  // A drawing with sheets or with styles of its own carries all of its styles, so that they can be picked in the other program too.
  if (setup) for (const s of dimStyles(document)) use(usedDim, ownDimStyle(document, s.name)?.name);
  if (setup || pages.length) for (const s of textStyles(document)) use(usedText, ownTextStyle(document, s.name)?.name);
  for (const s of usedDim) use(usedText, ownTextStyle(document, ownDimStyle(document, s).textStyle)?.name);
  if (!dimensions.size && !usedDim.size && !usedText.size && !setup) return bytes;

  const stream = new DxfTokenStream(bytes), file = survey(stream), patches = [], nl = stream.newline === 'mixed' || !stream.newline ? '\n' : stream.newline;
  const version = Number(String(stream.acadVersion || 'AC1009').replace('AC', '')), modern = version >= 1012;
  let next = Math.max(file.seed, file.highest + 1);
  const first = next, handle = () => (next++).toString(16).toUpperCase();
  const value = v => typeof v === 'number' ? String(Object.is(v, -0) ? 0 : v) : escapeDxfText(v, stream.encoding);
  const encode = tags => { let s = ''; for (let i = 0; i < tags.length; i += 2) s += tags[i] + nl + value(tags[i + 1]) + nl; return encodeNativeTagBlock(s, stream); };
  const insert = (at, tags) => patches.push({ start: at, end: at, bytes: encode(tags) }), set = (token, v) => patches.push({ start: token.valueStart, end: token.valueEnd, bytes: encodeNativeValue(token.code, v, stream) });
  const id = h => modern || file.handles ? [5, h] : [], owner = h => modern && h ? [330, h] : [], sub = name => modern ? [100, name] : [];
  const added = { STYLE: [], DIMSTYLE: [], BLOCK_RECORD: [], LAYER: [] }, blocks = [], objects = [], tableOwner = {};
  const tableHandle = name => tableOwner[name] ??= file.tables[name]?.handle || (file.tables[name] ? '0' : handle());

  // Styles.
  const styleHandles = {};
  for (const s of textStyles(document)) if (usedText.has(s.name) && !file.names.STYLE?.has(s.name.toUpperCase())) {
    const h = styleHandles[s.name.toUpperCase()] = handle();
    added.STYLE.push([0, 'STYLE', ...id(h), ...owner(tableHandle('STYLE')), ...sub('AcDbSymbolTableRecord'), ...sub('AcDbTextStyleTableRecord'), 2, s.name, 70, 0, 40, 0, 41, s.width, 50, 0, 71, 0, 42, s.height, 3, fontFile(s.font), 4, '']);
  }
  for (const s of dimStyles(document)) if (usedDim.has(s.name) && !file.names.DIMSTYLE?.has(s.name.toUpperCase())) {
    const h = handle(), text = styleHandles[s.textStyle.toUpperCase()] ?? file.names.STYLE?.get(s.textStyle.toUpperCase());
    added.DIMSTYLE.push([0, 'DIMSTYLE', ...(modern ? [105, h] : id(h)), ...owner(tableHandle('DIMSTYLE')), ...sub('AcDbSymbolTableRecord'), ...sub('AcDbDimStyleTableRecord'), 2, s.name, 70, 0,
      ...dimStyleCodes(s).filter(([code]) => modern || code < 179 && code !== 79).flat(), ...(modern && text ? [340, text] : [])]);
  }

  // A block for each picture, and its name in the dimension.
  const pictured = []; let serial = 0;
  for (const place of file.dimensions) {
    const e = dimensions.get(place.handle); if (!e || (place.block && place.block.value.trim())) continue;
    const records = pictureRecords(e, document); if (!records?.length) continue;
    do serial++; while (file.names.BLOCK.has('*D' + serial));
    const name = '*D' + serial, record = modern ? handle() : null; pictured.push(place.handle);
    if (modern) added.BLOCK_RECORD.push([0, 'BLOCK_RECORD', 5, record, 330, tableHandle('BLOCK_RECORD'), 100, 'AcDbSymbolTableRecord', 100, 'AcDbBlockTableRecord', 2, name, 340, '0']);
    blocks.push(...block(name, 1, record, records.map(([type, subclass, ...rest]) => [0, type, ...id(handle()), ...owner(record), ...sub('AcDbEntity'), 8, '0', 62, 0, ...sub(subclass), ...(modern ? rest : withoutMarkers(rest))])));
    if (place.block) set(place.block, name); else insert(place.at, [2, name]);
    if (place.flags) { const flags = Number(place.flags.value) || 0; if (!(flags & 32)) set(place.flags, flags | 32); } else insert(place.at, [70, 32]);
  }
  // Other programs draw a hatch from the lines that the file describes, not from the name of the pattern.
  for (const place of file.hatches) {
    const e = dimensions.get(place.handle), family = e && Number(place.count.value) === 0 && hatchLines(e); if (!family) continue;
    pictured.push(place.handle); set(place.count, 1);
    insert(place.at, [53, e.attributes.angle ?? 45, 43, family.first.x, 44, family.first.y, 45, family.nx * family.spacing, 46, family.ny * family.spacing, 79, 0]);
  }
  function block(name, flags, record, entities, layout = false) {
    const paper = layout && modern ? [67, 1] : [];
    return [0, 'BLOCK', ...id(handle()), ...owner(record), ...sub('AcDbEntity'), ...paper, 8, '0', ...sub('AcDbBlockBegin'), 2, name, 70, flags, 10, 0, 20, 0, 30, 0, 3, name, ...(modern ? [1, ''] : []), ...entities.flat(),
      0, 'ENDBLK', ...id(handle()), ...owner(record), ...sub('AcDbEntity'), ...paper, 8, '0', ...sub('AcDbBlockEnd')];
  }

  if (pages.length && modern) layouts();
  function layouts() {
    const mm = unitMm(document), frameLayer = 'SHEET_VIEWS', record = () => handle(), recordRow = (h, name, layout) => added.BLOCK_RECORD.push([0, 'BLOCK_RECORD', 5, h, 330, tableHandle('BLOCK_RECORD'), 100, 'AcDbSymbolTableRecord', 100, 'AcDbBlockTableRecord', 2, name, 340, layout]);
    if (!file.names.LAYER?.has(frameLayer)) added.LAYER.push([0, 'LAYER', 5, handle(), 330, tableHandle('LAYER'), 100, 'AcDbSymbolTableRecord', 100, 'AcDbLayerTableRecord', 2, frameLayer, 70, 0, 62, 8, 6, 'CONTINUOUS', 290, 0]);
    // The dictionary of layouts, made where the file has none.
    const entries = []; let dictionary = file.layoutDictionary, names = new Set(file.layoutNames.map(n => n.toUpperCase())), order = file.layoutNames.length;
    if (!dictionary) {
      const h = handle(), rows = [], add = (name, blockName, model) => { const b = file.names.BLOCK_RECORD?.get(blockName); if (!b) return; const l = handle(); rows.push([name, l]); objects.push(...layoutTags({ handle: l, owner: h, blockRecord: b, name, order: rows.length - 1, model })); names.add(name.toUpperCase()); };
      add('Model', '*MODEL_SPACE', true); add('Layout1', '*PAPER_SPACE', false); order = rows.length;
      dictionary = { handle: h, rows };
    }
    const styles = { text: ownTextStyle(document, 'Text 3.5 mm') || [...usedText].map(n => ownTextStyle(document, n)).find(Boolean) }, style = styles.text && !file.names.STYLE?.has(styles.text.name.toUpperCase()) ? styles.text.name : file.names.STYLE?.has('STANDARD') ? 'STANDARD' : null;
    const titles = new Map(); let space = 0;
    pages.forEach((sheet, index) => {
      const { w, h } = sheetSize(sheet), title = titleBlockOf(setup, sheet), values = fieldValues(setup, sheet), rec = record(), layout = handle(), entity = (type, subclass, layer, ...rest) => [0, type, 5, handle(), 330, rec, 100, 'AcDbEntity', 67, 1, 8, layer, 100, subclass, ...rest];
      do space++; while (file.names.BLOCK.has('*PAPER_SPACE' + space));
      let name = sheet.name.replace(/[<>/\\":;?*|,=`]/g, '-').slice(0, 60) || 'Sheet', n = 2; const base = name; while (names.has(name.toUpperCase())) name = `${base} (${n++})`; names.add(name.toUpperCase());
      const rows = [], port = (number, x, y, vw, vh, cx, cy, height, twist, flags, layer) => rows.push(entity('VIEWPORT', 'AcDbViewport', layer, 10, x + vw / 2, 20, y + vh / 2, 30, 0, 40, vw, 41, vh, 68, number, 69, number,
        12, cx, 22, cy, 13, 0, 23, 0, 14, 10, 24, 10, 15, 10, 25, 10, 16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0, 42, 50, 43, 0, 44, 0, 45, height, 50, 0, 51, twist, 72, 1000, 90, flags, 281, 0, 71, 1, 74, 0, 110, 0, 120, 0, 130, 0, 111, 1, 121, 0, 131, 0, 112, 0, 122, 1, 132, 0, 79, 0, 146, 0));
      port(1, 0, 0, w, h, w / 2, h / 2, h, 0, 32864, '0');
      sheet.views.forEach((v, i) => {
        const a = (v.turn || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
        port(i + 2, v.x, v.y, v.w, v.h, v.cx * c - v.cy * s, v.cx * s + v.cy * c, v.h * v.scale / mm, v.turn || 0, 32864 | 16384, frameLayer);
        const caption = viewCaption(sheet, v); if (caption) rows.push(entity('TEXT', 'AcDbText', '0', ...words({ ...caption, align: 'CENTER' }, caption.text, style), 100, 'AcDbText'));
      });
      // One block per title block, filled in per sheet.
      const key = JSON.stringify([title.w, title.h, title.name]);
      if (!titles.has(key)) {
        let blockName = `TITLE_${sheet.size}${sheet.portrait ? '_P' : ''}`, k = 2; const stem = blockName; while (file.names.BLOCK.has(blockName.toUpperCase()) || [...titles.values()].includes(blockName)) blockName = `${stem}_${k++}`;
        titles.set(key, blockName); const br = record(); recordRow(br, blockName, '0');
        const inner = (type, subclass, ...rest) => [0, type, 5, handle(), 330, br, 100, 'AcDbEntity', 8, '0', ...rest.splice(0, rest.indexOf('|')), 100, subclass, ...rest.slice(1)];
        blocks.push(...block(blockName, title.fields.length ? 2 : 0, br, [
          ...title.lines.map(([x1, y1, x2, y2, weight]) => inner('LINE', 'AcDbLine', 370, weightCode(weight), '|', 10, x1, 20, y1, 30, 0, 11, x2, 21, y2, 31, 0)),
          ...title.texts.map(t => inner('TEXT', 'AcDbText', '|', ...words(t, t.text, style), 100, 'AcDbText')),
          ...title.fields.map(f => inner('ATTDEF', 'AcDbText', '|', ...words(f, '', style), 100, 'AcDbAttributeDefinition', 3, f.prompt || f.tag, 2, f.tag, 70, 0)),
        ]));
      }
      const ins = entity('INSERT', 'AcDbBlockReference', '0', ...(title.fields.length ? [66, 1] : []), 2, titles.get(key), 10, 0, 20, 0, 30, 0), insHandle = ins[3];
      rows.push(ins);
      if (title.fields.length) {
        for (const f of title.fields) rows.push([0, 'ATTRIB', 5, handle(), 330, insHandle, 100, 'AcDbEntity', 67, 1, 8, '0', 100, 'AcDbText', ...words(f, values[f.tag] || '', style, true), 100, 'AcDbAttribute', 2, f.tag, 70, 0]);
        rows.push([0, 'SEQEND', 5, handle(), 330, insHandle, 100, 'AcDbEntity', 67, 1, 8, '0']);
      }
      recordRow(rec, '*Paper_Space' + space, layout);
      blocks.push(...block('*Paper_Space' + space, 0, rec, rows, true));
      objects.push(...layoutTags({ handle: layout, owner: dictionary.handle, blockRecord: rec, name, order: order + index, page: { width: w, height: h, paper: paperName(sheet) } }));
      entries.push([name, layout]);
    });
    const listed = rows => rows.flatMap(([name, h]) => [3, name, 350, h]);
    if (file.layoutDictionary) insert(file.layoutDictionary.end, listed(entries));
    else {
      const tags = [0, 'DICTIONARY', 5, dictionary.handle, 330, file.rootDictionary?.handle || '0', 100, 'AcDbDictionary', 281, 1, ...listed([...dictionary.rows, ...entries])];
      if (file.rootDictionary) { insert(file.rootDictionary.end, [3, 'ACAD_LAYOUT', 350, dictionary.handle]); objects.unshift(...tags); }
      else { const root = handle(); tags[5] = root; objects.unshift(0, 'DICTIONARY', 5, root, 330, '0', 100, 'AcDbDictionary', 281, 1, 3, 'ACAD_LAYOUT', 350, dictionary.handle, ...tags); }
    }
  }

  // The records go to the ends of their tables and sections; what is missing is made.
  const newTables = [];
  for (const [name, rows] of Object.entries(added)) {
    if (!rows.length) continue;
    const t = file.tables[name];
    if (t) { insert(t.end, rows.flat()); if (t.count) set(t.count, t.records + rows.length); }
    else newTables.push(...[0, 'TABLE', 2, name, ...id(tableHandle(name)), ...(modern ? [330, '0', 100, 'AcDbSymbolTable'] : []), 70, rows.length, ...(modern && name === 'DIMSTYLE' ? [100, 'AcDbDimStyleTable'] : []), ...rows.flat(), 0, 'ENDTAB']);
  }
  const section = (name, tags, before) => { if (!tags.length) return; if (file.sections[name]) insert(file.sections[name].end, tags); else insert(file.sections[before]?.start ?? file.eof, [0, 'SECTION', 2, name, ...tags, 0, 'ENDSEC']); };
  section('TABLES', newTables, file.sections.BLOCKS ? 'BLOCKS' : 'ENTITIES'); section('BLOCKS', blocks, 'ENTITIES'); section('OBJECTS', objects, 'none');
  if (next > first && file.seedToken) set(file.seedToken, next.toString(16).toUpperCase());
  else if (next > first && modern) section('HEADER', [9, '$HANDSEED', 5, next.toString(16).toUpperCase()], 'TABLES');

  patches.sort((a, b) => a.start - b.start || a.end - b.end);
  const dressed = patches.length ? composeBytes(bytes, patches) : bytes;
  if (!comment || stream.binary || stream.bomLength) return dressed;
  let last = 0; const list = patches.map(p => { const row = [p.start - last, p.bytes.length, ...(p.end > p.start ? [toBase64(bytes.subarray(p.start, p.end))] : [])]; last = p.end; return row; });
  const note = JSON.stringify({ size: bytes.length, crc: crc32(bytes), whole: crc32(dressed), patches: list, pictures: pictured, setup }).replace(/[^\x20-\x7e]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')), lines = [];
  for (let i = 0; i < note.length; i += CHUNK) lines.push(note.slice(i, i + CHUNK));
  // Before the end of the file and not at its start, where some programs look for the first section to know a DXF.
  const body = lines.map(l => `999${nl}${l}${nl}`).join(''), noteBytes = ascii.encode(body + `999${nl}${MARK} ${body.length}${nl}`), at = file.eof + dressed.length - bytes.length, out = new Uint8Array(dressed.length + noteBytes.length);
  out.set(dressed.subarray(0, at)); out.set(noteBytes, at); out.set(dressed.subarray(at), at + noteBytes.length); return out;
}

const weightCode = mm => { const v = Math.round((mm || 0.25) * 100); return [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211].reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a); };
const fontFile = font => /\.(shx|ttf|otf|ttc)$/i.test(font) || /^(txt|simplex|romans|isocp)$/i.test(font) ? font : ({ ARIAL: 'arial.ttf', 'TIMES NEW ROMAN': 'times.ttf', 'COURIER NEW': 'cour.ttf' })[font.toUpperCase()] || font.toLowerCase().replace(/\s+/g, '') + '.ttf';
/** A text on a sheet as group codes. One that would leave its cell is set narrower. */
function words(t, text, style, fit = false) {
  const align = { CENTER: 1, RIGHT: 2 }[t.align] || 0, squeeze = fit ? fitFactor(text, t.h, t.width) : 1;
  return [10, t.x, 20, t.y, 30, 0, 40, t.h, 1, plainSigns(text), ...(t.turn ? [50, t.turn] : []), ...(squeeze !== 1 ? [41, squeeze] : []), ...(style ? [7, style] : []), ...(align ? [72, align, 11, t.x, 21, t.y, 31, 0] : [])];
}
/** The lines of a hatch as the screen shows them. */
function hatchLines(e) {
  try { return hatchLineFamily(e.geometry.boundaries.map(b => ({ points: sampleHatchBoundary(b) })), { angleDeg: e.attributes.angle ?? 45, spacing: hatchSpacing(e.attributes.scale ?? 1) }); } catch { return null; }
}
const withoutMarkers = tags => { const out = []; for (let i = 0; i < tags.length; i += 2) if (tags[i] !== 100) out.push(tags[i], tags[i + 1]); return out; };

/** Where things are in a DXF: tables, sections, dimensions, the dictionary of layouts, and the highest handle. */
function survey(stream) {
  const tokens = stream.tokens, out = { sections: {}, tables: {}, names: { BLOCK: new Map() }, dimensions: [], hatches: [], layoutNames: [], highest: 0, seed: 0, seedToken: null, handles: false, eof: stream.byteLength };
  let section = null, tab = null, record = null, header = '';
  const close = end => {
    if (!record) return;
    if (record.type === 'DICTIONARY' && record.handle) (out.dictionaries ??= new Map()).set(record.handle, { handle: record.handle, end: record.xdata ?? end, entries: record.entries });
    if (record.type === 'DIMENSION' && record.handle) out.dimensions.push({ handle: record.handle, block: record.block, flags: record.flags, at: record.first ?? end });
    if (record.type === 'HATCH' && record.handle && record.count) out.hatches.push({ handle: record.handle, count: record.count, at: record.after });
    if (tab && record.name && record.type === tab.name) { (out.names[tab.name] ??= new Map()).set(record.name.toUpperCase(), record.handle); tab.records++; }
    if (record.type === 'BLOCK' && record.name) out.names.BLOCK.set(record.name.toUpperCase(), record.handle);
    if (record.type === 'LAYOUT' && record.layout) out.layoutNames.push(record.layout);
    record = null;
  };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i], code = t.code;
    if (code === 0) {
      close(t.start); const type = t.value.trim().toUpperCase();
      if (type === 'SECTION') { const name = tokens[i + 1]?.value.trim().toUpperCase(); section = { name, start: t.start }; i++; }
      else if (type === 'ENDSEC') { if (section) { section.end = t.start; out.sections[section.name] ??= section; } section = null; }
      else if (type === 'EOF') { out.eof = t.start; break; }
      else if (type === 'TABLE') { tab = { name: tokens[i + 1]?.value.trim().toUpperCase(), records: 0, handle: null, count: null }; i++; }
      else if (type === 'ENDTAB') { if (tab) { tab.end = t.start; out.tables[tab.name] ??= tab; } tab = null; }
      else record = { type, sub: null, group: 0 };
      continue;
    }
    if (section?.name === 'HEADER') { if (code === 9) header = t.value.trim(); else if (header === '$HANDSEED' && code === 5) { out.seedToken = t; out.seed = parseInt(t.value.trim(), 16) || 0; } continue; }
    if (code === 5 || code === 105) { const text = t.value.trim().toUpperCase(), n = parseInt(text, 16); if (Number.isSafeInteger(n) && n > 0) { out.handles = true; if (n > out.highest) out.highest = n; if (record && !record.handle) record.handle = text; else if (tab && !record) tab.handle ??= text; } }
    if (!record) { if (tab && code === 70) tab.count ??= t; continue; }
    if (code === 102) { record.group += t.value.trim().startsWith('{') ? 1 : -1; continue; }
    if (record.group > 0) continue;
    if (code >= 1000) { record.xdata ??= t.start; continue; }
    if (code === 100) record.sub = t.value.trim();
    if (record.type === 'DIMENSION') { if (code === 2) record.block ??= t; else if (code === 70) record.flags ??= t; else if (code === 10) record.first ??= t.start; }
    else if (record.type === 'HATCH') { if (code === 78) { record.count = t; record.after = tokens[i + 1]?.start ?? out.eof; } }
    else if (code === 2) record.name ??= t.value.trim();
    else if (record.type === 'DICTIONARY' && code === 3) (record.entries ??= []).push([t.value.trim(), tokens[i + 1]?.value.trim().toUpperCase()]);
    else if (record.type === 'LAYOUT' && code === 1 && record.sub === 'AcDbLayout') record.layout ??= t.value.trim();
  }
  const root = out.dictionaries?.values().next().value; out.rootDictionary = root || null;
  out.layoutDictionary = out.dictionaries?.get(root?.entries?.find(([name]) => name.toUpperCase() === 'ACAD_LAYOUT')?.[1]) || null;
  return out;
}

/** Takes the additions of dressDrawing out again. A file without them, or one that was changed since, comes back as it is. */
export function undressDrawing(input) {
  const plain = { source: input, setup: null, pictures: null };
  if (typeof input === 'string' ? !input.includes(MARK, input.length - 200) : !(input instanceof Uint8Array || input instanceof ArrayBuffer)) return plain;
  const all = typeof input === 'string' ? ascii.encode(input) : input instanceof ArrayBuffer ? new Uint8Array(input) : input;
  const tail = latin.decode(all.subarray(Math.max(0, all.length - 200))), found = new RegExp(`(999(\\r\\n|\\n|\\r)${MARK} (\\d+)\\2)(\\s*0\\s+EOF\\s*)$`).exec(tail); if (!found) return plain;
  try {
    const end = all.length - found[4].length, start = end - found[1].length - Number(found[3]); if (start < 0) return plain;
    const text = latin.decode(all.subarray(start, end - found[1].length)).split(found[2]), note = JSON.parse(text.filter((_, i) => i % 2).join(''));
    const bytes = new Uint8Array(all.length - (end - start)); bytes.set(all.subarray(0, start)); bytes.set(all.subarray(end), start);
    // Also a change of what was added, such as a title filled in by hand, makes it a file of somebody else.
    if (crc32(bytes) !== note.whole) return plain;
    const out = new Uint8Array(note.size); let from = 0, to = 0; const copy = n => { if (n < 0 || from + n > bytes.length || to + n > out.length) throw Error('Moved'); out.set(bytes.subarray(from, from + n), to); from += n; to += n; };
    for (const [gap, length, old] of note.patches) { copy(gap); from += length; if (old) { const b = fromBase64(old); out.set(b, to); to += b.length; } }
    copy(note.size - to);
    if (from !== bytes.length || crc32(out) !== note.crc) return plain;
    return { source: out, setup: cleanSetup(note.setup), pictures: note.pictures?.length ? note.pictures : null };
  } catch { return plain; }
}
