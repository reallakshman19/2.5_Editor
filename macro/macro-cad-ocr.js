import {commitNativeMacro,finishNativeMacro} from './macro-native-transaction.js';
import {ConvertOcrToNativeCommand} from '../core/commands/cad/index.js';
import {captureOcrRecords} from '../runtime/cad/ocr-analysis-protocol.js';
import {analyzeOcrConversion,autoSuggestOcrOptions} from '../core/geometry/ocr-reconstruct/index.js';

/** The macro OCR_CONVERT: loose strokes become native lines, circles and texts. */
export function convertOcrMacro({doc,session,renderer,opts,ctx}) {
  const selected=String(opts.SCOPE||'').toUpperCase()==='SEL';
  const ids=selected?(session.selectionManager?.getIds?.()||[]):[];
  const isEditable=e=>e&&!e.state?.deleted&&!doc.getLayer(e.layerId||'0')?.locked&&!doc.getLayer(e.layerId||'0')?.frozen;
  const targetEnts=(selected?ids.map(id=>doc.getEntity(id)):doc.entities).filter(isEditable);
  const runOpts={...autoSuggestOcrOptions(targetEnts),selectedTextSet:selected,selectedPointSet:selected};
  const positive=(key,value)=>{const n=Number(value);if(Number.isFinite(n)&&n>0)runOpts[key]=n;};
  const finite=(key,value)=>{if(value!=null&&String(value).trim()!==''&&Number.isFinite(Number(value)))runOpts[key]=Number(value);};
  if(Number(opts.GAP)>0){positive('endpointGapTol',opts.GAP);positive('overlapDedupTol',Math.max(.005,Number((Number(opts.GAP)*.6).toFixed(4))));positive('collinearOffsetTol',Math.max(.005,Number((Number(opts.GAP)*.8).toFixed(4))));}
  if(Number(opts.FIT)>0){for(const key of ['circleFitTol','arcFitTol','polygonFitTol'])positive(key,opts.FIT);positive('ellipseFitTol',Math.max(.06,Number(opts.FIT)*1.4));}
  for(const [key,value] of [['collinearAngleTolDeg',opts.ANGLE],['overlapDedupTol',opts.OVERLAP],['collinearOffsetTol',opts.OFFSET],['ellipseFitTol',opts.ELLIPSEFIT],['arcFitTol',opts.ARCFIT],['polygonFitTol',opts.POLYFIT],['localScaleFraction',opts.CHORDFRAC],['textConfidenceMin',opts.CONF]])positive(key,value);
  finite('curveChordAngleTolDeg',opts.CHORDANGLE);finite('textMarginMin',opts.MARGIN);finite('textRotationDeg',opts.ROT);
  if(['fixed','partition','local'].includes(opts.TOLERANCE))runOpts.toleranceMode=opts.TOLERANCE;
  if(['review','ocr-labels','group-poly','skip'].includes(opts.TEXT))runOpts.textMode=opts.TEXT;
  if(opts.TRANSCRIPT!=null){try{runOpts.textTranscription=decodeURIComponent(opts.TRANSCRIPT);}catch{throw new Error('OCR_CONVERT TRANSCRIPT must be URI encoded');}}
  if(['ALL','CURVES','HEX_LINES','LINES'].includes(opts.SHAPES)){
    const shape=opts.SHAPES;runOpts.enableCircles=runOpts.enableEllipses=runOpts.enableArcs=shape==='ALL'||shape==='CURVES';
    runOpts.enableHexagons=shape==='ALL'||shape==='HEX_LINES';runOpts.enableLines=shape!=='CURVES';
  }
  runOpts.replaceMode=String(opts.MODE||'').toLowerCase()==='archive-layer'?'archive-layer':'replace';
  if(opts.ARCHIVENAME!=null){try{runOpts.archiveLayerName=decodeURIComponent(opts.ARCHIVENAME);}catch{throw new Error('OCR_CONVERT ARCHIVENAME must be URI encoded');}}
  const plan = analyzeOcrConversion(captureOcrRecords(targetEnts,doc), runOpts);
  if (!plan.sourceEntityIds.length || !plan.createdSpecs.length) {
    return {cadEntities:[],stats:plan.stats,warnings:plan.warnings,message:'OCR_CONVERT: '+(plan.warnings?.join(' · ')||'No fragments matched tolerances')};
  }
  const cmd = new ConvertOcrToNativeCommand({
    sourceEntityIds: plan.sourceEntityIds,
    createdSpecs: plan.createdSpecs,
    replaceMode: runOpts.replaceMode,
    archiveLayerName:runOpts.archiveLayerName,
  });
  return finishNativeMacro(commitNativeMacro(session, cmd, ctx), (res) => {
    renderer?.renderCadModel?.(res.renderModel, { autoFit: false });
    ctx.lastEntities = cmd.createdEntities;
    const s = plan.stats;
    return {
      cadEntities: cmd.createdEntities,
      renderModel: res.renderModel,
      stats: s,
      warnings: plan.warnings,
      message: `OCR_CONVERT: ${cmd.appliedSourceIds.length} frags -> ${cmd.createdEntities.length} native (-${s.reductionPct}%) [O:${s.circles} E:${s.ellipses} A:${s.arcs} H:${s.hexagons} L:${s.lines} T:${s.textLabels}]${cmd.retainedReferencedIds.length?' · Native references preserved; affected replacements retained':''}${cmd.retainedStaleCount?' · '+cmd.retainedStaleCount+' changed/unverified sources retained':''}${cmd.retainedDuplicateCount?' · '+cmd.retainedDuplicateCount+' conflicting source claims retained':''}${cmd.retainedUnverifiedCount?' · '+cmd.retainedUnverifiedCount+' unverified output proposals retained':''}${(s.retainedAppearanceCount||0)+(cmd.retainedAppearanceCount||0)?' · '+((s.retainedAppearanceCount||0)+(cmd.retainedAppearanceCount||0))+' patterned or unresolved native stroke records retained':''}${cmd.retainedBoundaryCount?' · Shared endpoints preserved; '+cmd.retainedBoundaryCount+' original fragments retained':''}${cmd.replaceMode==='archive-layer'&&cmd.appliedSourceIds.length?' · Archive: '+cmd.archiveLayerName:''}`,
    };
  });
}
