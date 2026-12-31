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
  for (const entity of snapshot.entities) {
    entity.parts.forEach((part,i)=>{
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
