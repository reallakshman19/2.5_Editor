import {createAuthoredEquipmentShell,createAuthoredNozzle} from './authored-nozzle.js';
import {shapeRecord,outlineGeometry} from './shape-solid.js';
import {sceneXYZ} from './scene-axes.js';

// Editor axes, millimetres. Each moving indicator is a separately editable record.
export const processTools={
  system:'Water supply → pump → control valve → tank',
  pump:'Pump with nozzles', valve:'Control valve', tank:'Water tank with inlet',
  pipe:'Pipe along +X', nozzle:'Free nozzle along +X'
};
export function waterComponents({tool='system',prefix='',x=0,y=0,z=0,
  pipeLength=1200,tankDiameter=1600,tankHeight=2200,stroke=150}={}){
  if(!Object.hasOwn(processTools,tool)||!/^[a-zA-Z0-9_-]{0,32}$/.test(prefix))throw Error('Invalid tool or prefix');
  for(const [key,value,min,max] of [
    ['X',x,-1000000,1000000],['Y',y,-1000000,1000000],['Z',z,-1000000,1000000],
    ['Pipe length',pipeLength,200,20000],['Tank diameter',tankDiameter,800,6000],
    ['Tank height',tankHeight,1200,8000],['Stem travel',stroke,10,250]
  ])if(!Number.isFinite(value)||value<min||value>max)throw Error(key+' must be '+min+' to '+max+' mm');
  const rows=[],id=name=>prefix+name,point=(dx,dz=450,dy=0)=>({x:x+dx,y:y+dy,z:z+dz});
  function add(c,role){
    c.metadata={...c.metadata,processRole:role};
    rows.push(c);return c;
  }
  function tube(name,start,end,odMm=160,wallThicknessMm=8,role='pipe'){
    return add({type:'PIPE',id:id(name),label:id(name),attributes:{},
      geometry:{ep1:start,ep2:end,odMm,wallThicknessMm}},role);
  }
  function shell(name,cx,diameter,height,role){
    return add(createAuthoredEquipmentShell({id:id(name),equipment:id(name),start:point(cx,0),
      end:point(cx,height),odMm:diameter,wallThicknessMm:12}),role);
  }
  function nozzle(name,face,host){
    return add(createAuthoredNozzle({id:id(name),equipment:id('FREE'),tag:id(name),
      shell:host,root:point(0),face,odMm:160,wallThicknessMm:8}),'nozzle');
  }
  function indicator(name,role,cx,cy,base,width,depth,height){
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>point(cx+i*width/2,base,cy+j*depth/2));
    return add(shapeRecord(id(name),outlineGeometry('EXTRUSION',corners,height),
      {name:id(name),group:'Process indicators'}),role);
  }
  const full=tool==='system';
  if(full||tool==='pump'){
    const pump=shell('P-101',0,600,800,'pump');
    nozzle('P-101-IN',point(-500),pump);
    nozzle('P-101-OUT',point(500),pump);
    indicator('P-101-ROTOR','rotor',0,0,820,480,60,70);
  }
  const left=full?500+pipeLength:0,right=left+300;
  if(full||tool==='valve'){
    add({id:id('FV-101'),label:id('FV-101'),type:'VALVE',attributes:{},geometry:{
      ep1:point(left),ep2:point(right),faceToFaceMm:300,valveProfile:'ELLIPTICAL_SECTIONED',
      valveSectionClockDeg:30,valveSections:'0,160,160,144,144;150,320,280,144,144;300,160,160,144,144'
    }},'valve');
    indicator('FV-101-STEM','stem',left+150,0,590,60,60,360).metadata.travelMm=stroke;
  }
  const inlet=full?right+pipeLength:0;
  if(full||tool==='tank'){
    const cx=inlet+200+tankDiameter/2;
    const tank=shell('TK-101',cx,tankDiameter,tankHeight,'tank');
    nozzle('TK-101-IN',point(inlet),tank);
    indicator('TK-101-LEVEL','level',cx,-tankDiameter/2-60,60,360,60,80).metadata.travelMm=tankHeight-200;
  }
  if(full){
    tube('SUPPLY',point(-500-pipeLength),point(-500));
    tube('DISCHARGE',point(500),point(left));
    tube('FILL',point(right),point(inlet));
  }
  if(tool==='pipe')tube('PIPE',point(0),point(pipeLength));
  if(tool==='nozzle')nozzle('NOZZLE',point(200));
  return rows;
}

export function insertWaterComponents(engine,options,isCurrent=()=>true){
  const components=waterComponents(options);
  const used=new Set(engine.getState().model.components.map(c=>c.id));
  if(components.some(c=>used.has(c.id)))throw Error('Component ID already exists. Choose a different prefix.');
  return engine.executeAsync({type:'ADD_AUTHORED_COMPONENTS',payload:{components},
    meta:{source:'water-system'}},{isCurrent});
}

export function assignProcessMotion(snapshot,records){
  const byId=new Map(records.map(c=>[c.id,c]));
  let count=0;
  for(const entity of snapshot.entities){
    const c=byId.get(entity.id),role=c?.metadata?.processRole;
    if(!['rotor','stem','level'].includes(role))continue;
    if(entity.parts.length!==1)throw Error('Expected one moving mesh for '+entity.id);
    const part=entity.parts[0],axis=[0,1,0];
    part.id=role;
    if(role==='rotor'){
      const {origin,outline,heightMm}=c.geometry;
      const pivot=sceneXYZ(origin.x+outline[2][0]/2,origin.y+outline[2][1]/2,origin.z+heightMm/2);
      part.motion={kind:'revolute',axis,pivot,sweep_deg:1440};
    }else{
      const mm=c.metadata.travelMm;
      if(!Number.isFinite(mm)||mm<=0||mm>8000)throw Error('Invalid travel on '+entity.id);
      part.motion={kind:'prismatic',axis,stroke:mm/1000};
    }
    count++;
  }
  return count;
}
