import test from 'node:test';
import assert from 'node:assert/strict';
import {createDeferredAttachmentEditor} from '../js/ui/engineering-attachment-lazy.js';

class Node {
 constructor(tag){this.tag=tag;this.children=[];this.parent=null;this.connected=false;}
 get isConnected(){return this.connected||!!this.parent?.isConnected;}
 append(node){node.remove();this.children.push(node);node.parent=this;}
 remove(){if(this.parent){this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}}
 replaceChildren(...nodes){for(const node of [...this.children])node.remove();for(const node of nodes)this.append(node);}
}
const root=()=>{const n=new Node('root');n.connected=true;return n;};
const component={id:'shell'},engine={executePrepared(){}};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('cold detached owner is retired; warm ownership handoff is synchronous, single and intent-preserving',async()=>{
 let resolveImport,imports=0,mounts=0,disposals=0;
 const pending=new Promise(resolve=>{resolveImport=resolve;});
 const render=createDeferredAttachmentEditor(()=>{imports++;return pending;},tag=>new Node(tag));
 const first=root(),second=root(),third=root();
 const retire=render(first,component,engine,{initialIntent:{station:25}});
 assert.deepEqual(retire.captureIntent(),{station:25});
 retire();assert.equal(first.children.length,0);
 const live=render(second,component,engine);assert.equal(mounts,0);
 resolveImport((host,c,e,options)=>{
  mounts++;const node=new Node('editor');host.append(node);
  const dispose=()=>{disposals++;node.remove();};
  dispose.captureIntent=()=>options.isCurrent()?{station:40}:null;
  return dispose;
 });
 await tick();
 assert.equal(imports,1);assert.equal(mounts,1);assert.deepEqual(live.captureIntent(),{station:40});
 live();assert.equal(disposals,1);assert.equal(second.children.length,0);
 // A warm handoff has no microtask gap, and a detached build still mounts before insertion.
 const detached=new Node('panel'),warm=render(detached,component,engine);
 assert.equal(mounts,2);assert.equal(warm.captureIntent(),null);
 third.append(detached);assert.deepEqual(warm.captureIntent(),{station:40});
 warm();warm();assert.equal(disposals,2);assert.equal(detached.children.length,0);
});

test('a cold owner superseded before import resolution cannot mount; rejected import may be retried',async()=>{
 let allow=false,loads=0,mounts=0,accepted=true;
 const render=createDeferredAttachmentEditor(async()=>{loads++;if(!allow)throw Error('network');return host=>{mounts++;host.append(new Node('editor'));};},tag=>new Node(tag));
 const r=root(),first=render(r,component,engine,{onResult:result=>assert.match(result.message,/network/)});
 await tick();assert.equal(loads,1);assert.equal(mounts,0);assert.match(r.children[0].children[0].textContent,/unavailable/);first();
 allow=true;const stale=render(r,component,engine,{isCurrent:()=>accepted});accepted=false;
 await tick();assert.equal(mounts,0);stale();
 const current=render(r,component,engine);assert.equal(loads,2);assert.equal(mounts,1);current();
});
