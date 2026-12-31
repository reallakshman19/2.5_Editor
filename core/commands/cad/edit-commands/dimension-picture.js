import { DxfBlock } from '../../../../formats/dxf/model/dxf-block.js';
import { DxfEntity } from '../../../../formats/dxf/model/dxf-entity.js';
import { attachBlockDefinition, detachBlockDefinition } from './generated-entity.js';
import { hasFixedDimensionText, linearDimensionEdit } from '../../../../geometry/cad/linear-dimension.js';
import { drawnTextHeight } from '../../../../geometry/cad/dimension-size.js';
import { adoptOwnDimension, dimensionStyleFields, measuredText } from '../../../../geometry/cad/dimension-measure.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const translate = (p, from, to) => ({ x: p.x + to.x - from.x, y: p.y + to.y - from.y, z: p.z ?? 0 });
const byBlock = { colorMode: 'BYBLOCK', colorIndex: 0, lineTypeMode: 'BYBLOCK', lineType: 'BYBLOCK' };
const isLabel = e => e.type === 'TEXT' || e.type === 'MTEXT';

function pictureText(edit, fields) {
  if (edit.text === ' ') return '';
  return hasFixedDimensionText(edit.text) ? edit.text : measuredText(edit.text, edit.next.length, fields);
}

function rebuildPicture(document, dimension, edit, template) {
  const { before, next, points } = edit;
  const fields = dimensionStyleFields(document, dimension);
  const label = template?.entities.find(isLabel);
  const line = template?.entities.find(e => e.type === 'LINE');
  const text = pictureText(edit, fields);
  // Its first picture gets the size that it was drawn with so far.
  if (!template) { const text = Number(fields.get(140)) || 2.5; fields.set(140, text); fields.set(40, drawnTextHeight(dimension, document) / text); }
  const scale = Number(fields.get(40)) || 1;
  const height = label?.attributes.height || (Number(fields.get(140)) || Math.max(before.length * 0.12, 0.001)) * scale;
  const moveAlong = (p, x, y) => ({ x: p.x + next.ux * x + next.normal.x * y,
    y: p.y + next.uy * x + next.normal.y * y, z: next.z });
  const oldText = dimension.geometry.defPoints.p11;
  const above = !template && oldText && distance(oldText, before.middle) < 1e-6;
  const textPoint = points.p11 && !above ? points.p11 : moveAlong(next.middle, 0, height * 0.75 * (above ? Math.sign(next.signedLength) : 1));
  const flip = Math.sign(before.signedLength) !== Math.sign(next.signedLength);
  const rotationDelta = Math.atan2(next.uy, next.ux) - Math.atan2(before.uy, before.ux);
  const output = [];
  const add = (type, geometry, templateEntity = line, attributes = {}) => {
    output.push(new DxfEntity({ type, geometry, attributes, layerId: templateEntity?.layerId || '0',
      style: templateEntity?.style || byBlock, state: { generated: true } }));
  };
  const addLine = (start, end) => {
    if (distance(start, end) > 1e-9) add('LINE', { start, end });
  };
  const oldTips = [before.start, before.end], tips = [next.start, next.end];
  const origins = [points.p13, points.p14];
  const gap = Math.max(0, Number(fields.get(42) ?? height * 0.25) * (fields.has(42) ? scale : 1));
  const over = Math.max(0, Number(fields.get(44) ?? height * 0.4) * (fields.has(44) ? scale : 1));
  const arrowSize = Math.max(0, Number(fields.get(41) ?? height * 0.75) * (fields.has(41) ? scale : 1));
  const direction = Math.sign(next.signedLength);
  const outside = next.length < (arrowSize * 2 + (text ? height : 0));
  for (let i = 0; i < 2; i++) {
    const origin = origins[i], tip = tips[i];
    const len = distance(tip, origin);
    if (len > 1e-9) {
      const sign = Math.sign((tip.x - origin.x) * next.normal.x + (tip.y - origin.y) * next.normal.y);
      addLine(moveAlong(origin, 0, sign * Math.min(len, gap)), moveAlong(tip, 0, sign * over));
    }
    const inward = i === 0 ? direction : -direction;
    const side = outside ? -inward : inward;
    const arrow = template?.entities.find(e => e.type === 'INSERT' && !e.attributes.attribs?.length &&
      e.geometry.insertionPoint && distance(e.geometry.insertionPoint, oldTips[i]) < 1e-7 &&
      document.getBlock(e.attributes.blockName));
    if (arrow) {
      const oldSize = arrowSize * 2 + (dimension.attributes.text ? height : 0);
      const turn = flip !== (outside !== (before.length < oldSize)) ? 180 : 0;
      add('INSERT', { ...arrow.geometry, insertionPoint: tip, rotation: (arrow.geometry.rotation || 0) + rotationDelta * 180 / Math.PI + turn },
        arrow, { ...arrow.attributes });
    } else if (arrowSize > 0) {
      const corner = moveAlong(tip, side * arrowSize, -arrowSize * 0.18);
      add('SOLID', { points: [tip, moveAlong(tip, side * arrowSize, arrowSize * 0.18), corner, corner] });
    }
    if (outside) addLine(tip, moveAlong(tip, side * arrowSize * 2, 0));
  }
  addLine(next.start, next.end);
  if (text) {
    if (label?.type === 'MTEXT' && oldText) {
      const position = translate(label.geometry.insertionPoint, oldText, textPoint);
      const priorDirection = label.geometry.directionVector;
      const labelAngle = priorDirection ? Math.atan2(priorDirection.y, priorDirection.x) : label.attributes.rotation || 0;
      const angle = labelAngle + (Math.abs(Math.sin(labelAngle - Math.atan2(before.uy, before.ux))) < 1e-7 ? rotationDelta : 0);
      const contents = edit.text === dimension.attributes.text && hasFixedDimensionText(edit.text)
        ? label.attributes.text : (label.attributes.text?.match(/^\\A[012];/)?.[0] || '') + text;
      add('MTEXT', { ...label.geometry, insertionPoint: position,
        directionVector: { x: Math.cos(angle), y: Math.sin(angle), z: 0 } }, label,
        { ...label.attributes, rotation: angle, text: contents });
    } else {
      let angle = Math.atan2(next.uy, next.ux);
      if (angle > Math.PI / 2 || angle <= -Math.PI / 2) angle += Math.PI;
      const styleName = label?.attributes.styleName || 'STANDARD';
      if (Number(String(document.source.acadVersion).replace('AC', '')) < 1012) {
        add('TEXT', { insertionPoint: textPoint, alignmentPoint: textPoint }, label,
          { text, height, rotation: angle * 180 / Math.PI, horizJust: 1, vertJust: 2, styleName });
      } else {
        add('MTEXT', { insertionPoint: textPoint }, label, { text, height, rotation: angle, attachmentPoint: 5, styleName });
      }
    }
  }
  // DEFPOINTS markers retain the dimension's source anchors without becoming model entities.
  const marker = template?.entities.find(e => e.type === 'POINT');
  if (marker) for (const point of [points.p13, points.p14, points.p10]) add('POINT', { point }, marker);
  return { output, textPoint };
}

export function applyLinearDimensionEdit(document, entity, updates, changeSet, prior = null) {
  if (updates.text == null) adoptOwnDimension(entity);
  const edit = linearDimensionEdit(entity, updates);
  const template = document.getBlock(entity.attributes.blockName);
  let picture = prior;
  if (!picture) {
    let suffix = document.handles.nextNumericHandle;
    while (document.getBlock('*D' + suffix) || document.tables.blockRecords.hasRecord('*D' + suffix)) suffix++;
    const { output, textPoint } = rebuildPicture(document, entity, edit, template);
    const block = new DxfBlock({ name: '*D' + suffix, flags: 1, entities: output });
    block.dimensionOwnerId = entity.id;
    const previous = template?.dimensionOwnerId === entity.id && ![...document.entityIndex.values()].some(e =>
      e !== entity && !e.state.deleted && String(e.attributes?.blockName || '').toUpperCase() === template.name) ? template : null;
    picture = { block, previous, textPoint };
  }
  attachBlockDefinition(document, picture.block);
  if (picture.previous) detachBlockDefinition(document, picture.previous);
  entity.geometry.defPoints = { ...edit.points, p11: picture.textPoint };
  if (edit.rotation != null) entity.geometry.rotation = edit.rotation;
  if (entity.geometry.actualMeasurement != null && (updates.start || updates.end || updates.measurement != null)) {
    entity.geometry.actualMeasurement = edit.next.length;
  }
  entity.attributes.blockName = picture.block.name;
  entity.attributes.dimType = edit.next.flags | 32;
  entity.attributes.text = edit.text;
  changeSet.addResource('BLOCK', picture.block.name);
  if (picture.previous) changeSet.addResource('BLOCK', picture.previous.name);
  return picture;
}

export function undoLinearDimensionPicture(document, picture, changeSet) {
  if (!picture) return;
  detachBlockDefinition(document, picture.block);
  changeSet.addResource('BLOCK', picture.block.name);
  if (picture.previous) {
    attachBlockDefinition(document, picture.previous);
    changeSet.addResource('BLOCK', picture.previous.name);
  }
}
