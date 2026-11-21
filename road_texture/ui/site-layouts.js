// Parks and gardens drawn as an outline (Generate tab, Foliage: Park or garden). From the outline
// and the plants to use, the paths, the beds and every plant's spot, laid out the way parks and
// gardens are:
//  * Park: a loop path inside the edge and a curved path across, trees along the edge with a few
//    gaps, groves of trees in the open with lawns left between them, shrubs in clumps by the paths.
//  * Garden: a formal plan: two straight axes crossing at the middle and a walk round inside the
//    edge, an avenue of trees at even spacing along the edge, hedges lining the axes, beds of
//    shrubs in the four quarters with a tree in the middle of each.
//  * Woodland: one winding path, trees close together everywhere else, shrubs below at the edges.
// Everything is in metres in the map's axes (x right, y down). Pure functions: no page state
// (tests/site-layouts.test.mjs).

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

// ------------------------------------------------------------------ geometry
export function area(poly) {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
  return s / 2;
}
export function centroid(poly) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const f = poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
    a += f; cx += (poly[j][0] + poly[i][0]) * f; cy += (poly[j][1] + poly[i][1]) * f;
  }
  if (Math.abs(a) < 1e-9) { const n = poly.length; return [poly.reduce((t, p) => t + p[0], 0) / n, poly.reduce((t, p) => t + p[1], 0) / n]; }
  return [cx / (3 * a), cy / (3 * a)];
}
export function bounds(poly) {
  const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
export function inPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
export function distLine(p, line) {
  let d = Infinity;
  for (let i = 1; i < line.length; i++) d = Math.min(d, distSeg(p, line[i - 1], line[i]));
  return d;
}
export function distEdge(p, poly) { return distLine(p, [...poly, poly[0]]); }

// The outline moved inwards by d (each corner along its bisector), for a walk or a row of trees.
export function inset(poly, d) {
  const n = poly.length, out = [];
  // which side is in: the side of the first edge's middle the polygon lies on
  const e0 = poly[0], e1 = poly[1 % n], m = [(e0[0] + e1[0]) / 2, (e0[1] + e1[1]) / 2], l0 = norm([-(e1[1] - e0[1]), e1[0] - e0[0]]);
  const sign = inPoly([m[0] + l0[0] * 1e-3, m[1] + l0[1] * 1e-3], poly) ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const p = poly[(i + n - 1) % n], c = poly[i], q = poly[(i + 1) % n];
    const n1 = norm([-(c[1] - p[1]) * sign, (c[0] - p[0]) * sign]), n2 = norm([-(q[1] - c[1]) * sign, (q[0] - c[0]) * sign]);
    // the corner moves along its bisector, far enough that both edges move by d
    const b = norm([n1[0] + n2[0], n1[1] + n2[1]]), k = Math.max(0.35, b[0] * n1[0] + b[1] * n1[1]);
    out.push([c[0] + b[0] * d / k, c[1] + b[1] * d / k]);
  }
  return out;
}
const norm = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };

// Points along a polyline every `step` metres, each with its direction.
export function along(line, step, offset = 0) {
  const out = [];
  let carry = offset;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!L) continue;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    for (let t = carry; t <= L; t += step) out.push({p: [a[0] + u[0] * t, a[1] + u[1] * t], u});
    carry = (carry - L) % step; if (carry < 0) carry += step;
  }
  return out;
}

// Where a straight line through c in direction u enters and leaves the outline (inside, shortened by m).
function chord(poly, c, u, m) {
  let lo = 0, hi = 0;
  const step = 0.5;
  while (inPoly([c[0] - u[0] * (lo + step), c[1] - u[1] * (lo + step)], poly) && lo < 5000) lo += step;
  while (inPoly([c[0] + u[0] * (hi + step), c[1] + u[1] * (hi + step)], poly) && hi < 5000) hi += step;
  lo = Math.max(0, lo - m); hi = Math.max(0, hi - m);
  return [[c[0] - u[0] * lo, c[1] - u[1] * lo], [c[0] + u[0] * hi, c[1] + u[1] * hi]];
}

// ------------------------------------------------------------------ the plan: paths and beds
// edge: room kept along the edge for its row of trees (the widest tree's spread and a margin)
export function parkPlan(outline, {style = 'park', path = 2.5, seed = 1, edge = 4} = {}) {
  const rnd = random(seed ^ 0x51ed), b = bounds(outline), c = centroid(outline);
  const W = b[2] - b[0], H = b[3] - b[1], small = Math.min(W, H), big = Math.max(W, H), A = Math.abs(area(outline));
  const u = W >= H ? [1, 0] : [0, 1], v = [-u[1], u[0]];
  const paths = [], beds = [];
  if (style === 'garden') {
    const walkIn = Math.max(edge + path / 2 + 0.8, Math.min(8, small * 0.12));
    const ring = inset(outline, walkIn);
    if (A > 400 && ring.every(p => inPoly(p, outline))) paths.push([...ring, ring[0]]);
    const [a1, a2] = chord(outline, c, u, walkIn), [b1, b2] = chord(outline, c, v, walkIn);
    paths.push([a1, a2], [b1, b2]);
    // four beds, one in each quarter between the axes and the walk
    const inner = inset(outline, walkIn + path / 2 + 1.5);
    const half = path / 2 + 1.5;
    for (const [su, sv] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      // the largest rectangle of the quarter that stays inside the walk
      let lu = big / 2, lv = small / 2;
      for (let k = 0; k < 40; k++) {
        const pts = [[half, half], [lu, half], [lu, lv], [half, lv]].map(([x, y]) => [c[0] + u[0] * su * x + v[0] * sv * y, c[1] + u[1] * su * x + v[1] * sv * y]);
        if (pts.every(p => inPoly(p, inner))) { if (lu - half > 2 && lv - half > 2) beds.push(pts); break; }
        lu = half + (lu - half) * 0.88; lv = half + (lv - half) * 0.88;
      }
    }
  } else if (style === 'woodland') {
    const [s1, s2] = chord(outline, c, u, 0);
    const pts = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6, w = Math.sin(t * Math.PI * 2) * small * 0.12 * (k % 6 ? 1 : 0);
      pts.push([s1[0] + (s2[0] - s1[0]) * t + v[0] * w, s1[1] + (s2[1] - s1[1]) * t + v[1] * w]);
    }
    paths.push(pts.filter((p, k) => k === 0 || k === pts.length - 1 || inPoly(p, outline)));
  } else {
    const ringIn = Math.max(5, Math.min(25, small * 0.22));
    const ring = inset(outline, ringIn);
    if (A > 1500 && ring.every(p => inPoly(p, outline))) paths.push([...ring, ring[0]]);
    // a path across, gently curved, from edge to edge along the long side
    const [s1, s2] = chord(outline, c, u, 0), bow = (rnd() < 0.5 ? -1 : 1) * small * 0.1;
    const mid = [(s1[0] + s2[0]) / 2 + v[0] * bow, (s1[1] + s2[1]) / 2 + v[1] * bow];
    paths.push([s1, inPoly(mid, outline) ? mid : c, s2]);
  }
  return {paths, beds};
}

// ------------------------------------------------------------------ the plants
// plants: [{id, w, d, h}] (metres). Returns [{x, y, a, s, object}] in metres.
export function parkLayout(outline, plants, {style = 'park', density = 0.5, seed = 1, path = 2.5, paths = [], beds = [], max = 4000} = {}) {
  if (!plants.length || outline.length < 3) return [];
  const rnd = random(seed), dens = Math.max(0, Math.min(1, density));
  const byH = plants.slice().sort((a, b) => b.h - a.h), mid = byH[Math.floor((byH.length - 1) / 2)].h;
  const trees = byH.filter(p => p.h >= mid), shrubs = byH.filter(p => p.h <= mid);
  const pick = list => list[Math.floor(rnd() * list.length)];
  const R = (o, s = 1) => Math.max(o.w, o.d) * s / 2;
  const A = Math.abs(area(outline)), out = [];
  const tight = style === 'woodland' ? 0.75 : style === 'garden' ? 1.0 : 0.9;
  const clearOfPaths = (p, r) => paths.every(l => distLine(p, l) >= path / 2 + r * 0.6 + 0.3);
  const inBed = p => beds.some(b => inPoly(p, b));
  const fits = (p, r, {bedOk = false} = {}) => out.length < max && inPoly(p, outline) && distEdge(p, outline) >= r * 0.7 + 0.4
    && clearOfPaths(p, r) && (bedOk || !inBed(p)) && out.every(q => Math.hypot(q.x - p[0], q.y - p[1]) >= (q.r + r) * tight);
  const put = (p, o, s, a) => { out.push({x: p[0], y: p[1], a, s, object: o.id, r: R(o, s)}); };
  const natural = () => rnd() * 360, sc = () => 0.85 + rnd() * 0.3;

  if (style === 'garden') {
    const t = trees[0], sh = shrubs[shrubs.length - 1];
    // an avenue along the edge, even spacing, every tree the same
    const rt = R(t), ring = inset(outline, rt + 1.0);
    for (const q of along([...ring, ring[0]], 2 * rt * (1.6 - 0.6 * dens), rt)) if (fits(q.p, rt)) put(q.p, t, 1, 0);
    // hedges lining the axes (the straight paths)
    const rs = R(sh);
    for (const l of paths.filter(l => l.length === 2))
      for (const side of [-1, 1])
        for (const q of along(l, 2 * rs * 1.05, rs)) {
          const n = [-q.u[1] * side, q.u[0] * side], off = path / 2 + rs + 0.4, p = [q.p[0] + n[0] * off, q.p[1] + n[1] * off];
          if (fits(p, rs)) put(p, sh, 1, 0);
        }
    // beds: a tree in the middle, shrubs in rows round it
    for (const b of beds) {
      const bc = centroid(b), bb = bounds(b);
      if (trees.length && Math.min(bb[2] - bb[0], bb[3] - bb[1]) > 4 * rt && fits(bc, rt, {bedOk: true})) put(bc, t, 1, 0);
      const step = 2 * rs * (2.1 - 0.7 * dens);                 // shrubs with room round them, the soil showing
      for (let y = bb[1] + rs; y <= bb[3] - rs; y += step)
        for (let x = bb[0] + rs; x <= bb[2] - rs; x += step) {
          const p = [x, y];
          if (inPoly(p, b) && distEdge(p, b) >= rs * 0.5 && fits(p, rs, {bedOk: true})) put(p, sh, 1, 0);
        }
    }
  } else if (style === 'woodland') {
    // close-set trees everywhere off the path, a little smaller and larger at random
    const target = Math.round(A / (Math.PI * R(trees[0]) ** 2) * (0.35 + 0.4 * dens));
    const b = bounds(outline);
    for (let k = 0, made = 0; k < target * 30 && made < target; k++) {
      const o = pick(trees), s = sc(), p = [b[0] + rnd() * (b[2] - b[0]), b[1] + rnd() * (b[3] - b[1])];
      if (fits(p, R(o, s))) { put(p, o, s, natural()); made++; }
    }
    // shrubs under the trees along the edge
    const sh = shrubs[shrubs.length - 1], rs = R(sh), edge = inset(outline, rs + 0.8);
    for (const q of along([...edge, edge[0]], 2 * rs * 1.4, rs)) if (rnd() < 0.5 + 0.4 * dens) { const s = sc(); if (fits(q.p, R(sh, s))) put(q.p, sh, s, natural()); }
  } else {
    // a park: trees along the edge with gaps, groves in the open, shrubs in clumps by the paths
    const t0 = trees[0], rt = R(t0), edge = inset(outline, rt + 1.2);
    for (const q of along([...edge, edge[0]], 2 * rt * (1.9 - 0.8 * dens), rt))
      if (rnd() > 0.18) { const o = pick(trees), s = sc(), j = (rnd() - 0.5) * rt * 0.6; const p = [q.p[0] - q.u[1] * j, q.p[1] + q.u[0] * j]; if (fits(p, R(o, s))) put(p, o, s, natural()); }
    // groves: centres apart from each other, so lawns open between them
    const nGroves = Math.max(1, Math.round(A / (1400 - 700 * dens))), centres = [], b = bounds(outline);
    for (let k = 0; k < nGroves * 60 && centres.length < nGroves; k++) {
      const p = [b[0] + rnd() * (b[2] - b[0]), b[1] + rnd() * (b[3] - b[1])];
      if (inPoly(p, outline) && distEdge(p, outline) > rt * 3 && clearOfPaths(p, rt * 2) && centres.every(c => Math.hypot(c[0] - p[0], c[1] - p[1]) > 16 + rt * 2)) centres.push(p);
    }
    for (const c of centres) {
      const n = 3 + Math.floor(rnd() * (2 + 6 * dens));
      for (let k = 0, made = 0; k < n * 25 && made < n; k++) {
        const o = pick(trees), s = sc(), ang = rnd() * Math.PI * 2, dist = Math.sqrt(rnd()) * rt * (2.2 + 1.5 * dens);
        const p = [c[0] + Math.cos(ang) * dist, c[1] + Math.sin(ang) * dist];
        if (fits(p, R(o, s))) { put(p, o, s, natural()); made++; }
      }
    }
    // shrub clumps along the paths, on alternate sides
    const sh = shrubs[shrubs.length - 1], rs = R(sh);
    paths.forEach(l => along(l, 9 - 3 * dens, 3).forEach((q, k) => {
      if (rnd() > 0.45 + 0.4 * dens) return;
      const side = k % 2 ? 1 : -1, n = [-q.u[1] * side, q.u[0] * side];
      for (let m = 0; m < 2 + Math.floor(rnd() * 2); m++) {
        const off = path / 2 + rs + 0.6 + rnd() * rs, slide = (rnd() - 0.5) * rs * 2.5, s = sc();
        const p = [q.p[0] + n[0] * off + q.u[0] * slide, q.p[1] + n[1] * off + q.u[1] * slide];
        if (fits(p, R(sh, s))) put(p, sh, s, natural());
      }
    }));
  }
  return out.map(({r, ...it}) => it);
}

// ------------------------------------------------------------------ a parking lot's plan
// The same layout as the parking lot object the server makes (app/site_assets.py parking_plan):
// rows of bays along the long side, back to back across drive aisles, planted islands at the row
// ends and every ten bays. Rectangles [x0, x1, z0, z1] in the lot's own axes (metres, centred),
// for drawing it on the map.
export function parkingPlan(width, depth) {
  const STALL_W = 2.5, STALL_D = 5.0, AISLE = 6.0, KERB = 0.3, EVERY = 10, ISL = 2.0;
  const alongX = width >= depth, L = alongX ? width : depth, S = alongX ? depth : width;
  const innerL = L - 2 * KERB, innerS = S - 2 * KERB, bands = [];
  let s = 0, done = false;
  while (!done) for (const kind of ['bay', 'aisle', 'bay']) {
    const need = kind === 'bay' ? STALL_D : AISLE;
    if (s + need > innerS + 1e-6) { done = true; break; }
    bands.push([kind, s, s + need]); s += need;
  }
  while (bands.length && bands.at(-1)[0] === 'bay' && (bands.length < 2 || bands.at(-2)[0] !== 'aisle')) bands.pop();
  const plan = {aisles: [], lines: [], islands: [], bays: 0};
  if (!bands.some(b => b[0] === 'aisle')) { plan.aisles.push([-innerL / 2, innerL / 2, -innerS / 2, -innerS / 2 + Math.min(innerS, AISLE)]); return finish(plan); }
  const used = bands.at(-1)[2], off = -innerS / 2 + (innerS - used) / 2;
  for (let [kind, a, b] of bands) {
    a += off; b += off;
    if (kind === 'aisle') { plan.aisles.push([-innerL / 2, innerL / 2, a, b]); continue; }
    let n = Math.max(0, Math.floor((innerL - 2 * ISL) / STALL_W)), groups = n ? Math.max(1, Math.ceil(n / EVERY)) : 0;
    while (groups > 1 && n * STALL_W + (groups + 1) * ISL > innerL + 1e-6) { n--; groups = Math.max(1, Math.ceil(n / EVERY)); }
    const total = n ? n * STALL_W + (groups + 1) * ISL : 0;
    let x = -total / 2, count = 0;
    for (let g = 0; g < groups; g++) {
      plan.islands.push([x, x + ISL, a, b]); x += ISL;
      const k = Math.min(EVERY, n - count);
      for (let j = 0; j <= k; j++) plan.lines.push([x + j * STALL_W - 0.06, x + j * STALL_W + 0.06, a + 0.25, b - 0.25]);
      x += k * STALL_W; count += k;
    }
    if (n) plan.islands.push([x, x + ISL, a, b]);
    plan.bays += n;
  }
  return finish(plan);
  // in the object's axes: rows along x when the lot is wider than deep, along z otherwise
  function finish(p) {
    const sw = r => alongX ? r : [r[2], r[3], r[0], r[1]];
    return {bays: p.bays, aisles: p.aisles.map(sw), lines: p.lines.map(sw), islands: p.islands.map(sw)};
  }
}
