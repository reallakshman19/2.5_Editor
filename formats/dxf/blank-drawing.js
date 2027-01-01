/**
 * A new, empty drawing as a complete DXF R2000 file: every table, owner and object that other CAD programs ask for,
 * with one empty layout. Texts are kept in the code page that the file names, as R2000 asks for it.
 */
const record = (type, handle, owner, ...rest) => [0, type, type === 'DIMSTYLE' ? 105 : 5, handle, 330, owner, 100, 'AcDbSymbolTableRecord', ...rest];
const table = (name, handle, records, ...extra) => [0, 'TABLE', 2, name, 5, handle, 330, 0, 100, 'AcDbSymbolTable', 70, records.length, ...extra, ...records.flat(), 0, 'ENDTAB'];
const lineType = (handle, name, text) => record('LTYPE', handle, '10', 100, 'AcDbLinetypeTableRecord', 2, name, 70, 0, 3, text, 72, 65, 73, 0, 40, 0);
const block = (name, handle, end, owner, paper) => [0, 'BLOCK', 5, handle, 330, owner, 100, 'AcDbEntity', ...paper, 8, 0, 100, 'AcDbBlockBegin', 2, name, 70, 0, 10, 0, 20, 0, 30, 0, 3, name, 1, '',
  0, 'ENDBLK', 5, end, 330, owner, 100, 'AcDbEntity', ...paper, 8, 0, 100, 'AcDbBlockEnd'];
const dictionary = (handle, owner, entries) => [0, 'DICTIONARY', 5, handle, 330, owner, 100, 'AcDbDictionary', 281, 1, ...entries.flatMap(([name, h]) => [3, name, 350, h])];

/** The page setup and the limits of a layout. `page` is the paper in mm; the first tab is the model. */
export function layoutTags({ handle, owner, blockRecord, name, order, page: { width = 420, height = 297, paper = 'ISO_A3_(420.00_x_297.00_MM)', setup = '' } = {}, model = false }) {
  return [0, 'LAYOUT', 5, handle, 330, owner, 100, 'AcDbPlotSettings', 1, setup, 2, 'none_device', 4, paper, 6, '',
    40, 0, 41, 0, 42, 0, 43, 0, 44, width, 45, height, 46, 0, 47, 0, 48, 0, 49, 0, 140, 0, 141, 0, 142, 1, 143, 1,
    70, model ? 1712 : 688, 72, 1, 73, 0, 74, 5, 7, '', 75, 16, 147, 1, 148, 0, 149, 0,
    100, 'AcDbLayout', 1, name, 70, 1, 71, order, 10, 0, 20, 0, 11, width, 21, height, 12, 0, 22, 0, 32, 0,
    14, 0, 24, 0, 34, 0, 15, width, 25, height, 35, 0, 146, 0, 13, 0, 23, 0, 33, 0, 16, 1, 26, 0, 36, 0, 17, 0, 27, 1, 37, 0, 76, 0, 330, blockRecord];
}

export function blankDrawing(version = 'AC1015') {
  const viewport = record('VPORT', '22', '21', 100, 'AcDbViewportTableRecord', 2, '*Active', 70, 0, 10, 0, 20, 0, 11, 1, 21, 1, 12, 210, 22, 148.5, 13, 0, 23, 0, 14, 10, 24, 10, 15, 10, 25, 10,
    16, 0, 26, 0, 36, 1, 17, 0, 27, 0, 37, 0, 40, 297, 41, 1.41, 42, 50, 43, 0, 44, 0, 50, 0, 51, 0, 71, 0, 72, 100, 73, 1, 74, 3, 75, 0, 76, 0, 77, 0, 78, 0);
  const tags = [0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, version, 9, '$DWGCODEPAGE', 3, 'ANSI_1252', 9, '$HANDSEED', 5, '40',
    9, '$INSUNITS', 70, 4, 9, '$MEASUREMENT', 70, 1, 0, 'ENDSEC',
    0, 'SECTION', 2, 'CLASSES', 0, 'ENDSEC', 0, 'SECTION', 2, 'TABLES',
    ...table('VPORT', '21', [viewport]),
    ...table('LTYPE', '10', [lineType('23', 'ByBlock', ''), lineType('24', 'ByLayer', ''), lineType('11', 'CONTINUOUS', 'Solid line')]),
    ...table('LAYER', '12', [record('LAYER', '13', '12', 100, 'AcDbLayerTableRecord', 2, 0, 70, 0, 62, 7, 6, 'CONTINUOUS')]),
    ...table('STYLE', '14', [record('STYLE', '15', '14', 100, 'AcDbTextStyleTableRecord', 2, 'STANDARD', 70, 0, 40, '0.0', 41, '1.0', 50, '0.0', 71, 0, 42, 2.5, 3, 'txt', 4, '')]),
    ...table('VIEW', '25', []), ...table('UCS', '26', []),
    ...table('APPID', '1F', [record('APPID', '20', '1F', 100, 'AcDbRegAppTableRecord', 2, 'ACAD', 70, 0)]),
    ...table('DIMSTYLE', '16', [record('DIMSTYLE', '17', '16', 100, 'AcDbDimStyleTableRecord', 2, 'STANDARD', 70, 0, 40, '1.0', 41, 2.5, 42, 0.625, 43, 3.75, 44, 1.25, 140, 2.5)], 100, 'AcDbDimStyleTable'),
    ...table('BLOCK_RECORD', '18', [record('BLOCK_RECORD', '19', '18', 100, 'AcDbBlockTableRecord', 2, '*Model_Space', 340, '2B'), record('BLOCK_RECORD', '1A', '18', 100, 'AcDbBlockTableRecord', 2, '*Paper_Space', 340, '2C')]),
    0, 'ENDSEC', 0, 'SECTION', 2, 'BLOCKS', ...block('*Model_Space', '1B', '1C', '19', []), ...block('*Paper_Space', '1D', '1E', '1A', [67, 1]), 0, 'ENDSEC',
    0, 'SECTION', 2, 'ENTITIES', 0, 'ENDSEC',
    0, 'SECTION', 2, 'OBJECTS', ...dictionary('28', 0, [['ACAD_GROUP', '29'], ['ACAD_LAYOUT', '2A']]), ...dictionary('29', '28', []), ...dictionary('2A', '28', [['Layout1', '2C'], ['Model', '2B']]),
    ...layoutTags({ handle: '2B', owner: '2A', blockRecord: '19', name: 'Model', order: 0, model: true }), ...layoutTags({ handle: '2C', owner: '2A', blockRecord: '1A', name: 'Layout1', order: 1 }),
    0, 'ENDSEC', 0, 'EOF'];
  return new TextEncoder().encode(tags.join('\n') + '\n');
}
