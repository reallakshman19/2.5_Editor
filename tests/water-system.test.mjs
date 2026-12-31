import test from 'node:test';
import assert from 'node:assert/strict';
import {waterComponents,insertWaterComponents,processTools} from '../core/engineering/water-system.js';
import {createRouteEngine} from '../editor/route-engine.js';
import {createProject,serializeProject,parseProject} from '../core/engineering/project-format.js';
import {exportWater} from './water-export.mjs';

test('one native command, duplicate rejection, save, reload and undo',async()=>{
  const engine=createRouteEngine();
  try {
    await insertWaterComponents(engine,{tool:'tank',prefix:'Existing-'});
    const before=structuredClone(engine.getState().model.components);
    await insertWaterComponents(engine,{});
    const records=engine.getState().model.components;
    assert.equal(records.length,before.length+12);
    assert.throws(()=>insertWaterComponents(engine,{}),/already exists/);
    const restored=parseProject(serializeProject(createProject(engine.getState()))).project.model.components;
    assert.equal(await exportWater(restored),await exportWater(records));
    engine.undo();assert.deepEqual(engine.getState().model.components,before);
    engine.redo();assert.deepEqual(engine.getState().model.components,records);
  } finally {engine.dispose?.();}
});
test('all palette entries export and the water connections meet exactly',async()=>{
  for(const tool of Object.keys(processTools))assert.match(await exportWater(waterComponents({tool})),/uxml-geometry-v1/);
  for(const options of [{stroke:0},{tankHeight:NaN},{pipeLength:-200},{prefix:'bad name'}])
    assert.throws(()=>waterComponents(options));
  const parts=waterComponents({x:250,y:350,z:50,pipeLength:2200,tankDiameter:2200});
  const face=(id,end)=>parts.find(c=>c.id===id).geometry[end];
  for(const [a,b,end] of [['SUPPLY','P-101-IN','ep2'],['P-101-OUT','DISCHARGE'],['DISCHARGE','FV-101'],
    ['FV-101','FILL'],['FILL','TK-101-IN','ep2']])assert.deepEqual(face(a,'ep2'),face(b,end??'ep1'));
  const xml=await exportWater(parts);
  assert.match(xml,/revolute/);
  assert.equal(xml.match(/prismatic/g).length,2);
});
