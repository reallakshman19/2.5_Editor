import {runNativeControllerAction,retireNativeAction,nativeActionPending} from './cad-interactive-transaction.js';
import {cadPointerNdc} from './cad-entity-pick.js';
import {nearestObject,objectUnderPointer} from './cad-pointer-reach.js';
import {cornerStep,extendStep,offsetStep,trimStep} from './cad-line-edit-steps.js';
/**
 * js/renderer/cad-modify-controller.js
 *
 * Interactive CAD Extended Modify Toolset Controller.
 * Manages prompt-guided, multi-step state machines for:
 * - FILLET: Tangent arc or sharp corner join between two lines or polyline sides.
 * - CHAMFER: Beveled segment at distances D1, D2 between two lines or polyline sides.
 * - OFFSET: Concentric / parallel geometry copies at specified distance.
 * - TRIM: Trims geometry at cutting intersection edges.
 * - EXTEND: Extends lines, arcs and polylines to boundary intersections.
 */

import { DeleteEntitiesCommand } from '../../core/commands/cad/index.js';
import {
  CadTransformController,
  CadTransformTool,
} from './cad-transform-controller.js';
import {
  CadBreakJoinController,
  CadBreakJoinTool,
} from './cad-break-join-controller.js';
import {
  CadRoutingModifyController,
  CadRoutingTool,
} from './cad-routing-modify-controller.js';
import {
  CadUtilityToolsController,
  CadUtilityTool,
} from './cad-utility-tools-controller.js';

export const CadModifyTool = Object.freeze({
  FILLET: 'FILLET',
  CHAMFER: 'CHAMFER',
  OFFSET: 'OFFSET',
  TRIM: 'TRIM',
  EXTEND: 'EXTEND',
  MOVE: 'MOVE',
  COPY: 'COPY',
  ROTATE: 'ROTATE',
  SCALE: 'SCALE',
  MIRROR: 'MIRROR',
  STRETCH: 'STRETCH',
  BREAK: 'BREAK',
  JOIN: 'JOIN',
  AUTO_BEND: 'AUTO_BEND',
  AUTO_TEE: 'AUTO_TEE',
  EXPLODE: 'EXPLODE',
  MATCHPROP: 'MATCHPROP',
  DELETE: 'DELETE',
  DIST: 'DIST',
  AREA: 'AREA',
  ARRAY: 'ARRAY',
  SELECTSIMILAR: 'SELECTSIMILAR',
});

export class CadModifyController {
  /**
   * @param {Object} options
   * @param {HTMLElement} [options.container]
   * @param {import('./scene-renderer.js').SceneRenderer} [options.renderer]
   * @param {import('../ui/cad/cad-document-session.js').CadDocumentSession} [options.cadSession]
   * @param {Function} [options.onPromptChange] Callback to update UI status prompt text
   * @param {Function} [options.emit] Custom event emitter
   */
  constructor({
    container = null,
    renderer = null,
    cadSession = null,
    overlay = null,
    gripController = null,
    snapController = null,
    onPromptChange = null,
    onSelectSimilar = null,
    standaloneKeyEvents = true,
    shouldSuppressClick = null,
    emit = null,
  } = {}) {
    this.container = container;
    this.renderer = renderer;
    this.cadSession = cadSession;
    this.overlay = overlay;
    this.gripController = gripController;
    this._snapController = snapController;
    this._standaloneKeyEvents = standaloneKeyEvents !== false;
    this.shouldSuppressClick = shouldSuppressClick;
    this.onPromptChange = onPromptChange || (() => {});
    this.emit = emit || (() => {});

    const subOpts = { container, renderer, cadSession, overlay, gripController, snapController, onPromptChange: (p) => this.onPromptChange(p), onSelectSimilar, emit: this.emit, autoAttach: false, standaloneKeyEvents: false };
    this.transformController = new CadTransformController(subOpts);
    this.breakJoinController = new CadBreakJoinController(subOpts);
    this.routingModifyController = new CadRoutingModifyController(subOpts);
    this.utilityController = new CadUtilityToolsController({
      ...subOpts,
      onPromptChange: (p) => this.onPromptChange(p),
    });

    this.activeTool = null;
    this.step = 0;
    this.pickedEntity1 = null;
    this.pickedEntity2 = null;
    this.targetEntityIds = [];
    this.basePoint = null;

    // Tool parameters (in CAD drawing units, default mm)
    this.params = {
      filletRadius: 50,
      chamferDist1: 50,
      chamferDist2: 50,
      offsetDistance: 100,
    };

    this._boundPointerHandler = null;
    if (this.container) {
      this.attachEvents(this.container);
    }
  }

  attachEvents(container) {
    if (!container || typeof window === 'undefined') return;
    this.detachEvents();
    this.container = container;

    const onPointerClick = (ev) => this.handlePointerClick(ev);
    const onPointerMove = (ev) => this.handlePointerMove(ev);
    const onKeyDown = (ev) => this.handleKeyDown(ev);

    container.addEventListener('click', onPointerClick);
    container.addEventListener('pointermove', onPointerMove);
    if (this._standaloneKeyEvents) window.addEventListener('keydown', onKeyDown);

    this._boundPointerHandler = { onPointerClick, onPointerMove, onKeyDown };
  }

  detachEvents() {
    if (!this._boundPointerHandler) return;
    const { onPointerClick, onPointerMove, onKeyDown } = this._boundPointerHandler;
    if (this.container) {
      this.container.removeEventListener('click', onPointerClick);
      this.container.removeEventListener('pointermove', onPointerMove);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown);
    }
    this._boundPointerHandler = null;
  }

  setParam(name, value) {
    const num = Number(value);
    if (Number.isFinite(num) && num >= 0) {
      this.params[name] = num;
      this._updatePrompt();
    }
  }

  setTool(toolName, options = {}) {
    return this.activateTool(toolName, options);
  }

  activateTool(toolName, options = {}) {
    const upper = String(toolName || '').toUpperCase();
    this.cancelTool();
    if (!Object.values(CadModifyTool).includes(upper)) {
      return false;
    }

    if ([CadTransformTool.MOVE, CadTransformTool.COPY, CadTransformTool.ROTATE, CadTransformTool.SCALE, CadTransformTool.STRETCH, CadTransformTool.MIRROR].includes(upper)) {
      return this.transformController.activateTool(upper, options);
    }
    if ([CadBreakJoinTool.BREAK, CadBreakJoinTool.JOIN].includes(upper)) {
      return this.breakJoinController.activateTool(upper, options);
    }
    if ([CadRoutingTool.AUTO_BEND, CadRoutingTool.AUTO_TEE].includes(upper)) {
      return this.routingModifyController.activateTool(upper, options);
    }
    if ([CadUtilityTool.EXPLODE, CadUtilityTool.MATCHPROP, CadUtilityTool.DIST, CadUtilityTool.AREA, CadUtilityTool.ARRAY, CadUtilityTool.SELECTSIMILAR].includes(upper)) {
      return this.utilityController.activateTool(upper, options);
    }
    if (upper === CadModifyTool.DELETE && (this.cadSession?.selectionManager?.count || 0) > 0) {
      return this.deleteSelection();
    }

    this.activeTool = upper;
    this.pickedEntity1 = null;
    this.pickedEntity2 = null;
    this.basePoint = null;
    this.step = 1;

    if (Number.isFinite(options.radius)) this.params.filletRadius = Math.max(0, options.radius);
    if (Number.isFinite(options.dist1)) this.params.chamferDist1 = Math.max(0, options.dist1);
    if (Number.isFinite(options.dist2)) this.params.chamferDist2 = Math.max(0, options.dist2);
    if (Number.isFinite(options.distance)) this.params.offsetDistance = Math.max(0.1, options.distance);

    if (this.container) {
      this.container.style.cursor = 'crosshair';
    }

    this._updatePrompt();
    this.emit('debug:trace', {
      scope: 'cad-modify',
      event: 'TOOL_ACTIVATE',
      ok: true,
      timestamp: Date.now(),
      details: { tool: this.activeTool, params: { ...this.params } },
    });
    return true;
  }

  _delegates() {
    return [this.transformController, this.breakJoinController, this.routingModifyController, this.utilityController].filter(Boolean);
  }

  cancelTool() {retireNativeAction(this);
    for (const d of this._delegates()) d.cancelTool?.();
    if (!this.activeTool) return;
    const priorTool = this.activeTool;
    this.activeTool = null;
    this.step = 0;
    this.pickedEntity1 = null;
    this.pickedEntity2 = null;
    this.basePoint = null;
    this.targetEntityIds = [];
    this.overlay?.clearPreviewStretch?.();
    this.renderer?.clearSnapGlyph?.();

    if (this.container) {
      this.container.style.cursor = '';
    }

    this.onPromptChange('');
    this.emit('debug:trace', {
      scope: 'cad-modify',
      event: 'TOOL_CANCEL',
      ok: true,
      timestamp: Date.now(),
      details: { tool: priorTool },
    });
  }

  get snapController() {
    return this._snapController;
  }

  set snapController(v) {
    this._snapController = v;
    for (const d of this._delegates()) d.snapController = v;
  }

  isToolActive() {
    return Boolean(this.activeTool || this._delegates().some((d) => d.activeTool));
  }

  getStatusPrompt() {
    const active = this._delegates().find((d) => d.activeTool);
    if (active) return active.getStatusPrompt();
    if (!this.activeTool) return '';
    switch (this.activeTool) {
      case CadModifyTool.MOVE:
        if (this.step === 0) return 'MOVE: Select objects to move, then click base point';
        if (this.step === 1) return 'MOVE: Specify base point';
        return 'MOVE: Specify second point or displacement';
      case CadModifyTool.FILLET:
        return this.step === 1
          ? `FILLET (R=${this.params.filletRadius}): Select first line or polyline side`
          : `FILLET (R=${this.params.filletRadius}): Select second line or side to connect`;
      case CadModifyTool.CHAMFER:
        return this.step === 1
          ? `CHAMFER (D1=${this.params.chamferDist1}, D2=${this.params.chamferDist2}): Select first line or polyline side`
          : `CHAMFER: Select second line or side to bevel`;
      case CadModifyTool.OFFSET:
        return this.step === 1
          ? `OFFSET (D=${this.params.offsetDistance}): Select entity to offset`
          : `OFFSET: Click on side to place offset`;
      case CadModifyTool.TRIM:
        return `TRIM: Click section of entity to cut`;
      case CadModifyTool.EXTEND:
        return `EXTEND: Click the end of a line, arc or polyline to extend`;
      case CadModifyTool.DELETE:
        return `DELETE: Click entity to erase [Esc: Cancel]`;
      default:
        return '';
    }
  }

  _updatePrompt() {
    this.onPromptChange(this.getStatusPrompt());
  }

  _resolveNearbyEntity(pt) { return nearestObject(this, pt, 250); }
  _pickEntityAt(ev, fallbackWorldPt = null) { return objectUnderPointer(this, ev, fallbackWorldPt, 250); }

  _pickWorldPoint(ev, planeZ = 0) {
    if (!this.renderer || !this.container) return null;
    const ndc=cadPointerNdc(ev,this.renderer,this.container);
    if(!ndc)return null;
    const {x:ndcX,y:ndcY,rect}=ndc;
    return this.renderer.pickPlane ? this.renderer.pickPlane(ndcX, ndcY, planeZ) : null;
  }

  handlePointerClick(ev) {
    if(this.shouldSuppressClick?.()){ev?.stopPropagation?.();return;}
    if (this.transformController?.activeTool) {
      this.transformController.handlePointerClick(ev);
      ev.stopPropagation();
      return;
    }
    for (const d of [this.breakJoinController, this.routingModifyController, this.utilityController]) {
      if (d?.activeTool) { d.handlePointerClick(ev); return; }
    }

    if (!this.activeTool || !this.cadSession?.hasDocument?.()) return;
    if (ev.target?.closest?.('.hud-overlay, .masterdb-popup-portal, .hifi-layer-panel, #hifi-cad-cmdbar')) return;

    const rawPt = this._pickWorldPoint(ev, 0);
    if(!rawPt){this.onPromptChange('Choose a visible point on the working plane.');return;}
    // The click shows the object and the side that are meant. A snapped point would lie on the object or on a crossing.
    this.processAction(this._pickEntityAt(ev, rawPt), rawPt);
    ev.stopPropagation();
  }

  processAction(hitEntity, clickPoint) {
    for (const d of [this.breakJoinController, this.routingModifyController, this.utilityController]) {
      if (d?.activeTool) return d.processAction(hitEntity, clickPoint);
    }
    return runNativeControllerAction(this,this._processActionSteps(hitEntity,clickPoint));
  }
  *_processActionSteps(hitEntity,clickPoint){
    if (!this.activeTool || !this.cadSession?.hasDocument?.()) return null;

    const target = hitEntity || (this.activeTool !== CadModifyTool.OFFSET || this.step === 1 ? this._resolveNearbyEntity(clickPoint) : null);
    switch (this.activeTool) {
      case CadModifyTool.FILLET:
        return yield* cornerStep(this, target, clickPoint);
      case CadModifyTool.CHAMFER:
        return yield* cornerStep(this, target, clickPoint);
      case CadModifyTool.OFFSET:
        return yield* offsetStep(this, target, clickPoint);
      case CadModifyTool.TRIM:
        return yield* trimStep(this, target, clickPoint);
      case CadModifyTool.EXTEND:
        return yield* extendStep(this, target, clickPoint);
      case CadModifyTool.DELETE:
        return yield* this._processDelete(target);
      default:
        return null;
    }
  }

  *_processDelete(entity) {
    if (!entity) { this.onPromptChange('DELETE: No object here. Click the object to erase [Esc: Cancel]'); return null; }
    const res = yield* this._execModify(new DeleteEntitiesCommand([entity.id]), 'DELETE_SELECTION_COMMIT', { count: 1, ids: [entity.id] });
    if (res.ok) {
      this.cadSession.selectionManager?.remove?.([entity.id]);
      this.gripController?.clearSelection?.();
      this.onPromptChange(`Deleted ${entity.type}. Click next entity to delete [Esc: Cancel]`);
    }
    return res;
  }

  handlePointerMove(ev) {
    for (const d of this._delegates()) if (d.activeTool) d.handlePointerMove(ev);
  }

  deleteSelection() {return runNativeControllerAction(this,this._deleteSelectionSteps());}
  *_deleteSelectionSteps() {
    if (!this.cadSession?.hasDocument?.()) return null;
    const ids = this.cadSession.selectionManager?.getIds() || [];
    if (!ids.length) return null;

    try {
      const cmd = new DeleteEntitiesCommand(ids);
      const res = yield cmd;
      // The session prunes deleted IDs at acknowledgement. Preserve any
      // newer selection made while the worker was executing the deletion.
      const remaining=(this.cadSession.selectionManager?.getIds()||[]).filter(id=>!ids.includes(id)&&this.cadSession.getEntity(id));
      this.cadSession.selectionManager?.select(remaining);
      this.renderer?.highlightEntityIds?.(remaining);
      this.renderer?.clearSnapGlyph?.();
      if(remaining.length)this.gripController?.setSelectedEntities?.(remaining.map(id=>this.cadSession.getEntity(id)),this.cadSession.document);
      else this.gripController?.clearSelection();
      this.emit('debug:trace', {
        scope: 'cad-modify',
        event: 'DELETE_SELECTION_COMMIT',
        ok: true,
        timestamp: Date.now(),
        details: { count: ids.length, ids },
      });
      this.onPromptChange(`Deleted ${ids.length} entity(s)`);
      return { ok: true, ...res };
    } catch (err) {
      const msg = err?.message || String(err);
      this.emit('debug:trace', { scope: 'cad-modify', event: 'DELETE_SELECTION_FAIL', ok: false, timestamp: Date.now(), details: { message: msg, ids } });
      this.onPromptChange(`DELETE error: ${msg}`);
      return { ok: false, error: msg };
    }
  }

  handleEntityClick(entity, pickPoint = null) {
    return this.processAction(entity, pickPoint);
  }

  handleCanvasClick(worldPoint) {
    return this.processAction(null, worldPoint);
  }

  *_execModify(cmd, eventName, details) {
    try {
      const res = yield cmd;
      this.emit('debug:trace', { scope: 'cad-modify', event: eventName, ok: true, timestamp: Date.now(), details });
      return { ok: true, ...res };
    } catch (err) {
      this.onPromptChange(`${cmd.name} error: ${err.message}`);
      return { ok: false, error: err.message };
    }
  }

  handleKeyDown(ev) {
    if (ev.defaultPrevented) return;
    if (this.transformController?.activeTool) {
      this.transformController.handleKeyDown(ev);
    }
    for (const d of [this.breakJoinController, this.routingModifyController, this.utilityController]) {
      if (d?.activeTool && d.handleKeyDown(ev)) return;
    }
    const isTyping = /input|textarea|select/i.test(ev.target?.tagName || '');
    if (ev.key === 'Escape') {
      if (this.isToolActive()) {
        this.cancelTool();
        ev.preventDefault?.();
        ev.stopPropagation?.();
      }
    } else if (!isTyping && this.activeTool && (ev.key === '+' || ev.key === '=' || ev.key === '-')) {
      const delta = ev.key === '-' ? -10 : 10;
      if (this.activeTool === CadModifyTool.FILLET) this.setParam('filletRadius', Math.max(0, this.params.filletRadius + delta));
      else if (this.activeTool === CadModifyTool.OFFSET) this.setParam('offsetDistance', Math.max(1, this.params.offsetDistance + delta));
      else if (this.activeTool === CadModifyTool.CHAMFER) {
        this.setParam('chamferDist1', Math.max(0, this.params.chamferDist1 + delta));
        this.setParam('chamferDist2', Math.max(0, this.params.chamferDist2 + delta));
      }
      ev.preventDefault?.();
    } else if (ev.key === 'Delete' || ev.key === 'Backspace') {
      if (!isTyping && this.cadSession?.hasDocument?.()) {
        const res = this.deleteSelection();
        if (res) { ev.preventDefault?.(); ev.stopPropagation?.(); }
      }
    }
  }

  destroy() {
    for (const d of this._delegates()) d.destroy?.();
    this.cancelTool();
    this.detachEvents();
  }
}
