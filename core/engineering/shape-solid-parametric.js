// Pure-JS closed solids for REVOLVE, TUBE, COIL and MESH_GRID shapes (millimetres, zero Three.js deps).
const MIN_MM=1,KEYS=['x','y','z'],FIN=n=>typeof n==='number'&&Number.isFinite(n);
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=v=>{const l=Math.hypot(v[0],v[1],v[2]);return l>1e-9?[v[0]/l,v[1]/l,v[2]/l]:[0,0,1];};
const anyPerp=d=>{const r=Math.abs(d[2])<.9?[0,0,1]:[1,0,0],u=norm(cross(r,d));return [u,norm(cross(d,u))];};
const toModel=(axes,l)=>[l[0]*axes.x.x+l[1]*axes.y.x+l[2]*axes.z.x,l[0]*axes.x.y+l[1]*axes.y.y+l[2]*axes.z.y,l[0]*axes.x.z+l[1]*axes.y.z+l[2]*axes.z.z];
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

function signedStats(pos,ix){
 let vol=0,area=0;const p=i=>[pos[i*3],pos[i*3+1],pos[i*3+2]];
 for(let k=0;k<ix.length;k+=3){
  const a=p(ix[k]),b=p(ix[k+1]),c=p(ix[k+2]),e1=sub(b,a),e2=sub(c,a),cr=cross(e1,e2);
  area+=Math.hypot(cr[0],cr[1],cr[2])*.5;vol+=dot(a,cross(b,c))/6;
 }
 if(vol<0){for(let k=0;k<ix.length;k+=3){const t=ix[k+1];ix[k+1]=ix[k+2];ix[k+2]=t;}vol=-vol;}
 return {volumeMm3:Math.max(vol,1e-3),areaMm2:area};
}

function finalize(g,axes,localPts,ix,basis,extra={}){
 const positions=new Float64Array(localPts.length),indices=new Uint32Array(ix),box=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
 for(let i=0;i<localPts.length;i+=3){
  const lx=localPts[i],ly=localPts[i+1],lz=localPts[i+2];
  box[0]=Math.min(box[0],lx);box[1]=Math.min(box[1],ly);box[2]=Math.min(box[2],lz);
  box[3]=Math.max(box[3],lx);box[4]=Math.max(box[4],ly);box[5]=Math.max(box[5],lz);
  const m=toModel(axes,[lx,ly,lz]);positions[i]=m[0];positions[i+1]=m[1];positions[i+2]=m[2];
 }
 const {volumeMm3,areaMm2}=signedStats(positions,indices);
 return {origin:g.origin,axes,positions,indices,box:{min:box.slice(0,3),max:box.slice(3)},volumeMm3,areaMm2,basis,...extra};
}

function catmullPts(pts,closed,segs){
 const out=[],n=pts.length,steps=Math.max(8,segs);
 const at=i=>closed?pts[((i%n)+n)%n]:pts[clamp(i,0,n-1)];
 const count=closed?n:n-1,per=Math.max(2,Math.ceil(steps/count));
 for(let seg=0;seg<count;seg++){
  const p0=at(seg-1),p1=at(seg),p2=at(seg+1),p3=at(seg+2),kEnd=seg===count-1&&!closed?per:per-1;
  for(let k=0;k<=kEnd;k++){
   const t=k/per,t2=t*t,t3=t2*t;
   out.push([0,1,2].map(d=>.5*((2*p1[d])+(-p0[d]+p2[d])*t+(2*p0[d]-5*p1[d]+4*p2[d]-p3[d])*t2+(-p0[d]+3*p1[d]-3*p2[d]+p3[d])*t3)));
  }
 }
 return out;
}

function filletPts(pts,bendR,closed){
 if(pts.length<=2||bendR<=0)return pts;
 const out=[],n=pts.length,steps=closed?n:n-1;
 let cursor=pts[0];out.push(cursor);
 for(let i=1;i<(closed?n+1:n-1);i++){
  const prev=pts[(i-1+n)%n],curr=pts[i%n],next=pts[(i+1)%n],vIn=sub(curr,prev),vOut=sub(next,curr),lIn=Math.hypot(...vIn),lOut=Math.hypot(...vOut);
  if(lIn<1e-6||lOut<1e-6)continue;
  const dIn=vIn.map(x=>x/lIn),dOut=vOut.map(x=>x/lOut),turn=Math.acos(clamp(dot(dIn,dOut),-0.9995,0.9995));
  if(turn<0.02||turn>Math.PI-0.02){out.push(curr);cursor=curr;continue;}
  const ht=Math.tan(turn*.5),sb=Math.min(bendR*ht,Math.min(lIn,lOut)*.45),eR=sb/Math.max(ht,1e-6);
  const tS=sub(curr,dIn.map(x=>x*sb)),planeN=norm(cross(dIn,dOut)),inward=norm(cross(planeN,dIn));
  const center=add(tS,inward.map(x=>x*eR)),uAx=norm(sub(tS,center));
  for(let k=0;k<=8;k++){const a=(k/8)*turn;out.push(add(center,add(uAx.map(x=>x*Math.cos(a)*eR),dIn.map(x=>x*Math.sin(a)*eR))));}
  cursor=out.at(-1);if(i===n-1&&closed)break;
 }
 if(!closed)out.push(pts.at(-1));
 return out;
}

function sweepTube(path,r,radialSegs,closed){
 const pos=[],ix=[],n=path.length,R=Math.max(6,radialSegs);
 let [u,v]=anyPerp(norm(sub(path[1],path[0])));let prevT=norm(sub(path[1],path[0]));
 for(let i=0;i<n;i++){
  const t=i===0&&!closed?norm(sub(path[1],path[0])):i===n-1&&!closed?norm(sub(path[n-1],path[n-2])):norm(sub(path[(i+1)%n],path[(i-1+n)%n]));
  const c=cross(prevT,t),cl=Math.hypot(...c);
  if(cl>1e-5){const ax=c.map(x=>x/cl),ang=Math.acos(clamp(dot(prevT,t),-1,1)),cs=Math.cos(ang),sn=Math.sin(ang);
   const rot=w=>{const k=dot(ax,w),cr=cross(ax,w);return [0,1,2].map(d=>w[d]*cs+cr[d]*sn+ax[d]*k*(1-cs));};u=norm(rot(u));v=norm(cross(t,u));}
  prevT=t;
  for(let j=0;j<R;j++){const a=(j/R)*Math.PI*2,ca=Math.cos(a)*r,sa=Math.sin(a)*r;pos.push(path[i][0]+u[0]*ca+v[0]*sa,path[i][1]+u[1]*ca+v[1]*sa,path[i][2]+u[2]*ca+v[2]*sa);}
 }
 const rings=closed?n:n-1;
 for(let i=0;i<rings;i++)for(let j=0;j<R;j++){const a=i*R+j,b=i*R+(j+1)%R,c=((i+1)%n)*R+(j+1)%R,d=((i+1)%n)*R+j;ix.push(a,c,b,a,d,c);}
 if(!closed){const s0=pos.length/3;pos.push(...path[0],...path[n-1]);for(let j=0;j<R;j++){ix.push(s0,(j+1)%R,j,s0+1,(n-1)*R+j,(n-1)*R+(j+1)%R);}}
 return {pos,ix};
}

function buildRevolve(g,axes){
 const prof=g.profile,segs=clamp(Math.round(g.segments??36),8,128),start=((g.phiStartDeg??0)*Math.PI)/180,phi=((clamp(g.phiLengthDeg??360,5,360))*Math.PI)/180,full=Math.abs(phi-Math.PI*2)<1e-4;
 const pos=[],ix=[],m=prof.length,cols=full?segs:segs+1;
 for(let i=0;i<cols;i++){const a=start+(phi*i)/segs,ca=Math.cos(a),sa=Math.sin(a);for(let j=0;j<m;j++){const r=Math.max(0,prof[j][0]),w=prof[j][1];pos.push(r*ca,r*sa,w);}}
 for(let i=0;i<(full?segs:segs);i++){const ni=(i+1)%cols;for(let j=0;j<m-1;j++){const a=i*m+j,b=ni*m+j,c=ni*m+j+1,d=i*m+j+1;ix.push(a,b,c,a,c,d);}}
 if(full){
  if(prof[0][0]>1e-4){const c0=pos.length/3;pos.push(0,0,prof[0][1]);for(let i=0;i<segs;i++)ix.push(c0,(i+1)%segs*m,i*m);}
  if(prof[m-1][0]>1e-4){const c1=pos.length/3;pos.push(0,0,prof[m-1][1]);for(let i=0;i<segs;i++)ix.push(c1,i*m+m-1,((i+1)%segs)*m+m-1);}
 }else if(m>=3){
  const avgR=prof.reduce((s,p)=>s+p[0],0)/m,avgW=prof.reduce((s,p)=>s+p[1],0)/m;
  const sC=pos.length/3;pos.push(avgR*Math.cos(start),avgR*Math.sin(start),avgW);
  const eC=pos.length/3;pos.push(avgR*Math.cos(start+phi),avgR*Math.sin(start+phi),avgW);
  for(let j=0;j<m;j++){const j2=(j+1)%m;ix.push(sC,j2,j,eC,(cols-1)*m+j,(cols-1)*m+j2);}
 }
 return finalize(g,axes,pos,ix,'Revolved profile');
}

export function parametricProblem(g){
 if(g.kind==='REVOLVE'){
  if(!Array.isArray(g.profile)||g.profile.length<2||!g.profile.every(p=>Array.isArray(p)&&p.length>=2&&FIN(p[0])&&p[0]>=0&&FIN(p[1])))return 'REVOLVE needs profile [[r,z],...] with r >= 0';
  if(g.phiLengthDeg!==undefined&&(!FIN(g.phiLengthDeg)||g.phiLengthDeg<5||g.phiLengthDeg>360))return 'REVOLVE phiLengthDeg must be 5..360';return '';
 }
 if(g.kind==='TUBE'){
  const pts=g.path??g.points;
  if(!Array.isArray(pts)||pts.length<2||!pts.every(p=>Array.isArray(p)&&p.length>=3&&p.slice(0,3).every(FIN)))return 'TUBE needs >= 2 3D points';
  if(!FIN(g.radiusMm)||g.radiusMm<MIN_MM)return 'TUBE radiusMm must be >= 1 mm';return '';
 }
 if(g.kind==='COIL'){
  for(const [k,w] of [['radiusMm','radius'],['heightMm','height'],['turns','turns']])if(!FIN(g[k])||g[k]<=0)return 'COIL needs positive '+w;return '';
 }
 if(g.kind==='MESH_GRID'){
  for(const [k,w] of [['widthMm','width'],['depthMm','depth'],['heightMm','height']])if(!FIN(g[k])||g[k]<MIN_MM)return 'MESH_GRID needs '+w+' >= 1 mm';return '';
 }
 return 'Unknown shape';
}

export function parametricSolid(c,axes){
 const g=c.geometry;
 if(g.kind==='REVOLVE')return buildRevolve(g,axes);
 if(g.kind==='TUBE'){
  const pts=g.path??g.points,r=g.radiusMm,mode=g.cornerMode||'fillet_elbow',bend=g.bendRadiusMm??r*1.5,segs=clamp(Math.round(g.tubularSegments??28),8,200);
  const path=mode==='catmull_rom'?catmullPts(pts,Boolean(g.closed),segs):filletPts(pts,bend,Boolean(g.closed));
  const {pos,ix}=sweepTube(path,r,g.radialSegments??14,Boolean(g.closed));
  return finalize(g,axes,pos,ix,'Swept tube');
 }
 if(g.kind==='COIL'){
  const steps=clamp(Math.round((g.turns||5)*14),24,240),wr=g.wireRadiusMm??Math.max(4,g.radiusMm*.16),path=[];
  for(let i=0;i<=steps;i++){const t=i/steps,a=t*Math.PI*2*g.turns;path.push([g.radiusMm*Math.cos(a),g.radiusMm*Math.sin(a),t*g.heightMm]);}
  const {pos,ix}=sweepTube(path,wr,10,false);
  return finalize(g,axes,pos,ix,'Helical coil');
 }
 if(g.kind==='MESH_GRID'){
  const hx=g.widthMm*.5,hy=g.depthMm*.5,hz=g.heightMm,p=[];
  for(let i=0;i<8;i++)p.push(i&1?hx:-hx,i&2?hy:-hy,i&4?hz:0);
  const ix=[0,2,3,0,3,1,4,5,7,4,7,6,0,1,5,0,5,4,2,6,7,2,7,3,0,4,6,0,6,2,1,3,7,1,7,5];
  return finalize(g,axes,p,ix,'Demister mesh grid',{isMeshGrid:true});
 }
 return null;
}

export function parametricCorners(g,axes,localToModel){
 const b=parametricSolid({type:'SHAPE',geometry:g},axes)?.box;if(!b)return null;
 const {min,max}=b,out=[];for(let i=0;i<8;i++)out.push(localToModel(g,axes,[i&1?max[0]:min[0],i&2?max[1]:min[1],i&4?max[2]:min[2]]));
 return out;
}
