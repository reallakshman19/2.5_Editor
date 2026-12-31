// The buying list as a CSV file and as the first sheet of the workbook.
import {escCsv} from '../../core/spreadsheet-cell.js';
export const BUYING_NOTES=[
 ['Buying list','One row for each thing to buy on a line. Pipe is the length along its centre, in metres, without any allowance for cutting. Bolts are single pieces.'],
 ['Not stated','Neither the model nor the catalogue gives this value. It is left out of the totals and has to be filled in before ordering.'],
];
/** With the mark that lets Excel read letters such as ° right. */
export const buyingCsv=list=>'\ufeff'+[list.columns,...list.rows.map(r=>r.cells)].map(r=>r.map(escCsv).join(',')).join('\r\n')+'\r\n';
export const buyingSheet=list=>({name:'Buying list',columns:list.columns,rows:list.rows.map(r=>r.cells)});
