// Guide lines changed by clicks, the strip that says so, and what the right button offers while a tool runs: the real HUD and
// the real tools on a page without pictures.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
class Node{constructor(tag){Object.assign(this,{tagName:String(tag).toUpperCase(),children:[],style:{setProperty(){},removeProperty(){}},dataset:{},heard:{},value:'',own:'',hidden:false});const names=new Set();this.classList={add:(...n)=>n.forEach(x=>names.add(x)),remove:(...n)=>n.forEach(x=>names.delete(x)),toggle:(n,on)=>{if(on??!names.has(n))names.add(n);else names.delete(n);},contains:n=>names.has(n)};}
 append(...list){for(const c of list)if(c&&typeof c==='object'){c.parentElement=this;this.children.push(c);}}appendChild(c){this.append(c);return c;}replaceChildren(...list){this.children=[];this.append(...list);}remove(){const p=this.parentElement;if(p)p.children=p.children.filter(c=>c!==this);this.parentElement=null;}
 addEventListener(n,f){(this.heard[n]??=[]).push(f);}removeEventListener(n,f){this.heard[n]=(this.heard[n]||[]).filter(x=>x!==f);}setAttribute(k,v){this[k]=v;}getAttribute(k){return this[k]??null;}querySelector(){return null;}querySelectorAll(){return [];}closest(){return null;}contains(n){return n===this||this.children.some(c=>c.contains(n));}
 getBoundingClientRect(){return {left:0,top:0,width:1000,height:1000,right:1000,bottom:1000};}dispatchEvent(){}focus(){}blur(){}set innerHTML(v){this.html=v;}get innerHTML(){return this.html||'';}set textContent(v){this.own=String(v);this.children=[];}get textContent(){return this.own+this.children.map(c=>c.textContent).join('');}get childElementCount(){return this.children.length;}
 all(){return [this,...this.children.flatMap(c=>c.all())];}}
const page=new Node('window');page.addEventListener=page.addEventListener.bind(page);
Object.assign(globalThis,{window:page,Event:class{constructor(t){this.type=t;}},document:Object.assign(new Node('document'),{createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),getElementById:()=>null,head:new Node('head'),body:new Node('body'),activeElement:null})});
const {createHudOrchestrator}=await import('../hud/hud-orchestrator.js'),{createRouteEngine}=await import('../editor/route-engine.js'),{createMemberTools}=await import('../js/ui/member-tools.js'),{hudTools}=await import('../js/ui/hud-tools.js'),{createViewerModifyAdapter}=await import('../js/tabs/viewer-palette-adapter.js');
const {editGuides,guideAt,uncovered,clickCommand}=await import('../core/engineering/guide-clicks.js'),{modelLines}=await import('../js/macros/from-model.js');
const P=(x,y,z=0)=>({x,y,z}),r1=v=>Math.round(v*10)/10+0,corners=g=>(g.planar?.vertices||g.path?.definition||[]).map(p=>[r1(p.x),r1(p.y)]);
const engineWith=rows=>{const e=createRouteEngine({});for(const [id,guideType,points,options={}] of rows)e.execute({type:'GUIDE_CREATE',payload:{id,guideType,points,options}});return e;};
const shape=g=>g.conic?[g.type,r1(g.conic.center.x),r1(g.conic.center.y),r1(g.conic.radius)]:[g.type,...corners(g)];
let n=0;const id=()=>'new-'+(++n),edit=(e,op)=>{const r=editGuides(e.getState().model,op,id);return [r.gone,r.rows.map(shape)];};
const CROSS=[['a','LINE',[P(0,0,500),P(4000,0,500)]],['b','LINE',[P(1000,-500),P(1000,500)]],['c','LINE',[P(3000,-500),P(3000,500)]],['r','RECTANGLE',[P(0,2000),P(3000,4000)]],['e','LINE',[P(0,6000),P(2000,6000)]],['g','LINE',[P(2000,6000),P(2000,8000)]],['t','MTEXT',[P(0,0)],{height:100,text:'note'}]];

test('a click on guide lines does what it does in 2D Draw',()=>{
 const e=engineWith(CROSS),m=e.getState().model;
 assert.deepEqual(edit(e,{kind:'TRIM',ids:['a'],point:P(2000,0)}),[[],[['LINE',[0,0],[1000,0]],['LINE',[3000,0],[4000,0]]]],'the part between two lines goes');
 assert.ok(editGuides(m,{kind:'TRIM',ids:['a'],point:P(200,0)},id).rows[0].points.every(p=>p.z===500),'it stays at its height');
 assert.deepEqual(edit(e,{kind:'OFFSET',ids:['r'],point:P(1500,3000),distance:300}),[[],[['RECTANGLE',[300,2300],[2700,2300],[2700,3700],[300,3700]]]],'a copy inside is a rectangle again');
 assert.deepEqual(edit(e,{kind:'FILLET',ids:['e','g'],point:P(100,6000),point2:P(2000,7900),radius:500}),[[],[['LINE',[0,6000],[1500,6000]],['LINE',[2000,6500],[2000,8000]],['ARC',1500,6500,500]]]);
 const [gone,rows]=edit(e,{kind:'FILLET',ids:['r','r'],point:P(1500,2000),point2:P(3000,3000),radius:500});assert.deepEqual([gone,rows.map(x=>x[0])],[[],['POLYLINE','ARC']],'a corner of a rectangle');
 assert.deepEqual(edit(e,{kind:'JOIN',ids:['e','g']}),[['g'],[['POLYLINE',[0,6000],[2000,6000],[2000,8000]]]]);
 assert.deepEqual(edit(e,{kind:'MIRROR',ids:['b'],from:P(0,0),to:P(0,100),keep:true}),[[],[['LINE',[-1000,-500],[-1000,500]]]]);
 assert.deepEqual(edit(e,{kind:'ARRAY',ids:['b'],delta:P(100,0),count:2})[1].length,2);
 for(const [op,say] of [[{kind:'TRIM',ids:['r'],point:P(200,2000)},/Nothing crosses/],[{kind:'EXTEND',ids:['e'],point:P(100,6000)},/Nothing lies ahead/],[{kind:'OFFSET',ids:['r'],point:P(1500,3000),distance:3000},/smaller/],[{kind:'FILLET',ids:['b','c'],point:P(1000,0),point2:P(3000,0),radius:1},/parallel/],[{kind:'JOIN',ids:['a','c']},/different heights/],[{kind:'TRIM',ids:['t'],point:P(0,0)},/not on notes/]])assert.throws(()=>editGuides(m,op,id),say);
 const t=editGuides(m,{kind:'TRIM',ids:['a'],point:P(2000,0)},id);assert.deepEqual(uncovered([m.guides[0]],t.rows),[[P(1000,0,500),P(3000,0,500)]],'what goes is shown');
 assert.equal(guideAt(m.guides,P(2000,20),50).guide.id,'a');assert.equal(guideAt(m.guides,P(2000,80),50),null);
});
test('pipes cut guide lines too, and one step takes an edit back',()=>{
 const e=engineWith([['a','LINE',[P(0,0),P(4000,0)]]]);e.execute({type:'ROUTE_POLYLINE_CREATE',payload:{routeId:'R',points:[P(1500,-800,2000),P(1500,800,2000)],spec:{size:'100'}}});
 const was=e.getState().model.guides,steps=e.getState().history.undoStack.length;e.execute({type:'GUIDE_TRANSFORM',payload:clickCommand(e.getState().model,{kind:'TRIM',ids:['a'],point:P(3000,0)},id)});
 assert.deepEqual(e.getState().model.guides.map(shape),[['LINE',[0,0],[1500,0]]]);assert.equal(e.getState().history.undoStack.length,steps+1);e.undo();assert.deepEqual(e.getState().model.guides,was);
 assert.throws(()=>e.execute({type:'GUIDE_TRANSFORM',payload:{id:['a'],copyIds:['x'],transform:{kind:'replace',rows:[]}}}),/Do it again/);
});

/** Smart 2D Model without pictures: 1 pixel is 10 mm, seen from above; the middle of the page is 0,0. */
function model(rows){
 const engine=engineWith(rows),stage=new Node('div'),container=new Node('div'),canvas=Object.assign(new Node('canvas'),{clientHeight:1000,clientWidth:1000});container.append(canvas);container.closest=()=>null;let hud=null,selected=null,said='',form=null;
 const camera=new THREE.OrthographicCamera(-5,5,5,-5,.1,1000);camera.position.set(0,100,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const renderer={_camera:camera,_isCadMode:false,_renderer:{domElement:canvas},getThree:()=>THREE,constructionPlaneForView:()=>'XY',pickPlane:(x,y,z)=>P(x*5000,y*5000,z?.z??z),pickConstructionPlane:(x,y,plane,at)=>P(x*5000,y*5000,at),pick:()=>null,addOverlayGroup(){},removeOverlayGroup(){},invalidatePresentation(){},clearSnapGlyph(){},setSnapGlyph(){}};
 const shell={renderer,getRouteEngine:()=>engine,getHudApi:()=>hud,setViewerStatus:t=>{said=t;},cancelTool:()=>hud?.cancel(),getSelectedComponent:()=>selected,getSharedSelection:()=>[],getCatalogueResolver:()=>({library:{rows:()=>[],loadFamily:async()=>{}}}),queryRouteSpatial:async()=>null,queryRoutePorts:async()=>null,getSceneComponents:()=>engine.getState().model.guides,openEngineeringGeometryEdit:(c,op)=>{form=[c?.id,op];},getInlineComponents:()=>[],getDerivedComponents:()=>[]};
 const byId=document.getElementById;document.getElementById=k=>k==='hifi-viewer-stage'?stage:null;createMemberTools(shell);hud=createHudOrchestrator({container,shellApi:shell});hud.getSnapController().setSnapEnabled?.(false);
 const cad={hasDocument:()=>false},tool=createViewerModifyAdapter({cad,hud:()=>hud,model:()=>engine.getState().model,selected:()=>selected,open:(c,op)=>{form=[c?.id,op];},status:t=>{said=t;}});
 const ev=(x,y,type)=>({type,target:canvas,clientX:500+x/10,clientY:500-y/10,detail:1,button:0,preventDefault(){},stopPropagation(){}}),wait=()=>new Promise(r=>setTimeout(r,20));
 const strip=()=>stage.all().find(x=>x.className==='edit-strip');
 return {engine,hud,tool,pick:g=>{selected=g;},form:()=>form,status:()=>said,guides:()=>engine.getState().model.guides.map(shape),ids:()=>engine.getState().model.guides.map(g=>g.id),
  async until(check,what){for(let i=0;i<200;i++){if(check())return;await wait();}assert.fail('never: '+what+' ('+this.hint()+')');},
  move(x,y){for(const f of container.heard.mousemove)f(ev(x,y,'mousemove'));},async click(x,y){this.move(x,y);for(const f of container.heard.click)await f(ev(x,y,'click'));await wait();},
  hint:()=>strip()?.all().find(x=>x.role==='status')?.textContent||'',fields:()=>strip()?.all().filter(x=>['INPUT','SELECT'].includes(x.tagName)).map(x=>[x['aria-label'],x.value])||[],ways:()=>strip()?.all().filter(x=>x.tagName==='BUTTON').map(x=>x.textContent)||[],
  async type(key,value){const c=strip().all().find(x=>x['aria-label']===key);assert.ok(c,key);c.value=value;c.onchange();await wait();},
  async start(name){await tool(name);await this.until(()=>strip()&&hud.getState().pathOwner?.tool===name.toLowerCase(),'the tool '+name);},actions:()=>{const a=hud.toolActions();return a&&Object.keys(a).filter(k=>a[k]).join();},destroy(){hud.destroy();document.getElementById=byId;}};
}
const LINES=[['a','LINE',[P(-3000,0),P(3000,0)]],['b','LINE',[P(-1000,-1000),P(-1000,1000)]],['c','LINE',[P(1000,-1000),P(1000,1000)]]];
test('Trim: one click after the other, each taken back by itself',async()=>{
 const t=model(LINES);await t.start('TRIM');assert.match(t.hint(),/Click the part to cut away/);assert.equal(t.actions(),'cancel');
 await t.click(2000,0);assert.deepEqual(t.guides()[0],['LINE',[-3000,0],[1000,0]]);await t.click(-2000,0);assert.deepEqual(t.guides()[0],['LINE',[-1000,0],[1000,0]]);assert.match(t.hint(),/2 done/);
 assert.equal(t.actions(),'finish,undo,cancel');await t.hud.toolActions().undo();assert.deepEqual(t.guides()[0],['LINE',[-3000,0],[1000,0]]);await t.hud.toolActions().undo();assert.deepEqual(t.guides(),LINES.map(([,k,p])=>[k,...p.map(q=>[q.x,q.y])]));assert.equal(t.actions(),'cancel');
 await t.click(0,3000);assert.match(t.hint(),/no guide line here/);await t.click(-1000,-500);assert.match(t.hint(),/done/);t.hud.toolActions().finish();assert.equal(t.hud.getState().mode,'idle');assert.equal(t.hint(),'');t.destroy();
});
test('Offset: by a distance in the strip, or through a click',async()=>{
 const t=model(LINES.slice(0,1));await t.start('OFFSET');await t.type('Distance (mm)','700');await t.click(500,0);assert.match(t.hint(),/side/);assert.equal(t.actions(),'undo,cancel');t.move(500,300);assert.match(t.hint(),/700 mm away/);await t.click(500,300);assert.deepEqual(t.guides()[1],['LINE',[-3000,700],[3000,700]]);
 await t.type('Distance (mm)','');await t.click(500,0);await t.click(500,-1234);assert.deepEqual(t.guides()[2][1][0],-3000);assert.ok(Math.abs(t.guides()[2][1][1]+1234)<=50,String(t.guides()[2]));
 // A number typed while the tool runs is the distance.
 assert.deepEqual(await t.hud.submitTypedPoint('250'),{ok:true,mode:'value'});await t.click(0,0);await t.click(0,900);assert.deepEqual(t.guides()[3],['LINE',[-3000,250],[3000,250]]);t.destroy();
});
test('Fillet and Chamfer: two sides, also of one rectangle; Join: two lines',async()=>{
 const t=model([['r','RECTANGLE',[P(0,0),P(3000,2000)]],['x','LINE',[P(-3000,-3000),P(0,-3000)]],['y','LINE',[P(0,-3000),P(0,-1000)]]]);
 await t.start('FILLET');await t.type('Radius (mm)','400');await t.click(1500,0);t.move(3000,1000);await t.click(3000,1000);assert.deepEqual(t.guides().map(g=>g[0]),['POLYLINE','LINE','LINE','ARC']);
 await t.start('CHAMFER');await t.type('Cut of the first line (mm)','300');await t.type('Of the second (mm)','500');await t.click(-1000,-3000);await t.click(0,-2000);assert.deepEqual(t.guides().slice(-1),[['LINE',[-300,-3000],[0,-2500]]]);
 await t.start('JOIN');await t.click(-1000,-3000);await t.click(-150,-2750);assert.deepEqual(t.guides()[1],['POLYLINE',[-3000,-3000],[-300,-3000],[0,-2500]]);assert.equal(t.guides().length,4);t.destroy();
});
test('Mirror, Array and Scale: the picked guide or a clicked one, then points',async()=>{
 const t=model(LINES);t.pick(t.engine.getState().model.guides[2]);await t.start('MIRROR');assert.match(t.hint(),/a point of the mirror line/);await t.click(2000,-2000);await t.click(2000,2000);assert.deepEqual(t.guides()[3],['LINE',[3000,-1000],[3000,1000]]);
 t.pick(null);await t.start('ARRAY');await t.type('Copies','2');await t.click(-1000,500);await t.click(0,0);await t.click(-500,0);assert.deepEqual(t.guides().slice(4),[['LINE',[-1500,-1000],[-1500,1000]],['LINE',[-2000,-1000],[-2000,1000]]]);
 await t.start('SCALE');await t.click(2500,0);await t.click(0,0);await t.type('Factor','0.5');assert.deepEqual(t.guides()[0],['LINE',[-1500,0],[1500,0]]);
 await t.click(1400,0);await t.click(0,0);t.move(3000,0);assert.match(t.hint(),/2 times as big/);await t.click(3000,0);assert.deepEqual(t.guides()[0],['LINE',[-3000,0],[3000,0]]);
 // With a picked line its typed form is one press away.
 t.pick(t.engine.getState().model.guides[0]);await t.start('SCALE');const b=t.ways();assert.ok(b.includes('Type the values'),b.join());t.destroy();
});
test('guide shapes have the strip: plane, level, sides, and one point back',async()=>{
 const t=model([]);t.hud.showPolygonMode();await t.until(()=>t.hint(),'the strip');assert.deepEqual(t.fields().map(f=>f[0]),['Working plane','Level (mm)','Sides (3 to 64)']);assert.match(t.hint(),/Click the centre/);
 await t.type('Sides (3 to 64)','5');await t.click(0,0);assert.ok(t.ways().includes('Undo last point'));assert.equal(t.actions(),'undo,cancel');t.hud.toolActions().undo();assert.match(t.hint(),/Click the centre/);await t.click(0,0);await t.click(2000,0);assert.equal(t.guides()[0].length,6,'five corners');
 assert.equal(t.actions(),'finish,undo,cancel');await t.hud.toolActions().undo();assert.equal(t.guides().length,0);assert.equal(t.hud.getState().draftPoints.length,1,'its centre is there again');
 t.hud.cancel();await t.until(()=>!t.hint(),'no strip');t.hud.showSplineMode();await t.until(()=>t.hint(),'the strip');for(const p of [[0,0],[1000,1000],[2000,0]])await t.click(...p);assert.ok(t.ways().includes('Finish'),t.ways().join());t.hud.toolActions().undo();assert.equal(t.hud.getState().draftPoints.length,2);await t.hud.toolActions().finish();assert.equal(t.guides()[0][0],'SPLINE');t.destroy();
});
test('Finish makes the run also when the mouse moves on meanwhile',async()=>{
 const t=model([]);t.hud.showPolylineMode();for(const p of [[0,0],[3000,0],[3000,2000]])await t.click(...p);assert.equal(t.actions(),'finish,undo,cancel');t.hud.toolActions().undo();const done=t.hud.toolActions().finish();t.move(-2000,1500);await done;
 const r=t.engine.getState().model.routes;assert.equal(r.length,1);assert.equal(r[0].nodes.length,2);assert.equal(t.hud.getState().mode,'idle');
 t.hud.showSplineMode();for(const p of [[0,0],[1000,1000],[2000,0]])await t.click(...p);const made=t.hud.toolActions().finish();t.move(-2000,1500);await made;assert.equal(t.guides().length,1);t.destroy();
});
test('a tool that waits for a part says so in the strip',async()=>{
 const t=model(LINES);t.tool('EXPLODE');await t.until(()=>/take apart/.test(t.hint()),'the words');assert.equal(t.actions(),'cancel');t.hud.cancel();assert.equal(t.actions(),null);
 // In a side view a guide tool waits for its line and opens the typed form.
 t.hud.activateModifyTool('TRIM');await t.until(()=>/its form then asks/.test(t.hint()),'the words');t.destroy();
});
test('what was clicked is a macro line that does the same',async()=>{
 const {executeMacroAsync}=await import('../macro/macro-engine.js'),rows=[...CROSS.slice(0,6),['l','LINE',[P(-2000,-2000),P(-1000,-1500)]]];
 for(const op of [{kind:'TRIM',ids:['a'],point:P(2000,0)},{kind:'EXTEND',ids:['l'],point:P(-1100,-1550)},{kind:'OFFSET',ids:['r'],point:P(1500,3000),distance:300},{kind:'JOIN',ids:['e','g']},{kind:'FILLET',ids:['r','r'],point:P(1500,2000),point2:P(3000,3000),radius:500},{kind:'CHAMFER',ids:['e','g'],point:P(100,6000),point2:P(2000,7900),distance1:300,distance2:500},
  {kind:'MIRROR',ids:['r','l'],from:P(0,0),to:P(1234,777),keep:true},{kind:'MIRROR',ids:['l'],from:P(0,0),to:P(1234,777),keep:false},{kind:'ARRAY',ids:['l','b'],delta:P(100,20),count:3},{kind:'SCALE',ids:['l'],pivot:P(1,2),factor:1.5}]){
  const e=engineWith(rows),parts=m=>m.guides.map(g=>({id:g.id,type:'GUIDE',attributes:g.attributes,geometry:{origin:g.points[0],points:g.points}}));if(op.kind==='EXTEND')e.execute({type:'GUIDE_CREATE',payload:{id:'stop',guideType:'LINE',points:[P(5000,-9000),P(5000,9000)],options:{}}});
  const start=e.getState().model,command={type:'GUIDE_TRANSFORM',payload:clickCommand(start,op,id)};e.execute(command);const {lines}=modelLines(command,start,e.getState().model,parts);assert.match(lines.at(-1),new RegExp('^GUIDE_EDIT PICKED\\d '+op.kind));
  const again=engineWith(rows);again.replaceProject({model:start,selection:{ids:[]}});const ctx={getComponents:()=>parts(again.getState().model),getRouteEngine:()=>again,getSelection:()=>op.ids,select(){},picked:op.ids,lastPoint:null,workingOrigin:P(0,0),getDomain:()=>null,getCadCoordinator:()=>null,lastEntities:[]};
  const text=lines.slice(1).map(l=>l.replace(/PICKED(\d)/g,(_,i)=>[...new Set(op.ids)][i-1]));for(const line of text){const r=await executeMacroAsync(line,ctx);assert.notEqual(r?.ok,false,line+': '+r?.message);}
  const pts=x=>x.getState().model.guides.flatMap(g=>g.points.flatMap(q=>[q.x,q.y,q.z])),a=pts(e),b=pts(again);assert.equal(a.length,b.length,text.join());a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<.01,text.join()+': '+v+' '+b[i]))
 }
});
