// How macro lines are written: numbers, points, names of parts by their place, and what every command takes.
const ok=p=>p&&[p.x,p.y].every(Number.isFinite),flat=p=>({x:Number(p.x)||0,y:Number(p.y)||0,z:Number(p.z)||0});
export const num=v=>String(Math.round(Number(v)*1000)/1000+0);
export const pt=(p,plan=false)=>[p.x,p.y,...(plan&&!(Math.abs(p.z||0)>5e-4)?[]:[p.z||0])].map(num).join(',');
/** The step from one point to the next: X1000 along an axis, otherwise @dx,dy,dz. */
export function stepText(a,b,plan=false){
 const d={x:b.x-a.x,y:b.y-a.y,z:(b.z||0)-(a.z||0)},on=['x','y','z'].filter(k=>Math.abs(d[k])>5e-4);
 return on.length===1?on[0].toUpperCase()+num(d[on[0]]):'@'+pt(d,plan);
}
export const path=(points,plan)=>'START='+pt(points[0],plan)+points.slice(1).map((p,i)=>' '+stepText(points[i],p,plan)).join('');
/** An option as it stands in a line; one with a space in it is quoted as a whole. */
export const opt=(key,value)=>value===undefined||value===null||value===''?'':/\s/.test(String(value))?' "'+key+'='+String(value).replaceAll('"',"'")+'"':' '+key+'='+value;
export const words=v=>'"'+String(v??'').replace(/[\r\n]+/g,' ').replaceAll('"',"'")+'"';
const middle=list=>{const p=list.filter(ok).map(flat);if(!p.length)return null;const m=k=>(Math.min(...p.map(q=>q[k]))+Math.max(...p.map(q=>q[k])))/2;return {x:m('x'),y:m('y'),z:m('z')};};
/** The place that names a part of the model or an object of the drawing. It moves with it. */
export function anchorOf(part){
 const g=part?.geometry||{};if(ok(g.ep1)&&ok(g.ep2))return middle([g.ep1,g.ep2]);if(ok(g.start)&&ok(g.end))return middle([g.start,g.end]);
 for(const k of ['center','insertionPoint','origin','cp','point'])if(ok(g[k]))return flat(g[k]);
 return middle([...(g.points||[]),...(g.vertices||[]),...(g.fitPoints?.length?g.fitPoints:g.controlPoints||[]),...Object.values(g.defPoints||{}),...(g.boundaries||[]).flatMap(b=>b.points||b.vertices||[]),...(g.nodes||[])]);
}
export const typeOf=part=>String(part?.type||'').toUpperCase().replace(/\s+/g,'-');
/** PICK with the kind and the place of every part, so that it also finds them in another drawing. */
export function pickLine(parts,plan=false){const rows=parts.map(p=>[typeOf(p),anchorOf(p)]);if(!rows.length||rows.some(([,a])=>!a))throw Error('A picked part has no place');return 'PICK '+rows.map(([t,a])=>t+' '+pt(a,plan)).join(' ');}
/** How far a place is from a part: from its middle, or for a pipe, a member or a line from its whole length, so that it is still found when a longer valve made it shorter. */
function reach(c,a,p){
 const g=c.geometry||{},[s,e]=ok(g.ep1)&&ok(g.ep2)?[flat(g.ep1),flat(g.ep2)]:ok(g.start)&&ok(g.end)?[flat(g.start),flat(g.end)]:[],z=p.z,far=Math.hypot(a.x-p.x,a.y-p.y,(a.z||0)-z);if(!s)return {off:far,far};
 const d={x:e.x-s.x,y:e.y-s.y,z:e.z-s.z},l=d.x*d.x+d.y*d.y+d.z*d.z,k=l?Math.max(0,Math.min(1,((p.x-s.x)*d.x+(p.y-s.y)*d.y+(z-s.z)*d.z)/l)):0;return {off:Math.hypot(s.x+d.x*k-p.x,s.y+d.y*k-p.y,s.z+d.z*k-z),far};
}
/** The parts that a PICK line means. Every one has to be there; nothing near is taken instead. */
export function findPicked(tokens,parts,{within=.5}={}){
 const out=[];for(let i=0;i<tokens.length;i+=2){
  const type=String(tokens[i]).toUpperCase(),at=String(tokens[i+1]||'').split(',').map(Number);if(at.length<2||!at.every(Number.isFinite))throw Error('Usage: PICK kind x,y,z – for example PICK VALVE 2000,0,0');
  const p={x:at[0],y:at[1],z:at[2]||0};let best=null,d=Infinity,m=Infinity;for(const c of parts){if(type!=='ANY'&&typeOf(c)!==type)continue;const a=anchorOf(c);if(!a||out.includes(c))continue;const {off,far}=reach(c,a,p),l=off<=within?0:off;if(l<d||l===d&&far<m){d=l;m=far;best=c;}}
  if(!best||d>within)throw Error('There is no '+type.toLowerCase()+' at '+tokens[i+1]+(best?'. The nearest one is '+num(d)+' away':''));out.push(best);
 }
 return out;
}

/** Move, copy, turn, stretch and delete of the bar beside the selection. */
export const partLine=i=>({move:()=>'MOVE_PART @'+pt(i.delta),copy:()=>'COPY_PART @'+pt(i.delta),stretch:()=>'STRETCH_PART @'+pt(i.delta)+' END='+i.end,rotate:()=>'ROTATE_PART '+num(i.angle)+(i.pivot?' PIVOT='+pt(i.pivot):'')+' AXIS='+String(i.axis).toUpperCase(),delete:()=>'DELETE_PART'})[i.kind]();
/** A change in the property panel: SET "Support tag" PS-101. A minus alone takes the value away. */
export function setLine(row,input){const called=row.name||row.label,name=/\s/.test(called)?words(called):called,v=input.clear||input.value===null?'-':input.text??input.value;return 'SET '+name+' '+(/^[^\s";]+$/.test(String(v))?v:words(v));}

/* ---- what the commands take, for the help while typing ---- */

/** name: [modes, usage, what it does]. d is 2D Draw, m is Smart 2D Model. Words in <> are to be filled in; KEY= are options. */
export const USAGE=Object.freeze({
 LINE:['dm','LINE <start> <next> SIZE= SCHEDULE= CLASS= PIPELINE=','Lines in a drawing, pipe in the model'],POLYLINE:['dm','POLYLINE START= <next> <next> SIZE= SCHEDULE= CLASS= PIPELINE=','One line through many points; C closes it in a drawing'],
 RECTANGLE:['dm','RECTANGLE <corner> <corner>','From corner to corner'],CIRCLE:['dm','CIRCLE <centre> R=','Centre and radius'],ARC:['dm','ARC <centre> <start> <end>','Centre, start and end'],POLYGON:['dm','POLYGON <centre> <corner> SIDES=','With equal sides'],ELLIPSE:['dm','ELLIPSE <centre> <long axis> <short axis> RATIO=','Centre and two axes'],SPLINE:['d','SPLINE <point> <point>','A smooth line'],
 PLACE:['m','PLACE VALVE|FLANGE|TEE|OLET|REDUCER|SUPPORT <point on the pipe> TYPE= ENDS= JOINT= BRANCH= DIRECTION= FLAT= SHOE= NAME= SEGMENT= STATION=','A fitting of the catalogue on a pipe'],
 AUTO_BEND:['dm','AUTO_BEND ROUTE=','Elbows at the corners'],AUTO_TEE:['dm','AUTO_TEE ROUTE=','Tees where pipes meet'],
 STEEL:['m','STEEL BEAM|COLUMN|BRACE|PROFILE <start> <end> SECTION= GRADE= HEIGHT= ROLL= POINT= PREFIX=','Members with a section of the catalogue'],TRAY:['m','TRAY <start> <end> SECTION= GRADE=','Cable tray'],
 WALL:['m','WALL <start> <end> HEIGHT= THICKNESS= MATERIAL= LEVEL=','Walls from point to point'],SLAB:['m','SLAB <corner> <corner> THICKNESS= MATERIAL= LEVEL=','A floor'],EXTRUDE:['m','EXTRUDE <corner> <corner> HEIGHT= MATERIAL= LEVEL=','An outline with a height'],REVOLVE:['m','REVOLVE <r,z> <r,z> ... ORIGIN= PHI= SEGMENTS= MATERIAL=','A revolved solid'],TUBE:['m','TUBE <x,y,z> <x,y,z> ... RADIUS= BEND= MODE= MATERIAL=','A swept tube or elbow'],COIL:['m','COIL <origin> RADIUS= WIRE= HEIGHT= TURNS= MATERIAL=','A helical spring'],MESH_GRID:['m','MESH_GRID <origin> WIDTH= DEPTH= HEIGHT= MATERIAL=','A demister mesh pad'],OPENING:['m','OPENING DOOR|WINDOW|OPENING WALL= ALONG= WIDTH= HEIGHT= SILL=','A door, window or hole'],MATERIAL:['m','MATERIAL <part> <name>','Gives a material'],
 PICK:['dm','PICK <kind> <place>','Picks parts by kind and place. The next command works on them'],SET:['dm','SET <property> <value>','Sets a property of the picked parts, as the panel names it'],
 CHANGE:['m','CHANGE <part> SIZE= SCHEDULE= CLASS= SPEC= TYPE= SECTION= GRADE= SCOPE= KEEP= ANSWER=','Another size, class or section, with what follows'],MATCH:['m','MATCH <part> FROM=','Copies the values of another part'],SWAP:['m','SWAP <part> TYPE=','Another type in the same place'],
 MOVE_PART:['m','MOVE_PART <part> <dx,dy,dz>','Moves the picked parts'],COPY_PART:['m','COPY_PART <part> <dx,dy,dz>','Copies them'],ROTATE_PART:['m','ROTATE_PART <part> <degrees> PIVOT= AXIS=','Turns them'],STRETCH_PART:['m','STRETCH_PART <part> <dx,dy,dz> END=','Moves one end'],DELETE_PART:['m','DELETE_PART <part> HEAL=','Deletes them'],
 GUIDE_EDIT:['m','GUIDE_EDIT <guide> MIRROR|SCALE|ARRAY|STRETCH|TRIM|EXTEND|BREAK|OFFSET|JOIN|FILLET|CHAMFER|EXPLODE PIVOT= ANGLE= FACTOR= DELTA= COUNT= END= POINT= DISTANCE= WITH= RADIUS=','Changes a guide'],
 MOVE:['d','MOVE <object> <dx,dy>','Moves objects'],COPY:['d','COPY <object> <dx,dy>','Copies them'],ROTATE:['d','ROTATE <object> <degrees> <centre>','Turns them'],SCALE:['d','SCALE <object> <factor> <base point>','By a factor'],MIRROR:['d','MIRROR <object> <point> <point>','About a line'],ARRAY:['d','ARRAY RECT|POLAR <rows> <columns> <row distance> <column distance>','In rows or around a point'],STRETCH:['d','STRETCH <object> <dx,dy> BOX=','Moves the points inside a box'],DELETE:['d','DELETE <object>','Deletes them'],
 TRIM:['d','TRIM <object> <edges> <point>','Cuts at another line'],EXTEND:['d','EXTEND <object> <edges> <point>','Up to another line'],OFFSET:['d','OFFSET <object> <side> D=','A copy at a distance'],FILLET:['d','FILLET <object> <object> R= PICK1= PICK2=','Rounds a corner'],CHAMFER:['d','CHAMFER <object> <object> D1= D2=','Cuts a corner'],BREAK:['d','BREAK <object> <point> <point>','Into two parts'],JOIN:['d','JOIN <object> <object>','Into one'],EXPLODE:['d','EXPLODE <object>','Into its parts'],MATCHPROP:['d','MATCHPROP <from> <to>','Copies layer and style'],
 VALVE:['d','VALVE <point> ROT= SIZE= RATING= TYPE=','A valve symbol'],FLANGE:['d','FLANGE <point> ROT= SIZE= RATING=','A flange symbol'],TEE:['d','TEE <point> ROT= SIZE=','A tee symbol'],SUPPORT:['d','SUPPORT <point> ROT=','A support symbol'],INSERT:['d','INSERT <block> <point> ROT= SCALE=','A block'],
 MTEXT:['dm','MTEXT <point> <text> HEIGHT=','A note'],LEADER:['dm','LEADER <tip> <landing> <text> HEIGHT=','A note with an arrow'],HATCH:['dm','HATCH <outline> PATTERN= ANGLE= SCALE=','Fills an outline'],DIM_LINEAR:['dm','DIM_LINEAR <first> <second> <place of the line> HEIGHT=','Along X or Y'],DIM_ALIGNED:['dm','DIM_ALIGNED <first> <second> <place of the line> HEIGHT=','Along the line'],DIM_RADIUS:['dm','DIM_RADIUS <curve> <place>','Of a circle or arc'],DIM_DIAMETER:['d','DIM_DIAMETER <curve> <place>','Across a circle or arc'],DIM_ANGULAR:['d','DIM_ANGULAR <line or corner> <line or point> <place>','The angle between two lines or at a corner'],DIM_ORDINATE:['d','DIM_ORDINATE <zero point> <point> <end of the line> AXIS=X|Y','X or Y from a zero point'],
 LAYER_NEW:['d','LAYER_NEW <name>','A new layer'],LAYER_USE:['d','LAYER_USE <name>','Makes a layer current'],
 LIST:['dm','LIST <type>','The parts and their names'],DIST:['dm','DIST <point> <point>','Distance'],AREA:['dm','AREA <point> <point> <point>','Area'],SELALL:['dm','SELALL','Picks everything'],SELECTLINE:['m','SELECTLINE <part>','Picks the whole line'],SELECTSIMILAR:['dm','SELECTSIMILAR <part>','Picks what is alike'],VALIDATE:['m','VALIDATE','Checks the model'],BOM:['dm','BOM','Counts and lengths'],EXPORTCSV:['dm','EXPORTCSV','The list as a file'],EXPORT_DXF:['d','EXPORT_DXF <file name>','The drawing as DXF'],FIT:['dm','FIT','Shows everything'],UNDO:['dm','UNDO','One step back'],REDO:['dm','REDO','Forward again'],REPEAT:['dm','REPEAT <how many> AS= FROM= STEP=','Runs the lines up to END_REPEAT again and again; [N*1000] counts with it'],END_REPEAT:['dm','END_REPEAT','Ends a repeat'],HELP:['dm','HELP <topic>','Help']});
const VALUES={DIRECTION:['UP','DOWN'],AXIS:['X','Y','Z'],KEEP:['CENTRE','TOP','BOTTOM'],SCOPE:['PARTS','LINE','PICKED','ALIKE'],HEAL:['NO'],JOINT:['ALONE'],END:['0','1']};
const rank=(w,q)=>w===q?0:w.startsWith(q)?1:w.includes(q)?2:9;
/**
 * What can be typed next. `text` is the line up to the cursor; `names` are all commands. Returns
 * {items:[{text,label,hint}], from, usage, at}: `from` is where the item goes, `at` the part of the usage that comes now.
 */
export function complete(text,{mode='m',names=[],values={}}={}){
 const start=text.search(/\S/);if(start<0)return {items:[],from:0,usage:'',at:-1};
 const first=/^\S+/.exec(text.slice(start))[0],head=first.toUpperCase(),rest=text.slice(start+first.length);
 if(!rest){
  const known=Object.entries(USAGE).filter(([,u])=>u[0].includes(mode)).map(([n,u])=>({text:n+' ',label:n,hint:u[2]})),more=names.filter(n=>!USAGE[n]&&n.length>2).map(n=>({text:n+' ',label:n,hint:''}));
  const items=[...known,...more].map((r,i)=>[rank(r.label,head),i,r]).filter(([s])=>s<9).sort((a,b)=>a[0]-b[0]||a[2].label.length-b[2].label.length||a[1]-b[1]).slice(0,8).map(r=>r[2]);return {items,from:start,usage:USAGE[head]?.[1]||'',at:0};
 }
 const usage=USAGE[head]?.[1]||'';if(!usage)return {items:[],from:text.length,usage:'',at:-1};
 const parts=usage.match(/<[^>]*>|\S+/g).slice(1),keys=parts.filter(p=>p.endsWith('=')),slots=parts.filter(p=>!p.endsWith('=')),done=(rest.match(/"[^"]*"|\S+/g)||[]),open=/\s$/.test(rest)?'':done.pop()||'',given=done.filter(t=>!/^\w+=/.test(t)).length,from=text.length-open.length,q=open.toUpperCase(),eq=open.indexOf('=');
 if(eq>0){const key=q.slice(0,eq),typed=q.slice(eq+1),list=(values[key]||VALUES[key]||[]).map(String).filter(v=>v.toUpperCase().includes(typed)).slice(0,10);return {items:list.map(v=>({text:key+'='+(/\s/.test(v)?v.replaceAll(' ','_'):v)+' ',label:v,hint:key.toLowerCase()})),from,usage,at:1+parts.indexOf(key+'=')};}
 const slot=slots[Math.min(given,slots.length-1)],used=new Set(done.map(t=>t.split('=')[0].toUpperCase()+'=')),items=[];
 if(slot?.includes('|')&&given<slots.length)items.push(...slot.split('|').filter(v=>v.startsWith(q)).map(v=>({text:v+' ',label:v,hint:''})));
 items.push(...keys.filter(k=>!used.has(k)&&k.startsWith(q)&&(q||given>=slots.length||!slot)).map(k=>({text:k,label:k,hint:'option'})));
 return {items:items.slice(0,10),from,usage,at:given<slots.length?1+parts.indexOf(slot):-1};
}

