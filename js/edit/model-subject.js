// The selected parts of the Smart 2D model, in the form the selection bar works with. Every change goes
// through the same engine commands as the forms: joined steel follows, connected pipes move along.
import {isTrayMember} from '../../core/engineering/steel-member.js';
import {createSolidSubject} from './solid-subject.js';
import {isSolidRecord} from '../../core/engineering/solid-edit.js';
import {asCornerPoint,isVisualRouteCorner} from '../../core/engineering/visual-route-corner.js';
import {uid,routeModelToComponents} from '../../editor/route-engine-utils.js';
import {planSteelEdit,steelName} from '../../core/engineering/steel-frame-edit.js';
import {steelPointFeatures} from '../../core/engineering/steel-joints.js';
import {createModelGhost} from './model-ghost.js';
import {partRefs,pickText} from './pick-scope.js';
import {editablePart,partEditCommand} from '../../core/engineering/part-edit.js';
import {add} from './view-frame.js';
import {canSetValveOperator,valveOperatorClock,valveOperatorCommand} from '../../core/engineering/valve-operator.js';
import {during} from '../macros/live.js';
import {partLine} from '../macros/words.js';
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite),xyz=p=>({x:p.x,y:p.y,z:p.z});
const plural=(n,w)=>n+' '+w+(n===1?'':'s');
const pointsOf=c=>[c.geometry?.ep1,c.geometry?.ep2,c.geometry?.origin,...(c.type==='GUIDE'?c.geometry?.points||[]:[])].filter(finite).map(xyz);

export function createModelSubject({engine,ids,components,renderer,pickId,remove}){
 const model=engine.getState().model,byId=new Map(components.map(c=>[c.id,c])),parts=ids.map(id=>byId.get(id)).filter(Boolean);if(!parts.length)return null;
 if(parts.every(isSolidRecord))return createSolidSubject({engine,parts,components,renderer,pickId});
 const target=editablePart(model,parts,partRefs(model,parts));if(!target)return null;
 const {part,owners,owner,kind,steel,one,extent,min,max,ends,anchor,slide,ref,can,routeIds}=target,{equipment}=owners.at(-1),chosen=new Set(ids);
 const name=steel?one?steelName(owner.route):parts.every(p=>isTrayMember(p.attributes))?plural(parts.length,'cable tray'):parts.some(p=>isTrayMember(p.attributes))?plural(parts.length,'member'):plural(parts.length,'steel member'):kind==='corner'?'Corner without elbow':one?part.type==='PIPE'?'Pipe':part.type==='GUIDE'?'Guide':part.type.toLowerCase().replaceAll('-',' ').replace(/^./,c=>c.toUpperCase()):plural(parts.length,'part');
 const ghost=createModelGhost(renderer);
 const joined=slide?components.filter(c=>c.id!==part.id&&slide.ids.includes(c.attributes?.ENGINEERING_ATTACHMENT_ID||c.id)&&c.attributes?.ROUTE_ID===ref.routeId):[];
 let companions=slide?joined:null,copyId=null,note='';
 const sides=mm=>{const a=slide.before+mm,b=slide.after-mm;return a<0||b<0?'Only '+Math.floor(mm<0?slide.before:slide.after)+' mm of pipe on this side':'Pipe before '+Math.round(a)+' mm, after '+Math.round(b)+' mm';};

 /** The engine command for an intent. */
 function plan(intent){
  if(intent.kind==='copy')copyId??=steel?globalThis.crypto.randomUUID():uid(kind==='guide'?'guide':'copy');
  const c=partEditCommand(target,intent,{copyId});return {...c,run:o=>c.network?engine.executeNetwork(c.network,o):engine.executeAsync(c.command,o)};
 }
 // Which parts move along with a pipe: asked once, and shown as soon as the answer is there.
 async function findCompanions(){
  if(companions||kind!=='span')return;companions=[];
  try{const r=await engine.previewNetwork({type:'translate',routeId:owner.route.id,dx:1,dy:0,dz:0}),moved=new Set((r.routes||[]).map(x=>x.id)),others=new Set((r.components||[]).map(c=>c.id));
   if(engine.getState().model!==model)return;companions=components.filter(c=>!chosen.has(c.id)&&(others.has(c.id)||moved.has(c.attributes?.ROUTE_ID||c.metadata?.source?.routeId)));note=companions.length?plural(companions.length,'connected part')+' move along':'';ghost.extend(companions);}catch{/* the move itself reports what is wrong */}
 }
 let cost=0,last=0;
 function followers(intent){
  const now=performance.now();if(!steel||intent.kind==='copy'||cost>20&&now-last<cost*8)return;
  try{const p=planSteelEdit(model,plan(intent).steel),own=new Set(intent.kind==='move'?routeIds:[]),changed=p.routes.filter(r=>!own.has(r.id));ghost.follow(routeModelToComponents(changed,[]));note=changed.length&&intent.kind==='move'?plural(changed.length,'joined member')+' follow':'';}catch{ghost.follow([]);}
  last=performance.now();cost=last-now;
 }
 async function commit(intent){
   if(intent.kind==='delete'&&kind==='mixed'){
    const refs=partRefs(model,parts),r=await engine.executeNetwork({type:'deleteParts',routeId:refs[0].routeId,parts:refs},{isCurrent:()=>engine.getState().model===model});if(!r)throw Error('Not changed: the model changed meanwhile');
    return {text:[pickText(model,parts).replace(/ picked$/,'')+' deleted',...(engine.getState().diagnostics?.networkWarnings||[])].join('; '),warning:false};
   }
   if(intent.kind==='delete'&&!steel&&kind!=='guide'){remove(part);return null;}
   const p=plan(intent),notes=p.steel?planSteelEdit(model,p.steel).notes:[],done=await p.run({isCurrent:()=>engine.getState().model===model});copyId=null;
   if(!done)throw Error('Not changed: the model changed meanwhile');
   const warnings=kind==='guide'?[]:engine.getState().diagnostics?.networkWarnings||[],verb={copy:'copied',move:'moved',rotate:'rotated',stretch:'stretched',delete:'deleted'}[intent.kind];
   const text=[...(notes.length?notes:[name+' '+verb+(note&&intent.kind==='move'?' · '+note.replace('move','moved'):'')]),...warnings].join('; ');return {text,warning:Boolean(warnings.length)};
  }
 return {native:false,name,along:slide&&{axis:slide.axis,note:sides},changeable:parts.some((p,i)=>!owners[i].equipment&&!['SUPPORT','GUIDE'].includes(p.type)&&!isSolidRecord(p)&&!isVisualRouteCorner(p)),min,max,anchor,points:ends||extent.slice(0,40),ends,part,can,kind,get note(){return note||(slide?sides(0):'');},
  why:kind==='corner'?asCornerPoint(part).label:kind==='attachment'?'It sits on its pipe. Use Position on pipe to move it.':kind==='mixed'?pickText(model,parts):kind==='inline'&&!can.move?'It is connected. Move the pipe it belongs to.':'',
  ...(one&&kind==='attachment'&&canSetValveOperator(part)?{async rotateOperator(){
   const result=await engine.executePrepared([valveOperatorCommand(part,valveOperatorClock(part.geometry)+90)],{isCurrent:()=>engine.getState().model===model});
   if(!result)throw Error('Model changed; select the valve again');
  }}:{}),
  hit(ev){const id=pickId(ev);return id&&chosen.has(id)?id:null;},
  *targets(){
   const moving=new Set(routeIds),along=new Set((companions||[]).map(c=>c.id));
   for(const f of steelPointFeatures(model.routes.filter(r=>!moving.has(r.id))))yield {point:f.point,kind:f.role==='MIDPOINT'?'MID':'END'};
   for(const c of components)if(!chosen.has(c.id)&&!along.has(c.id)&&c.type!=='STEEL-MEMBER')for(const point of pointsOf(c))yield {point,kind:'END'};
  },
  start(op){if(op==='move'||op==='copy'||op==='rotate')void findCompanions();},
  preview(intent){
   if(intent.kind==='stretch'){const a=ends[1-intent.end],b=add(ends[intent.end],intent.delta);ghost.line([a,b]);}
   else ghost.show([...parts,...(companions||[])],intent,intent.pivot||anchor);
   followers(intent);if(slide)note=sides(intent.delta.x*slide.axis.x+intent.delta.y*slide.axis.y+intent.delta.z*slide.axis.z);
  },
  clear(){ghost.clear();if(slide)note='';},
  commit:intent=>during(()=>partLine(intent),ids,()=>commit(intent)),
  destroy(){ghost.clear();},
 };
}
