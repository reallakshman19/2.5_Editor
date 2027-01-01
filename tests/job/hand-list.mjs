// What the complete job must measure, worked out by hand from the points that were typed and from public tables.
// Nothing here is read from the editor or from its catalogue.
//
// Public sizes, read on 30 Dec 2026:
//   90 deg long radius elbow DN 200, centre to end 305 mm, and reducer DN 150 x 100, 140 mm: blog.projectmaterials.com (ASME B16.9)
//   reducing tee DN 200 x 150, 178 along the run and 168 to the branch: wermac.org, dim_tees_red_5-16 (ASME B16.9)
//   weld neck flange class 150, length through hub: DN 200 3.94 in, DN 150 3.44 in, DN 100 2.94 in, so 100, 87 and 75 mm:
//   apiint.com (ASME B16.5)
//   class 150 raised face, face to face: gate valve DN 200 292 mm, swing check valve DN 150 356 mm: wermac.org, dim_valves_ff
//   (ASME B16.10)
// The gasket thickness of 3.3 mm is that of the catalogue row, taken as given.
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
/**
 * What one piece weighs, read from the tables of PipeComponentData (file, line), because the standards give no weights.
 * Check by hand: the DN 200 elbow is 478.8 mm of bent pipe at 42.5 kg/m, 20.4 kg.
 */
export const PIECE_KG={
 'ELBOW 200':20.3,   // Ftbw/90Elbow40.csv 17
 'TEE 200':28,       // Ftbw/ReducingTee40.csv 17
 'REDUCER 150':3.9,  // Ftbw/Reducers40.csv 16
 'FLANGE 200':17.7,'FLANGE 150':10.9,'FLANGE 100':6.8, // Flan/Flg150.csv 17, 16, 14
 'VALVE 200':144,    // Vlfl/VLV1150.csv 16
 'VALVE 150':77,     // Vlfl/VLV5150.csv 15
 // Stud bolts 3/4 in with two heavy hex nuts, eight in a set: 110 mm at class 150 DN 200, 100 mm at DN 150 (ASME B16.5).
 // One weighs 0.373 kg at 100 mm and 0.560 kg at 200 mm: boltport.com, stud bolt with 2 heavy hex nuts.
 'BOLT 200':8*(.373+.187*.1),'BOLT 150':8*.373,
 'GASKET 200':.434,'GASKET 150':.302, // Gspr/Gspr1.csv 14, 13
};
export const PIECES={'ELBOW 200':2,'TEE 200':1,'REDUCER 150':1,'FLANGE 200':4,'FLANGE 150':2,'FLANGE 100':1,'VALVE 200':1,'VALVE 150':1,'GASKET 200':2,'GASKET 150':2,'BOLT 200':2,'BOLT 150':2};
/** Supports: no table gives their weight, so the lists have to say so. */
export const NO_WEIGHT=['SUPPORT'];
/** The part's own outside diameter in mm. A valve has none in the tables. */
export const OWN_OD={'FLANGE 200':345,'FLANGE 150':280,'FLANGE 100':230,'GASKET 200':279.4,'GASKET 150':222.3,'VALVE 200':null,'VALVE 150':null};
export const COUNT={PIPE:8,ELBOW:2,TEE:1,REDUCER:1,VALVE:2,FLANGE:7,GASKET:4,BOLT:4,SUPPORT:2};
export {near};
