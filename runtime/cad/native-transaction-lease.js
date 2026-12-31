import {RUNTIME_SETTINGS} from '../../core/engineering/runtime-settings.js';
export const nativeTransactionWorker=()=>typeof Worker==='undefined'?null:new Worker(new URL('./document-worker.js',import.meta.url),{type:'module'});
const work=()=>import('./native-transaction-work.js');
/** A persistent exclusive worker writer across asynchronous transactions.
 * The UI retains only the last acknowledged native checkpoint and borrowed views.
 * A legacy synchronous action retires the remote writer before taking ownership.
 * An unacknowledged worker failure cannot replace the committed local checkpoint. */
export class NativeTransactionLease {
 constructor(workerFactory=nativeTransactionWorker){this.workerFactory=workerFactory;this.turn=0;this.owner=null;this.active=null;this.progress=null;this.openStallMs=()=>RUNTIME_SETTINGS.nativeCadOpenStallMs.initial;}
 get ownsSource(){return Boolean(this.owner&&!this.owner.client.transportError);}
 getStatus(){const p=this.progress,client=this.owner?.client;return {phase:p?.phase||'idle',elapsedMs:p?performance.now()-p.started:0,phaseMs:p?performance.now()-p.since:0,pendingRequests:[...(client?.pendingRequests?.values()||[])].map(x=>x.envelope.type),openWire:client?.transport?.openWire??null,ownsSource:this.ownsSource};}
 _markPhase(phase){const now=performance.now();this.progress={phase,started:this.progress?.started??now,since:now};}
 retire(){this.turn++;const owner=this.owner;this.owner=null;this.active=null;this.progress=null;owner?.client.dispose();}
 // The code did not come (the connection is gone): no worker, and the caller does the same work in the page.
 async _work(name,args){
  const {isCurrent=()=>true,onWarning}=args.at(-1)||{},turn=this.turn;let part;
  try{part=await work();}catch(error){onWarning?.('Native worker code unavailable; using the page: '+error.message);return null;}
  if(turn!==this.turn||!isCurrent())throw Object.assign(Error('Native transaction superseded; unacknowledged work discarded'),{code:'CAD_TRANSACTION_SUPERSEDED'});
  return part[name](this,...args);
 }
 save(authority,options,guard={}){return this._work('saveInWorker',[authority,options,guard]);}
 execute(authority,command,guard={}){return this._work('executeInWorker',[authority,command,guard]);}
}
