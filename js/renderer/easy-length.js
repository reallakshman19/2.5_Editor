// Lengths that are easy to read: what the mouse gives is rounded to what the eye can tell apart.
/** 1, 2 or 5 times a power of ten, at least `least`. */
export function niceStep(least){if(!(least>0)||!Number.isFinite(least))return 1;const p=10**Math.floor(Math.log10(least));return [1,2,5,10].map(m=>m*p).find(s=>s>=least*(1-1e-9));}
export function roundTo(value,step){const n=Math.round(value/step)*step;return Number(n.toPrecision(12))+0;}
const KEYS=['x','y','z'];
/** The same direction with a round length: on the axis of a fitting or at a fixed angle. */
export function roundAlong(from,to,step){
 const l=Math.hypot(...KEYS.map(k=>to[k]-from[k]));if(!(l>step/2))return to;const f=roundTo(l,step)/l;
 return Object.fromEntries(KEYS.map(k=>[k,to[k]===from[k]?from[k]:from[k]+(to[k]-from[k])*f]));
}
/** Round distances from the last point in each direction; the first point is round itself. */
export const roundPoint=(from,to,step)=>Object.fromEntries(KEYS.map(k=>[k,!from?roundTo(to[k]||0,step):to[k]===from[k]?from[k]:from[k]+roundTo(to[k]-from[k],step)]));
