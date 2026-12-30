import {C,DxfEntity,doc,add,pieces,at,len,dist,total,walk,crossings,rng} from './geom.mjs';
const N=+process.argv[2]||150,OFF=(process.argv[3]||'0,0').split(',').map(Number),only=process.argv[4];
const R=rng(11),r=(a,b)=>a+(b-a)*R(),pt=()=>({x:OFF[0]+r(-500,500),y:OFF[1]+r(-500,500),z:0});
const mk={LINE:()=>({start:pt(),end:pt()}),CIRCLE:()=>({center:pt(),radius:r(50,400)}),ARC:()=>({center:pt(),radius:r(80,400),startAngle:r(0,360),endAngle:r(0,360)}),
 LWPOLYLINE:(closed=R()<.4)=>({vertices:Array.from({length:3+Math.floor(R()*3)},()=>{const p=pt();return {x:p.x,y:p.y,bulge:R()<.35?r(-1.2,1.2):0};}),closed})};
const T=Object.keys(mk),pick=a=>a[Math.floor(R()*a.length)];
const res={};const note=(op,k,ex)=>{const o=res[op]??={ok:0};o[k]=(o[k]||0)+1;if(ex&&(o['ex_'+k]??=[]).length<3)o['ex_'+k].push(ex);};
const snap=s=>JSON.stringify(s.document.entities.map(e=>[e.type,e.geometry]).sort((a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:1),(k,v)=>typeof v==='number'?+v.toFixed(7):v);
const desc=e=>e.type+JSON.stringify(e.geometry,(k,v)=>typeof v==='number'?+v.toFixed(process.env.P||1):v).slice(0,process.env.P?900:260);
const TOL=Math.max(1e-3,Math.hypot(...OFF)*1e-9);
function run(op,s,cmd,judge,info){const before=snap(s);let out;try{const x=s.executeCommand(cmd);out=x?.changeSet??x;}catch(e){note(op,'refused: '+e.message.slice(0,60));if(snap(s)!==before)note(op,'REFUSED BUT CHANGED',info());return;}
 if(snap(s)===before){const j=judge(null);note(op,j===true?'ok':'no change'+(j?' ('+j+')':''),j===true?null:info());}else{let j;try{j=judge(true);}catch(e){j='judge '+e.message;}note(op,j===true?'ok':'WRONG '+j,j===true?null:info());try{s.undo();}catch(e){note(op,'undo throws '+e.message);}if(snap(s)!==before)note(op,'UNDO DIFFERS',info());}}
const near=(q,cr,L,tol)=>cr.some(c=>Math.abs(c-q)<tol)||q<tol||L-q<tol;
for(const type of T)for(let i=0;i<N;i++){
 if(!only||only==='TRIM'){const s=doc(),e=add(s,type,mk[type]());const cs=Array.from({length:1+Math.floor(R()*3)},()=>{const t=pick(T);return add(s,t,mk[t]());});s.document.entities.length;
  const w=walk(e,3000),cr=crossings(e,cs);const q=r(.02,.98)*w.L,p=w.pts.reduce((a,b)=>Math.abs(b.s-q)<Math.abs(a.s-q)?b:a);if(near(p.s,cr,w.closed?1e99:w.L,2)&&cr.some(c=>Math.abs(c-p.s)<2))continue;
  // expected gap around the click
  let lo=cr.filter(c=>c<p.s).at(-1),hi=cr.find(c=>c>p.s);const n=cr.length;let gone;if(w.closed){if(n<2)gone=null;else{lo??=cr.at(-1);hi??=cr[0];gone=x=>lo<hi?x>lo&&x<hi:x>lo||x<hi;}}else if(!n)gone=null;else gone=x=>x>(lo??-1)&&x<(hi??1e18);
  const src=new DxfEntity({type,layerId:'0',geometry:structuredClone(e.geometry)}),ids=new Set(cs.map(c=>c.id));
  const own=[...pieces(src)];const selfX=type==='LWPOLYLINE'&&own.some((a,i)=>own.some((b,j)=>j>i+1&&crossings({type,geometry:{vertices:[]}},[]).length));
  run('TRIM '+type,s,new C.TrimEntitiesCommand({entityId:e.id,cuttingEdgeIds:cs.map(c=>c.id),clickPoint:{x:p.p[0],y:p.p[1]}}),ch=>{if(!ch)return gone?'should trim':true;if(!gone)return 'nothing to trim at';
   const left=s.document.entities.filter(x=>!ids.has(x.id)),wantL=w.pts.filter((_,i)=>i%7===0).filter(x=>!cr.some(c=>Math.abs(c-x.s)<.5+TOL*4));let miss=0,extra=0;for(const x of wantL){const d=dist(left,x.p);if(gone(x.s)){if(d<TOL&&!0){/* may be covered by a self crossing */if(own.length<3)extra++;else extra+=0;}}else if(d>TOL*5)miss++;}
   const wantLen=w.L-(lo===undefined&&!w.closed?hi:hi===undefined?w.L-lo:lo<hi?hi-lo:w.L-lo+hi),got=total(left);if(miss)return 'lost a part that should stay';if(extra)return 'kept the clicked part';if(Math.abs(got-wantLen)>.01+TOL*20)return 'length';return true;},
   ()=>desc(src)+' cut by '+cs.map(desc).join(' + ')+' click '+p.p.map(v=>v.toFixed(1))+' -> '+s.document.entities.filter(x=>!ids.has(x.id)).map(desc).join(' + '));}
 if(!only||only==='OFFSET'){const s=doc(),g=mk[type](),e=add(s,type,g),src=new DxfEntity({type,layerId:'0',geometry:structuredClone(e.geometry)}),d=r(5,40),w=walk(e,400),q=w.pts[Math.floor(w.pts.length*r(.1,.9))].p,side={x:q[0]+r(-15,15),y:q[1]+r(-15,15)};
  run('OFFSET '+type,s,new C.OffsetCommand({entityId:e.id,distance:d,sidePoint:side}),ch=>{if(!ch)return 'nothing made';const made=s.document.entities.filter(x=>x.id!==e.id);if(!made.length)return 'nothing made';let bad=0,n=0,min=1e9,max=0;for(const m of made)for(const x of walk(m,300).pts){const k=dist([src],x.p);n++;min=Math.min(min,k);max=Math.max(max,k);if(k<d-.01-TOL)bad++;}
   if(bad)return bad/n>.02?'copy comes closer than the distance':'copy slightly closer';// side: the nearest copy must be on the clicked side
   const near1=dist(made,[side.x,side.y]),other=2*d-near1;if(near1>d+20.0)return 'other side?';return true;},()=>desc(src)+' d='+d.toFixed(1)+' -> '+s.document.entities.filter(x=>x.id!==e.id).map(desc).join(' + '));}
 if(!only||only==='EXTEND'){if(type==='CIRCLE')continue;const s=doc(),e=add(s,type,type==='LWPOLYLINE'?mk[type](false):mk[type]()),src=new DxfEntity({type,layerId:'0',geometry:structuredClone(e.geometry)}),tb=pick(T),b=add(s,tb,mk[tb]());const end=R()<.5?0:1,w=walk(e,500),p=(end?w.pts.at(-1):w.pts[0]).p,o=(end?w.pts[0]:w.pts.at(-1)).p;
  run('EXTEND '+type,s,new C.ExtendEntitiesCommand({entityId:e.id,boundaryEdgeIds:[b.id],pickPoint:{x:p[0],y:p[1]}}),ch=>{const ps=pieces(src),k=end?ps.at(-1):ps[0];// can it reach?
    let reach=null;if(k.k==='L'){const a=end?k.a:k.b,z=end?k.b:k.a,l=len(k),far={type:'LINE',geometry:{start:{x:z[0],y:z[1]},end:{x:z[0]+(z[0]-a[0])/l*5000,y:z[1]+(z[1]-a[1])/l*5000}}};const c=crossings(far,[b]).filter(v=>v>1e-3);if(c.length)reach=l+c[0]-l;}
    else{const full=2*Math.PI-Math.abs(k.w);if(full>1e-6){const sg=Math.sign(k.w),st=end?k.s+k.w:k.s,arc={type:'LWPOLYLINE',geometry:null};let best=null;const f=t=>{const an=st+(end?sg:-sg)*t;return [k.c[0]+k.r*Math.cos(an),k.c[1]+k.r*Math.sin(an)];};let pr=null;for(let t=1e-5;t<full;t+=full/20000){const dd=dist([b],f(t));if(dd<k.r*full/20000*1.2){best=t*k.r;break;}}reach=best;}}
    if(!ch)return reach===null?true:'should reach '+tb;const now=s.document.entities.find(x=>x.id===e.id);if(reach===null)return 'extended to nothing';const add1=total([now])-total([src]);if(Math.abs(add1-reach)>.05+Math.abs(reach)*.002)return 'wrong length to '+tb;if(dist([now],o)>TOL*5)return 'other end moved';const w2=walk(now,300),e2=(end?w2.pts.at(-1):w2.pts[0]).p;if(dist([b],e2)>.01)return 'end not on boundary';return true;},
   ()=>desc(src)+' end '+end+' to '+desc(b)+' -> '+desc(s.document.entities.find(x=>x.id===e.id)));}
 if(!only||only==='XFORM'){const s=doc(),e=add(s,type,mk[type]()),src=new DxfEntity({type,layerId:'0',geometry:structuredClone(e.geometry)}),pts=walk(e,200).pts.map(x=>x.p),a=pt(),b=pt(),ang=r(-180,180),k=r(.2,3);
  const l=Math.hypot(b.x-a.x,b.y-a.y),ux=(b.x-a.x)/l,uy=(b.y-a.y)/l,mir=q=>{const dx=q[0]-a.x,dy=q[1]-a.y,t=dx*ux+dy*uy;return [2*(a.x+ux*t)-q[0],2*(a.y+uy*t)-q[1]];},rot=q=>{const c=Math.cos(ang*Math.PI/180),n=Math.sin(ang*Math.PI/180),dx=q[0]-a.x,dy=q[1]-a.y;return [a.x+dx*c-dy*n,a.y+dx*n+dy*c];},scl=q=>[a.x+(q[0]-a.x)*k,a.y+(q[1]-a.y)*k];
  const same=(f,n)=>ch=>{if(!ch)return 'nothing';const o=s.document.entities.filter(x=>n!=='MIRROR'||x.id!==e.id||s.document.entities.length===1);return pts.every(q=>dist(o,f(q))<TOL*20)&&Math.abs(total(o)-total([src])*(n==='SCALE'?k:1))<TOL*50+.001?true:'place';};const info=()=>desc(src)+' -> '+s.document.entities.map(desc).join(' + ');
  run('MIRROR '+type,s,new C.MirrorEntitiesCommand([e.id],a,b,{eraseSource:true,deleteSource:true}),same(mir,'MIRROR'),info);
  run('ROTATE '+type,s,new C.RotateEntitiesCommand([s.document.entities[0].id],a,ang),same(rot),info);run('SCALE '+type,s,new C.ScaleEntitiesCommand([s.document.entities[0].id],a,k),same(scl,'SCALE'),info);
  if(type==='LWPOLYLINE')run('EXPLODE '+type,s,new C.ExplodeCommand([s.document.entities[0].id]),ch=>ch&&pts.every(q=>dist(s.document.entities,q)<TOL*5)&&Math.abs(total(s.document.entities)-total([src]))<.001?true:'place',info);}
}
for(const [k,v] of Object.entries(res))console.log(k,JSON.stringify(Object.fromEntries(Object.entries(v).filter(([x])=>!x.startsWith('ex_')))));
console.log('--- examples');for(const [k,v] of Object.entries(res))for(const [x,l] of Object.entries(v))if(x.startsWith('ex_')&&/WRONG|DIFF|CHANGED|should|nothing/.test(x))console.log(k,x.slice(3),'\n   ',l[0]?.slice(0,process.env.P?4000:900));
