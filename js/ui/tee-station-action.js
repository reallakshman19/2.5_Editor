export function appendTeeStationMove(root,{engine,model,routeId,record,current,onPreview,onChange,publish}){
 if(record.type!=='TEE'||record.payload?.productionTee?.mode!=='INTERIOR')return;
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const route=engine.getRoutes().find(r=>r.id===routeId);
 const node=id=>route?.nodes.find(n=>n.id===id);
 const a=node(record.ports.runIn),b=node(record.ports.runOut);
 const run1=route?.segments.filter(s=>[s.from,s.to].includes(a?.id))||[];
 if(run1.length!==1||!a||!b)return;
 const origin=node(run1[0].from===a.id?run1[0].to:run1[0].from);
 if(!origin)return;
 const centre=['x','y','z'].map(k=>(a[k]+b[k])/2),old=Math.hypot(...centre.map((v,i)=>v-origin[['x','y','z'][i]]));
 const panel=el('fieldset'),legend=el('legend','Relocate tee along run');
 panel.append(legend,el('p','Station measured from run 1 outer endpoint '+[origin.x,origin.y,origin.z].join(', ')+' mm. Run endpoints remain fixed.'));
 const label=el('label','Tee centre station (mm) '),station=el('input');station.type='number';station.step='any';station.value=String(old);station.setAttribute('aria-label','Tee centre station (mm)');station.style.width='100%';label.append(station);
 const intentLabel=el('label'),intent=el('input');intent.type='checkbox';intentLabel.append(intent,document.createTextNode(' Translate free branch endpoint with tee (do not preserve its XYZ)'));
 const preview=el('button','Preview tee station'),apply=el('button','Apply tee station');preview.type=apply.type='button';apply.disabled=true;
 let prepared=null,busy=false,ticket=0;
 const clear=()=>{ticket++;prepared=null;apply.disabled=true;onPreview?.(model,{routes:[],components:[]},routeId);};
 station.addEventListener('input',clear);intent.addEventListener('change',clear);
 preview.onclick=async()=>{
  if(!current()||busy)return;clear();busy=true;preview.disabled=true;
  const at=ticket,command={type:'moveTeeStation',routeId,fittingId:record.id,stationMm:station.value.trim()===''?NaN:Number(station.value),branchIntent:intent.checked?'TRANSLATE_FREE_BRANCH':'PRESERVE_ENDPOINT'};
  try{
   const result=await engine.previewNetwork(command);
   if(!current()||ticket!==at)return;
   const c=result.stationMove;if(!c)throw Error(result.warnings?.join(' · ')||'Station move blocked');
   const warnings=onPreview?.(model,result,routeId)||[];
   prepared=command;apply.disabled=false;
   publish('notice',['Tee station '+c.fromStationMm+' → '+c.stationMm+' mm. Straight cuts '+c.cuts.map(n=>Number(n.toFixed(2))).join(' / ')+' mm. Branch endpoint '+[c.branchEndAfter.x,c.branchEndAfter.y,c.branchEndAfter.z].join(', ')+' mm.',...result.warnings,...warnings].join(' '));
  }catch(e){if(current()&&ticket===at)publish('warning',e.message);}
  finally{busy=false;preview.disabled=false;}
 };
 apply.onclick=async()=>{
  if(!current()||!prepared||busy)return;const command=prepared,at=ticket;busy=true;preview.disabled=true;apply.disabled=true;station.disabled=intent.disabled=true;prepared=null;
  try{
   const result=await engine.executeNetwork(command,{isCurrent:()=>current()&&ticket===at});
   if(!result?.applied)throw Error(result?.warnings?.join(' · ')||'Refresh station preview');
   publish('notice','Tee station applied');onChange();
  }catch(e){if(current())publish('warning',e.message);}
  finally{busy=false;preview.disabled=false;station.disabled=intent.disabled=false;}
 };
 panel.append(label,intentLabel,preview,apply);root.append(panel);
}
