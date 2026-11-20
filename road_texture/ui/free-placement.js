// A placement with a set number of copies (Generate tab, Objects and Foliage: "Number of objects").
// Instead of the grid, that many copies at random spots inside the placement's box, none
// overlapping another or reaching outside the box; each can then be moved, turned, deleted or
// added by hand (Move objects). Copies are kept in the placement's own frame, in metres from
// its centre (x along its X, y along its Y, the frame turned with the placement), so moving or
// turning the whole placement carries them along; app/placements.py reads them as laid.
// Pure functions: no page state (tests/free-placement.test.mjs).

// A seeded random generator (mulberry32): the same seed, the same layout.
export function random(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The box in the placement's frame, metres: [x0, y0, x1, y1], from its outline (mask pixels).
export function boundsOf(outer, cx, cy, angle, mpp) {
  const u = [Math.cos(angle), Math.sin(angle)], v = [-u[1], u[0]];
  const xs = outer.map(q => ((q[0] - cx) * u[0] + (q[1] - cy) * u[1]) * mpp);
  const ys = outer.map(q => ((q[0] - cx) * v[0] + (q[1] - cy) * v[1]) * mpp);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

// A copy's footprint: centre, half sizes and its axes, in the placement's frame (metres).
function shape(it, size) {
  const [w, d] = size, s = it.s || 1, a = (it.a || 0) * Math.PI / 180;
  return {c: [it.x, it.y], h: [w * s / 2, d * s / 2], u: [Math.cos(a), Math.sin(a)], v: [-Math.sin(a), Math.cos(a)]};
}

// Inside the box: the footprint's corners all within it.
export function inside(it, size, b, eps = 1e-6) {
  const f = shape(it, size);
  const ex = Math.abs(f.u[0]) * f.h[0] + Math.abs(f.v[0]) * f.h[1], ey = Math.abs(f.u[1]) * f.h[0] + Math.abs(f.v[1]) * f.h[1];
  return it.x - ex >= b[0] - eps && it.x + ex <= b[2] + eps && it.y - ey >= b[1] - eps && it.y + ey <= b[3] + eps;
}

// Two footprints overlapping (separating axes of two turned rectangles); touching is not overlapping.
export function overlap(a, sa, b, sb, eps = 1e-6) {
  const A = shape(a, sa), B = shape(b, sb), d = [B.c[0] - A.c[0], B.c[1] - A.c[1]];
  for (const ax of [A.u, A.v, B.u, B.v]) {
    const r = (f) => Math.abs(f.u[0] * ax[0] + f.u[1] * ax[1]) * f.h[0] + Math.abs(f.v[0] * ax[0] + f.v[1] * ax[1]) * f.h[1];
    if (Math.abs(d[0] * ax[0] + d[1] * ax[1]) >= r(A) + r(B) - eps) return false;
  }
  return true;
}

// Whether a copy can stand there: inside the box and clear of every other copy.
export function free(it, items, sizeOf, b) {
  const s = sizeOf(it);
  if (!s || !inside(it, s, b)) return false;
  return items.every(o => o.id === it.id || !overlap(it, s, o, sizeOf(o)));
}

const range = (r, rnd, fallback) => { const [lo, hi] = r && r.length === 2 ? [Math.min(+r[0], +r[1]), Math.max(+r[0], +r[1])] : fallback; return lo + (hi - lo) * rnd(); };

// A new copy at a random free spot: {id, x, y, a, s[, object]} or null when none was found.
// pick(rnd): the object of a package's copy (by weight), or null for a single-object placement.
export function randomCopy(items, b, sizeOf, {rnd, id, turn = [0, 0], scale = [1, 1], pick = () => null, tries = 400}) {
  for (let k = 0; k < tries; k++) {
    const object = pick(rnd), it = {id, a: range(turn, rnd, [0, 0]) % 360, s: range(scale, rnd, [1, 1])};
    if (object) it.object = object;
    const sz = sizeOf(it); if (!sz) return null;
    it.x = b[0] + (b[2] - b[0]) * rnd(); it.y = b[1] + (b[3] - b[1]) * rnd();
    if (free(it, items, sizeOf, b)) return it;
  }
  return null;
}

// That many copies at random free spots (keeping `keep`, the copies already laid).
// Returns {items, placed: how many could be placed, next: the next copy number}.
export function scatter(count, b, sizeOf, {seed = 1, keep = [], next = 1, ...options} = {}) {
  const rnd = random(seed), items = keep.slice(0, count);
  while (items.length < count) {
    const it = randomCopy(items, b, sizeOf, {...options, rnd, id: 'f' + next});
    if (!it) break;
    items.push(it); next++;
  }
  return {items, placed: items.length, next};
}

// The box changed size (a corner dragged): every copy keeps its place relative to the box;
// one that no longer fits (outside, or on another) moves to a free spot, or goes if none is left.
export function refit(items, from, to, sizeOf, options = {}) {
  const sx = (to[2] - to[0]) / Math.max(1e-9, from[2] - from[0]), sy = (to[3] - to[1]) / Math.max(1e-9, from[3] - from[1]);
  const moved = items.map(it => ({...it, x: to[0] + (it.x - from[0]) * sx, y: to[1] + (it.y - from[1]) * sy}));
  const ok = [], lost = [];
  for (const it of moved) (free(it, ok, sizeOf, to) ? ok : lost).push(it);
  const rnd = random(options.seed || 1);
  for (const it of lost) {
    const again = randomCopy(ok, to, s => sizeOf({...s, object: it.object}), {...options, rnd, id: it.id, turn: [it.a, it.a], scale: [it.s, it.s], pick: () => it.object || null});
    if (again) ok.push(again);
  }
  return ok;
}

// Move a copy towards (x, y): there if it fits, else as far as it can slide along X or Y.
export function moveTo(items, id, x, y, sizeOf, b) {
  const at = items.findIndex(i => i.id === id); if (at < 0) return false;
  const it = items[at];
  for (const [nx, ny] of [[x, y], [x, it.y], [it.x, y]]) {
    const next = {...it, x: nx, y: ny};
    if (free(next, items, sizeOf, b)) { items[at] = next; return true; }
  }
  return false;
}

// Turn a copy by deg (degrees) when it still fits, turned.
export function turnBy(items, id, deg, sizeOf, b) {
  const at = items.findIndex(i => i.id === id); if (at < 0) return false;
  const next = {...items[at], a: (((items[at].a || 0) + deg) % 360 + 360) % 360};
  if (!free(next, items, sizeOf, b)) return false;
  items[at] = next; return true;
}

// for the Generate tab (ui/app.js, a classic script)
if (typeof window !== 'undefined') window.FreePlacement = {random, boundsOf, inside, overlap, free, randomCopy, scatter, refit, moveTo, turnBy};
