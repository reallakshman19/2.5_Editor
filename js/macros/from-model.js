// The macro lines of a change that was made in Smart 2D Model, read from the engine command and the model before and after.
// What the macro language has no words for is null; the recorder then says so in the macro instead of leaving it out silently.
import {isSteelRoute} from '../../core/engineering/steel-member-edit.js';
import {readSteelMember} from '../../core/engineering/steel-member.js';
import {isTray} from '../../data/catalogue/steel-catalogue.js';
import {routeLineNumber} from '../../core/engineering/line-number.js';
import {solidAxes,localToModel,wallLine} from '../../core/engineering/shape-solid.js';
import {projectDimensionGuides} from '../../core/engineering/associative-dimension.js';
import {dimensionAxis} from '../../core/engineering/note-geometry.js';
import {num,opt,path,pickLine,pt,words} from './words.js';
const newIn=(after,before)=>{const had=new Set((before||[]).map(r=>r.id));return (after||[]).filter(r=>!had.has(r.id));};
const pipeText=route=>{const s=route.spec||{},line=routeLineNumber(route);return 'POLYLINE '+path(route.nodes)+opt('SIZE',s.size)+opt('SCHEDULE',s.schedule)+opt('CLASS',s.rating)+(s.odMm&&!s.schedule?opt('OD',num(s.odMm)):'')+opt('PIPELINE',line);};
const steelText=route=>{const m=readSteelMember(route.spec?.custom||{}),tray=Boolean(m.section&&isTray(m.section)),grade=m.grade||route.spec?.material||'',prefix=/^(\D*?)\d*$/.exec(m.mark||'')?.[1];
 return (tray?'TRAY ':'STEEL PROFILE ')+pt(route.nodes[0])+' '+pt(route.nodes.at(-1))+opt('SECTION',m.sectionId)+opt('GRADE',grade)+(m.rollDeg?opt('ROLL',num(m.rollDeg)):'')+opt('POINT',m.insertionPoint)+(tray?'':opt('PREFIX',prefix));};
function solidText(c){
 const g=c.geometry,material=opt('MATERIAL',c.attributes?.MATERIAL);
 if(g.kind==='WALL'){const [a,b]=wallLine(c);return 'WALL '+pt(a)+' '+pt(b)+opt('HEIGHT',num(g.heightMm))+opt('THICKNESS',num(g.thicknessMm))+material;}
 if(!['SLAB','EXTRUSION'].includes(g.kind)||!g.outline)return null;const axes=solidAxes(g);return (g.kind==='SLAB'?'SLAB ':'EXTRUDE ')+g.outline.map(([x,y])=>pt(localToModel(g,axes,[x,y,0]))).join(' ')+opt(g.kind==='SLAB'?'THICKNESS':'HEIGHT',num(g.heightMm))+material;
}
const GUIDES=new Set(['RECTANGLE','CIRCLE','ARC','POLYGON','ELLIPSE','HATCH','DIM_LINEAR','DIM_ALIGNED','DIM_RADIUS','MTEXT','LEADER']);
function guideText({guideType,points,options={}}){
 const type=String(guideType).toUpperCase(),at=points.map(p=>pt(p)).join(' ');if(type==='SPLINE')return 'SPLINE '+at;if(!GUIDES.has(type))return null;
 return type+' '+at+(type==='POLYGON'?opt('SIDES',options.sides):'')+(options.text?' '+words(options.text):'')+(type==='DIM_LINEAR'&&(options.axis||'X')!==dimensionAxis(...points)?opt('AXIS',options.axis||'X'):'')+opt('HEIGHT',options.height);
}
const TRANSFORM={mirror:t=>opt('PIVOT',pt(t.pivot))+opt('ANGLE',num(t.angle)),scale:t=>opt('PIVOT',pt(t.pivot))+opt('FACTOR',num(t.factor)),array:t=>opt('DELTA',pt(t.delta))+opt('COUNT',t.count),stretch:t=>opt('END',t.endpoint)+opt('POINT',pt(t.point)),trim:t=>opt('END',t.endpoint)+opt('POINT',pt(t.point)),extend:t=>opt('END',t.endpoint)+opt('POINT',pt(t.point)),break:t=>opt('POINT',pt(t.point)),offset:t=>opt('DISTANCE',num(t.distance)),explode:()=>'',
 join:()=>' WITH=PICKED2',matchprop:()=>' WITH=PICKED2',fillet:t=>' WITH=PICKED2'+opt('RADIUS',num(t.radius)),chamfer:t=>' WITH=PICKED2'+opt('DISTANCE1',num(t.distance1))+opt('DISTANCE2',num(t.distance2))};
/** What was done by clicks on guide lines, for one guide or for several. */
function clickText(e,pick){
 const all=words=>({lines:[pick(e.ids),...e.ids.map((_,i)=>'GUIDE_EDIT PICKED'+(i+1)+' '+words)]}),at=e.point?opt('AT',pt(e.point)):'';
 if(e.kind==='MIRROR')return all('MIRROR'+opt('FROM',pt(e.from))+opt('TO',pt(e.to))+opt('KEEP',e.keep?'YES':'NO'));
 if(e.kind==='SCALE'||e.kind==='ARRAY')return all(e.kind+TRANSFORM[e.kind.toLowerCase()](e));
 if(e.ids.length<2)return all(e.kind+at+(e.kind==='OFFSET'?opt('DISTANCE',num(e.distance)):''));
 const [a,b]=e.ids,one=a===b;return {lines:[pick(one?[a]:[a,b]),'GUIDE_EDIT PICKED1 '+e.kind+' WITH=PICKED'+(one?1:2)+at+(e.point2?opt('AT2',pt(e.point2)):'')+(e.kind==='FILLET'?opt('RADIUS',num(e.radius)):e.kind==='CHAMFER'?opt('DISTANCE1',num(e.distance1))+opt('DISTANCE2',num(e.distance2)):'')]};
}
const WAYS={translate:c=>'MOVE_PART @'+pt(c.delta),copy:c=>(c.count||1)===1?'COPY_PART @'+pt(c.delta):null,rotate:c=>'ROTATE_PART '+num(c.angle)+opt('PIVOT',pt(c.pivot))+opt('AXIS',c.axis),stretch:c=>'STRETCH_PART @'+pt(c.delta)+opt('END',c.end==='start'?0:1),delete:()=>'DELETE_PART',set:c=>c.values?.material&&Object.keys(c.values).length===1?'MATERIAL PICKED '+words(c.values.material):null};
/** An outlet with the dimensions of its catalogue row. Dimensions typed by hand and a branch pipe drawn with it have no words. */
function outletText(p,model){
 const o=p.outlet,row=o?.row,r=model.routes.find(r=>r.id===p.routeId),seg=r?.segments.find(s=>s.id===p.segmentId),at=id=>r.nodes.find(n=>n.id===id);
 if(!seg||!row||o.branchPipe||o.branchUseClass||o.bodyOdMm!==row.oletOdMm||o.boreMm!==row.oletHoleMm||o.riseMm!==row.oletHeightMm)return null;
 const a=at(seg.from),b=at(seg.to),f=p.stationMm/Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z),way=(k)=>a[k]+(b[k]-a[k])*f;
 return 'PLACE OLET '+pt({x:way('x'),y:way('y'),z:way('z')})+opt('TYPE',row.subtype)+opt('BRANCH',row.size)+opt(row.subtype==='WELDOLET'?'SCHEDULE':'CLASS',row.oletScheduleOrRating)+opt('DIRECTION',pt(o.direction));
}
/**
 * {lines, group}: with the same `group` as the step before, the lines take its place, as when a pipe goes on point by point.
 * `parts(model)` gives the parts as they are drawn. Null when there are no words for it.
 */
export function modelLines(command,before,after,parts){
 const list=command?.type==='ROUTE_PREPARED_TRANSACTION'?command.payload.commands:[command],net=command?.type==='NETWORK_TRANSACTION'?command.payload:null,first=list[0]||{},p=first.payload||{};
 const pick=ids=>{const all=parts(before),rows=ids.map(id=>all.find(c=>c.id===id)||all.find(c=>c.attributes?.ENGINEERING_ATTACHMENT_ID===id)||all.find(c=>c.type==='PIPE'&&c.attributes?.SEGMENT_ID===id));if(!rows.length||rows.some(r=>!r))throw Error('A changed part is not on the screen');return pickLine(rows);};
 if(net){
  if(net.type==='deleteParts')return {lines:[pick(net.parts.map(r=>r.id)),'DELETE_PART']};
  return null;
 }
 if(list.every(c=>['ROUTE_START','ROUTE_SEGMENT_ADD','ROUTE_POLYLINE_CREATE'].includes(c.type))){
  const id=p.routeId||newIn(after.routes,before.routes)[0]?.id,route=after.routes.find(r=>r.id===id);if(!route||route.nodes.length<2)return route?{lines:[],group:'route:'+id}:null;
  const begun=!before.routes.some(r=>r.id===id);return {lines:[pipeText(route),...((route.engineering||[]).some(e=>e.type==='ELBOW')?['AUTO_BEND']:[])],group:'route:'+id,...(begun?{}:{only:true})};
 }
 if(first.type==='EDIT_STEEL_MEMBERS')return p.operation==='add'?{lines:p.add.map(steelText)}:null;
 if(first.type==='EDIT_SOLIDS'){
  if(p.operation==='add'){const lines=p.components.map(solidText);return lines.every(Boolean)?{lines}:null;}
  if(p.operation==='opening'){const v=p.values;return {lines:[pick(p.ids),'OPENING '+v.kind+' WALL=PICKED1'+opt('ALONG',num(v.alongMm+v.widthMm/2))+opt('WIDTH',num(v.widthMm))+opt('HEIGHT',num(v.heightMm))+(v.kind==='DOOR'?'':opt('SILL',num(v.sillMm)))]};}
  const line=WAYS[p.operation]?.(p);return line?{lines:[pick(p.ids),line]}:null;
 }
 if(first.type==='GUIDE_CREATE'){const line=guideText({...p,guideType:p.guideType||'LINE'});return line?{lines:[line]}:null;}
 if(first.type==='GUIDE_ASSOCIATE'&&!p.replace&&p.association?.plane==='XY'){
  const made=newIn(after.guides,before.guides)[0],g=made&&projectDimensionGuides(after.routes,after.components,[made])[0]?.annotation;if(!g)return null;const [a,b]=g.definition,line=g.segments.find(s=>Math.hypot(s[0].x-a.x,s[0].y-a.y)>1e-6&&Math.hypot(s[0].x-b.x,s[0].y-b.y)>1e-6)||[a];
  return {lines:['DIM_ALIGNED '+[a,b,line[0]].map(q=>pt(q)).join(' ')+opt('HEIGHT',g.height)]};
 }
 if(first.type==='GUIDE_TRANSFORM'&&p.transform.kind==='replace')return clickText(p.transform.edit,pick);
 if(first.type==='GUIDE_TRANSFORM'){const t=p.transform,make=TRANSFORM[t.kind];return make?{lines:[pick([p.id,...(t.otherId?[t.otherId]:[])]),'GUIDE_EDIT PICKED1 '+t.kind.toUpperCase()+make(t)]}:null;}
 if(first.type==='GUIDE_MOVE'&&p.delta)return {lines:[pick([p.id]),'MOVE_PART @'+pt(p.delta)]};
 if(first.type==='GUIDE_DELETE')return {lines:[pick([p.id]),'DELETE_PART']};
 if(first.type==='DELETE_PIPE_ATTACHMENT')return {lines:[pick([p.id]),'DELETE_PART'+(p.heal?'':' HEAL=NO')]};
 if(first.type==='INSERT_PIPE_ATTACHMENT'&&p.component==='OLET'){const line=outletText(p,before);return line?{lines:[line]}:null;}
 if(first.type==='AUTO_BEND'||first.type==='AUTO_TEE')return {lines:[first.type]};
 return null;
}
