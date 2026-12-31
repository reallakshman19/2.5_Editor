// What a piping designer wants to know before a line is handed over, on top of the plain network:
//   ends that meet but are not joined, or that miss each other by a few millimetres
//   sizes, walls and classes that differ at a joint (parts-agree.js), a turn without elbow, a branch without tee
//   one line number on lines that are not connected, one support tag on several supports
// It only reads. The words for the screen are in finding-words.js.
import {partsAgree} from './parts-agree.js';
import {isSteelRoute} from './steel-member-edit.js';
import {routeLineNumber} from './line-number.js';
import {MEET_MM} from './diagnostic-findings.js';
/** Up to this distance two open ends are meant to meet. Larger pipe does not get more: a gap of 26 mm is a piece of pipe. */
export const NEAR_MM=25;
const AGREE={SIZE:'SIZE_AT_JOINT',WALL:'WALL_AT_JOINT',RATING:'CLASS_AT_JOINT',CORNER:'CORNER_WITHOUT_ELBOW',BRANCH:'BRANCH_WITHOUT_TEE',LENGTH:'LENGTH_NOT_CATALOGUE',SUPPORT:'SUPPORT_SIZE'};
const text=v=>String(v??'').trim(),far=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z),middle=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2});

/** The way from an end into its pipe, or null for a fitting with several other ends. */
const into=node=>{const other=node.beside?.size===1?[...node.beside][0]:null,l=other&&far(node.point,other.point);return l?{x:(other.point.x-node.point.x)/l,y:(other.point.y-node.point.y)/l,z:(other.point.z-node.point.z)/l}:null;};
/** Two pipes that leave their common end the same way lie on one another; they are no joint. */
const sameWay=(a,b)=>{const u=into(a),v=into(b);return Boolean(u&&v&&u.x*v.x+u.y*v.y+u.z*v.z>.9999);};
/** Pairs of open ends that nearly or exactly meet, the closest first; every end is in one pair at most. */
export function meetingEnds(ends){
 const cells=new Map(),key=(x,y,z)=>x+' '+y+' '+z,cell=p=>[p.x,p.y,p.z].map(v=>Math.floor(v/NEAR_MM)),pairs=[];
 for(const [i,node] of ends.entries()){
  const c=cell(node.point);
  for(let x=-1;x<2;x++)for(let y=-1;y<2;y++)for(let z=-1;z<2;z++)for(const j of cells.get(key(c[0]+x,c[1]+y,c[2]+z))||[]){
   const gap=far(node.point,ends[j].point);if(gap<=NEAR_MM&&!node.beside?.has(ends[j])&&!sameWay(node,ends[j]))pairs.push({a:ends[j],b:node,gap});
  }
  const k=key(...c);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(i);
 }
 const used=new Set();return pairs.sort((p,q)=>p.gap-q.gap).filter(({a,b})=>!used.has(a)&&!used.has(b)&&(used.add(a),used.add(b),true));
}
/**
 * @param routes   the routes of the model
 * @param pairs    meetingEnds() of the open ends
 * @param groupOf  the connected group of a route's node: (routeId,nodeId) => anything that can be compared
 * @returns rows {code,routeId,entityId,detail,point?,parts:[{routeId,id}]}
 */
export function lineFindings({routes,components=[],connections=[],pairs=[],groupOf}){
 const pipes=routes.filter(r=>!isSteelRoute(r)),rows=[],put=(code,parts,detail,extra)=>rows.push({code,routeId:parts[0]?.routeId||null,entityId:parts[0]?.id??null,detail,parts,...extra});
 for(const {a,b,gap} of pairs){
  const parts=[partAt(a),partAt(b)].filter(Boolean),point=middle(a.point,b.point);
  if(gap<=MEET_MM)put('ENDS_NOT_JOINED',parts,'The ends meet here, but a move of one leaves the other behind',{point});
  else put('GAP',parts,Math.round(gap*10)/10+' mm between the two ends',{point});
 }
 // Ends that only meet are compared like joined ones: the pipe that arrives there is the same.
 const met=pairs.filter(p=>p.gap<=MEET_MM).map((p,i)=>({id:'meets/'+i,a:{routeId:p.a.routeId,nodeId:p.a.point.id},b:{routeId:p.b.routeId,nodeId:p.b.point.id}}));
 for(const f of partsAgree({routes:pipes,components,connections:[...connections,...met]},{steel:false,pipeClass:true}))if(AGREE[f.kind])put(AGREE[f.kind],f.parts,f.text);
 // A line with a small gap in it is still one line for its number: the gap has its own finding.
 const across=new Map(),first=g=>{while(across.has(g))g=across.get(g);return g;};
 for(const {a,b} of pairs){const x=first(groupOf(a.routeId,a.point.id)),y=first(groupOf(b.routeId,b.point.id));if(x!==y)across.set(x,y);}
 const lines=new Map();
 for(const r of pipes){const line=routeLineNumber(r);if(!line)continue;const key=line.toUpperCase();if(!lines.has(key))lines.set(key,{line,groups:new Map()});for(const s of r.segments||[]){const g=first(groupOf(r.id,s.from));if(g&&!lines.get(key).groups.has(g))lines.get(key).groups.set(g,{routeId:r.id,id:s.id});}}
 for(const {line,groups} of lines.values())if(groups.size>1)put('LINE_NUMBER_TWICE',[...groups.values()],line+' is the number of '+groups.size+' lines that are not connected');
 const tags=new Map(),tag=(name,ref)=>{const key=text(name).toUpperCase();if(!key||key===text(ref.id).toUpperCase())return;if(!tags.has(key))tags.set(key,{name:text(name),refs:[]});tags.get(key).refs.push(ref);};
 for(const r of pipes)for(const e of r.engineering||[])if(e.type==='SUPPORT')tag(e.properties?.supportName||e.payload?.supportName,{routeId:r.id,id:e.id});
 for(const c of components)if(c.type==='SUPPORT')tag(c.attributes?.['SUPPORT-NAME'],{routeId:'',id:c.id});
 for(const {name,refs} of tags.values())if(refs.length>1)put('SUPPORT_TAG_TWICE',refs,name+' is the tag of '+refs.length+' supports');
 return rows;
}
const partAt=node=>node.owner?{routeId:node.routeId,id:node.owner}:null;
