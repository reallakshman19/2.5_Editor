import {offsetOutline} from './cad-offset-outline.js';
/**
 * core/geometry/cad-offset-math.js
 *
 * 2D Geometric Offset Algorithms for CAD Editing (Offset command).
 * Computes parallel line offsets and concentric circle/arc offsets. Polylines: cad-offset-outline.js.
 *
 * Invariant: Does NOT import Three.js, DOM APIs, or CEG.
 */

import { pointDistance } from './cad-intersections.js';

const EPSILON = 1e-9;

/**
 * Compute parallel offset for a 2D line segment.
 *
 * @param {{x: number, y: number}} p1
 * @param {{x: number, y: number}} p2
 * @param {number} distance
 * @param {{x: number, y: number}} sidePoint - Indicates which side to offset towards
 * @returns {{ start: {x: number, y: number}, end: {x: number, y: number} }}
 */
export function offsetLineSegment(p1, p2, distance, sidePoint) {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < EPSILON) {
    return { start: { ...p1 }, end: { ...p2 } };
  }

  // Normal vector perpendicular to line
  let nx = -dy / len;
  let ny = dx / len;

  // Determine direction to sidePoint
  const midX = (p1.x + p2.x) / 2;
  const midY = (p1.y + p2.y) / 2;
  const toSideX = sidePoint.x - midX;
  const toSideY = sidePoint.y - midY;

  const dot = toSideX * nx + toSideY * ny;
  if (dot < 0) {
    nx = -nx;
    ny = -ny;
  }

  const ox = nx * distance;
  const oy = ny * distance;

  return {
    start: { x: p1.x + ox, y: p1.y + oy, z: p1.z ?? 0 },
    end: { x: p2.x + ox, y: p2.y + oy, z: p2.z ?? 0 },
  };
}

/**
 * Compute concentric offset for a circle.
 *
 * @param {{x: number, y: number}} center
 * @param {number} radius
 * @param {number} distance
 * @param {{x: number, y: number}} sidePoint
 * @returns {{ center: {x: number, y: number}, radius: number }|null}
 */
export function offsetCircleGeometry(center, radius, distance, sidePoint) {
  const dSide = pointDistance(center, sidePoint);
  let newRadius;

  if (dSide >= radius) {
    // Offset outwards
    newRadius = radius + distance;
  } else {
    // Offset inwards
    if (distance >= radius - EPSILON) {
      // Inward offset exceeds radius
      return null;
    }
    newRadius = radius - distance;
  }

  return {
    center: { ...center },
    radius: newRadius,
  };
}

/**
 * Compute concentric offset for an arc.
 *
 * @param {{x: number, y: number}} center
 * @param {number} radius
 * @param {number} startAngle
 * @param {number} endAngle
 * @param {number} distance
 * @param {{x: number, y: number}} sidePoint
 * @returns {{ center: {x: number, y: number}, radius: number, startAngle: number, endAngle: number }|null}
 */
export function offsetArcGeometry(center, radius, startAngle, endAngle, distance, sidePoint) {
  const circleOffset = offsetCircleGeometry(center, radius, distance, sidePoint);
  if (!circleOffset) return null;

  return {
    ...circleOffset,
    startAngle,
    endAngle,
  };
}

/**
 * The parallel copy of a polyline as one list of vertices, bulges included; the one with most vertices when it falls into several.
 * offsetOutline gives them all.
 *
 * @param {Array<{x: number, y: number, bulge?: number}>} vertices
 * @param {boolean} closed
 * @param {number} distance
 * @param {{x: number, y: number}} sidePoint
 * @returns {Array<{x: number, y: number, bulge?: number}>}
 */
export function offsetPolylineVertices(vertices,closed,distance,sidePoint){
 return offsetOutline(vertices,closed,distance,sidePoint).map(o=>o.vertices).sort((a,b)=>b.length-a.length)[0]||[];
}
