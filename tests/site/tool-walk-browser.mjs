/**
 * Walks through Smart 2D Model as a new user meets it and writes down what is on the screen after every step: the words, and a
 * picture. It judges nothing by itself; somebody looks at what it writes.
 *   node tests/site/tool-walk-browser.mjs --site reports/site [--part 1/6] [--only pipe,misuse] [--shots folder] [--pictures-in-log]
 */
import {mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {openBrowser,openEditor,option,serve} from './harness.mjs';
import {Hand,open,project} from './hand.mjs';
import {look} from './look.mjs';
import {WALKS} from './tool-walk-steps.mjs';
const after=name=>{const i=process.argv.indexOf(name);return i<0?null:process.argv[i+1];},only=after('--only')?.split(',').filter(Boolean),[share,shares]=(after('--part')||'1/1').split('/').map(Number),shots=option('--shots','reports/tool-walk'),inLog=process.argv.includes('--pictures-in-log');
const site=await serve(option('--site','_site')),browser=await openBrowser();mkdirSync(shots,{recursive:true});
/** Everything that is written over or beside the drawing now, by where it stands. */
const words=()=>{
 const shown=e=>e.checkVisibility({visibilityProperty:true,opacityProperty:true}),text=e=>[...e.querySelectorAll('input:not([type=checkbox]):not([type=radio]),select,textarea')].filter(shown).reduce((t,f)=>t+' ['+(f.getAttribute('aria-label')||f.labels?.[0]?.innerText||f.placeholder||f.id||'?').trim().slice(0,40)+'='+(f.localName==='select'?f.selectedOptions[0]?.textContent:f.value||'('+(f.placeholder||'')+')')+']',e.innerText.replace(/\s+/g,' ').trim()).slice(0,900);
 const roots={strip:'.edit-strip',tip:'.edit-tip',cursor:'.cursor-input',box:'.edit-box',bar:'.edit-bar',change:'.change-panel',form:'.edit-to-model',panel:'.shared-engineering-edit-panel',hud:'.hud-overlay',status:'#hifi-status-text',viewer:'#hifi-viewer-status',command:'#hifi-cad-cmdbar',ring:'.gesture-ring',menu:'.cad-context-menu,.designer-context-menu[role=menu],[role=menu]:popover-open',dialog:'dialog[open]',side:'#hifi-inspector-shell:not(.collapsed) .prop-grid',macro:'.macro-bar',alert:'[role=alert]'},out={};
 for(const [k,s] of Object.entries(roots)){const t=[...document.querySelectorAll(s)].filter(shown).map(text).filter(Boolean).join(' || ');if(t)out[k]=t;}
 const active=document.querySelector('#hifi-left-palette .active');const h=window.__hudApi?.getState?.();out.tool=(active?.getAttribute('aria-label')||'-')+' / '+(h?.mode||'-');const f=document.activeElement;out.focus=f&&f!==document.body?f.id||f.getAttribute('aria-label')||f.localName:'';return out;};
const POINTER=()=>{const add=()=>{if(document.getElementById('walk-pointer')||!document.body)return;const d=document.createElement('div');d.id='walk-pointer';d.style.cssText='position:fixed;z-index:2147483647;pointer-events:none;width:0;height:0;left:-50px;top:0';d.popover='manual';d.innerHTML='<svg width="18" height="24" style="position:absolute;left:0;top:0"><path d="M1 1v17l4-4 3 7 3-1-3-7h6z" fill="#fff" stroke="#000" stroke-width="1.5"/></svg>';document.body.append(d);d.style.margin='0';d.style.padding='0';d.style.border='0';d.style.overflow='visible';d.style.background='none';};window.addEventListener('mousemove',e=>{add();const d=document.getElementById('walk-pointer');d.style.left=e.clientX+'px';d.style.top=e.clientY+'px';},true);};

class Walker extends Hand{
 begin(walk){this.walk=walk;this.log=[];this.pictures=[];this.last='';this.quiet=false;this.limit=walk.pictures??9;}
 async step(what,{picture=true,wait=350}={}){
  if(this.quiet)return;await this.page.waitForTimeout(wait);const said=await this.page.evaluate(words).catch(e=>({error:e.message})),row={what,said};this.log.push(row);
  if(!picture||this.pictures.length>=this.limit)return;const hand=on=>this.page.evaluate(v=>{const d=document.getElementById('walk-pointer');try{v?d?.showPopover():d?.hidePopover();}catch{}},on).catch(()=>{});
  // The drawn pointer is there only for the picture: an open popover would change what Escape does on the page.
  await hand(true);const b=await this.page.screenshot({type:'jpeg',quality:this.walk.quality||50}).catch(()=>null);await hand(false);if(!b)return;const id=createHash('sha1').update(b).digest('hex');if(id===this.last)return;this.last=id;
  const name=`${this.walk.id}-${String(this.pictures.length+1).padStart(2,'0')}`;this.pictures.push([name,b]);row.picture=name;
 }
 async still(run){const q=this.quiet;this.quiet=true;try{return await run();}finally{this.quiet=q;}}
 async click(x,y,o={}){if(!this.quiet&&!o.keys?.length){await super.move(x,y,o);await this.step(`mouse at ${x}, ${y}`);}await this.still(()=>super.click(x,y,o));await this.step(`click at ${x}, ${y}`);}
 async double(x,y,z=0){await this.still(()=>super.double(x,y,z));await this.step(`double click at ${x}, ${y}`);}
 async move(x,y,o={}){await this.still(()=>super.move(x,y,o));await this.step(`mouse to ${x}, ${y}`);}
 async drag(x,y,x2,y2,z=0){const a=await this.spot(x,y,z),b=await this.spot(x2,y2,z),m=this.page.mouse;await m.move(a.x,a.y,{steps:3});await m.down();await m.move((a.x+b.x)/2,(a.y+b.y)/2,{steps:6});await this.step('while dragging');await m.move(b.x,b.y,{steps:5});await m.up();await this.page.waitForTimeout(300);await this.settle();await this.step(`dragged from ${x}, ${y} to ${x2}, ${y2}`);}
 async type(text){await this.still(()=>super.type(text));await this.step('typed "'+text+'" and Enter');}
 async key(k){await this.still(()=>super.key(k));await this.step('key '+k);}
 async press(sel){await this.still(()=>super.press(sel));await this.step('pressed '+sel);}
 async tool(id,o){const n=id||this.toolId;await this.still(()=>super.tool(id,o));await this.step('tool '+n,{wait:900});}
 async set(l,v){await this.still(()=>super.set(l,v));await this.step('set '+l+' to '+v,{picture:false});}
 async put(l,v,h){await this.still(()=>super.put(l,v,h));await this.step('set '+l+' to '+v,{picture:false});}
 async fill(v,b){await this.still(()=>super.fill(v));await this.step('filled in the form');if(b){await this.still(()=>super.fill({},b));await this.step('pressed '+b);}}
 async change(v,b){await this.step('the change form');await this.still(()=>super.change(v,b));await this.step('changed '+JSON.stringify(v));}
 async bar(n){await this.still(()=>super.bar(n));await this.step('pressed '+n+' in the bar');}
 async right(x,y){const p=await this.at([x,y,0]);await this.page.mouse.move(p.x,p.y,{steps:3});await this.page.mouse.click(p.x,p.y,{button:'right'});await this.page.waitForTimeout(300);await this.step(`right click at ${x}, ${y}`);}
 async offered(){await this.step('what the right button offers');}
 async menu(n,x,y){await super.menu(n,x,y);await this.step('chose '+n);}
 async looks(name){const l=await look(this.page);this.log.push({what:'how '+name+' looks',bad:l.bad,seen:l.seen});}
}
const queue=WALKS.filter((w,i)=>(only?only.some(o=>w.id===o||w.id.startsWith(o+'-')):i%shares===share-1)),done=[];
if(only)for(let i=queue.length-1;i>=0;i--)if(i%shares!==share-1)queue.splice(i,1);
await Promise.all(Array.from({length:4},async()=>{while(queue.length){
 const w=queue.shift();let t=null,e=null,error='';
 try{
  e=await openEditor(browser,site.url,{width:w.width||1440,height:w.height||900,asNew:true,deviceScaleFactor:w.dpr||1});await e.page.addInitScript(POINTER);await e.page.evaluate(POINTER);e.page.setDefaultTimeout(9000);
  t=new Walker(e.page,{seed:3,shake:0});t.begin(w);t.toolId=w.tool;Object.assign(t,{errors:e.errors,context:e.context});
  if(!w.empty){await open(t,project({setup:w.setup},'walk'));await t.still(async()=>{await e.page.locator('#hifi-btn-piping').click();await e.page.waitForFunction(()=>document.getElementById('hifi-shell').dataset.mode==='model');if(w.workspace)await t.workspace(w.workspace);await t.view(w.view||'plan');await t.fit();await t.wheel(120,...(w.centre||[3000,0]));for(let i=0;i<(w.wide||0);i++)await t.wheel(120,...(w.centre||[3000,0]));});}
  await w.run(t);
 }catch(x){error=String(x.message).split('\n').slice(0,3).join(' ').slice(0,500);if(t){t.limit=99;await t.step('STOPPED: '+error).catch(()=>{});}}
 done.push({id:w.id,error,errors:[...new Set(e?.errors||[])],log:t?.log||[],pictures:t?.pictures||[]});await e?.context.close().catch(()=>{});
}}));
await browser.close();site.close();done.sort((a,b)=>a.id<b.id?-1:1);
for(const d of done){
 console.log('WALK '+d.id+(d.error?' STOPPED '+d.error:' done')+(d.errors.length?' PAGE-ERRORS '+d.errors.join(' | ').slice(0,600):''));for(const r of d.log)console.log('STEP '+JSON.stringify({id:d.id,...r}));
 for(const [name,b] of d.pictures){writeFileSync(`${shots}/${name}.jpg`,b);if(inLog){const s=b.toString('base64');console.log('SHOT '+name+' '+s.length);for(let i=0;i<s.length;i+=8000)console.log('S:'+s.slice(i,i+8000));}}
}
console.log(done.length+' walks, '+done.filter(d=>d.error).length+' stopped');
