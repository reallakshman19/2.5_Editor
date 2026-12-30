import {open,PIPE,library} from './lib.mjs';
const F=library.rows('FITTING'),f=(p)=>F.filter(p).map(r=>r.id+' weight '+r.weight+' status '+r.dataStatus).join('\n   ');
console.log('catalogue elbows:\n   '+f(r=>r.component==='ELBOW'&&['150','200'].includes(r.size)&&r.schedule==='40'&&r.subtype==='LR'&&r.endType==='BW'));
console.log('catalogue tees:\n   '+f(r=>r.component==='TEE'&&['150','200'].includes(r.size)&&['100','150',''].includes(r.branchSize)&&r.schedule==='40'&&r.endType==='BW'));
for(const how of ['AUTO_BEND','PLACE ELBOW']){const j=open();const o=await j.run('POLYLINE 0,0,0 6000,0,0 6000,3000,0'+PIPE('L-1',150),how==='AUTO_BEND'?how:'PLACE ELBOW 6000,0,0','PLACE TEE 2000,0,0 BRANCH=100 DIRECTION=0,1,0');console.log(o.slice(1));
const c=j.exp('mto').text.trim().split('\n').map(l=>l.slice(1,-1).split('","')),h=c[0];for(const r of c.slice(1))console.log('  ',r[0],r[1],'record',r[h.indexOf('Catalogue record')]||'-','dry mass',r[h.indexOf('Dry mass (kg)')]||'-','known',r[h.indexOf('Dry mass (kg) known items')],'warnings',r[h.indexOf('Warnings')]);}
