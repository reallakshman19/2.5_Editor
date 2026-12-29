// The first values of walls, slabs, extrusions and openings, in the forms and in macros.
import {OPENING_SIZES} from './wall-openings.js';
export const SHAPE_VALUES={WALL:{heightMm:2700,thicknessMm:150,level:0,material:'Plaster',line:'CENTRE'},SLAB:{heightMm:150,level:0,material:'Concrete',by:'BOX'},EXTRUSION:{heightMm:750,level:0,material:'White laminate',by:'BOX'},OPENING:{kind:'DOOR',DOOR:{...OPENING_SIZES.DOOR},WINDOW:{...OPENING_SIZES.WINDOW},OPENING:{...OPENING_SIZES.OPENING}}};
/** The outline of a rectangle from two corners. */
export const boxOutline=(a,b)=>[a,{...a,x:b.x},{...b,z:a.z},{...a,y:b.y}];
