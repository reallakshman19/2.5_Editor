// Reproducible snapshot of upstream runtime packs; no copied hand-authored catalogue.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {gateLayoutRows} from './pcd-gate-layout-source.mjs';
import {recoverFlangeFamily} from './pcd-flange-source-columns.mjs';
import {applyCatalogueCorrections,CORRECTIONS_VERSION} from './catalogue-corrections/apply.mjs';
import {readValveRows,VALVE_SOURCE} from './catalogue-additions/valves.mjs';
import {PCD_REVISION,PCD_REPOSITORY,PCD_FAMILIES} from '../data/catalogue/source-pin.js';
const source=resolve(process.argv[2]||'.pcd-upstream');
const target=resolve(process.argv[3]||'data/catalogue/snapshot');
const head=execFileSync('git',['-C',source,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(head!==PCD_REVISION)throw Error('PipeComponentData revision mismatch: '+head);
const {canonicalCatalogRows,catalogIdentityConflicts}=await import(pathToFileURL(join(source,'src/db/runtimeCatalog.js')).href);
const json=async p=>JSON.parse(await readFile(join(source,p),'utf8'));
const db=await json('pipetools/data/db-index.json');
const publicIndex=await json('data/indexes/component-search.index.json');
const publicIds=new Set(publicIndex.entries.map(e=>e.id));
const manifest={schema:'editor-pcd-snapshot/v1',repository:PCD_REPOSITORY,revision:head,families:[],publicEntries:publicIndex.entries.length,publicUnique:publicIds.size,publicDuplicateEntries:publicIndex.entries.length-publicIds.size};
const allIds=new Set();
await mkdir(target,{recursive:true});
const found=new Map(),read=p=>readFile(join(source,p),'utf8');
const added=await readValveRows();
for(const family of PCD_FAMILIES){
 const entry=db.families.find(x=>x.family===family);
 if(!entry)throw Error('Missing upstream family '+family);
 const packs=await Promise.all(entry.repositoryPaths.map(json));
 const raw=packs.flatMap(p=>p.rows);
 const canonical=canonicalCatalogRows(raw),rows=family==='FLANGE'?await recoverFlangeFamily(canonical,read):family==='VALVE'?[...canonical,...added.rows]:canonical;
 for(const row of rows){if(!row.id||allIds.has(row.id))throw Error('Invalid or cross-family duplicate ID: '+row.id);allIds.add(row.id);}
 found.set(family,{entry,raw,rows,conflicts:catalogIdentityConflicts(raw)});
}
const corrected=await applyCatalogueCorrections(Object.fromEntries([...found].map(([family,f])=>[family,f.rows])),read);
for(const [family,{entry,raw,conflicts}] of found){
 const rows=corrected.families[family],conflictIds=new Set(conflicts.map(c=>c.id));
 const data={family,revision:head,rows,conflicts:conflicts.map(c=>({id:c.id,differences:c.differences}))};
 const serialized=JSON.stringify(data);
 const file=family.toLowerCase()+'.json';
 await writeFile(join(target,file),serialized);
 manifest.families.push({family,file,rowCount:rows.length,advertisedRows:entry.rowCount,addedRows:family==='VALVE'?added.rows.length:0,sourceRows:raw.length,publicMatches:rows.filter(r=>publicIds.has(r.id)).length,conflictingIds:conflictIds.size,sha256:createHash('sha256').update(serialized).digest('hex')});
}
// What was corrected, for parts that an earlier version placed with the old value.
const reasons=[...new Set([...corrected.changes.values()].flatMap(c=>Object.values(c).map(v=>v[2])))];
const changeBytes=JSON.stringify({version:CORRECTIONS_VERSION,reasons,doubts:added.doubts,changes:Object.fromEntries([...corrected.changes].sort(([a],[b])=>a<b?-1:1).map(([id,c])=>[id,Object.fromEntries(Object.entries(c).map(([k,[was,now,why]])=>[k,[was,now,reasons.indexOf(why)]]))]))});
await writeFile(join(target,'corrections.json'),changeBytes);
manifest.additions={family:'VALVE',rows:added.rows.length,...VALVE_SOURCE};
manifest.corrections={version:CORRECTIONS_VERSION,file:'corrections.json',records:corrected.changes.size,sha256:createHash('sha256').update(changeBytes).digest('hex')};
const layoutRows=await gateLayoutRows(path=>readFile(join(source,path),'utf8'));
for(const row of layoutRows)if(allIds.has(row.id))throw Error('Layout reference collides with promoted catalogue data: '+row.id);
const layoutFile='valve-layout.json',layoutBytes=JSON.stringify({family:'VALVE',revision:head,rows:layoutRows});
await writeFile(join(target,layoutFile),layoutBytes);
manifest.layoutReferences={family:'VALVE',file:layoutFile,rowCount:layoutRows.length,sha256:createHash('sha256').update(layoutBytes).digest('hex')};
manifest.rows=allIds.size;
manifest.runtimeOnly=[...allIds].filter(id=>!publicIds.has(id)).length;
manifest.publicOnlyIds=[...publicIds].filter(id=>!allIds.has(id));
manifest.publicOnly=manifest.publicOnlyIds.length;
await writeFile(join(target,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log('CATALOGUE_SNAPSHOT '+JSON.stringify(manifest));
