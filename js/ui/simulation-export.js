import {assignProcessMotion} from '../../core/engineering/water-system.js';
import {captureSolidContactSnapshot} from '../renderer/engineering-solid-snapshot.js';

// Author an optional stroke on a detached part. Never change the drawing.
export function chooseStroke(snapshot) {
  const dialog=document.createElement('dialog');
  dialog.innerHTML=`<form method="dialog" style="display:grid;gap:12px;max-width:400px">
    <strong>Simulation geometry</strong>
    <label>Moving part <select name="part"><option value="">All parts fixed</option></select></label>
    <label>Travel direction (Y-up scene)
      <select name="axis"><option>+Y</option><option>-Y</option><option>+X</option>
        <option>-X</option><option>+Z</option><option>-Z</option></select>
    </label>
    <label>Stroke in metres <input type="number" name="stroke" min="0.000001" max="1000" step="any" required value="0.08"></label>
    <small>Select only an independently movable mesh. This applies to this export only.</small>
    <div><button value="cancel" formnovalidate>Cancel</button>
      <button value="export">Export Geometry.uxml</button></div></form>`;
  const form=dialog.querySelector('form');
  const parts=[];
  const moving=snapshot.entities.filter(e=>e.parts.some(p=>p.motion));
  if(moving.length){
    form.elements.part.options[0].textContent='Keep process motion';
    form.querySelector('strong').textContent='Moving parts · '+moving.map(e=>e.id).join(', ');
  }
  for (const entity of snapshot.entities) {
    entity.parts.forEach((part,i)=>{
      if(part.motion)return;
      const option=document.createElement('option');
      option.value=String(parts.length);
      option.textContent=entity.id+' / '+entity.type+' / part '+(i+1);
      form.elements.part.add(option);
      parts.push(part);
    });
  }
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>{
      const values=new FormData(form);
      const selected=values.get('part');
      if (dialog.returnValue==='export' && selected!=='') {
        const [sign,direction]=values.get('axis');
        const axis=['X','Y','Z'].map(k=>k===direction?(sign==='+'?1:-1):0);
        parts[Number(selected)].motion={kind:'prismatic',axis,stroke:Number(values.get('stroke'))};
      }
      dialog.remove();
      resolve(dialog.returnValue==='export');
    },{once:true});
    document.body.append(dialog);
    dialog.showModal();
  });
}

export async function exportSimulationGeometry({settings,engine,root,components,domain,geometryClient,status}) {
  try {
    const project=window.prompt('Stable simulation project ID');
    if (!project?.trim()) return;
    const revision=engine.getModelRevision();
    const isCurrent=()=>revision===engine?.getModelRevision();
    if (root?.userData?.awaitingFile) throw Error('Relink the GLB before exporting');
    const snapshot=await captureSolidContactSnapshot(components,domain,root,{
      isCurrent,geometryClient,policy:settings.get(),
      engineeringModel:engine.getState().model,asShown:true
    });
    const {writeGeometry}=await import('../../formats/uxml/simulation-geometry.js');
    assignProcessMotion(snapshot,components);
    if (!await chooseStroke(snapshot)) return;
    if (!isCurrent()) throw Error('Model changed during export. Retry.');
    const xml=writeGeometry(snapshot,project.trim(),revision);
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([xml],{type:'application/xml'}));
    link.download='Geometry.uxml';
    try { link.click(); } finally { setTimeout(()=>URL.revokeObjectURL(link.href),30000); }
    status('Exported Geometry.uxml','active');
  } catch (error) { status(error.message,'error'); }
}
