import {insertWaterComponents,processTools} from '../../core/engineering/water-system.js';

export function appendProcessPalette(root,engine,{isCurrent,notify,fit}){
  const form=document.createElement('form');
  form.innerHTML=`<p>Illustrative water equipment · Z-up millimetres. Pipe centreline is 450 mm above the origin. The pump and tank use open shells. Indicators move in ProcessSimulator.</p>
    <label>Component <select name="tool"></select></label>
    <label>ID prefix <input name="prefix" maxlength="32" placeholder="Optional"></label>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px"></div>
    <button type="submit">Insert into model</button>`;
  const select=form.elements.tool;
  for(const [id,label] of Object.entries(processTools))select.add(new Option(label,id));
  const fields=[
    ['x','Origin X',0],['y','Origin Y',0],['z','Origin Z',0],
    ['pipeLength','Pipe length',1200,'pipe'],['tankDiameter','Tank OD',1600,'tank'],
    ['tankHeight','Tank height',2200,'tank'],['stroke','Stem travel',150,'valve']
  ];
  for(const [key,title,value] of fields){
    const label=document.createElement('label'),input=document.createElement('input');
    label.textContent=title+' (mm) ';
    Object.assign(input,{name:key,type:'number',step:'any',value,required:true});
    input.style.width='90px';label.append(input);form.querySelector('div').append(label);
  }
  select.onchange=()=>{
    for(const [key,,,owner] of fields){
      const field=form.elements[key];
      field.disabled=field.parentElement.hidden=!!owner&&select.value!=='system'&&select.value!==owner;
    }
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    const submit=form.querySelector('button');
    if(submit.disabled||!isCurrent())return;
    submit.disabled=true;
    try{
      const options=Object.fromEntries(new FormData(form));
      for(const [key] of fields)if(key in options)options[key]=Number(options[key]);
      const result=await insertWaterComponents(engine,options,isCurrent);
      if(result&&isCurrent()){fit?.();notify('Inserted '+processTools[options.tool]+'. Undo removes the insertion.');}
    }catch(error){if(isCurrent())notify(error.message,'error');}
    finally{submit.disabled=false;}
  };
  root.append(form);
}
