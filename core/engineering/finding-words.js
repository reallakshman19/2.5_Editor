// A finding of Check in the words of a piping designer: what it is, on which line, where, and what can be done.
// Internal ids and code words stay in the row for programs; the screen shows only what this adds.
import {partName,routeName,kindName} from './part-names.js';
const WORDS={
 LINE_NUMBER_TWICE:['One line number on separate lines','Give one of them another number, or join them if they are one line'],
 SUPPORT_TAG_TWICE:['One tag on several supports','Give each support its own tag'],
 ENDS_NOT_JOINED:['Ends meet but are not joined','Join them with Connect, so that they move together'],
 GAP:['Small gap in the pipe','Stretch one end to the other and join them'],
 CONNECTION_GAP:['Joined ends do not touch','Move one end to the other'],
 SIZE_AT_JOINT:['Two sizes meet without a reducer','Place a reducer, or give both sides one size'],
 FITTING_PORT_SIZE_MISMATCH:['Fitting and pipe differ in size','Change the fitting or the pipe'],
 WALL_AT_JOINT:['Two walls meet','Check the schedule of both sides'],
 CLASS_AT_JOINT:['Two classes meet','Check which class is right here'],
 CORNER_WITHOUT_ELBOW:['A turn without an elbow','Place an elbow'],
 BRANCH_WITHOUT_TEE:['A branch without a tee','Place a tee or an outlet'],
 LENGTH_NOT_CATALOGUE:['Drawn length is not the catalogue length','Place the part again, or change it to the right one'],
 SUPPORT_SIZE:['Support made for another size','Change the support or its pipe'],
 PIPE_TWICE:['The same pipe is drawn twice','Delete one of them'],
 PIPE_OVERLAP:['Pipes run into each other','Move one of them'],
 CENTERLINE_INTERSECTION:['Pipes cross','Move one of them, or place a tee'],
 ISOLATED_NODE:['A point that belongs to nothing','It has no pipe and no part. It does no harm'],
 INVALID_NODE:['A point without a position','Delete the pipe that ends here'],
 MISSING_ENDPOINT:['A pipe without one of its ends','Delete it and draw it again'],
 ZERO_LENGTH:['A pipe without length','Delete it'],
 BROKEN_LINK:['A joint whose other side is gone','Join the end again'],
 MISSING_FITTING_PORT:['A part without one of its ends','Place it again'],
 UNRESOLVED_ATTACHMENT:['A part that lost its pipe','Place it on a pipe again'],
 ATTACHMENT_WARNING:['A part with a warning',''],
 OPEN_END:['Open end','Right at a nozzle, a flange face or the end of a job'],
 PIPE_SIZE_UNAVAILABLE:['pipes without a size'],PIPE_OD_UNAVAILABLE:['pipes without an outside diameter'],PIPE_WALL_UNAVAILABLE:['pipes without a wall'],
 PIPE_SCHEDULE_UNASSIGNED:['pipes without a schedule'],PIPE_CLASS_UNASSIGNED:['pipes without a piping class'],PIPE_MATERIAL_UNASSIGNED:['pipes without a material'],
};
/** Open ends and stray points are notes: they are often right. */
export const isNote=code=>code==='OPEN_END'||code==='ISOLATED_NODE';
export const isInputGap=code=>/^PIPE_(SIZE|OD|WALL|SCHEDULE|CLASS|MATERIAL)_/.test(code);
const plain=code=>String(code).toLowerCase().replaceAll('_',' ');
export const findingTitle=code=>WORDS[code]?.[0]??plain(code).replace(/^./,c=>c.toUpperCase());
const at=p=>p&&['X','Y','Z'].map(k=>k+' '+Math.round(p[k.toLowerCase()]*10)/10).join('  ');
const mean=points=>points.length?{x:points.reduce((n,p)=>n+p.x,0)/points.length,y:points.reduce((n,p)=>n+p.y,0)/points.length,z:points.reduce((n,p)=>n+p.z,0)/points.length}:null;
/**
 * @param row       a row of the network or the clearance check
 * @param routes    Map of the routes by id
 * @param components the fittings beside the lines
 * @returns the row with {title,line,place,advice,partIds}: partIds are the ids of the parts in the views, for Show
 */
export function describeFinding(row,{routes,components=[]}){
 const beside=id=>components.find(c=>c.id===id)||null,out=[],points=[],lines=[];
 const nodesOf=(route,ids)=>ids.map(id=>route.nodes.find(n=>n.id===id)).filter(Boolean);
 function part(ref){
  const route=routes.get(ref.routeId)||null,id=ref.id;
  if(!route){const c=beside(id);if(!c)return null;const own=routes.get(c.attributes?.ROUTE_ID);if(c.geometry?.origin)points.push(c.geometry.origin);lines.push(own?routeName(own):'');out.push(c.id);return partName(own,c.id,c);}
  lines.push(routeName(route));const s=route.segments.find(s=>s.id===id);
  if(s){points.push(...nodesOf(route,[s.from,s.to]));out.push('route:'+route.id+':seg:'+s.id);return partName(route,s.id);}
  const e=(route.engineering||[]).filter(e=>e.id===id||e.payload?.assemblyId===id);
  if(e.length){points.push(...e.flatMap(x=>x.ports?nodesOf(route,[x.ports.runIn,x.ports.runOut].filter(Boolean)):x.lastPoint?[x.lastPoint]:[]));out.push(...e.map(x=>x.id));return partName(route,id);}
  // The end of a pipe or a part, by its point.
  const node=route.nodes.find(n=>n.id===id);if(!node)return null;points.push(node);
  const a=(route.engineering||[]).find(e=>Object.values(e.ports||{}).includes(id)),pipe=route.segments.find(s=>s.from===id||s.to===id),owner=a||pipe,inline=!owner&&components.find(c=>Object.values(c.metadata?.portRefs||{}).some(r=>r.routeId===route.id&&r.nodeId===id));
  if(inline){out.push(inline.id);return partName(route,inline.id,inline);}
  if(!owner)return null;out.push(a?a.id:'route:'+route.id+':seg:'+pipe.id);
  // An open face is named by its own part, also when that part belongs to a set.
  return a?.payload?.assemblyId?routeName(route)+' '+kindName(a.type,a.payload).toLowerCase():partName(route,owner.id);
 }
 const refs=row.parts?.length?row.parts:[{routeId:row.routeId,id:row.entityId},...(row.otherEntityId?[{routeId:row.otherRouteId,id:row.otherEntityId}]:[])],names=refs.map(part).filter(Boolean);
 const name=[...new Set(names)].sort(new Intl.Collator('en',{numeric:true}).compare),shown=[...new Set(lines.filter(Boolean))].sort(),[title,advice='']=WORDS[row.code]||[findingTitle(row.code)];
 const many=name.length>4?name.slice(0,4).join(', ')+' and '+(name.length-4)+' more':name.join(' and ');
 // For two supports or two lines the middle between them is nowhere: they are found by their names.
 const scattered=['LINE_NUMBER_TWICE','SUPPORT_TAG_TWICE'].includes(row.code),spot=scattered?'':at(row.point||mean(points))||'';
 const crossing=['PIPE_OVERLAP','CENTERLINE_INTERSECTION'].includes(row.code),said=crossing?'':row.code==='OPEN_END'||row.code==='ISOLATED_NODE'?'':WORDS[row.code]?row.detail:row.detail||'';
 return {...row,title,advice,line:shown.join(', ')||'No line',place:[many,spot].filter(Boolean).join(' · '),said,partIds:[...new Set(out)]};
}
/** The counts in words, faults first; what the pipes lack is one sentence. */
export function findingSummary(counts={}){
 const rows=Object.entries(counts).filter(([,n])=>n>0),faults=rows.filter(([c])=>!isInputGap(c)&&!isNote(c)).reduce((n,[,v])=>n+v,0),open=counts.OPEN_END||0;
 const lacks=rows.filter(([c])=>isInputGap(c)).map(([c,n])=>n+' '+(WORDS[c]?.[0]||plain(c)));
 return {faults,open,text:[faults?faults+(faults===1?' thing to look at':' things to look at'):'Nothing to correct',open?open+(open===1?' open end':' open ends'):'no open ends'].join(' · '),lacks:lacks.length?'Not given: '+lacks.join(', '):''};
}
