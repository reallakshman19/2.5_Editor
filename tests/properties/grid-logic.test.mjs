// What the property grid shows and changes, without a page: numbers typed as sums, one list for many parts, and
// every change as one undo step in both modes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {calculate,readNumber,showNumber} from '../../js/properties/number-input.js';
import {mergeGroups,search,kindsOf} from '../../js/properties/rows.js';
import {nextName,nextLineNumber} from '../../core/engineering/next-number.js';
import {drawSubject} from '../../js/properties/draw-rows.js';
import {modelSubject,defaultsSubject} from '../../js/properties/model-rows.js';
import {newEngine} from '../designer/models.mjs';
import {createCommand} from '../../editor/command-types.js';
import {CadDocumentSession} from '../../js/ui/cad/cad-document-session.js';
import {DxfEntity} from '../../formats/dxf/model/dxf-entity.js';
import {AddEntityCommand,CreateLayerCommand} from '../../core/commands/cad/index.js';
import {encodeCommand,decodeCommand} from '../../runtime/cad/session-command-codec.js';
import {executeMacroAsync,executeMacroScriptReportAsync} from '../../macro/macro-engine.js';
import {loadCatalogue} from '../designer/catalogue.mjs';

test('a number field takes sums, units and changes of what is there',()=>{
 for(const [text,want] of [['1500',1500],['1500+250',1750],['2*(100-25)/3',50],['1 500'.replace(' ',''),1500],['-3',-3],['1,5',1.5],['.5',.5],['1e3',1000]])assert.equal(calculate(text).value,want,text);
 for(const [text,want] of [['6in',152.4],['1.2m',1200],['2ft+1in',635],['10cm',100]])assert.equal(calculate(text,{unit:'mm'}).value,want,text);
 for(const text of ['abc','1+','(2','1/0','3 4','alert(1)'])assert.ok(calculate(text).error,text);assert.ok(calculate('6in').error,'a length where none is meant');
 const add=readNumber('+=100');assert.equal(add.each,true);assert.equal(add.apply(50),150);assert.equal(readNumber('*=2').apply(30),60);assert.equal(readNumber('-=1in',{unit:'mm'}).apply(100),74.6);
 assert.ok(readNumber('0',{above:0}).error);assert.throws(()=>readNumber('-=100',{min:0}).apply(50),/Not less than 0/);assert.throws(()=>add.apply(null),/no value/);assert.equal(readNumber('').empty,true);
 assert.equal(showNumber(.1+.2),'0.3');assert.equal(showNumber(-0),'0');assert.equal(showNumber(null),'');
});
test('many parts give one list, and it says where they differ',()=>{
 const part=(size,more=[])=>[{id:'a',title:'A',rows:[{key:'size',label:'Size',value:size,set:1,options:[['1','1'],['2','2']],source:{id:'own'}},{key:'len',label:'Length',value:10,total:true},...more]}];
 const [g]=mergeGroups([part('1'),part('2',[{key:'x',label:'X',value:1,set:1}])]);assert.deepEqual(g.rows.map(r=>[r.key,r.varies]),[['size',true],['len',false]]);assert.equal(g.rows[1].sum,20);assert.equal(g.rows[1].fixed,true);
 assert.deepEqual(kindsOf([{kind:'b'},{kind:'a'},{kind:'a'}]),[{kind:'a',count:2},{kind:'b',count:1}]);assert.equal(search([g],'leng')[0].rows.length,1);assert.equal(search([g],'zz').length,0);
});
test('the next line number and tag follow the ones the project has',()=>{
 assert.equal(nextName(['L-101','L-102','L-104'],'L-102'),'L-103');assert.equal(nextName(['CW-009'],'CW-009'),'CW-010');assert.equal(nextName(['150-CW-1001-CS','150-CW-1002-CS'],'150-CW-1002-CS'),'150-CW-1003-CS');assert.equal(nextName(['6"-CW-101'],'6"-CW-101'),'6"-CW-102');assert.equal(nextName(['Main'],'Main'),null);
 const line=(id,name,size)=>({id,spec:{pipeline:name,size},nodes:[],segments:[]}),model={routes:[line('a','150-CW-1001','150'),line('b','','80')]};assert.equal(nextLineNumber(model,model.routes[1]),'80-CW-1002');assert.equal(nextLineNumber({routes:[]}),null);
});

/* ---- the drawing ---- */
const pt=(x,y=0,z=0)=>({x,y,z});
function drawing(...entities){
 const s=new CadDocumentSession();s.createBlankDocument('t.dxf');s.executeCommand(new CreateLayerCommand({name:'PIPE'}));
 const ids=entities.map(([type,geometry,attributes={}])=>{const e=new DxfEntity({type,layerId:'0',geometry,attributes});s.executeCommand(new AddEntityCommand(e));return e.id;});return {s,ids};
}
const show=(s,ids)=>drawSubject({session:s,entities:ids.map(id=>s.getEntity(id)),commit:async c=>{assert.ok(decodeCommand(encodeCommand(c)));await s.submitCommand(c);return true;}}),
 rowsOf=(subject,parts=subject.parts)=>{const groups=mergeGroups(parts.map(p=>subject.groups(p)));return new Map(groups.flatMap(g=>g.rows.map(r=>{r.id=g.id+'/'+(r.key??r.label);return [r.key??r.label,r];})));};
const typed=(text,options)=>readNumber(text,options);
test('a line of the drawing can be changed by its length, its angle and its ends',async()=>{
 const {s,ids}=drawing(['LINE',{start:pt(0),end:pt(30,40)}]);let r=rowsOf(show(s,ids));assert.equal(r.get('length').value,50);assert.ok(Math.abs(r.get('lineAngle').value-53.130102)<1e-5);
 await show(s,ids).apply(r.get('length'),typed('*=2'));assert.deepEqual(s.getEntity(ids[0]).geometry.end,pt(60,80));
 await show(s,ids).apply(rowsOf(show(s,ids)).get('lineAngle'),typed('90'));const e=s.getEntity(ids[0]).geometry.end;assert.ok(Math.abs(e.x)<1e-9&&Math.abs(e.y-100)<1e-9);
 await show(s,ids).apply(rowsOf(show(s,ids)).get('start.x'),typed('10'));assert.equal(s.getEntity(ids[0]).geometry.start.x,10);
 await assert.rejects(show(s,ids).apply(rowsOf(show(s,ids)).get('length'),{value:0,apply:()=>0}));s.undo();s.undo();s.undo();assert.deepEqual(s.getEntity(ids[0]).geometry.end,pt(30,40));
});
test('several circles take one change together, each from its own size, and one undo takes it back',async()=>{
 const {s,ids}=drawing(['CIRCLE',{center:pt(0),radius:10}],['CIRCLE',{center:pt(50),radius:20}],['LINE',{start:pt(0),end:pt(5)}]),all=show(s,ids),r=rowsOf(all);assert.equal(r.get('radius'),undefined);assert.equal(r.get('layer').varies,false);assert.equal(r.get('layer').field,'batch-layer');
 const two=all.parts.filter(p=>p.kind==='Circle'),c=rowsOf(all,two);assert.equal(c.get('radius').varies,true);await all.apply(c.get('radius'),typed('+=5'));assert.deepEqual(ids.slice(0,2).map(id=>s.getEntity(id).geometry.radius),[15,25]);
 s.undo();assert.deepEqual(ids.slice(0,2).map(id=>s.getEntity(id).geometry.radius),[10,20]);
 for(const [key,value,read] of [['layer','PIPE',e=>e.layerId],['color','3',e=>String(e.style.colorIndex)],['lineType','CONTINUOUS',e=>e.style.lineType],['lineWeight','35',e=>String(e.style.lineWeight)]]){
  const subject=show(s,ids);await subject.apply(rowsOf(subject).get(key),{value});assert.deepEqual(ids.map(id=>read(s.getEntity(id))),ids.map(()=>value),key);s.undo();assert.ok(ids.every(id=>read(s.getEntity(id))!==value),key+' undone');}
 const subject=show(s,ids);await subject.apply(rowsOf(subject).get('lineTypeScale'),typed('2.5'));assert.equal(s.getEntity(ids[2]).style.lineTypeScale,2.5);await show(s,ids).apply(rowsOf(show(s,ids)).get('color'),{value:'true:255'});assert.equal(rowsOf(show(s,ids)).get('color').shown,'#0000ff');
});
test('text, blocks and polylines have a place that can be typed',async()=>{
 const {s,ids}=drawing(['TEXT',{insertionPoint:pt(1,2)},{text:'A',height:3,rotation:0}],['LWPOLYLINE',{vertices:[pt(0),pt(10),pt(10,10)],closed:false}],['ARC',{center:pt(0),radius:10,startAngle:0,endAngle:90}]);
 let one=show(s,[ids[0]]);await one.apply(rowsOf(one).get('position.x'),typed('100'));assert.equal(s.getEntity(ids[0]).geometry.insertionPoint.x,100);one=show(s,[ids[0]]);await one.apply(rowsOf(one).get('text'),{value:'Pump P-1'});assert.equal(s.getEntity(ids[0]).attributes.text,'Pump P-1');
 one=show(s,[ids[1]]);await one.apply(rowsOf(one).get('v2x'),typed('+=5'));assert.equal(s.getEntity(ids[1]).geometry.vertices[2].x,15);assert.equal(rowsOf(show(s,[ids[1]])).get('Vertices').value,'3');
 assert.ok(Math.abs(rowsOf(show(s,[ids[2]])).get('arcLength').value-15.707963)<1e-5);
});

/* ---- the model ---- */
async function model(){
 const {resolver}=await loadCatalogue(),engine=newEngine(),route=(id,pipeline,y,spec={})=>({id,spec:{...(pipeline?{pipeline}:{}),size:'150',schedule:'40',rating:'150',material:'A106',...spec},nodes:[{id:'A',x:0,y,z:0},{id:'B',x:6000,y,z:0}],segments:[{id:'S',from:'A',to:'B',kind:'PIPE'}]});
 engine.replaceProject({model:{guides:[],components:[],routes:[route('L1','CW-101',0),route('L2','',2000,{material:'A312 TP304'})]},selection:{ids:[]}});
 const ctx={workingOrigin:{x:0,y:0,z:0},lastPoint:null,lastEntities:[],getComponents:()=>engine.getDerivedComponents(),getDomain:()=>null,getRouteEngine:()=>engine,getCadCoordinator:()=>null,getCatalogueResolver:()=>resolver,getSelection:()=>[],select(){},fit(){}};
 for(const l of ['PLACE VALVE ROUTE=L1 SEGMENT=S STATION=3000','PLACE SUPPORT 1000,0,0 TYPE=REST'])assert.ok((await executeMacroAsync(l,ctx)).message);
 const cache={},asked=[],subject=pick=>{const c=engine.getDerivedComponents().filter(pick);assert.ok(c.length);return modelSubject({engine,components:c,resolver,change:want=>{asked.push(want);return true;},basisCache:cache});};
 return {engine,subject,asked,cache,resolver,undo:()=>engine.undoAsync?.()??engine.undo()};
}
const pipe=c=>c.type==='PIPE',of=type=>c=>c.type===type;
test('every value of a pipe says where it comes from',async()=>{
 const {subject}=await model(),r=rowsOf(subject(c=>pipe(c)&&c.attributes.ROUTE_ID==='L2'));assert.equal(r.get('pipeline').hint,'CW-102 ?');assert.equal(r.get('pipeline').value,'');assert.equal(r.get('size').source.id,'line');assert.equal(r.get('odMm').value,168.3);assert.equal(r.get('odMm').source.id,'catalogue');assert.equal(r.get('length').value,6000);assert.equal(r.get('length').source.id,'calculated');
 const v=rowsOf((await model()).subject(of('VALVE')));assert.equal(v.get('faceToFaceMm').value,267);assert.equal(v.get('faceToFaceMm').source.id,'catalogue');assert.match(v.get('faceToFaceMm').source.text,/VLV1150\.csv, row 15/);assert.equal(v.get('valveBodyOdMm').source.id,'none');
});
test('a pipe whose height is not known says so until it is, and a part names its catalogue',async()=>{
 const {engine,subject}=await model(),row=()=>rowsOf(subject(c=>pipe(c)&&c.attributes.ROUTE_ID==='H1')).get('elevation');
 await engine.executePrepared([createCommand('ROUTE_POLYLINE_CREATE',{routeId:'H1',points:[{x:0,y:9000},{x:1000,y:9000,z:0}],spec:{size:'100'}},{source:'test'})]);assert.equal(row().value,'Unresolved datum (provisional XYZ)');
 await engine.executePrepared([createCommand('ROUTE_NODE_MOVE',{routeId:'H1',nodeId:engine.getRoutes().find(r=>r.id==='H1').nodes[0].id,absolute:{x:0,y:9000,z:125}},{source:'test'})]);assert.equal(row(),undefined);
 assert.ok(String(rowsOf(subject(of('VALVE'))).get('catalogueSource').value).length>3);
});
test('a value of the line, a value of one part, and the way back to the line',async()=>{
 const {engine,subject,undo}=await model(),L=()=>engine.getRoutes().find(r=>r.id==='L1'),mine=c=>pipe(c)&&c.attributes.ROUTE_ID==='L1',get=(key,pick=mine)=>{const s=subject(pick),r=mergeGroups(s.parts.map(p=>s.groups(p)));for(const g of r)for(const x of g.rows)x.id=g.id+'/'+x.key;return {s,row:r.find(g=>g.id===key.split('/')[0]).rows.find(x=>x.key===key.split('/')[1])};};
 let {s,row}=get('line/insulationThickness');await s.apply(row,typed('50'));assert.equal(L().spec.insulationThickness,50);
 ({s,row}=get('own/insulationThickness'));assert.equal(row.value,50);assert.equal(row.source.id,'line');await s.apply(row,typed('+=30'));({s,row}=get('own/insulationThickness'));assert.equal(row.value,80);assert.equal(row.source.id,'own');assert.equal(L().segments.every(x=>x.properties.insulationThickness===80),true,'both pipes of the line');
 await undo();({s,row}=get('own/insulationThickness'));assert.equal(row.value,50,'one undo for both');await s.apply(row,typed('80'));({s,row}=get('own/insulationThickness'));assert.equal(row.clear,'go back to the value of the line');await s.apply(row,{value:null,clear:true});({s,row}=get('own/insulationThickness'));assert.equal(row.source.id,'line');assert.equal(row.value,50);
});
test('parts of two lines are changed in one step, and one undo takes all of it back',async()=>{
 const {engine,subject,undo}=await model(),s=subject(pipe),r=rowsOf(s);assert.equal(r.get('material').varies,true);assert.equal(r.get('length').sum>8000,true);
 await s.apply(r.get('pipeline'),{value:'CW-200'});assert.ok(engine.getRoutes().every(x=>x.spec.pipeline==='CW-200'));await undo();assert.deepEqual(engine.getRoutes().map(x=>x.spec.pipeline||''),['CW-101','']);
 const again=subject(pipe),row=mergeGroups(again.parts.map(p=>again.groups(p))).find(g=>g.id==='own').rows.find(x=>x.key==='material');await again.apply(row,{value:'A333 Gr 6'});assert.ok(engine.getRoutes().every(x=>x.segments.every(y=>y.properties.material==='A333 Gr 6')));await undo();assert.ok(engine.getRoutes().every(x=>x.segments.every(y=>!y.properties?.material)));
});
test('a value of the catalogue is kept under a value of its own, and is there again after it',async()=>{
 const {subject}=await model(),get=()=>{const s=subject(of('VALVE'));return {s,row:rowsOf(s).get('faceToFaceMm')};};let {s,row}=get();await assert.rejects(s.apply(row,{value:null}),/comes from the catalogue/);await s.apply(row,typed('300'));({s,row}=get());assert.equal(row.value,300);assert.equal(row.source.id,'own');await s.apply(row,{value:null,clear:true});({s,row}=get());assert.equal(row.value,267);assert.equal(row.source.id,'catalogue');
});
test('a new size opens the list of what follows; a length and a place are used at once',async()=>{
 const {engine,subject,asked,cache}=await model();let s=subject(c=>pipe(c)&&c.attributes.ROUTE_ID==='L2');await new Promise(r=>setTimeout(r,0));for(let i=0;i<100&&!cache.PIPING;i++)await new Promise(r=>setTimeout(r,20));
 s=subject(c=>pipe(c)&&c.attributes.ROUTE_ID==='L2');let r=rowsOf(s);assert.ok(r.get('size').options.some(([v])=>v==='200'));assert.ok(r.get('schedule').options.length>3);assert.equal(await s.apply(r.get('size'),{value:'200'}),null);assert.deepEqual(asked[0].to,{size:'200'});assert.equal(engine.getRoutes()[1].spec.size,'150','nothing changed yet');
 await s.apply(r.get('length'),typed('7500'));assert.equal(engine.getRoutes()[1].nodes[1].x,7500);s=subject(c=>pipe(c)&&c.attributes.ROUTE_ID==='L2');await s.apply(rowsOf(s).get('start.z'),typed('250'));assert.equal(engine.getRoutes()[1].nodes[0].z,250);
 s=subject(of('SUPPORT'));r=rowsOf(s);assert.equal(r.get('before').value,1000);await s.apply(r.get('before'),typed('1500'));assert.ok(Math.abs(rowsOf(subject(of('SUPPORT'))).get('before').value-1500)<1e-6);s=subject(of('VALVE'));r=rowsOf(s);const total=r.get('before').value+r.get('after').value;await s.apply(r.get('before'),typed('2000'));r=rowsOf(subject(of('VALVE')));assert.ok(Math.abs(r.get('before').value-2000)<1e-6);assert.ok(Math.abs(r.get('before').value+r.get('after').value-total)<1e-6);
});
test('the lists of the panel look at the picked part only, however long its line is',async()=>{
 const {pipingBasis}=await import('../../core/engineering/part-change-basis.js'),{engine,resolver}=await model(),m=engine.getState().model,part=[{routeId:'L1',id:m.routes[0].segments[0].id}],full=await pipingBasis(m,part,resolver),lists=await pipingBasis(m,part,resolver,{listsOnly:true});
 assert.deepEqual(Object.keys(lists.scopes),['PARTS']);assert.ok(Object.keys(full.scopes).length>1);for(const k of ['sizes','schedules','ratings','classes','types'])assert.deepEqual(lists[k],full[k],k);
});
test('a script that changes parts is one undo step too',async()=>{
 const {engine,resolver,undo}=await model(),n=engine.getState().history.undoStack.length,ctx={workingOrigin:{x:0,y:0,z:0},lastPoint:null,lastEntities:[],getComponents:()=>engine.getDerivedComponents(),getDomain:()=>null,getRouteEngine:()=>engine,getCadCoordinator:()=>null,getCatalogueResolver:()=>resolver,getSelection:()=>[],select(){},fit(){}};
 const r=await executeMacroScriptReportAsync('PLACE SUPPORT 2000,2000,0 TYPE=REST\nCHANGE L2 SIZE=200 SCOPE=LINE\n',ctx);assert.equal(r.ok,true,JSON.stringify(r.results));assert.equal(engine.getState().history.undoStack.length,n+1);await undo();assert.equal(engine.getRoutes()[1].spec.size,'150');assert.equal(engine.getRoutes()[1].engineering?.length||0,0);
});
test('values for new lines are kept with the project',async()=>{
 const {engine,resolver}=await model(),get=()=>defaultsSubject({engine,resolver,cache:{rows:{pipe:[],flange:[]}}});let s=get(),r=rowsOf(s);await s.apply(r.get('size'),{value:'100'});await get().apply(rowsOf(get()).get('insulationThickness'),typed('40'));assert.equal(engine.getState().model.projectDefaults.size,'100');assert.equal(engine.getState().model.projectDefaults.insulationThickness,40);
});
