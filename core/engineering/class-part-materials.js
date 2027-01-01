// The material of each kind of part in a piping class. Without it a part shows the material of its pipe, and says so.
export const PART_MATERIALS=Object.freeze([['ELBOW','Elbows'],['TEE','Tees'],['REDUCER','Reducers'],['CAP','Caps'],['OLET','Branch outlets'],['FLANGE','Flanges'],['GASKET','Gaskets'],['BOLT','Stud bolts and nuts'],['VALVE','Valves']]);
const kinds=new Set(PART_MATERIALS.map(([k])=>k));
const TRACE=['MATERIAL-SPECIFICATION','MATERIAL-SPECIFICATION-EDITION','MATERIAL-GRADE','MATERIAL-PRODUCT-FORM','MATERIAL-CONDITION','MATERIAL-SOURCE','MATERIAL-LOCATOR','MATERIAL-AUTHORITY'];
const given=v=>v!==undefined&&v!==null&&String(v).trim()!=='';
export const partKind=type=>{const t=String(type||'');return /VALVE/.test(t)?'VALVE':/FLANGE/.test(t)?'FLANGE':/^TEE/.test(t)?'TEE':/^REDUCER/.test(t)?'REDUCER':kinds.has(t)?t:'';};
export function normalizePartMaterials(source){
 if(!source||typeof source!=='object'||Array.isArray(source))throw Error('Materials of parts must be a list by kind of part');
 const out={};
 for(const [key,value] of Object.entries(source)){
  const kind=String(key).trim().toUpperCase();if(!kinds.has(kind))throw Error('Unknown kind of part: '+key);
  if(!given(value))continue;if(typeof value!=='string'||value.length>120||/[\x00-\x1f]/.test(value))throw Error('Enter the material of '+kind+' on one line');
  out[kind]=value.trim();
 }
 return out;
}
export const classPartMaterial=(spec,type)=>spec?.partMaterials?.[partKind(type)]||'';
/** Gives a part the material of its class. Its own material stays; one that is only that of the pipe is marked. */
export function applyPartMaterial(attributes,spec,type,own={}){
 if(type==='PIPE'||['material','materialGrade','materialSpecification'].some(k=>given(own[k])))return attributes;
 const material=classPartMaterial(spec,type),kind=partKind(type);
 if(!material&&kind!=='GASKET'){if(kind&&(given(attributes.MATERIAL)||given(attributes['MATERIAL-GRADE'])))attributes['ENGINEERING-MATERIAL-BASIS']='LINE_CONTEXT';return attributes;}
 // A gasket is never made of its pipe's material.
 for(const k of TRACE)delete attributes[k];
 if(material)attributes.MATERIAL=material;else delete attributes.MATERIAL;
 return attributes;
}
// Elbows, tees and reducers made at the corners of a line are kept beside it, without its material. These are they.
const AT_CORNERS=new Set(['ELBOW','TEE','REDUCER','CAP','OLET']);
/** A fitting beside the line takes the material and the class that the line has now. Nothing is written into the model. */
export function withLineMaterial(component,spec){
 const a=component?.attributes;if(!spec||!a||!AT_CORNERS.has(partKind(component.type))||given(a.MATERIAL)||given(a['MATERIAL-GRADE']))return component;
 const own=classPartMaterial(spec,component.type),line=[spec.materialGrade,spec.material].find(given),name=given(spec.pipingClass)&&!given(a['PIPING-CLASS'])?{'PIPING-CLASS':spec.pipingClass}:{};
 if(!own&&!line&&!Object.keys(name).length)return component;
 return {...component,attributes:{...a,...name,...(own?{MATERIAL:own}:line?{MATERIAL:String(line),'ENGINEERING-MATERIAL-BASIS':'LINE_CONTEXT'}:{})}};
}
export function withLineMaterials(components,routes){
 if(!components?.length)return components;const specs=routes instanceof Map?routes:new Map((routes||[]).map(r=>[r.id,r]));
 return specs.size?components.map(c=>withLineMaterial(c,specs.get(c?.attributes?.ROUTE_ID)?.spec)):components;
}
