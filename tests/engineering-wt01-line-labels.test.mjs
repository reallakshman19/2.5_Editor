// WT-01 E-18: route spans carry a line label ("WT01-A · DN 200") 30% along, just above the pipe.
import test from 'node:test';
import assert from 'node:assert/strict';
import {lineLabelText,lineLabelPoint,LINE_LABEL_MIN_SPAN_MM} from '../geometry/line-label-placement.js';

const span=(attrs,ep2={x:3000,y:0,z:4000})=>({type:'PIPE',attributes:{ROUTE_ID:'r',SOURCE:'route-engine',...attrs},geometry:{ep1:{x:0,y:0,z:4000},ep2,odMm:219.1}});
test('text: line reference and DN size; bare size is DN',()=>{
 assert.equal(lineLabelText(span({'PIPELINE-REFERENCE':'WT01-A',SIZE:'200'})),'WT01-A · DN 200');
 assert.equal(lineLabelText(span({'PIPELINE-REFERENCE':'WT01-B2',SIZE:'NPS4'})),'WT01-B2 · DN 100');
 assert.equal(lineLabelText(span({SIZE:'150'})),'DN 150');
 assert.equal(lineLabelText(span({})),null);
});
test('point: 30% along the span, lifted OD/2 + 50 mm; short or non-route spans get none',()=>{
 const p=lineLabelPoint(span({SIZE:'200'}));
 assert.equal(p.x,900);assert.equal(p.y,0);assert.ok(Math.abs(p.z-(4000+219.1/2+50))<1e-9);
 assert.equal(lineLabelPoint(span({SIZE:'200'},{x:LINE_LABEL_MIN_SPAN_MM-1,y:0,z:4000})),null);
 assert.equal(lineLabelPoint({...span({}),attributes:{}}),null,'a PCF pipe without a route');
});
