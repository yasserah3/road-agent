// Traffic: cars on the road lanes, people on the sidewalks, traffic lights at junctions.
// Self-contained (THREE is passed in), so the exported HTML viewer runs the same file.
//
// How it follows real traffic practice (right-hand traffic, as in Saudi Arabia):
//   Lanes        Left turns only from the leftmost lane, into the far road's leftmost lane;
//                right turns only from the rightmost lane, into its rightmost lane; going
//                straight keeps the lane. At a T-junction (no straight road) the left half of
//                the lanes turn left, the right half turn right. Every lane always has a way
//                on. No U-turns: where a road ends at the edge of the scene, cars drive out
//                and new cars drive in there.
//   Lights       Green, then yellow, then all red, then the next road's green. Yellow follows
//                the ITE change-interval formula (1 s reaction + speed / (2 x 3.05 m/s2),
//                3-6 s); all red is (junction width + car length) / speed, at least 1 s.
//                Plans: opposite roads together (the default; left turns give way to oncoming
//                traffic) or each road in turn (split phasing: no crossing traffic).
//                Timing: smart (actuated: green for at least the minimum, kept while cars keep
//                arriving, ended after a gap or at the maximum; roads with nobody waiting are
//                skipped) or a fixed cycle.
//                Right turn on red: allowed after stopping when the way is clear (KSA).
//   Junction     A car goes in only when no car is on (or has started into) a turn that crosses or
//                joins its own, and there is room on the road it turns into (no blocking the box).
//                Left turns give way to oncoming straight and right turns; right on red gives way
//                to everyone with green.
//   No lights    The wider road has priority; on equal roads whoever stopped first goes first,
//                and an arriving car gives way to the car on its right.
// Generated roads are prepared first: duplicate centrelines are dropped (the pieces that end at
// junctions are kept), and a road is split where another road meets or crosses it at the same
// height, so every meeting point is a junction (bridges cross without one).
//
// A street: {id, pts: [[x, y, z], ...] (its centreline, metres), width_m, lanes: [along, against]}.

export const DEFAULTS = {enabled: false, cars: 30, people: 24, speed_kmh: 50, sim_speed: 1, seed: 7, show_lanes: false,
  lights: 'all', plan: 'paired', timing: 'smart', min_green_s: 8, max_green_s: 40, green_s: 20, auto_clearance: true, yellow_s: 3, allred_s: 2,
  right_on_red: true, signal_modes: {}, find_roads: true};
export const CAR_TYPES = [
  {id: 'sedan', name: 'Sedan', length: 4.5, width: 1.8, height: 1.45, cabin: [0.42, 0.45], colours: ['#c8ccd2', '#2b2f36', '#8a1d1d', '#1e3f73', '#f2f2f0']},
  {id: 'hatchback', name: 'Hatchback', length: 3.9, width: 1.75, height: 1.5, cabin: [0.5, 0.42], colours: ['#d23b2a', '#f2f2f0', '#3a6ea5', '#555b63']},
  {id: 'suv', name: 'SUV', length: 4.8, width: 1.95, height: 1.8, cabin: [0.55, 0.42], colours: ['#1d1f22', '#e8e6e1', '#5b5f4a', '#7a7f87']},
  {id: 'taxi', name: 'Taxi', length: 4.6, width: 1.8, height: 1.5, cabin: [0.45, 0.45], colours: ['#f2c12e']},
  {id: 'van', name: 'Van', length: 5.2, width: 2.0, height: 2.2, cabin: [0.85, 0.38], colours: ['#f2f2f0', '#c8ccd2', '#264d73']},
  {id: 'bus', name: 'Bus', length: 11.5, width: 2.5, height: 3.1, cabin: [0.96, 0.4], colours: ['#2f7d4f', '#d9a21b', '#b33a3a']},
];
export const PEOPLE_TYPES = [
  {id: 'casual', name: 'Casual', height: 1.75, colours: ['#3a6ea5', '#8a1d1d', '#2f7d4f', '#d9a21b', '#555b63']},
  {id: 'formal', name: 'Formal', height: 1.8, colours: ['#1d1f22', '#2b3a4f', '#4a4a4a']},
  {id: 'robe', name: 'Thobe / abaya', height: 1.78, colours: ['#f4f2ec', '#1b1b1d', '#e9e4d8']},
  {id: 'child', name: 'Child', height: 1.25, colours: ['#e07a2f', '#3aa0c8', '#c84f9a']},
];
export const DEFAULT_FLEET = {cars: CAR_TYPES.map(t => t.id), people: PEOPLE_TYPES.map(t => t.id)};

// Older saved options, read into the current ones.
export function normaliseSettings(s = {}) {
  const out = {...DEFAULTS, ...s};
  if (s.signals === false && !s.lights) out.lights = 'none';
  delete out.signals;
  for (const [k, lo, hi] of [['cars', 0, 500], ['people', 0, 800], ['speed_kmh', 10, 130], ['sim_speed', 0, 8], ['min_green_s', 3, 60], ['max_green_s', 5, 180], ['green_s', 3, 180], ['yellow_s', 1, 10], ['allred_s', 0, 10]])
    out[k] = Math.min(hi, Math.max(lo, Number.isFinite(+out[k]) ? +out[k] : DEFAULTS[k]));
  if (out.max_green_s < out.min_green_s) out.max_green_s = out.min_green_s;
  if (!['all', 'major', 'none'].includes(out.lights)) out.lights = 'all';
  if (!['split', 'paired'].includes(out.plan)) out.plan = 'paired';
  if (!['smart', 'fixed'].includes(out.timing)) out.timing = 'smart';
  return out;
}

// ---------------------------------------------------------------- small helpers
export function random(seed) {
  let s = seed >>> 0;
  const next = () => { s = s + 0x6D2B79F5 >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return {next, range: (a, b) => a + (b - a) * next(), pick: list => list[Math.floor(next() * list.length)], chance: p => next() < p};
}
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const unit2 = (dx, dz) => { const l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };

export function makePath(pts) {
  const arc = [0];
  for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  return {pts, arc, length: arc.at(-1)};
}
export function pointAt(path, s) {
  const {pts, arc} = path;
  if (s <= 0) return {p: pts[0], dir: unit2(pts[1][0] - pts[0][0], pts[1][2] - pts[0][2])};
  if (s >= path.length) { const n = pts.length; return {p: pts[n - 1], dir: unit2(pts[n - 1][0] - pts[n - 2][0], pts[n - 1][2] - pts[n - 2][2])}; }
  let lo = 0, hi = arc.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (arc[mid] <= s) lo = mid; else hi = mid; }
  const t = (s - arc[lo]) / ((arc[hi] - arc[lo]) || 1), a = pts[lo], b = pts[hi];
  return {p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], dir: unit2(b[0] - a[0], b[2] - a[2])};
}
// A polyline moved sideways by d metres (positive: to the right of travel).
function offset(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], [dx, dz] = unit2(b[0] - a[0], b[2] - a[2]);
    return [p[0] - dz * d, p[1], p[2] + dx * d];
  });
}
function trim(pts, from, to) {
  const path = makePath(pts), a = Math.min(from, path.length * .4), b = Math.max(path.length - to, path.length * .6);
  if (b - a < 1) return null;
  const out = [pointAt(path, a).p];
  for (let i = 1; i < pts.length - 1; i++) if (path.arc[i] > a && path.arc[i] < b) out.push(pts[i]);
  out.push(pointAt(path, b).p);
  return out;
}
function bezier(p0, d0, p3, d3, steps = 10) {
  const L = Math.max(1, flat(p0, p3)) / 3, p1 = [p0[0] + d0[0] * L, p0[1], p0[2] + d0[1] * L], p2 = [p3[0] - d3[0] * L, p3[1], p3[2] - d3[1] * L], out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    out.push([0, 1, 2].map(k => w[0] * p0[k] + w[1] * p1[k] + w[2] * p2[k] + w[3] * p3[k]));
  }
  return out;
}
// The nearest point on a polyline: {d, i (segment), t, p, s (distance along)}.
function project(pts, q) {
  let best = null, s = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], l2 = dx * dx + dz * dz || 1e-9, len = Math.sqrt(l2);
    const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[2] - a[2]) * dz) / l2)), p = [a[0] + dx * t, a[1] + (b[1] - a[1]) * t, a[2] + dz * t], d = flat(p, q);
    if (!best || d < best.d) best = {d, i, t, p, s: s + t * len};
    s += len;
  }
  return best;
}
function segmentCross(a, b, c, d) {
  const r = [b[0] - a[0], b[2] - a[2]], q = [d[0] - c[0], d[2] - c[2]], den = r[0] * q[1] - r[1] * q[0];
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * q[1] - (c[2] - a[2]) * q[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[2] - a[2]) * r[0]) / den;
  // Half open ([0, 1)): roads that cross exactly at a point of both centrelines (a grid drawn on whole metres)
  // count once, on the segments that start there.
  return t >= 0 && t < 1 && u >= 0 && u < 1 ? {t, u} : null;
}
function splitAt(pts, s) {
  const path = makePath(pts), at = pointAt(path, s).p, left = [], right = [at];
  // A cut right on a point of the line: that point is not repeated (a zero-length piece would turn
  // the lanes' sideways offset at that end).
  for (let i = 0; i < pts.length; i++) if (Math.abs(path.arc[i] - s) > 1e-6) (path.arc[i] < s ? left : right).push(pts[i]);
  left.push(at);
  return [left, right].filter(p => p.length >= 2 && makePath(p).length > .5);
}

// Generated roads: drop duplicated centrelines, split roads where others meet or cross them.
export function prepareStreets(streets) {
  let list = (streets || []).filter(s => Array.isArray(s.pts) && s.pts.length >= 2 && makePath(s.pts).length >= 2).map(s => ({...s, length: makePath(s.pts).length}));
  // 1. A road whose centreline mostly lies on shorter roads (a highway drawn whole as well as in
  //    pieces) is dropped: the pieces end at the junctions.
  list = list.filter((s, i) => {
    let covered = 0, longest = 0;
    for (const p of s.pts) {
      const hit = list.find((o, k) => k !== i && Math.abs((o.width_m || 6) - (s.width_m || 6)) < Math.max(4, .5 * (s.width_m || 6)) && project(o.pts, p).d < Math.max(1.5, .25 * Math.min(o.width_m || 6, s.width_m || 6)));
      if (hit) { covered++; longest = Math.max(longest, hit.length); }
    }
    // Covered by shorter roads: this is the whole-road duplicate; covered by a longer one: keep it.
    return covered / s.pts.length < .7 || longest >= s.length - 1;
  }).filter((s, i, all) => {
    // Of exact twins (either direction) keep the first.
    const j = all.findIndex(o => Math.abs(o.length - s.length) < 1 && Math.min(flat(o.pts[0], s.pts[0]) + flat(o.pts.at(-1), s.pts.at(-1)), flat(o.pts[0], s.pts.at(-1)) + flat(o.pts.at(-1), s.pts[0])) < 3);
    return j === i;
  });
  // 2. Split where a road's end meets another road's middle (a T) or two roads cross at the same height.
  const cuts = list.map(() => []);
  list.forEach((s, i) => {
    for (const end of [s.pts[0], s.pts.at(-1)]) list.forEach((o, k) => {
      if (k === i) return;
      const hit = project(o.pts, end), reach = (o.width_m || 6) / 2 + Math.max(4, (s.width_m || 6) * .5);
      // Near the other road's own end it is a corner, which the end-to-end join handles; split only
      // where a real piece of road is left on both sides.
      const join = Math.max(6, .65 * ((o.width_m || 6) + (s.width_m || 6))), clear = along => Math.hypot(along, hit.d) > join && along > 3;
      if (hit.d < reach && clear(hit.s) && clear(o.length - hit.s) && Math.abs(hit.p[1] - end[1]) < 2) cuts[k].push(hit.s);
    });
    list.forEach((o, k) => {
      if (k <= i) return;
      let sa = 0;
      for (let a = 0; a < s.pts.length - 1; a++) {
        const A = s.pts[a], B = s.pts[a + 1], la = flat(A, B); let sb = 0;
        for (let b = 0; b < o.pts.length - 1; b++) {
          const C = o.pts[b], D = o.pts[b + 1], lb = flat(C, D), x = segmentCross(A, B, C, D);
          if (x && Math.abs((A[1] + (B[1] - A[1]) * x.t) - (C[1] + (D[1] - C[1]) * x.u)) < 2) { cuts[i].push(sa + la * x.t); cuts[k].push(sb + lb * x.u); }
          sb += lb;
        }
        sa += la;
      }
    });
  });
  const out = [];
  list.forEach((s, i) => {
    const at = [...new Set(cuts[i].map(v => Math.round(v * 10) / 10))].sort((a, b) => a - b).filter((v, k, all) => !k || v - all[k - 1] > 4);
    if (!at.length) { out.push(s); return; }
    let rest = s.pts, used = 0, n = 0;
    for (const cut of at) { const parts = splitAt(rest, cut - used); if (parts.length === 2) { out.push({...s, id: s.id + '#' + n++, pts: parts[0]}); rest = parts[1]; used = cut; } }
    out.push({...s, id: at.length ? s.id + '#' + n : s.id, pts: rest});
  });
  return out.map(({length, ...s}) => s);
}

// ---------------------------------------------------------------- network
export function buildNetwork(raw, {sidewalkOffset = 1.6, prepare = true} = {}) {
  const streets = prepare ? prepareStreets(raw) : (raw || []).filter(s => Array.isArray(s.pts) && s.pts.length >= 2 && makePath(s.pts).length >= 2);
  // Street ends meeting within reach of each other form a junction.
  const ends = [];
  streets.forEach((s, i) => { for (const at of [0, 1]) { const p = at ? s.pts.at(-1) : s.pts[0], q = at ? s.pts.at(-2) : s.pts[1]; ends.push({street: i, at, p, out: unit2(p[0] - q[0], p[2] - q[2]), width: s.width_m || 6}); } });
  // A junction never holds both ends of one road (a short road would otherwise fold into a single
  // junction); the closest pairs join first.
  const parent = ends.map((_, i) => i), find = i => parent[i] === i ? i : (parent[i] = find(parent[i])), roads = ends.map(e => new Set([e.street]));
  const pairs = [];
  for (let i = 0; i < ends.length; i++) for (let j = 0; j < i; j++) {
    const d = flat(ends[i].p, ends[j].p);
    if (ends[i].street !== ends[j].street && d <= Math.max(6, .65 * (ends[i].width + ends[j].width)) && Math.abs(ends[i].p[1] - ends[j].p[1]) < 2) pairs.push([d, i, j]);
  }
  for (const [, i, j] of pairs.sort((a, b) => a[0] - b[0])) {
    const a = find(i), b = find(j);
    if (a === b || [...roads[a]].some(r => roads[b].has(r))) continue;
    parent[a] = b; for (const r of roads[a]) roads[b].add(r);
  }
  const groups = new Map();
  ends.forEach((e, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(e); });
  const junctions = [];
  for (const members of groups.values()) {
    const c = [0, 1, 2].map(k => members.reduce((sum, e) => sum + e.p[k], 0) / members.length);
    const j = {id: 'j' + Math.round(c[0] * 10) / 10 + '_' + Math.round(c[2] * 10) / 10, centre: c, members, approaches: [], signal: null, real: members.length >= 3, deadEnd: members.length === 1};
    // The junction's size: the widest road plus a crossing's width (for the all-red time).
    j.stopFromCentre = j.real ? Math.max(...members.map(e => e.width)) / 2 + 2.5 : 0;
    j.width = j.real ? 2 * j.stopFromCentre : 0;
    // Each road stops clear of the widest road it crosses (not its own width): a main road's cars
    // stop just before a narrow side street, not as far back as the side street's stop line. Where
    // a road meets another at a sharp angle (less than a right angle) their edges meet further out,
    // so its stop line moves back to there.
    for (const e of members) {
      e.junction = j;
      let stop = 0;
      if (j.real) for (const o of members) {
        if (o === e) continue;
        const cos = e.out[0] * o.out[0] + e.out[1] * o.out[1], sin = Math.abs(e.out[0] * o.out[1] - e.out[1] * o.out[0]);
        let need = o.width / 2;
        if (cos > -.87) need = Math.max(need, (o.width / 2 + e.width / 2 * cos) / Math.max(.34, sin));   // up to 150 degrees apart, at least 20
        stop = Math.max(stop, need);
      }
      e.trim = Math.max(0, (j.real ? stop + 2.5 : 0) - flat(e.p, c));
    }
    junctions.push(j);
  }
  // Lanes: index 0 is the leftmost (next to the centre line), the last the rightmost.
  const lanes = [];
  streets.forEach((s, i) => {
    const [a, b] = s.lanes || [1, 1], total = Math.max(1, a + b), w = Math.min(3.6, Math.max(2.4, (s.width_m || 6) / total));
    const startEnd = ends.find(e => e.street === i && e.at === 0), endEnd = ends.find(e => e.street === i && e.at === 1);
    for (const [count, forward] of [[a, true], [b, false]]) for (let k = 0; k < count; k++) {
      const centre = forward ? s.pts : [...s.pts].reverse(), d = (b === 0 || a === 0 ? k + .5 - count / 2 : k + .5) * w;
      const from = forward ? startEnd : endEnd, to = forward ? endEnd : startEnd;
      const pts = trim(offset(centre, d), from.trim, to.trim);
      if (!pts) continue;
      lanes.push({id: `${s.id}:${forward ? 'f' : 'b'}${k}`, kind: 'lane', street: i, width_m: s.width_m || 6, forward, index: k, count, width: w, path: makePath(pts), from: from.junction, to: to.junction, next: [], cars: []});
    }
  });
  // Turns through each junction, by the lane rules above.
  const connectors = [];
  const connect = (j, ap, l, o, turn) => {
    const end = pointAt(l.path, l.path.length), start = pointAt(o.path, 0);
    const c = {id: l.id + '>' + o.id, kind: 'connector', turn, junction: j, approach: ap, from: l, to: o, path: makePath(bezier(end.p, end.dir, start.p, start.dir)), cars: [], next: [o]};
    connectors.push(c); l.next.push(c);
  };
  for (const j of junctions) {
    const incoming = lanes.filter(l => l.to === j), outgoing = lanes.filter(l => l.from === j), approach = new Map();
    for (const l of incoming) { const key = l.street + ':' + l.forward; if (!approach.has(key)) approach.set(key, {key, lanes: [], dir: pointAt(l.path, l.path.length).dir, street: l.street, width_m: l.width_m}); approach.get(key).lanes.push(l); l.approach = approach.get(key); }
    j.approaches = [...approach.values()];
    // Exits: the lanes leaving by each other road, grouped per road.
    const exits = new Map();
    for (const o of outgoing) { const key = o.street + ':' + o.forward; if (!exits.has(key)) exits.set(key, {street: o.street, lanes: [], dir: pointAt(o.path, 0).dir}); exits.get(key).lanes.push(o); }
    for (const ex of exits.values()) ex.lanes.sort((a, b) => a.index - b.index);
    for (const ap of j.approaches) {
      ap.lanes.sort((a, b) => a.index - b.index);
      const n = ap.lanes.length, own = ap.street;
      const roads = [...exits.values()].filter(ex => ex.street !== own).map(ex => {
        const cross = ap.dir[0] * ex.dir[1] - ap.dir[1] * ex.dir[0], dot = ap.dir[0] * ex.dir[0] + ap.dir[1] * ex.dir[1];
        return {...ex, turn: !j.real ? 'straight' : dot > .7 ? 'straight' : cross > 0 ? 'right' : 'left', angle: Math.atan2(cross, dot)};
      });
      ap.turns = new Set(roads.map(r => r.turn));
      // Where a road simply ends (the edge of the scene) there is no turning round: cars drive
      // out of the scene there and new cars drive in.
      if (!roads.length) continue;
      const has = t => roads.some(r => r.turn === t);
      for (const l of ap.lanes) {
        const i = l.index, made = [];
        for (const r of roads) {
          const m = r.lanes.length;
          if (r.turn === 'straight') made.push([r.lanes[Math.min(i, m - 1)], 'straight']);
          else if (r.turn === 'left' && (i === 0 || n === 1)) made.push([r.lanes[0], 'left']);
          else if (r.turn === 'right' && (i === n - 1 || n === 1)) made.push([r.lanes[m - 1], 'right']);
        }
        // No straight road (a T): the left half turn left, the right half turn right.
        if (!made.length && !has('straight')) {
          const side = i < n / 2 && has('left') ? 'left' : has('right') ? 'right' : 'left';
          for (const r of roads.filter(r => r.turn === side)) made.push([r.lanes[side === 'left' ? Math.min(i, r.lanes.length - 1) : Math.max(0, r.lanes.length - (n - i))], side]);
        }
        if (!made.length) { const r = roads.reduce((a, b) => Math.abs(b.angle) < Math.abs(a.angle) ? b : a); made.push([r.lanes[Math.min(i, r.lanes.length - 1)], r.turn]); }
        for (const [o, turn] of made) connect(j, ap, l, o, turn);
      }
    }
  }
  // Lights where 3 or more roads meet; the opposing approach of each (for give-way and pairing).
  for (const j of junctions) {
    if (!j.real || j.approaches.length < 2) continue;
    const order = j.approaches.slice().sort((a, b) => Math.atan2(a.dir[1], a.dir[0]) - Math.atan2(b.dir[1], b.dir[0]));
    order.forEach((ap, k) => { ap.order = k; ap.opposite = j.approaches.find(o => o !== ap && o.dir[0] * ap.dir[0] + o.dir[1] * ap.dir[1] < -.7) || null; ap.name = 'from the ' + compass(ap.dir); });
    // Pairs for "opposite roads together": an approach and its opposite share a phase.
    const pairs = [];
    // Left turns across 3 or more oncoming lanes need their own green (standard practice), so
    // such wide roads keep going one at a time.
    const narrow = ap => ap.lanes.length <= 2;
    for (const ap of order) { if (pairs.some(p => p.includes(ap))) continue; const opp = ap.opposite; pairs.push(opp && narrow(ap) && narrow(opp) && !pairs.some(p => p.includes(opp)) ? [ap, opp] : [ap]); }
    j.phases = {split: order.map(ap => [ap]), paired: pairs};
    j.signal = {major: Math.max(...j.members.map(e => e.width)) >= 12};
  }
  // Sidewalk paths along both sides of every street, joined at corners.
  const walks = [];
  streets.forEach((s, i) => {
    for (const side of [1, -1]) {
      const pts = offset(s.pts, side * ((s.width_m || 6) / 2 + sidewalkOffset)).map(p => [p[0], p[1] + .15, p[2]]);
      walks.push({id: `${s.id}:w${side}`, street: i, path: makePath(pts), links: [[], []]});
    }
  });
  for (const a of walks) for (const b of walks) {
    if (a === b) continue;
    for (const ea of [0, 1]) for (const eb of [0, 1]) {
      const pa = ea ? a.path.pts.at(-1) : a.path.pts[0], pb = eb ? b.path.pts.at(-1) : b.path.pts[0];
      if (flat(pa, pb) < 9) a.links[ea].push({walk: b, end: eb});
    }
  }
  return {streets, lanes, connectors, junctions, walks};
}
// Where an approach comes from (its traffic travels the other way); -Z is north.
function compass([dx, dz]) {
  const a = (Math.atan2(-dx, dz) * 180 / Math.PI + 360) % 360;   // direction it comes from, 0 = north
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(a / 45) % 8];
}

// ---------------------------------------------------------------- signals
// Yellow and all red from the speed limit and the junction's size (ITE), or as set by hand.
export function clearance(j, settings) {
  if (!settings.auto_clearance) return {yellow: settings.yellow_s, allred: settings.allred_s};
  const v = Math.max(3, settings.speed_kmh / 3.6);
  return {yellow: Math.min(6, Math.max(3, Math.round((1 + v / 6.1) * 10) / 10)), allred: Math.min(4, Math.max(1, Math.round((j.width + 5) / v * 10) / 10))};
}
export function signalled(j, settings) { return !!j.signal && settings.lights !== 'none' && (settings.lights === 'all' || j.signal.major); }
// A junction's light controller: green -> yellow -> all red -> the next road with cars waiting.
export function createController(j, settings) {
  const phases = () => j.phases[settings.plan] || j.phases.split;
  const c = {phase: 0, stage: 'green', t: 0, idle: 0, holdFor: null};
  const demand = k => phases()[k]?.some(ap => ap.lanes.some(l => l.cars.some(car => l.path.length - car.s < 45)));
  // Still in use: a car queued near the line or reaching it within 2.5 s (a detector before the line).
  const using = k => phases()[k]?.some(ap => ap.lanes.some(l => l.cars.some(car => { const d = l.path.length - car.s - car.length / 2; return d < 45 && ((d < 12 && car.v < 2) || d / Math.max(car.v, .1) < 2.5); })));
  c.step = (dt) => {
    const list = phases(), mode = settings.signal_modes?.[j.id] || 'auto';
    if (c.phase >= list.length) c.phase = 0;
    const want = mode.startsWith('hold:') ? list.findIndex(p => p.some(ap => ap.key === mode.slice(5))) : -1;
    c.t += dt;
    if (c.stage === 'green') {
      const others = list.map((_, k) => k).filter(k => k !== c.phase && demand(k));
      if (want >= 0) { if (want !== c.phase) { c.stage = 'yellow'; c.t = 0; } return; }
      if (settings.timing === 'fixed') { if (c.t >= settings.green_s) { c.stage = 'yellow'; c.t = 0; } return; }
      c.idle = using(c.phase) ? 0 : c.idle + dt;
      if (c.t >= settings.min_green_s && others.length && (c.idle >= 1.2 || c.t >= settings.max_green_s)) { c.stage = 'yellow'; c.t = 0; }
    } else if (c.stage === 'yellow') { if (c.t >= clearance(j, settings).yellow) { c.stage = 'allred'; c.t = 0; } }
    else if (c.t >= clearance(j, settings).allred) {
      let next = (c.phase + 1) % list.length;
      if (want >= 0) next = want;
      else if (settings.timing !== 'fixed') for (let k = 1; k <= list.length; k++) { const n = (c.phase + k) % list.length; if (demand(n)) { next = n; break; } }
      c.phase = next; c.stage = 'green'; c.t = 0; c.idle = 0;
    }
  };
  c.state = ap => {
    const mode = settings.signal_modes?.[j.id] || 'auto';
    if (mode === 'off') return 'none';
    if (mode === 'flash') return 'flash';
    if (mode === 'red') return 'red';
    const mine = phases()[c.phase]?.includes(ap);
    return mine ? (c.stage === 'allred' ? 'red' : c.stage) : 'red';
  };
  c.served = ap => !!phases()[c.phase]?.includes(ap);   // had (or has) the green of the current phase
  c.describe = () => {
    const mode = settings.signal_modes?.[j.id] || 'auto', list = phases();
    if (mode === 'off') return 'Lights off: drivers give way, the wider road first.';
    if (mode === 'flash') return 'Flashing yellow: drivers slow down and give way.';
    if (mode === 'red') return 'All red: everyone waits.';
    const names = (list[c.phase] || []).map(ap => ap.name).join(' and ');
    return c.stage === 'green' ? `Green for traffic ${names} (${c.t.toFixed(0)} s)` : c.stage === 'yellow' ? `Yellow for traffic ${names}` : `All red, then the next road`;
  };
  return c;
}

// ---------------------------------------------------------------- simulation
export function createSimulation(net, initial = {}) {
  const settings = normaliseSettings(initial), rng = random(settings.seed || 1), cars = [], people = [];
  let time = 0, serial = 0;
  for (const j of net.junctions) if (j.signal) { j.controller = createController(j, settings); j.controller.phase = Math.floor(rng.range(0, (j.phases.split.length || 1))); }
  const IDM = {a: 2.0, b: 2.6, s0: 2.0, T: 1.0};   // city driving: about 2 s between cars leaving a queue
  const lightOf = ap => { const j = ap.lanes[0].to; return signalled(j, settings) ? j.controller.state(ap) : 'none'; };
  function choose(seg) {
    const options = seg.next;
    if (!options.length) return null;
    if (seg.kind !== 'lane') return options[0];
    const straight = options.filter(o => o.turn === 'straight');
    return straight.length && rng.chance(.55) ? rng.pick(straight) : rng.pick(options);
  }
  function enter(car, seg, s = 0) {
    if (car.seg) { car.seg.cars.splice(car.seg.cars.indexOf(car), 1); car.prev = car.seg; }
    car.seg = seg; car.s = s; seg.cars.push(car); car.next = choose(seg); car.waited = 0; car.commit = null; car.arrive = null;
  }
  function addCar(type, colour, seg, s, placed = false) {
    const t = CAR_TYPES.find(x => x.id === type) || CAR_TYPES[0];
    const car = {id: ++serial, type: t.id, colour, length: t.length, v: 0, v0: settings.speed_kmh / 3.6 * rng.range(.85, 1.1), seg: null, s: 0, placed, stuck: 0, waited: 0};
    enter(car, seg, s); cars.push(car); return car;
  }
  function addPerson(type, colour, walk, s, placed = false) {
    const p = {id: ++serial, type, colour, walk, s, dir: rng.chance(.5) ? 1 : -1, speed: rng.range(1.0, 1.55) * (type === 'child' ? .85 : 1), phase: rng.range(0, 6.28), placed};
    people.push(p); return p;
  }
  const free = (seg, s, length) => seg.cars.every(c => Math.abs(c.s - s) > (c.length + length) / 2 + 4);
  function spawn(type, colour, placed = false, entering = false) {
    const t = CAR_TYPES.find(x => x.id === type) || CAR_TYPES[0], lanes = net.lanes.filter(l => l.path.length > t.length + 3);
    // A car arriving: it drives in at an open road end.
    const entries = entering ? lanes.filter(l => l.from.deadEnd && !(t.id === 'bus' && l.count > 1 && l.index === 0)) : [];
    for (let tries = 0; tries < 12 && entries.length; tries++) {
      const lane = rng.pick(entries), s = t.length / 2 + .5;
      if (lane.cars.every(c => c.s - s > (c.length + t.length) / 2 + 8)) { const car = addCar(t.id, colour, lane, s, placed); car.v = car.v0 * .7; return car; }
    }
    for (let tries = 0; tries < 40 && lanes.length; tries++) {
      const lane = rng.pick(lanes);
      if (t.id === 'bus' && lane.count > 1 && lane.index === 0) continue;
      const s = rng.range(t.length, Math.max(t.length, lane.path.length - t.length - 15));
      if (free(lane, s, t.length)) return addCar(t.id, colour, lane, s, placed);
    }
    return null;
  }
  function populate(fleet = DEFAULT_FLEET) {
    const want = settings.cars | 0;
    for (let i = cars.length - 1; i >= 0 && cars.filter(c => !c.placed).length > want; i--) if (!cars[i].placed) removeCar(cars[i]);
    for (let n = 0; cars.filter(c => !c.placed).length < want && n < want * 3; n++) { const type = rng.pick(fleet.cars?.length ? fleet.cars : DEFAULT_FLEET.cars), t = CAR_TYPES.find(x => x.id === type) || CAR_TYPES[0]; spawn(t.id, rng.pick(t.colours)); }
    const walkers = settings.people | 0, walks = net.walks.filter(w => w.path.length > 4);
    for (let i = people.length - 1; i >= 0 && people.filter(p => !p.placed).length > walkers; i--) if (!people[i].placed) people.splice(i, 1);
    while (walks.length && people.filter(p => !p.placed).length < walkers) {
      const w = rng.pick(walks), type = rng.pick(fleet.people?.length ? fleet.people : DEFAULT_FLEET.people), t = PEOPLE_TYPES.find(x => x.id === type) || PEOPLE_TYPES[0];
      addPerson(t.id, rng.pick(t.colours), w, rng.range(0, w.path.length));
    }
  }
  function removeCar(car) { car.seg?.cars.splice(car.seg.cars.indexOf(car), 1); cars.splice(cars.indexOf(car), 1); }
  function nearest(list, point) {
    let best = null;
    for (const item of list) for (let i = 0; i < item.path.pts.length; i++) {
      const d = flat(item.path.pts[i], point);
      if (!best || d < best.d) best = {item, s: item.path.arc[i], d};
    }
    return best;
  }
  function place(kind, point, type, colour) {
    if (kind === 'car') { const hit = nearest(net.lanes, point); if (!hit || hit.d > 12) return null; const t = CAR_TYPES.find(x => x.id === type) || CAR_TYPES[0]; return addCar(t.id, colour || t.colours[0], hit.item, hit.s, true); }
    const hit = nearest(net.walks, point); if (!hit || hit.d > 12) return null;
    const t = PEOPLE_TYPES.find(x => x.id === type) || PEOPLE_TYPES[0]; return addPerson(t.id, colour || t.colours[0], hit.item, hit.s, true);
  }
  // ---- who goes first at a junction
  // Turns through one junction that cross or join (their paths come within 2.6 m), with the stretch
  // of each turn where they meet: worked out per junction the first time a car needs them.
  const conflictCache = new Map(), intoLane = new Map(), PRIORITY = {straight: 3, right: 2, left: 1, uturn: 0};
  for (const c of net.connectors) { if (!intoLane.has(c.to)) intoLane.set(c.to, []); intoLane.get(c.to).push(c); }
  function samples(path) { const out = [], n = Math.max(2, Math.ceil(path.length / .75)); for (let i = 0; i <= n; i++) out.push([pointAt(path, path.length * i / n).p, path.length * i / n]); return out; }
  function meeting(a, b, reach = 2.6) {
    const A = samples(a.path), B = samples(b.path);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [p, sa] of A) for (const [q, sb] of B) if (flat(p, q) < reach) { a0 = Math.min(a0, sa); a1 = Math.max(a1, sa); b0 = Math.min(b0, sb); b1 = Math.max(b1, sb); }
    return a1 < 0 ? null : {mine: [a0, a1], theirs: [b0, b1]};
  }
  function conflictsOf(c) {
    if (!c.junction?.real) return [];
    if (!conflictCache.has(c.junction)) {
      const list = net.connectors.filter(o => o.junction === c.junction), box = o => { const xs = o.path.pts.map(p => p[0]), zs = o.path.pts.map(p => p[2]); return [Math.min(...xs) - 3, Math.max(...xs) + 3, Math.min(...zs) - 3, Math.max(...zs) + 3]; };
      const boxes = new Map(list.map(o => [o, box(o)]));
      for (const o of list) conflictCache.set(o, []);
      list.forEach((a, i) => list.slice(i + 1).forEach(b => {
        if (a.from === b.from) return;   // turns out of one lane: the car in front simply goes first
        const p = boxes.get(a), q = boxes.get(b);
        if (p[1] < q[0] || q[1] < p[0] || p[3] < q[2] || q[3] < p[2]) return;
        const m = meeting(a, b);
        if (m) { conflictCache.get(a).push({other: b, mine: m.mine, theirs: m.theirs}); conflictCache.get(b).push({other: a, mine: m.theirs, theirs: m.mine}); }
      }));
      conflictCache.set(c.junction, true);
    }
    return conflictCache.get(c) || [];
  }
  const front = lane => !lane.cars.length ? null : lane.cars.reduce((a, b) => b.s > a.s ? b : a);
  // A crossing or joining turn is in use: a car on it has not cleared the place where they meet,
  // or a car has started into it.
  function occupied(c, car) {
    for (const k of conflictsOf(c)) {
      for (const o of k.other.cars) if (o.s - o.length / 2 < k.theirs[1] + .5) return true;
      for (const o of k.other.from.cars) if (o !== car && o.commit === k.other) return true;
    }
    return false;
  }
  // Room for the car on the road it turns into, so it never stops inside the junction.
  function roomAfter(c, car) {
    const out = c.to; let rear = out.path.length + 1e3, need = car.length + 2.5;
    for (const o of out.cars) rear = Math.min(rear, o.s - o.length / 2);
    for (const k of intoLane.get(out) || []) { for (const o of k.cars) if (o !== car) need += o.length + 2.5; for (const o of k.from.cars) if (o !== car && o.commit === k) need += o.length + 2.5; }
    return rear >= Math.min(need, out.path.length * .7);
  }
  const allowedNow = (o, state) => state === 'green' || state === 'none' || state === 'flash' || (state === 'yellow' && laneStop(o) <= o.v * o.v / (2 * IDM.b) + 1);
  const laneStop = o => o.seg.path.length - o.s - o.length / 2;
  // Does a car coming the other way (o, about to take turn d) go before this car (taking turn c)?
  function goesFirst(car, c, state, o, d, theirs) {
    const dist = laneStop(o), waiting = dist < 4 && o.v < .5, eta = dist / Math.max(o.v, .5);
    if (dist > 60 || (!waiting && eta > 4.5)) return false;
    if (state !== 'none' && state !== 'flash') {
      if (!allowedNow(o, theirs)) return false;          // they have red: they stop
      if (state !== 'green') return true;                 // turning on red or clearing: everyone with green first
      return theirs === 'green' && (PRIORITY[d.turn] ?? 0) > (PRIORITY[c.turn] ?? 0);   // left gives way to straight and right
    }
    if (theirs === 'red') return false;
    // No lights: the wider road first, then whoever stopped first, then the car coming from the right.
    const mine = car.seg.approach, other = o.seg.approach;
    if (other.width_m > mine.width_m + 1) return waiting || car.waited < 20 || eta < 2.5;   // after a long wait a smaller gap will do
    if (mine.width_m > other.width_m + 1) return false;
    if (waiting) return (o.arrive ?? Infinity) < (car.arrive ?? Infinity);
    if (car.arrive != null && laneStop(car) < 4 && car.v < .5) return false;   // stopped first: they wait
    const [ax, az] = mine.dir, [bx, bz] = other.dir;
    return ax * bz - az * bx < -.5 && eta < 4;          // right-hand traffic: give way to the right
  }
  function mustYield(car, c, state) {
    for (const k of conflictsOf(c)) {
      const d = k.other, theirs = lightOf(d.from.approach);
      for (const o of d.from.cars) if (o !== car && o.next === d && !o.commit && goesFirst(car, c, state, o, d, theirs)) return true;
    }
    return false;
  }
  const shares = (j, ap) => !!ap.opposite && j.controller.served(ap) && j.controller.served(ap.opposite);
  // The light (or the rule without lights) lets this car go now.
  function lightLets(car, stop) {
    const lane = car.seg, ap = lane.approach, j = lane.to, turn = car.next?.turn, state = lightOf(ap);
    if (state === 'green' || state === 'none') return true;
    if (state === 'yellow') {
      // A left-turner already waiting at the line clears the junction while oncoming traffic stops.
      if (turn === 'left' && shares(j, ap) && car.waited > 1 && stop < 3) return true;
      return stop <= car.v * car.v / (2 * IDM.b) + 1;   // too close to stop safely
    }
    if (state === 'red') {
      // The left-turner at the front of the queue also clears in the all-red after its own green.
      if (turn === 'left' && j.controller.stage === 'allred' && j.controller.t < clearance(j, settings).allred / 2 && shares(j, ap) && car.waited > 1 && stop < 3) return true;
      // Right turn on red: after a full stop, giving way to everyone with green.
      return turn === 'right' && settings.right_on_red && car.waited > 1.5;
    }
    return car.waited > .8 || car.v < 1;                 // flashing yellow: slow right down first
  }
  // May this car drive into the junction now? (It is at or near its stop line, first in its lane.)
  function mayEnter(car, stop) {
    const lane = car.seg, j = lane.to, c = car.next;
    if (j.deadEnd || !j.real) return true;
    if (front(lane) !== car || !lightLets(car, stop)) return false;
    return !occupied(c, car) && roomAfter(c, car) && !mustYield(car, c, lightOf(lane.approach));
  }
  function gapAhead(car) {
    let gap = Infinity, leaderV = 0, light = false, leader = null;
    const consider = (g, v, o) => { if (g < gap) { gap = g; leaderV = v; leader = o; } };
    for (const o of car.seg.cars) if (o !== car && o.s > car.s) consider(o.s - car.s - (o.length + car.length) / 2, o.v, o);
    const remain = car.seg.path.length - car.s;
    if (car.next) for (const o of car.next.cars) consider(remain + o.s - (o.length + car.length) / 2, o.v, o);
    // Still beside the start of another turn out of this lane: the car that took it is in front.
    if (car.seg.kind === 'lane') for (const c of car.seg.next) if (c !== car.next) for (const o of c.cars) if (o.s < o.length + car.length) consider(remain + o.s - (o.length + car.length) / 2, o.v, o);
    // Lanes joining: cars on other turns into the same lane, nearer to it, go first.
    const merging = car.seg.kind === 'connector' ? car.seg : car.next?.kind === 'connector' ? car.next : null;
    if (merging) {
      const mine = car.seg === merging ? remain : remain + merging.path.length;
      for (const c of intoLane.get(merging.to) || []) if (c !== merging) for (const o of c.cars) { const theirs = c.path.length - o.s; if (theirs < mine) consider(mine - theirs - (o.length + car.length) / 2, o.v, o); }
    }
    if (car.seg.kind === 'lane' && car.next && car.seg.approach) {
      const stop = remain - car.length / 2;   // front bumper to the stop line
      if (car.commit === car.next && stop < 1.5) { /* at the line and on its way in */ }
      else if (car.commit === car.next && lightLets(car, stop)) {
        // On its way in; let go if it has stood still for long (something blocked it after all).
        if (car.v < .1 && (car.commitWait = (car.commitWait || 0) + lastDt) > 5) car.commit = null;
      } else if (car.commit === car.next) {
        // Held up on the way and the light changed while it can still stop: it stops.
        car.commit = null; const g = Math.max(.01, stop - .8 + IDM.s0); if (g < gap) { gap = g; leaderV = 0; light = true; leader = null; }
      } else if (stop < Math.max(25, car.v * car.v / (2 * IDM.b) + 10)) {
        if (stop < 6 && car.arrive == null) car.arrive = time;
        if (mayEnter(car, stop)) { if (car.seg.to.real && stop <= Math.max(3, car.v * car.v / (2 * IDM.b) + 3)) { car.commit = car.next; car.commitWait = 0; } }
        // Stop with the front bumper about 0.8 m before the line (IDM keeps s0 to an obstacle).
        else { const g = Math.max(.01, stop - .8 + IDM.s0); if (g < gap) { gap = g; leaderV = 0; light = true; leader = null; } }
      }
    }
    // Held: waiting at its stop line, or queued behind a car that is.
    return {gap, leaderV, held: light || !!leader?.held};
  }
  let lastDt = 0;
  function advance(dt) {
    lastDt = dt; time += dt;
    for (const j of net.junctions) if (j.controller && signalled(j, settings)) j.controller.step(dt);
    for (const car of cars) {
      const {gap, leaderV, held} = gapAhead(car), v0 = car.seg.kind === 'connector' && car.seg.turn !== 'straight' ? Math.min(car.v0, 7) : car.v0;
      const sStar = IDM.s0 + car.v * IDM.T + car.v * (car.v - leaderV) / (2 * Math.sqrt(IDM.a * IDM.b));
      car.acc = IDM.a * (1 - (car.v / Math.max(.1, v0)) ** 4 - (gap === Infinity ? 0 : (Math.max(0, sStar) / Math.max(.05, gap)) ** 2));
      car.held = held;
    }
    for (const car of [...cars]) {
      car.v = Math.max(0, Math.min(car.v + car.acc * dt, car.v0 * 1.2));
      car.s += car.v * dt;
      car.waited = car.v < .3 ? car.waited + dt : 0;
      // A car stopped for long that is not waiting for its turn (gridlock) leaves; a new one drives in.
      car.stuck = car.v < .2 && !car.held ? car.stuck + dt : 0;
      if (car.stuck > 40) { const {type, colour, placed} = car; removeCar(car); spawn(type, colour, placed, true); continue; }
      while (car.s > car.seg.path.length) {
        const over = car.s - car.seg.path.length;
        if (!car.next) { const {type, colour, placed} = car; removeCar(car); spawn(type, colour, placed, true); break; }
        enter(car, car.next, over);
      }
    }
    for (const p of people) {
      p.phase += dt * p.speed * 4;
      p.s += p.dir * p.speed * dt;
      if (p.s < 0 || p.s > p.walk.path.length) {
        const end = p.s < 0 ? 0 : 1, links = p.walk.links[end];
        if (links.length && rng.chance(.8)) { const l = rng.pick(links); p.walk = l.walk; p.dir = l.end === 0 ? 1 : -1; p.s = l.end === 0 ? 0 : l.walk.path.length; }
        else { p.dir = -p.dir; p.s = Math.max(0, Math.min(p.walk.path.length, p.s)); }
      }
    }
  }
  // Faster than real time runs in steps of at most 0.1 s, so cars still see each other in time.
  function step(dt) {
    const total = Math.min(.1, dt) * settings.sim_speed;
    if (!(total > 0)) return;
    const n = Math.ceil(total / .1 - 1e-9);
    for (let i = 0; i < n; i++) advance(total / n);
  }
  // A point along the car's way, reaching back onto the road it came from and on to the next one.
  function along(car, s) {
    const seg = car.seg, len = seg.path.length;
    if (s > len && car.next) return reach(car.next.path, s - len);
    if (s < 0 && car.prev) return reach(car.prev.path, car.prev.path.length + s);
    return reach(seg.path, s);
  }
  function reach(path, s) {
    const at = pointAt(path, Math.max(0, Math.min(path.length, s))), over = s < 0 ? s : s > path.length ? s - path.length : 0;
    return over ? [at.p[0] + at.dir[0] * over, at.p[1], at.p[2] + at.dir[1] * over] : at.p;
  }
  // The body sits between its front and rear wheels, so a long bus follows a turn instead of swinging out.
  function carPose(car) {
    const mid = pointAt(car.seg.path, car.s), half = car.length * .36;
    if (car.seg.kind === 'lane' && car.s > half && car.s < car.seg.path.length - half) return {p: mid.p, dir: mid.dir};
    const f = along(car, car.s + half), r = along(car, car.s - half), dir = unit2(f[0] - r[0], f[2] - r[2]);
    return {p: [(f[0] + r[0]) / 2, mid.p[1], (f[2] + r[2]) / 2], dir};
  }
  function reset() { for (const car of [...cars]) removeCar(car); people.length = 0; populate(); }
  return {settings, cars, people, net, step, populate, place, reset, removeCar, light: (j, ap) => signalled(j, settings) ? j.controller.state(ap) : 'none',
    get time() { return time; }, set time(v) { time = v; },
    carPose,
    personPose: person => { const {p, dir} = pointAt(person.walk.path, person.s); return {p, dir: person.dir > 0 ? dir : [-dir[0], -dir[1]], bob: Math.abs(Math.sin(person.phase)) * .04, swing: Math.sin(person.phase)}; }};
}

// ---------------------------------------------------------------- models (low poly)
function boxGeometry(THREE, w, h, d, x, y, z, colour) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z);
  const c = new THREE.Color(colour), n = g.attributes.position.count, cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) cols.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.deleteAttribute('uv'); return g;
}
function merge(THREE, parts) {
  let n = 0; for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let at = 0;
  for (const p of parts) { pos.set(p.attributes.position.array, at * 3); nor.set(p.attributes.normal.array, at * 3); col.set(p.attributes.color.array, at * 3); at += p.attributes.position.count; p.dispose(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
// Body parts are white (tinted per car by instance colour); glass, tyres and lights keep their own.
export function carGeometry(THREE, type) {
  const t = CAR_TYPES.find(x => x.id === type) || CAR_TYPES[0], L = t.length, W = t.width, H = t.height, clear = .22;
  const body = H * (t.id === 'bus' || t.id === 'van' ? .9 : .5), [cabinLen, cabinBack] = t.cabin, parts = [];
  parts.push(boxGeometry(THREE, W, body - clear, L, 0, clear + (body - clear) / 2, 0, '#ffffff'));
  if (t.id !== 'bus' && t.id !== 'van') {
    const cl = L * cabinLen, cz = -L / 2 + L * cabinBack * .35 + cl / 2 - L * .05;
    parts.push(boxGeometry(THREE, W * .9, H - body, cl, 0, body + (H - body) / 2, cz, '#ffffff'));
    parts.push(boxGeometry(THREE, W * .92, (H - body) * .7, cl * .96, 0, body + (H - body) * .45, cz, '#22303b'));
  } else {
    parts.push(boxGeometry(THREE, W * 1.01, H * .28, L * .9, 0, H * .62, -L * .02, '#22303b'));
    parts.push(boxGeometry(THREE, W, H - body, L, 0, body + (H - body) / 2, 0, '#ffffff'));
  }
  for (const z of [-L * .32, L * .32]) for (const x of [-W / 2, W / 2]) {
    const wheel = new THREE.CylinderGeometry(.34, .34, .24, 10).toNonIndexed(); wheel.rotateZ(Math.PI / 2); wheel.translate(x, .34, z);
    const n = wheel.attributes.position.count, cols = new Float32Array(n * 3).fill(.07); wheel.setAttribute('color', new THREE.BufferAttribute(cols, 3)); wheel.deleteAttribute('uv'); parts.push(wheel);
  }
  for (const x of [-W * .33, W * .33]) { parts.push(boxGeometry(THREE, .3, .12, .05, x, body * .8, L / 2, '#fff6d8')); parts.push(boxGeometry(THREE, .3, .12, .05, x, body * .8, -L / 2, '#c2241b')); }
  if (t.id === 'taxi') parts.push(boxGeometry(THREE, .5, .14, .2, 0, H + .07, 0, '#fff7c2'));
  return merge(THREE, parts);
}
export function personGeometry(THREE, type) {
  const t = PEOPLE_TYPES.find(x => x.id === type) || PEOPLE_TYPES[0], H = t.height, parts = [];
  const legs = H * .47, torso = H * .33, head = H * .12;
  if (t.id === 'robe') parts.push(boxGeometry(THREE, .42, legs + torso * .9, .28, 0, (legs + torso * .9) / 2, 0, '#ffffff'));
  else {
    for (const x of [-.09, .09]) parts.push(boxGeometry(THREE, .13, legs, .15, x, legs / 2, 0, '#30343a'));
    parts.push(boxGeometry(THREE, .4, torso, .24, 0, legs + torso / 2, 0, '#ffffff'));
  }
  for (const x of [-.25, .25]) parts.push(boxGeometry(THREE, .09, torso * .95, .11, x, legs + torso * .5, 0, '#ffffff'));
  const h = new THREE.IcosahedronGeometry(head / 2 + .02, 1).toNonIndexed(); h.translate(0, legs + torso + head / 2 + .04, 0);
  const n = h.attributes.position.count, cols = new Float32Array(n * 3); for (let i = 0; i < n; i++) cols.set([.78, .6, .47], i * 3);
  h.setAttribute('color', new THREE.BufferAttribute(cols, 3)); h.deleteAttribute('uv'); parts.push(h);
  return merge(THREE, parts);
}
export function signalGeometry(THREE) {
  return merge(THREE, [boxGeometry(THREE, .14, 3.2, .14, 0, 1.6, 0, '#3a3f45'), boxGeometry(THREE, .34, 1, .26, 0, 3.6, 0, '#1b1e22'), boxGeometry(THREE, .5, .08, .3, 0, 4.12, 0, '#1b1e22')]);
}
function arrowGeometry(THREE) {
  const s = new THREE.Shape();
  s.moveTo(-.18, -.9); s.lineTo(.18, -.9); s.lineTo(.18, .1); s.lineTo(.5, .1); s.lineTo(0, .9); s.lineTo(-.5, .1); s.lineTo(-.18, .1); s.closePath();
  const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); g.rotateY(Math.PI); return g;
}

// ---------------------------------------------------------------- drawing
export function createTraffic(THREE, {scene, settings = {}, fleet = DEFAULT_FLEET} = {}) {
  const root = new THREE.Group(); root.name = 'Traffic'; root.userData.trafficRoot = true; scene.add(root);
  let net = buildNetwork([]), sim = createSimulation(net, settings), state = normaliseSettings(settings), layers = null, arrows = null, placedSpec = [];
  const carMeshes = new Map(), peopleMeshes = new Map(), dummy = new THREE.Object3D(), colour = new THREE.Color();
  const lampColours = {red: new THREE.Color(3, .15, .1), yellow: new THREE.Color(3, 1.9, .15), green: new THREE.Color(.2, 3, .6), dark: new THREE.Color(.05, .05, .05)};
  function clear(group) { group?.traverse(n => { n.geometry?.dispose(); for (const m of [].concat(n.material || [])) m.dispose(); }); group?.removeFromParent(); }
  function instanced(geometry, material, count) { const m = new THREE.InstancedMesh(geometry, material, Math.max(1, count)); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return m; }
  function rebuild() {
    clear(layers); layers = new THREE.Group(); root.add(layers); carMeshes.clear(); peopleMeshes.clear();
    const mat = new THREE.MeshStandardMaterial({vertexColors: true, roughness: .55, metalness: .15});
    const carMax = Math.max(8, state.cars + placedSpec.length + 20), peopleMax = Math.max(8, state.people + placedSpec.length + 20);
    for (const t of CAR_TYPES) { const m = instanced(carGeometry(THREE, t.id), mat, carMax); carMeshes.set(t.id, m); layers.add(m); }
    for (const t of PEOPLE_TYPES) { const m = instanced(personGeometry(THREE, t.id), mat, peopleMax); peopleMeshes.set(t.id, m); layers.add(m); }
    // Traffic lights: a pole and head at each approach's stop line (on its right), three lamps.
    const heads = net.junctions.flatMap(j => signalled(j, state) ? j.approaches.map(ap => ({j, ap})) : []);
    const poles = instanced(signalGeometry(THREE), mat, heads.length), bulbs = instanced(new THREE.SphereGeometry(.11, 10, 8), new THREE.MeshBasicMaterial({toneMapped: false, fog: false}), heads.length * 3);
    heads.forEach(({ap}, i) => {
      const lane = ap.lanes.reduce((a, b) => b.index > a.index ? b : a), end = pointAt(lane.path, lane.path.length), side = lane.width / 2 + .6;
      const x = end.p[0] - end.dir[1] * side, z = end.p[2] + end.dir[0] * side;
      dummy.position.set(x, end.p[1], z); dummy.rotation.set(0, Math.atan2(-end.dir[0], -end.dir[1]), 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); poles.setMatrixAt(i, dummy.matrix);
      ap.bulbs = [0, 1, 2].map(k => { const at = i * 3 + k; dummy.position.set(x - end.dir[0] * .14, end.p[1] + 3.9 - k * .3, z - end.dir[1] * .14); dummy.updateMatrix(); bulbs.setMatrixAt(at, dummy.matrix); bulbs.setColorAt(at, lampColours.dark); return at; });
    });
    poles.count = heads.length; bulbs.count = heads.length * 3; poles.castShadow = true; bulbs.castShadow = false;
    layers.add(poles, bulbs); layers.userData.bulbs = bulbs; layers.userData.heads = heads;
    drawArrows();
  }
  // The lane system: an emissive arrow every few metres along each lane and junction turn.
  function drawArrows() {
    clear(arrows); arrows = null;
    if (!state.show_lanes) return;
    arrows = new THREE.Group(); arrows.name = 'Traffic lanes'; root.add(arrows);
    const spots = [];
    for (const l of net.lanes) for (let s = 3; s < l.path.length - 1; s += 6) spots.push({...pointAt(l.path, s), colour: l.forward ? '#33e6ff' : '#ff4fd8'});
    for (const c of net.connectors) for (let s = c.path.length / 2; s < c.path.length; s += 100) spots.push({...pointAt(c.path, s), colour: {straight: '#33e6ff', left: '#ffb02e', right: '#5cff7a', uturn: '#ff5a5a'}[c.turn] || '#33e6ff'});
    const mesh = new THREE.InstancedMesh(arrowGeometry(THREE), new THREE.MeshBasicMaterial({toneMapped: false, fog: false, transparent: true, opacity: .95, depthWrite: false, side: THREE.DoubleSide}), Math.max(1, spots.length));
    spots.forEach(({p, dir, colour: c}, i) => { dummy.position.set(p[0], p[1] + .07, p[2]); dummy.rotation.set(0, Math.atan2(dir[0], dir[1]), 0); dummy.scale.set(1.2, 1, 1.2); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); mesh.setColorAt(i, colour.set(c).multiplyScalar(3.2)); });
    mesh.count = spots.length; mesh.renderOrder = 5; arrows.add(mesh);
    // Connector curves as thin glowing lines.
    const pts = []; for (const c of net.connectors) for (let i = 0; i < c.path.pts.length - 1; i++) { const a = c.path.pts[i], b = c.path.pts[i + 1]; pts.push(a[0], a[1] + .06, a[2], b[0], b[1] + .06, b[2]); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    arrows.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({color: new THREE.Color(2.4, 1.9, .5), toneMapped: false, fog: false, transparent: true, opacity: .8})));
  }
  function draw() {
    const counts = new Map();
    for (const car of sim.cars) {
      const mesh = carMeshes.get(car.type); if (!mesh) continue;
      const i = counts.get(mesh) || 0; if (i >= mesh.instanceMatrix.count) continue;
      const {p, dir} = sim.carPose(car);
      dummy.position.set(p[0], p[1], p[2]); dummy.rotation.set(0, Math.atan2(dir[0], dir[1]), 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix); mesh.setColorAt(i, colour.set(car.colour)); counts.set(mesh, i + 1);
    }
    for (const person of sim.people) {
      const mesh = peopleMeshes.get(person.type); if (!mesh) continue;
      const i = counts.get(mesh) || 0; if (i >= mesh.instanceMatrix.count) continue;
      const {p, dir, bob} = sim.personPose(person);
      dummy.position.set(p[0], p[1] + bob, p[2]); dummy.rotation.set(0, Math.atan2(dir[0], dir[1]), 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix); mesh.setColorAt(i, colour.set(person.colour)); counts.set(mesh, i + 1);
    }
    for (const mesh of [...carMeshes.values(), ...peopleMeshes.values()]) { mesh.count = counts.get(mesh) || 0; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
    const bulbs = layers?.userData.bulbs;
    if (bulbs) {
      for (const {j, ap} of layers.userData.heads) {
        let s = sim.light(j, ap);
        if (s === 'flash') s = Math.floor(sim.time * 1.5) % 2 ? 'yellow' : 'dark';
        ap.bulbs.forEach((at, k) => bulbs.setColorAt(at, (k === 0 && s === 'red') || (k === 1 && s === 'yellow') || (k === 2 && s === 'green') ? lampColours[s] : lampColours.dark));
      }
      if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
    }
  }
  function setNetwork(streets) {
    const old = sim;
    net = buildNetwork(streets); sim = createSimulation(net, state); sim.time = old.time;
    for (const spec of placedSpec) sim.place(spec.kind, spec.point, spec.type, spec.colour);
    sim.populate(fleet); rebuild(); draw();
  }
  return {
    root, get network() { return net; }, get simulation() { return sim; }, get settings() { return state; }, get fleet() { return fleet; },
    setNetwork,
    setSettings(next) {
      const before = state; state = normaliseSettings({...state, ...next}); Object.assign(sim.settings, state);
      if (before.cars !== state.cars || before.people !== state.people || before.speed_kmh !== state.speed_kmh || before.lights !== state.lights) {
        if (before.speed_kmh !== state.speed_kmh) for (const c of sim.cars) c.v0 = state.speed_kmh / 3.6 * (c.v0 / (before.speed_kmh / 3.6));
        sim.populate(fleet); rebuild();
      }
      if (before.show_lanes !== state.show_lanes) drawArrows();
      root.visible = !!state.enabled || !!state.show_lanes;
      for (const m of [...carMeshes.values(), ...peopleMeshes.values()]) m.visible = !!state.enabled;
      if (layers) layers.children.slice(-2).forEach(m => { m.visible = !!state.enabled; });
      draw();
    },
    setFleet(next) { fleet = {...DEFAULT_FLEET, ...next}; sim.reset(); sim.populate(fleet); for (const spec of placedSpec) sim.place(spec.kind, spec.point, spec.type, spec.colour); rebuild(); draw(); },
    place(kind, point, type, colour) { const made = sim.place(kind, point, type, colour); if (made) { placedSpec.push({kind, point, type, colour}); rebuild(); draw(); } return made; },
    get placed() { return placedSpec.slice(); },
    set placed(list) { placedSpec = Array.isArray(list) ? list.slice() : []; },
    clearPlaced() { placedSpec = []; for (const c of [...sim.cars]) if (c.placed) sim.removeCar(c); for (let i = sim.people.length - 1; i >= 0; i--) if (sim.people[i].placed) sim.people.splice(i, 1); draw(); },
    update(dt) { if (!state.enabled) return; sim.step(dt); draw(); },
    stats() { return {lanes: net.lanes.length, junctions: net.junctions.filter(j => j.real).length, signals: net.junctions.filter(j => signalled(j, state)).length, cars: sim.cars.length, people: sim.people.length}; },
    // Junctions that can have lights: their roads, mode, what the lights show now and the
    // yellow / all-red they use.
    signals() { return net.junctions.filter(j => j.signal).map(j => ({id: j.id, centre: j.centre, approaches: j.approaches.map(ap => ({key: ap.key, name: ap.name})), mode: state.signal_modes?.[j.id] || 'auto', lit: signalled(j, state), now: signalled(j, state) ? j.controller.describe() : 'No lights here: drivers give way, the wider road first.', clearance: clearance(j, state)})); },
    dispose() { clear(layers); clear(arrows); root.removeFromParent(); },
  };
}
