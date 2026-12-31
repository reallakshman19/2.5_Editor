import test from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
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
  // Pinned from the pre-schema Geometry.uxml in ProcessSimulator d064820.
  assert.equal(createHash('sha256').update(xml).digest('hex'),
    '07119792dd5c4c01861a8d18712511918bd7e1002fdc63ff52f1f57c8f533364');
  assert.match(xml,/Water &amp; valve/);
  assert.match(xml,/prismatic/);
  assert.match(xml,/uxml-geometry-v1/);
});

test('reference model accepts only declared inputs and exports real edits',()=>{
  const seed=JSON.parse(readFileSync(new URL('./fixtures/paired-valve-v1/model.intent.json',import.meta.url)));
  for(const change of [{units:'m'},{up_axis:'Y_UP'},{stem_stroke_mm:0},
    {pipe_id:seed.valve_id},{inlet_mm:[1,2]},{positions:[1,2,3]},{operations:[]}]){
    assert.throws(()=>valveFixture({...seed,...change}));
  }
  const updated=valveFixture({...seed,stem_stroke_mm:40});
  assert.equal(updated,valveFixture().replace('stroke&quot;:0.08','stroke&quot;:0.04'));
  assert.notEqual(updated,valveFixture());
  assert.notEqual(valveFixture({...seed,pipe_length_mm:1200}),valveFixture());
});
