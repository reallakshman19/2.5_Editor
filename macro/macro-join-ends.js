// A pipe drawn by macro joins the open end or the branch it starts or stops on, as the pipe tool on the screen does.
import {routePortPoints,resolvePhysicalPort} from '../core/engineering/physical-port.js';
import {partName} from '../core/engineering/part-names.js';
import {MEET_MM} from '../core/engineering/diagnostic-findings.js';

const meets=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<=MEET_MM;
/** The free ends at a point, or none when more than one could be meant. */
function freeEnd(model,point){
 const found=(model.routes||[]).flatMap(r=>routePortPoints(r)).filter(p=>meets(p,point)).filter(p=>{const port=resolvePhysicalPort(model,p.ref);return port&&!port.warning;});
 return found.length===1?found[0].ref:null;
}
/**
 * Draws the pipe and joins its ends in one step.
 * @param command the command that draws the pipe, with {routeId,points}
 * @returns {joined,refused}: the names of the parts it is joined to, or why it could not be joined
 */
export async function drawJoined(engine,command){
 const model=engine.getState().model,{routeId,points}=command.payload,ends=[];
 for(const [at,point] of [['start',points[0]],['end',points.at(-1)]]){const ref=freeEnd(model,point);if(ref)ends.push({at,ref});}
 const draw=async refused=>{if(!await engine.executePrepared([command]))throw Error('Route creation cancelled');return {joined:[],refused};};
 if(!ends.length||engine.previewPipeSnapConnection===undefined)return draw(null);
 let plan;
 try{plan=await engine.previewPipeSnapConnection({routeId,ends,commands:[command],toleranceMm:MEET_MM,by:'macro-join'});}
 catch(error){return draw(error.message);}
 if(!await engine.applyBranchConnection(plan))throw Error('Route creation cancelled');
 return {joined:ends.map(({ref})=>partName(model.routes.find(r=>r.id===ref.routeId),ref.ownerId)),refused:null};
}
