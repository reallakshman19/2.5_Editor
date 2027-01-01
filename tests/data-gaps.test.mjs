// Stud bolts, pressure limits, and the materials of a class. The numbers that are compared with were typed from the
// published tables named beside them, never read from the editor's own data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadCatalogue} from './designer/catalogue.mjs';
import {inventoryRows,isoSceneOf,openJob} from './job/complete-job.mjs';
import {studBoltKg} from '../core/engineering/bolt-weights.js';
import {boltSetDefinition} from '../core/engineering/assembly-bolt-sets.js';
import {RATING_GROUPS,ratedPressureKPa,ratingServiceRules} from '../data/ratings/b16-5-ratings.js';
import {choicesForSize,classFromList,readClassList} from '../core/engineering/class-list.js';
import {normalizePartMaterials} from '../core/engineering/class-part-materials.js';
import {normalizeClassQualification,validateClassOccurrence} from '../core/engineering/piping-class-validation.js';
import {specificationValues} from '../core/engineering/specification-registry.js';
import {mergeQualification} from '../js/ui/class-sources.js';
import {EngineeringInventory} from '../core/engineering/inventory.js';
import {buyingList} from '../core/engineering/buying-list.js';
import {buildMtoRows} from '../js/popups/iso/iso-annotations.js';
import {serializeCommonPcf} from '../formats/engineering/export-pcf.js';
import {createProject,serializeProject,parseProject} from '../core/engineering/project-format.js';

const near=(got,want,tol,what)=>assert.ok(Math.abs(got-want)<=tol,`${what}: ${got} for ${want}`);
const catalogue=loadCatalogue();

test('stud lengths agree with the table that a flange maker publishes (Texas Flange, ASME B16.5)',async()=>{
 // NPS: raised face and ring joint, inches.
 const table={150:{1:[2.5,3],2:[3.25,3.75],4:[3.5,4],6:[4,4.5],8:[4.25,4.75],12:[4.75,5.25],24:[6.75,7.25]},300:{1:[3,3.5],2:[3.5,4],4:[4.5,5],6:[4.75,5.5],8:[5.5,6],12:[6.75,7.25],24:[9,10]},
  600:{1:[3.5,3.5],2:[4.25,4.25],4:[5.75,5.75],6:[6.75,6.75],8:[7.5,7.75],12:[8.75,8.75],24:[13,13.25]},900:{1:[5,5],2:[5.75,5.75],4:[6.75,6.75],6:[7.5,7.75],8:[8.75,8.75],12:[10,10],24:[17.25,18]},
  1500:{1:[5,5],2:[5.75,5.75],4:[7.75,7.75],6:[10.25,10.5],8:[11.5,null],12:[14.75,15.25],24:[24.25,25.5]},2500:{1:[5.5,5.5],2:[7,7],4:[10,10.25],6:[13.5,14],8:[15,15.5],12:[21.25,22]}};
 const rows=(await catalogue).library.rows('FLANGE').filter(r=>r.subtype==='WN'&&/B16\.5/.test(r.standard||'B16.5')&&!/B1647/.test(r.id));let seen=0;
 for(const [rating,sizes] of Object.entries(table))for(const [nps,lengths] of Object.entries(sizes))for(const [facing,inch] of [['RF',lengths[0]],['RTJ',lengths[1]]]){
  const row=rows.find(r=>String(r.rating)===rating&&String(r.nominalNps)===nps&&r.facing===facing);if(inch===null||!row)continue;
  near(row.flangeStudLengthMm,inch*25.4,5,`NPS ${nps} class ${rating} ${facing}`);seen++;
 }
 assert.ok(seen>=75,String(seen));
});
test('the weight of a stud with its nuts agrees with a second published chart (Birmingham Fastener, B7 studs)',()=>{
 // Pounds for 100 pieces at 4 in and 10 in.
 for(const [size,a,b] of [['1/2',30.8,57.38],['5/8',52,94.3],['3/4',80.04,142.2],['7/8',116.64,202.5],['1',159.68,271.7],['1-1/8',214.8,359.4],['1-1/4',278.2,459.7]]){
  near(studBoltKg(size,101.6),a*.0045359,a*.0045359*.08,size+' 4 in');near(studBoltKg(size,254),b*.0045359,b*.0045359*.08,size+' 10 in');
 }
 for(const [size,mm] of [['M20',100],['',100],['3/4',0],['3/4',null],['5',100]])assert.equal(studBoltKg(size,mm),null);
});
test('a part between two flanges makes the studs longer by its own thickness and a gasket',()=>{
 const flange={flangeBoltCount:8,flangeBoltDiaMm:20,flangeBoltSizeUnc:'3/4',flangeStudLengthMm:110,flangeStudLengthBlindMm:120};
 const length=(kind,middle)=>boltSetDefinition(kind,'GASKET',flange,middle).lengthMm;
 assert.equal(length('FLANGE_PAIR'),110);assert.equal(length('FLANGED_VALVE',{faceToFaceMm:292}),110);assert.equal(length('TERMINAL_BLIND'),120);
 assert.equal(length('OPEN_LINE_BLANK',{lineBlankThicknessMm:12.7,gasketMm:3.3}),130);assert.equal(length('WAFER_VALVE',{faceToFaceMm:60,gasketMm:3.3}),175);
 // The valve's own table wins. Nothing known between the flanges: nothing is said.
 assert.equal(length('WAFER_VALVE',{faceToFaceMm:60,waferBoltLengthMm:180}),180);assert.equal(length('WAFER_VALVE',{}),null);assert.equal(length('OPEN_LINE_BLANK'),null);
 near(boltSetDefinition('FLANGE_PAIR','GASKET',flange).massKg,8*(.373+.0187),.001,'set');
});
test('pressure limits agree with a second published table in °C and bar (Stewarts Group, ASME B16.5-2013)',()=>{
 const bar={'1.1':{150:[19.6,17.7,13.8,10.2,6.5],300:[51.1,46.6,43.8,39.8,34.7],2500:[425.5,388.3,365,331.8,289.3]},'2.2':{150:[19,16.2,13.7,10.2,6.5],300:[49.6,42.2,35.7,31.6,29.4],1500:[248.2,211,178.3,158.1,147.2]},'2.3':{150:[15.9,13.3,11.2,10,6.5],300:[41.4,34.8,29.2,26.1,24.3],900:[124.1,104.4,87.5,78.2,72.9]}};
 for(const [group,classes] of Object.entries(bar))for(const [rating,values] of Object.entries(classes))[38,100,200,300,400].forEach((t,i)=>near(ratedPressureKPa(group,rating,t)/100,values[i],values[i]*.02,`${group} class ${rating} at ${t}`));
 for(const g of Object.values(RATING_GROUPS)){assert.ok(g.source.document&&g.source.edition&&g.sources>0);for(const r of g.rows)assert.equal(r.length,g.classes.length);}
 assert.equal(ratedPressureKPa('2.8',150,316),null,'duplex stops at 315 °C');assert.equal(ratedPressureKPa('1.1',150,-40),null);assert.equal(ratedPressureKPa('1.1',175,50),null);
});
test('the limits become rules of the class that never allow more than the table',()=>{
 for(const group of Object.keys(RATING_GROUPS))for(const rating of RATING_GROUPS[group].classes){
  const rules=ratingServiceRules(group,rating);assert.ok(rules.length>25);
  rules.forEach((r,i)=>{assert.ok(r.maxPressureKPa<=ratedPressureKPa(group,rating,r.minTemperatureC)+.5&&r.maxPressureKPa<=ratedPressureKPa(group,rating,r.maxTemperatureC));if(i)assert.ok(r.minTemperatureC>rules[i-1].maxTemperatureC);});
 }
 const pack=normalizeClassQualification({schemaVersion:1,source:{document:'d',edition:'e'},sections:[],service:ratingServiceRules('1.1',150)});
 const status=(t,p)=>validateClassOccurrence({pack,id:'X',revision:1},'PIPE',{size:'100',temperature1C:t,pressure1KPa:p,pressure1Basis:'GAUGE'}).checks.find(c=>c.check==='operating P1/T1').status;
 // 13.8 bar at 200 °C.
 assert.deepEqual([status(200,1350),status(200,1400),status(50,1900),status(600,10)],['PASS','FAIL','PASS','UNKNOWN']);
});
const LIST=[{'Piping Class':'TEST-1',Size:'2',SCH:'80','Wall thickness':'5.54',Material_Name:'ASTM A106-B',Rating:'150',Corrosion:'3 mm'},{'Piping Class':'TEST-1',Size:'8',SCH:'40','Wall thickness':'8.18',Material_Name:'ASTM A106-B',Rating:'150',Corrosion:'3 mm'},
 {'Piping Class':'TEST-1',Size:'36',SCH:'14.3','Wall thickness':'14.3',Material_Name:'ASTM A106-B',Rating:'150',Corrosion:'3 mm'},{'Piping Class':'TEST-2',Size:'0.75',SCH:'10S',Material_Name:'ASTM A312-TP316L',Rating:'300'},{'Piping Class':'TEST-2',Size:'0',SCH:'10S'}];
test('a class list file fills a class with its sizes, schedules and pipe material, and with where each stands',()=>{
 const {classes,skipped}=readClassList(JSON.stringify(LIST));assert.deepEqual([...classes.keys()],['TEST-1','TEST-2']);assert.equal(skipped,1);
 const got=classFromList(classes.get('TEST-1'),{document:'Class list test.json',edition:'File of 2027-01-01'});
 assert.deepEqual(got.values,{pipingClass:'TEST-1',rating:'150',material:'ASTM A106-B'});
 assert.deepEqual(got.qualification.sections.map(s=>[s.size,s.schedules,s.materials,s.reference]),[['DN 50',['80'],['ASTM A106-B'],'Line 1 of the list, class TEST-1'],['DN 200',['40'],['ASTM A106-B'],'Line 2 of the list, class TEST-1'],['DN 900',undefined,['ASTM A106-B'],'Line 3 of the list, class TEST-1']]);
 assert.match(got.notes.join('; '),/1 size has a wall in mm and no schedule \(DN 900\).*corrosion allowance in the list: 3 mm/);
 assert.deepEqual(choicesForSize(classes.get('TEST-1'),200),['SCH 40 in ASTM A106-B']);
 const pack=normalizeClassQualification(got.qualification),check=(size,schedule)=>validateClassOccurrence({pack,id:'X',revision:1},'PIPE',{size,schedule,material:'ASTM A106-B'}).checks.find(c=>c.check==='schedule'||c.check==='section')?.status;
 assert.deepEqual([check('200','40'),check('200','20'),check('150','40')],['PASS','FAIL','FAIL']);
 // The same list as a CSV file, also with semicolons and quotation marks.
 const head=Object.keys(LIST[0]);for(const mark of [',',';']){const csv='\ufeff'+[head,...LIST.map(r=>head.map(h=>'"'+(r[h]??'')+'"'))].map(r=>r.join(mark)).join('\r\n');assert.deepEqual([...readClassList(csv).classes],[...classes]);}
 for(const [bad,why] of [['',/empty/],['[]',/no column/],['a,b\n1,2',/no column "Piping Class"/],['{"a":1}',/no list/],['"Piping Class,Size',/not closed/]])assert.throws(()=>readClassList(bad),why);
});
test('pressure limits and class list keep each other in the class, with both sources',()=>{
 const a=classFromList(readClassList(JSON.stringify(LIST)).classes.get('TEST-1'),{document:'List',edition:'1'}).qualification,b={source:{document:'B16.5',edition:'2020'},service:ratingServiceRules('1.1',150)};
 const both=mergeQualification(a,b,'service');assert.deepEqual(both.source,{document:'List + B16.5',edition:'1 + 2020'});assert.equal(both.sections.length,3);normalizeClassQualification(both);
 assert.deepEqual(mergeQualification(both,b,'service').source,both.source);assert.equal(mergeQualification(null,b,'service').source.document,'B16.5');
});
test('the materials of a class reach every list; what is only the pipe material says so',async()=>{
 const job=await openJob(),{run,model,engine}=job;
 try{
  await run('POLYLINE 0,0,0 6000,0,0 6000,3000,0 PIPELINE=L-1 SIZE=200 SCHEDULE=40 RATING=150');const id=model().routes[0].id;await run('AUTO_BEND ROUTE='+id);
  await run('PLACE VALVE 1500,0,0 ROUTE='+id);
  const partMaterials={ELBOW:'ASTM A234-WPB',FLANGE:'ASTM A105',GASKET:'Spiral wound 316 and graphite',BOLT:'ASTM A193-B7 and A194-2H'};
  await engine.executeNetwork({type:'saveSpecification',specId:'T',values:{pipingClass:'T',rating:'150',material:'ASTM A106-B',partMaterials}});
  await engine.executeNetwork({type:'assignSpecification',routeId:id,specId:'T',retain:false});
  const of=m=>Object.fromEntries(inventoryRows(m).map(r=>[r.type,r.material]));
  const want={PIPE:'ASTM A106-B',...partMaterials,VALVE:'ASTM A106-B'};assert.deepEqual(of(model()),want);
  const buying=()=>{const inv=new EngineeringInventory();inv.updateInline(model().components||[]);for(const r of model().routes)inv.updateRoute(r);return inv.result({buying:buyingList}).buying.rows.filter(r=>!r.total).map(r=>[r.cells[2].split(',')[0],r.cells[5]]);};
  assert.deepEqual(new Map(buying()).get('Pipe'),'ASTM A106-B');assert.ok(buying().some(([,m])=>m==='ASTM A106-B (as the pipe)'));assert.ok(buying().some(([d,m])=>/^Elbow/.test(d)&&m==='ASTM A234-WPB'));
  const iso=buildMtoRows(await isoSceneOf(job),null,{});assert.equal(iso.find(r=>/ELBOW/.test(r.desc)).mat,'ASTM A234-WPB');assert.equal(iso.find(r=>/^BOLTS/.test(r.desc)).mat,partMaterials.BOLT);
  const pcf=serializeCommonPcf({model:model()}).text;for(const m of Object.values(partMaterials))assert.ok(pcf.includes('    MATERIAL '+m+'\n'),m);
  // It is kept in the project file, and the class without them gives a gasket and a bolt no material at all.
  assert.deepEqual(of(parseProject(serializeProject(createProject(engine.getState()))).project.model),want);
  await engine.executeNetwork({type:'saveSpecification',specId:'T',values:{pipingClass:'T',rating:'150',material:'ASTM A106-B'}});
  assert.deepEqual(of(model()),{PIPE:'ASTM A106-B',ELBOW:'ASTM A106-B',FLANGE:'ASTM A106-B',VALVE:'ASTM A106-B',GASKET:'',BOLT:''});
 }finally{engine.dispose();}
});
test('a live list follows when the class of a line changes after its corners were counted',async()=>{
 const {run,model,engine}=await openJob(),inv=new EngineeringInventory();
 try{
  await run('POLYLINE 0,0,0 6000,0,0 6000,3000,0 PIPELINE=L-1 SIZE=200 SCHEDULE=40 RATING=150');const id=model().routes[0].id;await run('AUTO_BEND ROUTE='+id);
  const feed=()=>{for(const r of model().routes)inv.updateRoute(r);},elbow=()=>inv.result().physicalRows.find(r=>r.type==='ELBOW');
  feed();inv.updateInline(model().components);assert.equal(elbow().material,'');
  await engine.executeNetwork({type:'saveSpecification',specId:'T',values:{pipingClass:'T',partMaterials:{ELBOW:'ASTM A234-WPB'}}});await engine.executeNetwork({type:'assignSpecification',routeId:id,specId:'T',retain:true});
  feed();assert.deepEqual([elbow().material,elbow().pipingClass,elbow().count],['ASTM A234-WPB','T',1]);
 }finally{engine.dispose();}
});
test('only known kinds of part and plain text go into the materials of a class',()=>{
 assert.deepEqual(normalizePartMaterials({flange:' ASTM A105 ',BOLT:''}),{FLANGE:'ASTM A105'});
 for(const bad of [null,[],{PUMP:'x'},{FLANGE:5},{FLANGE:'a\nb'},{FLANGE:'x'.repeat(121)}])assert.throws(()=>normalizePartMaterials(bad));
 assert.equal(Object.hasOwn(specificationValues({partMaterials:{}}),'partMaterials'),false);
});
test('a support takes a typed weight and shows it in the buying list',async()=>{
 const {run,model,engine}=await openJob();
 try{
  await run('POLYLINE 0,0,0 6000,0,0 PIPELINE=L-1 SIZE=200 SCHEDULE=40');const route=()=>model().routes[0];await run('PLACE SUPPORT 2000,0,0 ROUTE='+route().id);
  const support=inventoryRows(model()).find(r=>r.type==='SUPPORT');assert.equal(support.dryMassKg,null);
  await engine.executeAsync({type:'SET_ENGINEERING_PROPERTY',payload:{routeId:route().id,id:route().engineering[0].id,key:'dryMassKg',value:12.5}});
  const now=inventoryRows(model()).find(r=>r.type==='SUPPORT');assert.equal(now.dryMassKg,12.5);assert.match(now.supportHardwareStatus,/Mass specified/);
 }finally{engine.dispose();}
});
