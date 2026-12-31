// A PCF from another program as a model that can be edited: one route for each connected piece of a line, its fittings
// and supports on it, and joints where lines meet. What the file does not say is left open and named, never made up.
import {createEmptyRoute,createRouteNode,createRouteSegment} from '../../editor/route-contract.js';
import {classifySegmentOrientation} from '../../editor/route-metrics.js';
import {normalizeInlineComponent,uid} from '../../editor/route-engine-utils.js';
import {bindFittingPort} from '../../core/engineering/legacy-fitting-ports.js';
import {supportRestraints} from '../../core/engineering/support-restraints.js';
import {boltMmToInches} from '../../core/engineering/bolt-size.js';
import {boreToMm,coordToMm} from './pcf-units.js';
import {dnToNps} from '../../core/engineering/nominal-size.js';
import {PROJECT_FORMAT,PROJECT_VERSION} from '../../core/engineering/project-format.js';
/** Ends of parts within this distance are one point: programs write coordinates rounded to a tenth or a whole millimetre. */
export const PCF_MEET_MM=.5;
/** A support this far off the axis of a pipe still stands on it: some programs give the point under the pipe. */
const ON_PIPE_MM=1;
const INLINE={VALVE:'VALVE',FLANGE:'FLANGE','BLIND-FLANGE':'FLANGE',GASKET:'GASKET',REDUCER:'REDUCER','REDUCER-CONCENTRIC':'REDUCER','REDUCER-ECCENTRIC':'REDUCER',TEE:'TEE','TEE-SET-ON':'TEE',COUPLING:'COUPLING',UNION:'UNION',STRAINER:'STRAINER',FILTER:'FILTER',CAP:'CAP',INSTRUMENT:'INSTRUMENT',TRAP:'TRAP'};
const VALVES={VT:'GATE',VG:'GLOBE',VB:'BALL',VY:'BUTTERFLY',CK:'SWING_CHECK'},FLANGES={FLWN:'WN',FLSO:'SO',FLSW:'SW',FLBL:'BLIND'},OLETS={WT:'WELDOLET',SK:'SOCKOLET',TH:'THREDOLET'},ENDS={BW:'BW',FL:'FLANGED',SW:'SW',SC:'THREADED'};
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z),mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2}),pt=p=>({x:p.x,y:p.y,z:p.z});
const text=v=>String(v??'').trim(),num=v=>text(v)!==''&&Number.isFinite(Number(v))?Number(v):undefined,plural=(n,w)=>n+' '+w+(n===1?'':'s');
/** The point on a pipe that is nearest to p: {fraction,off}. */
function onPipe(a,b,p){const d={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z},l=d.x**2+d.y**2+d.z**2;if(!l)return null;const f=Math.max(0,Math.min(1,((p.x-a.x)*d.x+(p.y-a.y)*d.y+(p.z-a.z)*d.z)/l));return {fraction:f,off:dist(p,{x:a.x+d.x*f,y:a.y+d.y*f,z:a.z+d.z*f}),length:Math.sqrt(l)};}
/** Points that lie together get one key. */
function pointKeys(){
 const cells=new Map(),points=[],cell=PCF_MEET_MM*2,at=v=>Math.floor(v/cell);
 return p=>{
  for(let x=-1;x<2;x++)for(let y=-1;y<2;y++)for(let z=-1;z<2;z++)for(const i of cells.get([at(p.x)+x,at(p.y)+y,at(p.z)+z].join())||[])if(dist(points[i],p)<=PCF_MEET_MM)return i;
  const i=points.push(p)-1,key=[at(p.x),at(p.y),at(p.z)].join();cells.has(key)?cells.get(key).push(i):cells.set(key,[i]);return i;
 };
}
/** The words of the material list for each item code. */
function descriptions(file){
 const lines=file?.materials||[],out=new Map();let code=null;
 for(const l of lines){const [key]=l.trim().split(/\s+/),value=l.trim().slice(key.length).trim();if(key==='ITEM-CODE')code=value;else if(key==='DESCRIPTION'&&code)out.set(code,value);}
 return out;
}
/**
 * @param components the parts that the PCF reader made of the file
 * @returns {project,warnings}; project is null when the file holds no pipe or fitting that could be drawn
 */
export function pcfToModel(components,name='PCF'){
 const file=components.find(c=>c.metadata?.pcf?.document)?.metadata.pcf.document,units=file?.units||{},inch=(v,unit)=>unit==='INCH'&&num(v)!==undefined?String(Math.round(num(v)*25.4*1e3)/1e3):v,pounds=/^\s*UNITS-WEIGHT\s+LB/im.test((file?.headerLines||[]).join('\n'));
 const words=descriptions(file),routes=[],inline=[],connections=[],warnings=[],key=pointKeys(),count={};
 const note=(what)=>{count[what]=(count[what]||0)+1;};
 const describe=c=>{
  const a=c.attributes||{},code=text(a['ITEM-CODE']),said=text(a['ITEM-DESCRIPTION'])||words.get(code)||'',skey=text(a.SKEY).toUpperCase(),g=c.geometry||{};
  const schedule=text(a.SCHEDULE)||(/\bSCH(?:EDULE)?[ .]*(\d+S?|STD|XXS|XS)\b/i.exec(said)?.[1]??''),rating=(text(a.RATING)||text(a.CLASS)||(/\b(?:CL|CLASS)[ .]*(\d{3,4})\b/i.exec(said)?.[1]??/\b(\d{3,4})\s?(?:#|LB)/i.exec(said)?.[1]??'')).replace(/^CL(?:ASS)?\s*/i,'');
  const given=num(a.WEIGHT),weight=given!==undefined&&pounds?Math.round(given*453.59237)/1e3:given,material=text(a.MATERIAL)||text(a['MATERIAL-GRADE']);
  return {skey,said,code,schedule,rating,material,weight,size:g.bore>0?String(g.bore):'',
   custom:{...(skey?{SKEY:skey}:{}),...(code?{'ITEM-CODE':code}:{}),...(said?{'ITEM-DESCRIPTION':said}:{}),...Object.fromEntries(Object.entries(a).filter(([k,v])=>/^(?:COMPONENT-ATTRIBUTE\d+|SPOOL-IDENTIFIER|INSULATION-SPEC|TRACING-SPEC|UCI|FLAT-DIRECTION|BOLT-(?:DIA|LENGTH|QUANTITY))$/.test(k)&&text(v)).map(([k,v])=>[k,k==='BOLT-DIA'?inch(v,units.boltDia):k==='BOLT-LENGTH'?inch(v,units.boltLength):v]))}};
 };
 /** A part that is only carried along. Its values are in millimetres from here on, so its lines as read no longer hold. */
 const loose=c=>{const copy=structuredClone(c),a=copy.attributes||{},bore=copy.metadata?.pcf?.coordBore;if(bore>0&&!copy.geometry?.bore){copy.geometry={...copy.geometry,bore};a.SIZE||=String(bore);}delete copy.metadata?.pcf;for(const [k,u] of [['BOLT-DIA',units.boltDia],['BOLT-LENGTH',units.boltLength]])if(a[k]!==undefined)a[k]=inch(a[k],u);const unc=boltMmToInches(a['BOLT-DIA']);if(unc)a['BOLT-SIZE-UNC']=unc;return copy;};
 /** A record that this editor does not know keeps its lines; places and bores in them are written in millimetres like the rest. */
 const unknown=c=>{const copy=structuredClone(c),kept=copy.metadata.pcf;kept.verbatim=(kept.verbatim||[]).map(l=>l.replace(/^(\s*(?:END-POINT|CENTRE-POINT|BRANCH\d+-POINT|CO-ORDS)\s+)(.*)$/,(_,k,v)=>k+v.trim().split(/\s+/).map((t,i)=>num(t)===undefined?t:i<3?coordToMm(Number(t),units):i===3?boreToMm(Number(t),units):t).join(' ')));delete kept.document;return copy;};
 // Every part with its ends; olets and supports find their pipe afterwards.
 const parts=[],later=[];
 for(const c of components){
  const type=String(c.type||'').toUpperCase(),g=c.geometry||{},line=text(c.attributes?.['PIPELINE-REFERENCE']),part={c,type,line,ends:{}};
  if(c.metadata?.pcf?.sourceOnly){note('unknown');inline.push(unknown(c));continue;}
  if(type==='OLET'||type==='SUPPORT'){later.push(part);continue;}
  if(finite(g.ep1)&&finite(g.ep2)&&dist(g.ep1,g.ep2)>1e-6&&(type==='PIPE'||type==='ELBOW'||type==='BEND'||INLINE[type])){part.ends={a:key(g.ep1),b:key(g.ep2)};if(INLINE[type]==='TEE'&&finite(g.bp))part.ends.branch=key(g.bp);parts.push(part);continue;}
  if(type==='BOLT'||type==='WELD'||type.startsWith('MESSAGE'))note(type==='BOLT'?'bolt':'annotation');else note('loose');
  inline.push(loose(c));
 }
 // Parts of one line that share a point are one piece.
 const owner=parts.map((_,i)=>i),find=i=>{while(owner[i]!==i)i=owner[i]=owner[owner[i]];return i;},first=new Map();
 parts.forEach((p,i)=>{for(const k of new Set(Object.values(p.ends))){const id=JSON.stringify([p.line,k]);if(first.has(id))owner[find(i)]=find(first.get(id));else first.set(id,i);}});
 const groups=new Map();parts.forEach((p,i)=>{const r=find(i);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(p);});
 const used=new Map(),pipes=[]; // point -> the route nodes there, with what they belong to
 for(const group of groups.values()){
  const line=group[0].line,facts=new Map(group.map(p=>[p,describe(p.c)])),spec={...(line?{pipelineRef:line,pipeline:line}:{})},ofPipes=group.filter(p=>p.type==='PIPE');
  // The line gets the size, wall and class of its longest run of pipe; what differs stays on the pipe or part itself.
  const most=k=>{const n=new Map();for(const p of ofPipes.length?ofPipes:group){const v=facts.get(p)[k];if(v)n.set(v,(n.get(v)||0)+dist(p.c.geometry.ep1,p.c.geometry.ep2));}return [...n].sort((a,b)=>b[1]-a[1])[0]?.[0]||'';};
  for(const [k,also] of [['size','nominalSize'],['schedule','sch'],['rating','class'],['material','materialGrade']]){const v=most(k);if(v){spec[k]=v;spec[also]=v;}}
  const pipingSpec=text(group[0].c.attributes?.['PIPING-SPEC']);if(pipingSpec)spec.custom={'PIPING-SPEC':pipingSpec};
  const route=createEmptyRoute(uid('route'),spec),nodes=new Map();route.convertedBendNodes=[];route.convertedTeeNodes=[];route.engineering=[];
  const node=(k,p,who)=>{let n=nodes.get(k);if(!n){n=createRouteNode(uid('node'),p.x,p.y,p.z);nodes.set(k,n);route.nodes.push(n);if(!used.has(k))used.set(k,[]);used.get(k).push({routeId:route.id,nodeId:n.id,n:0,at:p});}used.get(k).find(u=>u.routeId===route.id).n++;return n.id;};
  // Pipes first: their ends keep the exact coordinates of the file, so that the lengths stay.
  for(const p of ofPipes){
   const g=p.c.geometry,f=facts.get(p),s=createRouteSegment(uid('segment'),node(p.ends.a,g.ep1),node(p.ends.b,g.ep2),'PIPE',classifySegmentOrientation(g.ep1,g.ep2)),own={};
   for(const k of ['size','schedule','rating','material'])if(f[k]&&f[k]!==spec[k])own[k]=f[k];
   if(Object.keys(f.custom).length)own.custom=f.custom;if(Object.keys(own).length)s.properties=own;route.segments.push(s);pipes.push({route,segment:s,a:g.ep1,b:g.ep2,bore:g.bore});
  }
  for(const p of group)if(p.type!=='PIPE'){
   const {c,type}=p,g=c.geometry,f=facts.get(p),tag=text(c.attributes?.NAME)||text(c.attributes?.TAG)||text(c.attributes?.['COMPONENT-NAME']),id=uid('part'),ports={runIn:node(p.ends.a,g.ep1),runOut:node(p.ends.b,g.ep2)},end=ENDS[f.skey.slice(-2)];
   const payload={size:f.size,rating:f.rating,schedule:f.schedule,...(f.material?{material:f.material}:{}),...(f.weight!==undefined?{weight:f.weight,dryMassKg:f.weight}:{}),...(tag?{name:tag,tag}:{}),provenance:'pcf',custom:f.custom,id,routeId:route.id};
   if(type==='ELBOW'||type==='BEND'){
    if(!finite(g.cp)){note('centre');route.engineering.push({id,type:'ELBOW',payload:{component:'ELBOW',...payload},anchor:null,ports,lastPoint:mid(g.ep1,g.ep2)});continue;}
    const u=dist(g.ep1,g.cp),v=dist(g.cp,g.ep2),cos=((g.cp.x-g.ep1.x)*(g.ep2.x-g.cp.x)+(g.cp.y-g.ep1.y)*(g.ep2.y-g.cp.y)+(g.cp.z-g.ep1.z)*(g.ep2.z-g.cp.z))/(u*v),turn=Math.acos(Math.max(-1,Math.min(1,cos))),radius=(u+v)/2/Math.tan(turn/2),nps=dnToNps(g.bore),ratio=nps?radius/(nps*25.4):0,sub=type==='BEND'?'':Math.abs(ratio-1.5)<.06?'LR':Math.abs(ratio-1)<.04?'SR':'';
    const centre=createRouteNode(uid('node'),g.cp.x,g.cp.y,g.cp.z);route.nodes.push(centre);route.convertedBendNodes.push(centre.id);
    const elbow=normalizeInlineComponent({...payload,component:type,subtype:sub,endType:end||'',angle:Math.round(turn*18000/Math.PI)/100,radiusMm:radius,length:Math.round(u*1e3)/1e3,point:pt(g.cp),origin:pt(g.cp),ep1:pt(g.ep1),ep2:pt(g.ep2),cp:pt(g.cp),pipelineRef:line||undefined},{model:{routes:[route]},selection:{}});
    if(!tag)elbow.attributes.NAME=id;bindFittingPort(elbow,'ep1',route.id,ports.runIn);bindFittingPort(elbow,'ep2',route.id,ports.runOut);bindFittingPort(elbow,'center',route.id,centre.id);inline.push(elbow);continue;
   }
   const kind=INLINE[type],out=kind==='REDUCER'?g.outletBore:kind==='TEE'?g.branchBore:null;
   const subtype=kind==='VALVE'?VALVES[f.skey.slice(0,2)]||'':type==='BLIND-FLANGE'?'BLIND':kind==='FLANGE'?FLANGES[f.skey]||'':kind==='REDUCER'?(type.endsWith('ECCENTRIC')||f.skey.startsWith('RE')?'ECCENTRIC':'CONCENTRIC'):kind==='TEE'?(out>0&&String(out)!==f.size?'REDUCING':'EQUAL'):'';
   if(kind==='TEE'&&p.ends.branch!==undefined)ports.branch=node(p.ends.branch,g.bp);
   route.engineering.push({id,type:kind,payload:{component:kind,subtype,...payload,endType:end||'',length:Math.round(dist(g.ep1,g.ep2)*1e3)/1e3,...(out>0?{branchSize:String(out)}:{}),...(kind==='TEE'&&ports.branch&&finite(g.cp)?{branchLength:Math.round(dist(g.cp,g.bp)*1e3)/1e3}:{})},anchor:null,ports,lastPoint:finite(g.cp)?pt(g.cp):mid(g.ep1,g.ep2),geometryStatus:'SPAN_MATCHED'});
  }
  routes.push(route);
 }
 if(!routes.length)return {project:null,warnings:[]};
 const hostOf=(p,reach)=>{let best=null;for(const x of pipes){const at=onPipe(x.a,x.b,p);if(at&&at.off<=reach(x)&&(!best||at.off<best.at.off))best={...x,at};}return best;};
 for(const {c,type,line} of later){
  const g=c.geometry||{},f=describe(c),place=type==='OLET'?g.cp:g.origin,id=uid('part'),host=finite(place)&&hostOf(place,x=>type==='SUPPORT'?Math.max(ON_PIPE_MM,(x.bore||0)*.75):ON_PIPE_MM);
  if(!host||type==='OLET'&&!finite(g.bp)){note(type==='OLET'?'olet':'support');inline.push(loose(c));continue;}
  const {route,segment,at}=host,anchor={segmentId:segment.id,fraction:at.fraction},common={size:type==='OLET'?String(g.bore||f.size||''):undefined,id,routeId:route.id,segmentId:segment.id,stationMm:Math.round(at.fraction*at.length*1e3)/1e3,custom:f.custom};
  if(type==='SUPPORT'){
   const kind=text(c.attributes?.['SUPPORT-KIND']).toUpperCase(),tag=text(c.attributes?.NAME)||text(c.attributes?.['SUPPORT-NAME'])||text(c.attributes?.TAG);if(!kind)note('kind');
   delete common.size;route.engineering.push({id,type:'SUPPORT',payload:{component:'SUPPORT',supportType:kind||'UNSPECIFIED',supportName:tag||id,...common},anchor,lastPoint:pt(place),restraints:kind?supportRestraints(kind):[]});continue;
  }
  const k=key(g.bp),n=createRouteNode(uid('node'),g.bp.x,g.bp.y,g.bp.z);route.nodes.push(n);if(!used.has(k))used.set(k,[]);used.get(k).push({routeId:route.id,nodeId:n.id,n:1,at:g.bp});
  route.engineering.push({id,type:'OLET',payload:{component:'OLET',subtype:OLETS[f.skey.slice(0,2)]||'',...common,branchSize:String(g.branchBore||''),rating:f.rating,schedule:f.schedule,...(f.weight!==undefined?{weight:f.weight,dryMassKg:f.weight}:{}),provenance:'pcf',...(line?{pipelineRef:line}:{}),length:Math.round(dist(place,g.bp)*1e3)/1e3},anchor,ports:{runOut:n.id},lastPoint:pt(place)});
 }
 // Lines that share an end are joined there.
 for(const ends of used.values()){
  if(ends.length<2)continue;if(ends.length>2||ends.some(e=>e.n>1)){note('crowded');continue;}
  const [a,b]=ends;connections.push({id:uid('connection'),a:{routeId:a.routeId,nodeId:a.nodeId},b:{routeId:b.routeId,nodeId:b.nodeId},gapAtLink:dist(a.at,b.at)});
 }
 const say={unknown:n=>plural(n,'record')+' of an unknown kind kept as read, without geometry',loose:n=>plural(n,'part')+' without two ends kept as a loose part',annotation:n=>plural(n,'weld or note')+' kept as read',centre:n=>plural(n,'elbow')+' without a centre point',olet:n=>plural(n,'outlet')+' not on any pipe',support:n=>plural(n,'support')+' not on any pipe',kind:n=>plural(n,'support')+(n===1?' does not say what kind it is':' do not say what kind they are'),crowded:n=>'More than two lines meet at '+plural(n,'point')+', not joined there'};
 for(const [k,n] of Object.entries(count))if(say[k])warnings.push(say[k](n));
 const model={routes,components:inline,guides:[],connections};
 return {project:{format:PROJECT_FORMAT,version:PROJECT_VERSION,name,model,selection:{ids:[]}},warnings};
}
