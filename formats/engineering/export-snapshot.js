import {EngineeringInventory} from '../../core/engineering/inventory.js';
import {inventoryCsv,MTO_COLUMNS,OCCURRENCE_COLUMNS} from './export-mto-csv.js';
import {serializeCommonPcf,serializeEngineeringPcf,serializeEngineeringPcfFile} from './export-pcf.js';
import {serializeEngineeringDxf} from './export-dxf.js';
import {serializeEngineeringUxml,serializeEngineeringUxmlFile} from './export-uxml.js';
export {buildEngineeringExportGraph} from './export-graph.js';
export {serializeEngineeringPcf,serializeEngineeringPcfFile,serializeEngineeringUxml,serializeEngineeringUxmlFile};
export function serializeEngineeringExport(kind,snapshot){if(kind==='mto'||kind==='mto-occurrences'){const inventory=new EngineeringInventory();for(const route of snapshot.model?.routes||[])inventory.updateRoute(route);inventory.updateInline(snapshot.model?.components||[]);const detail=kind==='mto-occurrences',result=inventory.result({includeOccurrences:detail});return {text:inventoryCsv(result,detail?OCCURRENCE_COLUMNS:MTO_COLUMNS),filename:detail?'engineering-mto-occurrences.csv':'engineering-mto.csv',mime:'text/csv',warnings:result.unresolved?[result.unresolved+' occurrence(s) have unresolved input or quantity evidence; see occurrence MTO warning detail.']:[],warning:'Authored engineering MTO; known-item subtotals and source trace, not purchase allowance.'};}if(kind==='pcf')return serializeCommonPcf(snapshot);if(kind==='dxf')return serializeEngineeringDxf(snapshot);if(kind==='uxml')return serializeEngineeringUxml(snapshot);throw Error('Unsupported engineering export');}
