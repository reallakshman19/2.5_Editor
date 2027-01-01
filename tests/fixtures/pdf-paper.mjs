// Reads a PDF as a ruler would: the size of its pages and every line and text on them, in mm.
import {inflateSync} from 'node:zlib';
const latin=b=>Buffer.from(b).toString('latin1'),times=(a,b)=>[a[0]*b[0]+a[1]*b[2],a[0]*b[1]+a[1]*b[3],a[2]*b[0]+a[3]*b[2],a[2]*b[1]+a[3]*b[3],a[4]*b[0]+a[5]*b[2]+b[4],a[4]*b[1]+a[5]*b[3]+b[5]];
export function readPdf(bytes){
 const all=Buffer.from(bytes),text=latin(all),MM=25.4/72,from=Number(/startxref\n(\d+)/.exec(text)[1]),count=Number(/^xref\n0 (\d+)/.exec(text.slice(from))[1]),at=[...text.slice(from).matchAll(/^(\d{10}) \d{5} n/gm)].map(m=>Number(m[1]));
 const objects=at.map((start,i)=>{const head=`${i+1} 0 obj\n`;if(!text.startsWith(head,start))throw Error('Object '+(i+1)+' is not where the table says');const end=text.indexOf('endobj',start),body=text.slice(start+head.length,end),s=body.indexOf('\nstream\n');if(s<0)return {dict:body};
  const dict=body.slice(0,s),length=Number(/\/Length (\d+)/.exec(dict)[1]),raw=all.subarray(start+head.length+s+8,start+head.length+s+8+length);return {dict,data:/FlateDecode/.test(dict)?inflateSync(raw):raw};});
 if(objects.length!==count-1)throw Error('The table counts another number of objects');
 const pages=objects.filter(o=>/\/Type \/Page /.test(o.dict)).map(o=>{
  const [,,w,h]=/\/MediaBox \[([^\]]*)\]/.exec(o.dict)[1].split(' ').map(Number),lines=[],texts=[],areas=[],clips=[],stack=[];let m=[1,0,0,1,0,0],width=0,font=0,wide=100,path=[],rect=null;
  const p=(x,y)=>[(x*m[0]+y*m[2]+m[4])*MM,(x*m[1]+y*m[3]+m[5])*MM],ops=latin(objects[Number(/\/Contents (\d+)/.exec(o.dict)[1])-1].data).match(/\((?:\\.|[^\\)])*\)|\[[^\]]*\]|[^\s]+/g);let a=[];
  for(const t of ops){
   if(/^[-+.\d]/.test(t)&&!/[a-z*]/i.test(t)){a.push(Number(t));continue;}if(/^[([/]/.test(t)){a.push(t);continue;}
   if(t==='cm')m=times(a,m);else if(t==='q')stack.push([m,width]);else if(t==='Q')[m,width]=stack.pop();else if(t==='w')width=a[0];else if(t==='m')path.push([p(...a)]);else if(t==='l')path.at(-1).push(p(...a));else if(t==='h')path.at(-1).push(path.at(-1)[0]);
   else if(t==='re')rect=[p(a[0],a[1]),p(a[0]+a[2],a[1]+a[3])];else if(t==='W')clips.push(rect);else if(t==='n')path=[];else if(t==='S'){for(const q of path)lines.push({points:q,width:width*Math.hypot(m[0],m[1])*MM});path=[];}else if(t==='f*'){areas.push(...path);path=[];}
   else if(t==='Tf')font=a[1];else if(t==='Tz')wide=a[0];else if(t==='Tm')texts.at(-1)?.open?Object.assign(texts.at(-1),{at:p(a[4],a[5]),turn:Math.atan2(a[1],a[0])*180/Math.PI}):texts.push({open:true,at:p(a[4],a[5]),turn:Math.atan2(a[1],a[0])*180/Math.PI});
   else if(t==='Tj'){const q=texts.at(-1);q.open=false;q.cap=font*.718*Math.hypot(m[0],m[1])*MM;q.wide=wide/100;q.text=a[0].slice(1,-1).replace(/\\(\d{3})/g,(_,v)=>String.fromCharCode(parseInt(v,8))).replace(/\\(.)/g,'$1');}
   a=[];}
  return {w:w*MM,h:h*MM,lines,texts,areas,clips,images:(o.dict.match(/\/XObject/g)||[]).length};});
 return {pages,text,objects};
}
export const long=l=>l.points.reduce((n,p,i,all)=>i?n+Math.hypot(p[0]-all[i-1][0],p[1]-all[i-1][1]):0,0);
