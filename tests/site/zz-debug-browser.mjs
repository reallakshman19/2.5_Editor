import {openBrowser,openEditor,openProject,serve} from './harness.mjs';import {lineAndFrame} from '../designer/files.mjs';import {Person} from '../designer/person.mjs';
const site=await serve('reports/site'),browser=await openBrowser({plain:true}),{file,routes}=await lineAndFrame();
const shot=async(p,name)=>{const t=(await p.screenshot({type:'jpeg',quality:45})).toString('base64');console.log('SHOT '+name+' '+t.length);for(let i=0;i<t.length;i+=4000)console.log('S:'+t.slice(i,i+4000));};
const {page}=await openEditor(browser,site.url);await openProject(page,file,routes);const me=new Person(page,{seed:11}),at=p=>me.at(p,false);
await page.keyboard.press('Escape');await page.locator('#hifi-btn-fit-main').click();await page.waitForTimeout(500);
const say=async w=>console.log('DEBUG',w,JSON.stringify({picked:(await me.picked()).slice(0,6),n:(await me.picked()).length,status:await me.status(),bar:await page.evaluate(()=>[...document.querySelectorAll('.selection-bar,[aria-label$=" selection"]')].map(e=>(e.getAttribute('aria-label')||e.className)+':'+e.checkVisibility()).join('|'))}));
for(const p of [[20000,4250,4500],[20000,5000,8000],[20000,4500,7000]]){const s=await at(p);console.log('at',p,s,await page.evaluate(s=>{const e=document.elementFromPoint(s.x,s.y);return e&&(e.id||e.className||e.tagName)+' in '+e.closest('[id]')?.id;},s));await me.key('Escape');await me.click(s);await page.waitForTimeout(1500);await say('click '+p);}
await shot(page,'after-click');
await me.key('Escape');await me.double(await at([3900,0,2500]));await page.waitForTimeout(1500);await say('double');
const a={x:(await at([24250,7500,8000])).x,y:(await at([0,7500,0])).y},b={x:(await at([-250,6700,8000])).x,y:(await at([0,6700,0])).y};console.log('drag',a,b,await page.evaluate(([a,b])=>[a,b].map(s=>{const e=document.elementFromPoint(s.x,s.y);return e&&(e.id||e.className||e.tagName)+' in '+e.closest('[id]')?.id;}),[a,b]));
await page.waitForTimeout(500);await me.drag(a,b,{keys:['Shift']});await page.waitForTimeout(1500);await say('shift drag');await shot(page,'after-drag');
await browser.close();site.close();
