// Which recovery copies hold work that was never saved to a file: {id:{kind,name,at,tab}} in this browser.
// The start of the page reads this list, so that a closed or crashed editor offers its work again.
const KEY='editor-open-work',LIMIT=20,page=()=>typeof document!=='undefined';
let tab=null;
const read=()=>{try{const v=JSON.parse(globalThis.localStorage.getItem(KEY)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}};
const write=marks=>{try{globalThis.localStorage.setItem(KEY,JSON.stringify(Object.fromEntries(Object.entries(marks).sort((a,b)=>b[1].at-a[1].at).slice(0,LIMIT))));}catch{/* No storage: File > Recover still lists the copies. */}};
/** A tab holds its lock while it lives, so that another tab does not offer what is still open here. */
function ownTab(){
 if(!tab){tab=globalThis.crypto?.randomUUID?.()||String(Math.random());void globalThis.navigator?.locks?.request?.(KEY+':'+tab,()=>new Promise(()=>{})).catch(()=>{});}
 return tab;
}
/** Work that is on a file, or that the user chose not to keep, is not offered again. File > Recover still lists it. */
export function settleRecovery(id){if(!id||!page())return;const marks=read();if(marks[id]){delete marks[id];write(marks);}}
export function noteRecovery(kind,id,name,unsaved){
 if(!id||!page())return;if(!unsaved)return settleRecovery(id);
 const marks=read();marks[id]={kind,name,at:Date.now(),tab:ownTab()};write(marks);
}
/** The newest unsaved drawing and the newest unsaved model that no open tab holds: [{id,kind,name,at}]. */
export async function openWork(){
 const rows=Object.entries(read()).map(([id,m])=>({id,...m})).filter(m=>m.tab!==tab&&(m.kind==='draw'||m.kind==='model')&&Number.isFinite(m.at));if(!rows.length)return [];
 const held=new Set((await globalThis.navigator?.locks?.query?.().catch(()=>null))?.held?.map(l=>l.name));
 const free=rows.filter(m=>!held.has(KEY+':'+m.tab)).sort((a,b)=>b.at-a.at);
 return ['draw','model'].map(kind=>free.find(m=>m.kind===kind)).filter(Boolean).sort((a,b)=>b.at-a.at);
}
export async function offerRecoveryAtStart(host){
 const work=await openWork();if(!work.length)return null;
 return (await import('../edit/index.js')).showRecoveryOffer(work,host);
}
