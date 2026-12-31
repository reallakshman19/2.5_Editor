import {writeGeometry} from '../formats/uxml/simulation-geometry.js';
import {buildSolidGeometryPacket} from '../runtime/engineering/solid-geometry-packet.js';
import {taperedWallBuffers} from '../geometry/annular-wall-kernel.js';

import {readFileSync} from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import {scenePoint,sceneXYZ,SCENE_PER_MM} from '../core/engineering/scene-axes.js';

const data=name=>JSON.parse(readFileSync(new URL('./fixtures/paired-valve-v1/'+name,import.meta.url),'utf8'));
const validate=new Ajv2020({strict:true}).compile(data('model.schema.json'));

const matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
// Offline reference macro. A proposal controls only the named dimensions and IDs.
export function valveFixture(input=data('model.intent.json')){
  if (!validate(input)) throw Error('Invalid valve model: '+JSON.stringify(validate.errors));
  if (input.valve_id===input.pipe_id) throw Error('Component IDs must be distinct');
  const [x,y,z]=input.inlet_mm;
  const ep1={x,y,z}, ep2={x,y:y+300,z};
  const end={...ep2,y:ep2.y+input.pipe_length_mm};
  const stemBase=sceneXYZ(x+20,y+150,z+50);
  const geometry={ep1,ep2,faceToFaceMm:300,valveProfile:'ELLIPTICAL_SECTIONED',
    valveSectionClockDeg:30,valveSections:'0,200,160,100,80;150,240,180,110,90;300,200,160,100,80'};
  const [valve]=buildSolidGeometryPacket([{id:input.valve_id,type:'VALVE',geometry}],{},{render:true}).records;
  const pipe=taperedWallBuffers(scenePoint(ep2),scenePoint(end),.1,.05,.1,.05,24);
  const stem=taperedWallBuffers({x:0,y:0,z:0},{x:0,y:.15,z:0},.014,.006,.014,.006,12);
  return writeGeometry({geometries:[...valve.geometries,pipe,stem],entities:[
    {...valve,type:'VALVE',ports:[ep1,ep2],parts:[...valve.parts,
      {id:'stem',geometry:2,matrix:[...matrix.slice(0,12),...stemBase,1],
       motion:{kind:'prismatic',axis:[0,1,0],stroke:input.stem_stroke_mm*SCENE_PER_MM}}]},
    {id:input.pipe_id,type:'PIPE',ports:[ep2],parts:[{geometry:1,matrix}]}
  ]},input.project,input.revision);
}
