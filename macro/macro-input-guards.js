// Reject authored input that can only produce degenerate geometry. A missing dimension stays
// "unknown" as before; a dimension that is typed but not a positive number is an error.
import {nominalSizeToDn} from '../core/engineering/nominal-size.js';
import {refuseTurnBack} from '../editor/turns-back.js';
export const MIN_SPAN_MM=.5;
/** Farther than this from the origin is no place on a site. National grids stay well inside: 10,000 km. */
export const FAR_MM=1e10;
const DIAMETERS=new Set(['OD','OD_MM','OD1','OD2','BORE','DN','BRANCH-OD','BRANCH_OD','BRANCH-BORE','WALL','WALL2','WT','WALL_THICKNESS_MM','BRANCH-WALL','BRANCH_WALL']);
const COMMANDS=new Set(['PIPE','ELBOW','TEE','FLANGE','VALVE','REDUCER','ROUTE','RUN','LINE','POLYLINE','PLINE','PIPE_ATTACHMENT']);
const LISTED=new Set(['SIZE','NPS','NOMINAL_SIZE','BRANCH_SIZE','SCHEDULE','SCH','CLASS','RATING']);
/** NPS=8 is 8 inches, DN 200. No pipe has more than 60 inches: a larger number is a DN already. */
export const dnOfNps=v=>Number(v)>60?String(v):String(nominalSizeToDn('NPS '+v)??v);
/** The line draws pipe or parts with a size, schedule or class that the catalogue knows, or does not. */
export const namesPipeValues=(name,args)=>COMMANDS.has(name)&&args.some(t=>LISTED.has(String(t).split('=')[0].trim().toUpperCase().replaceAll('-','_')));
export function requirePositiveDimensions(name,args){
 for(const token of args||[]){const point=/^(?:[A-Z_]+=)?@?(-?[\d.e+-]+(?:,-?[\d.e+-]+){1,2})$/i.exec(String(token));if(point&&point[1].split(',').some(v=>Math.abs(Number(v))>FAR_MM))throw Error(`${name}: ${point[1]} is more than 10,000 km away. Coordinates are in mm`);}
 if(!COMMANDS.has(name))return;
 for(const token of args||[]){
  const at=String(token).indexOf('=');if(at<1)continue;
  const key=String(token).slice(0,at).trim().toUpperCase(),value=String(token).slice(at+1).trim();
  if(DIAMETERS.has(key)&&!(value!==''&&Number.isFinite(Number(value))&&Number(value)>0))throw Error(`${name}: ${key} must be a positive number in mm (got "${value}")`);
 }
}
export function requireSpan(name,a,b,what='length'){
 const span=Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z);
 if(!(span>MIN_SPAN_MM))throw Error(`${name}: ${what} must be greater than ${MIN_SPAN_MM} mm (got ${Number(span.toFixed(3))} mm)`);
}
export function requirePolylineSpans(name,points){for(let i=1;i<points.length;i++)requireSpan(name,points[i-1],points[i],`span ${i}`);refuseTurnBack(points);}
