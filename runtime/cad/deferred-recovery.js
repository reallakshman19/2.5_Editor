// A copy of a large drawing takes a second or more to make. It is made when the user pauses, in short steps that let
// go of the page, and starts anew when an edit comes in between. After LIMIT ms of steady work it is made in one go,
// so a closed or crashed browser loses no work that is older than that.
import {drainCadSteps,runCadSteps} from '../../core/cad-work-slices.js';
const PAUSE=1200,LIMIT=15000;
export class DeferredRecovery{
 constructor({pause=PAUSE,limit=LIMIT,now=()=>performance.now(),page=globalThis.document}={}){
  Object.assign(this,{pause,limit,now});this.job=null;this.timer=null;this.first=null;this.run=0;
  // A page that goes to the background may never come back.
  page?.addEventListener?.('visibilitychange',()=>{if(page.visibilityState==='hidden')this.flush();});
 }
 get pending(){return Boolean(this.job);}
 /** `steps` captures the drawing as it is then, `done` takes the copy, `failed` the error. */
 request(job){
  this.job=job;this.run++;this.first??=this.now();clearTimeout(this.timer);
  const left=this.first+this.limit-this.now();
  if(left<=0){this.flush();return;}
  this.timer=setTimeout(()=>void this._steps(),Math.min(this.pause,left));
 }
 async _steps(){
  const job=this.job,run=++this.run,current=()=>this.run===run&&this.job===job;
  try{const copy=await runCadSteps(job.steps(),{isCurrent:current});if(current()){this._settle();job.done(copy);}}
  catch(error){if(current()){this._settle();job.failed(error);}}
 }
 /** Makes the copy now. The page waits for it, so this is for leaving a drawing, not for an edit. */
 flush(){
  const job=this.job;if(!job)return;this._settle();
  try{job.done(drainCadSteps(job.steps()));}catch(error){job.failed(error);}
 }
 cancel(){if(this.job)this._settle();}
 _settle(){clearTimeout(this.timer);this.job=null;this.first=null;this.run++;}
}
