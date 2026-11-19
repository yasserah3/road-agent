// Material slots and their islands, seen from above, for scattering plants on an imported scene.
// A slot is one material of the scene. Its islands: the separate patches its upward-facing
// surfaces cover on the scene's plan (the Generate tab's map: X right, Z down, mpp metres a
// pixel), found by drawing those triangles into the plan and labelling the connected patches.
// Scattering fills chosen islands with copies at least `spacing` apart (dart throwing on a
// grid), each with a random turn and scale; the 3D tab then sets each copy on the surface.
// Pure functions of three objects and arrays: no page state (tests/scene-islands.test.mjs).

// The scene's material slots: every material used by an upward-facing triangle.
export function surfaceSlots(THREE, root, skip = () => false) {
  const slots = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  eachTriangle(THREE, root, skip, (material, mesh, p0, p1, p2) => {
    let s = slots.get(material.uuid);
    if (!s) slots.set(material.uuid, s = {key: material.uuid, name: material.name || 'Material', triangles: 0, area: 0, meshes: new Set(), objects: new Set()});
    n.subVectors(p1, p0).cross(b.subVectors(p2, p0));
    const area = n.length() / 2;
    if (area > 0 && Math.abs(n.y) / (2 * area) > 0.2) { s.triangles++; s.area += Math.abs(n.y) / 2; if (!s.meshes.has(mesh)) { s.meshes.add(mesh); s.objects.add(ownerName(mesh)); } }
  }, a, b, c);
  return [...slots.values()].filter(s => s.triangles).map(s => ({key: s.key, name: s.name, objects: [...s.objects].filter(Boolean), triangles: s.triangles, area_m2: Math.round(s.area), meshes: s.meshes.size}))
    .sort((x, y) => y.area_m2 - x.area_m2);
}

// The object a mesh belongs to: its nearest ancestor with a scene identity, else its own name.
function ownerName(mesh) { for (let n = mesh; n; n = n.parent) if (n.userData?.road_object?.name) return n.userData.road_object.name; return mesh.name || ''; }

// Every world-space triangle of the meshes under root, with its material (groups and arrays too).
function eachTriangle(THREE, root, skip, visit) {
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3();
  root.updateWorldMatrix(true, true);
  const walk = node => {
    if (!node.visible || skip(node)) return;
    if (node.isMesh && !node.isInstancedMesh && node.geometry?.attributes?.position) {
      const g = node.geometry, pos = g.attributes.position, index = g.index, count = index ? index.count : pos.count;
      const groups = Array.isArray(node.material) && g.groups.length ? g.groups : [{start: 0, count, materialIndex: 0}];
      for (const group of groups) {
        const material = Array.isArray(node.material) ? node.material[group.materialIndex] : node.material;
        if (!material) continue;
        const end = Math.min(count, group.start + group.count);
        for (let i = group.start; i + 2 < end + 0; i += 3) {
          const i0 = index ? index.getX(i) : i, i1 = index ? index.getX(i + 1) : i + 1, i2 = index ? index.getX(i + 2) : i + 2;
          p0.fromBufferAttribute(pos, i0).applyMatrix4(node.matrixWorld);
          p1.fromBufferAttribute(pos, i1).applyMatrix4(node.matrixWorld);
          p2.fromBufferAttribute(pos, i2).applyMatrix4(node.matrixWorld);
          visit(material, node, p0, p1, p2);
        }
      }
    }
    for (const child of node.children) walk(child);
  };
  walk(root);
}

// The islands of one slot on the plan: labels (0 none, else island id) and each island's size.
export function slotIslands(THREE, root, key, frame, {skip = () => false, minPixels = 12} = {}) {
  const {width: W, height: H, x0, z0, mpp} = frame, mask = new Uint8Array(W * H), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  eachTriangle(THREE, root, skip, (material, mesh, p0, p1, p2) => {
    if (material.uuid !== key) return;
    e1.subVectors(p1, p0); e2.subVectors(p2, p0);
    const ny = e1.z * e2.x - e1.x * e2.z, len = e1.clone().cross(e2).length();
    if (!(len > 0) || Math.abs(ny) / len <= 0.2) return;      // walls and steep faces: not something to plant on
    fill(mask, W, H, [(p0.x - x0) / mpp, (p0.z - z0) / mpp], [(p1.x - x0) / mpp, (p1.z - z0) / mpp], [(p2.x - x0) / mpp, (p2.z - z0) / mpp]);
  });
  return label(mask, W, H, minPixels, mpp);
}

// A triangle drawn into the mask: pixels whose centre is inside (and thin ones, at least their corners).
export function fill(mask, W, H, a, b, c) {
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), maxX = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), maxY = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  if (minX > maxX || minY > maxY) return;
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (area === 0) return;
  const s = Math.sign(area);
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) * s;
      const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) * s;
      const w2 = ((a[0] - px) * (b[1] - py) - (a[1] - py) * (b[0] - px)) * s;
      if (w0 >= 0 && w1 >= 0 && w2 >= 0) mask[y * W + x] = 1;
    }
  }
  for (const p of [a, b, c]) { const x = Math.floor(p[0]), y = Math.floor(p[1]); if (x >= 0 && y >= 0 && x < W && y < H) mask[y * W + x] = 1; }
}

// Connected patches (4-neighbours) of a mask, the smallest dropped; ids by size, largest first.
export function label(mask, W, H, minPixels = 12, mpp = 1) {
  const labels = new Int32Array(W * H), stack = new Int32Array(W * H), found = [];
  let next = 0;
  for (let start = 0; start < W * H; start++) {
    if (!mask[start] || labels[start]) continue;
    next++;
    let top = 0, n = 0, sx = 0, sy = 0, x0 = W, y0 = H, x1 = 0, y1 = 0;
    stack[top++] = start; labels[start] = next;
    while (top) {
      const i = stack[--top], x = i % W, y = (i - x) / W;
      n++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && mask[i - 1] && !labels[i - 1]) { labels[i - 1] = next; stack[top++] = i - 1; }
      if (x < W - 1 && mask[i + 1] && !labels[i + 1]) { labels[i + 1] = next; stack[top++] = i + 1; }
      if (y > 0 && mask[i - W] && !labels[i - W]) { labels[i - W] = next; stack[top++] = i - W; }
      if (y < H - 1 && mask[i + W] && !labels[i + W]) { labels[i + W] = next; stack[top++] = i + W; }
    }
    found.push({raw: next, pixels: n, cx: sx / n, cy: sy / n, box: [x0, y0, x1, y1]});
  }
  // keep the islands big enough, numbered 1, 2, ... from the largest
  const kept = found.filter(f => f.pixels >= minPixels).sort((a, b) => b.pixels - a.pixels), renumber = new Int32Array(next + 1);
  kept.forEach((f, i) => { renumber[f.raw] = i + 1; });
  for (let i = 0; i < labels.length; i++) labels[i] = renumber[labels[i]];
  return {width: W, height: H, labels,
          islands: kept.map((f, i) => ({id: i + 1, pixels: f.pixels, area_m2: Math.round(f.pixels * mpp * mpp * 10) / 10, cx: f.cx, cy: f.cy, box: f.box}))};
}

// Copies inside the chosen islands, at least `spacing` pixels apart: [{id, x, y, island}].
export function scatter(islands, chosen, {spacing, seed = 1, max = 20000, attempts = 30}) {
  const {labels, width: W} = islands, pick = new Set(chosen), r = Math.max(0.5, spacing), cell = r / Math.SQRT2;
  const list = islands.islands.filter(i => pick.has(i.id));
  if (!list.length) return [];
  let s = (seed >>> 0) || 1;
  const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const grid = new Map(), out = [], count = new Map();
  const key = (gx, gy) => gx * 73856093 ^ gy * 19349663;
  const near = (x, y) => {
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) {
      const bucket = grid.get(key(gx + dx, gy + dy));
      if (bucket) for (const q of bucket) if ((q[0] - x) ** 2 + (q[1] - y) ** 2 < r * r) return true;
    }
    return false;
  };
  // each island gets darts in proportion to its size, so small ones are filled too
  for (const island of list) {
    const [x0, y0, x1, y1] = island.box, darts = Math.ceil(island.pixels / (r * r) * attempts) + attempts;
    for (let k = 0; k < darts && out.length < max; k++) {
      const x = x0 + rnd() * (x1 - x0 + 1), y = y0 + rnd() * (y1 - y0 + 1), i = Math.floor(y) * W + Math.floor(x);
      if (labels[i] !== island.id || near(x, y)) continue;
      const n = (count.get(island.id) || 0) + 1; count.set(island.id, n);
      const point = [x, y], g = key(Math.floor(x / cell), Math.floor(y / cell));
      if (!grid.has(g)) grid.set(g, []);
      grid.get(g).push(point);
      out.push({id: island.id + '-' + n, x, y, island: island.id});
    }
  }
  return out;
}
