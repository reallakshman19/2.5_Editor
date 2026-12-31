// A pipe that goes straight back along itself is a slip of the pointer or of a typed number: no fitting makes that turn.
const same=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
/** True when b to c runs back over a to b. */
export function turnsBack(a,b,c){
 const l=same(a,b),m=same(b,c);if(!(l>1e-6&&m>1e-6))return false;
 return ((b.x-a.x)*(c.x-b.x)+(b.y-a.y)*(c.y-b.y)+(b.z-a.z)*(c.z-b.z))/(l*m)<-1+1e-10;
}
export function refuseTurnBack(points){
 for(let i=2;i<points.length;i++)if(turnsBack(points[i-2],points[i-1],points[i]))throw Error('The pipe turns straight back on itself at '+['x','y','z'].map(k=>Math.round((Number(points[i-1][k])||0)*10)/10).join(','));
}
