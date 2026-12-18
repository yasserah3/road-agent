// Finds the roads of an imported scene for the traffic: objects named road or street (or asphalt,
// highway, carriageway), and the Layout objects in the Street group. Their upward faces are drawn
// from above into a grid, thinned to their middle lines, and each piece between two junctions or
// ends becomes a street {id, pts, width_m, lanes} for traffic.js (width from the distance to the
// road's edge; lanes each way from the width). Self-contained: THREE is passed in.

const ROAD_NAME = /road|street|asphalt|highway|carriageway|motorway/i;
// Things named after the street that are not the driving surface.
// ("street" holds "tree", "design" "sign" and "trail" "rail": those are not left out.)
const NOT_ROAD = /lamp|light|(?<!de)sign|pole|side_?walk|pavement|footpath|kerb|curb|marking|stripe|zebra|crossing|(^|[^a-z])cars?([^a-z]|$)|vehicle|(?<!s)tree|plant|bench|furniture|(?<!t)rail|barrier|fence|island|median|parking|grass/i;
const GROUND = /ground|terrain|site|landscape|grass|land\b|plot/i;
const SKIP_ROLES = new Set(['building', 'foliage', 'interior', 'character']);

// The road meshes of a scene, with why each counts.
export function roadMeshes(THREE, world) {
  const out = [];
  world?.updateMatrixWorld?.(true);
  world?.traverse(n => {
    if (!n.isMesh || n.isInstancedMesh || !n.geometry?.attributes?.position) return;
    // inner: the mesh and the nodes above it inside its scene layer; outer: the layer's own names
    let inner = '', outer = '', layer = null, hidden = false;
    for (let p = n; p && p !== world.parent; p = p.parent) {
      if (p.visible === false) hidden = true;
      if (p.userData?.rtaOverlay || p.userData?.rta_runtime || p.userData?.trafficRoot) return;
      if (!layer && p.userData?.road_object) { layer = p.userData.road_object; outer = (p.name || '') + ' ' + (layer.name || ''); }
      else if (!layer) inner += ' ' + (p.name || '');
    }
    if (hidden) return;
    const role = String(layer?.scene_role || '').toLowerCase(), group = String(layer?.object_group || '').toLowerCase();
    if (SKIP_ROLES.has(role) || NOT_ROAD.test(inner)) return;
    const named = ROAD_NAME.test(inner) || (ROAD_NAME.test(outer) && !NOT_ROAD.test(outer));
    const grouped = (role === 'layout' || role === 'street') && group === 'street' && !GROUND.test(outer + inner);
    if (named || grouped) out.push({mesh: n, why: named ? 'name' : 'street group'});
  });
  return out;
}

export function findRoads(THREE, world, {cell = 0.5, maxCells = 2400, debug = null} = {}) {
  const t0 = performance.now(), meshes = roadMeshes(THREE, world);
  if (!meshes.length) return {streets: [], meshes: 0, ms: 0, reason: 'no objects named road or street, and no Layout objects in the Street group'};
  // 1. The upward faces from above.
  const box = new THREE.Box3();
  for (const {mesh} of meshes) box.expandByObject(mesh);
  const size = box.getSize(new THREE.Vector3()), cs = Math.max(cell, Math.max(size.x, size.z) / maxCells);
  const x0 = box.min.x - 2 * cs, z0 = box.min.z - 2 * cs, W = Math.ceil(size.x / cs) + 5, H = Math.ceil(size.z / cs) + 5;
  const road = new Uint8Array(W * H), height = new Float32Array(W * H).fill(-Infinity);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  let tris = 0;
  for (const {mesh} of meshes) {
    const pos = mesh.geometry.attributes.position, idx = mesh.geometry.index, m = mesh.matrixWorld, n = idx ? idx.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      const ia = idx ? idx.getX(i) : i, ib = idx ? idx.getX(i + 1) : i + 1, ic = idx ? idx.getX(i + 2) : i + 2;
      a.fromBufferAttribute(pos, ia).applyMatrix4(m); b.fromBufferAttribute(pos, ib).applyMatrix4(m); c.fromBufferAttribute(pos, ic).applyMatrix4(m);
      e1.subVectors(b, a); e2.subVectors(c, a); const nrm = e1.cross(e2), len = nrm.length();
      if (len < 1e-9 || Math.abs(nrm.y) / len < .6) continue;   // walls and kerb sides
      tris++;
      const minX = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - x0) / cs)), maxX = Math.min(W - 1, Math.floor((Math.max(a.x, b.x, c.x) - x0) / cs));
      const minZ = Math.max(0, Math.floor((Math.min(a.z, b.z, c.z) - z0) / cs)), maxZ = Math.min(H - 1, Math.floor((Math.max(a.z, b.z, c.z) - z0) / cs));
      const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
      if (Math.abs(d) < 1e-12) continue;
      for (let gz = minZ; gz <= maxZ; gz++) for (let gx = minX; gx <= maxX; gx++) {
        const px = x0 + (gx + .5) * cs, pz = z0 + (gz + .5) * cs;
        const l1 = ((b.z - c.z) * (px - c.x) + (c.x - b.x) * (pz - c.z)) / d, l2 = ((c.z - a.z) * (px - c.x) + (a.x - c.x) * (pz - c.z)) / d, l3 = 1 - l1 - l2;
        if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
        const k = gz * W + gx, y = l1 * a.y + l2 * b.y + l3 * c.y;
        road[k] = 1; if (y > height[k]) height[k] = y;
      }
    }
  }
  // 2. Close small cracks between pieces (two cells), then the distance to the road's edge.
  const grow = (src, r, want) => { let cur = src; for (let s = 0; s < r; s++) { const next = cur.slice(); for (let z = 1; z < H - 1; z++) for (let x = 1; x < W - 1; x++) { const k = z * W + x; if (cur[k] === want) continue; if (cur[k - 1] === want || cur[k + 1] === want || cur[k - W] === want || cur[k + W] === want) next[k] = want; } cur = next; } return cur; };
  const closed = grow(grow(road, 2, 1), 2, 0);
  for (let k = 0; k < closed.length; k++) if (closed[k] && !Number.isFinite(height[k])) {
    // a filled crack takes the height next to it
    const x = k % W, z = (k / W) | 0; let best = -Infinity;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) { const xx = x + dx, zz = z + dz; if (xx >= 0 && zz >= 0 && xx < W && zz < H) best = Math.max(best, height[zz * W + xx]); }
    height[k] = Number.isFinite(best) ? best : box.min.y;
  }
  const dist = new Float32Array(W * H);
  for (let k = 0; k < dist.length; k++) dist[k] = closed[k] ? 1e9 : 0;
  const D = Math.SQRT2;
  for (let z = 1; z < H - 1; z++) for (let x = 1; x < W - 1; x++) { const k = z * W + x; if (!dist[k]) continue; dist[k] = Math.min(dist[k], dist[k - 1] + 1, dist[k - W] + 1, dist[k - W - 1] + D, dist[k - W + 1] + D); }
  for (let z = H - 2; z > 0; z--) for (let x = W - 2; x > 0; x--) { const k = z * W + x; if (!dist[k]) continue; dist[k] = Math.min(dist[k], dist[k + 1] + 1, dist[k + W] + 1, dist[k + W + 1] + D, dist[k + W - 1] + D); }
  // 3. Thin to the middle lines (Guo-Hall), looking only at cells on the edge of what is left.
  const N8 = [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1], WALK = [-W, 1, W, -1, -W - 1, -W + 1, W - 1, W + 1];
  const sk = closed.slice(), live = [];
  for (let k = 0; k < sk.length; k++) if (sk[k]) live.push(k);
  const p = new Uint8Array(8), mark = new Uint8Array(W * H);
  let cand = live.filter(k => N8.some(o => !sk[k + o]));
  for (let pass = 0, quiet = 0; cand.length && pass < 2000 && quiet < 2; pass++) {
    const del = [];
    for (const k of cand) {
      if (!sk[k]) continue;
      p[0] = sk[k - W]; p[1] = sk[k - W + 1]; p[2] = sk[k + 1]; p[3] = sk[k + W + 1]; p[4] = sk[k + W]; p[5] = sk[k + W - 1]; p[6] = sk[k - 1]; p[7] = sk[k - W - 1];
      // Guo-Hall (keeps two-cell-wide diagonal lines, which Zhang-Suen can wipe out)
      const [p2, p3, p4, p5, p6, p7, p8, p9] = p;
      const C = (!p2 && (p3 || p4)) + (!p4 && (p5 || p6)) + (!p6 && (p7 || p8)) + (!p8 && (p9 || p2));
      const N1 = (p9 || p2) + (p3 || p4) + (p5 || p6) + (p7 || p8), N2 = (p2 || p3) + (p4 || p5) + (p6 || p7) + (p8 || p9), Nn = Math.min(N1, N2);
      const m = pass % 2 === 0 ? ((p6 || p7 || !p9) && p8) : ((p2 || p3 || !p5) && p4);
      if (C !== 1 || Nn < 2 || Nn > 3 || m) continue;
      del.push(k);
    }
    for (const k of del) sk[k] = 0;
    quiet = del.length ? 0 : quiet + 1;
    // next: the cells still there, and those next to what went
    const next = [];
    for (const k of cand) if (sk[k] && !mark[k]) { mark[k] = 1; next.push(k); }
    for (const k of del) for (const o of N8) { const r = k + o; if (sk[r] && !mark[r]) { mark[r] = 1; next.push(r); } }
    for (const k of next) mark[k] = 0;
    cand = next;
  }
  // 4. The lines as a graph: nodes where they meet or end, edges between them.
  // A cell with one neighbour is a road's end, with two a line, with more a junction (neighbouring
  // junction cells are one node; the walk goes to side neighbours before corner ones, so a stair
  // step in a diagonal line is walked through, not taken for a junction).
  let on = []; for (const k of live) if (sk[k]) on.push(k);
  if (debug) Object.assign(debug, {W, H, road, closed, sk: sk.slice()});
  const deg = new Map(on.map(k => [k, N8.filter(o => sk[k + o]).length]));
  const nodeOf = new Map(); let nodes = [];
  for (const k of on) if (deg.get(k) !== 2 && !nodeOf.has(k)) {
    // neighbouring junction cells are one node
    const id = nodes.length, cells = [k], todo = [k]; nodeOf.set(k, id);
    while (todo.length) { const q = todo.pop(); for (const o of N8) { const r = q + o; if (sk[r] && deg.get(r) !== 2 && !nodeOf.has(r)) { nodeOf.set(r, id); cells.push(r); todo.push(r); } } }
    nodes.push({cells});
  }
  const seen = new Set(), edges = [];
  const walk = (from, start) => {
    const path = [start]; let prev = from, cur = start;
    while (!nodeOf.has(cur)) {
      seen.add(cur);
      const next = WALK.map(o => cur + o).find(r => sk[r] && r !== prev && (nodeOf.has(r) ? r !== from || path.length > 2 : !seen.has(r)));
      if (next == null) return {cells: path, end: null};
      prev = cur; cur = next; path.push(cur);
    }
    return {cells: path, end: nodeOf.get(cur)};
  };
  nodes.forEach((nd, id) => { for (const k of nd.cells) for (const o of N8) { const r = k + o; if (!sk[r] || nodeOf.has(r) || seen.has(r)) continue; const w = walk(k, r); edges.push({a: id, b: w.end ?? id, cells: w.cells}); } });
  // rings with no junction
  for (const k of on) if (!seen.has(k) && !nodeOf.has(k)) { const id = nodes.length; nodes.push({cells: [k]}); nodeOf.set(k, id); for (const o of N8) { const r = k + o; if (sk[r] && !seen.has(r) && !nodeOf.has(r)) { const w = walk(k, r); edges.push({a: id, b: w.end ?? id, cells: w.cells}); break; } } }
  const P = k => [x0 + (k % W + .5) * cs, z0 + ((k / W | 0) + .5) * cs];
  for (const nd of nodes) { const ps = nd.cells.map(P); nd.p = [ps.reduce((s, p) => s + p[0], 0) / ps.length, ps.reduce((s, p) => s + p[1], 0) / ps.length]; nd.r = Math.max(...nd.cells.map(k => dist[k])) * cs; nd.k = nd.cells[0]; }
  const widthOf = e => { const d = e.cells.map(k => dist[k]).sort((x, y) => x - y); return d.length ? 2 * d[d.length >> 1] * cs : 0; };
  const lengthOf = e => e.cells.length * cs * 1.1;
  // 5. Tidy: drop spurs (short dead ends from a road's corners), join two junctions closer than
  //    the road is wide into one, and run on through points where only two edges meet.
  for (let round = 0; round < 6; round++) {
    const count = new Map(); for (const e of edges) { count.set(e.a, (count.get(e.a) || 0) + 1); count.set(e.b, (count.get(e.b) || 0) + 1); }
    let did = false;
    for (let i = edges.length - 1; i >= 0; i--) {
      const e = edges[i], w = widthOf(e), endA = count.get(e.a) === 1, endB = count.get(e.b) === 1;
      if ((endA !== endB) && lengthOf(e) < Math.max(3, nodes[endA ? e.b : e.a].r * 1.6)) { edges.splice(i, 1); did = true; continue; }
      if (!endA && !endB && e.a !== e.b && lengthOf(e) < Math.max(4, (nodes[e.a].r + nodes[e.b].r) * 1.1, w * .8)) {
        // one junction: b's edges move to a
        const A = nodes[e.a], B = nodes[e.b]; A.p = [(A.p[0] + B.p[0]) / 2, (A.p[1] + B.p[1]) / 2]; A.r = Math.max(A.r, B.r);
        edges.splice(i, 1); for (const f of edges) { if (f.a === e.b) f.a = e.a; if (f.b === e.b) f.b = e.a; } did = true;
      }
    }
    const cnt = new Map(); for (const e of edges) { cnt.set(e.a, (cnt.get(e.a) || 0) + 1); cnt.set(e.b, (cnt.get(e.b) || 0) + 1); }
    for (const [id, n] of cnt) {
      if (n !== 2) continue;
      const two = edges.filter(e => e.a === id || e.b === id);
      if (two.length !== 2 || two[0] === two[1] || (two[0].a === two[0].b)) continue;
      const [f, g] = two, fc = f.b === id ? f.cells : [...f.cells].reverse(), gc = g.a === id ? g.cells : [...g.cells].reverse();
      const merged = {a: f.b === id ? f.a : f.b, b: g.a === id ? g.b : g.a, cells: [...fc, nodes[id].k, ...gc]};
      edges.splice(edges.indexOf(f), 1); edges.splice(edges.indexOf(g), 1); edges.push(merged); did = true; break;
    }
    if (!did) break;
  }
  // 6. Streets: smooth, simplify, points every 2 m, ends on the junction's middle.
  const streets = [];
  const yAt = (x, z) => { const gx = Math.floor((x - x0) / cs), gz = Math.floor((z - z0) / cs); let best = -Infinity; for (let r = 0; r < 4 && !Number.isFinite(best); r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const xx = gx + dx, zz = gz + dz; if (xx >= 0 && zz >= 0 && xx < W && zz < H) best = Math.max(best, height[zz * W + xx]); } return Number.isFinite(best) ? best : box.min.y; };
  for (const e of edges) {
    const w = widthOf(e), len = lengthOf(e);
    if (w < 3 || w > 40 || len < Math.max(6, w * .8)) continue;
    let pts = [nodes[e.a].p, ...e.cells.map(P), nodes[e.b].p];
    if (e.a === e.b && pts.length < 8) continue;
    pts = pts.map((p, i) => { let sx = 0, sz = 0, n = 0; for (let j = Math.max(0, i - 3); j <= Math.min(pts.length - 1, i + 3); j++) { sx += pts[j][0]; sz += pts[j][1]; n++; } return i === 0 || i === pts.length - 1 ? p : [sx / n, sz / n]; });
    pts = simplify(pts, Math.max(.4, cs));
    const out = []; for (let i = 0; i < pts.length - 1; i++) { const [p, q] = [pts[i], pts[i + 1]], d = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(d / 2)); for (let s = 0; s < n; s++) out.push([p[0] + (q[0] - p[0]) * s / n, p[1] + (q[1] - p[1]) * s / n]); }
    out.push(pts.at(-1));
    const each = w >= 22 ? 4 : w >= 16 ? 3 : w >= 11 ? 2 : 1;
    streets.push({id: 'found' + streets.length, pts: out.map(([x, z]) => [Math.round(x * 100) / 100, Math.round((yAt(x, z) + .02) * 100) / 100, Math.round(z * 100) / 100]), width_m: Math.round(w * 2) / 2, lanes: [each, each], found: true});
  }
  return {streets, meshes: meshes.length, triangles: tris, cell: cs, ms: Math.round(performance.now() - t0), reason: streets.length ? '' : 'the road objects make no road shape long enough (at least 6 m long and 3–40 m wide)'};
}

function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop(), [ax, az] = pts[i], [bx, bz] = pts[j], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1;
    let far = -1, best = tol;
    for (let k = i + 1; k < j; k++) { const d = Math.abs((pts[k][0] - ax) * dz - (pts[k][1] - az) * dx) / L; if (d > best) { best = d; far = k; } }
    if (far > 0) { keep[far] = 1; stack.push([i, far], [far, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}
