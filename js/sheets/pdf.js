// Writes a PDF with one page for each sheet: lines, areas and texts as vectors, at the exact size of the paper. The unit of
// a page is the mm, so that a line of 40 mm is 40 long in the file too. Texts keep their letters and can be searched.
import {CAP,code1252} from '../../geometry/cad/text-width.js';
const n=v=>{const t=(Math.round(v*1e4)/1e4).toString();return t==='-0'?'0':t.includes('e')?'0':t;},POINTS=72/25.4,FONTS=['Helvetica','Helvetica-Bold','Helvetica-Oblique','Helvetica-BoldOblique'];
const bytesOf=text=>Uint8Array.from(text,c=>c.charCodeAt(0));
/** Packs a part of the file with what the browser and Node have. Without that it stays as it is. */
async function pack(bytes){
 if(typeof CompressionStream!=='function')return {bytes,packed:false};
 const out=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());return {bytes:out,packed:true};
}
/** One page as a target of paper.js. `picture(text, look)` gives letters that the font of the PDF lacks as black and white dots. */
function page(size,picture,images){
 const out=[],fonts=new Set();let color=null,width=null,dash='';
 const rgb=c=>[16,8,0].map(s=>n((c>>s&255)/255)).join(' '),ink=c=>{if(c!==color){color=c;out.push(rgb(c)+' RG '+rgb(c)+' rg');}},path=(p,closed)=>{let t=n(p[0].x)+' '+n(p[0].y)+' m';for(let i=1;i<p.length;i++)t+=' '+n(p[i].x)+' '+n(p[i].y)+' l';return closed?t+' h':t;},again=()=>{color=width=null;dash='';};
 return {size,out,fonts,
  clip(r){out.push('q '+[r.x,r.y,r.w,r.h].map(n).join(' ')+' re W n');again();},unclip(){out.push('Q');again();},
  lines(paths,{w,c,dash:d}){ink(c);if(w!==width){width=w;out.push(n(w)+' w');}const key=d?'['+d.map(n).join(' ')+'] 0 d':'[] 0 d';if(key!==dash){dash=key;out.push(key);}for(let i=0;i<paths.length;i+=400)out.push(paths.slice(i,i+400).map(p=>path(p)).join('\n')+' S');},
  areas(polygons,c){ink(c);out.push(polygons.map(p=>path(p,true)).join('\n')+' f*');},
  text(text,{x,y,h,turn=0,wide=1,c,bold=false,italic=false,slant=0}){
   ink(c);const cos=Math.cos(turn),sin=Math.sin(turn),codes=[...text].map(code1252);
   if(codes.some(k=>k<0)&&picture){const im=picture(text,{bold,italic});if(im){const name='I'+images.length;images.push({name,...im,page:size});const s=h/CAP,w=im.width*s*wide,t=im.height*s,low=im.below*s;out.push(`q ${n(cos*w)} ${n(sin*w)} ${n(-sin*t)} ${n(cos*t)} ${n(x+sin*low)} ${n(y-cos*low)} cm /${name} Do Q`);return;}}
   const f=(bold?1:0)+(italic?2:0),k=slant?Math.tan(slant*Math.PI/180):0;fonts.add(f);
   const said=codes.map(v=>{const b=v<0?63:v;return b===40||b===41||b===92?'\\'+String.fromCharCode(b):b<32||b>126?'\\'+b.toString(8).padStart(3,'0'):String.fromCharCode(b);}).join('');
   out.push(`BT /F${f} ${n(h/CAP)} Tf ${wide!==1?n(wide*100)+' Tz ':''}${n(cos)} ${n(sin)} ${n(k*cos-sin)} ${n(k*sin+cos)} ${n(x)} ${n(y)} Tm (${said}) Tj${wide!==1?' 100 Tz':''} ET`);
  }};
}
/** Characters of a title or a name for the information of the file. */
const words=t=>'<FEFF'+[...String(t)].flatMap(c=>c.length===1?[c.charCodeAt(0)]:[c.charCodeAt(0),c.charCodeAt(1)]).map(v=>v.toString(16).padStart(4,'0').toUpperCase()).join('')+'>';
/**
 * `sheets` is [{w, h, name, draw(target)}]. Gives the bytes of the file. It asks to be printed at its own size, because
 * "fit to page" is what makes a drawing measure wrong.
 */
export async function writePdf(sheets,{title='Drawing',date=new Date(),picture=null}={}){
 const parts=[],starts=[];let at=0;const put=v=>{const b=typeof v==='string'?bytesOf(v):v;parts.push(b);at+=b.length;};
 const images=[],pages=sheets.map(s=>{const from=images.length,p=page({w:s.w,h:s.h},picture,images);s.draw(p);return {...p,images:images.slice(from),name:s.name};});
 const PAGE=3+FONTS.length,own=pages.length*2,first=PAGE+own,object=(id,head,body)=>{starts[id]=at;put(id+' 0 obj\n'+head+(body?'\nstream\n':'\n'));if(body){put(body);put('\nendstream\n');}put('endobj\n');};
 put('%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n');
 object(1,`<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None /DisplayDocTitle true >> /PageLabels << /Nums [${pages.map((p,i)=>`${i} << /P ${words(p.name||'Sheet')} >>`).join(' ')}] >> >>`);
 object(2,`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_,i)=>PAGE+i*2+' 0 R').join(' ')}] >>`);
 FONTS.forEach((f,i)=>object(3+i,`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`));
 for(const [i,p] of pages.entries()){
  const body=await pack(bytesOf(`${POINTS.toFixed(8)} 0 0 ${POINTS.toFixed(8)} 0 0 cm 1 J 1 j\n`+p.out.join('\n')));
  object(PAGE+i*2,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${(p.size.w*POINTS).toFixed(4)} ${(p.size.h*POINTS).toFixed(4)}] /Contents ${PAGE+i*2+1} 0 R /Resources << /Font << ${[...p.fonts].map(f=>`/F${f} ${3+f} 0 R`).join(' ')} >>${p.images.length?` /XObject << ${p.images.map(m=>`/${m.name} ${first+images.indexOf(m)} 0 R`).join(' ')} >>`:''} >> >>`);
  object(PAGE+i*2+1,`<< /Length ${body.bytes.length}${body.packed?' /Filter /FlateDecode':''} >>`,body.bytes);
 }
 for(const [i,m] of images.entries()){const body=await pack(m.dots);object(first+i,`<< /Type /XObject /Subtype /Image /ImageMask true /Width ${m.columns} /Height ${m.rows} /BitsPerComponent 1 /Length ${body.bytes.length}${body.packed?' /Filter /FlateDecode':''} >>`,body.bytes);}
 const info=first+images.length,z=v=>String(v).padStart(2,'0');object(info,`<< /Title ${words(title)} /Producer (3D Solid Plan) /CreationDate (D:${date.getUTCFullYear()}${z(date.getUTCMonth()+1)}${z(date.getUTCDate())}${z(date.getUTCHours())}${z(date.getUTCMinutes())}${z(date.getUTCSeconds())}Z) >>`);
 const table=at;put(`xref\n0 ${info+1}\n0000000000 65535 f \n`+Array.from({length:info},(_,i)=>String(starts[i+1]).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${info+1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${table}\n%%EOF\n`);
 const all=new Uint8Array(at);let to=0;for(const b of parts){all.set(b,to);to+=b.length;}return all;
}
