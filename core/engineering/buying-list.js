// The buying list of a model: ten columns, one row for each thing to buy on a line, and a total for each line.
// A value that neither the model nor the catalogue gives is said to be missing. Nothing is estimated.
import {componentQuantities} from './engineering-quantities.js';
import {inventoryIncludes} from './inventory-occurrences.js';
import {reportedPhysicalInventoryGroup,CORNER_WITHOUT_FITTING,FUNCTION_ONLY_SUPPORT} from './inventory-grouping.js';
import {nominalSizeLabel} from './nominal-size.js';
import {kindName} from './part-names.js';
import {isVisualRouteCorner} from './visual-route-corner.js';
export const NOT_STATED='not stated',NO_LINE='No line number';
export const BUYING_COLUMNS=Object.freeze(['Item','Line','Description','Size','Schedule or class','Material','Quantity','Unit','Unit weight (kg)','Total weight (kg)']);
const text=v=>String(v??'').trim(),round=(n,d=3)=>Math.round(n*10**d)/10**d;
const ORDER=['PIPE','ELBOW','BEND','TEE','OLET','REDUCER','CAP',CORNER_WITHOUT_FITTING,'FLANGE','BLIND-FLANGE','VALVE','GASKET','BOLT','SUPPORT'],rank=t=>{const i=ORDER.indexOf(t);return i<0?ORDER.length:i;};
/** Parts that are ordered by their pressure class; all others by their wall. */
const BY_CLASS=/FLANGE|VALVE|GASKET|BOLT|BLANK|OLET/;
const lower=s=>s.charAt(0).toLowerCase()+s.slice(1);
function bend(g){
 const {ep1,cp,ep2}=g;if(!ep1||!cp||!ep2)return null;const a=[cp.x-ep1.x,cp.y-ep1.y,cp.z-ep1.z],b=[ep2.x-cp.x,ep2.y-cp.y,ep2.z-cp.z],la=Math.hypot(...a),lb=Math.hypot(...b);
 return la&&lb?round(Math.acos(Math.max(-1,Math.min(1,a.reduce((n,v,i)=>n+v*b[i],0)/la/lb)))*180/Math.PI,1):null;
}
function describe(type,row,g){
 const sub=text(row.preset).toUpperCase(),face=text(row.facing),ends=text(row.endType).toUpperCase(),more=(...x)=>x.filter(Boolean).join(', ');
 switch(type){
 case 'PIPE':return more('Pipe',row.insulation&&'insulated '+row.insulation);
 // The views show a bend where two pipes meet. The elbow is still to be placed, and it will have to be bought.
 case CORNER_WITHOUT_FITTING:{const angle=bend(g);return more('Elbow'+(angle?' '+angle+'°':''),'not placed yet');}
 case 'ELBOW':case 'BEND':{const angle=bend(g),radius={LR:'long radius',SR:'short radius'}[sub]||(sub&&!/^\d/.test(sub)?lower(kindName(sub)):'');return more(kindName(type)+(angle?' '+angle+'°':''),radius,ends);}
 case 'TEE':return more(/RED/.test(sub)?'Reducing tee':/EQUAL|STRAIGHT/.test(sub)?'Equal tee':'Tee',ends);
 case 'REDUCER':return more(/ECC/.test(sub)?'Eccentric reducer':'Concentric reducer',ends);
 case 'GASKET':return more(sub?kindName(sub)+' gasket':'Gasket',face);
 case 'BOLT':return more('Stud bolt'+(row.boltSizeUnc?' '+row.boltSizeUnc+' in':row.boltDiaMm?' M'+row.boltDiaMm:''),row.boltLengthMm?row.boltLengthMm+' mm long':'length '+NOT_STATED,row.boltLengthMm&&'with 2 nuts');
 case 'SUPPORT':return more(sub?kindName(sub)+' support':'Support',row.supportHardwareStatus===FUNCTION_ONLY_SUPPORT&&'hardware '+NOT_STATED);
 default:{const name=kindName(type,{subtype:row.preset});return more(name,sub&&name===kindName(type)&&lower(kindName(sub)),{FLANGED:'flanged',THREADED:'threaded'}[ends]||ends,face);}
 }
}
const byName=new Intl.Collator('en',{numeric:true,sensitivity:'base'}).compare;
/**
 * @param components the parts of the model as the views show them
 * @returns {columns,rows,parts}: every row has the ten cells, and `total` on the rows that close a line or the list
 */
export function buyingList(components){
 const lines=new Map();
 for(const c of components){
  if(!inventoryIncludes(c))continue;const type=isVisualRouteCorner(c)?CORNER_WITHOUT_FITTING:String(c.type||'UNKNOWN');if(type==='PCF_SOURCE_RECORD')continue;
  const a=c.attributes||{},g=c.geometry||{},q=componentQuantities(c),row=reportedPhysicalInventoryGroup(c,q),pipe=type==='PIPE',bolts=type==='BOLT'&&row.boltsPerSet>0;
  const mm=pipe&&g.ep1&&g.ep2?Math.hypot(g.ep2.x-g.ep1.x,g.ep2.y-g.ep1.y,g.ep2.z-g.ep1.z):0,quantity=pipe?mm/1000:bolts?row.boltsPerSet:1;
  const mass=(pipe?q.catalogueProcurementMassKg:null)??q.dryMassKg,each=mass===null||!quantity?null:mass/quantity;
  const size=v=>text(v)?nominalSizeLabel(v):'',out=text(a.BRANCH_SIZE),dn=[size(row.size),out&&['TEE','REDUCER','OLET'].includes(type)&&size(out)].filter(Boolean).join(' x ')||NOT_STATED;
  const wall=text(row.schedule)&&(/^\d/.test(text(row.schedule))?'SCH '+text(row.schedule):text(row.schedule)),cl=text(row.rating)&&(/^\d+$/.test(text(row.rating))?'CL'+text(row.rating):text(row.rating));
  const own=[describe(type,row,g),dn,(BY_CLASS.test(type)?cl||wall:wall||cl)||NOT_STATED,(text(row.material)&&text(row.material)+(a['ENGINEERING-MATERIAL-BASIS']==='LINE_CONTEXT'?' (as the pipe)':''))||NOT_STATED,pipe?'m':type==='BOLT'&&!bolts?'sets':'pcs'],line=text(a['PIPELINE-REFERENCE']),name=line&&line!=='ROUTE-AUTHORED'?line:NO_LINE;
  if(!lines.has(name))lines.set(name,new Map());
  const key=JSON.stringify([type,own,each===null?null:round(each)]),rows=lines.get(name),old=rows.get(key);
  if(old){old.quantity+=quantity;if(mass!==null)old.mass+=mass;}else rows.set(key,{type,own,quantity,mass,each});
 }
 const rows=[];let item=0,all=0,lacking=0;const weight=n=>n===null?NOT_STATED:round(n,2);
 const total=(line,label,mass,missing)=>rows.push({total:true,cells:['',line,label+(missing?', without the '+missing+(missing===1?' item':' items')+' whose weight is '+NOT_STATED:''),'','','','','','',round(mass,2)]});
 const names=[...lines.keys()].sort((a,b)=>(a===NO_LINE)-(b===NO_LINE)||byName(a,b));
 for(const line of names){
  let mass=0,missing=0;
  for(const r of [...lines.get(line).values()].sort((a,b)=>rank(a.type)-rank(b.type)||byName(a.type,b.type)||byName(b.own[1],a.own[1])||byName(a.own.join(),b.own.join()))){
   const [description,size,wall,material,unit]=r.own;
   rows.push({cells:[++item,line,description,size,wall,material,round(r.quantity),unit,r.each===null?NOT_STATED:round(r.each),weight(r.mass)]});
   if(r.mass===null)missing++;else mass+=r.mass;
  }
  total(line,line===NO_LINE?'Total without a line number':'Total '+line,mass,missing);all+=mass;lacking+=missing;
 }
 if(names.length>1)total('','Total of '+names.length+' lines',all,lacking);
 return {columns:[...BUYING_COLUMNS],rows,items:item};
}
