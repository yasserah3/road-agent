// Traffic: cars on the road lanes, people on the sidewalks, traffic lights at junctions.
// Self-contained (THREE is passed in), so the exported HTML viewer runs the same file.
//
//   buildNetwork(streets)  lanes along every street (right-hand traffic), joined across
//                          junctions by turn connectors; signals at junctions of 3+ roads;
//                          sidewalk paths for people.
//   createSimulation(net)  cars follow the car ahead (intelligent driver model), stop at red
//                          and yellow lights and give way at junctions without lights; people
//                          walk the sidewalks and corners. No three.js: testable on its own.
//   createTraffic(THREE)   low-poly cars, people and traffic lights drawn with instancing, and
//                          the lane arrows (emissive) that show how the cars go.
//
// A street: {id, pts: [[x, y, z], ...] (its centreline, metres), width_m, lanes: [along, against]}.

export const DEFAULTS = {enabled: false, cars: 30, people: 24, speed_kmh: 40, green_s: 14, yellow_s: 3, allred_s: 1.5,
  signals: true, show_lanes: false, sim_speed: 1, seed: 7, signal_modes: {}};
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

// ---------------------------------------------------------------- small helpers
export function random(seed) {
  let s = seed >>> 0;
  const next = () => { s = s + 0x6D2B79F5 >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return {next, range: (a, b) => a + (b - a) * next(), pick: list => list[Math.floor(next() * list.length)], chance: p => next() < p};
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const unit2 = (dx, dz) => { const l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };

// A path: points plus the distance along it, for position/heading at any distance.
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
// A polyline moved sideways by d metres (positive: to the right of travel, right-hand traffic).
function offset(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], [dx, dz] = unit2(b[0] - a[0], b[2] - a[2]);
    return [p[0] - dz * d, p[1], p[2] + dx * d];
  });
}
function trim(pts, from, to) {
  const path = makePath(pts), a = Math.min(from, path.length * .35), b = Math.max(path.length - to, path.length * .65);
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

// ---------------------------------------------------------------- network
export function buildNetwork(streets, {sidewalkOffset = 1.6} = {}) {
  streets = (streets || []).filter(s => Array.isArray(s.pts) && s.pts.length >= 2 && makePath(s.pts).length >= 2);
  // Street ends meeting within reach of each other form a junction (union-find over ends).
  const ends = [];
  streets.forEach((s, i) => { for (const at of [0, 1]) { const p = at ? s.pts.at(-1) : s.pts[0], q = at ? s.pts.at(-2) : s.pts[1]; ends.push({street: i, at, p, out: unit2(p[0] - q[0], p[2] - q[2]), width: s.width_m || 6}); } });
  const parent = ends.map((_, i) => i), find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  for (let i = 0; i < ends.length; i++) for (let j = 0; j < i; j++) {
    if (ends[i].street === ends[j].street && streets[ends[i].street].pts.length > 2 && makePath(streets[ends[i].street].pts).length > 12) continue;
    if (flat(ends[i].p, ends[j].p) <= Math.max(6, .65 * (ends[i].width + ends[j].width))) parent[find(i)] = find(j);
  }
  const groups = new Map();
  ends.forEach((e, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(e); });
  const junctions = [];
  for (const members of groups.values()) {
    const c = [0, 1, 2].map(k => members.reduce((sum, e) => sum + e.p[k], 0) / members.length);
    const j = {id: 'j' + Math.round(c[0] * 10) / 10 + '_' + Math.round(c[2] * 10) / 10, centre: c, members, approaches: [], signal: null, real: members.length >= 3};
    j.radius = members.length >= 3 ? Math.max(...members.map(e => e.width)) / 2 + 1.5 : 0;
    for (const e of members) e.junction = j;
    junctions.push(j);
  }
  // Lanes: right-hand traffic; along = the street's direction, against = reversed.
  const lanes = [];
  streets.forEach((s, i) => {
    const [a, b] = s.lanes || [1, 1], total = Math.max(1, a + b), w = Math.min(3.6, Math.max(2.4, (s.width_m || 6) / total));
    const startEnd = ends.find(e => e.street === i && e.at === 0), endEnd = ends.find(e => e.street === i && e.at === 1);
    for (const [count, forward] of [[a, true], [b, false]]) for (let k = 0; k < count; k++) {
      const centre = forward ? s.pts : [...s.pts].reverse(), d = (b === 0 || a === 0 ? k + .5 - count / 2 : k + .5) * w;
      const from = forward ? startEnd : endEnd, to = forward ? endEnd : startEnd;
      const pts = trim(offset(centre, d), from.junction.radius, to.junction.radius);
      if (!pts) continue;
      const path = makePath(pts);
      lanes.push({id: `${s.id}:${forward ? 'f' : 'b'}${k}`, kind: 'lane', street: i, forward, index: k, count, width: w, path, from: from.junction, to: to.junction, endRef: to, next: [], cars: []});
    }
  });
  // Connectors through each junction: straight on every lane, left turns from the inner lane,
  // right turns from the outer lane; a dead end turns round.
  const connectors = [];
  for (const j of junctions) {
    const incoming = lanes.filter(l => l.to === j), outgoing = lanes.filter(l => l.from === j);
    const approach = new Map();
    for (const l of incoming) { const key = l.street + ':' + l.forward; if (!approach.has(key)) approach.set(key, {key, lanes: [], dir: pointAt(l.path, l.path.length).dir, signal: 'green'}); approach.get(key).lanes.push(l); }
    j.approaches = [...approach.values()];
    for (const l of incoming) {
      const end = pointAt(l.path, l.path.length), ap = approach.get(l.street + ':' + l.forward);
      l.approach = ap;
      const targets = outgoing.filter(o => o.street !== l.street);
      const pool = targets.length ? targets : outgoing.filter(o => o.street === l.street && o.forward !== l.forward && o.index === 0 && l.index === 0);
      for (const o of pool) {
        const start = pointAt(o.path, 0), cross = end.dir[0] * start.dir[1] - end.dir[1] * start.dir[0], dot = end.dir[0] * start.dir[0] + end.dir[1] * start.dir[1];
        const turn = o.street === l.street ? 'uturn' : dot > .8 ? 'straight' : cross > 0 ? 'right' : 'left';
        // Where only two roads meet (a bend, a street cut at a patch edge) every lane continues.
        if (!j.real || turn === 'straight' || turn === 'uturn') { if (o.index !== Math.min(l.index, o.count - 1)) continue; }
        else if (turn === 'left' && (l.index !== 0 || o.index !== 0)) continue;
        else if (turn === 'right' && (l.index !== l.count - 1 || o.index !== o.count - 1)) continue;
        const path = makePath(bezier(end.p, end.dir, start.p, start.dir));
        const c = {id: l.id + '>' + o.id, kind: 'connector', turn, junction: j, approach: ap, from: l, to: o, path, cars: []};
        connectors.push(c); l.next.push(c); c.next = [o];
      }
    }
  }
  // Traffic lights where 3 or more roads meet: two phases, the approaches split by their axis.
  for (const j of junctions) {
    if (!j.real || j.approaches.length < 3) continue;
    const ref = j.approaches[0].dir;
    for (const ap of j.approaches) ap.phase = Math.abs(ap.dir[0] * ref[0] + ap.dir[1] * ref[1]) > .6 ? 0 : 1;
    if (j.approaches.every(a => a.phase === 0)) j.approaches.forEach((a, i) => { a.phase = i % 2; });
    j.signal = {offset: 0, mode: 'auto'};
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

// ---------------------------------------------------------------- signals
// State of an approach at time t: green, yellow or red.
export function signalState(j, ap, t, settings) {
  if (!j.signal || !settings.signals) return 'none';
  const mode = settings.signal_modes?.[j.id] || 'auto';
  if (mode === 'off') return 'none';
  if (mode === 'flash') return Math.floor(t * 1.5) % 2 ? 'yellow' : 'dark';
  if (mode === 'red') return 'red';
  if (mode === 'A' || mode === 'B') return ap.phase === (mode === 'A' ? 0 : 1) ? 'green' : 'red';
  const g = settings.green_s, y = settings.yellow_s, r = settings.allred_s, cycle = 2 * (g + y + r);
  let u = ((t + j.signal.offset) % cycle + cycle) % cycle;
  const phase = u < g + y + r ? 0 : 1;
  if (phase === 1) u -= g + y + r;
  if (ap.phase !== phase) return 'red';
  return u < g ? 'green' : u < g + y ? 'yellow' : 'red';
}

// ---------------------------------------------------------------- simulation
export function createSimulation(net, initial = {}) {
  const settings = {...DEFAULTS, ...initial}, rng = random(settings.seed || 1), cars = [], people = [];
  let time = 0, serial = 0;
  net.junctions.forEach(j => { if (j.signal) j.signal.offset = rng.range(0, 2 * (settings.green_s + settings.yellow_s + settings.allred_s)); });
  const IDM = {a: 1.4, b: 2.4, s0: 2.2, T: 1.25};
  function choose(seg) { // the next segment after this one
    const options = seg.next;
    if (!options.length) return null;
    if (seg.kind !== 'lane') return options[0];
    const straight = options.filter(o => o.turn === 'straight');
    return straight.length && rng.chance(.55) ? rng.pick(straight) : rng.pick(options);
  }
  function enter(car, seg, s = 0) {
    if (car.seg) car.seg.cars.splice(car.seg.cars.indexOf(car), 1);
    car.seg = seg; car.s = s; seg.cars.push(car); car.next = choose(seg);
  }
  function addCar(type, colour, seg, s, placed = false) {
    const t = CAR_TYPES.find(x => x.id === type) || CAR_TYPES[0];
    const car = {id: ++serial, type: t.id, colour, length: t.length, v: 0, v0: settings.speed_kmh / 3.6 * rng.range(.85, 1.1), seg: null, s: 0, placed};
    enter(car, seg, s); cars.push(car); return car;
  }
  function addPerson(type, colour, walk, s, placed = false) {
    const p = {id: ++serial, type, colour, walk, s, dir: rng.chance(.5) ? 1 : -1, speed: rng.range(1.0, 1.55) * (type === 'child' ? .85 : 1), phase: rng.range(0, 6.28), placed, bridge: null};
    people.push(p); return p;
  }
  function free(seg, s, length) { return seg.cars.every(c => Math.abs(c.s - s) > (c.length + length) / 2 + 4); }
  function populate(fleet = DEFAULT_FLEET) {
    const want = Math.max(0, Math.min(500, settings.cars | 0)), lanes = net.lanes.filter(l => l.path.length > 8);
    for (let i = cars.length - 1; i >= 0 && cars.filter(c => !c.placed).length > want; i--) if (!cars[i].placed) removeCar(cars[i]);
    for (let tries = 0; lanes.length && cars.filter(c => !c.placed).length < want && tries < want * 20; tries++) {
      const lane = rng.pick(lanes), type = rng.pick(fleet.cars?.length ? fleet.cars : DEFAULT_FLEET.cars), t = CAR_TYPES.find(x => x.id === type) || CAR_TYPES[0];
      if (t.id === 'bus' && lane.count > 1 && lane.index === 0) continue;
      const s = rng.range(t.length, Math.max(t.length, lane.path.length - t.length));
      if (free(lane, s, t.length)) addCar(t.id, rng.pick(t.colours), lane, s);
    }
    const walkers = Math.max(0, Math.min(800, settings.people | 0)), walks = net.walks.filter(w => w.path.length > 4);
    for (let i = people.length - 1; i >= 0 && people.filter(p => !p.placed).length > walkers; i--) if (!people[i].placed) people.splice(i, 1);
    while (walks.length && people.filter(p => !p.placed).length < walkers) {
      const w = rng.pick(walks), type = rng.pick(fleet.people?.length ? fleet.people : DEFAULT_FLEET.people), t = PEOPLE_TYPES.find(x => x.id === type) || PEOPLE_TYPES[0];
      addPerson(t.id, rng.pick(t.colours), w, rng.range(0, w.path.length));
    }
  }
  function removeCar(car) { car.seg?.cars.splice(car.seg.cars.indexOf(car), 1); cars.splice(cars.indexOf(car), 1); }
  // Nearest lane or sidewalk to a point, for placing by hand.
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
  // Distance to whatever this car must not run into: the car ahead (on this segment or the
  // next), a red or yellow light, or a junction without lights that another approach is using.
  function gapAhead(car) {
    let gap = Infinity, leaderV = 0;
    for (const o of car.seg.cars) if (o !== car && o.s > car.s && o.s - car.s - (o.length + car.length) / 2 < gap) { gap = o.s - car.s - (o.length + car.length) / 2; leaderV = o.v; }
    const remain = car.seg.path.length - car.s;
    if (car.next) for (const o of car.next.cars) { const g = remain + o.s - (o.length + car.length) / 2; if (g < gap) { gap = g; leaderV = o.v; } }
    if (car.seg.kind === 'lane' && car.next && car.seg.approach) {
      const j = car.seg.to, state = signalState(j, car.seg.approach, time, settings), stop = remain - car.length / 2 - .5;
      const mustStop = state === 'red' || (state === 'yellow' && stop > car.v * car.v / (2 * IDM.b) + 1);
      const busy = (state === 'none' || state === 'dark') && j.real && net.connectors.some(c => c.junction === j && c.approach !== car.seg.approach && c.cars.length);
      if ((mustStop || busy) && stop < gap) { gap = Math.max(.01, stop); leaderV = 0; }
    }
    return {gap, leaderV};
  }
  function step(dt) {
    dt = Math.min(.1, dt) * settings.sim_speed;
    if (dt <= 0) return;
    time += dt;
    // Accelerations first (everyone reads the same moment), then moves.
    for (const car of cars) {
      const {gap, leaderV} = gapAhead(car), v0 = car.seg.kind === 'connector' && car.seg.turn !== 'straight' ? Math.min(car.v0, 7) : car.v0;
      const sStar = IDM.s0 + car.v * IDM.T + car.v * (car.v - leaderV) / (2 * Math.sqrt(IDM.a * IDM.b));
      car.acc = IDM.a * (1 - (car.v / Math.max(.1, v0)) ** 4 - (gap === Infinity ? 0 : (Math.max(0, sStar) / Math.max(.05, gap)) ** 2));
    }
    for (const car of [...cars]) {
      car.v = Math.max(0, Math.min(car.v + car.acc * dt, car.v0 * 1.2));
      car.s += car.v * dt;
      while (car.s > car.seg.path.length) {
        const over = car.s - car.seg.path.length;
        if (!car.next) { car.s = car.seg.path.length; car.v = 0; break; }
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
  function reset() { for (const car of [...cars]) removeCar(car); people.length = 0; populate(); }
  return {settings, cars, people, net, step, populate, place, reset, removeCar, get time() { return time; }, set time(v) { time = v; },
    carPose: car => { const {p, dir} = pointAt(car.seg.path, car.s); return {p, dir}; },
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
  let net = buildNetwork([]), sim = createSimulation(net, settings), state = {...DEFAULTS, ...settings}, layers = null, arrows = null, placedSpec = [];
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
    const heads = net.junctions.flatMap(j => j.signal ? j.approaches.map(ap => ({j, ap})) : []);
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
    for (const c of net.connectors) for (let s = c.path.length / 2; s < c.path.length; s += 100) spots.push({...pointAt(c.path, s), colour: {straight: '#33e6ff', left: '#ffb02e', right: '#5cff7a', uturn: '#ff5a5a'}[c.turn]});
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
        const s = signalState(j, ap, sim.time, sim.settings);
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
      const before = state; state = {...state, ...next}; Object.assign(sim.settings, state);
      if (before.cars !== state.cars || before.people !== state.people || before.speed_kmh !== state.speed_kmh) {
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
    stats() { return {lanes: net.lanes.length, junctions: net.junctions.filter(j => j.real).length, signals: net.junctions.filter(j => j.signal).length, cars: sim.cars.length, people: sim.people.length}; },
    signals() { return net.junctions.filter(j => j.signal).map(j => ({id: j.id, centre: j.centre, approaches: j.approaches.length, mode: state.signal_modes?.[j.id] || 'auto'})); },
    dispose() { clear(layers); clear(arrows); root.removeFromParent(); },
  };
}
