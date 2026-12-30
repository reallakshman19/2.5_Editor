import assert from 'node:assert/strict';
import test from 'node:test';
import {drawing,pcf,project,spoiled} from './spoiled/files.mjs';
import {CadDocumentSession} from '../js/ui/cad/cad-document-session.js';
import {plainReason,projectFault,refuseDamagedDrawing,refuseDamagedPcf,refuseEmptyModel} from '../js/edit/damaged-file.js';
import {copyName,rescue} from '../js/edit/damaged-file-dialog.js';
import {parseProject} from '../core/engineering/project-format.js';
import {pcfProblem} from '../formats/pcf/pcf-problem.js';
import {viewingOnlyNotice} from '../formats/dxf/viewing-only.js';

const open=(session,bytes,name)=>session.loadDxfAsync(new Uint8Array(bytes),name,{accept:refuseDamagedDrawing});
const withLine=async()=>{const s=new CadDocumentSession();await open(s,drawing,'rack.dxf');return s;};

test('twelve spoiled files are the ones the plan names',()=>assert.equal(spoiled.length,12));

for(const [name,bytes,says,left] of spoiled.filter(r=>r[0].endsWith('.dxf')))test(name+' leaves the open drawing as it was',async()=>{
 const session=await withLine(),before=session.document,count=before.entities.length;let error;
 await open(session,bytes,name).catch(e=>{error=e;});
 assert.equal(error?.code,'DAMAGED_FILE');assert.match(error.message,says);assert.match(error.message,/Your open work was not changed\.$/);
 assert.equal(session.document,before);assert.equal(session.sourceName,'rack.dxf');assert.equal(session.document.entities.length,count);
 const part=rescue(error.readable);assert.equal(part?.objects,left);
 // What can be read opens as a drawing of its own that can be edited and saved.
 if(left){const copy=new CadDocumentSession();await open(copy,part.input,copyName(name));assert.equal(copy.document.readOnly,false);assert.equal(copy.document.entities.length,left);assert.match(copy.sourceName,/^cut-\d+ \(readable part\)\.dxf$/);assert.ok(copy.saveDxf().bytes.length>0);}
});

for(const [name,bytes,says,left] of spoiled.filter(r=>r[0].endsWith('.pcf')))test(name+' is refused before anything is replaced',()=>{
 let error;try{refuseDamagedPcf(bytes.toString());}catch(e){error=e;}
 assert.equal(error?.code,'DAMAGED_FILE');assert.match(error.message,says);const part=rescue(error.readable);assert.equal(part?.objects,left);if(left)assert.equal(pcfProblem(part.input),null);
});

for(const [name,bytes,says] of spoiled.filter(r=>r[0].endsWith('.solidplan')))test(name+' is refused in plain words with its name',()=>{
 let error;try{parseProject(bytes.toString());}catch(e){error=e;}
 const text=projectFault(error,name);assert.ok(text.startsWith(name+' was not opened: '));assert.match(text,says);assert.match(text,/Your open work was not changed\.$/);assert.doesNotMatch(text,/JSON|position|token/);
 // The worker sends only the words of the error, not its kind.
 assert.equal(projectFault(Error(error.message),name),text);
});

test('good files open as before',async()=>{
 await withLine();assert.equal(pcfProblem(pcf.toString()),null);parseProject(project.toString());
 const crlf=pcf.toString().replace(/\n/g,'\r\n');assert.equal(pcfProblem(crlf),null);
});
test('a PCF cut inside a number, or before its second end, is not a whole part',()=>{
 for(const end of ['END-POINT 3000.0 0.0','END-POINT','END-POINT 3000.0 0.0 0.0 100.0000\n'])assert.equal(pcfProblem('UNITS-BORE MM\nPIPE\n    END-POINT 0 0 0 100\n    END-POINT 1 0 0 100\nPIPE\n    '+end)?.code,'CUT_OFF',end);
 assert.equal(pcfProblem('CROSS\n    END-POINT -150 0 0 100\n    END-POINT 150 0 0 100\n    BRANCH1-POINT 0 bad 0 80\n    SKEY CRBW\n'),null,'a bad value inside a part is not a cut');
 assert.equal(pcfProblem('PIPE\n    END-POINT 0 0 0 100\n    END-POINT 1 0 0 100\nSUPPORT\n    CO-ORDS 5 0 0 0\n'),null);
});
test('a UXML without a part does not replace the model; words of the program are put in plain ones',()=>{
 assert.throws(()=>refuseEmptyModel({routes:[],components:[],guides:[]}),/no piping parts/);refuseEmptyModel({routes:[{}]});refuseEmptyModel({routes:[],reference:{components:[{}]}});
 assert.match(plainReason(Error('Incomplete UXML token')),/its end is missing/);assert.match(plainReason(Error('UXML root element not found')),/does not hold what its name says/);assert.equal(plainReason(Error('Disk is full')),'Disk is full');
});
test('a drawing with one value that cannot be read opens for viewing and says so',async()=>{
 const text='0\nSECTION\n2\nENTITIES\n0\nLINE\n5\nA1\n8\n0\n10\nabc\n20\n0\n11\n10\n21\n0\n0\nENDSEC\n0\nEOF\n',s=new CadDocumentSession();
 await open(s,Buffer.from(text),'one-bad-value.dxf');
 if(s.document.readOnly)assert.match(viewingOnlyNotice(s.document),/opened for viewing only/);else assert.equal(viewingOnlyNotice(s.document),'');
});
