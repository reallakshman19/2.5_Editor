// A PCF as other programs write it: one unindented PIPELINE-REFERENCE per line, REDUCER-CONCENTRIC, inch bores, millimetre coordinates.
import * as mod from '../../domains/piping/index.js';import {open} from './lib.mjs';import {pcfToUxmlCeg} from '../../formats/uxml/ceg-uxml-bridge.js';
const d=Object.values(mod).find(x=>x?.parse);const log={info(){},warn(...a){console.log('  log warn',...a);},error(...a){console.log('  log error',...a);},debug(){},count(){}};
const PCF=`ISOGEN-FILES ISOGEN.FLS
UNITS-BORE INCH
UNITS-CO-ORDS MM
UNITS-BOLT-DIA INCH
UNITS-BOLT-LENGTH MM
UNITS-WEIGHT KGS
PIPELINE-REFERENCE 8"-P-1001-A1A
    PIPING-SPEC A1A
    REVISION 2
FLANGE
    END-POINT 0 0 0 8
    END-POINT 102 0 0 8
    SKEY FLWN
    ITEM-CODE F1
PIPE
    END-POINT 102 0 0 8
    END-POINT 4695 0 0 8
    ITEM-CODE P1
ELBOW
    END-POINT 4695 0 0 8
    END-POINT 5000 305 0 8
    CENTRE-POINT 5000 0 0
    SKEY ELBW
    ITEM-CODE E1
PIPE
    END-POINT 5000 305 0 8
    END-POINT 5000 2000 0 8
    ITEM-CODE P1
REDUCER-CONCENTRIC
    END-POINT 5000 2000 0 8
    END-POINT 5000 2152 0 6
    SKEY RCBW
    ITEM-CODE R1
PIPELINE-REFERENCE 6"-P-1002-A1A
PIPE
    END-POINT 5000 2152 0 6
    END-POINT 5000 6000 0 6
    ITEM-CODE P2
SUPPORT
    CO-ORDS 5000 4000 0 6
    SKEY 01HG
    NAME PS-100
MATERIALS
ITEM-CODE P1
    DESCRIPTION PIPE 8" SCH 40 A106 GR.B
`;
const comps=d.parse(PCF,'other.pcf',log);for(const c of comps)console.log(c.type,JSON.stringify(c.geometry).slice(0,150),'bore',c.bore??c.geometry?.bore,'line',c.attributes?.['PIPELINE-REFERENCE'],'size',c.attributes?.SIZE);
try{const g=pcfToUxmlCeg(comps,'other.pcf');console.log('warnings',g.warnings?.length);}catch(e){console.log(e.message);}
// The app's own PCF without its private project record, as another program would hand it back
import {build} from './job-a.mjs';const j=await build({quiet:true}),text=j.exp('pcf').text,plain=text.split('\n').filter(l=>!/^ENGINEERING-EDITABLE-PROJECT/.test(l)).join('\n');
const back=d.parse(plain,'back.pcf',log);const cnt=a=>{const o={};for(const c of a)o[c.type]=(o[c.type]||0)+1;return JSON.stringify(o);};console.log('own file back',cnt(back));
console.log('longest line',Math.max(...text.split('\n').map(l=>l.length)),'file KB',Math.round(text.length/1024),'lines over 200 chars',text.split('\n').filter(l=>l.length>200).length);
console.log('ANGLE lines',[...new Set(text.match(/^ +ANGLE .*/gm))],'UNKNOWN keyword at column 1:',[...new Set(text.match(/^[A-Z][A-Z0-9-]*/gm))].join(' '));
