// The twelve spoiled files of the audit, made here from good made-up ones. None of them may replace open work.
import {readFileSync} from 'node:fs';
const at=(bytes,share)=>bytes.subarray(0,Math.floor(bytes.length*share));
export const drawing=readFileSync('test/benchmark-piping-rack.dxf'),project=readFileSync('tests/fixtures/steel/portal-frame.solidplan');
const pipe=(a,b,n)=>`PIPE\n    END-POINT ${a} 100.0000\n    END-POINT ${b} 100.0000\n    ITEM-CODE P${n}\n    WEIGHT 48.2\n`;
export const pcf=Buffer.from('ISOGEN-FILES ISOGEN.FLS\nUNITS-BORE MM\nUNITS-CO-ORDS MM\nPIPELINE-REFERENCE L-1\n'+pipe('0.0 0.0 0.0','3000.0 0.0 0.0',1)+pipe('3000.0 0.0 0.0','3000.0 2000.0 0.0',2));
/** [name, bytes, what the message has to say, objects that can still be read] */
export const spoiled=[
 ['cut-98.dxf',at(drawing,.98),/end of the file is missing/,79],['cut-90.dxf',at(drawing,.9),/end of the file is missing/,69],
 ['cut-70.dxf',at(drawing,.7),/end of the file is missing/,43],['cut-50.dxf',at(drawing,.5),/end of the file is missing/,19],
 ['empty.dxf',Buffer.alloc(0),/file is empty/],['random.dxf',Buffer.from(Array.from({length:20000},(_,i)=>(i*7919+13)%251)),/not a DXF drawing/],
 ['renamed.dxf',Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]),/not a DXF drawing/],
 ['nonsense.pcf',Buffer.from('PIPE\n    END-POINT a b c d\n    END-POINT 1 2\nELBOW\n'),/not a PCF/],['cut.pcf',pcf.subarray(0,pcf.lastIndexOf('END-POINT')+15),/stops in the middle of its last part, pipe 2/,1],
 ['cut.solidplan',at(project,.5),/its end is missing/],['other.solidplan',Buffer.from('{"schema":"x"}'),/does not hold what its name says/],['empty.solidplan',Buffer.alloc(0),/file is empty|its end is missing/],
];
