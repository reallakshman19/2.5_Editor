import {VIEWER_UI_IDS,byId} from './viewer-ui-contract.js';
import {VIEWER_UI_ACTIONS} from './viewer-ui-state.js';
const ENDS=' · Esc ends it',text=id=>byId(id)?.textContent||'';
/** Marks the tool that runs. In the model the status line names it until something better is said; in 2D Draw every tool has its own prompt there. */
export function showActiveTool(store,tool,status){
 const changed=(store?.getState()?.activeTool??null)!==(tool||null);if(changed)store?.dispatch({type:VIEWER_UI_ACTIONS.setActiveTool,tool:tool||null});
 if(byId('hifi-shell')?.dataset.mode==='draw')return;
 const said=text(VIEWER_UI_IDS.statusText),name=text(VIEWER_UI_IDS.activeToolPill).replace(/^Tool: /,'');
 if(tool&&name&&(changed||said==='Ready'||said.endsWith(ENDS)))status(name+ENDS,'active');else if(!tool&&said.endsWith(ENDS))status('Ready','idle');
}
