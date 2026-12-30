// What a tool says about its own step while a macro is recorded, in the words of the macro language. A tool calls `step`
// just before it changes something and ends it afterwards; without a recording this does nothing.
let listener=null,step0=null;
export const recording=()=>Boolean(listener);
export const listen=f=>{listener=f;step0=null;return ()=>{if(listener===f)listener=null;step0=null;};};
/** `line` is a macro line, or a function that makes it; `ids` are the parts it works on, as they are now. Returns the end of the step. */
export function step(line,ids=[]){
 if(!listener)return ()=>{};let mine=null;
 try{mine=step0={lines:listener.prepare(typeof line==='function'?line():line,ids),used:false};}catch{mine=step0=null;}
 return ()=>{if(step0===mine)step0=null;};
}
export const openStep=()=>step0;
/** Runs a change under its step. */
export async function during(line,ids,run){const end=step(line,ids);try{return await run();}finally{end();}}
