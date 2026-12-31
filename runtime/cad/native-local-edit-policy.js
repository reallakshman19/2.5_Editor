import {commandIds} from '../../core/commands/cad/transaction-state.js';
/** An edit runs on the drawing in the page and changes only what it names. The second worker takes the whole drawing
 * over and back for every edit, which pays only for an edit of a very great many objects. The setting
 * nativeCadLocalEditObjects says up to how many objects an edit stays here; 0 sends every edit to the worker. */
const leaves=c=>c.commands?c.commands.reduce((n,x)=>n+leaves(x),0):1;
export function editSize(authority,command,kind){
 const history=authority.commandHistory;
 if(kind==='execute')return Math.max(commandIds(command,authority.document).length,leaves(command));
 const last=(kind==='undo'?history.undoStack:history.redoStack).at(-1);
 return last?history._states.get(last)?.changeSet?.affectedEntityIds?.size??Infinity:0;
}
export function useLocalEdit({authority,command,kind,limit}){
 if(!Number.isSafeInteger(limit)||limit<=0||!authority.document?.tokenStream||authority.commandHistory._batch)return false;
 // A transaction with an identity of its own is told apart in the ledger of the worker path.
 if(kind==='execute'&&command.transactionId)return false;
 return editSize(authority,command,kind)<=limit;
}
/** A plain save of an ordinary drawing takes a moment here; handing the drawing to the worker takes longer. */
export const useLocalSave=({authority,options,limit})=>limit>0&&!options?.version&&!options?.format&&authority.document.entities.length<=2*limit;
