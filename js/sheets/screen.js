// The same sheet on a canvas for the window, and letters that the fonts of a PDF lack as dots.
import {drawFrame,drawView} from './paper.js';
import {CAP} from '../../geometry/cad/text-width.js';
const css=c=>'#'+(c&0xffffff).toString(16).padStart(6,'0'),FONT='Arial, Helvetica, "Liberation Sans", sans-serif';
function target(g,px,H){
 const X=x=>x*px,Y=y=>(H-y)*px,trace=(p,closed)=>{g.moveTo(X(p[0].x),Y(p[0].y));for(let i=1;i<p.length;i++)g.lineTo(X(p[i].x),Y(p[i].y));if(closed)g.closePath();};g.lineCap=g.lineJoin='round';
 return {
  clip(r){g.save();g.beginPath();g.rect(X(r.x),Y(r.y+r.h),r.w*px,r.h*px);g.clip();},unclip(){g.restore();},
  lines(paths,{w,c,dash}){g.strokeStyle=css(c);g.lineWidth=Math.max(w*px,.7);g.setLineDash(dash&&dash.reduce((a,b)=>a+b,0)*px>3?dash.map(d=>d*px):[]);g.beginPath();for(const p of paths)trace(p);g.stroke();},
  areas(polygons,c){g.fillStyle=css(c);g.beginPath();for(const p of polygons)trace(p,true);g.fill('evenodd');},
  text(text,{x,y,h,turn=0,wide=1,c,bold,italic,slant=0}){
   g.fillStyle=css(c);const size=h/CAP*px;if(size<2.5){g.globalAlpha=.45;g.save();g.translate(X(x),Y(y));g.rotate(-turn);g.fillRect(0,-h*px*.8,text.length*h*.7*px*wide,h*px*.6);g.restore();g.globalAlpha=1;return;}
   g.save();g.translate(X(x),Y(y));g.rotate(-turn);g.transform(wide,0,-Math.tan(slant*Math.PI/180),1,0,0);g.font=`${italic?'italic ':''}${bold?'bold ':''}${size}px ${FONT}`;g.fillText(text,0,0);g.restore();}};
}
/** Paints a sheet of w x h mm. */
export function paintSheet(canvas,{picture,setup,sheet,w,h,px}){
 const wide=Math.max(1,Math.round(w*px)),high=Math.max(1,Math.round(h*px));if(canvas.width!==wide)canvas.width=wide;if(canvas.height!==high)canvas.height=high;
 const g=canvas.getContext('2d');g.setTransform(1,0,0,1,0,0);g.fillStyle='#fff';g.fillRect(0,0,wide,high);const t=target(g,px,h);for(const v of sheet.views)drawView(t,picture,v,{color:Boolean(sheet.color)});drawFrame(t,setup,sheet);
}
/** A text as black dots at about 1000 to the inch, with its size in parts of the font size. Null where there is no canvas. */
export function letterDots(text,{bold=false,italic=false}={}){
 if(typeof document==='undefined')return null;const EM=140,canvas=document.createElement('canvas'),g=canvas.getContext('2d',{willReadFrequently:true});if(!g)return null;
 const font=`${italic?'italic ':''}${bold?'bold ':''}${EM}px ${FONT}, "Noto Sans Arabic", "Noto Sans", sans-serif`;g.font=font;const wide=Math.min(16000,Math.ceil(g.measureText(text).width)+2),below=Math.ceil(EM*.35),high=Math.ceil(EM*1.1)+below;
 canvas.width=wide;canvas.height=high;g.font=font;g.fillStyle='#000';g.fillText(text,1,high-below);const px=g.getImageData(0,0,wide,high).data,row=wide+7>>3,dots=new Uint8Array(row*high).fill(255);
 for(let y=0;y<high;y++)for(let x=0;x<wide;x++)if(px[(y*wide+x)*4+3]>127)dots[y*row+(x>>3)]&=~(128>>(x&7));
 return {dots,columns:wide,rows:high,width:wide/EM,height:high/EM,below:below/EM};
}
