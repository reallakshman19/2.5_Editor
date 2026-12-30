// Helpers of the audit scripts. Expected values are worked out in the scripts with plain sums, not with app code.
import {newEngine} from '../designer/models.mjs';
import {loadCatalogue} from '../designer/catalogue.mjs';
import {executeMacroAsync} from '../../macro/macro-engine.js';
import {serializeEngineeringExport} from '../../formats/engineering/export-snapshot.js';
export const {resolver,library,row}=await loadCatalogue();
export function open(model={}){
 const engine=newEngine();engine.replaceProject({model:{routes:[],components:[],guides:[],...structuredClone(model)},selection:{ids:[]}});
 const ctx={defaultOD:168.3,defaultMat:'CS',workingOrigin:{x:0,y:0,z:0},lastPoint:null,lastEntities:[],picked:[],getComponents:()=>engine.getDerivedComponents(),getDomain:()=>null,getRouteEngine:()=>engine,getCadCoordinator:()=>null,getCatalogueResolver:()=>resolver,select(ids){this.picked=ids;},fit(){}};ctx.getSelection=()=>ctx.picked;
 const m=()=>engine.getState().model;
 const run=async(...lines)=>{const out=[];for(const l of lines){try{const r=await executeMacroAsync(l,ctx);out.push([r?.message,...(r?.lines||[])].filter(Boolean).join(' '));}catch(e){out.push('ERROR '+e.message);}}return out;};
 return {engine,ctx,m,run,exp:(k,o={})=>serializeEngineeringExport(k,{model:m(),...o})};
}
export const show=m=>m.routes.map(r=>{const n=new Map(r.nodes.map(n=>[n.id,n]));const d=s=>{const a=n.get(s.from),b=n.get(s.to);return a&&b?Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z).toFixed(1):'?';};
 return r.id+' '+JSON.stringify(r.spec||{}).slice(0,150)+'\n  '+r.segments.map(s=>s.id+':'+(s.kind||'PIPE')+' '+d(s)+' DN'+(s.properties?.size??'-')).join('\n  ')+'\n  E '+(r.engineering||[]).map(e=>e.id+':'+e.type+(e.payload?.size?' DN'+e.payload.size:'')+(e.payload?.branchSize?'x'+e.payload.branchSize:'')).join(', ');}).join('\n');
export const csv=t=>{const rows=[];let r=[''],q=false;for(let i=0;i<t.length;i++){const c=t[i];if(q){if(c==='"'){if(t[i+1]==='"'){r[r.length-1]+='"';i++;}else q=false;}else r[r.length-1]+=c;}else if(c==='"')q=true;else if(c===',')r.push('');else if(c==='\n'){rows.push(r);r=[''];}else if(c!=='\r')r[r.length-1]+=c;}if(r.length>1||r[0])rows.push(r);return rows;};
export const PIPE=(id,size,sch='40',cl='150')=>` PIPELINE=${id} SIZE=${size} SCHEDULE=${sch} RATING=${cl}`;
