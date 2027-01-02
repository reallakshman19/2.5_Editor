// The first values of walls, slabs, extrusions and openings, in the forms and in macros.
import {OPENING_SIZES} from './wall-openings.js';
export const SHAPE_VALUES={WALL:{heightMm:2700,thicknessMm:150,level:0,material:'Plaster',line:'CENTRE'},SLAB:{heightMm:150,level:0,material:'Concrete',by:'BOX'},EXTRUSION:{heightMm:750,level:0,material:'White laminate',by:'BOX'},REVOLVE:{segments:36,phiStartDeg:0,phiLengthDeg:360,material:'Brushed steel'},TUBE:{radiusMm:140,bendRadiusMm:280,tubularSegments:28,radialSegments:14,cornerMode:'fillet_elbow',material:'Brushed steel'},COIL:{radiusMm:100,wireRadiusMm:18,heightMm:560,turns:6,material:'Brass'},MESH_GRID:{widthMm:480,depthMm:1600,heightMm:1000,material:'Demister mesh'},OPENING:{kind:'DOOR',DOOR:{...OPENING_SIZES.DOOR},WINDOW:{...OPENING_SIZES.WINDOW},OPENING:{...OPENING_SIZES.OPENING}}};
/** The outline of a rectangle from two corners. */
export const boxOutline=(a,b)=>[a,{...a,x:b.x},{...b,z:a.z},{...a,y:b.y}];
