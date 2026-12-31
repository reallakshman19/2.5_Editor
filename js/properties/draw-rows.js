// The properties of drawing objects for the grid: general ones that every object has, and the geometry of each kind.
import {formatCadInspectorSections,computeEntityLength,computeEntityArea,buildColorPropertyPatch,buildLineTypePropertyPatch,buildTextFieldEditUpdates} from '../ui/cad/cad-inspector-adapter.js';
import {inspectorPoint3,inspectorPointPatch} from '../ui/cad/inspector-point3.js';
import {collectDocumentLayerEntries} from '../ui/cad/cad-layer-closure.js';
import {ChangeLayerCommand,ChangePropertiesCommand,EditTextCommand,EditGeometryCommand,GripEditCommand,CompositeCadCommand} from '../../core/commands/cad/index.js';
import {nativeMeasurementUnits} from '../../formats/dxf/native-units.js';
import {DXF_ACI_RGB,rgbToHex,resolveEntityStyle} from '../../formats/dxf/render/dxf-style-resolver.js';
import {openPalette} from './palette.js';
import {currentStyles,dimStyles,textStyles} from '../../geometry/cad/drawing-setup.js';
import {annotationScale,scaleText,SCALES} from '../../geometry/cad/sheet.js';
import {drawnTextHeight,newTextHeight,noteTextHeight} from '../../geometry/cad/dimension-size.js';
import {applyStyle} from '../sheets/style-plan.js';
import {SetDimensionStyleCommand,SetSetupCommand} from '../../core/commands/cad/index.js';
import {openStyles} from '../sheets/styles-window.js';
const NAMES={LINE:'Line',LWPOLYLINE:'Polyline',POLYLINE:'Polyline',CIRCLE:'Circle',ARC:'Arc',TEXT:'Text',MTEXT:'Multiline text',INSERT:'Block',DIMENSION:'Dimension',HATCH:'Hatch',ELLIPSE:'Ellipse',SPLINE:'Spline',LEADER:'Leader',POINT:'Point',SOLID:'Solid',ATTDEF:'Attribute definition'};
export const kindOfEntity=e=>{const t=String(e?.type||'').toUpperCase();return NAMES[t]||t||'Object';};
const COLORS=['Red','Yellow','Green','Cyan','Blue','Magenta','White/Black','Dark grey','Light grey'],WEIGHTS=[0,5,9,13,15,18,20,25,30,35,40,50,53,60,70,80,90,100,106,120,140,158,200,211],MAX_VERTICES=60;
const colorText=i=>i===256?'ByLayer':i===0?'ByBlock':i>=1&&i<=9?i+' '+COLORS[i-1]:'Index '+i,weightOptions=[['-1','ByLayer'],['-2','ByBlock'],['-3','Default'],...WEIGHTS.map(w=>[String(w),(w/100).toFixed(2)+' mm'])];
const deg=v=>v*180/Math.PI,rad=v=>v*Math.PI/180,turn=v=>((v%360)+360)%360,round=v=>Math.round(v*1e6)/1e6,up=v=>String(v||'').toUpperCase();
/** The value of one coordinate as the drawing shows it, and the change that gives it another one. */
const pointRows=(e,field,label,point,make)=>['x','y','z'].map(axis=>({key:field+'.'+axis,label:label+' '+axis.toUpperCase(),name:field+' '+axis.toUpperCase(),field:field+'.'+axis,axis,type:'number',value:point[axis]??0,digits:6,set:value=>make(axis,value,point)}));
const geometry=(e,updates)=>new EditGeometryCommand(e.id,updates);
const shownPoint=(e,field,label,raw)=>{const p=inspectorPoint3(e,field,raw);return pointRows(e,field,label,p,(axis,value,at)=>geometry(e,{[field]:inspectorPointPatch(e,field,at,axis,value)}));};
const num=(key,label,value,set,more={})=>({key,label,field:key,type:'number',value:Number(value)||0,set,...more}),fixed=(key,label,value,more={})=>({key,label,type:typeof value==='number'?'number':'text',value,fixed:true,...more});
function general(e,doc,layers,types){
 const s=e.style||{},index=s.colorIndex??256,own=s.trueColor!==null&&s.trueColor!==undefined,layer=e.layerId||e.layer||'0',from=v=>({id:v?'layer':'own'}),drawn=resolveEntityStyle(e,doc),line=up(s.lineType||'BYLAYER'),weight=String(s.lineWeight??-1);
 const props=patch=>new ChangePropertiesCommand([e.id],patch);
 return [
  {key:'layer',field:'layer',label:'Layer',type:'list',value:layer,options:layers,set:v=>new ChangeLayerCommand([e.id],v)},
  {key:'color',field:'color',label:'Color',type:'list',value:own?'true:'+s.trueColor:String(index),shown:own?rgbToHex(Number(s.trueColor)):colorText(index),dot:drawn?.colorHex||(drawn?.color!==undefined?rgbToHex(drawn.color):null)||'transparent',source:from(index===256&&!own),options:[...[256,0,1,2,3,4,5,6,7,8,9].map(i=>[String(i),colorText(i)]),...(!own&&index>9&&index<256?[[String(index),colorText(index)]]:[]),['…','More colours…']],more:openPalette,clear:index===256&&!own?undefined:'use the colour of the layer',
   set:v=>props(/^true:/.test(v)?{trueColor:Number(v.slice(5)),colorMode:'TRUECOLOR'}:buildColorPropertyPatch(v??256))},
  {key:'lineType',field:'lineType',label:'Linetype',type:'list',value:line,options:types,source:from(line==='BYLAYER'),clear:line==='BYLAYER'?undefined:'use the linetype of the layer',set:v=>props(buildLineTypePropertyPatch(v))},
  {key:'lineTypeScale',field:'lineTypeScale',label:'Linetype scale',type:'number',value:s.lineTypeScale??1,above:0,digits:6,set:v=>props({lineTypeScale:v})},
  {key:'lineWeight',field:'lineWeight',label:'Lineweight',type:'list',value:weight,options:weightOptions,source:from(weight==='-1'),clear:weight==='-1'?undefined:'use the lineweight of the layer',set:v=>{const w=Number(v??-1);return props({lineWeight:w,lineWeightMode:w===-1?'BYLAYER':w===-2?'BYBLOCK':w===-3?'DEFAULT':'EXPLICIT'});}},
  {key:'handle',label:'Handle',type:'text',value:e.handle||'—',fixed:true,many:false},
 ];
}
/** Rows that say more or do more than the older sheet: lengths, angles, diameters and positions that can be typed. */
function extra(e,unit){
 const g=e.geometry||{},t=up(e.type),r=Number(g.radius);
 if(t==='LINE'&&g.start&&g.end){
  const a=g.start,b=g.end,dx=b.x-a.x,dy=b.y-a.y,dz=(b.z||0)-(a.z||0),len=Math.hypot(dx,dy,dz),flat=Math.hypot(dx,dy);
  return {drop:['Length','Angle'],rows:[
   num('length','Length',len,v=>geometry(e,{end:{x:a.x+dx*v/len,y:a.y+dy*v/len,z:(a.z||0)+dz*v/len}}),{above:0,digits:6,unit,help:'The start point stays'}),
   num('lineAngle','Angle',turn(deg(Math.atan2(dy,dx))),v=>geometry(e,{end:{x:a.x+flat*Math.cos(rad(v)),y:a.y+flat*Math.sin(rad(v))}}),{unit:'°',digits:6,help:'The start point stays'}),
   fixed('dx','Delta X',round(dx)),fixed('dy','Delta Y',round(dy)),...(dz?[fixed('dz','Delta Z',round(dz))]:[])]};
 }
 if((t==='CIRCLE'||t==='ARC')&&r>0){
  const set=(f,min)=>v=>geometry(e,{radius:f(v)}),sweep=t==='ARC'?turn((g.endAngle??360)-(g.startAngle??0))||360:360;
  return {drop:['Diameter','Circumference','Area','Arc Length'],rows:[num('diameter','Diameter',2*r,set(v=>v/2),{above:0,digits:6,unit}),
   ...(t==='CIRCLE'?[num('circumference','Circumference',2*Math.PI*r,set(v=>v/2/Math.PI),{above:0,unit}),num('area','Area',Math.PI*r*r,set(v=>Math.sqrt(v/Math.PI)),{above:0,unit:unit+'²'})]
    :[fixed('arcLength','Arc length',rad(sweep)*r,{unit,total:true}),fixed('sweep','Total angle',sweep,{unit:'°'})])]};
 }
 if(t==='TEXT'||t==='MTEXT'||t==='POINT'){const p=t==='POINT'?g.point||g.position:t==='TEXT'&&g.alignmentPoint?g.alignmentPoint:g.insertionPoint||g.position;if(!p)return null;
  return {drop:['Position'],rows:pointRows(e,'position','Position',{x:p.x,y:p.y,z:p.z||0},(axis,v,at)=>new GripEditCommand(e.id,0,{...at,[axis]:v}))};}
 if(t==='INSERT'){const s=g.scale||{x:1,y:1,z:1};return {drop:['Scale'],rows:pointRows(e,'scale','Scale',s,(axis,v)=>{if(Math.abs(v)<1e-6)throw Error('A scale can not be 0');return geometry(e,{scale:{[axis]:v}});})};}
 return null;
}
function vertexRows(e){
 const t=up(e.type),list=t==='LWPOLYLINE'||t==='POLYLINE'?e.geometry?.vertices:null;if(!Array.isArray(list)||!list.length||list.length>MAX_VERTICES||(e.attributes?.flags&(16|64)))return [];
 return list.flatMap((p,i)=>['x','y'].map(axis=>({key:'v'+i+axis,label:'Vertex '+(i+1)+' '+axis.toUpperCase(),axis,type:'number',digits:6,value:p[axis],many:false,set:v=>new GripEditCommand(e.id,i,{x:p.x,y:p.y,z:p.z??0,[axis]:v})})));
}
/** The rows of the older sheet, so that every kind keeps all it had. */
function sheetRows(e,doc,bounds){
 const out=[],text=['TEXT','MTEXT'].includes(up(e.type)),more=extra(e,nativeMeasurementUnits(doc).unit),used=new Set();
 for(const r of formatCadInspectorSections(e,null,doc).slice(1).flatMap(s=>s.rows)){
  if(more?.drop.includes(r.label)||used.has(r.field||r.label))continue;used.add(r.field||r.label);
  const textUpdate=v=>new EditTextCommand(e.id,(text?buildTextFieldEditUpdates(e,r.field,v):null)||{[r.field]:v}),base={key:r.field||r.label,field:r.field,label:r.label,name:r.label};
  if(r.type==='point3'&&r.rawPoint)out.push(...pointRows(e,r.field,r.label.replace(/ \(X, Y, Z\)$/,''),r.rawPoint,(axis,v,at)=>{const patch=inspectorPointPatch(e,r.field,at,axis,v);if(!patch)throw Error('Enter a number');return geometry(e,{[r.field]:patch});}).filter(x=>(r.axes||['x','y','z']).includes(x.axis)).map(x=>({...x,fixed:!r.editable})));
  else if(!r.editable)out.push({...base,key:r.label,field:undefined,type:'text',value:r.value||'—',fixed:true,total:false,many:!['Raw DXF Text'].includes(r.label)});
  else if(r.type==='number'||r.type==='mtext-format-num'){const angle=/°$/.test(String(r.value));out.push({...base,type:'number',unit:angle?'°':undefined,value:r.rawValue===''?null:r.rawValue,empty:r.type!=='number',min:r.min===0.001||r.min===1e-8?null:r.min??null,above:r.min===0.001||r.min===1e-8?0:null,max:r.max??null,digits:6,
   set:v=>r.type!=='number'?textUpdate(v===null?'':v):text&&['height','rotation'].includes(r.field)?new EditTextCommand(e.id,r.isMTextRad?{rotation:rad(v)}:{[r.field]:v}):geometry(e,{[r.field]:v})});}
  else if(r.type==='boolean-select'||r.type==='mtext-format-bool')out.push({...base,type:'list',value:String(Boolean(r.rawValue)),options:[['true','Yes'],['false','No']],set:v=>r.type==='boolean-select'?geometry(e,{[r.field]:v==='true'}):textUpdate(v==='true')});
  else if(r.type==='geometry-select'||r.type==='style-select'){const styles=r.type==='style-select',now=String(r.rawValue??''),list=[...new Set([...(styles?['STANDARD']:[]),...(r.options||[]),...(styles?textStyles(doc).map(s=>s.name):[]),now].filter(Boolean))];out.push({...base,type:'list',value:now,options:list.map(v=>[v,v]),set:v=>styles?applyStyle(doc,bounds,'text',v,[e]):geometry(e,{[r.field]:v})});}
  else if(r.type==='mtext-strip-btn')out.push({...base,type:'button',value:null,text:'Remove formatting inside the text',set:()=>textUpdate(null)});
  else out.push({...base,type:up(e.type)==='MTEXT'?'long':'text',keep:true,empty:up(e.type)==='DIMENSION',hint:r.placeholder,value:String(r.rawValue??r.value??''),...(r.canUseMeasurement?{button:{label:'Use measurement',run:send=>send('')}}:{}),set:v=>textUpdate(v??'')});
 }
 if(up(e.type)==='DIMENSION'){const now=e.attributes.styleName||'',names=[...new Set(['',...dimStyles(doc).map(s=>s.name),...(doc.tables?.dimStyles?.orderedRecords||[]).map(r=>r.name),now])].filter(n=>n!==undefined);
  out.push({key:'dimStyle',field:'dimStyle',label:'Dimension style',type:'list',value:now,options:names.map(n=>[n,n||'No style']),set:v=>applyStyle(doc,bounds,'dim',v||'',[e])},num('dimTextHeight','Text height',drawnTextHeight(e,doc),v=>new SetDimensionStyleCommand([e.id],now,v),{above:0,digits:6,help:'In units of the drawing. Its style and the scale of the sheet give it at first'}));}
 const at=out.findIndex(r=>r.fixed),rows=more?.rows||[];if(up(e.type)==='LINE'||at<0)out.push(...rows);else out.splice(at,0,...rows);return out;
}
/** What the grid shows for the picked objects. `commit(command,ids)` is one undo step. */
export function drawSubject({session,entities,commit,pick}){
 const doc=session?.document;if(!doc)return null;const one=entities.length===1;
 const layers=[...new Set(['0',...collectDocumentLayerEntries(doc).map(l=>l.name)])].map(v=>[v,v]),types=[...new Set(['BYLAYER','BYBLOCK','CONTINUOUS',...(doc.tables?.lineTypes?.orderedRecords||[]).map(r=>up(r.name)).filter(Boolean)])].map(v=>[v,v==='BYLAYER'?'ByLayer':v==='BYBLOCK'?'ByBlock':v]);
 const unit=nativeMeasurementUnits(doc).unit,live=id=>{const e=session.getEntity(id);return e&&!e.state?.deleted?e:null;};
 // Older checks and macros know the fields of many objects under these names.
 const groups=e=>{const rows=general(e,doc,layers,types);if(!one)for(const r of rows)if(['layer','color','lineType'].includes(r.key))r.field='batch-'+r.key;const geo=sheetRows(e,doc,session.renderModel?.bounds),points=vertexRows(e);
  if(!one){const len=computeEntityLength(e),area=computeEntityArea(e);if(len>0&&!geo.some(r=>r.key==='length'))geo.push(fixed('length','Length',len,{unit}));if(area>0&&!geo.some(r=>/^area$/i.test(r.key)))geo.push(fixed('area','Area',area,{unit:unit+'²'}));for(const r of geo)if(['length','area'].includes(r.key))r.total=true;}
  return [{id:'general',title:'General',rows},{id:'geometry',title:'Geometry',rows:geo},...(points.length&&one?[{id:'vertices',title:'Vertices ('+points.length/2+')',closed:true,rows:points}]:[])].filter(g=>g.rows.length).map(g=>({...g,rows:g.rows.map(r=>({...r,part:e.id}))}));};
 return {key:'draw:'+doc.id+':'+entities.map(e=>e.id).join(','),parts:entities.map(e=>({id:e.id,kind:kindOfEntity(e),entity:e})),pick,
  title:shown=>shown.length===1?kindOfEntity(shown[0].entity):shown.length+' objects',
  groups:p=>groups(live(p.id)||p.entity),
  async apply(row,input){
   const commands=[],ids=[],[group,...key]=row.id.split('/');
   for(const p of row.parts){const e=live(p.part);if(!e)continue;const now=(group==='pinned'?groups(e):groups(e).filter(g=>g.id===group)).flatMap(g=>g.rows).find(r=>(r.key??r.label)===key.join('/'));if(!now?.set)continue;
    const value=input.clear?null:input.apply?input.apply(now.value):input.value,c=now.set(value);if(c){commands.push(c);ids.push(e.id);}}
   if(!commands.length)throw Error('These objects are not in the drawing any more');
   const layer=commands.every(c=>c instanceof ChangeLayerCommand)&&commands.length>1?new ChangeLayerCommand(ids,commands[0].targetLayer):null;
   const failed=await commit(commands.length===1?commands[0]:layer||new CompositeCadCommand(commands,'CHANGE_PROPERTIES','Change '+row.label.toLowerCase()+' of '+commands.length+' objects'),ids);
   if(failed!==true)throw Error(typeof failed==='string'?failed:'The drawing did not take this value');
   return row.label+' changed'+(ids.length>1?' on '+ids.length+' objects':'');
  }};
}
/** With nothing picked: what the next object gets, and what the drawing is. `cad` gives a change to the drawing. */
export function drawingSettings({session,refresh=()=>{},commit=null,cad=null}){
 const doc=session.document,layers=[...new Set(['0',...collectDocumentLayerEntries(doc).map(l=>l.name)])].map(v=>[v,v]),setup=()=>doc.setup||{},bounds=()=>session.renderModel?.bounds,unit=nativeMeasurementUnits(doc).unit;
 const styled=(key,label,list,now)=>({key,label,type:'list',set:true,value:now?.name||'',options:[['','No style'],...list.map(s=>[s.name,s.name])],change:v=>({...setup(),[key]:v||undefined})});
 const texts=()=>{const now=currentStyles(doc),scale=setup().scale,of=annotationScale(doc);return [styled('currentText','Text style',textStyles(doc),now.text),styled('currentDim','Dimension style',dimStyles(doc),now.dim),
  {key:'scale',label:'Texts are sized for',help:'Automatic takes the scale of the first sheet, or the one at which the drawing fits an A3 sheet',type:'list',set:true,value:scale?String(scale):'',options:[['',of&&!scale?scaleText(of)+' (sheet)':'Automatic'],...[...new Set([...SCALES,...(scale?[scale]:[])])].map(s=>[String(s),scaleText(s)])],change:v=>({...setup(),scale:v?Number(v):undefined})},
  fixed('noteHeight','Next text',round(noteTextHeight(doc,bounds(),[])),{unit,help:'How high the next note is in the drawing'}),fixed('dimHeight','Next dimension',round(newTextHeight(doc,bounds(),[])),{unit,help:'How high the text of the next dimension is in the drawing'}),
  ...(cad?[{key:'styles',label:'Styles',type:'button',value:null,text:'Text and dimension styles…',set:true}]:[])];};
 return {key:'draw-settings:'+doc.id,parts:[{id:'settings',kind:'Drawing'}],title:()=>'New objects',
  groups:()=>[{id:'current',title:'Values for the next object',rows:[{key:'currentLayer',label:'Current layer',type:'list',value:session.activeLayer||'0',options:layers,set:true},{key:'unit',label:'Drawing unit',type:'text',value:unit,fixed:true}]},{id:'texts',title:'Texts and dimensions',rows:texts()}],
  async apply(row,input){
   const key=row.id.split('/').at(-1);if(key==='currentLayer'){session.setActiveLayer(input.value);refresh();return null;}if(key==='styles'){openStyles({cad});return null;}
   const now=texts().find(r=>r.key===key);if(!now?.change||!commit)throw Error('This value can not be changed here');const done=await commit(new SetSetupCommand(now.change(input.value),'Change '+now.label.toLowerCase()));if(done!==true)throw Error(typeof done==='string'?done:'The drawing did not take this value');refresh();return row.label+' changed';
  }};
}
