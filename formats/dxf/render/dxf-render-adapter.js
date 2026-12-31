/**
 * formats/dxf/render/dxf-render-adapter.js
 *
 * Primary CAD Render Projection Adapter.
 * Projects authoritative DxfDocument entities into a high-fidelity RenderModel
 * carrying stable source identifiers (sourceEntityId), exact CAD coordinates,
 * resolved ACI/TrueColor styles, recursive block transforms, and text geometry.
 *
 * Invariant: Does NOT import Three.js, DOM APIs, or CEG.
 */

import {drainCadSteps} from '../../../core/cad-work-slices.js';
import { resolveEntityStyle, resolveLayerStyle } from './dxf-style-resolver.js';
import { projectBlockInstance, transformPoint } from './dxf-block-renderer.js';
import { projectTextPrimitive } from './dxf-text-renderer.js';

import { projectEntity } from './dxf-entity-projector.js';
import {
  RenderModel,
  sampleBulgeArc,
  sampleArc,
  sampleCircle,
  sampleEllipse,
  sampleSpline,
} from './dxf-geometry-sampler.js';

const STATS=['totalPrimitives','lines','arcs','circles','polylines','texts','splines','ellipses','solids','leaders','dimensions','points','hatches','blocksExpanded','invisibleFiltered'];
const noStats=()=>({totalPrimitives:0,lines:0,arcs:0,circles:0,polylines:0,texts:0,splines:0,ellipses:0,solids:0,leaders:0,dimensions:0,points:0,hatches:0,blocksExpanded:0,invisibleFiltered:0});
const ONE_LINE=Object.freeze({stats:Object.freeze({...noStats(),totalPrimitives:1,lines:1}),diagnostics:Object.freeze([])});
// What each object put into the counts and notes of a projection, so that an edit can take the share of one
// object out again. An object that is one plain line, as most are, has no entry.
const shares=new WeakMap();
export const addStats=(to,share,sign=1)=>{for(const k of STATS)to[k]+=sign*share[k];};
/** The shares of a projection, or null for one that was put together elsewhere. */
export function projectionShares(model){return shares.get(model)||null;}
export function adoptShares(to,from){if(shares.has(from))shares.set(to,shares.get(from));else shares.delete(to);}
export function shareOf(model,id){return shares.get(model).get(id)||(model.primitivesByEntityId.has(id)?ONE_LINE:null);}

/** The rows of the layer table with the look and the number of primitives of each layer. */
export function summarizeLayers(document,primitivesByLayer){
  const layers=[];
  if(document.tables?.layers instanceof Map)for(const [name,layer] of document.tables.layers.entries())layers.push({...resolveLayerStyle(layer),primitiveCount:(primitivesByLayer.get(name.toUpperCase())||[]).length});
  return layers;
}
/** What a projection says about the drawing it shows. */
export const describeSource=(document,entityCount)=>({
  documentId: document.id,
  revision: document.revision,
  fileName: document.source?.fileName || 'untitled.dxf',
  acadVersion: document.source?.acadVersion || 'AC1015',
  entityCount,
  layerCount: document.tables?.layers?.size || 0,
  blockCount: document.blocks?.size || 0,
});

export class DxfRenderAdapter {
  /**
   * Projects a DxfDocument into a unified RenderModel.
   *
   * @param {import('../model/dxf-document.js').DxfDocument} document
   * @param {Object} [options]
   * @param {boolean} [options.includePaperSpace=false]
   * @param {boolean} [options.includeInvisible=false]
   * @param {number} [options.arcSegments=36]
   * @param {number} [options.splineSegments=32]
   * @param {number} [options.maxBlockDepth=16]
   * @returns {RenderModel}
   */
  static buildRenderModel(document,options={}){return drainCadSteps(this.buildRenderSteps(document,options));}
  static *buildRenderSteps(document, options = {}) {
    if (!document) {
      return new RenderModel();
    }

    const diagnostics = [];
    const primitives = [];
    const primitivesByEntityId = new Map();
    const primitivesByLayer = new Map();

    const includePaperSpace = Boolean(options.includePaperSpace);
    const includeInvisible = Boolean(options.includeInvisible);
    const arcSegments = options.arcSegments || 36;
    const splineSegments = options.splineSegments || 32;
    const maxBlockDepth = options.maxBlockDepth || 16;

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    const stats = noStats();let own = stats;
    const share = new Map();let ambiguous = false;

    function updateBounds(pt) {
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return;
      const x = pt.x;
      const y = pt.y;
      const z = Number.isFinite(pt.z) ? pt.z : 0;

      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      minZ = Math.min(minZ, z);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      maxZ = Math.max(maxZ, z);
    }

    function addPrimitive(prim) {
      if (!prim) return;
      if (!includeInvisible && prim.style?.visible === false) {
        own.invisibleFiltered++;
        return;
      }

      primitives.push(prim);
      own.totalPrimitives++;

      // Index by source entity ID (e.g. 'dxf:entity:A12B')
      const eid = prim.sourceEntityId;
      if (eid) {
        let list = primitivesByEntityId.get(eid);
        if (!list) {
          list = [];
          primitivesByEntityId.set(eid, list);
        }
        list.push(prim);
      }

      // Index by layer (upper case)
      const lName = String(prim.layer || '0').trim().toUpperCase();
      let layerList = primitivesByLayer.get(lName);
      if (!layerList) {
        layerList = [];
        primitivesByLayer.set(lName, layerList);
      }
      layerList.push(prim);

      // Unbounded entities contribute their finite anchor only.
      if(prim.unbounded){updateBounds(prim.unbounded.origin);return;}
      // Accumulate bounds from primitive points or coordinates
      if (Array.isArray(prim.points)) {
        for (const p of prim.points) updateBounds(p);
      }
      for(const t of prim.strokeTriangles||[])for(const p of t)updateBounds(p);
      if (prim.start) updateBounds(prim.start);
      if (prim.end) updateBounds(prim.end);
      if (prim.position) updateBounds(prim.position);
      if (prim.bounds?.corners) {
        for (const c of prim.bounds.corners) updateBounds(c);
      }
    }

    // Helper to project individual entity record

    // Process all authoritative model entities in order
    const entities = Array.isArray(document.entities) ? document.entities : [];

    let processed=0;const ctx={ addPrimitive, stats, document, arcSegments, splineSegments, maxBlockDepth, diagnostics };
    for (const entity of entities) {
      yield {phase:'Projecting native geometry',completed:processed++,total:entities.length};
      if (!entity) continue;

      // Filter paper space entities if requested
      if (!includePaperSpace && entity.space === 'paper') {
        continue;
      }

      const style = resolveEntityStyle(entity, document);
      own = ctx.stats = noStats();const notes = diagnostics.length;
      projectEntity(entity, style, null, null, ctx);
      if(diagnostics.length===notes&&entity.type==='LINE'&&own.totalPrimitives===1&&own.lines===1){stats.totalPrimitives++;stats.lines++;if(primitivesByEntityId.get(entity.id)?.length!==1)ambiguous=true;}
      else{addStats(stats,own);if(share.has(entity.id))ambiguous=true;share.set(entity.id,{stats:own,diagnostics:diagnostics.slice(notes)});}
    }

    // Summarize layer metadata
    const layers = summarizeLayers(document, primitivesByLayer);

    // Compute bounding box dimensions
    const hasBounds = Number.isFinite(minX) && Number.isFinite(maxX);
    const bounds = {
      min: hasBounds ? { x: minX, y: minY, z: minZ } : { x: 0, y: 0, z: 0 },
      max: hasBounds ? { x: maxX, y: maxY, z: maxZ } : { x: 0, y: 0, z: 0 },
      size: hasBounds
        ? { x: maxX - minX, y: maxY - minY, z: maxZ - minZ }
        : { x: 0, y: 0, z: 0 },
      center: hasBounds
        ? { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2 }
        : { x: 0, y: 0, z: 0 },
    };

    const model=new RenderModel({
      sourceDocument: describeSource(document, entities.length),
      bounds,
      primitives,
      primitivesByEntityId,
      primitivesByLayer,
      layers,
      stats,
      diagnostics,
    });
    if(!ambiguous)shares.set(model,share);
    model.reclipUnbounded();return model;
  }
}
