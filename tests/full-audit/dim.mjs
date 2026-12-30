// Does the number of a new dimension follow when the drawing is changed? A new dimension on screen holds its number as fixed text ("Text override").
import {C,doc,add} from './geom.mjs';
const mk=()=>{const s=doc();add(s,'LINE',{start:{x:0,y:0,z:0},end:{x:12000,y:0,z:0}});const d=add(s,'DIMENSION',{defPoints:{p10:{x:12000,y:1500,z:0},p11:{x:6000,y:1500,z:0},p13:{x:0,y:0,z:0},p14:{x:12000,y:0,z:0}},rotation:0});d.attributes.dimType=0;d.attributes.text='12000 mm';return [s,d];};
console.log(Object.keys(C).filter(k=>/Stretch|Scale|EditGeom|Edit/.test(k)).join());
const show=(n,s)=>{const d=s.document.entities.find(e=>e.type==='DIMENSION'),g=d.geometry.defPoints;console.log(n,'| measured',Math.abs(g.p14.x-g.p13.x),'| text',d.attributes.text);};
const go=(n,f)=>{const [s,d]=mk();try{s.executeCommand(f(s,d));show(n,s);}catch(e){console.log(n,'ERR',e.message);}};
go('type a new end point in the panel',(s,d)=>new C.EditGeometryCommand(d.id,{end:{x:9000,y:0}}));
if(C.ScaleEntitiesCommand)go('scale all by 2',(s)=>new C.ScaleEntitiesCommand(s.document.entities.map(e=>e.id),{x:0,y:0,z:0},2));
if(C.StretchEntitiesCommand)go('stretch the right end by -2000',(s)=>new C.StretchEntitiesCommand({entityIds:s.document.entities.map(e=>e.id),crossingBox:{minX:11000,maxX:13000,minY:-1000,maxY:3000},box:{minX:11000,maxX:13000,minY:-1000,maxY:3000},bounds:{minX:11000,maxX:13000,minY:-1000,maxY:3000},delta:{x:-2000,y:0,z:0},dx:-2000,dy:0}));
console.log('--- the same with the number left to the measurement (<>)');
{const [s,d]=mk();d.attributes.text='<>';s.executeCommand(new C.ScaleEntitiesCommand(s.document.entities.map(e=>e.id),{x:0,y:0,z:0},2));show('scale all by 2',s);}
