/**
 * js/renderer/cad-scene-builder.js
 *
 * Translates pure CAD RenderModel primitives into Three.js visual objects.
 * Supports lines, polylines, arcs, circles, ellipses, splines, points, and text.
 * Each Three.js object carries stable source identifiers in userData for raycast picking.
 */

import {drainCadSteps} from '../../core/cad-work-slices.js';
import { buildCadPlanarText } from './cad-text-builder.js';
import { CadTextAtlas } from './cad-text-atlas.js';
import { computeHatchPatternLines } from '../../core/geometry/cad-primitive-generators.js';

const DEFAULT_LINE_COLOR = 0xffffff;

export function resolveColor(prim, theme = 'NavisDark') {
  if (theme === 'MonochromeTechnical') return 0xe5e5e5;
  const isLight = theme === 'DraftLight' || theme === 'DrawLight';
  if (prim.style && Number.isFinite(prim.style.color)) {
    if ((prim.style.colorIndex === 7 || prim.style.color === 0xffffff) && isLight) {
      return 0x0f172a;
    }
    if (prim.style.color === 0x000000 && !isLight) {
      return 0xffffff;
    }
    return prim.style.color;
  }
  return isLight ? 0x0f172a : DEFAULT_LINE_COLOR;
}

function createTextObject(prim, THREE, options) {
  return buildCadPlanarText(prim, THREE, options);
}

function createLineMesh(pts, color, prim, THREE) {
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const pattern = prim.style?.lineTypePattern;
  if (pattern && pattern.isDashed) {
    const mat = new THREE.LineDashedMaterial({
      color,
      dashSize: Number(pattern.dashSize) || 2.0,
      gapSize: Number(pattern.gapSize) || 1.0,
      scale: 1,
    });
    const line = new THREE.Line(geo, mat);
    line.computeLineDistances();
    return line;
  }
  const mat = new THREE.LineBasicMaterial({ color });
  return new THREE.Line(geo, mat);
}

function createPrimitiveObject(prim, THREE, options = {}) {
  const color = resolveColor(prim, options.theme);
  const type = String(prim.type || '').toLowerCase();

  switch (type) {
    case 'text':
    case 'mtext':
    case 'attrib':
    case 'attdef':
      return createTextObject(prim, THREE, options);

    case 'point': {
      const p = prim.points?.[0] || prim.position || { x: 0, y: 0, z: 0 };
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(p.x, p.y, p.z || 0),
      ]);
      const mat = new THREE.PointsMaterial({ color, size: 3 });
      return new THREE.Points(geo, mat);
    }

    case 'line': {
      const rawPoints = Array.isArray(prim.points) && prim.points.length >= 2
        ? prim.points
        : [prim.start || { x: 0, y: 0, z: 0 }, prim.end || { x: 0, y: 0, z: 0 }];
      const pts = rawPoints.map((p) => new THREE.Vector3(p.x, p.y, p.z || 0));
      return createLineMesh(pts, color, prim, THREE);
    }

    case 'leader': {
      const rawPoints = Array.isArray(prim.points) ? prim.points : [];
      if (rawPoints.length < 2) return null;
      const grp = new THREE.Group();
      const stemPts = rawPoints.map((p) => new THREE.Vector3(p.x, p.y, p.z || 0));
      grp.add(createLineMesh(stemPts, color, prim, THREE));
      if (prim.arrow?.tip && prim.arrow?.left && prim.arrow?.right) {
        const aPts = [
          prim.arrow.tip,
          prim.arrow.left,
          prim.arrow.right,
          prim.arrow.tip,
        ].map((p) => new THREE.Vector3(p.x, p.y, p.z || 0));
        grp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(aPts), new THREE.LineBasicMaterial({ color })));
      }
      if (prim.text && rawPoints.length >= 2) {
        const tip = rawPoints[rawPoints.length - 1];
        const txt = createTextObject({ text: prim.text, position: { x: tip.x + 80, y: tip.y, z: tip.z || 0 }, height: prim.height || 180, style: prim.style }, THREE, options);
        if (txt) { txt.userData = { ...(txt.userData || {}), isCadLabel: true }; grp.add(txt); }
      }
      return grp;
    }

    case 'hatch': {
      const bounds = Array.isArray(prim.boundaries) && prim.boundaries.length
        ? prim.boundaries
        : (Array.isArray(prim.points) && prim.points.length >= 3 ? [{ points: prim.points }] : []);
      if (!bounds.length) return null;
      const grp = new THREE.Group();
      for (const b of bounds) {
        const bPts = b?.points || [];
        if (bPts.length < 3) continue;
        const closedPts = [...bPts, bPts[0]].map((p) => new THREE.Vector3(p.x, p.y, p.z || 0));
        if(!prim._omitOutline)grp.add(createLineMesh(closedPts, color, prim, THREE));
        if (prim.isSolid && typeof THREE.Shape === 'function' && typeof THREE.ShapeGeometry === 'function') {
          const shape = new THREE.Shape(bPts.map((p) => new THREE.Vector2(p.x, p.y)));
          const fillGeo = new THREE.ShapeGeometry(shape);
          const fillMat = new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.24,
            side: THREE.DoubleSide ?? 2,
          });
          const fillMesh = new THREE.Mesh(fillGeo, fillMat);
          fillMesh.position.z = Number(bPts[0]?.z) || 0;
          grp.add(fillMesh);
        }
      }
      if (!prim.isSolid) {
        const hatchSegs = computeHatchPatternLines(bounds, {
          angleDeg: prim.angle ?? 45,
          spacing: Math.max(10, 120 * (Number(prim.scale) || 1)),
        });
        if (hatchSegs.length) {
          const flat = [];
          for (const [a, b] of hatchSegs) {
            flat.push(new THREE.Vector3(a.x, a.y, a.z || 0), new THREE.Vector3(b.x, b.y, b.z || 0));
          }
          grp.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(flat), new THREE.LineBasicMaterial({ color })));
        }
      }
      return grp.children.length ? grp : null;
    }

    case 'dimension': {
      const grp = new THREE.Group(), vector = (p) => new THREE.Vector3(p.x, p.y, p.z || 0), segPts = (prim.segments || []).flat();
      if (segPts.length >= 2) grp.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(segPts.map(vector)), new THREE.LineBasicMaterial({ color })));
      if (prim.fills?.length) grp.add(new THREE.Mesh(new THREE.BufferGeometry().setFromPoints(prim.fills.flat().map(vector)), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide ?? 2 })));
      if (prim.text && prim.label) {
        const txt = createTextObject({ ...prim.label, text: prim.text, style: prim.style }, THREE, options);
        if (txt) {
          txt.userData = { ...(txt.userData || {}), isCadLabel: true };
          grp.add(txt);
        }
      }
      return grp.children.length ? grp : null;
    }

    case 'solid': {
      const triangles=prim.triangles||[],outline=prim.points||[];
      const group=new THREE.Group();
      if(triangles.length){
        const pts=triangles.flat().map(p=>new THREE.Vector3(p.x,p.y,p.z??0));
        const geometry=new THREE.BufferGeometry().setFromPoints(pts);
        const material=new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide??2});
        group.add(new THREE.Mesh(geometry,material));
      }
      for(let i=0;i+1<outline.length;i++){
        const bit=outline.length===4&&i===2?3:i;
        if(prim.hiddenEdges?.[i]||((prim.invisibleEdges??0)&(1<<bit)))continue;
        const pts=[outline[i],outline[i+1]].map(p=>new THREE.Vector3(p.x,p.y,p.z??0));
        group.add(createLineMesh(pts,color,prim,THREE));
      }
      return group.children.length?group:null;
    }

    case 'polyline':
    case 'lwpolyline': {
      if(prim.strokeTriangles?.length){
        const pts=prim.strokeTriangles.flat().map(p=>new THREE.Vector3(p.x,p.y,p.z??0));
        const geometry=new THREE.BufferGeometry().setFromPoints(pts);
        const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide??2}));
        if(!prim.strokeCenterlineSegments?.length)return mesh;
        const group=new THREE.Group();group.add(mesh);
        for(const s of prim.strokeCenterlineSegments){const pts=s.points.map(p=>new THREE.Vector3(p.x,p.y,p.z??0));if(pts.length>=2)group.add(createLineMesh(pts,color,prim,THREE));}
        return group;
      }
      const raw=prim.points||[];return raw.length>=2?createLineMesh(raw.map(p=>new THREE.Vector3(p.x,p.y,p.z??0)),color,prim,THREE):null;
    }
    case 'arc':
    case 'circle':
    case 'ellipse':
    case 'spline':
    default: {
      const rawPoints = Array.isArray(prim.points) ? prim.points : [];
      if (rawPoints.length < 2) return null;
      const pts = rawPoints.map((p) => new THREE.Vector3(p.x, p.y, p.z || 0));
      return createLineMesh(pts, color, prim, THREE);
    }
  }
}

/**
 * Builds a Three.js Group containing all visual representations of the RenderModel.
 *
 * @param {import('../../formats/dxf/render/dxf-geometry-sampler.js').RenderModel} renderModel
 * @param {typeof import('three')} THREE
 * @param {Object} [options]
 * @returns {import('three').Group}
 */
export function buildCadScene(renderModel,THREE,options={}){return drainCadSteps(buildCadSceneSteps(renderModel,THREE,options));}
export function* buildCadSceneSteps(renderModel, THREE, options = {}) {
  const root = options.root || new THREE.Group();
  root.name = 'cad-scene-root';

  if (!renderModel || !Array.isArray(renderModel.primitives)) {
    return root;
  }

  const ownedAtlas = !options.textAtlas && typeof THREE?.CanvasTexture === 'function'
    ? new CadTextAtlas(THREE, { maxTextureSize: options.maxTextureSize })
    : null;
  if (ownedAtlas) {
    root.userData = { ...(root.userData || {}), _ownedTextAtlas: ownedAtlas };
  }
  const sceneOptions = options.textAtlas
    ? options
    : { ...options, textAtlas: ownedAtlas };

  let processed=0;
  for (const prim of renderModel.primitives) {
    yield {phase:'Preparing CAD drawables',completed:processed++,total:renderModel.primitives.length};
    if (!prim) continue;
    const obj = createPrimitiveObject(prim, THREE, sceneOptions);
    if (!obj) continue;

    if (prim.style && prim.style.visible === false) {
      obj.visible = false;
    }

    const sourceEntityId = prim.sourceEntityId || `dxf:entity:unknown`;
    const isLabelType = prim.type === 'text' || prim.type === 'mtext' || prim.type === 'attrib' || prim.type === 'attdef';
    obj.userData = {
      compId: sourceEntityId,
      sourceEntityId,
      primitiveId: prim.id || '',
      type: prim.type || 'unknown',
      layer: prim.layer || '0',
      style: prim.style || null,
      length: prim.length,
      radius: prim.radius,
      text: prim.text,
      isCadLabel: isLabelType,
      position: prim.position,
      start: prim.start,
      end: prim.end,
    };
    if (options.labelsVisible === false) {
      if (isLabelType) obj.visible = false;
      else obj.traverse?.((c) => { if (c.userData?.isCadLabel) c.visible = false; });
    }

    root.add(obj);
  }

  return root;
}
