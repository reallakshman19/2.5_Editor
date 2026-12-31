// Sizes, schedules and classes in a macro line are held against the catalogue before anything is drawn.
// A pipe with its own outside diameter in the line may have any size, and one with its own wall any schedule.
import {createRecordFinder,dnText} from '../core/engineering/part-change-records.js';
import {dnOfNps} from './macro-input-guards.js';
import {nominalSizeToDn} from '../core/engineering/nominal-size.js';
const plain=v=>String(v).trim().toUpperCase(),sch=v=>plain(v).replace(/^SCH(?:EDULE)?[\s.]*/,''),rate=v=>plain(v).replace(/^CL(?:ASS)?\s*/,'').replace(/(?:#|LB)$/,'');
/** Classes of forged fittings (ASME B16.11). The flange and valve tables give the others. */
const FORGED=['2000','3000','6000','9000'];
const dnOf=v=>{const s=plain(v).replace(/\s*NB$/,'');return /^\d+(?:\.\d+)?$/.test(s)?s:String(nominalSizeToDn(s)??'')||null;},near=(list,v)=>[...list].sort((a,b)=>Math.abs(a-v)-Math.abs(b-v)).slice(0,2).sort((a,b)=>a-b);
export async function checkPipeValues(name,args,resolver){
 const opts=Object.fromEntries(args.map(t=>/^([^=]+)=(.*)$/.exec(String(t))).filter(Boolean).map(m=>[m[1].trim().toUpperCase().replaceAll('-','_'),m[2].trim()])),given=(...keys)=>keys.map(k=>opts[k]).find(v=>v!==undefined&&v!=='');
 const size=given('SIZE','NPS','NOMINAL_SIZE'),branch=given('BRANCH_SIZE'),schedule=given('SCHEDULE','SCH'),rating=given('CLASS','RATING');if(!size&&!branch&&!schedule&&!rating)return;
 const finder=createRecordFinder(resolver);try{await finder.prepare(['PIPE','FLANGE','VALVE']);}catch{return;} // without the catalogue nothing can be said
 const rows=f=>resolver.library.rows(f)||[],pipes=rows('PIPE'),sizes=new Set(pipes.map(r=>dnText(r.size))),ownOd=given('OD','OD_MM'),ownWall=given('WALL','WT','WALL_THICKNESS_MM');if(!pipes.length)return;
 let dn=null;
 for(const [value,key] of [[size,opts.SIZE?'SIZE':opts.NPS?'NPS':'SIZE'],[branch,'BRANCH_SIZE']])if(value){
  const typed=key==='NPS'?dnOfNps(value):dnOf(value),of=sizes.has(typed)?typed:null;
  if(!of&&!ownOd)throw Error(`${name}: ${key} ${value} is not a pipe size`+(Number(typed)>0?`. Next to it are DN ${near(sizes,Number(typed)).join(' and DN ')}`:'')+'. For a special pipe give OD= and WALL=');
  if(key!=='BRANCH_SIZE')dn=of;
 }
 if(schedule&&!ownWall&&!ownOd){
  const here=dn?pipes.filter(r=>dnText(r.size)===dn):pipes,known=new Set(here.flatMap(r=>[sch(r.schedule),...(dn?finder.twins(dn,r.schedule).map(sch):[])]));
  if(!known.has(sch(schedule))&&!(dn&&finder.pipe(dn,schedule)))throw Error(`${name}: there is no schedule ${schedule}`+(dn?` for DN ${dn}. Choose one of ${[...new Set(here.map(r=>sch(r.schedule)))].join(', ')}`:'')+', or give WALL=');
 }
 if(rating){const known=new Set([...rows('FLANGE'),...rows('VALVE')].map(r=>rate(r.rating)).filter(Boolean));if(!known.has(rate(rating))&&!FORGED.includes(rate(rating)))throw Error(`${name}: there is no class ${rating}. Choose one of ${[...known].sort((a,b)=>a-b).concat(FORGED.filter(v=>!known.has(v))).join(', ')}`);}
}
