// The properties of parts of the Smart 2D model for the grid, with the source of every value, and how each one is changed.
import {createCommand,CommandTypes} from '../../editor/command-types.js';
import {partIndex} from '../edit/pick-scope.js';
import {routeRecords} from '../../core/engineering/network-record-index.js';
import {routeDependencies,routeNode,routeSegment} from '../../core/engineering/route-dependencies.js';
import {isSteelRoute} from '../../core/engineering/steel-member-edit.js';
import {isTrayMember,readSteelMember} from '../../core/engineering/steel-member.js';
import {steelKind} from '../../core/engineering/steel-change-plan.js';
import {effectivePipeSpecification} from '../../core/engineering/connected-pipe-specification.js';
import {linePropertyFields} from '../../core/engineering/line-property-transaction.js';
import {routeLineNumber} from '../../core/engineering/line-number.js';
import {nextLineNumber,nextName} from '../../core/engineering/next-number.js';
import {editablePart,partEditCommand} from '../../core/engineering/part-edit.js';
import {pipingBasis,steelBasis} from '../../core/engineering/part-change-basis.js';
import {pipeEndpointDatums} from '../../core/engineering/pipe-elevation-datum.js';
import {kindName,routeName} from '../../core/engineering/part-names.js';
import {applicableProperties} from '../../core/engineering/property-schema.js';
import {PRESSURE_BASES,PROCESS_FIELDS} from '../../core/engineering/process-properties.js';
import {suggestedMaterialDensity} from '../../core/engineering/material-density-suggestion.js';
import {PROJECT_DEFAULT_FIELDS} from '../../core/engineering/project-defaults.js';
import {dnText} from '../../core/engineering/part-change-records.js';
import {ownPropertyFields} from '../ui/engineering-property-fields.js';
import {INSERTION_CHOICES} from '../ui/steel-fields.js';
import {keepOptions} from '../ui/last-options.js';
import {isRoomPart} from '../../core/engineering/shape-solid.js';
import {asCornerPoint,isVisualRouteCorner} from '../../core/engineering/visual-route-corner.js';
const given=v=>v!==null&&v!==undefined&&v!=='',own=(o,k)=>Object.hasOwn(o||{},k),KEYS=['x','y','z'],UNIT=/^(.*?)\s*\(([^()]*)\)$/;
const NUMBERS={temperature:{unit:'°C'},pressure:{unit:'kPa'},corrosion:{unit:'mm',min:0}},basisList=[['','Not given'],...PRESSURE_BASES.map(b=>[b,b==='GAUGE'?'Gauge':'Absolute'])];
/** "Wall thickness (mm)" is a name with a unit; other words in brackets stay with the name. */
const named=label=>{const m=UNIT.exec(label);return m&&/^(mm|kg|kg\/m³|°C|kPa|degrees|deg|µm)$/.test(m[2])?{label:m[1],unit:m[2]==='degrees'||m[2]==='deg'?'°':m[2]}:{label};};
const text=(key,label,value,more={})=>({key,label,type:'text',value:value??'',...more}),number=(key,label,value,more={})=>({key,label,type:'number',value:given(value)?Number(value):null,...more}),fixed=(key,label,value,more={})=>({key,label,type:typeof value==='number'?'number':'text',value:value??'',fixed:true,...more});

/** Several commands as one undo step. A single line takes them at once; more lines go through one script transaction. */
export async function commitTogether(engine,{commands=[],networks=[],sends=[]},from=''){
 const byRoute=new Map(),count=new Set(commands.map(c=>c.payload.routeId)).size+networks.length+sends.length,by=from||'macro-properties',many=count>1||Boolean(from),mine=c=>many?{...c,meta:{...c.meta,source:by}}:c;
 for(const c of commands.map(mine)){const k=c.payload.routeId;if(!byRoute.has(k))byRoute.set(k,[]);byRoute.get(k).push(c);}
 const steps=[...[...byRoute.values()].map(list=>()=>engine.executePrepared(list)),...networks.map(n=>()=>engine.executeNetwork(many?{...n,by}:n)),...sends.map(mine).map(c=>()=>engine.executeAsync(c))];
 if(!steps.length)throw Error('There is nothing to change');const run=async f=>{const r=await f();if(!r)throw Error('The model changed meanwhile. Try again');return r;};
 if(steps.length===1)return run(steps[0]);if(from){for(const f of steps)await run(f);return true;}
 const script=await engine.beginMacroScript();try{for(const f of steps)await run(f);}catch(e){await script.rollback();throw e;}await script.commit({sourceName:'Properties',lines:steps.length});return true;
}
const uniqueLines=row=>[...new Set(row.parts.map(p=>p.at.routeId))];
/** Values used in this project for a field, for the list under it. */
function used(model,key){let by=usedIn.get(model.routes);if(!by)usedIn.set(model.routes,by=new Map());if(!by.has(key)){const out=new Set();for(const r of model.routes)if(!isSteelRoute(r)&&given(r.spec?.[key]))out.add(String(r.spec[key]));by.set(key,[...out]);}return by.get(key);}
const usedIn=new WeakMap();

/** One part of the view with its record. */
function locate(model,routes,index,c){
 const ref=index.get(c.id),route=ref?.routeId?routes.get(ref.routeId):null,steel=Boolean(route&&isSteelRoute(route));if(!route)return {id:c.id,c,ref:ref||null,route:null,record:null,kind:isRoomPart(c)?({WALL:'Wall',SLAB:'Slab',EXTRUSION:'Extrusion',REVOLVE:'Revolve',TUBE:'Tube',COIL:'Coil',MESH_GRID:'Mesh grid'}[c.geometry?.kind]||'Object'):isVisualRouteCorner(c)?'Corner without elbow':kindName(c.type,{subtype:c.attributes?.SUBTYPE})};
 const entity=route.engineering?.[routeDependencies(route).attachments.get(ref.id)]||null,segment=entity?null:routeSegment(route,ref.id),record=entity||segment;
 const kind=steel?isTrayMember(c.attributes)?'Cable tray':steelKind({route,a:route.nodes[0],b:route.nodes.at(-1)}):segment&&(!segment.kind||segment.kind==='PIPE')?'Pipe':kindName(c.type,{subtype:record?.payload?.subtype??c.attributes?.SUBTYPE});
 return {id:c.id,c,ref,route,routeId:route.id,record,entity,segment,steel,kind,pipe:kind==='Pipe'};
}
function sourceOf(p,key){
 const r=p.record,payload=r?.payload||{},over=payload.catalogueOverrides||{};
 if(own(r?.properties,key)&&given(r.properties[key]))return {id:'own'};if(own(r?.properties?.custom,key))return {id:'own'};
 if(given(payload[key]??payload.custom?.[key])){const f=payload.catalogueFieldSources?.[key];if(own(over,key))return {id:'own',text:'Entered in place of the value of the catalogue'};
  if(f||payload.catalogueRecordId)return {id:'catalogue',text:'Catalogue record '+payload.catalogueRecordId+(f?.source?'\n'+f.source.split('/').at(-1)+(f.sourceRow?', row '+f.sourceRow:''):'')};return {id:'own'};}
 if(given(p.route?.spec?.[key]??p.route?.spec?.custom?.[key]))return {id:'line',text:'From line '+routeName(p.route)};return {id:'none'};
}
const valueOf=(p,key)=>{const {properties:a={},payload:b={}}=p.record||{},s=p.route?.spec||{};for(const o of [a,a.custom,b,b.custom,s,s.custom])if(own(o,key)&&given(o[key]))return o[key];return null;};
const setOwn=(p,key,value)=>createCommand(CommandTypes.SET_ENGINEERING_PROPERTY,{routeId:p.routeId,...(p.entity?{id:p.ref.id}:{segmentId:p.ref.id}),key,value},{source:'property-grid'});

/** Groups of rows for one part. A row has either `one(part,value)`, a command for this part, or `all(row,read)`, one for all parts. */
function groupsOf(p,env){
 const {model,engine,basis}=env,{c,route,record}=p,a=c.attributes||{},g=c.geometry||{},out=[],line=(key,value)=>(row)=>({networks:[{type:'editLineProperties',routeId:uniqueLines(row)[0],routeIds:uniqueLines(row),values:[{key,value}]}]});
 if(!route){
  out.push({id:'general',title:'General',rows:[fixed('type','Type',p.kind),...(isVisualRouteCorner(c)?[fixed('note','Note',asCornerPoint(c).label)]:[]),...(a['PIPELINE-REFERENCE']&&a['PIPELINE-REFERENCE']!=='ROUTE-AUTHORED'?[fixed('lineNumber','Line number',a['PIPELINE-REFERENCE'])]:[]),...(a.SIZE?[fixed('size','Size',a.SIZE)]:[])]},place(p,env));return out.filter(g=>g?.rows.length);
 }
 const spec=route.spec||{},change=field=>({choose:true,all:(row,read)=>({change:{to:{[field]:read(null)},field,scope:p.steel?'PICKED':'PARTS',parts:true,ids:row.parts.map(x=>x.at.id)}})});
 if(p.steel){
  const m=readSteelMember(a),assign=key=>({all:(row,read)=>{const values=new Map();for(const x of row.parts){const v=read(x.value);if(!values.has(v))values.set(v,[]);values.get(v).push(x.at.routeId);}return {sends:[...values].map(([v,routeIds])=>createCommand(CommandTypes.EDIT_STEEL_MEMBERS,{operation:'assign',routeIds,values:{[key]:v}},{source:'property-grid'}))};}});
  const sections=basis?.STEEL?.sections.map(s=>[s.id,s.massKgM+' kg/m'])||[],grades=basis?.STEEL?.grades.map(v=>[v,v])||[],tray=isTrayMember(a);
  out.push({id:'general',title:'General',rows:[text('mark','Mark',m.mark,{empty:true,...assign('mark')})]},
   {id:'size',title:tray?'Size':'Section',rows:[text('section',tray?'Size':'Section',m.sectionId,{options:sections,source:{id:m.section?'catalogue':'none',text:m.catalogue||''},...change('section')}),text('grade',tray?'Material':'Steel grade',m.grade,{options:grades,...change('grade')}),
    {key:'insertionPoint',label:'Point on the line',type:'list',value:m.insertionPoint,options:INSERTION_CHOICES,...assign('insertionPoint')},number('rollDeg','Roll',m.rollDeg??0,{unit:'°',help:'Clockwise',...assign('rollDeg')}),number('cutStartMm','Cut-back at start',m.cutStartMm,{unit:'mm',min:0,...assign('cutStartMm')}),number('cutEndMm','Cut-back at end',m.cutEndMm,{unit:'mm',min:0,...assign('cutEndMm')}),
    ...(m.section?.massKgM?[fixed('massKgM','Mass per metre',m.section.massKgM,{unit:'kg/m',source:{id:'catalogue'}})]:[])]},place(p,env));
  if(a['ENGINEERING-WARNING'])out[0].rows.push(fixed('warning','Warning',a['ENGINEERING-WARNING']));return out.filter(g=>g?.rows.length);
 }
 /* ---- pipe, fittings and supports ---- */
 const support=c.type==='SUPPORT',named0=routeLineNumber(route),free=named0?null:env.nextLine(route),tags=()=>nextName(model.routes.flatMap(r=>(r.engineering||[]).filter(e=>e.type==='SUPPORT').map(e=>e.properties?.supportName??e.payload?.supportName??e.payload?.name)),a['SUPPORT-NAME']);
 const lineRow=text('pipeline','Line number',named0,{name:'Line number',empty:true,source:named0?{id:'line'}:{id:'none'},help:'Belongs to the whole line: its pipes, fittings, supports and labels',...(free?{hint:free+' ?',button:{label:'Use '+free,run:send=>send(free)}}:{}),
  all:(row,read)=>({networks:[{type:'editLineProperties',routeId:uniqueLines(row)[0],routeIds:uniqueLines(row),lineNumber:read('')??'',values:[]}]})});
 const local=(key,label)=>text(key,label,valueOf(p,key)??(key==='supportName'?a['SUPPORT-NAME']:''),{name:'Component '+(key==='isonote'?'Tag / note':label),empty:true,source:sourceOf(p,key),one:(x,v)=>setOwn(x,key,v)});
 const tag=support?local('supportName','Support tag'):null;if(tag&&!tag.value){const next=tags();if(next)Object.assign(tag,{hint:next+' ?',button:{label:'Use '+next,run:send=>send(next)}});}
 out.push({id:'general',title:'General',rows:[lineRow,...(tag?[tag]:[]),local('isonote','Tag / note')]});
 const s=p.pipe?effectivePipeSpecification(route,record):null,size=dnText(s?.size??a.SIZE??spec.size)||'',b=basis?.PIPING,list=(values,pre='')=>(values||[]).map(v=>[String(v),pre+v]),sched=s?.schedule??a.SCHEDULE??spec.schedule,rating=String(record?.payload?.rating??a.RATING??spec.rating??'').replace(/^CL/i,'');
 const from=key=>record?.payload?.catalogueRecordId?{id:'catalogue',text:'Catalogue record '+record.payload.catalogueRecordId}:own(record?.properties,key)?{id:'own'}:given(spec[key])?{id:'line',text:'From line '+routeName(route)}:{id:'none'},table=k=>s?.sources?.[k]?{id:'catalogue',text:'Pipe table, '+s.sources.recordId}:own(record?.properties,k)?{id:'own'}:given(spec[k])?{id:'line'}:{id:'none'};
 const sizeRows=[{key:'size',label:'Size',type:'list',value:size,shown:size?'DN '+size:'',options:list(b?.sizes,'DN '),source:from('size'),fixed:support,...change('size')},
  ...(given(sched)||p.pipe?[{key:'schedule',label:'Schedule',type:'list',value:String(sched??''),options:list(b?.schedules),source:from('schedule'),fixed:support,...change('schedule')}]:[]),
  {key:'rating',label:'Pressure class',type:'list',value:rating,shown:rating?'CL'+rating:'',options:list(b?.ratings,'CL'),source:from('rating'),fixed:support,...change('rating')},
  ...(b?.classes.length?[{key:'specId',label:'Class table',type:'list',value:route.specTemplateId||'',options:list(b.classes),none:'None',source:{id:'line'},fixed:support,...change('specId')}]:[]),
  ...(b?.types.length&&['VALVE','ELBOW'].includes(c.type)?[{key:'subtype',label:c.type==='VALVE'?'Valve type':'Elbow type',type:'list',value:record?.payload?.subtype||'',shown:kindName(c.type,record?.payload),options:b.types,source:from('subtype'),...change('subtype')}]:[]),
  ...(p.pipe?[fixed('odMm','Outside diameter',s.odMm,{unit:'mm',source:table('odMm')}),fixed('wallThicknessMm','Wall thickness',s.wallThicknessMm,{unit:'mm',source:table('wallThicknessMm')})]:[]),
  ...(record?.payload?.catalogueRecordId?[fixed('catalogueRecordId','Catalogue record',record.payload.catalogueRecordId)]:[]),
  ...(a['CATALOGUE-SOURCE']??record?.payload?.catalogueSource?[fixed('catalogueSource','Source',a['CATALOGUE-SOURCE']??record.payload.catalogueSource)]:[])];
 out.push({id:'size',title:'Size and class',rows:sizeRows.filter(Boolean)});
 /* The line: one value for all its parts. */
 out.push({id:'line',title:env.lines===1?'Line '+(named0||'without a number'):'Lines ('+env.lines+')',rows:[...linePropertyFields.map(([key,label,kind])=>{const base={...named(label),key,name:/^Line /.test(label)?label:'Line '+label,source:given(spec[key])?{id:'line',text:'Set on the line; it holds for all its parts'}:{id:'none'},empty:true};
   const all=(row,read)=>{const by=new Map();for(const x of row.parts){const v=read(x.value);if(!by.has(v))by.set(v,new Set());by.get(v).add(x.at.routeId);}return {networks:[...by].map(([value,ids])=>({type:'editLineProperties',routeId:[...ids][0],routeIds:[...ids],values:[{key,value}]}))};};
   if(kind==='number')return {...base,type:'number',value:given(spec[key])?Number(spec[key]):null,...(key==='insulationThickness'?{min:0}:{}),all};
   if(kind==='basis')return {...base,type:'list',value:spec[key]??'',options:basisList,all};
   const near=key==='rating'?list(b?.ratings):[...new Set([...(key==='material'?(model.materials||[]).map(m=>m.id):[]),...used(model,key)])].map(v=>[v,v]);return {...base,type:'text',value:spec[key]??'',options:near,all};}),
  {key:'asDefaults',label:'New lines',type:'button',value:null,text:'Use these values for new lines',many:false,all:()=>({defaults:route.id})}]});
 const at=place(p,env);if(at)out.push(at);
 const fields=ownPropertyFields(c.type),row=([key,label,kind,choices])=>{const v=valueOf(p,key),src=sourceOf(p,key),mine=src.id==='own'&&own(record?.properties,key),base={...named(label),key,name:'Component '+label,source:src,empty:true,one:(x,value)=>setOwn(x,key,value),clear:mine?'go back to the value of the '+(given(record?.payload?.[key])?'catalogue':'line'):undefined};
  if(kind==='number'){const process=PROCESS_FIELDS.find(f=>f[0]===key),r={...base,type:'number',value:given(v)?Number(v):null,...(process?NUMBERS[process[3]]:{})};
   if(key==='materialDensityKgM3'&&!given(v)){const s=suggestedMaterialDensity(valueOf(p,'material'));if(s)Object.assign(r,{hint:s.densityKgM3+' ?',help:s.basis,button:{label:'Use '+s.densityKgM3,run:send=>send(s.densityKgM3)}});}return r;}
  if(kind==='list')return {...base,type:'list',value:v??'',options:[['','Not given'],...choices.map(x=>Array.isArray(x)?x:[x,x])]};
  if(kind==='boolean')return {...base,type:'list',value:given(v)?String(v):'',options:[['','Not given'],['true','Yes'],['false','No']],one:(x,value)=>setOwn(x,key,given(value)?value==='true':null)};
  return {...base,type:'text',value:v??'',options:['material','fluid','insulation'].includes(key)?[...new Set([...(key==='material'?(model.materials||[]).map(m=>m.id):[]),...used(model,key)])].map(x=>[x,x]):undefined};};
 if(fields.shape.length)out.push({id:'shape',title:'Dimensions',rows:fields.shape.map(row)});
 const known=new Set([...fields.shape,...fields.all].map(f=>f[0])),declared=applicableProperties(model.propertySchema,c.type).filter(d=>!known.has(d.key)).map(d=>row([d.key,d.label+(d.unit?' ('+d.unit+')':''),d.type==='enum'?'list':d.type,d.choices])),names=new Set(declared.map(d=>d.key));
 const loose=[...new Set([record?.payload?.custom,record?.properties?.custom,spec.custom].flatMap(o=>Object.keys(o||{})))].filter(k=>!known.has(k)&&!names.has(k)&&!/^(COMPONENT-NAME|TAG|OD_MM|OUTSIDE-DIAMETER|CATALOGUE-.*)$/.test(k)&&['string','number','boolean'].includes(typeof valueOf(p,k))).map(k=>row([k,k,typeof valueOf(p,k)==='number'?'number':typeof valueOf(p,k)==='boolean'?'boolean':'text']));
 if(declared.length+loose.length)out.push({id:'project',title:'Project properties',rows:[...declared,...loose]});
 out.push({id:'own',title:'This part only',closed:true,rows:fields.all.map(row)});
 return out.filter(g=>g.rows.length);
}
/** Where a part is: the ends of a pipe or a beam, the place of a valve or support along its pipe. */
function place(p,env){
 const {c,route,record}=p,g=c.geometry||{},rows=[],one=env.one,target=one?env.target():null,move=(kind,more)=>()=>{const t=env.target();if(!t)throw Error('This part can not be moved here');return edit(t,{kind,...more});};
 const point=(key,label,q,set)=>KEYS.map(k=>({key:key+'.'+k,label:label+' '+k.toUpperCase(),axis:k,type:'number',digits:3,value:q[k],unit:undefined,fixed:!set,...(set?{all:(row,read)=>set(k,read(q[k])-q[k])}:{})}));
 // Without a known height the coordinates are only a proposal; whoever reads them has to see that.
 if(c.attributes?.['ENGINEERING-ELEVATION-STATUS']==='UNRESOLVED')rows.push(fixed('elevation','Elevation','Unresolved datum (provisional XYZ)'));
 const ends=p.steel?[route.nodes[0],route.nodes.at(-1)]:p.pipe?[routeNode(route,record.from),routeNode(route,record.to)]:null;
 if(ends?.every(n=>n&&KEYS.every(k=>Number.isFinite(n[k])))){
  const [a,b]=ends,d={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},len=Math.hypot(d.x,d.y,d.z),sure=!ends.some(n=>n.elevationBasis==='UNRESOLVED'),shift=end=>(k,by)=>edit(env.target(),{kind:'stretch',end,delta:{x:0,y:0,z:0,[k]:by}}),can=target?.can.stretch;
  rows.push({key:'length',label:sure?'Length':'Provisional length',type:'number',unit:'mm',value:len,above:0,total:true,source:{id:'calculated'},fixed:!can,help:'The start stays; the end moves along the pipe',...(can?{all:(row,read)=>{const by=read(len)-len;return edit(env.target(),{kind:'stretch',end:1,delta:{x:d.x/len*by,y:d.y/len*by,z:d.z/len*by}});}}:{})});
  if(one)rows.push(...point('start','Start',a,can?shift(0):null),...point('end','End',b,can?shift(1):null));
  if(p.pipe&&one){const od=effectivePipeSpecification(route,record).odMm;for(const [label,v] of [['Start',pipeEndpointDatums(a,b,od)],['End',pipeEndpointDatums(b,a,od)]])for(const k of ['CL','BOP','TOP'])rows.push(fixed(label+k,label+' '+k,v[k]??'Unresolved',{unit:v[k]===null?undefined:'mm',source:{id:'calculated'}}));}
 }else if(one){
  const at=target?.anchor||g.origin,slide=target?.slide;
  if(slide){const go=mm=>edit(env.target(),{kind:'move',delta:{x:slide.axis.x*mm,y:slide.axis.y*mm,z:slide.axis.z*mm}});rows.push({key:'before',label:slide.kind==='SUPPORT'?'From the start of the pipe':'Pipe before it',type:'number',unit:'mm',min:0,value:slide.before,all:(row,read)=>go(read(slide.before)-slide.before)},{key:'after',label:slide.kind==='SUPPORT'?'To the end of the pipe':'Pipe after it',type:'number',unit:'mm',min:0,value:slide.after,all:(row,read)=>go(slide.after-read(slide.after))});}
  if(at&&KEYS.every(k=>Number.isFinite(at[k])))rows.push(...point('at','Position',at,target?.can.move&&!slide?(k,by)=>edit(env.target(),{kind:'move',delta:{x:0,y:0,z:0,[k]:by}}):null));
 }
 return rows.length?{id:'place',title:'Geometry',rows}:null;
}
const edit=(target,intent)=>{if(!target)throw Error('This part can not be moved here');if(Object.values(intent.delta).every(v=>Math.abs(v)<1e-9))return {nothing:true};const c=partEditCommand(target,intent,{source:'property-grid'});return c.network?{networks:[c.network]}:{sends:[c.command]};};

/**
 * What the grid shows for picked parts of the model. `change(want)` opens the list of what follows from another size,
 * class or section; every other value is used at once.
 */
export function modelSubject({engine,components,resolver,change,pick,refresh=()=>{},basisCache={},by=''}){
 const model=engine.getState().model,routes=routeRecords(model.routes),index=partIndex(model,components),parts=components.map(c=>locate(model,routes,index,c)),ids=parts.map(p=>p.id),one=parts.length===1,key='model:'+ids.join(',');
 const piping=parts.filter(p=>p.route&&!p.steel&&p.c.type!=='SUPPORT').map(p=>p.ref),steel=[...new Set(parts.filter(p=>p.steel).map(p=>p.routeId))];
 let target,lines=null;const proposals=new Map();
 const env={model,engine,one,get basis(){return basisCache.model===model&&basisCache.key===key?basisCache:null;},get lines(){return lines??=new Set(parts.filter(p=>p.route&&!p.steel).map(p=>p.routeId)).size;},
  nextLine(route){if(!proposals.has(route.id))proposals.set(route.id,nextLineNumber(model,route));return proposals.get(route.id);},
  target(){return target===undefined?target=editablePart(model,[parts[0].c],[parts[0].ref].filter(Boolean)):target;}};
 // The lists come from the catalogue; the values stand there before the lists do.
 if(!env.basis){basisCache.model=model;basisCache.key=key;basisCache.PIPING=basisCache.STEEL=null;
  if(steel.length)try{basisCache.STEEL=steelBasis(model,steel);}catch{/* a member without a section still shows its values */}
  if(piping.length&&resolver)void pipingBasis(model,piping,resolver,{listsOnly:true}).then(b=>{if(basisCache.model===model&&basisCache.key===key){basisCache.PIPING=b;refresh();}}).catch(()=>{/* without a catalogue the values are shown without lists */});}
 return {key,parts,any:false,pick,title:shown=>shown.length===1?titleOf(shown[0]):shown.length+' parts',
  groups:p=>groupsOf(p,env).map(g=>({...g,rows:g.rows.map(r=>({...r,at:p,set:r.fixed?null:r.one||r.all}))})),
  async apply(row,input){
   const read=old=>input.clear?null:input.apply?input.apply(old):input.value===''?null:input.value,first=row.parts[0];if(engine.getState().model!==model)throw Error('The model changed meanwhile. Try again');
   if(first.one&&read(first.value)===null&&row.parts.some(x=>x.source?.id==='catalogue'))throw Error('This value comes from the catalogue. Type another value to go before it');
   const what=first.one?{commands:row.parts.map(x=>x.one(x.at,read(x.value)))}:first.all(row,read);
   if(what.nothing)return null;if(what.change){if(what.change.to&&!Object.values(what.change.to)[0])return null;if(change(what.change)===false)throw Error('Finish the open tool first');return null;}
   if(what.defaults){await useAsDefaults(engine,what.defaults);return 'Saved for new lines';}
   await commitTogether(engine,what,by);const n=row.parts.length;return row.label+' changed'+(n>1?' on '+n+' parts':'');
  }};
}
export const allRoomParts=list=>list.every(isRoomPart);
const titleOf=p=>p.kind+(p.route&&!p.steel?' of '+routeName(p.route):p.steel&&readSteelMember(p.c.attributes).mark?' '+readSteelMember(p.c.attributes).mark:'');
const LINE_KEYS=['size','schedule','odMm','wallThicknessMm','materialDensityKgM3',...linePropertyFields.map(([k])=>k)];
async function useAsDefaults(engine,routeId){
 const model=engine.getState().model,route=model.routes.find(r=>r.id===routeId),next={...model.projectDefaults};for(const k of LINE_KEYS)if(given(route.spec?.[k]))next[k]=route.spec[k];else delete next[k];
 await setDefaults(engine,next);
}
async function setDefaults(engine,next){
 const model=engine.getState().model,r=await engine.executeNetwork({type:'setProjectDefaults',values:next},{isCurrent:()=>engine.getState().model===model});if(!r)throw Error('The model changed meanwhile. Try again');
 keepOptions('pipe',{size:dnText(next.size)||'',schedule:String(next.schedule??''),rating:String(next.rating??'').replace(/\D/g,'')});return r;
}
/** With nothing picked: what the next line gets. */
export function defaultsSubject({engine,resolver,refresh=()=>{},cache={}}){
 const model=engine.getState().model,now=model.projectDefaults||{},lib=resolver?.library,shown=['size','schedule','rating','pipingClass','material','materialDensityKgM3','fluid','insulation','insulationThickness','temperature1C','pressure1KPa','pressure1Basis','corrosionAllowanceMm'];
 // The lists come from two tables of the catalogue. They are only fetched when somebody turns to the panel.
 const wake=()=>{if(cache.rows||cache.asked||!lib)return;cache.asked=true;void Promise.all(['PIPE','FLANGE'].map(f=>lib.loadFamily(f))).then(()=>{cache.rows={pipe:lib.rows('PIPE')||[],flange:lib.rows('FLANGE')||[]};refresh();}).catch(()=>{cache.rows={pipe:[],flange:[]};});};
 const uniq=(rows,k)=>[...new Set(rows.map(k).filter(given).map(String))].sort((a,b)=>Number(a)-Number(b)),pipe=cache.rows?.pipe||[],size=dnText(now.size),lists={size:uniq(pipe,r=>dnText(r.size)).map(v=>[v,'DN '+v]),schedule:uniq(pipe.filter(r=>!size||dnText(r.size)===size),r=>r.schedule).map(v=>[v,v]),rating:uniq((cache.rows?.flange||[]).filter(r=>!size||dnText(r.size)===size),r=>String(r.rating).replace(/\D/g,'')).map(v=>[v,'CL'+v])};
 const rows=shown.map(key=>{const f=PROJECT_DEFAULT_FIELDS[key],v=now[key],numeric=['number','positive','nonnegative'].includes(f.kind),base={...named(f.label),key,name:'New lines: '+f.label,source:given(v)?{id:'own',text:'Set for this project'}:{id:'none'},empty:true,clear:given(v)?'leave it open':undefined};
  return {...base,...(numeric?{type:'number',value:given(v)?Number(v):null,min:f.kind==='nonnegative'?0:null,above:f.kind==='positive'?0:null}:lists[key]?{type:'list',value:String((key==='size'?dnText(v):key==='rating'?String(v??'').replace(/\D/g,''):v)??''),options:[['','Not given'],...lists[key]]}:f.kind==='choice'?{type:'list',value:v??'',options:basisList}:{type:'text',value:v??'',options:used(model,key).map(x=>[x,x])}),set:true};});
 return {key:'defaults',wake,parts:[{id:'defaults',kind:'New lines'}],title:()=>'New lines',groups:()=>[{id:'defaults',title:'Values for the next line',rows}],
  async apply(row,input){const old=row.parts[0].value,v=input.clear?null:input.apply?input.apply(old):input.value,next={...engine.getState().model.projectDefaults};if(given(v))next[row.key]=v;else delete next[row.key];
   if(['size','schedule'].includes(row.key)){delete next.odMm;delete next.wallThicknessMm;}await setDefaults(engine,next);return row.label+' for new lines saved';}};
}
