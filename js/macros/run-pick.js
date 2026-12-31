// PICK and SET of the macro language, in the drawing and in the model. SET goes through the rows of the property panel, so
// it takes the names, the units and the checks that the panel has.
import {findPicked} from './words.js';
import {mergeGroups} from '../properties/rows.js';
import {readNumber} from '../properties/number-input.js';
import {modelSubject} from '../properties/model-rows.js';
import {drawSubject} from '../properties/draw-rows.js';
import {commitNativeMacro} from '../../macro/macro-native-transaction.js';
const drawing=ctx=>{const c=ctx.getCadCoordinator?.();return c?.hasDocument?.()?c:null;};
export function runPick(args,ctx){
 if(!args.length)throw Error('Usage: PICK kind x,y,z – for example PICK VALVE 2000,0,0');const cad=drawing(ctx),named=/^ID=(.+)$/i.exec(args[0])?.[1].split(',');
 const all=cad?cad.session.document.entities.filter(e=>!e.state?.deleted):ctx.getComponents(),found=named?named.map(id=>all.find(c=>c.id===id)||(()=>{throw Error('There is no part '+id);})()):findPicked(args,all),ids=found.map(c=>c.id);
 if(cad){cad.session.selectionManager.select(ids);cad.gripController?.setSelectedEntities?.(found,cad.session.document);cad._ctx?.renderer?.highlightEntityIds?.(ids);}else ctx.select?.(ids);
 ctx.pickedIds=ids;return {message:ids.length+(ids.length===1?' part picked':' parts picked'),count:ids.length};
}
const clean=t=>String(t).toLowerCase().replace(/[_\s]+/g,' ').trim();
export async function runSet(args,ctx){
 if(args.length<2)throw Error('Usage: SET property value – for example SET "Support tag" PS-101');const value=args.slice(1).join(' '),wanted=clean(args[0]),cad=drawing(ctx);let subject;
 if(cad){
  const ids=ctx.pickedIds?.filter(id=>cad.session.getEntity(id))||[],list=(ids.length?ids:cad.session.selectionManager.getIds()).map(id=>cad.session.getEntity(id)).filter(Boolean);if(!list.length)throw Error('Pick an object first');
  subject=drawSubject({session:cad.session,entities:list,commit:async command=>{const r=await commitNativeMacro(cad.session,command,ctx);cad._ctx?.renderer?.renderCadModel?.(r.renderModel,{autoFit:false});return true;}});
 }else{
  const engine=ctx.getRouteEngine?.();if(!engine)throw Error('SET works in 2D Draw and Smart 2D Model');const all=ctx.getComponents(),ids=(ctx.pickedIds?.length?ctx.pickedIds:ctx.getSelection?.()||[]),components=ids.map(id=>all.find(c=>c.id===id)).filter(Boolean);if(!components.length)throw Error('Pick a part first');
  subject=modelSubject({engine,components,resolver:null,by:'macro-set',change:w=>{throw Error('Use CHANGE '+Object.entries(w.to||{}).map(([k,v])=>({rating:'CLASS',subtype:'TYPE',specId:'SPEC'}[k]||k.toUpperCase())+'='+v).join(' ')+' for this');}});
 }
 const rows=mergeGroups(subject.parts.map(p=>subject.groups(p)),{any:subject.any}).flatMap(g=>g.rows.map(r=>({...r,id:g.id+'/'+(r.key??r.label),parts:r.parts||[r]}))),full=rows.filter(r=>clean(r.name||r.label)===wanted),fits=full.length?full:rows.filter(r=>[r.label,r.key,r.field].some(n=>n&&clean(n)===wanted)),row=fits[0];if(fits.length>1&&new Set(fits.map(r=>r.name||r.label)).size>1)throw Error('“'+args[0]+'” can mean '+fits.map(r=>'“'+(r.name||r.label)+'”').join(' or '));
 if(!row)throw Error('The picked parts have no property “'+args[0]+'”. They have: '+rows.filter(r=>!r.fixed&&r.type!=='button').slice(0,14).map(r=>r.label).join(', '));if(row.fixed)throw Error(row.label+' can not be changed here');
 let input;if(value==='-')input={value:null,clear:Boolean(row.clear)};
 else if(row.type==='number'){input=readNumber(value,{unit:row.unit==='mm'?'mm':'',min:row.min??null,max:row.max??null,above:row.above??null,integer:row.integer});if(input.error)throw Error(row.label+': '+input.error);}
 else if(row.options&&row.type!=='text'){const o=row.options.find(([v,t])=>clean(v)===clean(value)||clean(t)===clean(value));if(!o)throw Error(row.label+' takes one of: '+row.options.map(([v,t])=>t||v||'nothing').slice(0,20).join(', '));input={value:o[0]};}
 else input={value};
 const done=await subject.apply(row,input);if(done===false)throw Error('Nothing was changed');return {message:row.label+' set on '+subject.parts.length+(subject.parts.length===1?' part':' parts')};
}
