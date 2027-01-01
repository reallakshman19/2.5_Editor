// What a change of the styles does to the drawing: the styles themselves, and the texts and dimensions that use them.
import {CompositeCadCommand,EditTextCommand,SetDimensionStyleCommand,SetSetupCommand} from '../../core/commands/cad/index.js';
import {dimStyles,textStyles} from '../../geometry/cad/drawing-setup.js';
import {statedTextHeight,styleTextHeight} from '../../geometry/cad/dimension-size.js';
const key=n=>String(n||'').trim().toUpperCase(),tidy=v=>Number(v.toPrecision(12)),live=doc=>doc.entities.filter(e=>!e.state?.deleted);
/** How many objects of the drawing use a style. */
export const usersOf=(doc,kind,name)=>live(doc).filter(e=>(kind==='dim'?e.type==='DIMENSION':['TEXT','MTEXT'].includes(e.type))&&key(e.attributes?.styleName)===key(name));
/** The styles must have names, each only once. Throws in plain words. */
export function checkStyles(rows,kind){
 const seen=new Set(),what=kind==='dim'?'dimension style':'text style';for(const r of rows){const k=key(r.name);if(!k)throw Error('Every '+what+' needs a name');if(k==='STANDARD')throw Error('STANDARD belongs to the drawing file. Choose another name');if(seen.has(k))throw Error('Two '+what+'s are called '+r.name);seen.add(k);if(!(r.height>=.5&&r.height<=50))throw Error(r.name+': the height is a number from 0.5 to 50 mm');}
}
/**
 * `setup` is the new record; `was` tells for each new style name what it was called before ({dim:{NEW:'old'}, text:{…}}).
 * Objects of a style that changed its height or name follow. Gives one command.
 */
export function styleCommand(doc,setup,was={dim:{},text:{}}){
 const steps=[new SetSetupCommand(setup,'Change styles')];
 for(const [kind,before,after] of [['text',textStyles(doc),setup.textStyles??textStyles(null)],['dim',dimStyles(doc),setup.dimStyles??dimStyles(null)]])for(const s of after){
  const old=before.find(o=>key(o.name)===key(was[kind]?.[s.name]??s.name));if(!old||old.name===s.name&&old.height===s.height)continue;const k=s.height/old.height;
  for(const e of usersOf(doc,kind,old.name)){
   const layer=doc.getLayer?.(e.layerId);if(layer?.locked||layer?.frozen)throw Error(`An object of ${old.name} is on the locked or frozen layer ${e.layerId}. Open that layer first`);
   if(kind==='text')steps.push(new EditTextCommand(e.id,{styleName:s.name,height:tidy(e.attributes.height*k)}));
   else steps.push(new SetDimensionStyleCommand([e.id],s.name,tidy((statedTextHeight(e,doc)??s.height)*k)));
  }}
 return steps.length===1?steps[0]:new CompositeCadCommand(steps,'CHANGE_STYLES','Change styles');
}
/** Gives picked objects a style, with its height at the scale of the drawing. An empty name takes the style off and keeps the size. */
export function applyStyle(doc,bounds,kind,name,entities){
 const list=kind==='dim'?dimStyles(doc):textStyles(doc),s=list.find(o=>key(o.name)===key(name)),h=s&&styleTextHeight(doc,bounds,s.height),steps=[];
 for(const e of entities){if(kind==='dim'&&e.type==='DIMENSION')steps.push(new SetDimensionStyleCommand([e.id],s?s.name:name,h||statedTextHeight(e,doc)||styleTextHeight(doc,bounds,3.5)));else if(kind==='text'&&['TEXT','MTEXT'].includes(e.type))steps.push(new EditTextCommand(e.id,{styleName:s?s.name:'STANDARD',...(h?{height:h}:{})}));}
 return !steps.length?null:steps.length===1?steps[0]:new CompositeCadCommand(steps,'CHANGE_STYLES','Change styles');
}
