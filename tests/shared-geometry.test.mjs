import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPart} from '../geometry/shared/mesh.mjs';
import {publishAssembly} from '../geometry/shared/assembly.js';
import {buildSolidGeometryPacket} from '../runtime/engineering/solid-geometry-packet.js';
import {taperedWallBuffers} from '../geometry/annular-wall-kernel.js';

const matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
test('off-centre valve and pipe share their authored port in Y-up metres',()=>{
  const ep1={x:1200,y:500,z:200}, ep2={...ep1,y:800};
  const geometry={ep1,ep2,faceToFaceMm:300,valveProfile:'ELLIPTICAL_SECTIONED',
    valveSectionClockDeg:30,valveSections:'0,200,160,100,80;150,240,180,110,90;300,200,160,100,80'};
  const [valve]=buildSolidGeometryPacket([{id:'FV-101',type:'VALVE',geometry}],{},{render:true}).records;
  const pipe=taperedWallBuffers({x:1.2,y:.2,z:-.8},{x:1.2,y:.2,z:-1.8},.1,.05,.1,.05,24);
  const packet=publishAssembly({geometries:[...valve.geometries,pipe],entities:[
    {...valve,type:'VALVE',ports:[ep1,ep2]},
    {id:'P1',type:'PIPE',ports:[ep2],parts:[{geometry:1,matrix}]}
  ]});
  const [v,p]=packet.parts;
  assert.deepEqual(v.ports[1],[1.2,.2,-.8]);
  assert.deepEqual(p.ports[0],v.ports[1]);
  const original=valve.geometries[0];
  const restored=buildPart({...packet.meshes[v.mesh],matrix:v.matrix});
  for(const key of ['positions','indices','normals']) assert.deepEqual(restored[key],original[key]);
  assert.deepEqual(buildPart({...packet.meshes[1],matrix}).positions,pipe.positions);
});
test('apply rotation and translation once and preserve reflected front faces',()=>{
  const triangle={positions:[0,0,0,1,0,0,0,1,0],indices:[0,1,2]};
  const mesh=buildPart({...triangle,matrix:[0,1,0,0,1,0,0,0,0,0,1,0,4,5,6,1]});
  assert.deepEqual(mesh.position,[4,5,6]);
  assert.deepEqual([...mesh.positions],[0,0,0,0,1,0,1,0,0]);
  assert.deepEqual([...mesh.indices],[0,2,1]);
  assert.throws(()=>buildPart({...triangle,matrix,indices:[0,1,3]}),/indices/);
  assert.throws(()=>publishAssembly({excluded:[{id:'A',reason:'missing'}]}),/missing/);
});

import {valveFixture} from './paired-geometry.mjs';
test('geometry publication is deterministic and carries an independent stem',()=>{
  const xml=valveFixture();
  assert.equal(xml,valveFixture());
  assert.match(xml,/Water &amp; valve/);
  assert.match(xml,/prismatic/);
  assert.match(xml,/uxml-geometry-v1/);
});
