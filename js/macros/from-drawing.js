// The macro lines of a change in 2D Draw, read from its command. Objects are named by kind and place, as they were before.
import {encodeCommand} from '../../runtime/cad/session-command-codec.js';
import {num,opt,path,pickLine,pt,words} from './words.js';
const same=(a,b)=>Math.abs(a-b)<1e-6,at=p=>pt(p,true);
function shape(e,layer){
 const g=e.geometry||{},a=e.attributes||{},on=e.layerId&&e.layerId!==layer?opt('LAYER',e.layerId):'';
 switch(String(e.type).toUpperCase()){
  case 'LINE':return 'LINE '+path([g.start,g.end],true)+on;
  case 'LWPOLYLINE':case 'POLYLINE':{
   const v=(g.vertices||[]).map(p=>({...p,z:p.z??g.elevation??0}));if(v.length<2||v.some(p=>p.bulge))return null;
   if(g.closed&&v.length===4&&(same(v[0].y,v[1].y)&&same(v[1].x,v[2].x)&&same(v[2].y,v[3].y)&&same(v[3].x,v[0].x)||same(v[0].x,v[1].x)&&same(v[1].y,v[2].y)&&same(v[2].x,v[3].x)&&same(v[3].y,v[0].y)))return 'RECTANGLE '+at(v[0])+' @'+num(v[2].x-v[0].x)+','+num(v[2].y-v[0].y)+on;
   return 'POLYLINE '+path(v,true)+(g.closed?' C':'')+on;}
  case 'CIRCLE':return 'CIRCLE '+at(g.center)+opt('R',num(g.radius))+on;
  case 'ARC':return 'ARC '+at(g.center)+opt('R',num(g.radius))+opt('START',num(g.startAngle))+opt('END',num(g.endAngle))+on;
  case 'ELLIPSE':{const m=g.majorAxis||g.majorAxisEndpoint;return m&&(g.startParam===undefined||same(g.startParam,0))?'ELLIPSE '+at(g.center)+' @'+num(m.x)+','+num(m.y)+opt('RATIO',g.ratio)+on:null;}
  case 'SPLINE':{const p=g.fitPoints?.length?g.fitPoints:g.controlPoints;return p?.length>1?'SPLINE '+p.map(at).join(' ')+on:null;}
  case 'MTEXT':case 'TEXT':return a.rotation?null:'MTEXT '+at(g.insertionPoint)+' '+words(a.text)+opt('H',num(a.height))+on;
  case 'RAY':case 'XLINE':return e.type+' '+at(g.point)+' @'+num(g.direction.x*1000)+','+num(g.direction.y*1000)+on;
  case 'DIMENSION':{const d=g.defPoints||{},kind=(a.dimType??0)&7;
   if(kind===5)return 'DIM_ANGULAR '+[d.p15,d.p13,d.p14,d.p10].map(at).join(' ')+opt('H',num(a.textHeight))+on;
   if(kind===6)return 'DIM_ORDINATE '+[d.p10,d.p13,d.p14].map(at).join(' ')+opt('AXIS',a.dimType&64?'X':'Y')+opt('H',num(a.textHeight))+on;
   return a.dimType===0||a.dimType===1?(a.dimType?'DIM_ALIGNED ':'DIM_LINEAR ')+[d.p13,d.p14,d.p11].map(at).join(' ')+on:null;}
  case 'INSERT':{const s=g.scale||{},kind=a.componentType;if(kind&&['VALVE','FLANGE','TEE','SUPPORT'].includes(kind))return kind+' '+at(g.insertionPoint)+opt('ROT',num(g.rotation||0))+opt('SIZE',a.size)+opt('RATING',a.rating)+opt('TYPE',a.subtype)+on;return a.blockName?'INSERT '+(/\s/.test(a.blockName)?words(a.blockName):a.blockName)+' '+at(g.insertionPoint)+opt('ROT',num(g.rotation||0))+opt('SCALE',num(s.x??1))+on:null;}
  case 'HATCH':{const b=g.boundaries?.[0],p=b?.points||b?.vertices;return g.boundaries?.length===1&&p?.length>2&&!p.some(q=>q.bulge)?'HATCH '+p.map(at).join(' ')+opt('PATTERN',a.patternName)+opt('ANGLE',num(a.angle??0))+opt('SCALE',num(a.scale??1))+on:null;}
 }
 return null;
}
/** `known(id)` gives {type, geometry} of an object as it was. Null when there are no words for the command. */
export function drawingLines(command,{known,layer='0'}){
 let wire;try{wire=encodeCommand(command);}catch{return null;}
 const pick=ids=>pickLine(ids.map(id=>{const e=known(id);if(!e)throw Error('An object is gone');return e;}),true),on=(ids,...lines)=>({lines:[pick([ids].flat()),...lines]});
 const one=({type,args:a})=>{switch(type){
  case 'CompositeCadCommand':{const rows=a[0].map(one);if(!rows.length||rows.some(r=>!r))return null;const texts=rows.flatMap(r=>r.lines);
   // The lines of one run belong together: one LINE with many points.
   if(a[0].length>1&&a[0].every(w=>w.type==='AddEntityCommand'&&w.args[0].type==='LINE')){const p=[a[0][0].args[0].geometry.start,...a[0].map(w=>w.args[0].geometry.end)];if(a[0].every((w,i)=>Math.hypot(w.args[0].geometry.start.x-p[i].x,w.args[0].geometry.start.y-p[i].y)<1e-6))return {lines:['LINE '+path(p,true)]};}
   if(a[0].length===2&&a[0][0].args[0]?.type==='LEADER'&&a[0][1].args[0]?.type==='MTEXT'){const l=a[0][0].args[0].geometry.vertices,t=a[0][1].args[0].attributes;return {lines:['LEADER '+at(l[0])+' '+at(l.at(-1))+' '+words(t.text)+opt('H',num(t.height))]};}
   return {lines:texts};}
  case 'AddEntityCommand':{if(a[0].type==='LEADER')return {lines:['']};const t=shape(a[0],layer);return t?{lines:[t]}:null;}
  case 'MoveEntitiesCommand':return on(a[0],'MOVE @'+pt({x:a[1],y:a[2],z:a[3]},true));
  case 'CopyEntitiesCommand':return on(a[0],'COPY @'+pt({x:a[1],y:a[2],z:a[3]},true));
  case 'RotateEntitiesCommand':return on(a[0],'ROTATE '+num(a[2])+' '+at(a[1]));
  case 'ScaleEntitiesCommand':return on(a[0],'SCALE '+(same(a[2].x,a[2].y)?num(a[2].x):num(a[2].x)+','+num(a[2].y))+' '+at(a[1]));
  case 'MirrorEntitiesCommand':return on(a[0],'MIRROR '+at(a[1])+' '+at(a[2]),...(a[3]?.eraseSource?['DELETE']:[]));
  case 'DeleteEntitiesCommand':return on(a[0],'DELETE');
  case 'OffsetCommand':return on(a[0].entityId,'OFFSET PICKED1 '+at(a[0].sidePoint)+opt('D',num(a[0].distance)));
  case 'TrimEntitiesCommand':return on(a[0].entityId,'TRIM PICKED1 '+at(a[0].clickPoint));
  case 'ExtendEntitiesCommand':return on(a[0].entityId,'EXTEND PICKED1 '+at(a[0].pickPoint));
  case 'BreakEntityCommand':return on(a[0].entityId,'BREAK PICKED1 '+at(a[0].point1)+(a[0].point2?' '+at(a[0].point2):''));
  case 'FilletCommand':case 'ChamferCommand':{const c=a[0],twice=c.entity1Id===c.entity2Id;return on(twice?c.entity1Id:[c.entity1Id,c.entity2Id],(type==='FilletCommand'?'FILLET':'CHAMFER')+' PICKED1 '+(twice?'PICKED1':'PICKED2')+(type==='FilletCommand'?opt('R',num(c.radius)):opt('D1',num(c.dist1))+opt('D2',num(c.dist2)))+(c.pick1?opt('PICK1',at(c.pick1)):'')+(c.pick2?opt('PICK2',at(c.pick2)):''));}
  case 'JoinCommand':return on(a[0],'JOIN '+a[0].map((_,i)=>'PICKED'+(i+1)).join(' '));
  case 'ExplodeCommand':return on(a[0],'EXPLODE '+a[0].map((_,i)=>'PICKED'+(i+1)).join(' '));
  case 'MatchPropertiesCommand':return on([a[0],...a[1]],'MATCHPROP '+[a[0],...a[1]].map((_,i)=>'PICKED'+(i+1)).join(' '));
  case 'ArrayEntitiesCommand':{const s=a[1]||{};return on(a[0],s.mode==='POLAR'?'ARRAY POLAR '+s.count+' '+at(s.center)+' '+num(s.fillAngleDeg??360)+(s.rotateItems===false?' NOROTATE':''):'ARRAY RECT '+[s.rows,s.cols,s.rowSpacing,s.colSpacing].map(num).join(' '));}
  case 'AutoBendPolylineCommand':return on(a[0].entityId,'AUTO_BEND PICKED1 '+a[0].vertexIndex+opt('R',num(a[0].radius)));
  case 'AutoTeeCommand':return on([a[0].headerId,a[0].branchId],'AUTO_TEE PICKED1 PICKED2');
  case 'ChangeLayerCommand':return on(a[0],'SET Layer '+words(a[1]));
  case 'CreateLayerCommand':return {lines:['LAYER_NEW '+(/\s/.test(a[0].name)?words(a[0].name):a[0].name)]};
 }return null;};
 try{const r=one(wire);return r&&{lines:r.lines.filter(Boolean)};}catch{return null;}
}
