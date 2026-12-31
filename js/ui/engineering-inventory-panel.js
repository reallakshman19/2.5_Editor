import {EngineeringInventoryClient} from '../../runtime/engineering/inventory-client.js';
/** The MTO button. Its window is loaded when it is first opened; the list for other windows needs only the client. */
export function attachInventoryPanel(button,engine,scheduler,status,settings){
 if(!button)return ()=>{};
 const client=new EngineeringInventoryClient({scheduler,settings});let closed=false,view=null;
 const open=async()=>{
  try{const {inventoryDialog}=await import('./engineering-inventory-dialog.js');if(closed)return;view??=inventoryDialog({engine,client,status,settings});await view.open();}
  catch(e){status?.(e.message,'active');}
 };
 button.addEventListener('click',open);
 const dispose=()=>{closed=true;button.removeEventListener('click',open);view?.dispose();client.dispose();};
 dispose.report=(snapshot,options)=>client.report(snapshot,options);
 return dispose;
}
