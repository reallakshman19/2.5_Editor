// The recovery copy of a large drawing as pages of text. The browser stores a string in one go, while the same
// graph as objects holds the page for seconds. The packing is lossless: what comes back equals what went in.
const FORMAT='packed-checkpoint/v1',PAGE=8192;
export const PACK_FROM=20000;
const plain=v=>v===null||typeof v==='string'||typeof v==='boolean'||(typeof v==='number'&&Number.isFinite(v)&&!Object.is(v,-0));
// JSON has no undefined, NaN, infinities, minus zero or big integers. No slot of a graph holds an object, so an object marks one.
const mark=v=>{switch(typeof v){case 'undefined':return {};case 'number':return {n:Object.is(v,-0)?'-0':String(v)};case 'bigint':return {b:String(v)};default:throw Error('The recovery copy cannot hold a '+typeof v);}};
const isPlain=v=>plain(v)||(Array.isArray(v)&&v.every(isPlain));
const pack=v=>plain(v)?v:Array.isArray(v)?v.map(pack):mark(v);
const unpack=v=>Array.isArray(v)?v.map(unpack):v!==null&&typeof v==='object'?('n' in v?Number(v.n):'b' in v?BigInt(v.b):undefined):v;
export function* packCheckpointSteps(packet){
 const {nodes,...head}=packet,pages=[];let rows=[],weight=0,marked=false,raw=[],work=0;
 const flush=()=>{if(!rows.length)return;pages.push({text:JSON.stringify(rows),marked,raw});rows=[];weight=0;marked=false;raw=[];};
 for(let i=0;i<nodes.length;i++){
  if((work++&127)===0)yield {phase:'Packing the recovery copy',completed:i,total:nodes.length};
  const {kind,payload,frozen}=nodes[i];
  if(!Array.isArray(payload)){raw.push([rows.length,nodes[i]]);rows.push(0);weight++;continue;}
  let list=payload;if(!isPlain(payload)){marked=true;list=pack(payload);}
  rows.push(frozen?[kind,list,1]:[kind,list]);weight+=payload.length+1;
  if(weight>=PAGE){flush();yield {phase:'Packing the recovery copy',completed:i,total:nodes.length};}
 }
 flush();return {...head,packed:FORMAT,count:nodes.length,pages};
}
export function unpackCheckpoint(packet){
 if(!packet?.packed)return packet;
 if(packet.packed!==FORMAT||!Array.isArray(packet.pages))throw Error('Unknown format of the recovery copy');
 const {packed,count,pages,...head}=packet,nodes=[];
 for(const {text,marked,raw} of pages){
  const at=nodes.length;for(const row of JSON.parse(text))nodes.push(row===0?null:{kind:row[0],payload:marked?unpack(row[1]):row[1],frozen:row[2]===1});
  for(const [i,node] of raw)nodes[at+i]=node;
 }
 if(nodes.length!==count||nodes.includes(null))throw Error('The recovery copy is not complete');
 return {...head,nodes};
}
