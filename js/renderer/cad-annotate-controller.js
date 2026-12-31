import {runNativeControllerAction,retireNativeAction,queueNativeControllerInput} from './cad-interactive-transaction.js';
import {cadPointerNdc} from './cad-entity-pick.js';
import {nearestObject,pointerReach} from './cad-pointer-reach.js';
/**
 * js/renderer/cad-annotate-controller.js
 *
 * Interactive 2D CAD Dimensioning & Annotations Controller.
 * - DIM_LINEAR: Horizontal / Vertical orthogonal distance dimensions.
 * - DIM_ALIGNED: True aligned segment distance dimensions.
 * - DIM_RADIUS, DIM_DIAMETER: Circle / Arc radial callout dimensions.
 * - DIM_ANGULAR, DIM_ORDINATE: see cad-dimension-steps.js.
 * - MTEXT: Planar multi-line note annotations (editable in Inspector).
 *
 * Commits native DXF DIMENSION (with anonymous *D<n> blocks) and MTEXT
 * entities via AddEntityCommand for full Undo/Redo, spatial picking, and DXF export.
 */

import { DxfEntity } from '../../formats/dxf/model/dxf-entity.js';
import { AddEntityCommand, CompositeCadCommand } from '../../core/commands/cad/index.js';
import {nativeHatchBoundary,findHatchBoundary} from '../../geometry/cad/hatch-from-entity.js';
import {linearDimensionEntity,linearDimensionLayout,radiusDimensionEntity,radiusDimensionLayout} from '../../geometry/cad/dimension-layout.js';
import {followingText} from '../../geometry/cad/dimension-measure.js';
import {newTextHeight,noteTextHeight} from '../../geometry/cad/dimension-size.js';
import {currentStyles} from '../../geometry/cad/drawing-setup.js';
import {leaderEntity,noteEntity} from '../../geometry/cad/note-layout.js';
import {DIMENSION_STEPS,previewStrokes} from './cad-dimension-steps.js';
import {formatDimensionLength} from '../../core/geometry/cad-unit-format.js';
import { CadInlineTextPrompt } from '../ui/cad/cad-inline-text-prompt.js';

export const CadAnnotateTool = Object.freeze({
  DIM_LINEAR: 'DIM_LINEAR',
  DIM_ALIGNED: 'DIM_ALIGNED',
  DIM_RADIUS: 'DIM_RADIUS',
  DIM_DIAMETER: 'DIM_DIAMETER',
  DIM_ANGULAR: 'DIM_ANGULAR',
  DIM_ORDINATE: 'DIM_ORDINATE',
  MTEXT: 'MTEXT',
  LEADER: 'LEADER',
  HATCH: 'HATCH',
});

export class CadAnnotateController {
  constructor({
    container = null,
    renderer = null,
    cadSession = null,
    gripController = null,
    snapController = null,
    onPromptChange = null,
    emit = null,
    standaloneKeyEvents = true,
  } = {}) {
    this.container = container;
    this.renderer = renderer;
    this.cadSession = cadSession;
    this.gripController = gripController;
    this.snapController = snapController;
    this.onPromptChange = onPromptChange || (() => {});
    this.emit = emit || (() => {});
    this._standaloneKeyEvents = standaloneKeyEvents !== false;

    this.activeTool = null;
    this.points = [];
    this.targetCurve = null;
    this.sides = []; // of an angle
    this.zero = null; // of ordinates
    this._typedHeight = null; // {document, height}: a dimension height that was typed holds for this drawing
    this._typedNote = null; // the same for notes and leaders
    this.mtextText = 'PIPE NOTE';
    this.leaderText = 'NOTE';
    this.pendingText = 'PIPE NOTE';
    this._explicitMtext = false;
    this._explicitLeader = false;
    this.unitSuffix = 'mm';
    this.unitExplicit = false;
    this.hatchPattern = 'ANSI31'; this.hatchSolid = false; this.hatchAngle = 45; this.hatchScale = 1;
    this._textPrompt = this.container ? new CadInlineTextPrompt({ container: this.container }) : null;

    this.THREE = renderer?.getThree?.() || renderer?._three || (typeof window !== 'undefined' && window.THREE) || null;
    this._previewGroup = null;
    this._initPreviewGroup();

    this._boundHandlers = null;
    if (this.container) this.attachEvents(this.container);
  }

  _initPreviewGroup() {
    if (!this.THREE || !this.renderer) return;
    this._previewGroup = new this.THREE.Group();
    this._previewGroup.name = 'CadAnnotatePreview';
    this._previewGroup.visible = false;
    this.renderer.addOverlayGroup?.(this._previewGroup,{cadOnly:true});
  }

  attachEvents(container) {
    if (!container || typeof window === 'undefined') return;
    this.detachEvents();
    this.container = container;
    this._boundHandlers = {
      click: (ev) => this.handlePointerClick(ev),
      move: (ev) => this.handlePointerMove(ev),
      keydown: (ev) => this.handleKeyDown(ev),
    };
    container.addEventListener('click', this._boundHandlers.click);
    container.addEventListener('pointermove', this._boundHandlers.move);
    if (this._standaloneKeyEvents) window.addEventListener('keydown', this._boundHandlers.keydown);
  }

  detachEvents() {
    if (!this._boundHandlers) return;
    if (this.container) {
      this.container.removeEventListener('click', this._boundHandlers.click);
      this.container.removeEventListener('pointermove', this._boundHandlers.move);
    }
    if (typeof window !== 'undefined') window.removeEventListener('keydown', this._boundHandlers.keydown);
    this._boundHandlers = null;
  }

  isToolActive() {
    return Boolean(this.activeTool);
  }

  _dimensionText(value){return formatDimensionLength(value,this.cadSession?.document,this.unitExplicit?this.unitSuffix:'doc');}

  setPendingText(toolName, text) {
    const clean = String(text || '').trim() || 'NOTE';
    const up = String(toolName || '').toUpperCase();
    if (up === CadAnnotateTool.LEADER) { this.leaderText = clean; this._explicitLeader = true; }
    else { this.mtextText = clean; this.pendingText = clean; this._explicitMtext = true; }
    this._updatePrompt();
  }

  activateTool(toolName, options = {}) {retireNativeAction(this);
    const upper = String(toolName || '').toUpperCase();
    if (!Object.values(CadAnnotateTool).includes(upper)) {
      this.cancelTool();
      return false;
    }
    this.activeTool = upper;
    this.points = [];
    this.targetCurve = null;
    this.sides = []; this.zero = null;
    this._explicitMtext = false;
    this._explicitLeader = false;
    if (Number.isFinite(options.height) && options.height > 0) { if (upper.startsWith('DIM_')) this.setDimensionTextHeight(options.height); else this.setNoteTextHeight(options.height); }
    if (typeof options.text === 'string' && options.text.trim()) this.setPendingText(upper, options.text);
    if (typeof options.unitSuffix === 'string') { this.unitSuffix = options.unitSuffix; this.unitExplicit = true; } else { this.unitExplicit = false; }
    if (this.container) this.container.style.cursor = 'crosshair';
    this._updatePrompt();
    this.emit('debug:trace', { scope: 'cad-annotate', event: 'TOOL_ACTIVATE', ok: true, timestamp: Date.now(), details: { tool: upper } });
    return true;
  }

  cancelTool() {retireNativeAction(this);
    this._textPrompt?.close?.();
    if (!this.activeTool) return;
    const prior = this.activeTool;
    this.activeTool = null;
    this.points = [];
    this.targetCurve = null;
    this.sides = []; this.zero = null;
    this._clearPreview();
    this.renderer?.clearSnapGlyph?.();
    if (this.container) this.container.style.cursor = '';
    this.onPromptChange('');
    this.emit('debug:trace', { scope: 'cad-annotate', event: 'TOOL_CANCEL', ok: true, timestamp: Date.now(), details: { tool: prior } });
  }

  _updatePrompt() {
    if (!this.activeTool) return;
    if (this.activeTool === CadAnnotateTool.MTEXT) {
      this.onPromptChange(`MTEXT ("${this.mtextText}"): Click text point [type text or T=.. in CMD, Esc: Cancel]`);
    } else if (this.activeTool === CadAnnotateTool.LEADER) {
      this.onPromptChange(this.points.length === 0
        ? `LEADER ("${this.leaderText}"): Click arrow tip point [Esc: Cancel]`
        : `LEADER ("${this.leaderText}"): Click landing point [Esc: Cancel]`);
    } else if (this.activeTool === CadAnnotateTool.HATCH) {
      const pat = this.hatchSolid ? 'SOLID' : this.hatchPattern;
      this.onPromptChange(`HATCH (${pat}): Click inside or on closed Polyline / Circle [SOLID|ANSI31, Esc: Cancel]`);
    } else if (DIMENSION_STEPS[this.activeTool]) {
      this.onPromptChange(DIMENSION_STEPS[this.activeTool].prompt(this));
    } else if (this._isRadial()) {
      const [name, what] = this.activeTool === CadAnnotateTool.DIM_DIAMETER ? ['DIM DIAMETER', 'diameter'] : ['DIM RADIUS', 'radius'];
      this.onPromptChange(this.targetCurve
        ? `${name}: Click leader text location [Esc: Cancel]`
        : `${name}: Click a Circle or Arc to measure ${what} [Esc: Cancel]`);
    } else {
      const n = this.points.length;
      if (n === 0) this.onPromptChange(`${this.activeTool}: Specify first extension origin (O-Snap) [Esc: Cancel]`);
      else if (n === 1) this.onPromptChange(`${this.activeTool}: Specify second extension origin [Esc: Cancel]`);
      else this.onPromptChange(`${this.activeTool}: Click dimension line placement [Esc: Cancel]`);
    }
  }

  _pickWorldPoint(ev, planeZ = 0) {
    if (!this.renderer || !this.container) return null;
    const ndc=cadPointerNdc(ev,this.renderer,this.container);
    if(!ndc)return null;
    const {x:ndcX,y:ndcY,rect}=ndc;
    return this.renderer.pickPlane ? this.renderer.pickPlane(ndcX, ndcY, planeZ) : null;
  }

  _isRadial() { return this.activeTool === CadAnnotateTool.DIM_RADIUS || this.activeTool === CadAnnotateTool.DIM_DIAMETER; }
  _findNearbyCurve(pt) { return nearestObject(this, pt, 280, (ent) => ['CIRCLE', 'ARC'].includes(ent.type)); }

  handlePointerMove(ev) {
    if (!this.activeTool || !this.cadSession?.hasDocument?.()) return;
    const rawPt = this._pickWorldPoint(ev, 0);
    if (!rawPt) return;
    const shiftKey = Boolean(ev?.shiftKey);
    const shouldResolve = this.snapController?.shouldResolvePoint?.(shiftKey) ?? this.snapController?.isSnapEnabled?.();
    const snap = shouldResolve ? this.snapController.resolveSnap(rawPt, this.points[0], { shiftKey }) : null;
    this.snapController?.updateSnapbarUI?.(snap ?? { point: rawPt });
    const pt = snap?.point || rawPt;
    if (snap?.isObjectSnap || snap?.isConstrained) this.renderer?.setSnapGlyph?.(snap);
    else this.renderer?.clearSnapGlyph?.();

    if ((this.activeTool === CadAnnotateTool.DIM_LINEAR || this.activeTool === CadAnnotateTool.DIM_ALIGNED) && this.points.length === 2) {
      const geom = this._computeDimGeometry(this.activeTool, this.points[0], this.points[1], pt);
      if (geom) this._renderDimPreview(geom);
    } else if (this.activeTool === CadAnnotateTool.LEADER && this.points.length === 1) {
      this._renderPreviewLines([[this.points[0], pt]]);
    } else if (this._isRadial() && this.targetCurve) {
      this._renderPreviewLines(previewStrokes(radiusDimensionEntity(this._computeRadiusDimGeometry(this.targetCurve, pt), '0', this._dimensionStyle().follow)));
    } else if (DIMENSION_STEPS[this.activeTool]) {
      const next = DIMENSION_STEPS[this.activeTool].preview(this, pt);
      if (next) this._renderPreviewLines(previewStrokes(next));
    }
  }

  handlePointerClick(ev) {
    if (!this.activeTool || !this.cadSession?.hasDocument?.()) return;
    if (ev.target?.closest?.('.hud-overlay, .masterdb-popup-portal, .hifi-layer-panel, #hifi-cad-cmdbar, .cad-inline-text-prompt')) return;
    const rawPt = this._pickWorldPoint(ev, 0);
    if(!rawPt){this.onPromptChange('Choose a visible point on the working plane.');return;}
    const shiftKey = Boolean(ev?.shiftKey);
    const shouldResolve = this.snapController?.shouldResolvePoint?.(shiftKey) ?? this.snapController?.isSnapEnabled?.();
    const snap = shouldResolve ? this.snapController.resolveSnap(rawPt, this.points[0], { shiftKey }) : null;
    const pt = snap?.point || rawPt;
    if (this.activeTool === CadAnnotateTool.MTEXT && !this._explicitMtext && this._textPrompt) {
      const rect = this.container.getBoundingClientRect();
      this._textPrompt.open({
        screenX: ev.clientX - rect.left + 8, screenY: ev.clientY - rect.top + 8,
        worldPt: pt, renderer: this.renderer,
        initialText: this.mtextText, multiline: true, title: 'MTEXT Annotation',
        onCommit: (txt) => { this.mtextText = txt; this.processAction(pt, null, { text: txt }); },
      });
      ev.stopPropagation();
      return;
    }
    if (this.activeTool === CadAnnotateTool.LEADER && this.points.length === 1 && !this._explicitLeader && this._textPrompt) {
      const rect = this.container.getBoundingClientRect();
      this._textPrompt.open({
        screenX: ev.clientX - rect.left + 8, screenY: ev.clientY - rect.top + 8,
        worldPt: pt, renderer: this.renderer,
        initialText: this.leaderText, multiline: false, title: 'LEADER Callout',
        onCommit: (txt) => { this.leaderText = txt; this.processAction(pt, null, { text: txt }); },
        onCancel: () => { this.points = []; this._clearPreview(); this._updatePrompt(); },
      });
      ev.stopPropagation();
      return;
    }
    let target = null;
    if (this._isRadial() && !this.targetCurve) target = this._findNearbyCurve(rawPt);
    else if (DIMENSION_STEPS[this.activeTool]) target = DIMENSION_STEPS[this.activeTool].target?.(this, rawPt) ?? null;
    else if (this.activeTool === CadAnnotateTool.HATCH) target = this._findNearbyBoundary(rawPt);
    this.processAction(pt, target);
    ev.stopPropagation();
  }

  processAction(point, hitEntity = null, options = {}) {
    const p={...point},id=hitEntity?.id,input={...options};
    return queueNativeControllerInput(this,()=>{
      const target=id?this.cadSession.getEntity(id):hitEntity;
      if(id&&(!target||target.state?.deleted)){
        this.onPromptChange('Selected annotation target is no longer available.');
        return null;
      }
      return runNativeControllerAction(this,this._processActionSteps(p,target,input));
    });
  }
  placeLeader(tip, landing, text, height) {
    const start={...tip},end={...landing};
    return queueNativeControllerInput(this,()=>runNativeControllerAction(this,this._placeLeaderSteps(start,end,text,height)));
  }

  *_placeLeaderSteps(tip, landing, text, height) {
    const result=yield* this._commitLeader(tip,landing,text,height);
    this.points=[];
    this._clearPreview();
    return result;
  }

  *_processActionSteps(point, hitEntity = null, options = {}) {
    if (!this.activeTool || !this.cadSession?.hasDocument?.()) return null;
    const p = { x: point.x, y: point.y, z: point.z ?? 0 };

    if (this.activeTool === CadAnnotateTool.MTEXT) {
      const text = options.text || this.mtextText;
      const height = options.height || this.noteTextHeight([p]);
      return yield* this._commitMText(p, text, height);
    }

    if (this.activeTool === CadAnnotateTool.LEADER) {
      this.points.push(p);
      if (this.points.length < 2) {
        this._updatePrompt();
        return { step: 2, point: p };
      }
      const [tip, landing] = this.points;
      return yield* this._placeLeaderSteps(tip,landing,options.text||this.leaderText,options.height||this.noteTextHeight());
    }

    if (this.activeTool === CadAnnotateTool.HATCH) {
      const boundaryEnt = hitEntity ? (nativeHatchBoundary(hitEntity)?hitEntity:null) : this._findNearbyBoundary(p);
      if (!boundaryEnt) {
        this.onPromptChange('HATCH: No closed Circle or Polyline boundary found at cursor.');
        return { ok: false, error: 'No closed boundary found' };
      }
      return yield* this._commitHatchFromEntity(boundaryEnt, options);
    }

    if (DIMENSION_STEPS[this.activeTool]) {
      const res = yield* DIMENSION_STEPS[this.activeTool].step(this, p, hitEntity);
      if (res?.ok) this._clearPreview();
      return res;
    }

    if (this._isRadial()) {
      if (!this.targetCurve) {
        const curve = (hitEntity && ['CIRCLE', 'ARC'].includes(hitEntity.type)) ? hitEntity : this._findNearbyCurve(p);
        if (!curve) {
          this.onPromptChange(`${this.activeTool.replace('_', ' ')}: No Circle or Arc found at cursor.`);
          return null;
        }
        this.targetCurve = curve;
        this._updatePrompt();
        return { step: 2, entityId: curve.id };
      }
      const res = yield* this._commitRadiusDim(this.targetCurve, p);
      this.targetCurve = null;
      this._clearPreview();
      return res;
    }

    // DIM_LINEAR / DIM_ALIGNED (3-click)
    this.points.push(p);
    if (this.points.length < 3) {
      this._updatePrompt();
      return { step: this.points.length + 1, point: p };
    }
    const [p1, p2, p3] = this.points;
    const res = yield* this._commitLinearOrAlignedDim(this.activeTool, p1, p2, p3);
    this.points = [];
    this._clearPreview();
    return res;
  }

  /** Text height of the next dimension: the typed one, else by the scale of the drawing. */
  dimensionTextHeight(points = this.points) {
    const doc = this.cadSession?.document;
    return doc && this._typedHeight?.document === doc.id ? this._typedHeight.height : newTextHeight(doc, this.cadSession?.renderModel?.bounds, points);
  }
  setDimensionTextHeight(height) { this._typedHeight = height > 0 && this.cadSession?.document ? { document: this.cadSession.document.id, height } : null; }
  /** Text height of the next note or leader: by the same rule, so that all text of a drawing suits one sheet. */
  noteTextHeight(points = this.points) {
    const doc = this.cadSession?.document;
    return doc && this._typedNote?.document === doc.id ? this._typedNote.height : noteTextHeight(doc, this.cadSession?.renderModel?.bounds, points);
  }
  setNoteTextHeight(height) { this._typedNote = height > 0 && this.cadSession?.document ? { document: this.cadSession.document.id, height } : null; }
  _noteStyle() { return currentStyles(this.cadSession?.document).text?.name || null; }
  _dimensionStyle() { return { textHeight: (points) => this.dimensionTextHeight(points), format: (value) => this._dimensionText(value), follow: { ...followingText(this.cadSession?.document, this.unitExplicit ? this.unitSuffix : 'doc'), styleName: currentStyles(this.cadSession?.document).dim?.name } }; }
  _computeDimGeometry(mode, p1, p2, p3) { return linearDimensionLayout(mode, p1, p2, p3, this._dimensionStyle()); }
  _computeRadiusDimGeometry(curve, p3) { return radiusDimensionLayout(curve, p3, { ...this._dimensionStyle(), across: this.activeTool === CadAnnotateTool.DIM_DIAMETER }); }

  *_commitLinearOrAlignedDim(mode, p1, p2, p3) {
    const g = this._computeDimGeometry(mode, p1, p2, p3);
    if (!g) {
      this.onPromptChange(`${mode}: Zero-length measurement skipped.`);
      return { ok: false, error: 'Zero-length measurement' };
    }
    const layerId = this.cadSession.activeLayer || '0';
    const dim = linearDimensionEntity(mode, p1, p2, g, layerId, this._dimensionStyle().follow);
    return yield* this._commitEntity(dim, 'DIM_COMMIT', { mode, text: g.text, value: g.value, rotDeg: g.rotDeg });
  }

  *_commitRadiusDim(curve, p3) {
    const g = this._computeRadiusDimGeometry(curve, p3);
    const layerId = this.cadSession.activeLayer || '0';
    const dim = radiusDimensionEntity(g, layerId, this._dimensionStyle().follow);
    return yield* this._commitEntity(dim, g.across ? 'DIM_DIAMETER_COMMIT' : 'DIM_RADIUS_COMMIT', { text: g.text, radius: g.r });
  }

  *_commitMText(pt, text, height) {
    const mtext = noteEntity(pt, text, height, this.cadSession.activeLayer || '0', this._noteStyle());
    return yield* this._commitEntity(mtext, 'MTEXT_COMMIT', { text: mtext.attributes.text, height: mtext.attributes.height });
  }

  _findNearbyBoundary(pt){return findHatchBoundary(pt,this.cadSession,pointerReach(this,280));}

  *_commitLeader(tip, landing, text, height) {
    const cleanText = String(text || 'NOTE'), { leader, note: mtext } = leaderEntity(tip, landing, cleanText, height || this.noteTextHeight([tip, landing]), this.cadSession.activeLayer || '0', this._noteStyle());
    try {
      const cmd = new CompositeCadCommand([new AddEntityCommand(leader), new AddEntityCommand(mtext)], 'ADD_LEADER', 'Create Leader Callout');
      const res = yield cmd;
      const [createdLeader,createdText]=res.createdEntities;
      this.cadSession.selectionManager?.select?.([createdLeader.id, createdText.id]);
      this.gripController?.setSelectedEntities?.([createdLeader, createdText], this.cadSession.document);
      this.onPromptChange(`LEADER created ("${cleanText}"). Click arrow tip for next [Esc: Cancel]`);
      return { ok: true, entity: createdLeader, textEntity: createdText, entities: [createdLeader, createdText], renderModel: res.renderModel };
    } catch (err) {
      this.onPromptChange(`Leader error: ${err.message}`);
      return { ok: false, error: err.message };
    }
  }

  *_commitHatchFromEntity(entity, options = {}) {
    const layerId = this.cadSession.activeLayer || entity.layerId || '0';
    const g = entity.geometry || {};
    const native=nativeHatchBoundary(entity);if(!native){this.onPromptChange('Choose a valid closed planar boundary.');return {ok:false,error:'No closed planar boundary'};}
    const isSolid = options.isSolid != null ? Boolean(options.isSolid) : this.hatchSolid;
    const patternName = String(options.patternName || (isSolid ? 'SOLID' : this.hatchPattern));
    const hatch = new DxfEntity({
      type: 'HATCH',
      layerId,
      geometry: { boundaries: [native.boundary], elevation: native.elevation },
      attributes: { patternName, isSolid, scale: Number(options.scale ?? this.hatchScale ?? 1) || 1, angle: Number(options.angle ?? this.hatchAngle ?? 45) },
      state: { generated: true, modified: true },
    });
    return yield* this._commitEntity(hatch, 'HATCH_COMMIT', { patternName, isSolid });
  }

  *_commitEntity(entity, eventName, details) {
    try {
      const res = yield new AddEntityCommand(entity);
      entity=res.createdEntities[0]||entity;
      if (this.cadSession.selectionManager) {
        this.cadSession.selectionManager.select([entity.id]);
        this.gripController?.setSelectedEntities?.([entity], this.cadSession.document);
      }
      this.emit('debug:trace', { scope: 'cad-annotate', event: eventName, ok: true, timestamp: Date.now(), details: { entityId: entity.id, ...details } });
      this.onPromptChange(`${entity.type} created: ${details.text || entity.id}. Click to place another [Esc: Cancel]`);
      return { ok: true, entity, renderModel: res.renderModel, ...details };
    } catch (err) {
      this.onPromptChange(`Annotation error: ${err.message}`);
      return { ok: false, error: err.message };
    }
  }

  handleKeyDown(ev) {
    if (ev.key === 'Escape' && this.activeTool) {
      this.cancelTool();
      ev.preventDefault?.();
      ev.stopPropagation?.();
      return true;
    }
    return false;
  }

  _renderDimPreview(g) {
    this._renderPreviewLines([
      [g.p1, g.extEnd1], [g.p2, g.extEnd2], [g.ext1, g.ext2], [g.tA1, g.tA2], [g.tB1, g.tB2],
    ]);
  }

  _renderPreviewLines(pairs) {
    if (!this.THREE || !this._previewGroup) return;
    this._clearPreview();
    const positions = [];
    for (const [a, b] of pairs) positions.push(a.x, a.y, (a.z ?? 0) + 1, b.x, b.y, (b.z ?? 0) + 1);
    const geom = new this.THREE.BufferGeometry();
    geom.setAttribute('position', new this.THREE.Float32BufferAttribute(positions, 3));
    const mat = new this.THREE.LineBasicMaterial({ color: 0x38bdf8, depthTest: false });
    this._previewGroup.add(new this.THREE.LineSegments(geom, mat));
    this._previewGroup.visible = true;
    this.renderer?.renderNow?.();
  }

  _clearPreview() {
    if (!this._previewGroup) return;
    while (this._previewGroup.children.length > 0) {
      const c = this._previewGroup.children[0];
      this._previewGroup.remove(c);
      c.geometry?.dispose?.();
      c.material?.dispose?.();
    }
    this._previewGroup.visible = false;
  }

  destroy() {
    this.cancelTool();
    this._textPrompt?.close?.();
    this.detachEvents();
    if (this._previewGroup && this.renderer) this.renderer.removeOverlayGroup?.(this._previewGroup);
  }
}
