import test from 'node:test';
import assert from 'node:assert/strict';
import {parseUxmlToPlanDocument} from '../js/popups/plan/uxml-universal-parser.js';
import {computeSourceMto} from '../js/popups/plan/plan-source-mto.js';
import {makeInitialPlanState} from '../js/popups/plan/plan-mto-engine.js';
import {uxmlToCeg, uxmlBlobToCeg} from '../formats/uxml/ceg-uxml-bridge.js';
import {hydrateEditableUxml} from '../formats/uxml/editable-uxml-import.js';
import {serializeEngineeringUxml, serializeEngineeringUxmlFile} from '../formats/engineering/export-uxml.js';
import {readNativeXmlText} from '../formats/uxml/native-xml-stream.js';
const esc=x=>JSON.stringify(x).replaceAll('&','&amp;').replaceAll("'",'&apos;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const item=x=>"<Item data='"+esc(x)+"'/>";
const row=(tag,x)=>"<"+tag+" data='"+esc(x)+"'/>";
const table=(tag,xs)=>"<"+tag+">"+xs.map(item).join('')+"</"+tag+">";
const xml=({schema='uxml-topology-v2.1',components,anchors,extra=[],header={projectId:'public-control'}})=>'<UXML schemaVersion="'+schema+'">'+row('Header',header)+table('Components',components)+table('Anchors',anchors)+extra.join('')+'</UXML>';
function pair(id,p,q,attrs={},rest={}){return [{id,type:'STEEL-MEMBER',sectionRef:'UB 254x146x31',name:id,pipelineRef:'STEEL',anchorIds:[id+'a',id+'b'],rawAttributes:{'STEEL-SECTION':'UB 254x146x31',MATERIAL:'S355',...attrs},...rest},[{id:id+'a',componentId:id,role:'EP1',point:p},{id:id+'b',componentId:id,role:'EP2',point:q}]];}
const pt=(x,y,z)=>({x,y,z});
const section=table('SectionCatalog',[{sectionId:'UB 254x146x31',massKgPerM:31.1,D_mm:251.4,B_mm:146.1,tw_mm:6.1}]);
const mto=text=>computeSourceMto(makeInitialPlanState(),parseUxmlToPlanDocument(text));
test('zero and overcut are held; one mm survives; absent cut is separately held',()=>{
  for(const [setback,expected,note] of [[49,.0311,'Authored'],[50,0,'non-positive'],[70,0,'non-positive']]){
    const [c,as]=pair('short',pt(0,0,0),pt(200,0,0),{'STEEL-CUT-START-MM':150,'STEEL-CUT-END-MM':setback});
    const result=mto(xml({components:[c],anchors:as,extra:[section]}));
    assert.ok(Math.abs(result.rolledMass-expected)<1e-10);
    assert.equal(result.heldMembers,expected ? 0 : 1);
    assert.match(result.rows[0].basis,new RegExp(note));
  }
  for(const physicalEnds of [{}, {cutLengthMm:null}, {cutLengthMm:0}, {cutLengthMm:-25}]){
    const [c,as]=pair('short',pt(0,0,0),pt(200,0,0),{}, {physicalEnds});
    const result=mto(xml({components:[c],anchors:as,extra:[section]}));
    assert.equal(result.rolledMass,0);assert.equal(result.heldMembers,1);
    assert.match(result.rows[0].basis,physicalEnds.cutLengthMm==null?/missing/:/non-positive/);
  }
});
test('legacy native authored omitted zeros match native cut convention even when meeting host',()=>{
  const attrs={SOURCE:'route-engine',ROUTE_ID:'route1',SEGMENT_ID:'member','STEEL-CATALOGUE':'SteelSections@control'};
  const c=pair('column',pt(0,0,0),pt(0,0,4500),attrs,{sectionRef:'UC 203x203x46'}), b=pair('beam',pt(0,0,4500),pt(6000,0,4500),{...attrs,'STEEL-CUT-START-MM':100,'STEEL-CUT-END-MM':150}), br=pair('brace',pt(0,0,0),pt(6000,0,4500),attrs);
  const text=xml({schema:'uxml-topology-v1',components:[c[0],b[0],br[0]],anchors:[...c[1],...b[1],...br[1]]});
  const result=mto(text);
  assert.ok(Math.abs(result.authoredMass-619.525)<1e-9);
  assert.equal(result.heldMembers,0);assert.equal(result.provisionalMass,0);
  assert.equal(parseUxmlToPlanDocument(text).Components.find(c=>c.id==='brace').physicalEnds.cutLengthMm,7500);
});
test('held cut evidence cannot add known length to the rolled steel subtotal',()=>{
  for(const cutBasis of ['INVALID_AUTHORED_SETBACKS','MISSING_AUTHORED_SETBACKS']){
    const [c,anchors]=pair('held',pt(0,0,0),pt(200,0,0),{},{
      physicalEnds:{startSetbackMm:150,endSetbackMm:60,cutLengthMm:170,cutBasis},
    });
    const result=mto(xml({components:[c],anchors,extra:[section]}));
    assert.equal(result.heldMembers,1);
    assert.equal(result.rolledMass,0);
    assert.equal(result.rows.find(r=>r.cat==='Rolled steel subtotal').lv,'0.000 m');
  }
});
test('unrecognized structural archive indexes survive both native exports without blocking geometry',async()=>{
  const [c,anchors]=pair('s',pt(0,0,0),pt(200,0,0));
  for(const sections of ['older index',[null,{section:'SectionCatalog'}]]){
    const evidence={sections};
    const text=xml({components:[c],anchors,header:{projectId:'public-control',engineeringStructuralSource:evidence}});
    const native=uxmlToCeg(text,{skipCatalogueEnrichment:true});
    const model=hydrateEditableUxml(native).project.model;
    const saved=serializeEngineeringUxml({model});
    const streamed=serializeEngineeringUxmlFile({model});
    assert.match(saved.warnings.join(' '),/incomplete section index/i);
    assert.match(streamed.warnings.join(' '),/incomplete section index/i);
    for(const exported of [saved.text,await streamed.blob.text()]){
      const reopened=readNativeXmlText(exported);
      assert.deepEqual(reopened.header.engineeringStructuralSource,evidence);
      assert.ok(reopened.anchors.some(a=>a.point.x===200));
    }
  }
});
test('eight structural sections survive native reopen/re-export under source-only status, including after edit',async()=>{
  const [c,as]=pair('s',pt(0,0,0),pt(200,0,0),{'STEEL-CUT-START-MM':150,'STEEL-CUT-END-MM':49});
  const extra=[section,table('ConnectionTemplates',[{id:'t'}]),table('Connections',[{id:'c',component:'s'}]),row('DrawingContract',{status:'REVIEW',marker:'<quoted & structural>'}),row('GridSystem',{xGrids:[]}),table('HoldLedger',[{id:'h'}]),row('MtoSnapshot',{rolledSteelKg:.0311,status:'REVIEW'}),table('Nodes',[{id:'n'}])];
  const text=xml({components:[c],anchors:as,extra});
  const native=await uxmlBlobToCeg(new Blob([text]),{skipCatalogueEnrichment:true}), before=native.ceg.uxmlDocument.header.engineeringStructuralSource;
  assert.deepEqual(before,uxmlToCeg(text,{skipCatalogueEnrichment:true}).ceg.uxmlDocument.header.engineeringStructuralSource);
  assert.equal(before.sections.length,8);
  assert.equal(before.status,'SOURCE_ONLY_UNQUALIFIED');
  const model=hydrateEditableUxml(native).project.model;
  model.routes[0].nodes[1].x=300;
  const result=serializeEngineeringUxml({model});
  assert.match(result.warnings.join('; '),/source-only evidence retained/);
  const reopened=readNativeXmlText(result.text);
  assert.deepEqual(reopened.header.engineeringStructuralSource,before);
  assert.equal(reopened.anchors.find(a=>a.role==='EP2').point.x,300);
  assert.deepEqual(readNativeXmlText(await serializeEngineeringUxmlFile({model}).blob.text()).header.engineeringStructuralSource,before);
  assert.doesNotMatch(result.text,/<MtoSnapshot\s|<Connections\s/);
});
