import {hatchAssociationReferenceTags} from '../../../formats/dxf/hatch-boundary-tags.js';
const ENTITY_RECORDS=new Set(['LINE','ARC','CIRCLE','INSERT','POLYLINE','LWPOLYLINE','TEXT','MTEXT','VERTEX','ATTRIB']);
const pointsAt=t=>(t.code>=330&&t.code<=369)||(t.code>=390&&t.code<=399)||t.code===1005;
const key=v=>String(v).trim().toUpperCase();
/** Strong source associations outside a destructive operand closure prevent commit. */
export function validateRemoval(document,entities) {
 const removed=new Set();
 const collect=e=>{if(e.handle)removed.add(e.handle);for(const child of [...e.attributes.subEntities || [],...e.attributes.attribs || []])collect(child);const seq=e.source.seqendRawTags?.find(t=>t.code===5)?.value;if(seq)removed.add(seq.trim().toUpperCase());};
 entities.forEach(collect);
 if(!removed.size)return;
 for(const record of document.raw.records) {
   if(removed.has(record.handle))continue;
   // Records removed by previous transactions cannot retain a live association.
   if(ENTITY_RECORDS.has(record.type)&&!document.entityIndex.has(record.id))continue;
   // Nearly every record names nothing that goes, so the owner of the record is only looked up for one that does.
   const links=record.rawTags.filter(t=>pointsAt(t)&&removed.has(key(t.value)));
   if(!links.length)continue;
   const live=document.getEntity(record.id);
   if(live?.type==='HATCH'&&!live.attributes.hatchPayloadError&&document.entities.includes(live)){
     const boundary=hatchAssociationReferenceTags(record.rawTags),linked=h=>(live.geometry.boundaries||[]).some(b=>(b.sourceHandles||[]).some(x=>key(x)===h));
     if(links.every(t=>boundary.has(t)&&(live.attributes.associative||!linked(key(t.value)))))continue;
   }
   throw new Error('External source association prevents destructive edit');
 }
}
