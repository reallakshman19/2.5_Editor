// What an isometric measures: straight runs of a line, from flange face or fitting centre to the next one.
// Every figure is the true distance between two points of the model in whole mm, and the figures of a string add up
// to its overall length. For that a figure can be up to 1 mm from the true one, never more, and most are the nearest mm.
import { SUPPORT_CATS } from './iso-scene-ingest.js';

const TOUCH = 1, STRAIGHT = 0.5, SOLID_GAP = 25;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (p, d, t) => [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = v => { const l = Math.hypot(...v); return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : null; };
const point = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
const NOT_IN_LINE = new Set([...SUPPORT_CATS, 'LINE', 'STEEL-MEMBER', 'CABLE-TRAY', 'UNCLASSIFIED']);
const inLine = inst => !NOT_IN_LINE.has(inst.comp) && inst.meta?.Type !== 'SUPPORT';
const words = { ELBOW: 'elbow', TEE: 'tee', OLET: 'olet', VALVE: 'valve', REDUCER: 'reducer', FLANGE: 'flange', PIPE: 'pipe' };
const nameOf = comp => words[comp] || String(comp || 'part').toLowerCase().replace(/[-_]+/g, ' ');

/** Ends of a pipe that is only known by its solid. Its box would shorten a sloping pipe to its longest side. */
export function endsFromSolid(v) {
  const n = v.length / 3; if (n < 2) return null;
  const c = [0, 0, 0]; for (let i = 0; i < v.length; i++) c[i % 3] += v[i] / n;
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < v.length; i += 3) { const q = [v[i] - c[0], v[i + 1] - c[1], v[i + 2] - c[2]]; for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) m[r][k] += q[r] * q[k]; }
  let d = m.reduce((a, b) => (Math.hypot(...b) > Math.hypot(...a) ? b : a)); d = unit(d); if (!d) return null;
  for (let i = 0; i < 60; i++) { const next = unit(m.map(row => dot(row, d))); if (!next) break; d = next; }
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < v.length; i += 3) { const t = (v[i] - c[0]) * d[0] + (v[i + 1] - c[1]) * d[1] + (v[i + 2] - c[2]) * d[2]; lo = Math.min(lo, t); hi = Math.max(hi, t); }
  // The middle of each end cap, so that uneven meshes do not tilt the line.
  const cap = edge => { const s = [0, 0, 0]; let k = 0; const lim = Math.max(0.5, (hi - lo) * 1e-4); for (let i = 0; i < v.length; i += 3) { const q = [v[i], v[i + 1], v[i + 2]]; if (Math.abs(dot(sub(q, c), d) - edge) < lim) { s[0] += q[0]; s[1] += q[1]; s[2] += q[2]; k++; } } return k > 2 ? s.map(x => x / k) : null; };
  const a = cap(lo), b = cap(hi), own = a && b && unit(sub(b, a));
  return own && dot(own, d) > 0.9999 ? { p0: a, p1: b } : { p0: along(c, d, lo), p1: along(c, d, hi) };
}

/** Straight pieces of a part and the point it is measured to. `known` parts carry their own end points. */
function readPart(inst) {
  const e = inst.ends, out = { inst, legs: [], centre: null, known: false };
  if (!inLine(inst)) return out;
  if (inst.comp === 'PIPE') {
    const ends = point(e?.p0) && point(e?.p1) ? e : inst.pipe && inst.vw?.length ? endsFromSolid(inst.vw) || inst.pipe : inst.pipe;
    if (ends) out.legs.push([ends.p0, ends.p1]);
    out.known = Boolean(ends); return out;
  }
  if (!point(e?.p0) || !point(e?.p1)) return out;
  out.known = true;
  if (inst.comp === 'ELBOW') {
    if (point(e.cp)) { out.centre = e.cp; out.legs.push([e.p0, e.cp], [e.cp, e.p1]); }
  } else if (inst.comp === 'TEE') {
    out.centre = point(e.cp) ? e.cp : e.p0.map((v, k) => (v + e.p1[k]) / 2);
    out.legs.push([e.p0, e.p1]);
    if (point(e.bp)) out.branch = [out.centre, e.bp];
    if (out.branch) out.legs.push(out.branch);
  } else out.legs.push([e.p0, e.p1]);
  return out;
}

const offAxis = (p, a, d) => { const q = sub(p, a), t = dot(q, d); return Math.hypot(q[0] - d[0] * t, q[1] - d[1] * t, q[2] - d[2] * t); };
const longer = (s, t) => (gap(...s) >= gap(...t) ? [s, t] : [t, s]);
function sameRun(s, t) {
  if (!s.some(p => t.some(q => gap(p, q) <= TOUCH))) return false;
  const [l, k] = longer(s, t), d = unit(sub(l[1], l[0]));
  if (!d || !k.every(p => offAxis(p, l[0], d) <= STRAIGHT)) return false;
  // Two legs that fold back on each other are a corner of 180 degrees, not one run.
  const at = [l, k].map(x => x.map(p => dot(sub(p, l[0]), d)).sort((a, b) => a - b));
  return at[1][0] >= at[0][1] - TOUCH || at[1][1] <= at[0][0] + TOUCH;
}

/** Joins the touching, straight pieces of one line. */
function collectRuns(pieces) {
  const up = pieces.map((_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const cells = new Map(), key = p => p.map(v => Math.round(v / 4)).join();
  pieces.forEach((pc, i) => { for (const p of pc.leg) for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) { const k = key([p[0] + x * 2, p[1] + y * 2, p[2] + z * 2]); let c = cells.get(k); if (!c) cells.set(k, c = new Set()); c.add(i); } });
  for (const set of cells.values()) { const c = [...set]; for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) if (root(c[i]) !== root(c[j]) && sameRun(pieces[c[i]].leg, pieces[c[j]].leg)) up[root(c[i])] = root(c[j]); }
  const runs = new Map();
  pieces.forEach((pc, i) => { const r = root(i); if (!runs.has(r)) runs.set(r, []); runs.get(r).push(pc); });
  return [...runs.values()];
}

/** A part known only by its solid, seen along the run: where it starts and ends, or null when it is beside it. */
function solidOnAxis(inst, o, d, lo, hi) {
  const grow = 2; let t0 = -Infinity, t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    const a = inst.bmin[k] - grow - o[k], b = inst.bmax[k] + grow - o[k];
    if (Math.abs(d[k]) < 1e-9) { if (a > 0 || b < 0) return null; } else { const p = a / d[k], q = b / d[k]; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
  }
  if (t1 < t0) return null;
  let a = Infinity, b = -Infinity;
  for (let i = 0; i < inst.vw.length; i += 3) { const t = (inst.vw[i] - o[0]) * d[0] + (inst.vw[i + 1] - o[1]) * d[1] + (inst.vw[i + 2] - o[2]) * d[2]; a = Math.min(a, t); b = Math.max(b, t); }
  return b < lo - SOLID_GAP || a > hi + SOLID_GAP ? null : [a, b];
}
/** Where another centre line meets this one, as a distance along this one. */
function meets(o, d, leg) {
  const e = unit(sub(leg[1], leg[0])); if (!e) return null;
  const w = sub(o, leg[0]), b = dot(d, e), den = 1 - b * b; if (den < 1e-4) return null;
  const t = (b * dot(e, w) - dot(d, w)) / den, s = dot(e, w) + b * t;
  return gap(along(o, d, t), along(leg[0], e, s)) < 10 ? t : null;
}

/** Gives the parts that are known only by their solids a place on the centre lines of the pipes they touch. */
function placeSolids(parts) {
  const lines = new Map();
  for (const p of parts.values()) if (inLine(p.inst)) { let l = lines.get(p.inst.line); if (!l) lines.set(p.inst.line, l = { legs: [], loose: [] }); if (p.known) l.legs.push(...p.legs.map(leg => ({ leg, id: p.inst.id }))); else if (p.inst.vw?.length) l.loose.push(p); }
  const pipes = [...parts.values()].filter(p => p.inst.comp === 'PIPE' && p.legs.length).map(p => ({ id: p.inst.id, leg: p.legs[0] }));
  for (const { legs, loose } of lines.values()) if (loose.length) for (let i = 0; i < legs.length; i++) {
    const { leg, id } = legs[i], o = leg[0], d = unit(sub(leg[1], leg[0])), L = gap(...leg); if (!d) continue;
    for (const p of loose) {
      const corner = p.inst.comp === 'ELBOW' || p.inst.comp === 'TEE';
      if (p.known && !corner) continue;
      const r = solidOnAxis(p.inst, o, d, 0, L); if (!r) continue;
      const mid = (r[0] + r[1]) / 2, end = mid > L / 2 ? L : 0;
      if (corner) {
        let c = null;
        for (const other of pipes) if (other.id !== id) { const t = meets(o, d, other.leg); if (t !== null && t >= r[0] - SOLID_GAP && t <= r[1] + SOLID_GAP) { c = t; break; } }
        const centre = along(o, d, c ?? mid);
        p.centre ||= centre; p.known = true; if (Math.abs((c ?? mid) - end) > 1e-6) p.legs.push([along(o, d, end), centre]);
      } else {
        const ends = r.map(t => { const at = along(o, d, t), hit = legs.flatMap(x => x.leg).find(q => gap(q, at) <= SOLID_GAP); return hit && offAxis(hit, o, d) <= STRAIGHT ? hit : at; });
        if (gap(...ends) < 1e-6) continue;
        p.legs = [ends]; p.known = true; legs.push({ leg: ends, id: p.inst.id });
      }
    }
  }
}

const AXES = { Y: [['E-W', 0], ['N-S', 2], ['EL', 1]], Z: [['E-W', 0], ['N-S', 1], ['EL', 2]] };
/** Plan and height parts of a run that is not square to the plant, else nothing. */
export function offsetsOf(a, b, up) {
  const parts = (AXES[up] || AXES.Y).map(([name, k]) => ({ name, mm: Math.round(Math.abs(b[k] - a[k])) })).filter(x => x.mm > 0);
  return parts.length > 1 ? parts : [];
}

/** Whole mm that add up to the rounded sum: the figures closest to a half give way first. */
export function closeString(lengths) {
  const out = lengths.map(Math.round); let left = Math.round(lengths.reduce((a, b) => a + b, 0)) - out.reduce((a, b) => a + b, 0);
  const step = Math.sign(left), order = lengths.map((v, i) => i).sort((a, b) => step * ((lengths[b] - out[b]) - (lengths[a] - out[a])));
  for (let i = 0; left !== 0 && order.length; i = (i + 1) % order.length, left -= step) out[order[i]] += step;
  return out;
}

export function buildDimensionChains(scene, includeIds, lineVisible = null) {
  const idSet = includeIds ? new Set(includeIds) : null;
  const active = scene.instances.filter(x => (idSet ? idSet.has(x.id) : !lineVisible || lineVisible[x.line] !== false));
  const parts = new Map(scene.instances.map(x => [x.id, readPart(x)]));
  placeSolids(parts);
  const byLine = new Map();
  for (const inst of active) for (const leg of parts.get(inst.id).legs) {
    if (gap(...leg) < 1e-6) continue;
    if (!byLine.has(inst.line)) byLine.set(inst.line, []);
    byLine.get(inst.line).push({ inst, leg });
  }
  // Points where a run may go on to the centre of a fitting that belongs to another line or sheet.
  const centres = [];
  for (const p of parts.values()) if (p.centre) for (const leg of p.legs) for (const end of leg) if (gap(end, p.centre) > 1e-6) centres.push({ end, centre: p.centre, comp: p.inst.comp });
  const pipes = [...parts.values()].filter(p => p.inst.comp === 'PIPE' && p.legs.length), chains = [];
  const outlets = [...parts.values()].filter(p => p.inst.comp === 'OLET' && p.legs.length);
  for (const [line, pieces] of byLine) for (const run of collectRuns(pieces)) {
    const members = new Set(run.map(x => x.inst.id));
    // The leg of a single fitting is its own size and stands in the material list.
    if (members.size === 1 && ['ELBOW', 'TEE', 'OLET', 'GASKET'].includes(run[0].inst.comp)) continue;
    const lead = run.reduce((a, b) => (gap(...b.leg) > gap(...a.leg) ? b : a));
    const o = lead.leg[0], d = unit(sub(lead.leg[1], lead.leg[0])), at = p => dot(sub(p, o), d);
    const spans = run.map(x => { const t = x.leg.map(at); return { inst: x.inst, leg: x.leg, a: Math.min(...t), b: Math.max(...t) }; });
    const lo = Math.min(...spans.map(s => s.a)), hi = Math.max(...spans.map(s => s.b));
    const stations = [], put = (t, name) => stations.push({ t, name });
    const touching = (t, self, want) => spans.find(s => s.inst !== self && (!want || want.includes(s.inst.comp)) && (Math.abs(s.a - t) <= TOUCH || Math.abs(s.b - t) <= TOUCH));
    for (const s of spans) {
      const comp = s.inst.comp;
      if (comp === 'PIPE' || comp === 'GASKET' || comp === 'ELBOW' || comp === 'OLET') continue;
      if (comp === 'TEE') { put(at(parts.get(s.inst.id).centre), 'tee centre'); continue; }
      if (comp === 'FLANGE') {
        const said = { EP1: s.leg[0], EP2: s.leg[1] }[s.inst.ends?.face];
        const joint = [s.a, s.b].filter(t => touching(t, s.inst, ['GASKET', 'FLANGE', 'VALVE', 'LINE_BLANK', 'BLIND']));
        const free = [s.a, s.b].filter(t => !touching(t, s.inst));
        const faces = said ? [at(said)] : joint.length ? joint : free.length ? free : [s.a, s.b];
        faces.forEach(t => put(t, 'flange face')); continue;
      }
      if (comp === 'VALVE') { if (![s.a, s.b].every(t => touching(t, s.inst, ['GASKET', 'FLANGE']))) put((s.a + s.b) / 2, 'valve centre'); continue; }
      put(s.a, `${nameOf(comp)} end`); put(s.b, `${nameOf(comp)} end`);
    }
    // Branch outlets sit on the wall of the pipe they belong to; the run is measured to the middle of the outlet.
    const od = s => Number(s.inst.meta?.odMm) || 2 * (s.inst.skel?.r || 0);
    const wide = Math.max(0, ...spans.map(od));
    for (const p of outlets) if (!members.has(p.inst.id)) {
      const foot = p.legs[0][0], t = at(foot), lean = Math.abs(dot(unit(sub(p.legs[0][1], foot)) || d, d));
      if (lean < 0.2 && t > lo && t < hi && offAxis(foot, o, d) < wide / 2 + 5) put(t, 'olet centre');
    }
    const finish = (t, dir) => {
      const here = along(o, d, t), on = p => offAxis(p, o, d) <= STRAIGHT && dir * (at(p) - t) > 0;
      const next = centres.find(c => gap(c.end, here) <= TOUCH && on(c.centre));
      if (next) return { t: at(next.centre), name: `${nameOf(next.comp)} centre` };
      const mine = spans.find(s => Math.abs((dir < 0 ? s.a : s.b) - t) < 1e-6), comp = mine?.inst.comp || 'PIPE';
      if (comp === 'OLET') for (const p of pipes) { const m = p.legs[0], u = unit(sub(m[1], m[0])); if (!u || Math.abs(dot(u, d)) > 0.2) continue; const q = meets(o, d, m); if (q !== null && dir * (q - t) > 0 && Math.abs(q - t) < 1000 && Math.abs(q - t) <= (Number(p.inst.meta?.odMm) || 2 * p.inst.skel.r) / 2 + 5) return { t: q, name: 'centre of the main pipe' }; }
      return { t, name: comp === 'ELBOW' || (comp === 'TEE' && gap(parts.get(mine.inst.id).centre, along(o, d, t)) <= TOUCH) ? `${nameOf(comp)} centre` : comp === 'FLANGE' ? (stations.some(s => s.name === 'flange face' && Math.abs(s.t - t) < 0.5) ? 'flange face' : 'flange end') : `${nameOf(comp)} end` };
    };
    const first = finish(lo, -1), last = finish(hi, 1);
    const list = [first];
    for (const s of stations.sort((a, b) => a.t - b.t)) if (s.t > first.t + 0.5 && s.t < last.t - 0.5 && s.t - list.at(-1).t >= 0.5) list.push(s);
    list.push(last);
    if (last.t - first.t < 0.5) continue;
    const upAxis = scene.upAxisAuto || 'Y', pStart = along(o, d, first.t), pEnd = along(o, d, last.t);
    // A joint of two flanges leaves only the thickness of its gasket between the faces.
    const packing = (a, b) => spans.some(s => s.inst.comp === 'GASKET' && s.a >= a - TOUCH && s.b <= b + TOUCH) && !spans.some(s => s.inst.comp !== 'GASKET' && Math.min(s.b, b) - Math.max(s.a, a) > TOUCH);
    const segments = [], gaskets = [];
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i], seg = { a: along(o, d, a.t), b: along(o, d, b.t), length: b.t - a.t, from: a.name, to: b.name };
      if (a.name === 'flange face' && b.name === 'flange face' && packing(a.t, b.t)) gaskets.push(+(b.t - a.t).toFixed(1)); else segments.push(seg);
    }
    closeString(segments.map(x => x.length)).forEach((mm, i) => { segments[i].mm = mm; });
    const repPipe = run.filter(x => x.inst.comp === 'PIPE').reduce((m, x) => (!m || gap(...x.leg) > gap(...m.leg) ? x : m), null)?.inst || lead.inst;
    chains.push({ line, dir: d, pStart, pEnd, from: first.name, to: last.name, trueMm: last.t - first.t, overallMm: Math.round(last.t - first.t), offsets: offsetsOf(pStart, pEnd, upAxis), segments: list.length > 2 ? segments : [], gaskets, supports: [], repPipe, halfOd: wide / 2 });
  }
  // Supports are measured on a string of their own, so that a fitter never has to add them up to a pipe length.
  for (const inst of active) {
    if (inst.meta?.Type !== 'SUPPORT') continue;
    let best = null;
    for (const c of chains) {
      if (c.line !== inst.line) continue;
      const t = dot(sub(inst.orig, c.pStart), c.dir), off = offAxis(inst.orig, c.pStart, c.dir);
      if (t > 0.5 && t < c.trueMm - 0.5 && off < c.halfOd + 180 && (!best || off < best.off)) best = { c, t, off };
    }
    if (best) best.c.supports.push({ t: best.t, tag: inst.meta.ComponentId || inst.comp });
  }
  for (const c of chains) {
    let from = { t: 0, name: c.from }; const out = [];
    for (const s of c.supports.sort((a, b) => a.t - b.t)) {
      if (s.t - from.t < 0.5) continue;
      out.push({ a: along(c.pStart, c.dir, from.t), b: along(c.pStart, c.dir, s.t), length: s.t - from.t, from: from.name, to: `support ${s.tag}` }); from = { t: s.t, name: `support ${s.tag}` };
    }
    closeString(out.map(x => x.length)).forEach((mm, i) => { out[i].mm = mm; });
    c.supports = out;
  }
  return chains;
}
