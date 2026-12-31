// Made-up drawings and random edits of every kind the 2D editor has, for comparing two ways to run the same edits.
export function random(seed){let a=seed>>>0;return ()=>{a=a+0x6D2B79F5>>>0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
/** Lines, curves, texts, a polyline, a hatch tied to its circle, a dimension, blocks with attributes. */
export function mixedDrawing(n=60,{layers=true,construction=false}={}){
 const s=[0,'SECTION',2,'HEADER',9,'$ACADVER',1,'AC1015',9,'$HANDSEED',5,'FFFF',0,'ENDSEC'];
 if(layers)s.push(0,'SECTION',2,'TABLES',0,'TABLE',2,'LAYER',5,'2',70,3,0,'LAYER',5,'3',2,'0',70,0,62,7,6,'CONTINUOUS',0,'LAYER',5,'4',2,'PIPE',70,0,62,1,6,'CONTINUOUS',0,'LAYER',5,'5',2,'TEXT',70,0,62,3,6,'CONTINUOUS',0,'ENDTAB',0,'TABLE',2,'APPID',5,'6',70,1,0,'APPID',5,'7',2,'ACAD',70,0,0,'ENDTAB',0,'ENDSEC');
 s.push(0,'SECTION',2,'BLOCKS',0,'BLOCK',5,'10',8,'0',2,'VALVE',70,2,10,0,20,0,30,0,0,'LINE',5,'11',8,'0',10,0,20,0,11,8,21,4,0,'LINE',5,'12',8,'PIPE',10,8,20,0,11,0,21,4,0,'ATTDEF',5,'13',8,'0',10,2,20,6,30,0,40,2,1,'V-0',3,'Tag',2,'TAG',70,0,0,'ENDBLK',5,'14',8,'0',0,'ENDSEC',0,'SECTION',2,'ENTITIES');
 const name=i=>['0','PIPE','TEXT'][i%3];let h=0x100;const id=()=>(h++).toString(16).toUpperCase();
 for(let i=0;i<n;i++){
  const x=(i%12)*40,y=Math.floor(i/12)*40,l=name(i);
  switch(i%8){
   case 0:case 1:case 2:s.push(0,'LINE',5,id(),8,l,10,x,20,y,30,0,11,x+30,21,y+(i%3)*9,31,0);break;
   case 3:s.push(0,'ARC',5,id(),8,l,10,x+10,20,y+10,30,0,40,9,50,20,51,200);break;
   case 4:s.push(0,'LWPOLYLINE',5,id(),8,l,90,4,70,i%16===4?1:0,10,x,20,y,10,x+20,20,y,42,.3,10,x+20,20,y+15,10,x+3,20,y+18);break;
   case 5:s.push(0,'TEXT',5,id(),8,l,10,x,20,y,30,0,40,3,1,'NOTE '+i);break;
   case 6:{const c=id();s.push(0,'CIRCLE',5,c,8,l,10,x+9,20,y+9,30,0,40,7);s.push(0,'HATCH',5,id(),8,l,2,'SOLID',70,1,71,1,30,0,91,1,92,1,93,1,72,2,10,x+9,20,y+9,40,7,50,0,51,360,73,1,97,1,330,c,75,0,76,1,98,0);break;}
   default:s.push(0,'INSERT',5,id(),8,l,66,1,2,'VALVE',10,x,20,y,30,0,41,1.5,42,1.5,43,1,50,i*7%90,0,'ATTRIB',5,id(),8,'0',10,x+2,20,y+9,30,0,40,2,1,'V-'+i,2,'TAG',70,0,0,'SEQEND',5,id(),8,'0');
  }
 }
 if(construction)s.push(0,'XLINE',5,id(),8,'0',10,5,20,5,30,0,11,1,21,.5,31,0);
 return s.concat(0,'ENDSEC',0,'EOF','').join('\n');
}
/** One random edit of the drawing as it is: a command, or 'undo' or 'redo'. `only` limits the kinds. */
export function randomEdit(rand,doc,C,DxfEntity,{only=null}={}){
 const live=doc.entities.filter(e=>!e.state?.deleted),pick=list=>list[Math.floor(rand()*list.length)],of=(...t)=>live.filter(e=>t.includes(e.type)),num=(a,b)=>Math.round((a+rand()*(b-a))*1000)/1000,p=()=>({x:num(0,480),y:num(0,300),z:0});
 const some=(list,most=4)=>{const out=new Set();for(let i=0,n=1+Math.floor(rand()*most);i<n&&list.length;i++)out.add(pick(list).id);return [...out];};
 const layerOf=()=>pick([...doc.tables.layers.keys(),'0']),add=(type,geometry,attributes={},style={})=>new C.AddEntityCommand(new DxfEntity({type,layerId:layerOf(),geometry,attributes,style,state:{generated:true,modified:true}}));
 const near=e=>{const g=e.geometry;return g.start&&g.end?{x:g.start.x+(g.end.x-g.start.x)*.3,y:g.start.y+(g.end.y-g.start.y)*.3,z:0}:p();};
 const kinds={
  undo:()=>'undo',undo2:()=>'undo',redo:()=>'redo',
  line:()=>add('LINE',{start:p(),end:p()}),circle:()=>add('CIRCLE',{center:p(),radius:num(1,30)}),arc:()=>add('ARC',{center:p(),radius:num(1,30),startAngle:num(0,360),endAngle:num(0,360)}),
  text:()=>add('TEXT',{insertionPoint:p()},{text:'T'+num(0,99),height:num(1,6),rotation:num(0,90)}),poly:()=>add('LWPOLYLINE',{vertices:[p(),p(),p()].map(q=>({...q,bulge:0})),closed:rand()<.5,elevation:0},{flags:0}),
  del:()=>new C.DeleteEntitiesCommand(some(live)),delLine:()=>new C.DeleteEntitiesCommand(some(of('LINE'),1)),
  move:()=>new C.MoveEntitiesCommand(some(live),num(-50,50),num(-50,50),0),moveLine:()=>new C.MoveEntitiesCommand(some(of('LINE'),2),num(-50,50),num(-50,50),0),
  copy:()=>new C.CopyEntitiesCommand(some(of('LINE','CIRCLE','ARC','TEXT','LWPOLYLINE')),num(-50,50),num(-50,50)),rotate:()=>new C.RotateEntitiesCommand(some(live),p(),num(-180,180)),scale:()=>new C.ScaleEntitiesCommand(some(live),p(),num(.4,2)),
  mirror:()=>new C.MirrorEntitiesCommand(some(of('LINE','CIRCLE','ARC','LWPOLYLINE')),p(),p(),{eraseSource:rand()<.5}),array:()=>new C.ArrayEntitiesCommand(some(of('LINE','CIRCLE'),2),{mode:'RECT',rows:2,columns:3,rowSpacing:11,colSpacing:13,columnSpacing:13}),
  layer:()=>new C.ChangeLayerCommand(some(live),layerOf()),color:()=>new C.ChangePropertiesCommand(some(live),{colorIndex:1+Math.floor(rand()*250)}),state:()=>new C.SetLayerStateCommand([{layerName:layerOf(),...pick([{off:true},{off:false},{locked:false},{colorIndex:1+Math.floor(rand()*9)}])}]),
  newLayer:()=>new C.CreateLayerCommand({name:'L'+Math.floor(rand()*1e6),colorIndex:pick([7,2])}),editText:()=>{const e=pick(of('TEXT'));return e&&new C.EditTextCommand(e.id,{text:'E'+num(0,99)});},
  trim:()=>{const e=pick(of('LINE'));return e&&new C.TrimEntitiesCommand({entityId:e.id,cuttingEdgeIds:some(of('LINE','CIRCLE').filter(x=>x!==e),8),clickPoint:near(e)});},extend:()=>{const e=pick(of('LINE'));return e&&new C.ExtendEntitiesCommand({entityId:e.id,boundaryEdgeIds:some(of('LINE','CIRCLE').filter(x=>x!==e),8),pickPoint:near(e)});},
  break_:()=>{const e=pick(of('LINE'));return e&&new C.BreakEntityCommand({entityId:e.id,point1:near(e),point2:{...e.geometry.end}});},explode:()=>new C.ExplodeCommand(some(of('INSERT','LWPOLYLINE'),1)),join:()=>new C.JoinCommand(some(of('LINE'),3)),
  offset:()=>{const e=pick(of('LINE','CIRCLE','LWPOLYLINE'));return e&&new C.OffsetCommand({entityId:e.id,distance:num(1,12),sidePoint:p()});},fillet:()=>{const [a,b]=some(of('LINE'),2);return b&&new C.FilletCommand({entity1Id:a,entity2Id:b,radius:num(0,6),pick1:near(doc.getEntity(a)),pick2:near(doc.getEntity(b))});},
  chamfer:()=>{const [a,b]=some(of('LINE'),2);return b&&new C.ChamferCommand({entity1Id:a,entity2Id:b,dist1:num(1,6),dist2:num(1,6),pick1:near(doc.getEntity(a)),pick2:near(doc.getEntity(b))});},
  dimension:()=>{const a=p(),b=p();return add('DIMENSION',{defPoints:{p13:a,p14:b,p10:{x:a.x,y:a.y+30,z:0}},rotation:0},{dimType:0,text:''});},stretchDim:()=>{const e=pick(of('DIMENSION'));return e&&new C.MoveEntitiesCommand([e.id],num(-9,9),num(-9,9),0);},
  block:()=>new C.CreateBlockCommand('B'+Math.floor(rand()*1e6),some(of('LINE','CIRCLE'),3),p(),{}),match:()=>new C.MatchPropertiesCommand(pick(live).id,some(live)),
 };
 const names=Object.keys(kinds).filter(k=>!only||only(k));
 for(;;){const name=pick(names),command=live.length?kinds[name]():kinds.line();if(command)return {name,command};}
}
