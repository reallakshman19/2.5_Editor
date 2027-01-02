// What the Smart 2D Model commands of macro-smart-2d.js do. Every one goes through the same planning and the same engine
// command as its tool on the screen. Catalogue values come from the catalogue; what is missing is an error, never a guess.
import {dimensionAxis} from '../core/engineering/note-geometry.js';
import {createCommand,CommandTypes} from '../editor/command-types.js';
import {uid} from '../editor/route-engine-utils.js';
import {parseDraftCommandOrThrow} from '../editor/draft-command-parser.js';
import {parseMacroPointToken} from './macro-draft-parity.js';
import {parsePointComponents} from './macro-utils.js';
import {parseMacroRouteKv} from './macro-route-edit-results.js';
import {createRecordFinder,dnText} from '../core/engineering/part-change-records.js';
import {insertPipeAttachment} from '../core/engineering/pipe-attachments.js';
import {isVisualRouteCorner} from '../core/engineering/visual-route-corner.js';
import {FIRST_OPTIONS,placeFamilies,placeChoices,pipeFrames,pipeValues,placeCommands,tryOnPipe,freeRange,nextSupportName} from '../core/engineering/place-on-pipe.js';
import {pipingBasis,steelBasis,matchValues} from '../core/engineering/part-change-basis.js';
import {planPartChange} from '../core/engineering/part-change-plan.js';
import {planSteelChange,steelChangeRows} from '../core/engineering/steel-change-plan.js';
import {isSteelRoute} from '../core/engineering/steel-member-edit.js';
import {editablePart,partEditCommand} from '../core/engineering/part-edit.js';
import {isSolidRecord,solidName} from '../core/engineering/solid-edit.js';
import {shapeRecord,wallGeometry,outlineGeometry,isWall} from '../core/engineering/shape-solid.js';
import {openingPlace,openingValues,openingFits} from '../core/engineering/wall-openings.js';
import {SHAPE_VALUES,boxOutline} from '../core/engineering/shape-values.js';
import {NAMED_MATERIALS,anySolidMaterial} from '../core/engineering/named-materials.js';
import {createSteelMemberRoute} from '../core/engineering/steel-member.js';
import {nextSteelMark} from '../formats/dxf/semantic/steel-from-drawing.js';
import {isTray,steelSection} from '../data/catalogue/steel-catalogue.js';
import {kindName,partName,readableMessage} from '../core/engineering/part-names.js';
import {distanceText,areaText,outlineText} from '../core/engineering/measure.js';
import {guideMeasurement} from '../geometry/engineering-guide-line-edit.js';
import {partRefs,wholeScope,alikeScope,pickText} from '../js/edit/pick-scope.js';
import {pipeNear,along,endOf} from '../js/edit/pipe-axis.js';
import {autoBendRouteOp,autoTeeRouteOp} from '../js/tabs/viewer-route-ops.js';

const plural=(n,w)=>n+' '+w+(n===1?'':'s'),list=v=>String(v??'').split(',').map(x=>x.trim()).filter(Boolean),wordsOf=v=>String(v??'').replaceAll('_',' ').trim();
const has=v=>v!==undefined&&v!=='',isPoint=t=>Boolean(parsePointComponents(t))||/^(@?[\d.]+<|[XYZRD][+-]?[\d.])/i.test(t);
function num(v,name,{positive=false}={}){const n=Number(String(v??'').trim()||NaN);if(!Number.isFinite(n)||positive&&!(n>0))throw Error(name+' must be a '+(positive?'positive ':'')+'number');return n;}
function vector(v,name){const p=parsePointComponents(v);if(!p)throw Error('Enter '+name+' as x,y,z');return {x:p.x,y:p.y,z:p.z};}
/** Points one after the other: x,y,z from the working origin, @dx,dy,dz and lengths from the point before. */
function points(tokens,ctx){
 const out=[];let last=ctx.lastPoint||null;
 for(const t of tokens){const p=parsePointComponents(t)?parseMacroPointToken(t,{...ctx,lastPoint:last}):(({x,y,z})=>({x,y,z}))(parseDraftCommandOrThrow(t,last||ctx.workingOrigin||{x:0,y:0,z:0},{axisLock:'X'}).toPoint);out.push(p);last=p;}
 return out;
}
/** One engine, one command, and an answer in words. */
function session(ctx){
 const engine=ctx.getRouteEngine(),model=()=>engine.getState().model,components=()=>engine.getDerivedComponents();
 const done=(ok,message,extra={})=>{if(!ok||ok.applied===false)throw Error((ok?.warnings||[]).join('; ')||'Not changed');const warnings=engine.getState().diagnostics?.networkWarnings||[];return {message:message+(warnings.length?' · '+warnings.map(w=>readableMessage(w,engine.getRoutes(),engine.getInlineComponents())).join('; '):''),warnings:[],...extra};};
 return {ctx,engine,model,components,
  async send(type,payload,message,extra){return done(await engine.executeAsync(createCommand(type,payload,{source:'macro-smart-2d'})),message,extra);},
  async network(command,message){return done(await engine.executeNetwork({...command,by:'macro-smart-2d'}),message);},
  async prepared(commands,message){return done(await engine.executePrepared(commands.map(c=>({...c,meta:{...c.meta,source:'macro-smart-2d'}}))),message);},
  resolver(){const r=ctx.getCatalogueResolver?.();if(!r)throw Error('The catalogue is not available here. Run this in the macro terminal of the page');return r;},
  /** The parts behind the names in a line: the id of a part, pipe, line, fitting or guide, or what is picked on the screen. */
  parts(ids,opts={}){
   const all=components(),wanted=ids?.length?ids:ctx.getSelection?.()||[];if(!wanted.length)throw Error('Name a part, or pick one first. LIST shows the names');
   return [...new Set(wanted.map(id=>{
    const mine=all.filter(c=>!has(opts.ROUTE)||c.attributes?.ROUTE_ID===opts.ROUTE||c.id===id),by=k=>mine.filter(c=>c.attributes?.[k]===id),lines=by('ROUTE_ID'),found=mine.find(c=>c.id===id)||by('ENGINEERING_ATTACHMENT_ID')[0]||by('SEGMENT_ID').find(c=>['PIPE','STEEL-MEMBER'].includes(c.type))||lines.find(c=>['PIPE','STEEL-MEMBER'].includes(c.type));
    if(!found)throw Error('There is no part '+id+(has(opts.ROUTE)?' in '+opts.ROUTE:'')+'. LIST shows the names');return found;
   }))];
  },
  guide(id){const g=(model().guides||[]).find(g=>g.id===id);if(!g)throw Error('There is no guide '+id);return g;},
 };
}
/** The fitting whose body holds this point, by name. */
function partAt(s,p){
 const off=(a,b)=>{const d={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},l=d.x**2+d.y**2+d.z**2,f=l?Math.max(0,Math.min(1,((p.x-a.x)*d.x+(p.y-a.y)*d.y+(p.z-a.z)*d.z)/l)):0;return Math.hypot(a.x+d.x*f-p.x,a.y+d.y*f-p.y,a.z+d.z*f-p.z);};
 const c=s.components().find(({type,geometry:g})=>!['PIPE','SUPPORT','GUIDE'].includes(type)&&g?.ep1&&g.ep2&&(g.cp?Math.min(off(g.ep1,g.cp),off(g.cp,g.ep2)):off(g.ep1,g.ep2))<=1);if(!c)return '';
 const route=s.engine.getRoutes().find(r=>r.id===c.attributes?.ROUTE_ID);return partName(route,c.attributes?.ENGINEERING_ATTACHMENT_ID||c.id,c);
}
function branchDirection(opts,frame){
 const d=String(opts.DIRECTION||'').toUpperCase(),level=Math.abs(frame.axis.z)<.999;if(!d)throw Error('Say where the branch goes: DIRECTION=x,y,z, UP or DOWN');
 if(['UP','DOWN'].includes(d)&&!level)throw Error('On an upright pipe give DIRECTION=x,y,z');return d==='UP'?{x:0,y:0,z:1}:d==='DOWN'?{x:0,y:0,z:-1}:vector(opts.DIRECTION,'DIRECTION');
}
/** A weldolet, sockolet or thredolet on a pipe, with the outside diameter, hole and height of its catalogue row. */
async function outlet(s,opts,frame,stationMm){
 const type=String(opts.TYPE||'WELDOLET').toUpperCase(),kinds=['WELDOLET','SOCKOLET','THREDOLET'];if(!kinds.includes(type))throw Error('TYPE must be one of '+kinds.join(', '));if(!has(opts.BRANCH))throw Error('Say how large the branch is: BRANCH=50');
 const direction=branchDirection(opts,frame),l=Math.hypot(direction.x,direction.y,direction.z),along=(direction.x*frame.axis.x+direction.y*frame.axis.y+direction.z*frame.axis.z)/l;if(!(Math.abs(along)<1e-6))throw Error('An outlet stands square on its pipe. This DIRECTION does not');
 const resolver=s.resolver(),finder=createRecordFinder(resolver);await finder.prepare(['PIPE','OLET']);
 const host=pipeValues(frame.route,frame.segment),bare=v=>String(v??'').toUpperCase().replace(/^(?:SCH(?:EDULE)?|CL(?:ASS)?)[\s.]*/,''),branch=dnText(opts.BRANCH),all=resolver.library.rows('OLET').filter(r=>r.subtype===type),here=all.filter(r=>dnText(r.size)===branch&&[r.oletOdMm,r.oletHoleMm,r.oletHeightMm].every(v=>v>0));
 const name=kindName('OLET',{subtype:type});if(!here.length)throw Error('The catalogue has no '+name.toLowerCase()+' DN '+opts.BRANCH+' with its dimensions. It has DN '+[...new Set(all.map(r=>dnText(r.size)))].sort((a,b)=>a-b).join(', '));
 // A weldolet goes by the wall of the branch, which is that of the pipe unless the line says so. The others go by their class.
 const said=opts.CLASS??opts.RATING??opts.SCHEDULE,want=has(said)?bare(said):type==='WELDOLET'?host.schedule:'',names=new Set([want,...(want?finder.twins(branch,want):[]).map(bare)]),fits=here.filter(r=>names.has(bare(r.oletScheduleOrRating))),choice=[...new Set(here.map(r=>r.oletScheduleOrRating))],key=type==='WELDOLET'?'SCHEDULE':'CLASS';
 const row=fits[0]??(choice.length===1&&!has(said)?here[0]:null);if(!row)throw Error((want?'There is no '+name.toLowerCase()+' DN '+branch+' '+want+'. ':'')+'Say which one: '+key+'= one of '+choice.map(bare).join(', '));
 const id=opts.ID||'part:'+globalThis.crypto.randomUUID(),command=createCommand(CommandTypes.INSERT_PIPE_ATTACHMENT,{component:'OLET',id,routeId:frame.route.id,segmentId:frame.segment.id,stationMm,outlet:{row,bodyOdMm:row.oletOdMm,boreMm:row.oletHoleMm,riseMm:row.oletHeightMm,direction:{x:direction.x/l,y:direction.y/l,z:direction.z/l}}},{source:'macro-smart-2d'});
 const trial=structuredClone(frame.route),made=insertPipeAttachment(trial,{...command.payload});if(made.type!=='OLET')throw Error(/another/.test(made.warning||'')?'Another outlet is too close to this place':name+' DN '+branch+' does not fit on this pipe DN '+(host.size||'?')+(host.size&&host.schedule?'':'. Give the pipe its size and schedule first'));
 const face=trial.nodes.find(n=>n.id===made.ports.runOut);s.ctx.lastPoint={x:face.x,y:face.y,z:face.z};
 return s.prepared([command],name+' DN '+branch+' '+row.oletScheduleOrRating+' placed at '+Math.round(stationMm*10)/10+' mm of '+frame.segment.id+'. Its open end is at '+['x','y','z'].map(k=>Math.round(face[k]*10)/10).join(','));
}
const COMMANDS={
 async PLACE(s,{opts,values}){
  const kind=String(values[0]||opts.KIND||'').toUpperCase();if(!['VALVE','FLANGE','TEE','OLET','REDUCER','SUPPORT'].includes(kind))throw Error('Usage: PLACE VALVE|FLANGE|TEE|OLET|REDUCER|SUPPORT SEGMENT=id STATION=mm, or x,y,z on the pipe [TYPE= BRANCH= DIRECTION= ROUTE=]');
  const frames=pipeFrames(s.model()).filter(f=>!has(opts.ROUTE)||f.route.id===opts.ROUTE);let frame,stationMm;
  if(has(opts.SEGMENT)){frame=frames.find(f=>f.segment.id===opts.SEGMENT);if(!frame)throw Error('There is no pipe '+opts.SEGMENT+(has(opts.ROUTE)?' in '+opts.ROUTE:''));stationMm=has(opts.STATION)?num(opts.STATION,'STATION'):frame.length/2;}
  else{const at=values[1]||opts.AT;if(!at)throw Error('Say where: SEGMENT=id STATION=mm, or a point x,y,z on a pipe');const p=points([at],s.ctx)[0],near=pipeNear(frames,p,1);if(!near){const there=partAt(s,p);throw Error(there?'At '+at+' is already '+there+'. Give a point on the pipe beside it':'There is no pipe at '+at);}frame=near.frame;stationMm=near.stationMm;}
  if(!(stationMm>=0&&stationMm<=frame.length))throw Error('STATION must be between 0 and '+Math.round(frame.length*10)/10+' mm on this pipe');
  if(kind==='OLET')return outlet(s,opts,frame,stationMm);
  const resolver=s.resolver(),finder=createRecordFinder(resolver),host=pipeValues(frame.route,frame.segment);await finder.prepare(placeFamilies(kind).filter(f=>f!=='FITTING').concat(kind==='TEE'?['TEE']:kind==='FLANGE'?['CAP']:[]));
  const given={type:opts.TYPE&&opts.TYPE.toUpperCase(),ends:opts.ENDS,joint:opts.JOINT&&opts.JOINT.toUpperCase(),branch:opts.BRANCH,flat:opts.FLAT&&opts.FLAT.toUpperCase(),shoe:opts.SHOE===undefined?undefined:/^(NO|NONE|FALSE|0|)$/i.test(opts.SHOE)?'':'SHOE',size:opts.SIZE,schedule:opts.SCHEDULE,rating:opts.CLASS??opts.RATING,gasketMm:has(opts.GASKET_MM)?num(opts.GASKET_MM,'GASKET_MM',{positive:true}):undefined},options={...FIRST_OPTIONS};
  for(const [k,v] of Object.entries(given))if(v!==undefined)options[k]=v;
  // The screen offers ends as a list; a macro may name them in short, for example ENDS=BW.
  const first=placeChoices(kind,options,host,{resolver,finder}),end=first.fields.find(f=>f.key==='ends');if(end&&has(opts.ENDS)){const want=opts.ENDS.toUpperCase(),o=end.options.find(([v,t])=>v===want||v.split('|').includes(want)||t.toUpperCase()===want);if(o)options.ends=o[0];}
  const c=placeChoices(kind,options,host,{resolver,finder});
  for(const f of c.fields)if(has(given[f.key])&&!f.number&&f.value!==options[f.key])throw Error(String(given[f.key])+' is not offered here. Choose one of: '+f.options.map(([v,t])=>v||t).join(', '));
  if(c.problem)throw Error(c.problem);let fitting=c.fitting,nodeId=null,direction=null;
  if(fitting.atEnd){
   const parts=s.components(),own='route:'+frame.route.id+':seg:'+frame.segment.id,open=[frame.a,frame.b].map(n=>endOf(n,parts,own).open),far=stationMm>frame.length/2,i=open[far?1:0]?far:open[far?0:1]?!far:null;if(i===null)throw Error('Both ends of this pipe are joined');
   nodeId=(i?frame.b:frame.a).id;stationMm=i?frame.length-fitting.lengthMm/2:fitting.lengthMm/2;
  }else{
   const range=freeRange(frame.length,fitting);if(!range)throw Error(fitting.name+' needs '+Math.round(fitting.lengthMm)+' mm, this pipe has '+Math.round(frame.length)+' mm');
   if(stationMm<range.min||stationMm>range.max)throw Error('STATION must be between '+Math.ceil(range.min)+' and '+Math.floor(range.max)+' mm for this '+fitting.name);
  }
  if(kind==='TEE')direction=branchDirection(opts,frame);
  if(kind==='SUPPORT')fitting={...fitting,payload:{...fitting.payload,supportName:opts.NAME||nextSupportName(s.model())}};
  const chosen=Object.fromEntries(c.fields.map(f=>[f.key,f.value])),commands=placeCommands({frame,stationMm,fitting,host,values:chosen,id:opts.ID||'part:'+globalThis.crypto.randomUUID(),direction,nodeId}),trial=tryOnPipe(frame,commands),say=t=>readableMessage(t,s.engine.getRoutes(),s.engine.getInlineComponents());if(trial.problem)throw Error(say(trial.problem));
  s.ctx.lastPoint=along(frame,stationMm);return s.prepared(commands,fitting.name+(fitting.parts?' with '+fitting.parts:'')+' placed '+(nodeId?'at the open end':'at '+Math.round(stationMm*10)/10+' mm')+' of '+frame.segment.id);
 },
 STEEL:(s,a)=>members(s,a,false),TRAY:(s,a)=>members(s,a,true),
 async WALL(s,{opts,values}){
  const v=SHAPE_VALUES.WALL,p=points(values,s.ctx).map(q=>({...q,z:has(opts.LEVEL)?num(opts.LEVEL,'LEVEL'):q.z}));if(p.length<2)throw Error('Usage: WALL x,y,z x,y,z … [HEIGHT=2700 THICKNESS=150 MATERIAL=Plaster LEVEL=0]');
  const size={heightMm:has(opts.HEIGHT)?num(opts.HEIGHT,'HEIGHT',{positive:true}):v.heightMm,thicknessMm:has(opts.THICKNESS)?num(opts.THICKNESS,'THICKNESS',{positive:true}):v.thicknessMm},material=materialOf(opts,v);
  s.ctx.lastPoint=p.at(-1);return addSolids(s,p.slice(1).map((b,i)=>shapeRecord('shape:'+globalThis.crypto.randomUUID(),wallGeometry(p[i],b,size),{material})),plural(p.length-1,'wall')+' added');
 },
 SLAB:(s,a)=>outline(s,a,'SLAB'),EXTRUDE:(s,a)=>outline(s,a,'EXTRUSION'),
 async REVOLVE(s,{opts,values}){
  const pts=values.map(v=>v.split(',').map(Number)).filter(p=>p.length>=2&&p.every(Number.isFinite));
  if(pts.length<2)throw Error('Usage: REVOLVE r1,z1 r2,z2 … [ORIGIN=x,y,z XAXIS= YAXIS= ZAXIS= PHI=360 SEGMENTS=36 MATERIAL=]');
  const v=SHAPE_VALUES.REVOLVE,o=has(opts.ORIGIN)?vector(opts.ORIGIN,'ORIGIN'):{x:0,y:0,z:0};
  const xAxis=has(opts.XAXIS)?vector(opts.XAXIS,'XAXIS'):{x:1,y:0,z:0},zAxis=has(opts.ZAXIS)?vector(opts.ZAXIS,'ZAXIS'):{x:0,y:0,z:1};
  return addSolids(s,[shapeRecord('shape:'+globalThis.crypto.randomUUID(),{kind:'REVOLVE',origin:o,xAxis,zAxis,profile:pts,phiStartDeg:has(opts.PHISTART)?num(opts.PHISTART,'PHISTART'):0,phiLengthDeg:has(opts.PHI)?num(opts.PHI,'PHI',{positive:true}):v.phiLengthDeg,segments:has(opts.SEGMENTS)?num(opts.SEGMENTS,'SEGMENTS',{positive:true}):v.segments},{name:opts.NAME?wordsOf(opts.NAME):undefined,material:materialOf(opts,v)})],'Revolve added');
 },
 async TUBE(s,{opts,values}){
  const pts=values.map(v=>v.split(',').map(Number)).filter(p=>p.length>=3&&p.slice(0,3).every(Number.isFinite));
  if(pts.length<2)throw Error('Usage: TUBE x1,y1,z1 x2,y2,z2 … [RADIUS=140 BEND=280 MODE=fillet_elbow|catmull_rom MATERIAL=]');
  const v=SHAPE_VALUES.TUBE,o=has(opts.ORIGIN)?vector(opts.ORIGIN,'ORIGIN'):{x:0,y:0,z:0};
  return addSolids(s,[shapeRecord('shape:'+globalThis.crypto.randomUUID(),{kind:'TUBE',origin:o,xAxis:{x:1,y:0,z:0},zAxis:{x:0,y:0,z:1},path:pts,radiusMm:has(opts.RADIUS)?num(opts.RADIUS,'RADIUS',{positive:true}):v.radiusMm,bendRadiusMm:has(opts.BEND)?num(opts.BEND,'BEND',{positive:true}):v.bendRadiusMm,cornerMode:opts.MODE==='catmull_rom'?'catmull_rom':'fillet_elbow',closed:/^(1|true|yes)$/i.test(opts.CLOSED||'')},{name:opts.NAME?wordsOf(opts.NAME):undefined,material:materialOf(opts,v)})],'Tube added');
 },
 async COIL(s,{opts,values}){
  const v=SHAPE_VALUES.COIL,o=values[0]?points([values[0]],s.ctx)[0]:{x:0,y:0,z:0};
  return addSolids(s,[shapeRecord('shape:'+globalThis.crypto.randomUUID(),{kind:'COIL',origin:o,xAxis:{x:1,y:0,z:0},zAxis:has(opts.ZAXIS)?vector(opts.ZAXIS,'ZAXIS'):{x:0,y:0,z:1},radiusMm:has(opts.RADIUS)?num(opts.RADIUS,'RADIUS',{positive:true}):v.radiusMm,wireRadiusMm:has(opts.WIRE)?num(opts.WIRE,'WIRE',{positive:true}):v.wireRadiusMm,heightMm:has(opts.HEIGHT)?num(opts.HEIGHT,'HEIGHT',{positive:true}):v.heightMm,turns:has(opts.TURNS)?num(opts.TURNS,'TURNS',{positive:true}):v.turns},{name:opts.NAME?wordsOf(opts.NAME):undefined,material:materialOf(opts,v)})],'Coil added');
 },
 async MESH_GRID(s,{opts,values}){
  const v=SHAPE_VALUES.MESH_GRID,o=values[0]?points([values[0]],s.ctx)[0]:{x:0,y:0,z:0};
  return addSolids(s,[shapeRecord('shape:'+globalThis.crypto.randomUUID(),{kind:'MESH_GRID',origin:o,xAxis:has(opts.XAXIS)?vector(opts.XAXIS,'XAXIS'):{x:1,y:0,z:0},zAxis:has(opts.ZAXIS)?vector(opts.ZAXIS,'ZAXIS'):{x:0,y:0,z:1},widthMm:has(opts.WIDTH)?num(opts.WIDTH,'WIDTH',{positive:true}):v.widthMm,depthMm:has(opts.DEPTH)?num(opts.DEPTH,'DEPTH',{positive:true}):v.depthMm,heightMm:has(opts.HEIGHT)?num(opts.HEIGHT,'HEIGHT',{positive:true}):v.heightMm},{name:opts.NAME?wordsOf(opts.NAME):undefined,material:materialOf(opts,v)})],'Mesh grid added');
 },
 async OPENING(s,{opts,values}){
  const kind=String(values[0]||opts.KIND||'DOOR').toUpperCase(),size=SHAPE_VALUES.OPENING[kind];if(!size)throw Error('OPENING needs DOOR, WINDOW or OPENING');const [wall]=s.parts(list(opts.WALL),{});if(!isWall(wall))throw Error('OPENING needs WALL=id of a wall');
  const width=has(opts.WIDTH)?num(opts.WIDTH,'WIDTH',{positive:true}):size.widthMm,at=openingPlace(wall,num(opts.ALONG,'ALONG, the distance of its middle from the start of the wall,'),width);if(at===null)throw Error('This wall is too short for '+width+' mm');
  const v=openingValues(kind,{alongMm:at,widthMm:width,sillMm:kind==='DOOR'?0:has(opts.SILL)?num(opts.SILL,'SILL'):size.sillMm,heightMm:has(opts.HEIGHT)?num(opts.HEIGHT,'HEIGHT',{positive:true}):size.heightMm}),wrong=openingFits(wall,v);if(wrong)throw Error(wrong);
  return s.send(CommandTypes.EDIT_SOLIDS,{operation:'opening',ids:[wall.id],openingId:'opening:'+globalThis.crypto.randomUUID(),values:v},kind.toLowerCase()+' made in '+solidName(wall));
 },
 async MATERIAL(s,{values,opts}){
  const name=wordsOf(opts.NAME||values.at(-1)),row=anySolidMaterial(name);if(!row)throw Error('Choose one of: '+NAMED_MATERIALS.map(m=>m.name).join(', '));
  const parts=s.parts(values.length>1?list(values[0]):[]);if(!parts.every(isSolidRecord))throw Error('MATERIAL works on walls, slabs and objects');return s.send(CommandTypes.EDIT_SOLIDS,{operation:'set',ids:parts.map(p=>p.id),values:{material:row.name}},row.name+' given to '+plural(parts.length,'part'));
 },
 CHANGE:(s,{opts,values})=>change(s,s.parts(list(values[0]),opts),wanted(opts),opts),
 async SWAP(s,{opts,values}){if(!has(opts.TYPE))throw Error('Usage: SWAP id TYPE=BALL [ROUTE=]');return change(s,s.parts(list(values[0]),opts),{subtype:opts.TYPE.toUpperCase()},{SCOPE:'PARTS',...opts});},
 async MATCH(s,{opts,values}){
  if(!has(opts.FROM))throw Error('Usage: MATCH id FROM=id');const [from]=s.parts([opts.FROM]),[ref]=partRefs(s.model(),[from]),want=ref&&await matchValues(s.model(),ref,from.type,s.resolver());if(!want)throw Error(opts.FROM+' has no values to copy. Name a pipe, a fitting or steel');
  const parts=s.parts(list(values[0]),opts);return change(s,parts,want.to,{SCOPE:want.group==='STEEL'?'PICKED':'PARTS',...opts});
 },
 MOVE_PART:(s,a)=>edit(s,a,'move'),COPY_PART:(s,a)=>edit(s,a,'copy'),ROTATE_PART:(s,a)=>edit(s,a,'rotate'),STRETCH_PART:(s,a)=>edit(s,a,'stretch'),DELETE_PART:(s,a)=>edit(s,a,'delete'),
 async GUIDE_EDIT(s,{opts,values}){
  const g=s.guide(values[0]),kind=String(values[1]||'').toLowerCase(),n=(k,o)=>num(opts[k],k,o),at=k=>vector(opts[k],k);let transform;
  switch(kind){
   case 'mirror':transform={kind,pivot:at('PIVOT'),angle:n('ANGLE')};break;
   case 'scale':transform={kind,pivot:at('PIVOT'),factor:n('FACTOR',{positive:true})};break;
   case 'array':transform={kind,delta:at('DELTA'),count:n('COUNT',{positive:true})};break;
   case 'stretch':case 'trim':case 'extend':transform={kind,endpoint:n('END'),point:at('POINT')};break;
   case 'break':transform={kind,point:at('POINT')};break;
   case 'offset':transform={kind,distance:n('DISTANCE')};break;
   case 'join':case 'matchprop':transform={kind,otherId:s.guide(opts.WITH||opts.FROM).id};break;
   case 'fillet':transform={kind,otherId:s.guide(opts.WITH).id,radius:n('RADIUS',{positive:true})};break;
   case 'chamfer':transform={kind,otherId:s.guide(opts.WITH).id,distance1:n('DISTANCE1',{positive:true}),distance2:n(has(opts.DISTANCE2)?'DISTANCE2':'DISTANCE1',{positive:true})};break;
   case 'explode':transform={kind};break;
   default:throw Error('Usage: GUIDE_EDIT id MIRROR PIVOT= ANGLE= | SCALE PIVOT= FACTOR= | ARRAY DELTA= COUNT= | STRETCH|TRIM|EXTEND END=0|1 POINT= | BREAK POINT= | OFFSET DISTANCE= | JOIN|MATCHPROP WITH= | FILLET WITH= RADIUS= | CHAMFER WITH= DISTANCE1= DISTANCE2= | EXPLODE');
  }
  const copies=kind==='array'?transform.count:['break','fillet','chamfer'].includes(kind)?1:kind==='explode'?(g.planar?.vertices.length??(g.path?.definition.length??1)-1)-1:0;if(kind==='array'&&(!Number.isInteger(copies)||copies>1000))throw Error('COUNT must be a whole number up to 1000');
  return s.send(CommandTypes.GUIDE_TRANSFORM,{id:g.id,transform,...(copies>0?{copyIds:Array.from({length:copies},()=>uid('guide'))}:{})},'Guide '+g.id+': '+kind+' done');
 },
 RECTANGLE:(s,a)=>guide(s,a,'RECTANGLE',2),RECT:(s,a)=>guide(s,a,'RECTANGLE',2),ELLIPSE:(s,a)=>guide(s,a,'ELLIPSE',3),
 POLYGON:(s,a)=>guide(s,a,'POLYGON',2,{sides:num(a.opts.SIDES,'SIDES',{positive:true})}),
 CIRCLE(s,{opts,values}){
  const [center]=points(values.slice(0,1),s.ctx),given=opts.R??opts.RADIUS??(values[1]&&!parsePointComponents(values[1])?values[1]:undefined),p=has(given)?{...center,x:center.x+num(given,'The radius',{positive:true})}:points(values.slice(0,2),s.ctx)[1];if(!center||!p)throw Error('Usage: CIRCLE x,y,z R=radius, or a point on the circle');
  return createGuide(s,'CIRCLE',[center,p]);
 },
 ARC:(s,a)=>guide(s,a,'ARC',3),
 MTEXT:(s,a)=>note(s,a,'MTEXT'),LEADER:(s,a)=>note(s,a,'LEADER'),DIM_LINEAR:(s,a)=>note(s,a,'DIM_LINEAR',3),DIM_ALIGNED:(s,a)=>note(s,a,'DIM_ALIGNED',3),DIM_RADIUS:(s,a)=>note(s,a,'DIM_RADIUS',2),HATCH:(s,a)=>note(s,a,'HATCH'),
 async DIST(s,{values}){
  if(values.length===1){const g=s.guide(values[0]);return {message:'Distance: '+Math.round(guideMeasurement(g,'dist').value*100)/100+' mm'};}
  const [a,b]=points(values.slice(0,2),s.ctx);if(!b)throw Error('Usage: DIST x1,y1,z1 x2,y2,z2');return {message:'Distance: '+distanceText(a,b)};
 },
 async AREA(s,{values}){
  if(values.length===1)return {message:'Area: '+areaText(guideMeasurement(s.guide(values[0]),'area').value)};
  if(values.length<3)throw Error('Usage: AREA guide-id, or three points or more');return {message:'Area: '+outlineText(points(values,s.ctx))};
 },
 async SELALL(s,a,before){const r=before?before([],s.ctx):{},ids=s.components().filter(c=>c.type!=='GUIDE').map(c=>c.id);s.ctx.select?.(ids);return {...r,message:'SELALL: '+plural(ids.length,'part')+' picked',count:ids.length};},
 async SELECTLINE(s,{values,opts}){const [part]=s.parts(list(values[0]),opts);return picked(s,wholeScope(s.model(),s.components(),part));},
 async SELECTSIMILAR(s,{values,opts}){const [part]=s.parts(list(values[0]),opts);return picked(s,alikeScope(s.model(),s.components(),part));},
 AUTO_BEND:(s,a,before)=>auto(s,a,before,autoBendRouteOp,'AUTO_BEND'),AUTO_TEE:(s,a,before)=>auto(s,a,before,autoTeeRouteOp,'AUTO_TEE'),
};
function picked(s,ids){s.ctx.select?.(ids);const chosen=new Set(ids);return {message:pickText(s.model(),s.components().filter(c=>chosen.has(c.id))),count:ids.length};}
function materialOf(opts,first){if(!has(opts.MATERIAL))return first.material;const name=wordsOf(opts.MATERIAL),row=anySolidMaterial(name);if(!row)throw Error('Choose one of: '+NAMED_MATERIALS.map(m=>m.name).join(', '));return row.name;}
const addSolids=(s,components,message)=>s.send(CommandTypes.EDIT_SOLIDS,{operation:'add',components},message);
function outline(s,{opts,values},kind){
 const v=SHAPE_VALUES[kind],size=kind==='SLAB'?opts.THICKNESS??opts.HEIGHT:opts.HEIGHT,p=points(values,s.ctx),z=has(opts.LEVEL)?num(opts.LEVEL,'LEVEL'):p[0]?.z;if(p.length<2)throw Error('Usage: '+(kind==='SLAB'?'SLAB':'EXTRUDE')+' two corners, or an outline of three points or more [HEIGHT= MATERIAL= LEVEL=]');
 const ring=(p.length===2?boxOutline(p[0],p[1]):p).map(q=>({...q,z}));if(p.length===2&&(Math.abs(p[1].x-p[0].x)<1||Math.abs(p[1].y-p[0].y)<1))throw Error('Choose two corners that are apart');
 return addSolids(s,[shapeRecord('shape:'+globalThis.crypto.randomUUID(),outlineGeometry(kind,ring,has(size)?num(size,'HEIGHT',{positive:true}):v.heightMm),{material:materialOf(opts,v)})],(kind==='SLAB'?'Slab':'Object')+' added');
}
/** Steel members and cable trays with a section of the catalogue, one between every two points, or upright from one point. */
async function members(s,{opts,values},trays){
 const roles={BEAM:'B',COLUMN:'C',BRACE:'X',PROFILE:''},named=String(values[0]||'').toUpperCase() in roles,role=trays?'TRAY':named?String(values[0]).toUpperCase():'PROFILE',p=points(values.slice(named&&!trays?1:0),s.ctx),usage='Usage: '+(trays?'TRAY x,y,z x,y,z … SECTION=TRAY_300x50x1.5':'STEEL BEAM|COLUMN|BRACE|PROFILE x,y,z x,y,z … SECTION=UB_254x146x31 GRADE=S355 [HEIGHT= for a column from one point]');
 const row=steelSection(wordsOf(opts.SECTION));if(!row||isTray(row)!==trays)throw Error((has(opts.SECTION)?wordsOf(opts.SECTION)+' is not in the catalogue. ':'')+usage);
 const grade=wordsOf(opts.GRADE)||(trays?'Galvanised steel':'');if(!grade)throw Error('Enter the grade, for example GRADE=S355');
 const rows=p.length===1&&has(opts.HEIGHT)?[[p[0],{...p[0],z:p[0].z+num(opts.HEIGHT,'HEIGHT',{positive:true})}]]:p.slice(1).map((b,i)=>[p[i],b]);if(!rows.length)throw Error(usage);
 const prefix=opts.PREFIX??(trays?'':roles[role]),routes=[];for(const [start,end] of rows)routes.push(createSteelMemberRoute({id:'steel:'+globalThis.crypto.randomUUID(),section:row.id,start,end,grade,rollDeg:has(opts.ROLL)?num(opts.ROLL,'ROLL'):0,...(opts.POINT||trays?{insertionPoint:(opts.POINT||'BOTTOM-CENTRE').toUpperCase()}:{}),mark:rows.length===1&&has(opts.MARK)?opts.MARK:prefix?prefix+nextSteelMark([...s.engine.getRoutes(),...routes],prefix):undefined}));
 s.ctx.lastPoint=rows.at(-1)[1];return s.send(CommandTypes.EDIT_STEEL_MEMBERS,{operation:'add',add:routes},plural(routes.length,trays?'cable tray':'member')+' '+row.id+' drawn');
}
function wanted(o){const to={size:o.SIZE,schedule:o.SCHEDULE,rating:o.CLASS??o.RATING,specId:o.SPEC,subtype:o.TYPE&&o.TYPE.toUpperCase(),section:has(o.SECTION)?wordsOf(o.SECTION):undefined,grade:has(o.GRADE)?wordsOf(o.GRADE):undefined};const out=Object.fromEntries(Object.entries(to).filter(([,v])=>has(v)));if(!Object.keys(out).length)throw Error('Usage: CHANGE id SIZE= SCHEDULE= CLASS= SPEC= TYPE=, or SECTION= GRADE= [SCOPE= KEEP= ANSWER=]');return out;}
/** Change, Match and Swap: the same plan as the change panel, with its first scope unless the line names one. */
async function change(s,parts,to,opts){
 const model=s.model(),steelIds=new Set(model.routes.filter(isSteelRoute).map(r=>r.id)),refs=partRefs(model,parts),steel=refs.filter(r=>steelIds.has(r.routeId)),pipes=refs.filter(r=>!steelIds.has(r.routeId));if(!refs.length||steel.length&&pipes.length)throw Error('Name pipe parts or steel, not both');
 const keep=(opts.KEEP||'CENTRE').toUpperCase(),given=opts.SCOPE&&opts.SCOPE.toUpperCase(),answer=opts.ANSWER&&opts.ANSWER.toUpperCase(),what=Object.values(to).join(', '),record=count=>({at:new Date().toISOString(),what:steel.length?'Steel':'Pipe',change:'→ '+what,count,notes:[]});
 const basis=steel.length?steelBasis(model,steel.map(r=>r.routeId)):await pipingBasis(model,pipes,s.resolver()),scopes=Object.keys(basis.scopes);if(given&&!scopes.includes(given))throw Error('SCOPE here is one of: '+scopes.join(', '));
 const scope=given||(steel.length?basis.one&&scopes.includes('ALIKE')?'ALIKE':'PICKED':!scopes.includes('PARTS')||basis.one&&!basis.types.length?'LINE':'PARTS'),check=(key,rows,name)=>{if(!has(to[key]))return;const row=rows.find(v=>String(v).toUpperCase()===String(to[key]).toUpperCase());if(row===undefined)throw Error(name+' '+to[key]+' is not in the catalogue here');to[key]=row;};
 if(steel.length)check('section',basis.sections.map(x=>x.id),'Section');else{check('size',basis.sizes,'Size DN');check('rating',basis.ratings,'Class');check('specId',basis.classes,'Piping class');check('subtype',basis.types.map(([id])=>id),'Type');}
 const answers={},open=rows=>rows.filter(r=>r.choices&&r.status==='ASK'&&!r.answer);let plan,rows;
 for(let i=0;i<6;i++){
  if(steel.length){const payload={operation:'assign',routeIds:basis.scopes[scope],values:to,answers,...(keep==='TOP'?{keep:'TOP'}:{})};rows=steelChangeRows(planSteelChange(model.routes,payload));plan={payload,count:payload.routeIds.length,blocked:open(rows).length>0};}
  else{plan=await planPartChange(model,{parts:pipes,scope,to:{...to,...(to.subtype?{component:basis.component}:{})},keep},s.resolver(),{answers});rows=plan.rows;plan.count=rows.filter(r=>['OK','ASK'].includes(r.status)).reduce((n,r)=>n+r.count,0);}
  const ask=open(rows)[0];if(!ask)break;const fits=answer&&ask.choices.find(([v,t])=>v.toUpperCase()===answer||t.toUpperCase()===answer);if(!fits)throw Error(ask.what+': add ANSWER= with one of '+ask.choices.map(([v,t])=>v+' ('+t+')').join(', '));for(const k of ask.ends||[ask.key])answers[k]=fits[0];
 }
 const stop=rows.find(r=>r.status==='STOP');if(stop)throw Error(stop.what+': '+(stop.change||stop.effect||'not possible'));if(plan.nothing)throw Error('Nothing changes with this');if(plan.blocked)throw Error('Not possible like this');
 const text=plural(plan.count,'part')+' changed to '+what;return steel.length?s.send(CommandTypes.EDIT_STEEL_MEMBERS,{...plan.payload,record:record(plan.count)},text):s.network({...plan.command,record:record(plan.count)},text);
}
/** Move, copy, turn, stretch and delete, as the selection bar does it. */
async function edit(s,{opts,values},kind){
 const operand={move:t=>isPoint(t),copy:t=>isPoint(t),stretch:t=>isPoint(t),rotate:t=>Number.isFinite(Number(t))&&t!=='',delete:()=>false}[kind],named=values.length&&!(values.length===1&&operand(values[0])),parts=s.parts(named?list(values[0]):[],opts),given=values[named?1:0],model=s.model(),refs=partRefs(model,parts);
 const name=parts.length===1?parts[0].type==='GUIDE'?'Guide':kindName(parts[0].type,{subtype:parts[0].attributes?.SUBTYPE}):plural(parts.length,'part'),usage={move:'MOVE_PART id dx,dy,dz',copy:'COPY_PART id dx,dy,dz',rotate:'ROTATE_PART id degrees [PIVOT=x,y,z AXIS=Z]',stretch:'STRETCH_PART id dx,dy,dz [END=0|1]',delete:'DELETE_PART id [HEAL=NO]'}[kind];
 if(kind!=='delete'&&!has(given))throw Error('Usage: '+usage);
 const intent={kind,...(kind==='rotate'?{angle:num(given,'The angle'),axis:(opts.AXIS||'Z').toUpperCase(),...(has(opts.PIVOT)?{pivot:vector(opts.PIVOT,'PIVOT')}:{})}:kind==='delete'?{}:{delta:vector(String(given).replace(/^@/,''),'the distance')}),...(kind==='stretch'?{end:has(opts.END)?num(opts.END,'END'):1}:{})},text=name+' '+{move:'moved',copy:'copied',rotate:'turned',stretch:'stretched',delete:'deleted'}[kind];
 if(kind==='rotate'&&!['X','Y','Z'].includes(intent.axis))throw Error('AXIS must be X, Y or Z');if(kind==='stretch'&&![0,1].includes(intent.end))throw Error('END must be 0, the start, or 1, the end');
 if(parts.every(isSolidRecord)){
  const ids=parts.map(p=>p.id),o=parts.map(p=>p.geometry.origin),middle=o.length===1?o[0]:{x:o.reduce((n,p)=>n+p.x,0)/o.length,y:o.reduce((n,p)=>n+p.y,0)/o.length,z:o[0].z};
  return s.send(CommandTypes.EDIT_SOLIDS,kind==='rotate'?{operation:'rotate',ids,pivot:intent.pivot||middle,axis:intent.axis,angle:intent.angle}:kind==='delete'?{operation:'delete',ids}:kind==='copy'?{operation:'copy',ids,delta:intent.delta,count:1,copyId:globalThis.crypto.randomUUID()}:kind==='stretch'?{operation:'stretch',ids,end:intent.end?'end':'start',delta:intent.delta}:{operation:'translate',ids,delta:intent.delta},text);
 }
 const target=editablePart(model,parts,refs);if(!target?.can[kind])throw Error(name+' cannot be '+{move:'moved',copy:'copied',rotate:'turned',stretch:'stretched',delete:'deleted'}[kind]+' by itself'+(target?.kind==='attachment'?'. It belongs to its pipe':''));
 // Delete closes the pipe behind a fitting, for one as for many, on the screen and here. HEAL=NO leaves the gap open.
 if(kind==='delete'&&target.kind==='attachment'&&/^(NO|FALSE|0)$/i.test(opts.HEAL||''))return s.send(CommandTypes.DELETE_PIPE_ATTACHMENT,{routeId:refs[0].routeId,id:refs[0].id,heal:false},text);
 if(kind==='delete'&&!target.steel&&target.kind!=='guide')return s.network({type:'deleteParts',routeId:refs[0].routeId,parts:refs},text);
 const c=partEditCommand(target,intent,{source:'macro-smart-2d'});return c.network?s.network(c.network,text):s.send(c.command.type,c.command.payload,text);
}
function createGuide(s,guideType,list,options={}){s.ctx.lastPoint=list.at(-1);const id=uid('guide');return s.send(CommandTypes.GUIDE_CREATE,{id,guideType,points:list,options},guideType.toLowerCase().replaceAll('_',' ')+' '+id+' drawn');}
function guide(s,{values},type,count,options){const p=points(values,s.ctx);if(p.length!==count)throw Error(type+' needs '+count+' points');return createGuide(s,type,p,options);}
function note(s,{opts,values},kind,count){
 const texts=['MTEXT','LEADER'].includes(kind),split=texts?values.findIndex(v=>!isPoint(v)):-1,p=points(split<0?values:values.slice(0,split),s.ctx),text=split<0?opts.TEXT:values.slice(split).join(' ');
 if(!p.length||count&&p.length!==count)throw Error(kind+' needs '+(count||1)+' points');if(texts&&!text)throw Error(kind+' needs its text, for example "Slope 1:100"');
 return createGuide(s,kind,p,{...(kind==='HATCH'?{}:{height:num(opts.HEIGHT??opts.H,'HEIGHT, the height of the text in mm,',{positive:true})}),...(texts?{text}:{}),...(kind==='DIM_LINEAR'&&(opts.AXIS?.toUpperCase()||dimensionAxis(...p))==='Y'?{axis:'Y'}:{})});
}
/** With the catalogue at hand, the elbow or tee of the screen. A node or lengths in the line mean the older command, which takes them as given. */
async function auto(s,{opts,values},before,run,kind){
 const older=values.length||Object.keys(opts).some(k=>!['ROUTE','ROUTE_ID','ROUTEID'].includes(k));if(older||!s.ctx.getCatalogueResolver?.())return before([...values,...Object.entries(opts).map(([k,v])=>k+'='+v)],s.ctx);
 const routeId=opts.ROUTE||opts.ROUTE_ID||opts.ROUTEID||s.ctx.macroActiveRouteId||s.ctx.activeRouteId||s.engine.getActiveRoute?.()?.id;let said='';
 const once=part=>run({cad:null,routeEngine:s.engine,selectedComponent:part||(routeId?{attributes:{ROUTE_ID:routeId}}:null),masterDbResolver:s.resolver(),refreshScene(){},selectComponent(){},emit(){},setViewerStatus(t){said=t;}},{source:'macro-'+kind.toLowerCase().replace('_','-')});
 const corners=()=>s.components().filter(c=>isVisualRouteCorner(c)&&c.attributes.ROUTE_ID===routeId);
 if(kind!=='AUTO_BEND'||!corners().length){
  if(kind==='AUTO_BEND'&&s.components().some(c=>c.type==='ELBOW'&&c.attributes?.ROUTE_ID===routeId))return {message:'Every corner has its elbow'};
  if(!await once())throw Error(said||kind+': nothing to do');return {message:said};
 }
 // Every corner of the line, in one step of Undo. A corner that takes no elbow stays, and the answer says why.
 const step=await s.engine.beginMacroScript?.(),told=[],left=[];
 try{for(const c of corners()){said='';if(await once(c))told.push(said);else left.push((said||'not possible').replace(/^No elbow yet: /,''));}}catch(error){await step?.rollback();throw error;}
 await step?.commit({sourceName:kind,lines:told.length});if(!told.length)throw Error(left[0]);
 const kinds=[...new Set(told)];return {message:(told.length===1?told[0]:told.length+' corners: '+kinds.join('; '))+(left.length?'. '+plural(left.length,'corner')+' without an elbow: '+[...new Set(left)].join('; '):''),warnings:left};
}
export async function runSmart2d(name,args,ctx,before){return COMMANDS[name](session(ctx),parseMacroRouteKv(args),before);}
