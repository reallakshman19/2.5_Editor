import {normalizeRuntimeSettings} from '../../core/engineering/runtime-settings.js';
import {writeEngineeringPcf,writeEngineeringPcfBytes,writeEngineeringPcfChunks,encodePcfBlocks,joinPcfParts} from '../pcf/engineering-pcf-writer.js';
import {commonPcfBlocks} from '../pcf/common-pcf-writer.js';
import {makeEditablePcfProject} from '../pcf/editable-pcf-project.js';
import {buildPcfExportGraph} from './export-graph.js';
// What people export: the common layout, for other programs. In one text, or in parts for a large model.
const forOthers=(result,warnings)=>({...result,warnings,filename:'engineering.pcf',mime:'text/plain',warning:'PCF written, one head for each line'+(warnings.length?', with '+warnings.length+(warnings.length===1?' note':' notes'):'')+'. Save the project too: a PCF holds no guides, supports data or history.'});
export function serializeCommonPcf(snapshot){const warnings=[],text=[...commonPcfBlocks(buildPcfExportGraph(snapshot),warnings)].join('');return forOthers({text},warnings);}
export function serializeCommonPcfFile(snapshot,chunkBlocks=normalizeRuntimeSettings(snapshot.policy).nativePcfChunkBlocks,{parts=false}={}){
 const warnings=[],{fileParts,byteLength}=encodePcfBlocks(commonPcfBlocks(buildPcfExportGraph(snapshot),warnings),chunkBlocks);
 return forOthers(parts?{fileParts,byteLength}:joinPcfParts(fileParts,byteLength),warnings);
}
// The layout this editor wrote before: it carries the project inside. Such files still open, and are checked against this.
function prepare(snapshot){
 const warnings=[],editable=makeEditablePcfProject(snapshot,warnings);
 return {graph:buildPcfExportGraph(snapshot),editable,warnings};
}
function resultFor(result,extraWarnings){
 const warnings=[...result.warnings,...extraWarnings];
 return {...result,warnings,filename:'engineering.pcf',mime:'text/plain',warning:'PCF component conversion; '+warnings.length+' warnings. Use native project for full editable fidelity.'};
}
export function serializeEngineeringPcf(snapshot){
 const {graph,editable,warnings}=prepare(snapshot);
 return resultFor(writeEngineeringPcf(graph,editable),warnings);
}
export function serializeEngineeringPcfFile(snapshot,chunkBlocks,{parts=false}={}){
 const configured=normalizeRuntimeSettings(snapshot.policy);if(chunkBlocks===undefined)chunkBlocks=configured.nativePcfChunkBlocks;
 const {graph,editable,warnings}=prepare(snapshot);
 return resultFor((parts?writeEngineeringPcfChunks:writeEngineeringPcfBytes)(graph,chunkBlocks,editable),warnings);
}
