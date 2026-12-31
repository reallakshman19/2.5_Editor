import {writeGeometry} from '../formats/uxml/simulation-geometry.js';
import {buildSolidGeometryPacket} from '../runtime/engineering/solid-geometry-packet.js';
import {taperedWallBuffers} from '../geometry/annular-wall-kernel.js';

const matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
export function valveFixture(){
  const ep1={x:1200,y:500,z:200}, ep2={...ep1,y:800};
  const geometry={ep1,ep2,faceToFaceMm:300,valveProfile:'ELLIPTICAL_SECTIONED',
    valveSectionClockDeg:30,valveSections:'0,200,160,100,80;150,240,180,110,90;300,200,160,100,80'};
  const [valve]=buildSolidGeometryPacket([{id:'FV-101',type:'VALVE',geometry}],{},{render:true}).records;
  const pipe=taperedWallBuffers({x:1.2,y:.2,z:-.8},{x:1.2,y:.2,z:-1.8},.1,.05,.1,.05,24);
  const stem=taperedWallBuffers({x:0,y:0,z:0},{x:0,y:.15,z:0},.014,.006,.014,.006,12);
  return writeGeometry({geometries:[...valve.geometries,pipe,stem],entities:[
    {...valve,type:'VALVE',ports:[ep1,ep2],parts:[...valve.parts,
      {id:'stem',geometry:2,matrix:[...matrix.slice(0,12),1.22,.25,-.65,1],
       motion:{kind:'prismatic',axis:[0,1,0],stroke:.08}}]},
    {id:'P1',type:'PIPE',ports:[ep2],parts:[{geometry:1,matrix}]}
  ]},'Water & valve',1);
}
