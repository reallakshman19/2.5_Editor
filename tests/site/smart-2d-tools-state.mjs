// The model in plain numbers, so that two ways of making it can be compared: names and internal numbers are left out,
// kinds, sizes and places stay.
const xyz=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)?[p.x,p.y,p.z]:null,digits=v=>String(v??'').replace(/^DN\s*/i,'').replace(/^(SCH|S|CL|CLASS)\s*(?=\d)/i,'').trim();
const FLIP=new Set(['PIPE','STEEL-MEMBER','VALVE','GASKET','ELBOW','TEE','FLANGE','LINE','POLYLINE','SPLINE']);
function guideState(g){
 const a=g.annotation,def=a?.definition||g.planar?.vertices||g.conic?.definition||g.path?.definition||g.points,kind=a?.kind||g.type;
 const conic=g.conic||null;if(conic&&/CIRCLE|ARC|ELLIPSE/.test(kind))return {t:'GUIDE '+kind,p:[g.points[0],g.points[Math.floor(g.points.length/2)],g.points.at(-1)].map(xyz),n:[g.points.length]};
 return {t:'GUIDE '+kind,flip:FLIP.has(kind),loop:Boolean(g.planar?.closed),p:def.map(xyz),...(a?{s:a.text||'',n:[a.height||0]}:{})};
}
function solidState(c){
 const g=c.geometry;return {t:'SOLID '+(g.kind||c.type),s:[c.attributes?.MATERIAL].filter(Boolean).join(),p:[xyz(g.origin)].filter(Boolean),n:[g.lengthMm,g.thicknessMm,g.heightMm].filter(Number.isFinite),o:(g.openings||[]).map(o=>[o.kind,o.alongMm,o.widthMm,o.heightMm,o.sillMm].join(' ')),...(g.outline?{ring:g.outline.map(q=>Array.isArray(q)?[...q]:[q.x,q.y])}:{})};
}
export function modelState({parts,model}){
 const guides=new Map((model.guides||[]).map(g=>[g.id,g])),list=[];let pipeMm=0;
 for(const c of parts){
  const g=c.geometry||{},a=c.attributes||{};
  if(c.type==='GUIDE'){if(guides.has(c.id))list.push(guideState(guides.get(c.id)));continue;}
  if(g.kind&&['WALL','SLAB','EXTRUSION','OBJECT'].includes(g.kind)){list.push(solidState(c));continue;}
  const ends=[xyz(g.ep1),xyz(g.ep2)].filter(Boolean),middle=xyz(g.bp)||(ends.length?c.type==='ELBOW'?xyz(g.cp):null:xyz(g.origin));
  if(c.type==='PIPE'&&ends.length===2)pipeMm+=Math.hypot(...ends[0].map((v,i)=>v-ends[1][i]));
  list.push({t:c.type,s:[a['STEEL-SECTION']||a.SUBTYPE||a['VALVE-TYPE']||a.TYPE||(c.type==='SUPPORT'?a['SUPPORT-TYPE']||a['SUPPORT-KIND']:'')||'',digits(a.SIZE),digits(a.BRANCH_SIZE||a['BRANCH-SIZE']),digits(a.SCHEDULE),digits(a.RATING)].join('/').toUpperCase(),flip:FLIP.has(c.type),p:middle?[...ends,middle]:ends,ends:ends.length});
 }
 return {list,parts,model,pipeMm,links:model.connections?.length||0,count:t=>list.filter(x=>x.t===t).length,of:t=>list.filter(x=>x.t===t)};
}
const near=(a,b,tol)=>a.length===b.length&&a.every((p,i)=>Math.hypot(...p.map((v,k)=>v-(b[i][k]??0)))<=tol),around=l=>l.map((_,i)=>[...l.slice(i),...l.slice(0,i)]);
function alike(w,g,tol){
 if(w.t!==g.t||w.s!==undefined&&w.s!==g.s)return false;if(w.n&&g.n&&!(w.n.length===g.n.length&&w.n.every((v,i)=>Math.abs(v-g.n[i])<=tol)))return false;if(w.o&&JSON.stringify(w.o)!==JSON.stringify(g.o)&&tol<1)return false;if(w.o&&w.o.length!==(g.o||[]).length)return false;
 if(w.ring&&!(g.ring&&w.ring.length===g.ring.length&&[...around(w.ring),...around([...w.ring].reverse())].some(r=>near(r,g.ring,tol))))return false;if(!w.p)return true;
 if(w.loop)return [...around(w.p),...around([...w.p].reverse())].some(p=>near(p,g.p,tol));
 const k=w.ends??w.p.length,back=[...w.p.slice(0,k).reverse(),...w.p.slice(k)];return near(w.p,g.p,tol)||(w.flip||g.flip)&&near(back,g.p,tol);
}
const brief=l=>l.map(x=>x.t+(x.s?' '+x.s:'')+' '+(x.p||[]).map(p=>p.map(v=>Math.round(v*10)/10).join(',')).join(' ')+(x.n?.length?' ['+x.n.map(v=>Math.round(v*10)/10)+']':'')).join('; ')||'nothing';
export function compare(want,got,tol,what){
 const left=[...got],missing=[];for(const w of want){const i=left.findIndex(g=>alike(w,g,tol));if(i<0)missing.push(w);else left.splice(i,1);}
 if(missing.length||left.length)throw Error(what+': '+(missing.length?'missing '+brief(missing):'')+(missing.length&&left.length?' | ':'')+(left.length?'there is '+brief(left):''));
}
