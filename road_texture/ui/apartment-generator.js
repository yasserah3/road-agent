// Apartment building generator. Each storey is laid out from the building outline (any
// orthogonal shape: a dragged rectangle, an L, a U...) and a seed, then built as ordinary
// rooms, walls, doors, windows, balconies and rooftop items, so everything stays editable.
//   ground      shops along the front (-Z), each with a glazed shopfront and door, storage
//               behind deep shops, and an entrance lobby with the stair hall;
//   apartments  units across the floor (living room at the front, bedroom and bathroom at
//               the back), windows on every outside wall, some balconies, doors inside, and
//               the stair hall above the lobby;
//   roof        a parapet around the roof deck with rooftop units, water tanks and the
//               stair head.
// The same seed always gives the same layout; Randomize picks a new one.
import {createStorey,entityId} from './building-model.js';
import {planFromRegions,roomPlan} from './plan-model.js';
import {validateOpenings} from './opening-model.js';
import {featureBoxes,createFeature} from './feature-model.js';
import {area,contains} from './orthogonal.js';

export const HEIGHTS = {ground: 3.6, apartments: 3.0, roof: 1.2};
const E = 1e-6, GAP = .1;
const near = (a, b, e = 1e-4) => Math.abs(a - b) < e;
const round = v => Math.round(v * 100) / 100;

export function random(seed) {
  let s = seed >>> 0;
  const next = () => { s = s + 0x6D2B79F5 >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return {next, range: (a, b) => a + (b - a) * next(), pick: list => list[Math.floor(next() * list.length)], chance: p => next() < p};
}
export const newSeed = () => Math.floor(Math.random() * 2 ** 31);

// An outline as clean, positively oriented orthogonal points [[x, z], ...].
export function cleanOutline(raw) {
  let ps = raw.map(p => Array.isArray(p) ? [round(p[0]), round(p[1])] : [round(p.x), round(p.z)]);
  ps = ps.filter((p, i) => !near(p[0], ps[(i + 1) % ps.length][0]) || !near(p[1], ps[(i + 1) % ps.length][1]));
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < ps.length && ps.length > 3; i++) {
      const a = ps[(i + ps.length - 1) % ps.length], p = ps[i], b = ps[(i + 1) % ps.length];
      if ((near(a[0], p[0]) && near(p[0], b[0])) || (near(a[1], p[1]) && near(p[1], b[1]))) { ps.splice(i, 1); changed = true; break; }
    }
  }
  if (ps.length < 4) throw new Error('Draw an outline with at least four corners.');
  for (let i = 0; i < ps.length; i++) { const a = ps[i], b = ps[(i + 1) % ps.length]; if (!near(a[0], b[0]) && !near(a[1], b[1])) throw new Error('Keep the outline walls at right angles.'); }
  if (area(ps) < 0) ps.reverse();
  return ps;
}
export const rectOutline = r => cleanOutline([[r.x - r.w / 2, r.z - r.l / 2], [r.x + r.w / 2, r.z - r.l / 2], [r.x + r.w / 2, r.z + r.l / 2], [r.x - r.w / 2, r.z + r.l / 2]]);

// The wall centre line, half a wall inside the outer face.
export function insetOutline(ps, d) {
  const n = ps.length, lines = ps.map((a, i) => {
    const b = ps[(i + 1) % n], horizontal = near(a[1], b[1]);
    // Positive area: interior on the left of each edge in X/Z.
    if (horizontal) return {horizontal, at: a[1] + (b[0] > a[0] ? d : -d)};
    return {horizontal, at: a[0] + (b[1] > a[1] ? -d : d)};
  });
  return cleanOutline(ps.map((_, i) => { const before = lines[(i + n - 1) % n], after = lines[i]; return before.horizontal ? [after.at, before.at] : [before.at, after.at]; }));
}

// Splits [a, b] into pieces of about `target` metres, none narrower than `min`.
function pieces(a, b, target, min, rng) {
  const w = b - a, n = Math.max(1, Math.round(w / target));
  if (w / n < min) return [a, b];
  const cuts = [a];
  for (let i = 1; i < n; i++) cuts.push(round(a + w * i / n + rng.range(-.2, .2) * w / n));
  cuts.push(b);
  return cuts;
}

// Columns between x cuts; inside each column the outline gives runs [z0, z1] from front to back.
function columns(centre, xcuts) {
  const zs = [...new Set(centre.map(p => p[1]))].sort((a, b) => a - b), out = [];
  for (let i = 0; i < xcuts.length - 1; i++) {
    const x0 = xcuts[i], x1 = xcuts[i + 1], cx = (x0 + x1) / 2, runs = [];
    for (let j = 0; j < zs.length - 1; j++) {
      if (!contains(centre, cx, (zs[j] + zs[j + 1]) / 2)) continue;
      const last = runs.at(-1);
      if (last && near(last[1], zs[j])) last[1] = zs[j + 1]; else runs.push([zs[j], zs[j + 1]]);
    }
    for (const [z0, z1] of runs) out.push({x0, x1, z0, z1});
  }
  return out;
}
const room = name => ({id: entityId('room'), name, boundary: [], materials: {floor: null, ceiling: null}, style_id: null});
// Exact rounded corners (a centre and size would reintroduce floating-point noise).
const region = (r, x0, x1, z0, z1) => { [x0, x1, z0, z1] = [x0, x1, z0, z1].map(v => Math.round(v * 1e4) / 1e4); return {room: r, points: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]}; };
// A z cut is kept away from the outline's own corners, so wall pieces stay longer than a wall.
const clearOf = (v, list, d = 1) => list.every(u => Math.abs(u - v) >= d);

// Openings: offsets run from each wall's start; doors at floor level, windows on a sill.
function wallsOf(s, plan, roomId) {
  const r = plan.regions.find(x => x.room.id === roomId), [x0, x1, z0, z1] = r.bounds;
  return r.walls.map(w => {
    const horizontal = near(w.start.z, w.end.z), refs = plan.uses.get(w.id), length = Math.hypot(w.end.x - w.start.x, w.end.z - w.start.z);
    const side = horizontal ? (near(w.start.z, z0) ? 'front' : near(w.start.z, z1) ? 'back' : 'inner') : (near(w.start.x, x0) ? 'left' : near(w.start.x, x1) ? 'right' : 'inner');
    return {wall: w, length, side, exterior: refs.length === 1, other: refs.find(v => v.room.id !== roomId)?.room.id || null};
  });
}
function place(s, wall, kind, width, height, sill, at = null) {
  const length = Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z), margin = wall.thickness_m / 2 + GAP + .05;
  if (width > length - 2 * margin) return false;
  const offset = round(at == null ? (length - width) / 2 : Math.min(length - margin - width, Math.max(margin, at)));
  const o = {id: entityId('op'), wall_id: wall.id, kind, offset_m: offset, width_m: round(width), height_m: round(height), sill_m: kind === 'door' ? 0 : round(sill), facing: 'left', asset_id: null};
  s.openings.push(o);
  try { validateOpenings(s); return true; } catch (_) { s.openings.pop(); return false; }
}
// Evenly spaced windows along a wall.
function windows(s, wall, {width, height, sill, spacing}) {
  const length = Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z), margin = wall.thickness_m / 2 + .4;
  const n = Math.max(0, Math.floor((length - 2 * margin + .6) / spacing));
  for (let i = 0; i < n; i++) place(s, wall, 'window', width, height, sill, margin + (length - 2 * margin) * (i + .5) / n - width / 2);
}

function groundLayout(centre, rng, t) {
  const xs = [...new Set(centre.map(p => p[0]))].sort((a, b) => a - b), zs = centre.map(p => p[1]);
  let xcuts = [];
  for (let i = 0; i < xs.length - 1; i++) xcuts.push(...pieces(xs[i], xs[i + 1], rng.range(4.5, 6.5), 3, rng).slice(i ? 1 : 0));
  let cols = columns(centre, xcuts);
  const front = Math.min(...cols.map(c => c.z0)), depth = round(rng.range(5.5, 7.5));
  // The entrance lobby: a front bay near the middle of the street side. A narrow front keeps
  // most of its width for shops: the lobby is a stair strip along one side of a wide bay, and
  // a very small building has no lobby at all.
  const middle = (Math.min(...xs) + Math.max(...xs)) / 2, street = cols.filter(c => near(c.z0, front) && c.x1 - c.x0 >= 2.6);
  let lobby = null;
  if (street.length >= 3) lobby = street.slice().sort((a, b) => Math.abs((a.x0 + a.x1) / 2 - middle) - Math.abs((b.x0 + b.x1) / 2 - middle))[rng.chance(.5) ? 0 : 1];
  else {
    const wide = street.find(c => c.x1 - c.x0 >= 6.5);
    if (wide) {
      const w = round(rng.range(3, 3.6)), left = rng.chance(.5), cut = left ? wide.x0 + w : wide.x1 - w;
      if (clearOf(cut, xs, 1)) {
        cols = cols.flatMap(c => near(c.x0, wide.x0) && near(c.x1, wide.x1) ? [{...c, x1: cut}, {...c, x0: cut}] : [c]);
        lobby = cols.find(c => near(c.z0, wide.z0) && near(c.z1, wide.z1) && (left ? near(c.x1, cut) : near(c.x0, cut)));
      }
    }
  }
  const regions = [], roles = new Map();
  let shop = 0;
  for (const c of cols) {
    if (c === lobby) { const r = room('Entrance lobby & stairs'); regions.push(region(r, c.x0, c.x1, c.z0, c.z1)); roles.set(r.id, 'lobby'); continue; }
    const cut = c.z0 + depth, split = c.z1 - cut >= 3 && clearOf(cut, zs);
    const r = room('Shop ' + ++shop); regions.push(region(r, c.x0, c.x1, c.z0, split ? cut : c.z1)); roles.set(r.id, 'shop');
    if (split) { const b = room('Shop ' + shop + ' · storage'); regions.push(region(b, c.x0, c.x1, cut, c.z1)); roles.set(b.id, 'storage:' + r.id); }
  }
  return {regions, roles, core: lobby ? {x0: lobby.x0, x1: lobby.x1} : null};
}

function apartmentLayout(centre, rng, t, core, number) {
  const xs = [...new Set(centre.map(p => p[0]))].sort((a, b) => a - b), zs = centre.map(p => p[1]);
  const inside = core && core.x0 > xs[0] - E && core.x1 < xs.at(-1) + E;
  const fixed = [...new Set([...xs, ...(inside ? [core.x0, core.x1] : [])])].sort((a, b) => a - b);
  let xcuts = [];
  for (let i = 0; i < fixed.length - 1; i++) {
    const isCore = inside && near(fixed[i], core.x0) && near(fixed[i + 1], core.x1);
    xcuts.push(...(isCore ? [fixed[i], fixed[i + 1]] : pieces(fixed[i], fixed[i + 1], rng.range(6, 8.5), 4, rng)).slice(i ? 1 : 0));
  }
  const cols = columns(centre, xcuts), living = round(rng.range(4.2, 5.4)), regions = [], roles = new Map(), units = [];
  let unit = 0;
  for (const c of cols) {
    if (inside && near(c.x0, core.x0) && near(c.x1, core.x1)) { const r = room('Stair hall'); regions.push(region(r, c.x0, c.x1, c.z0, c.z1)); roles.set(r.id, 'core'); continue; }
    const id = String(number * 100 + ++unit), D = c.z1 - c.z0, W = c.x1 - c.x0, cut = c.z0 + living, split = D - living >= 3 && clearOf(cut, zs);
    const rooms = [];
    const add = (name, role, x0, x1, z0, z1) => { const r = room('Apt ' + id + ' · ' + name); regions.push(region(r, x0, x1, z0, z1)); roles.set(r.id, role); rooms.push(r.id); return r.id; };
    if (!split) { add('Studio', 'living', c.x0, c.x1, c.z0, c.z1); units.push({number: id, room_ids: rooms}); continue; }
    add('Living room', 'living', c.x0, c.x1, c.z0, cut);
    const bath = round(rng.range(2.2, 2.8)), left = rng.chance(.5), bx = left ? c.x0 + bath : c.x1 - bath;
    if (W - bath >= 3 && clearOf(bx, xs, .8) && clearOf(bx, xcuts, .8)) {
      add('Bedroom', 'bedroom', left ? bx : c.x0, left ? c.x1 : bx, cut, c.z1);
      add('Bathroom', 'bath', left ? c.x0 : bx, left ? bx : c.x1, cut, c.z1);
    } else add('Bedroom', 'bedroom', c.x0, c.x1, cut, c.z1);
    units.push({number: id, room_ids: rooms});
  }
  return {regions, roles, units, core: inside ? core : null};
}

const SIGNS = ['brick-warm', 'paint-sage', 'slate', 'charcoal', 'oak', 'render-white'], AWNINGS = ['charcoal', 'paint-sage', 'oak', 'brick-warm'];
function addFeature(s, f) { s.features.push(f); try { featureBoxes(s); return true; } catch (_) { s.features.pop(); return false; } }
function shopfront(s, w, top, rng) {
  const inset = w.wall.thickness_m / 2 + .05, width = round(w.length - 2 * inset), H = s.height_m;
  addFeature(s, {...createFeature('cladding', w.wall.id), name: 'Awning', offset_m: round(inset), width_m: width, base_m: round(top + .02), height_m: .1, thickness_m: .5, material_id: rng.pick(AWNINGS)});
  addFeature(s, {...createFeature('cladding', w.wall.id), name: 'Shop sign', offset_m: round(inset + .15), width_m: round(width - .3), base_m: round(top + .17), height_m: round(Math.min(.7, H - top - .27)), thickness_m: .12, material_id: rng.pick(SIGNS)});
}
// A counter towards the back and shelves along the side walls (and the back wall when no door
// to the storage room is there), seen through the shop window.
function shopInterior(s, plan, id, roles, rng) {
  const r = plan.regions.find(x => x.room.id === id), t = plan.thickness, [x0, x1, z0, z1] = r.bounds;
  const ix0 = x0 + t / 2, ix1 = x1 - t / 2, iz0 = z0 + t / 2, iz1 = z1 - t / 2, W = ix1 - ix0, D = iz1 - iz0;
  if (W < 2.6 || D < 3.5) return;
  const counter = Math.min(2.4, W - 1.6);
  addFeature(s, {...createFeature('column'), name: 'Counter', x: round(ix0 + .8 + counter / 2 + rng.range(0, Math.max(0, W - 1.6 - counter))), z: round(iz0 + D * .62), width_m: round(counter), depth_m: .6, height_m: 1.0, own_height: true, material_id: rng.pick(['oak', 'charcoal', 'render-white'])});
  const shelf = rng.pick(['oak', 'charcoal', 'slate']), length = round(D - 2.2);
  for (const x of [ix0 + .25, ix1 - .25]) if (length > 1) addFeature(s, {...createFeature('column'), name: 'Shelves', x: round(x), z: round(iz0 + 1.2 + length / 2), width_m: .4, depth_m: length, height_m: 2.0, own_height: true, material_id: shelf});
  const storage = [...roles].some(([, role]) => role === 'storage:' + id);
  if (!storage && W > 2.2) addFeature(s, {...createFeature('column'), name: 'Shelves', x: round((ix0 + ix1) / 2), z: round(iz1 - .25), width_m: round(W - 1.4), depth_m: .4, height_m: 2.0, own_height: true, material_id: shelf});
}
function groundOpenings(s, plan, roles, rng) {
  const H = s.height_m;
  for (const [id, role] of roles) {
    const walls = wallsOf(s, plan, id);
    if (role === 'shop' || role === 'lobby') {
      for (const w of walls.filter(w => w.exterior && w.side === 'front')) {
        if (role === 'lobby') { const door = Math.min(1.8, w.length - 1); place(s, w.wall, 'door', door, 2.4, 0); continue; }
        // Shopfront: glass from just above the floor to the sign zone across the whole front,
        // the door set into it; a sign board above and an awning over the glass.
        const door = 1.2, margin = w.wall.thickness_m / 2 + .12, top = round(H - 1), sill = .1, atStart = rng.chance(.5) || w.length < 4.5;
        place(s, w.wall, 'door', door, top, 0, atStart ? margin : w.length - margin - door);
        const from = atStart ? margin + door + .12 : margin, to = atStart ? w.length - margin : w.length - margin - door - .12, run = to - from;
        const panes = Math.max(1, Math.ceil(run / 2.4)), pane = (run - .12 * (panes - 1)) / panes;
        if (pane >= .6) for (let i = 0; i < panes; i++) place(s, w.wall, 'window', pane, top - sill, sill, from + i * (pane + .12));
        shopfront(s, w, top, rng);
      }
      for (const w of walls.filter(w => w.exterior && (w.side === 'left' || w.side === 'right') && w.length > 3.5)) windows(s, w.wall, {width: 1.2, height: 1.6, sill: 1.4, spacing: 3.2});
      if (role === 'shop') shopInterior(s, plan, id, roles, rng);
    }
    if (role.startsWith('storage:')) {
      const shop = role.slice(8), shared = walls.find(w => w.other === shop);
      if (shared) place(s, shared.wall, 'door', .9, 2.1, 0, rng.range(.3, Math.max(.3, shared.length - 1.3)));
      const back = walls.find(w => w.exterior && w.side === 'back');
      if (back && rng.chance(.6)) place(s, back.wall, 'door', 1, 2.1, 0, rng.range(.3, Math.max(.3, back.length - 1.4)));
      for (const w of walls.filter(w => w.exterior && w.side !== 'front' && w !== back && w.length > 3)) windows(s, w.wall, {width: 1, height: .6, sill: 2.1, spacing: 3});
    }
    if (role === 'lobby') {
      const back = walls.find(w => w.exterior && w.side === 'back');
      if (back) place(s, back.wall, 'door', 1, 2.1, 0);
    }
  }
}

function apartmentOpenings(s, plan, roles, units, rng) {
  const balconies = [];
  for (const [id, role] of roles) {
    const walls = wallsOf(s, plan, id);
    if (role === 'core') {
      for (const w of walls.filter(w => w.exterior && w.side === 'front')) windows(s, w.wall, {width: 1, height: 1.8, sill: .7, spacing: 2.6});
      for (const w of walls.filter(w => !w.exterior && roles.get(w.other) === 'living')) place(s, w.wall, 'door', 1, 2.1, 0);
      continue;
    }
    for (const w of walls.filter(w => w.exterior)) {
      if (role === 'bath') { if (w.side !== 'inner') place(s, w.wall, 'window', .6, .6, 1.6); continue; }
      if (role === 'living' && w.side === 'front' && w.length >= 3.6 && rng.chance(.55)) {
        // A balcony door in the middle, windows either side, and the balcony itself.
        const width = round(Math.min(w.length - 1.2, rng.range(2.4, 3.6))), door = .9, mid = (w.length - door) / 2;
        place(s, w.wall, 'door', door, 2.1, 0, mid);
        for (const side of [-1, 1]) { const at = side < 0 ? mid - 1.6 : mid + door + .2; if (at > .4 && at + 1.4 < w.length - .4) place(s, w.wall, 'window', 1.4, 1.5, .9, at); }
        balconies.push({wall: w.wall, length: w.length, width});
        continue;
      }
      windows(s, w.wall, role === 'living' ? {width: rng.pick([1.4, 1.6, 1.8]), height: 1.6, sill: .8, spacing: 2.6} : {width: 1.2, height: 1.4, sill: .9, spacing: 3});
    }
  }
  // Doors inside each unit: living room to bedroom, bedroom (or living room) to bathroom.
  for (const u of units) {
    const [living, bedroom, bath] = u.room_ids;
    for (const [a, b] of [[living, bedroom], [bath && (bedroom || living), bath]]) {
      if (!a || !b) continue;
      const shared = wallsOf(s, plan, a).find(w => w.other === b);
      if (shared) place(s, shared.wall, 'door', .8, 2.1, 0, rng.range(.3, Math.max(.3, shared.length - 1.2)));
    }
  }
  return balconies;
}

function addBalconies(s, balconies, rng) {
  s.features = s.features || [];
  for (const b of balconies) {
    const f = {...createFeature('balcony', b.wall.id), name: 'Balcony', offset_m: round((b.length - b.width) / 2), width_m: b.width, depth_m: round(rng.range(1.2, 1.6)), material_id: rng.pick(['slate', 'sandstone']), railing_material_id: rng.pick(['charcoal', 'slate'])};
    s.features.push(f);
    try { featureBoxes(s); } catch (_) { s.features.pop(); }
  }
}

function roofItems(s, centre, rng, core) {
  s.features = s.features || [];
  const xs = centre.map(p => p[0]), zs = centre.map(p => p[1]), boxes = [];
  const fits = (x, z, w, l) => {
    const corners = [[x - w / 2 - .6, z - l / 2 - .6], [x + w / 2 + .6, z - l / 2 - .6], [x + w / 2 + .6, z + l / 2 + .6], [x - w / 2 - .6, z + l / 2 + .6]];
    return corners.every(([a, b]) => contains(centre, a, b)) && boxes.every(o => Math.abs(o.x - x) > (o.w + w) / 2 + .5 || Math.abs(o.z - z) > (o.l + l) / 2 + .5);
  };
  const put = (name, x, z, w, l, material) => {
    if (!fits(x, z, w, l)) return false;
    const f = {...createFeature('column'), name, x: round(x), z: round(z), width_m: round(w), depth_m: round(l), material_id: material};
    s.features.push(f);
    try { featureBoxes(s); boxes.push({x, z, w, l}); return true; } catch (_) { s.features.pop(); return false; }
  };
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  // The stair head above the stair hall, then tanks and rooftop units.
  if (core) put('Stair head', (core.x0 + core.x1) / 2, z0 + (z1 - z0) * rng.range(.45, .6), Math.min(core.x1 - core.x0 - 1, 3), 3.2, 'sandstone');
  const tries = (count, make) => { for (let i = 0, made = 0; i < count * 12 && made < count; i++) if (make()) made++; };
  tries(rng.chance(.7) ? 2 : 1, () => { const d = rng.range(1.2, 1.6); return put('Water tank', rng.range(x0, x1), rng.range(z0, z1), d, d, 'slate'); });
  const units = Math.max(2, Math.min(12, Math.round(area(centre) / 45)));
  tries(units, () => put('Rooftop unit', rng.range(x0, x1), rng.range(z0, z1), rng.range(.8, 1.2), rng.range(.6, .9), 'charcoal'));
}

// One generated storey. kind: ground | apartments | roof. outline: outer corners.
export function generateStorey(kind, outline, {seed = newSeed(), thickness = .2, core = null, number = 1} = {}) {
  const outer = cleanOutline(outline), centre = insetOutline(outer, thickness / 2);
  let lastError = null;
  for (let attempt = 0; attempt < 24; attempt++) {
    const rng = random(seed + attempt * 7919);
    const s = {...createStorey('floor', HEIGHTS[kind]), features: []};
    try {
      if (kind === 'roof') {
        // A rectangle is built corner-first like any rectangular room, so the editor accepts it.
        const xs = centre.map(p => p[0]), zs = centre.map(p => p[1]);
        planFromRegions(s, [centre.length === 4 ? region(room('Roof terrace'), Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)) : {room: room('Roof terrace'), points: centre}], thickness);
        roofItems(s, centre, rng, core);
        s.generator = {kind, seed, outline: outer, core};
        return {storey: s, units: []};
      }
      const layout = kind === 'ground' ? groundLayout(centre, rng, thickness) : apartmentLayout(centre, rng, thickness, core, number);
      planFromRegions(s, layout.regions, thickness);
      const plan = roomPlan(s);
      if (kind === 'ground') groundOpenings(s, plan, layout.roles, rng);
      else addBalconies(s, apartmentOpenings(s, plan, layout.roles, layout.units, rng), rng);
      validateOpenings(s); featureBoxes(s);
      s.generator = {kind, seed, outline: outer, core: layout.core};
      return {storey: s, units: layout.units || []};
    } catch (error) { lastError = error; }
  }
  throw new Error('Could not lay out this outline: ' + (lastError?.message || 'try a larger shape') + '. Draw a larger or simpler outline.');
}

// The outline of a storey that was generated (or the rectangle of any other floor).
export function outlineOf(storey) {
  if (storey?.generator?.outline) return storey.generator.outline;
  const r = storey?.footprint?.rect;
  return r ? rectOutline(r).map(p => [...p]) : null;
}

// Units for the Building & units editor, keeping each unit's saved status and gallery.
export function unitList(model) {
  const old = new Map((model.properties?.units || []).map(u => [u.id, u])), units = [];
  model.storeys.forEach((s, i) => {
    if (s.generator?.kind !== 'apartments') return;
    let k = 0;
    for (const r of s.rooms) {
      const m = /^Apt (\d+) · /.exec(r.name); if (!m) continue;
      let unit = units.find(u => u.floor_id === s.id && u.number === m[1]);
      if (!unit) { const id = 'unit_' + s.id.slice(-8) + '_' + ++k, prior = old.get(id); unit = {id, number: m[1], floor: i, floor_id: s.id, room_ids: [], status: prior?.status || 'available', gallery: prior?.gallery || [], plan_image: prior?.plan_image || '', pano_enabled: !!prior?.pano_enabled, pano_image: prior?.pano_image || ''}; units.push(unit); }
      unit.room_ids.push(r.id);
    }
  });
  return units;
}
