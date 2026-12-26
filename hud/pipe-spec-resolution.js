// One entry point for normal line and run authoring. Resolve only an exact,
 // source-qualified record; a missing or ambiguous record leaves a schematic pipe.
import {isPinnedCatalogueRow,pipeCatalogueProperties} from '../core/engineering/catalogue-authoring.js';

export async function resolvePipeAuthoringSpec(spec,shellApi,isCurrent=()=>true){
 const values={...spec},warnings=[];
 if(!values.size||!values.schedule)return {spec:values,warnings:['Pipe size/schedule incomplete; physical dimensions not qualified']};
 let result;
 try{
  await shellApi.prepareCatalogue?.('PIPE');
  if(!isCurrent())return null;
  result=shellApi.resolveComponent?.({component:'PIPE',size:values.size,schedule:values.schedule,...(values.materialGrade?{materialGrade:values.materialGrade}:{})});
 }catch(error){warnings.push(String(error.message||error));}
 if(!isCurrent())return null;
 const row=result?.resolved;
 if(!result?.ok||result.source!=='pipe-component-data'||!isPinnedCatalogueRow(row,'PIPE'))
  return {spec:values,warnings:['Pipe catalogue record unresolved; schematic geometry only',...warnings,...(result?.warnings||[])]};
 const resolved=pipeCatalogueProperties(values,row);
 if(resolved.odMm===null||resolved.wallThicknessMm===null)warnings.push('Pinned pipe has incomplete physical dimensions');
 return {spec:resolved,warnings};
}
