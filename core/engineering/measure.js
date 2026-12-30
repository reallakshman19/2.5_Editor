// Distance and area of authored geometry, in words for people. Nothing in the model changes.
import {guideMeasurement} from '../../geometry/engineering-guide-line-edit.js';
const far=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z),tenth=n=>Math.round(n*10)/10+0;
/** Distance with its parts, for example "6000 mm · ΔX 6000 · ΔY 0 · ΔZ 0". */
export const distanceText=(a,b)=>tenth(far(a,b))+' mm · '+['x','y','z'].map(k=>'Δ'+k.toUpperCase()+' '+tenth(b[k]-a[k])).join(' · ');
export const areaText=a=>a<1e5?Math.round(a)+' mm²':Number((a/1e6).toPrecision(6))+' m²';
/** Area and edge length of the outline through these points. */
export function outlineText(points){
 const ring=[...points,points[0]],edge=points.reduce((n,p,i)=>n+far(p,ring[i+1]),0);
 return areaText(guideMeasurement({path:{kind:'POLYLINE',closed:true,definition:ring}},'area').value)+' · edge '+tenth(edge)+' mm';
}
