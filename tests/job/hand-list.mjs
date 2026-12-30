// What the complete job must measure, worked out by hand from the points that were typed and from public tables.
// Nothing here is read from the editor or from its catalogue.
//
// Public sizes (ASME B16.9, B16.5, B16.10, as printed in open tables such as hardhatengineer.com and engineersedge.com):
//   90 deg long radius elbow, centre to end: DN 200 305 mm       tee DN 200, centre to end 178, branch DN 150 168
//   reducer DN 150 x 100: 140 mm                                 weld neck flange class 150: DN 200 100 (102 in newer tables),
//   gate valve class 150 RF, face to face: DN 200 292            DN 150 87 (89), DN 100 75 (76)
//   swing check valve class 150 RF: DN 150 356                   gasket 3.3 mm as the catalogue row states (taken as given)
// Pipe weight is geometry: pi x (OD - wall) x wall x 7850 kg/m3.
export const GASKET=3.3;
const near=Math.round;
const gate=292+2*GASKET,check=356+2*GASKET; // flange face to flange face over a valve
export const ISO={
 // L-101 along x: flange face at 0, gate valve in the middle of 2500, tee at 5000, corner at 8000
 'L-101 8000':{from:'flange face',to:'elbow centre',parts:[2500-gate/2,gate,5000-2500-gate/2,3000]},
 // the riser, corner to corner
 'L-101 3000':{from:'elbow centre',to:'elbow centre',parts:[]},
 // to the end flange face
 'L-101 6000':{from:'elbow centre',to:'flange face',parts:[]},
 // L-102 from the centre of the header: check valve in the middle of 1500, reducer in the middle of 3000
 'L-102 6000':{from:'tee centre',to:'flange face',parts:[1500-check/2,check,3000-140/2-1500-check/2,140,6000-3000-140/2]},
};
export const SUPPORTS={'PS-1':1000,'PS-2':3000};
const perMetre=(od,t)=>Math.PI*(od-t)*t*7850e-6;
/** Cut lengths: from the hand list less the parts of the fittings (mm). */
export const PIPE={
 200:[2500-gate/2-100-100, 5000-2500-gate/2-100-178, 3000-178-305, 3000-305-305, 6000-305-100],
 150:[1500-check/2-87-168, 3000-70-1500-check/2-87],
 100:[6000-3000-70-75],
};
export const PIPE_KG={200:PIPE[200].reduce((a,b)=>a+b)/1000*perMetre(219.1,8.18),150:PIPE[150].reduce((a,b)=>a+b)/1000*perMetre(168.3,7.11),100:PIPE[100].reduce((a,b)=>a+b)/1000*perMetre(114.3,6.02)};
export const COUNT={PIPE:8,ELBOW:2,TEE:1,REDUCER:1,VALVE:2,FLANGE:7,GASKET:4,BOLT:4,SUPPORT:2};
export {near};
