// What the tool that is running can do now: finish, take its last point back, or end. The menu of the right button asks here.
import {undoSplinePoint} from './hud-spline-professional.js';

export function createToolActions({store, shellApi, pathOwner, ready, patchDraft, patchLine, undoPolyline, finishPolyline, finishSpline, finishGuide, finishPath, cancel}) {
  // What a tool made is known by the number of undo steps. `before` has the points to go back to when such a step is taken back,
  // `carried` the points from which a tool goes on by itself; nobody clicked those.
  const steps = () => shellApi.getRouteEngine?.()?.getState?.().history?.undoStack?.length || 0;
  let first = 0, carried = null, before = new Map();

  function actions() {
    const state = store.getState(), draft = state.draft || {}, points = state.draftPoints || [], owner = pathOwner(state), more = steps() > first;
    if (!state.visible || ['idle', 'cad-tool', 'external-edit'].includes(state.mode) || !ready()) return null;
    const line = state.mode === 'line-draw', spline = state.mode === 'spline-draw', drawn = spline || state.mode === 'polyline-draw', clear = {currentPreviewPoint:null, errors:[]};
    const count = drawn ? draft.points?.length || 0 : owner?.pointer ? 0 : points.length, clicked = count > 0 && (drawn || points !== carried);
    const back = async () => {
      const at = steps(), was = before.get(at);
      if (!await shellApi.getRouteEngine().undoAsync()) return;
      before.delete(at);owner?.undone?.();
      if (store.getState().mode !== state.mode) return;
      if (line) { if (was) patchLine({...was, newLine:!was.routeId, previewPoint:null, awaitingAnchorClick:!was.anchorPoint}); }
      else if (!owner?.pointer) { const list = was || []; carried = before.has(steps()) ? list : null; store.patch({draftPoints:list, ...clear}); }
      shellApi.setViewerStatus?.('The last step is taken back', 'ok');
    };
    let undo = more ? back : null, finish = null;
    if (drawn) undo = count ? (spline ? () => patchDraft(undoSplinePoint(store.getState().draft || {})) : undoPolyline) : null;
    else if (clicked) undo = () => store.patch({draftPoints:points.slice(0, -1), ...clear});
    else if (line && !more && !draft.routeId && draft.anchorPoint && !state.awaitingAnchorClick) undo = () => patchLine({anchorPoint:null, previewPoint:null, awaitingAnchorClick:true});
    if (drawn) finish = count > 1 ? (spline ? finishSpline : finishPolyline) : null;
    else if (owner?.finish && count) finish = owner.finish(points) ? finishPath : null;
    else if (owner && count) finish = clicked ? null : finishPath;
    else if (count) finish = state.guideType === 'POLYLINE' && count > 1 ? finishGuide : null;
    else if (more) finish = cancel;
    return {finish, undo, cancel};
  }
  return {
    actions,
    /** Another tool begins. */
    started() { first = steps(); before = new Map(); carried = null; },
    /** A step was made: `points` is where the tool stood before its last click. */
    made(points) { before.set(steps(), points); },
    carry(points) { carried = points; return points; },
  };
}
