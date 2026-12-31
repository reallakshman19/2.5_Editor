import {resolvePipeAuthoringSpec} from '../hud/pipe-spec-resolution.js';
import {createCommand,CommandTypes} from '../editor/command-types.js';
import {uid} from '../editor/route-engine-utils.js';
export const ASYNC_ROUTE_CONTEXT=Symbol('async-route-context');
// Same handler/parser and result formatter for both APIs. Only the mutation
// dispatch differs. A rejected worker operation never produces a success report.
export function afterRouteOperation(result,finish){return result&&typeof result.then==='function'?result.then(value=>{if(value===null)throw Error('Engineering command cancelled');return finish(value);}):finish(result);}
/** Diameter and wall of the catalogue for a size and schedule, exactly as the pipe tool gets them. Values in the line go first. */
async function catalogueSpec(ctx,spec){
 ctx.pipeWarnings=null;const resolver=ctx.getCatalogueResolver?.();if(!resolver||!spec.size||spec.odMm||spec.wallThicknessMm)return spec;
 const r=await resolvePipeAuthoringSpec(spec,{prepareCatalogue:c=>resolver.prepare(c),resolveComponent:q=>resolver.resolveComponent(q)});if(r.warnings.length)ctx.pipeWarnings=r.warnings;return r.spec;
}
/** A pipe that starts or stops on another one is drawn and joined in one step; the part that finds the ends is loaded when it is needed. */
function joiningEngine(engine,ctx,points){
 ctx.pipeJoin='';const touches=p=>engine.getRoutes().some(r=>r.nodes.some(n=>Math.hypot(n.x-p.x,n.y-p.y,n.z-p.z)<=.01));
 if(!engine.previewPipeSnapConnection||!touches(points[0])&&!touches(points.at(-1)))return engine;
 return {executePrepared:async([command])=>{const {joined,refused}=await (await import('../js/edit/index.js')).drawJoined(engine,command);ctx.pipeJoin=joined.length?', joined to '+joined.join(' and '):refused?', not joined: '+refused:'';return true;}};
}
export function createMacroPolyline(engine,ctx,points,spec,meta){
 if(!ctx[ASYNC_ROUTE_CONTEXT]||!engine.executePrepared)return engine.createPolyline(points,spec,meta);
 engine=joiningEngine(engine,ctx,points);
 const routeId=meta.routeId||uid('route');
 return catalogueSpec(ctx,spec).then(spec=>engine.executePrepared([createCommand(CommandTypes.ROUTE_POLYLINE_CREATE,{routeId,points,spec},meta)])).then(route=>{
  if(!route)throw Error('Route creation cancelled');return routeId;
 });
}
export function dispatchMacroRouteEdit(engine,ctx,name,routeId,p,legacy,opts){
 if(!ctx[ASYNC_ROUTE_CONTEXT]||!engine.executePrepared)return legacy(engine,routeId,p,opts);
 const meta={source:'macro-'+name.toLowerCase()};
 let type,payload;
 switch(name){
 case 'MOVE':case 'STRETCH':
  type=name==='MOVE'?CommandTypes.ROUTE_NODE_MOVE:CommandTypes.ROUTE_STRETCH;
  payload={routeId,nodeId:p.nodeId,dx:p.delta.dx,dy:p.delta.dy,dz:p.delta.dz};break;
 case 'ROTATE':
  type=CommandTypes.ROUTE_ROTATE;payload={routeId,pivot:p.pivot,angle:p.angle,axis:p.axis,nodeIds:p.nodeIds};break;
 case 'BREAK':
  type=CommandTypes.ROUTE_BREAK;payload={routeId,segmentId:p.segmentId,point:p.point};break;
 default:return legacy(engine,routeId,p,opts);
 }
 return engine.executePrepared([createCommand(type,payload,meta)]).then(route=>{if(!route)throw Error('Route edit cancelled');return route;});
}
