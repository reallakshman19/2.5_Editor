/** How the panel, the boxes, forms and menus look, by measuring: letters that can be read against what is behind them, nothing cut off,
 *  one family of letters, columns that line up, boxes inside the window and off each other. Both themes. */
const ROOTS='.prop-grid,.property-panel-rest,.cursor-input,.gesture-ring,dialog[open],.macro-bar,#macro-help,.cad-context-menu,.designer-context-menu[role=menu],[role=menu],.edit-strip,.edit-bar,.edit-box,.change-panel,.hud-overlay';
const measure=ROOTS=>{
 const out=[],seen=e=>e.checkVisibility({visibilityProperty:true,opacityProperty:true}),rgb=c=>{const v=(c.match(/[\d.]+/g)||[]).map(Number);return /^color\(srgb/.test(c)?[v[0]*255,v[1]*255,v[2]*255,v[3]??1]:[v[0],v[1],v[2],v[3]??1];},light=([r,g,b])=>[r,g,b].map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4;}).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
 // The colour behind an element, with everything that shines through.
 const behind=e=>{const layers=[];for(;e;e=e.parentElement){const c=rgb(getComputedStyle(e).backgroundColor);if(c[3]>0)layers.push(c);if(c[3]>=.99)break;}let v=[15,20,35];for(const [r,g,b,a] of layers.reverse())v=[r*a+v[0]*(1-a),g*a+v[1]*(1-a),b*a+v[2]*(1-a)];return v;},ratio=(a,b)=>{const x=light(a),y=light(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
 const pen=document.createElement('canvas').getContext('2d'),wide=(text,c)=>{pen.font=c.fontStyle+' '+c.fontWeight+' '+c.fontSize+' '+c.fontFamily;return pen.measureText(text).width;};
 const roots=[...document.querySelectorAll(ROOTS)].filter(e=>seen(e)&&(e.offsetWidth>0||e.matches('.gesture-ring'))).filter((e,i,all)=>!all.some(o=>o!==e&&o.contains(e))),name=e=>e.id||[...e.classList].join('.')||e.getAttribute('aria-label')||e.localName;
 for(const root of roots){
  const at=name(root),say=t=>out.push(at+': '+t),fonts=new Map(),box=root.getBoundingClientRect();if(box.width&&!root.matches('.prop-grid,.property-panel-rest')&&(box.left<-1||box.top<-1||box.right>innerWidth+1||box.bottom>innerHeight+1))say('leaves the window');
  for(const e of root.querySelectorAll('*')){
   if(!seen(e)||e.closest('svg')&&e.localName!=='svg'||e.localName==='option')continue;const r=e.getBoundingClientRect(),c=getComputedStyle(e);if(!r.width||!r.height)continue;
   const field=e.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),select,textarea'),own=[...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.data.trim()).join(' ').trim(),shown=field?(e.localName==='select'?e.selectedOptions[0]?.textContent||'':e.value||e.placeholder||''):own,label=e.closest('[data-key]')?.dataset.key||e.getAttribute('aria-label')||e.id||shown.slice(0,24)||e.className||e.localName;
   if(field&&!shown)say('an empty field without a sign: '+label);if(!shown)continue;
   const color=rgb(field&&!e.value&&e.placeholder?getComputedStyle(e,'::placeholder').color:c.color),k=ratio(color,behind(e)),faint=(()=>{let o=1;for(let x=e;x&&x!==root.parentElement;x=x.parentElement)o*=Number(getComputedStyle(x).opacity);return o;})();
   if((k<4.5||faint<.75)&&!e.disabled&&!e.closest('[aria-disabled=true]'))say('hard to read '+k.toFixed(1)+(faint<1?' at '+faint:'')+': '+label);
   if(/^\W$/.test(shown))continue;const font=c.fontFamily.split(',')[0].replace(/["']/g,''),size=parseFloat(c.fontSize);(fonts.get(font)||fonts.set(font,[]).get(font)).push(label+' '+size);if(size<10.5)say('small letters '+size+': '+label);
   if(e.localName==='select'&&wide(shown,c)>e.clientWidth-parseFloat(c.paddingLeft)-(c.appearance==='none'?0:16))say('cut off: '+label+' "'+shown+'"');else if(e.localName==='input'&&wide(shown,c)>e.clientWidth-parseFloat(c.paddingLeft)-parseFloat(c.paddingRight)+1)say('cut off: '+label+' "'+shown+'"');else if(!field&&c.display!=='inline'&&(e.scrollWidth>e.clientWidth+2&&c.overflowX!=='auto'&&c.overflowX!=='scroll'))say('cut off: '+label);
   if(!field&&root.scrollHeight<=root.clientHeight+2&&box.width&&!root.matches('.gesture-ring')&&!e.closest('table')&&(r.right>box.right+1||r.left<box.left-1))say('sticks out: '+label);
  }
  if(fonts.size>1)say('letters of '+[...fonts].map(([f,l])=>f+' ('+l.length+', like '+l[0]+')').join(' and '));
  const rows=[...root.querySelectorAll('.prop-row')].filter(seen),x=new Map();for(const row of rows){const v=row.querySelector('.prop-value>:is(input,output,select)');if(!v||row.querySelector('.prop-dot:not([hidden])'))continue;const l=Math.round(v.getBoundingClientRect().left+parseFloat(getComputedStyle(v).paddingLeft)+parseFloat(getComputedStyle(v).borderLeftWidth)+(v.localName==='select'?4:0));x.set(l,[...(x.get(l)||[]),row.dataset.key]);const h=row.querySelector('.prop-name').getBoundingClientRect().height;if(h>55)say('a name of four lines: '+row.dataset.key);}
  if(rows.length&&Math.max(...x.keys())-Math.min(...x.keys())>2)say('values do not line up: '+[...x].map(([l,k])=>l+' '+k.length+' like '+k[0]).join(', '));
  if(root.matches('.gesture-ring')){const list=[...root.querySelectorAll('span')].map(s=>[s.textContent,s.getBoundingClientRect(),s]);list.forEach(([a,p,s],i)=>{if(p.left<0||p.top<0||p.right>innerWidth||p.bottom>innerHeight)say(a+' leaves the window');if(s.scrollWidth>s.clientWidth+1)say('cut off: '+a);for(const [b,q] of list.slice(i+1))if(p.left<q.right&&q.left<p.right&&p.top<q.bottom&&q.top<p.bottom)say(a+' lies on '+b);});}
 }
 for(let i=0;i<roots.length;i++)for(let k=i+1;k<roots.length;k++){const a=roots[i].getBoundingClientRect(),b=roots[k].getBoundingClientRect();if(roots[i].matches('dialog,[role=menu],#macro-help,.cad-context-menu')||roots[k].matches('dialog,[role=menu],#macro-help,.cad-context-menu')||!a.width||!b.width)continue;if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>2&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2)out.push(name(roots[i])+' lies on '+name(roots[k]));}
 return {seen:roots.map(name),bad:[...new Set(out)]};};
export async function look(page){
 const themed=async theme=>{await page.evaluate(v=>{document.documentElement.dataset.theme=v;},theme);await page.waitForTimeout(220);return page.evaluate(measure,ROOTS);};
 const now=await page.evaluate(()=>document.documentElement.dataset.theme),dark=await themed('dark'),light=await themed('light');await themed(now);
 const both=dark.bad.filter(x=>light.bad.includes(x));return {seen:dark.seen,bad:[...both,...dark.bad.filter(x=>!both.includes(x)).map(x=>'dark, '+x),...light.bad.filter(x=>!both.includes(x)).map(x=>'light, '+x)]};
}
