import {PCD_REVISION} from '../../data/catalogue/source-pin.js';
import {componentRecords,routeRecords} from './network-record-index.js';
import {authoredPipeSpecificationValues,writePipeSpecification} from './connected-pipe-specification.js';
import {createEndpointLinkIndex,endpointLinkClosure} from './endpoint-link-index.js';
import {routeDependencies,routeNode,routeSegment} from './route-dependencies.js';
import {physicalGeometryFields} from './physical-dimensions.js';
import {inlinePortOccupied,physicalPortLinks} from './physical-port.js';
import {nominalDn} from './nominal-size.js';
import {prepareTeeBranchRotation} from './tee-branch-rotation.js';
import {teeCatalogueFit,teeFitMessage} from './tee-catalogue-fit.js';
import {classChangeProblems} from './piping-class-validation.js';
import {placementSpanKey,screenPlacementPipeEnvelopes} from './placement-pipe-clearance.js';

const eps=1e-6;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const vector=(a,b)=>['x','y','z'].map(key=>b[key]-a[key]);
const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
const held=value=>value?.fixed||value?.locked||value?.payload?.fixed||value?.payload?.locked||value?.properties?.fixed||value?.properties?.locked;
const physical=point=>point&&[point.x,point.y,point.z].every(Number.isFinite)&&point.elevationBasis!=='UNRESOLVED';
const owns=(model,route,nodeId)=>physicalPortLinks(model.connections,route.id,nodeId).length||
 inlinePortOccupied(componentRecords(model.components).bound.get(route.id)||[],route.id,nodeId);
const eq=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=eps;
const material=values=>String(values.materialGrade||values.material||'').trim().toUpperCase();

function attachedLegs(routes,links,route,fitting,roles){
 const records=routeRecords(routes),index=createEndpointLinkIndex(links);
 return roles.map(role=>{
  const id=fitting.ports[role],face=routeNode(route,id);
  if(!physical(face)||held(face))throw Error('A fitting weld face is fixed or has unresolved elevation');
  const legs=[],closures=endpointLinkClosure(index,JSON.stringify([route.id,id]));
  for(const key of closures){
   const [rid,nid]=JSON.parse(key),r=records.get(rid);
   if(!r)throw Error('A fitting face references a missing route');
   const d=routeDependencies(r),near=routeNode(r,nid,d);
   if(!physical(near)||dist(face,near)>eps||(d.byNode.get(nid)||[]).some(id=>r!==route||id!==fitting.id))throw Error('A fitting face has a gap or another fitting owner');
   for(const sid of d.incident.get(nid)||[]){
    const span=routeSegment(r,sid,d),far=routeNode(r,span.from===nid?span.to:span.from,d);
    if(span.kind&&span.kind!=='PIPE'||!physical(far))throw Error('Choose a fitting with straight physical pipe legs');
    legs.push({route:r,span,near,far,values:authoredPipeSpecificationValues(r.spec,span.properties)});
   }
  }
  if(legs.length!==1)throw Error('Each fitting weld must meet exactly one authored pipe leg');
  return legs[0];
 });
}
function checkReducerGeometry(legs,p){
 const [large,small]=legs,axis=vector(large.near,small.near),length=dist(large.near,small.near);
 const u=vector(large.near,large.far),v=vector(small.near,small.far);
 if(!eq(length,p.length)||!(length>0)||dot(axis,u)>-(1-eps)*length*Math.hypot(...u)||
    dot(axis,v)<(1-eps)*length*Math.hypot(...v))throw Error('Reducer and its pipe legs must be straight, opposed and match the catalogue length');
}
function weldMatches(leg,size,od,wall){
 const actual=physicalGeometryFields(leg.values),dn=nominalDn(size);
 return dn>0&&nominalDn(leg.values.size)===dn&&eq(od,actual.odMm)&&eq(wall,actual.wallThicknessMm);
}
function otherSection(own,from){
 const {size,schedule}=from.values,{odMm,wallThicknessMm}=physicalGeometryFields(from.values);
 const span=writePipeSpecification(own.span,{size,schedule,odMm,wallThicknessMm});
 const source=from.span.properties?.custom||{},old=span.properties;
 for(const key of Object.keys(old.custom))if(key.startsWith('CATALOGUE-')||key==='catalogueWeightKgPerM')delete old.custom[key];
 for(const key of ['catalogueWeightKgPerM','catalogueNominalNps','CATALOGUE-RECORD-ID','CATALOGUE-REVISION'])delete old[key];
 let identity;
 try{identity=JSON.parse(source['CATALOGUE-IDENTITY']||'null');}catch{}
 if(source['CATALOGUE-REVISION']===PCD_REVISION&&identity?.size===size&&identity.schedule===schedule&&
    eq(identity.odMm,odMm)&&eq(identity.wallThicknessMm,wallThicknessMm)){
  for(const [key,value] of Object.entries(source))if(key.startsWith('CATALOGUE-')&&key!=='CATALOGUE-OVERRIDES'||key==='catalogueWeightKgPerM')old.custom[key]=value;
  if(from.span.properties.catalogueNominalNps)old.catalogueNominalNps=from.span.properties.catalogueNominalNps;
 }
 const lineage={fromRouteId:from.route.id,fromSegmentId:from.span.id};
 return {...span,sectionFlipSource:lineage};
}
function reducerFlip(model,route,fitting,legs){
 const p={...fitting.payload,...fitting.properties};
 if(!/CON/i.test(p.subtype||'')||/ECC/i.test(p.subtype||''))throw Error('Reducer flip requires a concentric fitting with straight aligned legs');
 checkReducerGeometry(legs,p);
 const [a,b]=legs,large=[p.size,p.odMm,p.wallThicknessMm],small=[p.branchSize,p.reducerSmallOdMm,p.reducerSmallWallThicknessMm];
 const reversed=weldMatches(a,...small)&&weldMatches(b,...large),changed=new Map(),affected=[];
 const ignore=new Set(legs.map(leg=>placementSpanKey(leg.route.id,leg.span.id)));
 const envelopes=[[a.near,b.near,Math.max(p.odMm,p.reducerSmallOdMm)/2]];
 if(!reversed){
  if(!weldMatches(a,...large)||!weldMatches(b,...small))throw Error('The existing ends do not match the exact reducer weld dimensions');
  if(!material(a.values)||material(a.values)!==material(b.values)||!a.values.schedule||!b.values.schedule)throw Error('Both pipe sections must have known schedules and matching material evidence');
  for(const [i,leg] of legs.entries()){
   const {route,span,far}=leg,d=routeDependencies(route);
   if(held(route)||held(span)||held(far)||d.bySegment.has(span.id)||d.incident.get(far.id)?.length!==1||d.byNode.has(far.id)||owns(model,route,far.id)){
    throw Error('An adjoining pipe continues into a fitting, constraint or support. Use Change to review the connected run first.');
   }
   const replacement=otherSection(leg,legs[1-i]);
   const next=changed.get(route.id)||route;
   changed.set(route.id,{...next,segments:next.segments.map(s=>s.id===span.id?replacement:s)});
   envelopes.push([leg.near,far,replacement.properties.odMm/2]);
   affected.push({routeId:route.id,id:span.id,fromSize:leg.values.size,toSize:replacement.properties.size});
  }
 }
 const root=changed.get(route.id)||route,ports={...fitting.ports,runIn:fitting.ports.runOut,runOut:fitting.ports.runIn};
 changed.set(route.id,{...root,engineering:root.engineering.map(e=>e.id===fitting.id?{...e,ports}:e)});
 return {routes:[...changed.values()],components:[],affected,ports,clearance:screenPlacementPipeEnvelopes(model,envelopes,ignore)};
}
function teeFlip(model,scope,route,fitting,legs){
 const fields={...fitting.payload,...fitting.properties},fit=teeCatalogueFit(scope.originals,scope.localConnections,{routeId:route.id,id:fitting.id,fields});
 if(!fit.ok)throw Error(teeFitMessage(fit));
 const before=new Map(scope.originals.map(r=>[r.id,r]));
 const rotated=prepareTeeBranchRotation({...scope,command:{...scope.command,teeId:fitting.id,branchPortId:fitting.ports.branch,angle:180}});
 if(!rotated.editScope)throw Error(rotated.warnings.join(' · '));
 const ignore=new Set(rotated.editScope.changedSpans.map(([rid,sid])=>placementSpanKey(rid,sid)));
 const spokes=[],affected=[];
 for(const r of rotated.routes){
  const prior=before.get(r.id);
  for(const s of r.segments)if(ignore.has(placementSpanKey(r.id,s.id))){
   const a=routeNode(r,s.from),b=routeNode(r,s.to),odMm=physicalGeometryFields(authoredPipeSpecificationValues(prior.spec,s.properties)).odMm;
   if(!physical(a)||!physical(b)||!(odMm>0))throw Error('Resolve all moved pipe envelopes before flipping the branch');
   spokes.push([a,b,odMm/2]);affected.push({routeId:r.id,id:s.id});
  }
 }
 // Branch roll is about the fixed run axis, not an end-for-end reversal.
 // Port identities and per-face source attributes therefore stay on their original welds.
 const ports={...fitting.ports};
 const routes=rotated.routes;
 const next=scope.originals.map(r=>routes.find(t=>t.id===r.id)||r);
 const after=teeCatalogueFit(next,scope.localConnections,{routeId:route.id,id:fitting.id,fields});
 if(!after.ok)throw Error(teeFitMessage(after));
 const updated=next.find(r=>r.id===route.id),center=routeNode(updated,ports.runIn),other=routeNode(updated,ports.runOut),face=routeNode(updated,ports.branch);
 const junction={x:(center.x+other.x)/2,y:(center.y+other.y)/2,z:(center.z+other.z)/2};
 const clearance=screenPlacementPipeEnvelopes(model,spokes,ignore);
 const weldContacts=new Set([...ignore,...legs.slice(0,2).map(leg=>placementSpanKey(leg.route.id,leg.span.id))]);
 clearance.compared+=screenPlacementPipeEnvelopes(model,[[junction,face,fields.branchOdMm/2]],weldContacts).compared;
 return {routes,components:rotated.components,affected,ports,clearance};
}

export function captureFittingFlip(model,scope){
 const {command,originals,localConnections}=scope,route=originals.find(r=>r.id===command.routeId);
 const fitting=route?.engineering?.find(e=>e.id===command.fittingId),p=fitting?.payload;
 if(!fitting||!['TEE','REDUCER'].includes(fitting.type)||!p?.catalogueRecordId||p.revision!==PCD_REVISION||held(fitting)||
    !fitting.ports?.runIn||!fitting.ports?.runOut)throw Error('Choose a movable tee or reducer with a pinned catalogue occurrence and exact ports');
 const legs=attachedLegs(originals,localConnections,route,fitting,fitting.type==='TEE'?['runIn','runOut','branch']:['runIn','runOut']);
 const out=fitting.type==='TEE'?teeFlip(model,scope,route,fitting,legs):reducerFlip(model,route,fitting,legs);
 const baseline=routeRecords(originals);
 for(const r of out.routes){
  const problems=classChangeProblems(baseline.get(r.id),r);
  if(problems.length)throw Error(problems.map(problem=>problem.text).join(' · '));
 }
 return {...out,kind:'network',connections:scope.connections,flip:{fittingId:fitting.id,ports:out.ports,
  affected:out.affected,clearance:out.clearance},warnings:['Pipe envelopes screened. Review clearance to fittings, equipment and supports.']};
}

// Bounded exact station editing: automatic split tee on a straight run and
// a single isolated branch. The run endpoints and all port identities stay
// fixed; translating the free branch endpoint requires explicit user intent.
export function captureTeeStationMove(model,scope){
 const {command,originals,localConnections}=scope,route=originals.find(r=>r.id===command.routeId);
 const tee=route?.engineering?.find(e=>e.id===command.fittingId),p=tee?.payload;
 if(tee?.type!=='TEE'||p?.productionTee?.mode!=='INTERIOR'||!p.catalogueRecordId||p.revision!==PCD_REVISION||held(tee)||held(route))
  throw Error('Station relocation requires a movable pinned automatic split tee');
 const [a,b,c]=attachedLegs(originals,localConnections,route,tee,['runIn','runOut','branch']);
 const fit=teeCatalogueFit(originals,localConnections,{routeId:route.id,id:tee.id,fields:p});
 if(!fit.ok)throw Error(teeFitMessage(fit));
 if(a.route!==route||b.route!==route||c.route===route||held(c.route)||c.route.nodes.length!==2||c.route.segments.length!==1||c.route.engineering?.length||
  componentRecords(model.components).bound.has(c.route.id)||owns(model,c.route,c.far.id))
  throw Error('The connected branch is not a free isolated straight pipe; preserve its endpoints and reroute explicitly');
 const branchLinks=localConnections.filter(l=>[l.a,l.b].some(r=>r.routeId===c.route.id));
 if(branchLinks.length!==1||!branchLinks.some(l=>[l.a,l.b].some(r=>r.routeId===route.id&&r.nodeId===tee.ports.branch)))
  throw Error('Branch weld ownership is not isolated; reroute explicitly');
 for(const leg of [a,b,c]){
  const d=routeDependencies(leg.route);
  if(held(leg.span)||held(leg.near)||held(leg.far)||d.bySegment.has(leg.span.id))
   throw Error('A locked pipe, fixed endpoint or hosted attachment prevents station relocation; relocate or reroute explicitly');
 }
 const axis=vector(a.far,b.far),span=dist(a.far,b.far),run=p.length/2;
 const runUnit=axis.map(v=>v/span),center=Object.fromEntries(['x','y','z'].map(k=>[k,(a.near[k]+b.near[k])/2]));
 if(!(span>p.length)||!eq(dist(a.near,b.near),p.length)||!eq(dot(vector(a.far,a.near),runUnit),dist(a.far,a.near))||
  !eq(dot(vector(b.near,b.far),runUnit),dist(b.near,b.far))||!eq(Math.abs(dot(vector(center,c.near),runUnit)),0)||
  !eq(Math.abs(dot(vector(c.near,c.far),runUnit)),0)||!eq(dist(center,c.near),p.branchCenterToEnd)||
  !eq(dot(vector(center,c.near),vector(c.near,c.far)),dist(center,c.near)*dist(c.near,c.far)))
  throw Error('Run and branch must match the exact straight/perpendicular catalogue geometry');
 const prior=dist(a.far,center),station=command.stationMm;
 if(typeof station!=='number'||!Number.isFinite(station)||station<=run+eps||station>=span-run-eps||eq(station,prior))
  throw Error('Enter a different valid centre station between '+run+' and '+(span-run)+' mm from run 1 outer endpoint');
 if(command.branchIntent!=='TRANSLATE_FREE_BRANCH')throw Error('Moving the tee would move its branch endpoint. Explicitly permit translating the free branch, or reroute to preserve its endpoint.');
 const delta=runUnit.map(v=>v*(station-prior)),move=n=>({...n,x:n.x+delta[0],y:n.y+delta[1],z:n.z+delta[2]});
 const runPorts=new Set(Object.values(tee.ports));
 if([...runPorts].some(id=>{const n=routeNode(route,id);return !physical(n)||held(n)||inlinePortOccupied(componentRecords(model.components).bound.get(route.id)||[],route.id,id);}))
  throw Error('A tee port holds an additional owner or unresolved elevation');
 const runLinks=localConnections.filter(l=>[l.a,l.b].some(r=>r.routeId===route.id&&runPorts.has(r.nodeId)));
 if(runLinks.length!==1||runLinks[0]!==branchLinks[0])throw Error('Tee port has additional links; reroute explicitly');
 const next={...route,nodes:route.nodes.map(n=>runPorts.has(n.id)?move(n):n),engineering:route.engineering.map(e=>e===tee?{...e,lastPoint:move(center)}:e)};
 const branch={...c.route,nodes:c.route.nodes.map(move)};
 const updated=[next,branch],all=originals.map(r=>updated.find(u=>u.id===r.id)||r);
 const after=teeCatalogueFit(all,localConnections,{routeId:route.id,id:tee.id,fields:p});
 if(!after.ok)throw Error(teeFitMessage(after));
 const ignored=new Set([a,b,c].map(l=>placementSpanKey(l.route.id,l.span.id)));
 const pieces=[[routeNode(next,a.span.from),routeNode(next,a.span.to),p.odMm/2],
  [routeNode(next,b.span.from),routeNode(next,b.span.to),p.odMm/2],
  [routeNode(branch,c.span.from),routeNode(branch,c.span.to),p.branchOdMm/2],
  [routeNode(next,tee.ports.runIn),routeNode(next,tee.ports.runOut),p.odMm/2],
  [move(center),routeNode(next,tee.ports.branch),p.branchOdMm/2]];
 const clearance=screenPlacementPipeEnvelopes(model,pieces,ignored);
 return {kind:'network',routes:updated,components:[],connections:scope.connections,
  stationMove:{fittingId:tee.id,fromStationMm:prior,stationMm:station,centre:move(center),branchEndBefore:c.far,
   branchEndAfter:move(c.far),cuts:[station-run,span-station-run,dist(c.near,c.far)],clearance},
  warnings:['Free branch endpoint translates as explicitly selected; review clearance to fittings, equipment and supports.']};
}
