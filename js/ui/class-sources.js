// Fills a piping class from sources: a company's own class list, the pressure limits of ASME B16.5, and the material of
// each kind of part. Everything lands in the fields of the class, where it can be read and changed before it is saved.
import {PART_MATERIALS} from '../../core/engineering/class-part-materials.js';
import {nominalDn} from '../../core/engineering/nominal-size.js';
import {choicesForSize,classFromList,readClassList} from '../../core/engineering/class-list.js';
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const button=(title,action,fn)=>{const b=el('button',title);b.type='button';b.dataset.action=action;b.onclick=fn;return b;};
const LIMIT=40e6;
const joined=(old,next)=>!old||old===next?next:old.split(' + ').includes(next)?old:old+' + '+next;
/** Puts new sections or service rules into a qualification, and keeps the other half with its source. */
export function mergeQualification(old,next,part){
 const other=part==='sections'?'service':'sections',keep=old?.[other]?.length?old[other]:[];
 return {schemaVersion:1,source:keep.length?{document:joined(old.source.document,next.source.document),edition:joined(old.source.edition,next.source.edition)}:next.source,sections:part==='sections'?next.sections:keep,service:part==='service'?next.service:keep};
}
export function appendClassSources(host,{name,controls,qualification,status,parts,setParts,lineSize}){
 const current=()=>qualification.value.trim()?JSON.parse(qualification.value):null;
 const changed=()=>qualification.dispatchEvent(new Event('input',{bubbles:true}));
 const guard=fn=>async()=>{try{await fn();}catch(e){status.textContent=e.message;}};

 const list=el('fieldset'),file=el('input'),choice=el('select');let found=null,source=null;
 list.append(el('legend','From your own class list'),el('p','A JSON or CSV file with the columns Piping Class, Size, SCH or Wall thickness, Material_Name, Rating and Corrosion. It is read on this device and not sent anywhere.'));
 file.type='file';file.accept='.json,.csv,.txt';file.setAttribute('aria-label','Piping class list file');choice.setAttribute('aria-label','Class of the list');choice.disabled=true;
 const use=button('Fill from this class','fill-class-list',guard(()=>{
  const entry=found?.classes.get(choice.value);if(!entry)throw Error('Pick a class list file and a class first');
  const got=classFromList(entry,source),dn=nominalDn(lineSize),options=dn?choicesForSize(entry,dn):[];name.value=entry.name;
  for(const k of ['pipingClass','rating','material'])controls.get(k).value=got.values[k]||'';
  // Size, schedule and wall belong to the line. One class covers many sizes.
  for(const k of ['size','schedule','odMm','wallThicknessMm'])controls.get(k).value='';
  const old=current();qualification.value=JSON.stringify(mergeQualification(old&&{...old,service:[]},got.qualification,'sections'),null,2);setParts();changed();
  status.textContent='Class '+entry.name+' filled for '+got.qualification.sections.length+' pipe sizes'+(got.notes.length?'; '+got.notes.join('; '):'')+'. The list gives pipe only: enter the materials of the parts below. '+(options.length?'For DN '+dn+' the list allows '+options.join(', or ')+'. ':'')+'Save to apply.';
 }));use.disabled=true;
 file.onchange=guard(async()=>{
  const f=file.files?.[0];if(!f)return;found=null;choice.disabled=use.disabled=true;choice.replaceChildren();
  if(f.size>LIMIT)throw Error('The file is larger than 40 MB');
  found=readClassList(await f.text());source={document:'Class list '+f.name,edition:'File of '+new Date(f.lastModified).toISOString().slice(0,10)};
  for(const key of [...found.classes.keys()].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})))choice.append(new Option(key,key));
  choice.disabled=use.disabled=false;status.textContent=found.classes.size+(found.classes.size===1?' class read':' classes read')+(found.skipped?', '+found.skipped+' lines without a class or size left out':'');
 });
 list.append(file,choice,use);

 const limits=el('fieldset'),group=el('select'),note=el('p');group.setAttribute('aria-label','Flange material group');
 limits.append(el('legend','Pressure limits of the flanges, ASME B16.5'));let ratings=null;
 import('../../data/ratings/b16-5-ratings.js').then(m=>{ratings=m;group.append(new Option('Choose the flange material',''),...Object.entries(m.RATING_GROUPS).map(([key,g])=>new Option(key+' · '+g.name,key)));},e=>{status.textContent=e.message;});
 group.onchange=()=>{const g=ratings?.RATING_GROUPS[group.value];note.textContent=g?g.source.document+', '+g.source.edition+' ('+(g.sources>1?'the same in two published tables':'found in one published table only')+'). Check it against your own copy of the standard.':'';};
 limits.append(group,button('Fill pressure limits','fill-b16-5',guard(()=>{
  const g=ratings?.RATING_GROUPS[group.value],rating=controls.get('rating').value.trim().replace(/^(?:CL|CLASS)\s*/i,'');if(!g)throw Error('Choose the flange material first');
  const service=ratings.ratingServiceRules(group.value,rating);if(!service.length)throw Error('Enter the rating of the class first: '+g.classes.join(', '));
  qualification.value=JSON.stringify(mergeQualification(current(),{source:{document:g.source.document,edition:g.source.edition},service},'service'),null,2);changed();
  status.textContent='Limits of class '+rating+' filled from -29 to '+service.at(-1).maxTemperatureC+' °C. They hold for the flanges; pipe wall and valves have limits of their own. Save to apply.';
 })),note);

 const own=el('fieldset'),inputs=new Map();
 own.append(el('legend','Materials of the parts'),el('p','As your specification names them. A part without one shows the material of its pipe, marked "as the pipe"; a gasket or bolt then has none.'));
 for(const [key,label] of PART_MATERIALS){const l=el('label',label+' '),c=el('input');c.dataset.part=key;c.maxLength=120;c.oninput=()=>{const next={...parts()};if(c.value.trim())next[key]=c.value.trim();else delete next[key];setParts(next);};l.append(c);own.append(l);inputs.set(key,c);}
 const show=()=>{for(const [k,c] of inputs)if(c!==document.activeElement||(parts()[k]||'')!==c.value.trim())c.value=parts()[k]||'';};
 host.addEventListener('class-parts',show);show();
 host.append(list,limits,own);
}
