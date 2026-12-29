import {addGenerated} from './generated-entity.js';
import {cornerArm,cornerCut,planJoinedCorner,planPolylineCorner} from './corner-plan.js';
import {validateRemoval} from '../native-reference-validation.js';
/**
 * core/commands/cad/edit-commands/fillet-offset-commands.js
 *
 * Native CAD Fillet, Chamfer and Offset Commands.
 * - FilletCommand: Connects two non-parallel lines or polyline sides with an arc of specified radius (or sharp corner if radius=0).
 * - ChamferCommand: The same corner with a straight cut.
 * - OffsetCommand: Creates concentric/parallel copies of entities at a specified distance.
 *
 * Invariant: Does NOT import Three.js, DOM APIs, or CEG.
 * Native source tokens are retained for reversible Save overlays.
 */

import { CadCommand } from '../cad-command.js';
import { ChangeSet, snapshotEntityState, restoreEntityState, cloneNativeValue } from '../change-set.js';
import { DxfEntity } from '../../../../formats/dxf/model/dxf-entity.js';
import { intersectLineLine, normalizeAngle } from '../../../geometry/cad-intersections.js';
import {
  offsetLineSegment,
  offsetCircleGeometry,
  offsetArcGeometry,
  offsetPolylineVertices,cleanupClosedOffset,
} from '../../../geometry/cad-offset-math.js';

import {sourcePlaneZ} from '../../../geometry/cad-source-plane.js';
function assertPlanarCorner(a,b){
 const z=sourcePlaneZ(a),w=sourcePlaneZ(b);
 if(z==null||w==null||Math.abs(z-w)>1e-8)throw Error('Choose two lines on the same horizontal drawing plane; no corner was created.');
}
const pickOf=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)?{x:p.x,y:p.y}:null;

/** What Fillet and Chamfer share: the two picked sides are cut back to the corner and joined. */
class CornerCommand extends CadCommand {
  constructor(params, text) {
    super(text);
    this.entity1Id = params.entity1Id;
    this.entity2Id = params.entity2Id;
    // Where the two objects were picked. The picked side of a crossing stays; without picks the longer side does.
    this.pick1 = pickOf(params.pick1);
    this.pick2 = pickOf(params.pick2);
    this.snapshots = new Map();
    this.created = null;
    this.removed = null;
  }

  execute(document) {
    this.validate(document);
    const changeSet = new ChangeSet(this.name);
    this.snapshots.clear();
    this.created = this.removed = null;
    const e1 = document.getEntity(this.entity1Id);
    const e2 = document.getEntity(this.entity2Id);
    if (!e1 || !e2) return changeSet;
    if (e1.type !== 'LINE' || e2.type !== 'LINE') return this._executeOutline(document, e1, e2, changeSet);
    if (e1.id === e2.id) return changeSet;
    assertPlanarCorner(e1, e2);

    const { start: p1, end: p2 } = e1.geometry, { start: p3, end: p4 } = e2.geometry;
    const hit = intersectLineLine(p1, p2, p3, p4, { asSegments: false });
    if (!hit) return changeSet; // Lines are parallel
    const arm1 = cornerArm(p1, p2, hit.point, this.pick1), arm2 = cornerArm(p3, p4, hit.point, this.pick2);
    const cut = cornerCut(hit.point, arm1, arm2, this.style());
    if (!cut) return changeSet;

    for (const [line, arm, point] of [[e1, arm1, cut.p1], [e2, arm2, cut.p2]]) {
      this.snapshots.set(line.id, snapshotEntityState(line));
      const end = arm.nearEnd ? 'end' : 'start';
      line.geometry[end] = { x: point.x, y: point.y, z: line.geometry[end].z ?? 0 };
      line.markModified();
    }
    if (!cut.sharp) {
      this.created = new DxfEntity({
        ...this.joint(cut, p1.z ?? 0),
        layerId: e1.layerId,
        space: e1.space,
        style: cloneNativeValue(e1.style || {}),
        state: { modified: true, generated: true },
      });
      this.created.ownerHandle = e1.ownerHandle;
      this.created.layoutId = e1.layoutId;
      addGenerated(document, this.created);
    }
    for (const line of [e1, e2]) changeSet.addModified(line.id, line, this.snapshots.get(line.id), snapshotEntityState(line));
    if (this.created) changeSet.addAdded(this.created);
    this.executed = true;
    return changeSet;
  }

  /** Two sides of one polyline, or the end of one with a line or another polyline: one outline stays. */
  _executeOutline(document, e1, e2, changeSet) {
    const one = e1.id === e2.id;
    const vertices = one ? planPolylineCorner(e1, this.pick1, this.pick2, this.style()) : planJoinedCorner(e1, e2, this.pick1, this.pick2, this.style());
    if (!vertices) return changeSet;
    const keep = e1.type === 'LWPOLYLINE' ? e1 : e2, other = keep === e1 ? e2 : e1;
    this.snapshots.set(keep.id, snapshotEntityState(keep));
    if (!one) {
      validateRemoval(document, [other]);
      const snapshot = snapshotEntityState(other), res = document.removeEntity(other);
      this.removed = { entity: res.entity, index: res.index, snapshot };
      changeSet.addDeleted(res.entity, res.index);
    }
    keep.geometry.vertices = vertices;
    keep.markModified();
    changeSet.addModified(keep.id, keep, this.snapshots.get(keep.id), snapshotEntityState(keep));
    this.executed = true;
    return changeSet;
  }

  undo(document) {
    const changeSet = new ChangeSet(`UNDO_${this.name}`);
    if (this.created) {
      const res = document.removeEntity(this.created.id);
      if (res?.entity) changeSet.addDeleted(res.entity, res.index);
      this.created = null;
    }
    if (this.removed) {
      const { entity, index, snapshot } = this.removed;
      restoreEntityState(entity, snapshot, document);
      document.addEntity(entity, index);
      changeSet.addAdded(entity);
      this.removed = null;
    }
    for (const [id, snap] of this.snapshots.entries()) {
      const ent = document.getEntity(id);
      if (!ent) continue;
      const cur = snapshotEntityState(ent);
      restoreEntityState(ent, snap, document);
      changeSet.addModified(id, ent, cur, snap);
    }
    this.executed = false;
    return changeSet;
  }
}

/**
 * Fillet two lines or polyline sides with an arc of specified radius.
 * If radius = 0, trims/extends both sides to meet at their exact intersection point.
 */
export class FilletCommand extends CornerCommand {
  /**
   * @param {Object} params
   * @param {string} params.entity1Id
   * @param {string} params.entity2Id - The same id as entity1Id for two sides of one polyline
   * @param {number} [params.radius=0]
   * @param {{x: number, y: number}} [params.pick1] - Where the first object was picked
   * @param {{x: number, y: number}} [params.pick2] - Where the second object was picked
   */
  constructor(params) {
    super(params, { name: 'FILLET', description: `Fillet entities ${params.entity1Id} & ${params.entity2Id} (R=${params.radius ?? 0})` });
    this.radius = Number(params.radius ?? 0);
  }

  get createdArc() { return this.created; }
  style() { return { radius: this.radius }; }

  joint({ p1, p2, center, bulge }, z) {
    const angle = (p) => normalizeAngle((Math.atan2(p.y - center.y, p.x - center.x) * 180) / Math.PI);
    const [from, to] = bulge > 0 ? [p1, p2] : [p2, p1];
    return { type: 'ARC', geometry: { center: { ...center, z }, radius: this.radius, startAngle: angle(from), endAngle: angle(to) } };
  }
}

/**
 * Chamfer two lines or polyline sides with a straight cut at distances dist1 and dist2.
 * If dist1=0 and dist2=0, acts as sharp corner join.
 */
export class ChamferCommand extends CornerCommand {
  /**
   * @param {Object} params
   * @param {string} params.entity1Id
   * @param {string} params.entity2Id - The same id as entity1Id for two sides of one polyline
   * @param {number} [params.dist1=0]
   * @param {number} [params.dist2=0]
   * @param {{x: number, y: number}} [params.pick1] - Where the first object was picked
   * @param {{x: number, y: number}} [params.pick2] - Where the second object was picked
   */
  constructor(params) {
    super(params, {
      name: 'CHAMFER',
      description: `Chamfer entities ${params.entity1Id} & ${params.entity2Id} (D1=${params.dist1 ?? 0}, D2=${params.dist2 ?? params.dist1 ?? 0})`,
    });
    this.dist1 = Math.max(0, Number(params.dist1 ?? 0));
    this.dist2 = Math.max(0, Number(params.dist2 ?? params.dist1 ?? 0));
  }

  get createdLine() { return this.created; }
  style() { return { dist1: this.dist1, dist2: this.dist2 }; }
  joint({ p1, p2 }, z) { return { type: 'LINE', geometry: { start: { ...p1, z }, end: { ...p2, z } } }; }
}

/**
 * Offset an entity (LINE, CIRCLE, ARC, LWPOLYLINE) by a distance towards a sidePoint.
 */
export class OffsetCommand extends CadCommand {
  /**
   * @param {Object} params
   * @param {string} params.entityId
   * @param {number} params.distance
   * @param {{x: number, y: number}} params.sidePoint
   */
  constructor(params) {
    super({ name: 'OFFSET', description: `Offset entity ${params.entityId} by ${params.distance}` });
    this.entityId = params.entityId;
    this.distance = Number(params.distance);
    this.sidePoint = { x: params.sidePoint?.x ?? 0, y: params.sidePoint?.y ?? 0 };
    this.createdEntity = null;this.createdEntities=[];
  }

  execute(document) {
    this.validate(document);
    const changeSet = new ChangeSet(this.name);
    const target = document.getEntity(this.entityId);
    if (!target) return changeSet;

    const type = String(target.type).toUpperCase();
    let newGeometry = null;this.createdEntities=[];let geometries=null;

    if (type === 'LINE') {
      const s = target.geometry.start;
      const e = target.geometry.end;
      const res = offsetLineSegment(s, e, this.distance, this.sidePoint);
      newGeometry = { start: res.start, end: res.end };
    } else if (type === 'CIRCLE') {
      const c = target.geometry.center;
      const r = target.geometry.radius;
      const res = offsetCircleGeometry(c, r, this.distance, this.sidePoint);
      if (res) newGeometry = { center: res.center, radius: res.radius };
    } else if (type === 'ARC') {
      const c = target.geometry.center;
      const r = target.geometry.radius;
      const s = target.geometry.startAngle;
      const e = target.geometry.endAngle;
      const res = offsetArcGeometry(c, r, s, e, this.distance, this.sidePoint);
      if (res) newGeometry = { center: res.center, radius: res.radius, startAngle: res.startAngle, endAngle: res.endAngle };
    } else if (type === 'LWPOLYLINE' || type === 'POLYLINE') {
      const verts = target.geometry.vertices || [];
      const closed = Boolean(target.geometry.closed);
      const res = offsetPolylineVertices(verts, closed, this.distance, this.sidePoint);
      if (res.length > 0){
        const loops=closed?cleanupClosedOffset(res,Math.max(1e-8,this.distance*1e-9)):[res];
        geometries=loops.map(vertices=>({vertices,closed,elevation:target.geometry.elevation??verts[0]?.z??0}));
      }
    }

    geometries??=newGeometry?[newGeometry]:[];
    for(const newGeometry of geometries){
    const created=new DxfEntity({
      type: target.type,
      layerId: target.layerId,
      space: target.space,
      style: cloneNativeValue(target.style || {}),
      geometry: newGeometry,
      attributes: cloneNativeValue(target.attributes || {}),
      state: { modified: true, generated: true },
    });

    created.ownerHandle=target.ownerHandle;created.layoutId=target.layoutId;created.source.copiedRawTags=target.source.rawTags.slice();
    addGenerated(document,created);this.createdEntities.push(created);changeSet.addAdded(created);
    }
    this.createdEntity=this.createdEntities[0]||null;

    this.executed = true;
    return changeSet;
  }

  undo(document) {
    const changeSet = new ChangeSet(`UNDO_${this.name}`);
    for(const e of this.createdEntities){const res=document.removeEntity(e.id);if(res?.entity)changeSet.addDeleted(res.entity,res.index);}
    this.createdEntity=null;
    this.executed = false;
    return changeSet;
  }
}
