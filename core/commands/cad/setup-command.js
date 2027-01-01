import {CadCommand} from './cad-command.js';
import {ChangeSet,restoreEntityState,snapshotEntityState} from './change-set.js';
import {cleanSetup,ownDimStyle,sameSetup} from '../../../geometry/cad/drawing-setup.js';
import {dimensionStyleOverrides} from '../../../geometry/cad/dimension-measure.js';
/** Replaces the styles, sheets and title block of a drawing as one step. */
export class SetSetupCommand extends CadCommand{
 constructor(setup,description='Change sheets and styles'){super({name:'SET_SETUP',description});this.setup=cleanSetup(setup);}
 validateOperands(){}
 execute(document){this.previous=document.setup??null;return this._put(document,this.setup);}
 undo(document){return this._put(document,this.previous);}
 _put(document,setup){
  const changes=new ChangeSet(this.name);
  if(!sameSetup(document.setup,setup))changes.addResource('SETUP','drawing');
  document.setup=setup;this.executed=setup===this.setup;return changes;
 }
}
/** Gives dimensions a style and with it a text height in the units of the drawing. An empty name takes the style off. */
export class SetDimensionStyleCommand extends CadCommand{
 constructor(entityIds,styleName,textHeight){super({name:'SET_DIM_STYLE',description:'Change the style of dimensions'});this.entityIds=[...entityIds||[]];this.styleName=String(styleName??'');this.textHeight=Number(textHeight);this.before=[];}
 validateOperands(document,entities,ctx=null){
  if(!entities.length||entities.some(e=>e.type!=='DIMENSION'))throw Error('Choose dimensions for a dimension style');
  if(!(this.textHeight>0)||!Number.isFinite(this.textHeight))throw Error('Text height must be positive');
  if(this.styleName&&!ownDimStyle(ctx?.styled||document,this.styleName)&&!document.tables.dimStyles.hasRecord(this.styleName))throw Error('Unknown dimension style');
 }
 execute(document){
  this.validate(document);const changes=new ChangeSet(this.name);this.before=[];
  for(const id of this.entityIds){
   const e=document.getEntity(id),before=snapshotEntityState(e),factor=Number(e.attributes.linearFactor??dimensionStyleOverrides(e).get(144));
   if(this.styleName)e.attributes.styleName=this.styleName;else delete e.attributes.styleName;
   e.attributes.textHeight=this.textHeight;if(factor>0&&factor!==1)e.attributes.linearFactor=factor;
   if(e.attributes.blockName)e.attributes.blockName='';
   e.markModified();this.before.push([id,before]);changes.addModified(id,e,before,snapshotEntityState(e));
  }
  this.executed=true;return changes;
 }
 undo(document){
  const changes=new ChangeSet('UNDO_'+this.name);
  for(const [id,before] of this.before){const e=document.getEntity(id);if(!e)continue;const now=snapshotEntityState(e);restoreEntityState(e,before,document);changes.addModified(id,e,now,before);}
  this.executed=false;return changes;
 }
}
