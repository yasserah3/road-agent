// Walls first, rooms found. Every wall line on a storey (room walls and open runs) forms one planar
// graph: lines are split where they cross or meet, overlaps merge, and each closed loop that can
// hold a room becomes a room with a floor. Lines that close no room stay as open wall runs.
// Pure functions on design records; no Three.js.
import {entityId} from './building-model.js';
import {roomRegion, planFromRegions} from './plan-model.js';
import {hasClearWidth, contains} from './orthogonal.js';

const E = 1e-6, Q = 1e4;
export const RUN_PREFIX = 'run_';
const q = v => Math.round(v * Q) / Q;
const pt = (x, z) => ({x: q(x), z: q(z)});
const key = p => p.x.toFixed(4) + ',' + p.z.toFixed(4);
const len = (a, b) => Math.hypot(b.x - a.x, b.z - a.z);
const signedArea = ps => ps.reduce((s, p, i) => { const n = ps[(i + 1) % ps.length]; return s + p[0] * n[1] - n[0] * p[1]; }, 0) / 2;
export const isRun = item => item?.kind === 'wall' && !item.asset_id && typeof item.id === 'string' && item.id.startsWith(RUN_PREFIX);
export const wallThickness = (storey, model) => storey.walls[0]?.thickness_m ?? model?.defaults?.wall_thickness_m ?? .2;

// ------------------------------------------------------------------ snapping
// A run points one of eight ways: the four square directions and the four diagonals. Its end lands
// on the grid, so any two runs meet cleanly.
export function snapRun(a, b, {step = .5, free = false} = {}) {
  const g = v => free ? q(v) : Math.round(v / step) * step;
  const start = pt(g(a.x), g(a.z));
  const dx = b.x - start.x, dz = b.z - start.z, d = Math.hypot(dx, dz);
  if (d < E) return {start, end: start, length: 0, angle: 0};
  const angle = Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const ux = Math.round(Math.cos(angle)), uz = Math.round(Math.sin(angle)), diagonal = ux !== 0 && uz !== 0;
  // Along a diagonal both coordinates move by the same grid amount.
  const along = diagonal ? g((Math.abs(dx) + Math.abs(dz)) / 2) : g(Math.abs(ux ? dx : dz));
  const end = pt(start.x + ux * along, start.z + uz * along);
  return {start, end, length: len(start, end), angle: Math.round(angle * 180 / Math.PI)};
}
export const snapPoint = (p, {step = .5, free = false} = {}) => free ? pt(p.x, p.z) : pt(Math.round(p.x / step) * step, Math.round(p.z / step) * step);
export function snapRect(a, b, opts) { const s = snapPoint(a, opts), e = snapPoint(b, opts); return {x0: Math.min(s.x, e.x), x1: Math.max(s.x, e.x), z0: Math.min(s.z, e.z), z1: Math.max(s.z, e.z)}; }

// ------------------------------------------------------------------ geometry helpers
function project(p, a, b) {
  const l2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2, t = l2 ? ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / l2 : 0;
  const c = Math.max(0, Math.min(1, t)), x = a.x + (b.x - a.x) * c, z = a.z + (b.z - a.z) * c;
  return {t, d: Math.hypot(p.x - x, p.z - z), p: {x, z}};
}
const onSegment = (p, a, b, eps = 1e-3) => { const r = project(p, a, b); return r.d < eps && r.t > -E && r.t < 1 + E; };
function cross(a, b, c, d) {
  const r = {x: b.x - a.x, z: b.z - a.z}, s = {x: d.x - c.x, z: d.z - c.z}, den = r.x * s.z - r.z * s.x;
  if (Math.abs(den) < E) return null;
  const t = ((c.x - a.x) * s.z - (c.z - a.z) * s.x) / den, u = ((c.x - a.x) * r.z - (c.z - a.z) * r.x) / den;
  return t > E && t < 1 - E && u > E && u < 1 - E ? pt(a.x + r.x * t, a.z + r.z * t) : null;
}
const collinear = (a, b, c, d) => onSegment(c, a, b, 1e-3) || onSegment(d, a, b, 1e-3) ? Math.abs((b.x - a.x) * (d.z - c.z) - (b.z - a.z) * (d.x - c.x)) < 1e-6 * Math.max(1, len(a, b) * len(c, d)) : false;

// ------------------------------------------------------------------ the graph
// The wall lines of a storey: room walls and open runs, as {a, b, run?} centrelines.
export function wallLines(storey) {
  const lines = storey.walls.map(w => ({a: pt(w.start.x, w.start.z), b: pt(w.end.x, w.end.z), wall: w.id}));
  for (const it of storey.workshop || []) if (isRun(it)) lines.push({a: pt(it.points[0].x, it.points[0].z), b: pt(it.points[1].x, it.points[1].z), run: it.id, thickness: it.thickness_m});
  return lines;
}

// Split every line where another one crosses or touches it; identical pieces count once.
export function planarize(lines) {
  const cuts = lines.map(l => [l.a, l.b]);
  for (let i = 0; i < lines.length; i++) for (let j = 0; j < i; j++) {
    const A = lines[i], B = lines[j], x = cross(A.a, A.b, B.a, B.b);
    if (x) { cuts[i].push(x); cuts[j].push(x); }
    for (const p of [B.a, B.b]) if (onSegment(p, A.a, A.b)) cuts[i].push(p);
    for (const p of [A.a, A.b]) if (onSegment(p, B.a, B.b)) cuts[j].push(p);
  }
  const pieces = new Map();
  lines.forEach((l, i) => {
    const L = len(l.a, l.b); if (L < 1e-3) return;
    const at = cuts[i].map(p => ({p: pt(p.x, p.z), t: ((p.x - l.a.x) * (l.b.x - l.a.x) + (p.z - l.a.z) * (l.b.z - l.a.z)) / (L * L)})).sort((u, v) => u.t - v.t);
    for (let k = 0; k < at.length - 1; k++) {
      const a = at[k].p, b = at[k + 1].p;
      if (len(a, b) < 1e-3) continue;
      const id = [key(a), key(b)].sort().join('|');
      if (!pieces.has(id)) pieces.set(id, {a, b, id, from: [l]}); else pieces.get(id).from.push(l);
    }
  });
  return [...pieces.values()];
}

// Closed loops of a planar set of pieces. Returns the bounded faces as point loops (x, z) with a
// positive area in the storey's convention, plus the pieces each face uses.
export function findLoops(pieces) {
  // Pieces with a free end close nothing; peel them off first.
  let core = pieces.slice();
  for (let changed = true; changed;) {
    changed = false;
    const degree = new Map();
    for (const p of core) for (const k of [key(p.a), key(p.b)]) degree.set(k, (degree.get(k) || 0) + 1);
    const keep = core.filter(p => degree.get(key(p.a)) > 1 && degree.get(key(p.b)) > 1);
    if (keep.length !== core.length) { core = keep; changed = true; }
  }
  const nodes = new Map(), at = k => { if (!nodes.has(k)) nodes.set(k, []); return nodes.get(k); };
  for (const p of core) { at(key(p.a)).push({to: p.b, piece: p}); at(key(p.b)).push({to: p.a, piece: p}); }
  const pos = new Map(); for (const p of core) { pos.set(key(p.a), p.a); pos.set(key(p.b), p.b); }
  for (const [k, list] of nodes) { const o = pos.get(k); list.sort((u, v) => Math.atan2(u.to.z - o.z, u.to.x - o.x) - Math.atan2(v.to.z - o.z, v.to.x - o.x)); }
  const seen = new Set(), faces = [];
  for (const [k, list] of nodes) for (const first of list) {
    const start = k + '>' + key(first.to);
    if (seen.has(start)) continue;
    const loop = [], used = [];
    let from = k, edge = first, guard = 0;
    while (guard++ < 10000) {
      const id = from + '>' + key(edge.to);
      if (seen.has(id)) break;
      seen.add(id); loop.push(pos.get(from)); used.push(edge.piece);
      const here = key(edge.to), out = nodes.get(here), back = out.findIndex(e => key(e.to) === from);
      const next = out[(back - 1 + out.length) % out.length];
      from = here; edge = next;
    }
    if (loop.length < 3) continue;
    const points = loop.map(p => [p.x, p.z]);
    faces.push({points, pieces: used, area: signedArea(points)});
  }
  // The outside of each connected group runs the other way round; keep the inside faces.
  return {faces: faces.filter(f => f.area > E && new Set(f.pieces).size === f.pieces.length), core};
}

const simplify = ps => ps.filter((p, i) => { const a = ps[(i - 1 + ps.length) % ps.length], b = ps[(i + 1) % ps.length]; return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-9; });
const orthogonal = ps => ps.every((p, i) => { const n = ps[(i + 1) % ps.length]; return Math.abs(p[0] - n[0]) < E || Math.abs(p[1] - n[1]) < E; });
function insidePoint(ps) {
  // A point just inside the first edge (inside lies to the left of travel for these loops).
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i], b = ps[(i + 1) % ps.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < E) continue;
    for (const s of [1, -1]) { const x = (a[0] + b[0]) / 2 - (b[1] - a[1]) / l * .05 * s, z = (a[1] + b[1]) / 2 + (b[0] - a[0]) / l * .05 * s; if (contains(ps, x, z)) return [x, z]; }
  }
  return ps[0];
}

// ------------------------------------------------------------------ rebuilding a storey
// Turn wall lines into rooms (closed loops) and open runs (everything else). Rooms keep the id,
// name, finishes and style of the old room they cover; walls keep their id, finishes and the
// doors, windows and additions on them where the same stretch of wall survives.
export function rebuildStorey(storey, lines, {thickness = .2, regions: hints = null, carry = []} = {}) {
  const pieces = planarize(lines), {faces} = findLoops(pieces), t = thickness;
  const why = [], oldRegions = hints ? hints.slice() : [];
  if (!hints) for (const r of storey.rooms) { try { oldRegions.push(roomRegion(storey, r)); } catch { /* an invalid old room is simply replaced */ } }
  const accepted = [];
  for (const f of faces.sort((a, b) => a.area - b.area)) {
    const ps = simplify(f.points);
    if (!orthogonal(ps)) { why.push('A loop with a 45° wall stays open walls for now (rooms are square-cornered).'); continue; }
    if (!hasClearWidth(ps, .5 + t)) { why.push('A loop narrower than ' + (.5 + t).toFixed(2) + ' m is too small for a room.'); continue; }
    // A loop around another loop (a group standing inside a room) would overlap it.
    if (accepted.some(a => contains(ps, ...insidePoint(a.points)))) { why.push('A room drawn inside another room is not supported yet.'); continue; }
    accepted.push({points: ps, pieces: f.pieces, area: f.area});
  }
  // Each old room goes to the new loop that covers most of it (its inside point).
  const used = new Set(storey.rooms.map(r => r.name)), fresh = () => { let i = 1; while (used.has('Room ' + i)) i++; used.add('Room ' + i); return 'Room ' + i; };
  const claimed = new Set(), regions = accepted.sort((a, b) => b.area - a.area).map(f => {
    const old = oldRegions.find(r => !claimed.has(r.room.id) && contains(f.points, ...insidePoint(r.points))) || oldRegions.find(r => !claimed.has(r.room.id) && contains(r.points, ...insidePoint(f.points)));
    const parent = old || oldRegions.find(r => contains(r.points, ...insidePoint(f.points)));
    if (old) claimed.add(old.room.id);
    const room = old ? {...structuredClone(old.room), boundary: []} : {
      id: entityId('room'), name: fresh(), boundary: [],
      ...(parent ? {materials: structuredClone(parent.room.materials ?? {floor: null, ceiling: null}), ...(parent.room.style_id ? {style_id: parent.room.style_id} : {})} : {materials: {floor: null, ceiling: null}}),
    };
    return {room, points: f.points};
  });
  const next = structuredClone(storey);
  const roomPieces = new Set(accepted.flatMap(f => f.pieces.map(p => p.id)));
  // Doors, windows and additions on a stretch of wall that no longer bounds a room are removed.
  const onRoomWall = (a, b) => [...roomPieces].some(id => { const p = pieces.find(x => x.id === id); return onSegment(a, p.a, p.b) && onSegment(b, p.a, p.b); }) || regions.length && accepted.some(f => f.points.some((s, i) => { const e = f.points[(i + 1) % f.points.length], A = {x: s[0], z: s[1]}, B = {x: e[0], z: e[1]}; return onSegment(a, A, B) && onSegment(b, A, B); }));
  const span = (wallId, from, width) => { const w = storey.walls.find(x => x.id === wallId); if (!w) return null; const L = len(w.start, w.end), dx = (w.end.x - w.start.x) / L, dz = (w.end.z - w.start.z) / L; return [{x: w.start.x + dx * from, z: w.start.z + dz * from}, {x: w.start.x + dx * (from + width), z: w.start.z + dz * (from + width)}]; };
  const removed = {openings: 0, features: 0};
  next.openings = next.openings.filter(o => { const s = span(o.wall_id, o.offset_m, o.width_m), ok = s && onRoomWall(...s); if (!ok) removed.openings++; return ok; });
  if (next.features) next.features = next.features.filter(f => { if (!f.wall_id) return true; const s = span(f.wall_id, f.kind === 'wall-column' ? f.offset_m - f.width_m / 2 : f.offset_m, f.width_m), ok = s && onRoomWall(...s); if (!ok) removed.features++; return ok; });
  if (regions.length) planFromRegions(next, regions, t);
  else { next.walls = []; next.rooms = []; next.openings = []; next.footprint = null; if (next.features) next.features = next.features.filter(f => !f.wall_id); }
  // Open runs: every piece that bounds no room, joined back into straight runs where nothing meets them.
  const runs = pieces.filter(p => !roomPieces.has(p.id));
  next.workshop = (storey.workshop || []).filter(it => !isRun(it)).concat(runItems(runs, pieces, storey, t));
  if (next.workshop.length === 0 && storey.workshop == null) delete next.workshop;
  for (const {opening, a, b} of carry) {
    const host = next.walls.find(w => onSegment(a, w.start, w.end) && onSegment(b, w.start, w.end));
    if (!host) { removed.openings++; continue; }
    const L = len(host.start, host.end), hx = (host.end.x - host.start.x) / L, hz = (host.end.z - host.start.z) / L, same = (b.x - a.x) * hx + (b.z - a.z) * hz > 0, p = same ? a : b;
    next.openings.push({...opening, wall_id: host.id, offset_m: (p.x - host.start.x) * hx + (p.z - host.start.z) * hz, facing: same ? opening.facing : opening.facing === 'left' ? 'right' : 'left'});
  }
  return {storey: next, rooms: regions.length, runs: runs.length, notes: [...new Set(why)], removed};
}

function runItems(runs, all, storey, t) {
  const degree = new Map();
  for (const p of all) for (const k of [key(p.a), key(p.b)]) degree.set(k, (degree.get(k) || 0) + 1);
  const left = new Set(runs), out = [];
  const direction = p => { const L = len(p.a, p.b); return [(p.b.x - p.a.x) / L, (p.b.z - p.a.z) / L]; };
  for (const p of runs) {
    if (!left.has(p)) continue;
    left.delete(p);
    let a = p.a, b = p.b; const [ux, uz] = direction(p), from = [...p.from];
    // Grow both ends through nodes where only this straight run passes.
    for (let grow = true; grow;) {
      grow = false;
      for (const o of left) {
        const [vx, vz] = direction(o); if (Math.abs(ux * vz - uz * vx) > 1e-9) continue;
        for (const [end, set] of [[b, v => { b = v; }], [a, v => { a = v; }]]) {
          if (degree.get(key(end)) !== 2) continue;
          const other = key(o.a) === key(end) ? o.b : key(o.b) === key(end) ? o.a : null;
          if (other) { set(other); left.delete(o); from.push(...o.from); grow = true; break; }
        }
        if (grow) break;
      }
    }
    const source = from.find(l => l.run && onSegment(a, l.a, l.b) && onSegment(b, l.a, l.b));
    const keepId = source && !out.some(r => r.id === source.run) ? source.run : null;
    const old = keepId && (storey.workshop || []).find(it => it.id === keepId);
    out.push({...(old || {}), id: keepId || RUN_PREFIX + entityId('w').slice(2, 26), name: 'Wall run', kind: 'wall', asset_id: null, assembly_id: null, host_id: null, parent_id: null, operation: 'add',
      points: [{x: a.x, z: a.z}, {x: b.x, z: b.z}], x: 0, y: 0, z: 0, scale: [1, 1, 1], rotation_deg: 0, height_m: old?.height_m ?? null, thickness_m: old?.thickness_m ?? source?.thickness ?? t});
  }
  return out;
}

// ------------------------------------------------------------------ gestures
// Each returns {storey, ...} for one undo step, or throws with a message for the status line.
const rectLines = r => { const a = pt(r.x0, r.z0), b = pt(r.x1, r.z0), c = pt(r.x1, r.z1), d = pt(r.x0, r.z1); return [{a, b}, {a: b, b: c}, {a: c, b: d}, {a: d, b: a}]; };

export function addRun(storey, start, end, opts = {}) {
  if (len(start, end) < Math.max(.3, (opts.thickness || .2) + .05)) throw new Error('Drag a little further: a wall run needs at least ' + Math.max(.3, (opts.thickness || .2) + .05).toFixed(2) + ' m.');
  return rebuildStorey(storey, [...wallLines(storey), {a: pt(start.x, start.z), b: pt(end.x, end.z)}], opts);
}
export function addRoomRect(storey, rect, opts = {}) {
  const t = opts.thickness || .2;
  if (rect.x1 - rect.x0 < .5 + 2 * t || rect.z1 - rect.z0 < .5 + 2 * t) throw new Error('A room needs at least ' + (.5 + 2 * t).toFixed(2) + ' m on each side.');
  return rebuildStorey(storey, [...wallLines(storey), ...rectLines(rect)], opts);
}
// Ctrl + drag: delete the wall pieces the drag line crosses or runs along.
export function eraseAlong(storey, start, end, opts = {}) {
  const pieces = planarize(wallLines(storey));
  const hit = pieces.filter(p => cross(start, end, p.a, p.b) || collinear(p.a, p.b, start, end) && (onSegment(start, p.a, p.b) || onSegment(end, p.a, p.b) || onSegment(p.a, start, end) || onSegment(p.b, start, end)) || project(start, p.a, p.b).d < .05 && len(start, end) < .05);
  if (!hit.length) throw new Error('Drag across the walls to delete them.');
  return {...rebuildStorey(storey, pieces.filter(p => !hit.includes(p)), opts), erased: hit.length};
}
// Ctrl + click, click: delete the stretch of wall between the two clicks.
export function eraseSpan(storey, first, second, opts = {}) {
  const lines = wallLines(storey), pieces = planarize(lines);
  const host = pieces.map(p => ({p, d: project(first, p.a, p.b).d})).sort((a, b) => a.d - b.d)[0];
  if (!host || host.d > .6) throw new Error('Click on a wall to start the stretch to delete.');
  const {a, b} = host.p, A = project(first, a, b), B = project(second, {x: a.x - (b.x - a.x) * 1e4, z: a.z - (b.z - a.z) * 1e4}, {x: b.x + (b.x - a.x) * 1e4, z: b.z + (b.z - a.z) * 1e4});
  const p0 = pt(A.p.x, A.p.z), p1 = pt(B.p.x, B.p.z);
  if (len(p0, p1) < .05) throw new Error('Click a second point further along the same wall.');
  // Cut the wall line at both clicks, then drop what lies between them.
  const cut = planarize([...pieces, {a: p0, b: p1, probe: true}]).filter(p => !p.from.every(l => l.probe));
  const between = cut.filter(p => p.from.some(l => l.probe) && collinear(p0, p1, p.a, p.b));
  if (!between.length) throw new Error('Both clicks must be on the same wall line.');
  return {...rebuildStorey(storey, cut.filter(p => !between.includes(p)).map(p => ({...p.from.find(l => !l.probe), a: p.a, b: p.b})), opts), erased: between.length};
}
// Shift + Ctrl + drag (or Ctrl + drag with the Room tool): delete every wall inside the rectangle.
export function eraseInside(storey, rect, opts = {}) {
  const box = [{a: pt(rect.x0, rect.z0), b: pt(rect.x1, rect.z0)}, {a: pt(rect.x1, rect.z0), b: pt(rect.x1, rect.z1)}, {a: pt(rect.x1, rect.z1), b: pt(rect.x0, rect.z1)}, {a: pt(rect.x0, rect.z1), b: pt(rect.x0, rect.z0)}].map(l => ({...l, probe: true}));
  const cut = planarize([...wallLines(storey), ...box]).filter(p => !p.from.every(l => l.probe));
  const inside = p => { const m = {x: (p.a.x + p.b.x) / 2, z: (p.a.z + p.b.z) / 2}; return m.x >= rect.x0 - E && m.x <= rect.x1 + E && m.z >= rect.z0 - E && m.z <= rect.z1 + E; };
  const gone = cut.filter(inside);
  if (!gone.length) throw new Error('No walls inside that rectangle.');
  return {...rebuildStorey(storey, cut.filter(p => !inside(p)).map(p => ({...p.from.find(l => !l.probe), a: p.a, b: p.b})), opts), erased: gone.length};
}
// What the next gesture would delete, for the red preview.
export function erasePreview(storey, kind, start, end) {
  try {
    const pieces = planarize(wallLines(storey));
    if (kind === 'rect') { const r = {x0: Math.min(start.x, end.x), x1: Math.max(start.x, end.x), z0: Math.min(start.z, end.z), z1: Math.max(start.z, end.z)}; return pieces.filter(p => { const m = {x: (p.a.x + p.b.x) / 2, z: (p.a.z + p.b.z) / 2}; return m.x >= r.x0 - E && m.x <= r.x1 + E && m.z >= r.z0 - E && m.z <= r.z1 + E; }); }
    return pieces.filter(p => cross(start, end, p.a, p.b) || collinear(p.a, p.b, start, end) && (onSegment(p.a, start, end) || onSegment(p.b, start, end) || onSegment(start, p.a, p.b)));
  } catch { return []; }
}

// ------------------------------------------------------------------ rooms as things
// Move, turn, copy or delete a whole room. Its own walls (and the doors and windows in them) go
// with it; a wall it shares with a neighbour stays for the neighbour. The room keeps its id,
// name and finishes.
const roomTransform = (room, {dx = 0, dz = 0, turn = 0}) => {
  const xs = room.points.map(p => p[0]), zs = room.points.map(p => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const c = Math.round(Math.cos(turn * Math.PI / 2)), s = Math.round(Math.sin(turn * Math.PI / 2));
  // Turning a room whose size is an odd number of grid steps keeps its corners on the grid.
  return p => { const x = p.x - cx, z = p.z - cz; return pt(cx + dx + (c * x - s * z), cz + dz + (s * x + c * z)); };
};
export function roomParts(storey, roomId) {
  const room = storey.rooms.find(r => r.id === roomId); if (!room) throw new Error('Select a room first.');
  const region = roomRegion(storey, room), own = new Set(), shared = new Set();
  for (const e of room.boundary) (storey.rooms.some(r => r !== room && r.boundary.some(x => x.wall_id === e.wall_id)) ? shared : own).add(e.wall_id);
  return {room, region, own, shared};
}
function openingSpans(storey, wallIds, map) {
  return storey.openings.filter(o => wallIds.has(o.wall_id)).map(o => {
    const w = storey.walls.find(x => x.id === o.wall_id), L = len(w.start, w.end), dx = (w.end.x - w.start.x) / L, dz = (w.end.z - w.start.z) / L;
    const a = {x: w.start.x + dx * o.offset_m, z: w.start.z + dz * o.offset_m}, b = {x: a.x + dx * o.width_m, z: a.z + dz * o.width_m};
    return {opening: o, a: map(a), b: map(b)};
  });
}
export function transformRoom(storey, roomId, move, opts = {}) {
  const {room, region, own} = roomParts(storey, roomId), map = roomTransform(region, move);
  const loop = region.points.map(([x, z]) => map({x, z})), lines = wallLines(storey).filter(l => !own.has(l.wall));
  const edges = loop.map((a, i) => ({a, b: loop[(i + 1) % loop.length]}));
  if (opts.inPlot && !opts.inPlot(loop)) throw new Error('The room would leave the plot.');
  const carry = openingSpans(storey, new Set([...own, ...room.boundary.map(e => e.wall_id)].filter(id => own.has(id))), map);
  const moving = new Set(carry.map(c => c.opening.id));
  const base = {...structuredClone(storey), openings: storey.openings.filter(o => !moving.has(o.id))};
  const hints = storey.rooms.filter(r => r !== room).map(r => { try { return roomRegion(storey, r); } catch { return null; } }).filter(Boolean);
  hints.unshift({room, points: loop.map(p => [p.x, p.z])});
  return rebuildStorey(base, [...lines, ...edges], {...opts, regions: hints, carry});
}
export function copyRoom(storey, roomId, move, opts = {}) {
  const {room, region} = roomParts(storey, roomId), map = roomTransform(region, move), loop = region.points.map(([x, z]) => map({x, z}));
  if (opts.inPlot && !opts.inPlot(loop)) throw new Error('The copy would leave the plot.');
  const twin = {...structuredClone(room), id: entityId('room'), name: room.name + ' copy', boundary: []};
  const carry = openingSpans(storey, new Set(room.boundary.map(e => e.wall_id)), map).map(c => ({...c, opening: {...c.opening, id: entityId('op')}}));
  const hints = storey.rooms.map(r => { try { return roomRegion(storey, r); } catch { return null; } }).filter(Boolean);
  hints.push({room: twin, points: loop.map(p => [p.x, p.z])});
  const result = rebuildStorey(storey, [...wallLines(storey), ...loop.map((a, i) => ({a, b: loop[(i + 1) % loop.length]}))], {...opts, regions: hints, carry});
  return {...result, room_id: result.storey.rooms.some(r => r.id === twin.id) ? twin.id : null};
}
export function deleteRoomWalls(storey, roomId, opts = {}) {
  const {own} = roomParts(storey, roomId);
  return rebuildStorey(storey, wallLines(storey).filter(l => !own.has(l.wall)), opts);
}
