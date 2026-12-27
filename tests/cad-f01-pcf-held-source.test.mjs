import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePcf} from '../domains/piping/parser.js';
import {pcfComponentsToCeg} from '../formats/pcf/pcf-to-ceg.js';
import {writeEngineeringPcf} from '../formats/pcf/engineering-pcf-writer.js';
import {inventoryOccurrenceRows} from '../core/engineering/inventory-occurrences.js';
import {QUANTITY_FIELDS} from '../core/engineering/engineering-quantities.js';
const header='ISOGEN-FILES\nUNITS-BORE MM\nUNITS-CO-ORDS MM\nUNITS-WEIGHT KGS\nPIPELINE-REFERENCE P1\n';
const pipe='PIPE\n    END-POINT 0 0 0 100\n    END-POINT 1000 0 0 100\n';
const tee='TEE-SET-ON\n    CENTRE-POINT 500 0 0 100\n    BRANCH1-POINT 500 500 0 50 BW\n    SKEY TESO\n';
function read(source){const warnings=[];const components=parsePcf(source,{info(){},warn(...a){warnings.push(a)},error(...a){throw Error(JSON.stringify(a))},count(){return warnings.length}});return {components,graph:pcfComponentsToCeg(components).graph,warnings};}
const compare=(src,block)=>{const parsed=read(src),held=parsed.components.filter(c=>c.type==='PCF_SOURCE_RECORD');assert.equal(held.length,1);assert.ok(held[0].metadata.warnings.some(w=>w.includes('not evaluated')));assert.equal(held[0].geometry.ep1,null);assert.equal(held[0].geometry.cp,null);const r=[...inventoryOccurrenceRows(held,'source')][0];assert.ok(r.unresolved);assert.ok(QUANTITY_FIELDS.every(k=>r[k]===null));const out=writeEngineeringPcf(JSON.parse(JSON.stringify(parsed.graph)));assert.ok(out.text.includes(block));assert.ok(out.warnings.some(w=>w.includes('no physical geometry')));assert.equal(read(out.text).components.filter(c=>c.type==='PCF_SOURCE_RECORD').length,1);return {parsed,out};};
for(const [name,src] of [['first',tee+pipe],['last',pipe+tee],['only',tee]])test('TEE-SET-ON '+name+' retained verbatim, no false quantity or SKEY leak',()=>{const {parsed}=compare(header+src,tee);for(const c of parsed.components.filter(x=>x.type==='PIPE'))assert.notEqual(c.attributes.SKEY,'TESO');});
test('unrecognized geometric record first or alone stays source-only',()=>{const unknown=tee.replace('TEE-SET-ON','FUTURE-FITTING');compare(header+unknown+pipe,unknown);compare(header+unknown,unknown);});
test('unknown placement and additional-branch records keep their source identity and pipeline',()=>{
 for(const [id,geometry] of [['held-placement','CO-ORDS 1 2 3 100'],['held-branch','BRANCH2-POINT 0 -100 0 80 BW']]){
  const block='FUTURE-FITTING\n    '+geometry+'\n    SKEY HELD\n    ENGINEERING-ID '+id+'\n';
  const {parsed,out}=compare(header+block+pipe,block);
  for(const components of [parsed.components,read(out.text).components]){
   const held=components.find(c=>c.type==='PCF_SOURCE_RECORD'),next=components.find(c=>c.type==='PIPE');
   assert.equal(held.id,id);
   assert.equal(held.attributes['PIPELINE-REFERENCE'],'P1');
   assert.equal(next.attributes.SKEY,undefined);
   assert.equal(next.attributes['PIPELINE-REFERENCE'],'P1');
  }
 }
});
test('isolated OLET centre nominal bore and branch suffix survive roundtrip',()=>{const source=header.replace('UNITS-BORE MM','UNITS-BORE INCH')+'OLET\n    CENTRE-POINT 1000 0 0 6\n    BRANCH1-POINT 1000 500 0 2BW\n';const a=read(source);assert.equal(a.components[0].geometry.bore,150);assert.equal(a.components[0].geometry.branchBore,50);const out=writeEngineeringPcf(a.graph);assert.match(out.text,/CENTRE-POINT 1000 0 0 6/);assert.match(out.text,/BRANCH1-POINT 1000 500 0 2BW/);assert.equal(read(out.text).components[0].geometry.bore,150);});
test('two distinct ordered CENTRE-POINT variants cannot collapse; one-center BEND stays physical',()=>{const bend=x=>'BEND\n    END-POINT -500 0 0 100\n    END-POINT 0 500 500 100\n    CENTRE-POINT '+x+' 0 0\n    CENTRE-POINT 0 500 0\n    SKEY BMFL\n';const a=compare(header+bend(0),bend(0)),b=compare(header+bend(-100),bend(-100));assert.notEqual(a.out.text,b.out.text);const single='BEND\n    END-POINT -500 0 0 100\n    END-POINT 0 500 0 100\n    CENTRE-POINT 0 0 0\n';const s=read(header+single);assert.equal(s.components[0].type,'BEND');assert.deepEqual(s.components[0].geometry.cp,{x:0,y:0,z:0});assert.ok(writeEngineeringPcf(s.graph).text.includes('CENTRE-POINT 0 0 0'));});
const cross=(branch2='0 -100 0 80 BW')=>'CROSS\n    END-POINT -150 0 0 100 BW\n    END-POINT 150 0 0 100 BW\n    CENTRE-POINT 0 0 0\n    BRANCH1-POINT 0 100 0 80 BW\n'+(branch2===null?'':'    BRANCH2-POINT '+branch2+'\n')+'    SKEY CRBW\n';
test('CROSS four distinct source ports are typed, safe-held and preserved without physical topology',()=>{
 const a=compare(header+pipe+cross(),cross()),b=compare(header+cross('0 -125 0 50 SW')+pipe,cross('0 -125 0 50 SW'));assert.notEqual(a.out.text,b.out.text);
 const c=b.parsed.components.find(x=>x.type==='PCF_SOURCE_RECORD');
 const rows=c.metadata.pcf.sourcePortRows;
 assert.deepEqual(rows.map(x=>x.role),['EP1','EP2','BRANCH1','BRANCH2']);
 assert.deepEqual(rows.map(x=>x.pointMm),[{x:-150,y:0,z:0},{x:150,y:0,z:0},{x:0,y:100,z:0},{x:0,y:-125,z:0}]);
 assert.deepEqual(rows.map(x=>x.nominalBoreMm),[100,100,80,50]);assert.deepEqual(rows.map(x=>x.endTokens),[['BW'],['BW'],['BW'],['SW']]);assert.ok(rows.every(x=>x.status==='PARSED'));
 const restored=read(b.out.text).components.find(x=>x.type==='PCF_SOURCE_RECORD');assert.deepEqual(restored.metadata.pcf.sourcePortRows,rows);
 assert.equal(Object.values(b.parsed.graph.components).find(x=>x.type==='PCF_SOURCE_RECORD').anchorIds.length,0);assert.ok(c.metadata.warnings.some(x=>x.includes('four-port')));
});
test('CROSS units, attached end tokens, missing/malformed/duplicate branch and unexpected second branch are explicit',()=>{
 const inch=header.replace('UNITS-BORE MM','UNITS-BORE INCH').replace('UNITS-CO-ORDS MM','UNITS-CO-ORDS INCH');
 const c=cross('0 -5 0 2SW'),x=compare(inch+c,c).parsed.components[0].metadata.pcf.sourcePortRows[3];
 assert.deepEqual(x.pointMm,{x:0,y:-127,z:0});assert.equal(x.nominalBoreMm,50);assert.deepEqual(x.endTokens,['SW']);assert.equal(x.attached,true);
 const malformed=cross('0 bad 0 80 BW'),m=compare(header+malformed,malformed).parsed.components[0];assert.equal(m.metadata.pcf.sourcePortRows[3].pointMm,null);assert.equal(m.metadata.pcf.sourcePortRows[3].status,'UNRESOLVED');assert.ok(m.metadata.warnings.some(w=>w.includes('unresolved BRANCH2')));
 const missing=cross(null),n=compare(header+missing,missing).parsed.components[0];assert.equal(n.metadata.pcf.sourcePortRows.length,3);assert.ok(n.metadata.warnings.some(w=>w.includes('missing BRANCH2')));
 const duplicate=cross().replace('    SKEY','    BRANCH2-POINT 0 -130 0 65 SW\n    SKEY');const d=compare(header+duplicate,duplicate).parsed.components[0];assert.equal(d.metadata.pcf.sourcePortRows.filter(x=>x.role==='BRANCH2').length,2);assert.ok(d.metadata.warnings.some(w=>w.includes('duplicate BRANCH2')));
 const second=cross().replace('CROSS','TEE');compare(header+second,second);
});
test('ordinary unambiguous three-port TEE is not changed by the fourth branch guard',()=>{
 const body=cross(null).replace('CROSS','TEE').replace('CRBW','TEBW'),s=read(header+body);assert.equal(s.components[0].type,'TEE');assert.equal(s.components[0].geometry.branchBore,80);assert.equal(s.components[0].metadata.pcf.sourceOnly,undefined);
});
