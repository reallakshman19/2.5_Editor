// Guide lines, curves and shapes of the model, point by point: clicked or typed.
import {createCommand, CommandTypes} from '../editor/command-types.js';
import {uid} from '../editor/route-engine-utils.js';
import {addSplineAbsolutePoint, finishSplineDraftPayload} from './hud-spline-professional.js';

export function createGuideDrawing({store, shellApi, patchDraft, isCadActive, ownsPoints, commit, trace}) {
  const modes = new Set(['spline-draw', 'circle-draw', 'arc-draw', 'planar-guide']), message = error => error?.message || String(error);

  /** The next point. The last one that a shape needs makes it. */
  async function add(state, point) {
    if (state.mode === 'spline-draw') {
      const draft = addSplineAbsolutePoint(state.draft || {}, point), ok = !(draft.errors || []).length;
      patchDraft(draft);
      trace('SPLINE_POINT_ADDED', {points:draft.points?.length || 0}, ok);
      return ok;
    }
    const type = {'circle-draw':'CIRCLE', 'arc-draw':'ARC'}[state.mode] || state.guideType, points = [...(state.draftPoints || []), point];
    if (type === 'POLYLINE' || points.length < (['ARC', 'ELLIPSE'].includes(type) ? 3 : 2)) {
      store.patch({draftPoints:points, currentPreviewPoint:point, errors:[]});
      trace(type + '_POINT_SET', {point, points:points.length});
      return true;
    }
    try { return await commit(state, type, points); } catch (error) { store.patch({errors:[message(error)]}); return false; }
  }

  async function finishSpline() {
    const state = store.getState();
    if (state.mode !== 'spline-draw') return;
    const payload = finishSplineDraftPayload(state.draft || {});
    if (!payload.ok) { store.patch({errors:payload.errors || []}); trace('SPLINE_COMMIT_FAIL', {errors:payload.errors || []}, false); return; }
    try {
      const engine = shellApi.getRouteEngine?.(), meta = {source:'hud-spline', pipelineRef:payload.pipelineRef || undefined};
      const isCurrent = () => store.getState().mode === 'spline-draw' && store.getState().draft?.points === state.draft.points && shellApi.getRouteEngine?.() === engine && !isCadActive();
      if (engine.executeAsync) { if (!await engine.executeAsync(createCommand(CommandTypes.GUIDE_CREATE, {id:uid('guide'), points:payload.points, guideType:payload.guideType}, meta), {isCurrent})) return; }
      else engine.createGuide(payload.points, payload.guideType, meta);
      store.patch({mode:'idle', draft:null, draftPoints:[], currentPreviewPoint:null, errors:[]});
      trace('SPLINE_COMMIT', {points:payload.points.length, guideType:payload.guideType}, true);
    } catch (error) { store.patch({errors:[message(error)]}); trace('SPLINE_COMMIT_FAIL', {message:message(error)}, false); }
  }

  /** Enter or a double click ends a spline and a row of guide lines. */
  async function finish() {
    const state = store.getState();
    if (state.mode === 'spline-draw') { await finishSpline(); return store.getState().mode === 'idle'; }
    if (state.mode !== 'planar-guide' || state.guideType !== 'POLYLINE' || ownsPoints(state)) return false;
    try { return Boolean(await commit(state, 'POLYLINE', state.draftPoints)); } catch (error) { store.patch({errors:[message(error)]}); return false; }
  }

  return {add, finish, finishSpline, modes};
}
