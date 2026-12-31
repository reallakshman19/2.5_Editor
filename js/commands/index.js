// Runs a command of js/commands/list.js in the mode that is open. The page hands in once how things are started
// (js/commands/page.js); the command line, Find, 3D Edit and the keys only name the command.
import {command} from './list.js';
export * from './list.js';
let page=null;
// The last command of each mode, for Repeat. Steps back, views and the helps of the page don't count.
const last={},SKIP=/^(undo|redo|fit|save|details|snap|ortho|grid|polar|cursor-values|gestures|macro-record|macro-list|repeat|select-all|delete)$/;
const note=(c,mode)=>{if(c&&mode&&c.runs[mode]&&!SKIP.test(c.id))last[mode]=c;};
export const commands={
 attach(adapters){page=adapters;return ()=>{if(page===adapters)page=null;};},
 /** 'draw', 'model', 'edit', or null while no page is attached or another tab is open. */
 mode:()=>page?.mode()??null,
 /** Runs a command, given by its row or its id. False when it could not start. */
 run(what,mode=page?.mode()){
  const c=typeof what==='string'?command(what):what,run=c?.runs[mode];if(!page||!run)return false;
  const at=run.indexOf(':'),kind=run.slice(0,at),arg=run.slice(at+1);const done=page[kind](arg,c,mode);if(done!==false)note(c,mode);return done;
 },
 /** The command that Repeat would start, or null. */
 last:(mode=page?.mode())=>last[mode]||null,
 repeat(){const c=last[page?.mode()];return c?this.run(c):false;},
 /** A tool that was started from its own button. */
 note:c=>note(c,page?.mode()),
 /** Is it offered now: its button is shown, and the workspace has the tool. */
 offered(c,mode=page?.mode()){const run=c.runs[mode];return Boolean(page&&run&&page.offered(run,mode));},
 /** Opens an empty drawing when 2D Draw has none. */
 startDrawing(){page?.startDrawing();},
 /** Ends the tool that is running. */
 cancel(){page?.cancel();},
};
