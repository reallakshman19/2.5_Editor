import assert from 'node:assert/strict';
import fs from 'node:fs';

// The orchestrator hands the points of guides to guide-drawing.js.
const orchestrator = fs.readFileSync('hud/hud-orchestrator.js', 'utf8') + fs.readFileSync('hud/guide-drawing.js', 'utf8') + fs.readFileSync('hud/tool-actions.js', 'utf8');
const overlay = fs.readFileSync('hud/hud-overlay.js', 'utf8');
const strip = fs.readFileSync('js/edit/guide-strip.js', 'utf8') + fs.readFileSync('hud/tool-actions.js', 'utf8');
const pkg = fs.readFileSync('package.json', 'utf8');

function mustContain(source, text, label = text) {
  assert.ok(source.includes(text), `Missing ${label}`);
}

[
  'hud-spline-professional.js',
  'createSplineDraft',
  'addSplineAbsolutePoint',
  'undoSplinePoint',
  'finishSplineDraftPayload',
  'setSplinePreviewPoint',
  'SPLINE_POINT_ADDED',
  'SPLINE_COMMIT',
].forEach((text) => mustContain(orchestrator, text, `orchestrator ${text}`));

// Its options are in the strip at the top of the view, not in the box.
[
  'SPLINE',
  'Undo last point',
  'Finish',
  'toolActions',
].forEach((text) => mustContain(strip, text, `strip ${text}`));
assert.ok(overlay.includes("'spline-draw'") && !overlay.includes('spline-finish'), 'The box of the tool options leaves the spline to its strip');

[
  'test:hud-spline-professional',
  'test:hud-spline-integration',
  'test:slice8',
].forEach((text) => mustContain(pkg, text, `package script ${text}`));

console.log('PASS hud-spline-integration-contract.smoke.mjs');
