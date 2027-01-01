// Stud bolts with two heavy hex nuts, in kg: the weight at 100 mm and what each further 100 mm adds. Read on 1 Jan 2027 at
// boltport.com/weights/stud-bolt-with-2-heavy-hex-nuts-imperial-sizes (ASME B16.5 and B18.2.2), 100 and 400 mm.
import {boltInchesToMm} from './bolt-size.js';
const AT={'1/2':[.149,.390],'5/8':[.235,.616],'3/4':[.373,.934],'7/8':[.528,1.296],1:[.722,1.730],'1-1/8':[.963,2.262],'1-1/4':[1.232,2.861],'1-3/8':[1.562,3.557],'1-1/2':[1.943,4.346],'1-5/8':[2.424,5.268],'1-3/4':[2.888,6.218],'1-7/8':[3.470,7.310],2:[4.124,8.504],'2-1/4':[5.602,11.212],'2-1/2':[7.447,14.437],'2-3/4':[9.368,17.858],3:[11.464,21.634],'3-1/4':[13.995,26.145],'3-1/2':[17.859,32.019],'3-3/4':[21.229,37.129],4:[25.992,44.256]};
const BY_MM=new Map(Object.entries(AT).map(([size,v])=>[boltInchesToMm(size),v]));
export const BOLT_WEIGHT_BASIS='Published weight of stud bolts with two heavy hex nuts';
/** The weight of one stud bolt with its two nuts, or null when no published weight covers the size. */
export function studBoltKg(size,lengthMm){
 const w=BY_MM.get(boltInchesToMm(size));return w&&lengthMm>0?w[0]+(w[1]-w[0])*(lengthMm-100)/300:null;
}
