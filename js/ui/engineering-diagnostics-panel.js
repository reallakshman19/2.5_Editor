import {ownWorkspaceDialog} from './workspace-overlay-lifecycle.js';
import {engineeringTableViewport} from './engineering-ui-layout.js';
import {attachSolidContactAction} from './engineering-solid-contact-panel.js';
import {ClearanceReviewClient, clearanceBasis, sameClearanceBasis} from '../../runtime/engineering/clearance-review-client.js';
import {endFittingControl} from './end-fitting-action.js';

const el = (tag, text) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};
const buttonFor = (label, action) => {
  const button = el('button', label);
  button.type = 'button';
  button.onclick = action;
  return button;
};
const pageSize = 100;
const yieldToBrowser = () => new Promise(resolve => setTimeout(resolve, 0));

export function attachDiagnosticsPanel(button, engine, scheduler, getSolidSnapshot, runtimeSettings, onSelectSource, onFocusClearance) {
  if (!button) return () => {};
  const client = new ClearanceReviewClient({scheduler, settings:runtimeSettings});
  let dialog = null, view = null, scan = null, closed = false, disposeSolid = () => {};

  function current(session) { return !closed && scan === session; }
  function basisCurrent(session) { return sameClearanceBasis(session.basis, clearanceBasis(engine.getState().model)); }

  function paint() {
    if (!view || !scan) return;
    const {summary, progress, revision, phase} = scan;
    const v = view;
    v.summary.textContent = summary
      ? summary.networkCount + ' connected groups · ' + summary.pipeCount + ' pipe segments · ' + summary.missingOD + ' missing OD · Revision ' + revision
      : 'Reading the model, revision ' + revision + '…';
    v.progress.max = Math.max(summary?.pipeCount || 0, 1);
    v.progress.value = progress?.coveredPipes || 0;
    v.progress.hidden = !progress;
    const coverage = progress ? progress.coveredPipes + ' of ' + summary.pipeCount + ' pipe spans covered' : '';
    const words = {
      preparing:'Preparing clearance scan',
      running:'Scanning pipe envelopes',
      pausing:'Pausing after this slice',
      paused:'Clearance scan paused',
      complete:'Clearance scan complete',
      cancelled:'Clearance scan cancelled',
      stale:'Earlier revision · recheck the current model',
      error:'Clearance scan could not finish',
    };
    v.result.textContent = !progress || phase === 'stale' ? '' : progress.words + (progress.complete ? '' : ' so far');
    const status = [words[phase], coverage, scan.error].filter(Boolean).join(' · ');
    if (status !== v.status.textContent) v.status.textContent = status;
    v.status.dataset.phase = phase;
    const exclusions = [];
    if (summary?.missingOD) exclusions.push(summary.missingOD + ' pipes lack envelope dimensions');
    if (summary?.excludedPipes) exclusions.push(summary.excludedPipes + ' invalid pipe spans excluded');
    if (summary?.legacyInlineCount) exclusions.push(summary.legacyInlineCount + ' inline objects outside the pipe envelope screen');
    if (summary?.lacks) exclusions.push(summary.lacks + '. The full data file of the material list names them');
    v.exclusions.textContent = exclusions.join(' · ');
    v.pause.hidden = !['preparing','running'].includes(phase);
    v.resume.hidden = phase !== 'paused';
    v.cancel.hidden = !['preparing','running','pausing','paused'].includes(phase);
    v.recheck.hidden = !['stale','cancelled','error'].includes(phase);
    v.overlapCount.textContent = progress && phase !== 'stale' && phase !== 'cancelled'
      ? 'Pipes that run into each other: ' + progress.overlapCount : '';
    v.openCount.textContent = summary ? 'Open ends: ' + (summary.counts.OPEN_END || 0) : '';
    // Revision changes and cancellation withdraw the old actionable rows.
    const reportAvailable = Boolean(summary) && !['stale','cancelled','error'].includes(phase);
    v.findings.hidden = v.topology.hidden = !reportAvailable;
  }

  function newScan() {
    if (scan) scan.play = false;
    scan = {basis:clearanceBasis(engine.getState().model), revision:engine.getModelRevision(),
      phase:'preparing', play:true, busy:false, summary:null, progress:null, reviewId:null, error:null};
    if (view) {
      view.clearanceRows.replaceChildren();
      view.topologyRows.replaceChildren();
      view.moreClearance.hidden = view.moreTopology.hidden = true;
    }
    paint();
    void run(scan);
  }

  async function run(session) {
    if (session.busy) return;
    session.busy = true;
    try {
      if (!session.summary) {
        const summary = await client.begin(session.basis, session.revision);
        if (!current(session)) return;
        session.reviewId = summary.reviewId;
        if (session.phase === 'cancelled') {
          await client.cancel(session.reviewId);
          return;
        }
        if (!basisCurrent(session)) return;
        session.summary = summary;
        session.progress = summary.progress;
        session.phase = session.play ? 'running' : 'paused';
        paint();
        if (view?.topology.open) void showPage(session, 'topology', true);
      }
      let lastPaint = 0;
      while (current(session) && session.play && !session.progress.complete && basisCurrent(session)) {
        session.progress = await client.advance(session.reviewId);
        if (!current(session) || !basisCurrent(session)) return;
        if (session.phase === 'cancelled') return;
        if (performance.now() - lastPaint >= 80) {
          paint();
          lastPaint = performance.now();
        }
        await yieldToBrowser();
      }
      if (current(session) && basisCurrent(session) && session.phase !== 'cancelled') {
        session.phase = session.progress.complete ? 'complete' : 'paused';
        paint();
        if (view) void showPage(session, 'clearance', true);
      }
    } catch (error) {
      if (!current(session) || ['stale','cancelled'].includes(session.phase)) return;
      session.phase = 'error';
      session.play = false;
      session.error = error.message;
      paint();
    } finally {
      session.busy = false;
    }
  }

  function pauseScan() {
    if (!scan || !['preparing','running'].includes(scan.phase)) return;
    scan.play = false;
    scan.phase = scan.busy ? 'pausing' : 'paused';
    paint();
  }
  function resumeScan() {
    if (scan?.phase !== 'paused' || scan.busy) return;
    scan.play = true;
    scan.phase = scan.summary ? 'running' : 'preparing';
    paint();
    void run(scan);
  }
  function cancelScan() {
    const session = scan;
    session.play = false;
    session.phase = 'cancelled';
    paint();
    if (session.reviewId) void client.cancel(session.reviewId).catch(() => {});
  }

  async function showPage(session, kind, first = false) {
    const v = view;
    if (!current(session) || !v || !basisCurrent(session) || !session.reviewId || ['cancelled','stale','error'].includes(session.phase)) return;
    const clearance = kind === 'clearance', rows = clearance ? v.clearanceRows : v.topologyRows;
    const more = clearance ? v.moreClearance : v.moreTopology;
    const offset = first ? 0 : rows.children.length;
    try {
      const page = await client.page(session.reviewId, kind, offset, pageSize);
      if (!current(session) || view !== v || !basisCurrent(session) || session.phase === 'cancelled') return;
      if (first) rows.replaceChildren();
      for (const finding of page.rows) {
        const row = el('tr');
        const what = el('td'), advice = el('td', finding.advice || '');
        what.append(el('strong', finding.title || ''));
        if (finding.said) what.append(el('br'), finding.said);
        row.dataset.finding = finding.code;
        row.append(what, el('td', finding.line), el('td', finding.place), advice);
        if (finding.code === 'OPEN_END') advice.append(el('br'), endFittingControl(engine, finding));
        if (onFocusClearance && finding.partIds?.length) {
          const show = el('td');
          show.append(buttonFor('Show', () => {
            if (!basisCurrent(session)) return;
            if (onFocusClearance(finding.partIds)) retireDialog();
            else v.status.textContent = 'This part is not shown in the view that is open';
          }));
          row.append(show);
        } else row.append(el('td'));
        rows.append(row);
      }
      more.hidden = offset + page.rows.length >= page.listed;
      (clearance ? v.clearanceOmitted : v.topologyOmitted).textContent = page.omitted ? page.omitted + ' more are not in this table, for example values that are not given. Correct these first, then check again' : '';
    } catch (error) {
      if (current(session) && v === view && basisCurrent(session) && session.phase !== 'cancelled') v.status.textContent = error.message;
    }
  }

  function reportTable(kind, title, parent) {
    const table = el('table'), head = el('thead'), names = el('tr'), rows = el('tbody');
    for (const label of ['What','Line','Where','What you can do','']) names.append(el('th', label));
    head.append(names);
    table.append(head, rows);
    const more = buttonFor('Show next 100', () => void showPage(scan, kind)), omitted = el('p');
    more.hidden = true;
    parent.append(engineeringTableViewport(table, title), more, omitted);
    return {rows, more, omitted};
  }

  function retireDialog() {
    if (!dialog) return;
    const retiring = dialog;
    dialog = null;
    view = null;
    pauseScan();
    disposeSolid();
    disposeSolid = () => {};
    if (retiring.open) retiring.close();
    retiring.remove();
  }

  async function open() {
    if (dialog?.open) return;
    retireDialog();
    const d = dialog = el('dialog');
    d.className = 'engineering-dialog engineering-dialog--wide engineering-dialog--diagnostics';
    const title = el('h3', 'Check of lines and clearances'), result = el('p');
    result.className = 'engineering-check-result';
    const content = el('div'), actions = el('footer'), summary = el('p'), status = el('p'), progress = el('progress');
    content.className = 'engineering-diagnostics-content';
    actions.className = 'engineering-dialog-actions';
    summary.className = 'engineering-report-summary';
    status.setAttribute('role','status');
    status.setAttribute('aria-label','Clearance scan status');
    progress.setAttribute('aria-label','Pipe coverage');
    const exclusions = el('p'), overlapCount = el('p'), openCount = el('p');
    const clearance = el('section'), topology = el('details'), topologyHead = el('summary','Lines and joints');
    clearance.append(el('h4','Pipes that touch or cross'), overlapCount);
    topology.open = true;
    topology.append(topologyHead, openCount);
    const clearanceTable = reportTable('clearance','Pipe clearance findings',clearance);
    const topologyTable = reportTable('topology','Engineering connectivity findings',topology);
    topology.addEventListener('toggle', () => { if (topology.open) void showPage(scan,'topology',true); });
    const pause = buttonFor('Pause scan', pauseScan), resume = buttonFor('Resume scan', resumeScan);
    const cancel = buttonFor('Cancel scan', cancelScan), recheck = buttonFor('Recheck current model', newScan);
    view = {summary, result, status, progress, exclusions, overlapCount, openCount, pause, resume, cancel, recheck,
      findings:clearance, topology, clearanceRows:clearanceTable.rows, moreClearance:clearanceTable.more,
      clearanceOmitted:clearanceTable.omitted, topologyRows:topologyTable.rows, moreTopology:topologyTable.more, topologyOmitted:topologyTable.omitted};
    content.append(result, summary, status, progress, exclusions, topology, clearance, el('p','This looks at the lines and the outsides of the pipes. Fittings, supports and equipment have their own check of solids below.'));
    actions.append(pause, resume, cancel, recheck, buttonFor('Close',retireDialog));
    d.append(title, content, actions);
    document.body.append(d);
    d.addEventListener('close', () => { if (dialog === d) retireDialog(); }, {once:true});
    ownWorkspaceDialog(d, retireDialog);
    d.show();
    disposeSolid = attachSolidContactAction(content, {getSnapshot:getSolidSnapshot, scheduler, settings:runtimeSettings,
      getModel:()=>engine.getState().model, onSelectSource, subscribeModel:fn=>engine.subscribe(fn),
      commitSolid:(component, isCurrent)=>engine.executeAsync({type:'ADD_AUTHORED_COMPONENTS',payload:{components:[component]},meta:{source:'solid-boolean'}},{isCurrent}),
      isCurrent:()=>!closed && dialog === d});
    const recovery = el('p'), recover = buttonFor('Recover historical fitting ports', async () => {
      recover.disabled = true;
      try {
        const result = await engine.executeAsync({type:'RECOVER_LEGACY_FITTINGS',payload:{},meta:{source:'engineering-diagnostics'}},{isCurrent:()=>!closed && dialog === d});
        if (result && dialog === d) {
          const diagnostics = engine.getState().diagnostics;
          recovery.textContent = (diagnostics.legacyFittingRecovery || 0) + ' historical fittings recovered. ' + (diagnostics.networkWarnings || []).slice(0,8).join(' · ');
        }
      } catch (error) { recovery.textContent = error.message; }
      finally { recover.disabled = false; }
    });
    content.append(recover, recovery);
    if (!scan || !basisCurrent(scan) || scan.revision!==engine.getModelRevision()) newScan();
    else {
      paint();
      if (scan.summary && basisCurrent(scan)) void showPage(scan, 'topology', true);
      if (['complete','paused'].includes(scan.phase)) await showPage(scan, 'clearance', true);
    }
  }

  const unsubscribe = engine.subscribe(() => {
    if (!scan || basisCurrent(scan)) return;
    scan.play = false;
    scan.phase = 'stale';
    paint();
  });
  button.addEventListener('click', open);
  const dispose = () => {
    closed = true;
    unsubscribe();
    button.removeEventListener('click',open);
    retireDialog();
    client.dispose();
  };
  dispose.evidence=async (model,revision) => {
    const session=scan;
    if (!session || session.phase!=='complete' || session.revision!==revision || !sameClearanceBasis(session.basis,clearanceBasis(model))) return null;
    const rows=[];
    let omitted=0;
    for(let offset=0;;offset+=pageSize){
      const page=await client.page(session.reviewId,'clearance',offset,pageSize);
      if(!current(session)||!basisCurrent(session)||engine.getModelRevision()!==revision)return null;
      rows.push(...page.rows);
      omitted=page.omitted;
      if(rows.length>=page.listed)break;
    }
    const {pipeCount,missingOD,excludedPipes,legacyInlineCount}=session.summary;
    return {...session.progress,revision,pipeCount,missingOD,excludedPipes,legacyInlineCount,rows,omitted,
      method:'Analytic pipe envelope screen. Solid fitting, support and equipment clearance requires its own check.'};
  };
  return dispose;
}
