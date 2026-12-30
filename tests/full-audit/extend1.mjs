import {C,doc,add} from './geom.mjs';
for(const bul of [0.1,0])for(const [ox,oy] of [[0,0],[500000,3000000]]){const s=doc(),p=(x,y,bulge=0)=>({x:x+ox,y:y+oy,bulge});
const e=add(s,'LWPOLYLINE',{vertices:[p(478.1,222.9,bul),p(-212.8,-59.3),p(151.5,-377.4)],closed:false}),b=add(s,'CIRCLE',{center:{x:419.2+ox,y:-475.8+oy,z:0},radius:380.8});
s.executeCommand(new C.ExtendEntitiesCommand({entityId:e.id,boundaryEdgeIds:[b.id],pickPoint:{x:151.5+ox,y:-377.4+oy}}));const v=s.getEntity(e.id).geometry.vertices;const a=v[1],z=v[2];console.log(bul,ox,'end',(z.x-ox).toFixed(3),(z.y-oy).toFixed(3),'slope',((z.y-a.y)/(z.x-a.x)).toFixed(4),'was',((-377.4+59.3)/(151.5+212.8)).toFixed(4),'dist to centre',Math.hypot(z.x-ox-419.2,z.y-oy+475.8).toFixed(3));}
