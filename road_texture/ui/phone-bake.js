// Bake for mobile: the sky's light (with the soft darkening in corners, under eaves and under trees,
// and the light bounced off nearby surfaces) worked out once on this computer and stored in light
// maps. None of it depends on where the sun is, so the sun stays live on the phone: it can be
// turned and moved, and its shadows come from one shadow map drawn only when the sun changes.
// Only the phone file uses it; the live scene and the desktop export are not changed.
//
//  1. Layout: each mesh's triangles are grouped into nearly flat pieces ("charts"), each laid flat
//     and packed into a block; every copy of a mesh gets its own block, and the blocks are packed
//     into 1024 px pages. The meshes get a second set of UVs (uv1) for this.
//  2. Bake: per page, the position and normal of every texel are drawn into a G-buffer, and a
//     shader traces rays through a BVH of the whole scene (plants included): rays to the sky for
//     its light and occlusion, and one bounce off the surfaces they hit. Samples are added up over
//     many passes. (withSun also bakes the sun's light and shadow, for a fixed-sun bake.)
//  3. Finish: empty texels round each chart are filled from their neighbours (so filtering never
//     reads black), a light blur removes noise, and the pages are written as sRGB PNG.
import {MeshoptSimplifier} from './vendor/meshoptimizer/meshopt_simplifier.js';
import {simplifiedForPhone} from './web-mobile-lite.js';
import {decodeInstances, STRIDE} from './foliage-field.js';

export const PAGE = 1024, PAD = 1;   // light maps use no mipmaps: one texel of gap, filled after the bake
// light map size: pages of 1024 x 1024 (4 MB each on the phone)
export const BUDGETS = {small: 4, medium: 8, large: 16};
// the desktop file: full-detail meshes (not simplified) and more pages, so shadows are sharper
export const DESKTOP_BUDGETS = {medium: 16, large: 32, huge: 64};

// ------------------------------------------------------------------ what is baked
// Receivers: ordinary opaque meshes with standard materials. Plants (instanced), transparent
// glass and water keep live light; every opaque mesh and every plant still casts shadows.
const standard = m => m && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial);
export function isReceiver(mesh) {
  if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || !mesh.geometry?.attributes?.position) return false;
  const materials = [].concat(mesh.material || []);
  if (!materials.length || !materials.every(standard)) return false;
  if (materials.some(m => m.transparent || m.userData?.water_surface || m.alphaTest > 0)) return false;
  if (Object.keys(mesh.geometry.morphAttributes || {}).length) return false;
  const n = mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count;
  return n >= 3;
}
function visibleInTree(o) { for (let n = o; n; n = n.parent) if (!n.visible) return false; return true; }
function inPlant(o) { for (let n = o; n; n = n.parent) if (n.userData?.rta_foliage || n.userData?.rta_runtime) return true; return false; }
export function bakeTargets(roots) {
  const receivers = [], occluders = [], plants = [];
  for (const root of roots) {
    if (!root) continue;
    root.updateMatrixWorld(true);
    root.traverse(o => {
      if (o.userData?.rta_foliage && !o.userData.rta_runtime) { plants.push(o); return; }
      if (!o.isMesh || inPlant(o) || !visibleInTree(o)) return;
      if (isReceiver(o)) receivers.push(o);
      if (!o.isInstancedMesh && !o.isSkinnedMesh && ![].concat(o.material || []).some(m => m?.transparent)) occluders.push(o);
    });
  }
  return {receivers, occluders, plants};
}

// ------------------------------------------------------------------ 1. layout
function scaleOf(mesh) { const e = mesh.matrixWorld.elements; return [Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10])]; }

// Charts of a geometry, independent of texel density: for each triangle its chart, and for each
// chart its vertices laid flat (metres, the mesh's scale applied).
export function chartGeometry(geometry, scale = [1, 1, 1], {angle = 0.72} = {}) {
  // typed arrays throughout: a city mesh of millions of triangles must not cost gigabytes
  const pa = geometry.attributes.position, n = pa.count;
  const index = geometry.index ? geometry.index.array.subarray(0, geometry.index.count) : null;
  const corners = index ? index.length : n, T = corners / 3;
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { P[i * 3] = pa.getX(i) * scale[0]; P[i * 3 + 1] = pa.getY(i) * scale[1]; P[i * 3 + 2] = pa.getZ(i) * scale[2]; }
  const vi = k => index ? index[k] : k;
  // vertices at the same place share edges (glTF meshes split them at UV and normal seams)
  let size = 1; while (size < n * 2) size <<= 1;
  let table = new Int32Array(size).fill(-1);
  const weld = new Int32Array(n), qx = i => Math.round(P[i * 3] * 1e4), qy = i => Math.round(P[i * 3 + 1] * 1e4), qz = i => Math.round(P[i * 3 + 2] * 1e4);
  for (let i = 0; i < n; i++) {
    const a = qx(i), b = qy(i), c = qz(i); let slot = ((Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 0) & (size - 1);
    for (;;) { const j = table[slot]; if (j < 0) { table[slot] = i; weld[i] = i; break; } if (qx(j) === a && qy(j) === b && qz(j) === c) { weld[i] = weld[j]; break; } slot = (slot + 1) & (size - 1); }
  }
  table = null;
  // triangle normals and areas
  const N = new Float32Array(T * 3), A = new Float32Array(T);
  for (let t = 0; t < T; t++) {
    const a = vi(t * 3) * 3, b = vi(t * 3 + 1) * 3, c = vi(t * 3 + 2) * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz);
    A[t] = l / 2; if (l > 0) { N[t * 3] = nx / l; N[t * 3 + 1] = ny / l; N[t * 3 + 2] = nz / l; }
  }
  // neighbours across shared edges: an open-addressed table of triangle edges
  const adj = new Int32Array(T * 3).fill(-1);
  { let es = 1; while (es < T * 6) es <<= 1;
    const slots = new Int32Array(es).fill(-1), ends = e => { const t = (e / 3) | 0, k = e - t * 3, a = weld[vi(t * 3 + k)], b = weld[vi(t * 3 + (k + 1) % 3)]; return a < b ? [a, b] : [b, a]; };
    for (let e = 0; e < T * 3; e++) {
      const [a, b] = ends(e); if (a === b) continue;
      let slot = ((Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) >>> 0) & (es - 1);
      for (;;) {
        const f = slots[slot];
        if (f === -1) { slots[slot] = e; break; }
        if (f >= 0) { const [c, d] = ends(f); if (c === a && d === b) { adj[e] = (f / 3) | 0; adj[f] = (e / 3) | 0; slots[slot] = -2 - f; break; } }
        else { const g = -2 - f, [c, d] = ends(g); if (c === a && d === b) break; }   // a third triangle on this edge: not joined
        slot = (slot + 1) & (es - 1);
      }
    }
  }
  // charts: grown from a seed across edges while the surface stays within the angle of the seed
  const chartOf = new Int32Array(T).fill(-1), stack = new Int32Array(T), seeds = [];
  for (let s0 = 0; s0 < T; s0++) {
    if (chartOf[s0] >= 0) continue;
    const c = seeds.length, sx = N[s0 * 3], sy = N[s0 * 3 + 1], sz = N[s0 * 3 + 2];
    seeds.push(s0); chartOf[s0] = c; let top = 0; stack[top++] = s0;
    while (top) {
      const t = stack[--top]; if (!A[t]) continue;
      for (let e = 0; e < 3; e++) { const u = adj[t * 3 + e]; if (u < 0 || chartOf[u] >= 0 || !A[u]) continue;
        if (N[u * 3] * sx + N[u * 3 + 1] * sy + N[u * 3 + 2] * sz < angle) continue; chartOf[u] = c; stack[top++] = u; }
    }
  }
  const C = seeds.length;
  // triangles grouped by chart (counting sort)
  const start = new Uint32Array(C + 1); for (let t = 0; t < T; t++) start[chartOf[t] + 1]++;
  for (let c = 0; c < C; c++) start[c + 1] += start[c];
  const order = new Uint32Array(T), fill = start.slice(0, C); for (let t = 0; t < T; t++) order[fill[chartOf[t]]++] = t;
  // each chart laid flat: its own copy of every vertex it uses (vertices on chart edges split)
  const stamp = new Int32Array(n).fill(-1), local = new Int32Array(n);
  let orig = new Uint32Array(Math.min(corners, n * 4) + 16), flat = new Float32Array(orig.length * 2), m = 0;
  const grow = () => { const o = new Uint32Array(orig.length * 2); o.set(orig); orig = o; const f = new Float32Array(o.length * 2); f.set(flat); flat = f; };
  const newIndex = new Uint32Array(corners), charts = new Array(C);
  for (let c = 0; c < C; c++) {
    const s0 = seeds[c]; let nx = N[s0 * 3], ny = N[s0 * 3 + 1], nz = N[s0 * 3 + 2]; if (!nx && !ny && !nz) ny = 1;
    let ux, uy, uz; if (Math.abs(ny) < 0.99) { ux = nz; uy = 0; uz = -nx; } else { ux = 1; uy = 0; uz = 0; }
    const l = Math.hypot(ux, uy, uz) || 1; ux /= l; uy /= l; uz /= l;
    const wx = ny * uz - nz * uy, wy = nz * ux - nx * uz, wz = nx * uy - ny * ux;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, cx = 0, cy = 0, cz = 0, area = 0;
    const first = m;
    for (let o = start[c]; o < start[c + 1]; o++) { const t = order[o]; area += A[t];
      for (let e = 0; e < 3; e++) {
        const k = t * 3 + e, v = vi(k);
        if (stamp[v] !== c) { stamp[v] = c; if (m >= orig.length) grow(); local[v] = m; orig[m] = v;
          const x = P[v * 3] * ux + P[v * 3 + 1] * uy + P[v * 3 + 2] * uz, y = P[v * 3] * wx + P[v * 3 + 1] * wy + P[v * 3 + 2] * wz;
          flat[m * 2] = x; flat[m * 2 + 1] = y; m++; cx += P[v * 3]; cy += P[v * 3 + 1]; cz += P[v * 3 + 2];
          if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
        newIndex[k] = local[v];
      } }
    const count = m - first;
    charts[c] = {first, count, min: [minX, minY], size: [maxX - minX, maxY - minY], area, center: [cx / count, cy / count, cz / count]};
  }
  let total = 0; for (let t = 0; t < T; t++) total += A[t];
  return {charts, orig: orig.slice(0, m), flat: flat.slice(0, m * 2), index: newIndex, groups: geometry.groups.map(g => ({...g})), area: total};
}

// Shelf packing, tallest first: [{w, h}] -> positions, and the width and height used.
export function shelfPack(items, width) {
  const order = items.map((it, i) => i).sort((a, b) => items[b].h - items[a].h || items[b].w - items[a].w);
  const at = new Array(items.length); let x = 0, y = 0, row = 0, used = 0;
  for (const i of order) {
    const {w, h} = items[i];
    if (x + w > width && x > 0) { y += row; x = 0; row = 0; }
    at[i] = [x, y]; x += w; row = Math.max(row, h); used = Math.max(used, x);
  }
  return {at, width: used, height: y + row};
}

// A chart layout packed at a density (texels per metre) into one block: each vertex's texel
// position in the block, and the block's size. Shrinks the density until the block fits a page.
export function packCharts(layout, density, limit = PAGE - 2) {
  for (let d = density, tries = 0; tries < 24; tries++) {
    // pieces under two texels (window frames, ledges) share one texel with tiny neighbours
    // within two texels of them: one light value each, which is all they can show
    const cell = 2 / d, cells = new Map(), owner = new Int32Array(layout.charts.length).fill(-1), items = [], groups = [];
    layout.charts.forEach((c, k) => {
      if (c.size[0] * d < 2 && c.size[1] * d < 2) {
        const key = c.center.map(v => Math.floor(v / cell)).join(',');
        let g = cells.get(key); if (g === undefined) { g = items.length; cells.set(key, g); items.push({w: 1 + PAD * 2, h: 1 + PAD * 2}); groups.push(null); }
        owner[k] = g;
      } else { owner[k] = items.length; items.push({w: Math.max(1, Math.ceil(c.size[0] * d)) + 1 + PAD * 2, h: Math.max(1, Math.ceil(c.size[1] * d)) + 1 + PAD * 2}); groups.push(k); }
    });
    const area = items.reduce((s, it) => s + it.w * it.h, 0), widest = items.reduce((m, it) => Math.max(m, it.w), 0);
    const packed = shelfPack(items, Math.max(widest, Math.ceil(Math.sqrt(area) * 1.08)));
    // too big for a page: straight to the density that fits (the gaps round charts do not shrink)
    if (packed.width > limit || packed.height > limit) { d *= Math.min(0.9, 0.97 * limit / Math.max(packed.width, packed.height)); continue; }
    const uv = new Float32Array(layout.orig.length * 2);
    layout.charts.forEach((c, k) => { const g = owner[k], [ox, oy] = packed.at[g];
      for (let i = c.first; i < c.first + c.count; i++) {
        if (groups[g] === null) { uv[i * 2] = ox + PAD + 0.5; uv[i * 2 + 1] = oy + PAD + 0.5; }
        else { uv[i * 2] = ox + PAD + 0.5 + (layout.flat[i * 2] - c.min[0]) * d; uv[i * 2 + 1] = oy + PAD + 0.5 + (layout.flat[i * 2 + 1] - c.min[1]) * d; }
      } });
    return {uv, width: packed.width, height: packed.height, density: d};
  }
  return null;
}

// The geometry the phone draws: the original attributes for the vertices the charts use, a light
// map UV set (uv1, 0 to 1 over the block) and the triangles in their original order.
export function bakedGeometry(THREE, geometry, layout, block) {
  const out = new THREE.BufferGeometry(); out.name = geometry.name;
  const m = layout.orig.length;
  for (const [name, a] of Object.entries(geometry.attributes)) {
    if (name === 'uv1') continue;
    const Type = (a.isInterleavedBufferAttribute ? a.data.array : a.array).constructor, arr = new Type(m * a.itemSize);
    for (let i = 0; i < m; i++) for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.getComponent(layout.orig[i], c);
    out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
  }
  const uv1 = new Float32Array(m * 2);
  for (let i = 0; i < m; i++) { uv1[i * 2] = block.uv[i * 2] / block.width; uv1[i * 2 + 1] = block.uv[i * 2 + 1] / block.height; }
  out.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  out.setIndex(new THREE.BufferAttribute(m > 65535 ? layout.index : Uint16Array.from(layout.index), 1));
  for (const g of layout.groups) out.addGroup(g.start, g.count, g.materialIndex);
  out.userData = {...geometry.userData, rta_phone_ready: true};
  // which mesh and which of its vertices it was made of: the export can then store copies of one
  // mesh at different sizes as that mesh once (web-export.js packWebMeshes shareBaked); not saved
  Object.defineProperty(out, 'rtaBakeSource', {value: {geometry, orig: layout.orig}, configurable: true});
  return out;
}

// A ground that reaches far past the scene (the land for kilometres round): flat and much larger
// than everything else. It gets a page of its own seen from above over the scene and a margin;
// past that the page's edge (open ground) carries on.
function worldBox(THREE, mesh) { if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox(); return mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld); }
export function groundRegions(THREE, receivers) {
  const boxes = receivers.map(m => worldBox(THREE, m)), flatBig = new Array(receivers.length).fill(false);
  const core = new THREE.Box3();
  boxes.forEach((b, i) => { const s = b.getSize(new THREE.Vector3()); if (!(s.y < 0.05 * Math.max(s.x, s.z) && s.x * s.z > 250000)) core.union(b); });
  if (core.isEmpty()) return {flatBig, box: null};
  const size = core.getSize(new THREE.Vector3()), margin = Math.max(20, 0.15 * Math.max(size.x, size.z));
  const box = core.clone().expandByVector(new THREE.Vector3(margin, 0, margin)), area = (box.max.x - box.min.x) * (box.max.z - box.min.z);
  boxes.forEach((b, i) => { const s = b.getSize(new THREE.Vector3()); flatBig[i] = s.y < 0.05 * Math.max(s.x, s.z) && s.x * s.z > 4 * area; });
  // a square over the scene, so texels are square
  const c = box.getCenter(new THREE.Vector3()), half = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2;
  return {flatBig, box: {minX: c.x - half, minZ: c.z - half, size: half * 2}};
}
function regionGeometry(THREE, mesh, region) {
  const g = mesh.geometry, pa = g.attributes.position, uv1 = new Float32Array(pa.count * 2), v = new THREE.Vector3();
  for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(mesh.matrixWorld); uv1[i * 2] = (v.x - region.minX) / region.size; uv1[i * 2 + 1] = 1 - (v.z - region.minZ) / region.size; }
  const out = new THREE.BufferGeometry(); out.name = g.name;
  for (const [name, a] of Object.entries(g.attributes)) if (name !== 'uv1') out.setAttribute(name, a);
  out.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2)); if (g.index) out.setIndex(g.index);
  for (const gr of g.groups) out.addGroup(gr.start, gr.count, gr.materialIndex);
  out.userData = {...g.userData, rta_phone_ready: true};
  return out;
}

// Every receiver laid out and placed on pages, within the page budget.
// A ground's light map: tiles x tiles pages joined into one texture (tiles 2: 2048 px, 4: 4096 px),
// so a street or plaza gets the soft shadow under each object. About a quarter of the budget.
export const groundTilesFor = pages => Math.max(1, Math.min(4, Math.floor(Math.sqrt(pages / 4))));
export async function layoutScene(THREE, receivers, {pages = BUDGETS.medium, progress = () => {}, simplify = true, groundTiles = 1} = {}) {
  if (simplify) await MeshoptSimplifier.ready;
  const kinds = new Map(), entries = [], grounds = [];
  const regions = groundRegions(THREE, receivers);
  let area = 0;
  for (let i = 0; i < receivers.length; i++) {
    if (regions.flatBig[i]) { grounds.push(receivers[i]); continue; }
    const mesh = receivers[i], s = scaleOf(mesh), key = mesh.geometry.uuid + '|' + s.map(v => v.toFixed(3)).join(',');
    if (i % 20 === 0) { progress(`Laying out light maps: mesh ${i + 1} of ${receivers.length}…`); await new Promise(r => setTimeout(r, 0)); }
    let kind = kinds.get(key);
    if (!kind) {
      let source = mesh.geometry;
      if (simplify) { try { source = simplifiedForPhone(THREE, mesh.geometry, Math.max(...s)) || mesh.geometry; } catch (_) { source = mesh.geometry; } }
      kind = {source, original: mesh.geometry, layout: chartGeometry(source, s)}; kinds.set(key, kind);
    }
    entries.push({mesh, kind}); area += kind.layout.area;
  }
  // the highest density whose real packing fits the pages (gaps round charts included). A mesh too
  // big for one page is capped at a page by packCharts, so it does not take the detail from the rest.
  let tiles = Math.max(1, groundTiles | 0);
  while (tiles > 1 && grounds.length * tiles * tiles >= pages / 2) tiles--;      // never more than half the budget
  const groundPages = grounds.length * tiles * tiles;
  if (groundPages >= pages) throw new Error('The scene is too large for this light map size. Choose a larger size or hide layers.');
  const free = pages - groundPages;
  const attempt = d => {
    for (const kind of kinds.values()) { kind.block = packCharts(kind.layout, d); if (!kind.block) return null; }
    const blocks = entries.map(e => ({w: e.kind.block.width, h: e.kind.block.height})), placed = placeOnPages(blocks);
    return placed.pages <= free ? {placed, blocks} : null;
  };
  let lo = 0.02, hi = 12, fit = attempt(hi), density = hi;
  if (!fit) {
    for (let k = 0; k < 18; k++) { progress(`Packing light maps (${Math.sqrt(lo * hi).toFixed(2)} texels a metre)…`); await new Promise(r => setTimeout(r, 0));
      const mid = Math.sqrt(lo * hi); if (attempt(mid)) lo = mid; else hi = mid; if (hi / lo < 1.04) break; }
    density = lo; fit = attempt(lo);
  }
  if (fit) {
    const {placed, blocks} = fit;
    for (const kind of kinds.values()) { kind.geometry = bakedGeometry(THREE, kind.source, kind.layout, kind.block); kind.layout = null; kind.block = null; }   // the layout is not needed after
    entries.forEach((e, i) => { e.page = placed.at[i][0]; e.rect = [placed.at[i][1], placed.at[i][2], blocks[i].w, blocks[i].h]; });
    // a ground takes tiles x tiles pages in a row; its entry names the first, and its texture is
    // those pages joined (bakePhoneLight)
    grounds.forEach((mesh, k) => entries.push({mesh, kind: {geometry: regionGeometry(THREE, mesh, regions.box), region: true}, page: placed.pages + k * tiles * tiles, tiles, rect: [0, 0, PAGE, PAGE]}));
    return {entries, kinds, pages: placed.pages + groundPages, objectPages: placed.pages, groundTiles: tiles, density, area, groundDensity: regions.box ? PAGE * tiles / regions.box.size : 0};
  }
  throw new Error('The scene is too large for this light map size. Choose a larger size or hide layers.');
}
function placeOnPages(blocks) {
  const order = blocks.map((b, i) => i).sort((a, b) => blocks[b].h - blocks[a].h || blocks[b].w - blocks[a].w);
  const at = new Array(blocks.length); let page = 0, x = 0, y = 0, row = 0;
  for (const i of order) {
    const {w, h} = blocks[i];
    if (x + w > PAGE) { y += row; x = 0; row = 0; }
    if (y + h > PAGE) { page++; x = 0; y = 0; row = 0; }
    at[i] = [page, x, y]; x += w; row = Math.max(row, h);
  }
  return {at, pages: blocks.length ? page + 1 : 0};
}

// ------------------------------------------------------------------ 2. bake
// One world-space mesh of everything that casts shadows: opaque meshes (their phone versions where
// simplified) and every plant copy as a simple crown and trunk (24 triangles) of its size: enough
// for soft sky shadows, and a forest of thousands of trees stays small.
// What colour a surface bounces light in (linear): its material colour times its texture's average.
const averages = new WeakMap();
const toLinear = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
function averageColour(THREE, texture) {
  if (!texture) return [1, 1, 1];
  if (averages.has(texture)) return averages.get(texture);
  let out = [1, 1, 1];
  try {
    const image = texture.image, drawable = typeof document !== 'undefined' && image && image.width > 0 && (image instanceof HTMLImageElement || image instanceof HTMLCanvasElement || (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) || (typeof OffscreenCanvas !== 'undefined' && image instanceof OffscreenCanvas));
    if (drawable) {
      const c = document.createElement('canvas'); c.width = c.height = 8; const ctx = c.getContext('2d', {willReadFrequently: true}); ctx.drawImage(image, 0, 0, 8, 8);
      const d = ctx.getImageData(0, 0, 8, 8).data, sum = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += texture.colorSpace === THREE.SRGBColorSpace ? toLinear(d[i + k] / 255) : d[i + k] / 255;
      out = sum.map(v => v / 64);
    }
  } catch (_) { out = [1, 1, 1]; }
  averages.set(texture, out); return out;
}
export function surfaceColour(THREE, material) {
  if (!material) return [0.35, 0.35, 0.35];
  const c = material.color ? [material.color.r, material.color.g, material.color.b] : [1, 1, 1], t = averageColour(THREE, material.map);
  return c.map((v, k) => Math.min(0.85, Math.max(0.02, v * t[k])));
}
const PLANT_COLOUR = [0.06, 0.12, 0.04];

export function occluderGeometry(THREE, occluders, plants, swap = new Map()) {
  const parts = [];
  const add = (geometry, matrix, materials) => { const pa = geometry.attributes.position; if (!pa) return; parts.push({geometry, matrix, materials, n: pa.count, idx: geometry.index ? geometry.index.count : pa.count}); };
  for (const o of occluders) add(swap.get(o) || o.geometry, o.matrixWorld, [].concat(o.material || []));
  const proxies = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3();
  for (const node of plants) {
    const info = node.userData.rta_foliage, levels = node.children.filter(c => /^LOD\d+$/.test(c.name || ''));
    if (!levels.length || !info.instances) continue;
    // the plant's size in its own space, from its levels
    const box = new THREE.Box3(), inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
    node.updateMatrixWorld(true);
    for (const level of levels) level.traverse(c => { if (c.isMesh && c.geometry?.attributes?.position) { if (!c.geometry.boundingBox) c.geometry.computeBoundingBox(); box.union(c.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld))); } });
    if (box.isEmpty()) continue;
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const crown = new THREE.BoxGeometry(size.x * 0.8, size.y * 0.6, size.z * 0.8).translate(c.x, box.min.y + size.y * 0.65, c.z);
    const trunk = new THREE.BoxGeometry(Math.max(0.05, size.x * 0.12), size.y * 0.4, Math.max(0.05, size.z * 0.12)).translate(c.x, box.min.y + size.y * 0.2, c.z);
    const shape = [crown, trunk];
    const values = decodeInstances(info.instances), count = Math.floor(values.length / STRIDE);
    for (let i = 0; i < count; i++) {
      const o = i * STRIDE; p.set(values[o], values[o + 1], values[o + 2]); q.setFromAxisAngle(up, values[o + 3]); s.setScalar(values[o + 4] || 1);
      const world = m.compose(p, q, s).premultiply(node.matrixWorld).clone();   // copies sit in the template's own space
      for (const g of shape) proxies.push({geometry: g, matrix: world, plant: true, n: g.attributes.position.count, idx: g.index.count});
    }
  }
  for (const x of proxies) parts.push(x);
  let vertices = 0, indices = 0; for (const x of parts) { vertices += x.n; indices += x.idx; }
  const pos = new Float32Array(vertices * 3), col = new Float32Array(vertices * 3), index = new Uint32Array(indices), v = new THREE.Vector3();
  let vo = 0, io = 0;
  for (const part of parts) {
    const pa = part.geometry.attributes.position, e = part.matrix;
    for (let i = 0; i < part.n; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(e); pos[(vo + i) * 3] = v.x; pos[(vo + i) * 3 + 1] = v.y; pos[(vo + i) * 3 + 2] = v.z; }
    // the colour of each vertex: its material's (by group for several materials)
    const colour = k => part.plant ? PLANT_COLOUR : surfaceColour(THREE, part.materials?.[k] ?? part.materials?.[0]);
    const base = colour(0); for (let i = 0; i < part.n; i++) col.set(base, (vo + i) * 3);
    const groups = part.geometry.groups || [], ix = part.geometry.index;
    if (groups.length > 1 && (part.materials?.length || 0) > 1) for (const g of groups) { const c = colour(g.materialIndex || 0); for (let k = g.start; k < Math.min(g.start + g.count, part.idx); k++) col.set(c, (vo + (ix ? ix.getX(k) : k)) * 3); }
    if (part.geometry.index) { const a = part.geometry.index.array; for (let i = 0; i < part.idx; i++) index[io + i] = a[i] + vo; }
    else for (let i = 0; i < part.idx; i++) index[io + i] = vo + i;
    vo += part.n; io += part.idx;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

const GBUFFER_VERT = `precision highp float;
in vec3 position; in vec3 normal; in vec2 uv1;
uniform mat4 modelMatrix; uniform mat3 normalWorld; uniform vec4 rect;
out vec3 vPos; out vec3 vNor;
void main(){ vPos = (modelMatrix * vec4(position, 1.0)).xyz; vNor = normalize(normalWorld * normal);
  gl_Position = vec4((rect.xy + uv1 * rect.zw) * 2.0 - 1.0, 0.0, 1.0); }`;
const GBUFFER_FRAG = `precision highp float;
in vec3 vPos; in vec3 vNor;
layout(location = 0) out vec4 oPos; layout(location = 1) out vec4 oNor;
void main(){ oPos = vec4(vPos, 1.0); oNor = vec4(normalize(vNor), 1.0); }`;
const QUAD_VERT = `precision highp float; in vec3 position; out vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

function traceFragment(THREE, bvh, envSize) {
  const cube = envSize ? `#define ENVMAP_TYPE_CUBE_UV\n#define CUBEUV_TEXEL_WIDTH ${envSize.texelWidth}\n#define CUBEUV_TEXEL_HEIGHT ${envSize.texelHeight}\n#define CUBEUV_MAX_MIP ${envSize.maxMip}.0\n` : '';
  return `precision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D; precision highp isampler2D;
${cube}#define texture2D texture
${THREE.ShaderChunk.common}
${cube ? THREE.ShaderChunk.cube_uv_reflection_fragment : ''}
${bvh.BVHShaderGLSL.common_functions}
${bvh.BVHShaderGLSL.bvh_struct_definitions}
${bvh.BVHShaderGLSL.bvh_ray_functions}
in vec2 vUv; out vec4 outColor;
uniform BVH scene; uniform sampler2D gPos, gNor, previous; uniform sampler2D envMap; uniform sampler2D colours; uniform int hasColours; uniform float sunBounce;
uniform vec3 sunDir, sunColor; uniform float withSun, sunCos, envIntensity, albedo, frame, eps; uniform mat3 envRotation; uniform vec3 skyFlat; uniform int hasEnv;
uint seed;
uint pcg(){ seed = seed * 747796405u + 2891336453u; uint w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u; return (w >> 22u) ^ w; }
float rnd(){ return float(pcg()) / 4294967295.0; }
vec3 sky(vec3 d){
  ${cube ? 'if (hasEnv == 1) return textureCubeUV(envMap, envRotation * d, 0.35).rgb * envIntensity;' : ''}
  return skyFlat;
}
void basis(vec3 n, out vec3 t, out vec3 b){ vec3 a = abs(n.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0); t = normalize(cross(a, n)); b = cross(n, t); }
vec3 cosine(vec3 n){ float r1 = rnd(), r2 = rnd(), r = sqrt(r1), ph = 6.28318530718 * r2; vec3 t, b; basis(n, t, b); return normalize(t * (r * cos(ph)) + b * (r * sin(ph)) + n * sqrt(max(0.0, 1.0 - r1))); }
vec3 towardSun(){ float c = mix(sunCos, 1.0, rnd()), s = sqrt(max(0.0, 1.0 - c * c)), ph = 6.28318530718 * rnd(); vec3 t, b; basis(sunDir, t, b); return normalize(t * (s * cos(ph)) + b * (s * sin(ph)) + sunDir * c); }
bool blocked(vec3 o, vec3 d){ uvec4 fi; vec3 fn, bc; float side, dist; return bvhIntersectFirstHit(scene, o, d, fi, fn, bc, side, dist); }
vec3 sunAt(vec3 p, vec3 n){ if (dot(sunColor, sunColor) <= 0.0) return vec3(0.0); vec3 d = towardSun(); float l = dot(n, d); if (l <= 0.0) return vec3(0.0); return blocked(p + n * eps, d) ? vec3(0.0) : sunColor * l; }
void main(){
  vec4 gp = texture(gPos, vUv), prev = texture(previous, vUv);
  if (gp.w < 0.5) { outColor = prev; return; }
  vec3 p = gp.xyz, n = normalize(texture(gNor, vUv).xyz);
  seed = uint(gl_FragCoord.x) * 1973u + uint(gl_FragCoord.y) * 9277u + uint(frame) * 26699u; pcg();
  vec3 e = withSun * sunAt(p, n);                               // the sun, with its shadow (fixed-sun bakes only)
  vec3 d = cosine(n);                                            // the sky, or what hides it
  uvec4 fi; vec3 fn, bc; float side, dist;
  if (!bvhIntersectFirstHit(scene, p + n * eps, d, fi, fn, bc, side, dist)) e += PI * sky(d);
  else { vec3 h = p + n * eps + d * dist, hn = normalize(fn); if (dot(hn, d) > 0.0) hn = -hn;
    // one bounce off what was hit, in its own colour: the sky's light on it, and the sun's (sun
    // bounce: a sunlit street lights the shaded walls round it, a red wall tints the ground)
    vec3 a = hasColours == 1 ? textureSampleBarycoord(colours, bc, fi.xyz).rgb : vec3(albedo);
    e += a * (max(withSun, sunBounce) * sunAt(h, hn) + PI * sky(hn) * 0.5); }
  outColor = prev + vec4(e, 1.0);
}`;
}

// Size defines three uses for a PMREM sky (cube UV), from the texture's height.
function cubeUVSize(texture) {
  const h = texture?.image?.height; if (!h) return null;
  const maxMip = Math.log2(h) - 2, texelHeight = 1 / h, texelWidth = 1 / (3 * Math.max(Math.pow(2, maxMip), 7 * 16));
  return {texelWidth, texelHeight, maxMip};
}

// The light: from the scene's sun and environment. Returns the baked pages and their layout.
// sun: {direction (to the sun), color (linear, intensity applied)}; environment: PMREM texture.
export async function bakePhoneLight(THREE, renderer, bvhModule, {receivers, occluders, plants, sun = null, withSun = false, environment = null, envIntensity = 1, envRotation = null, skyFlat = [0.4, 0.5, 0.7],
  pages = BUDGETS.medium, samples = 128, simplify = true, sunBounce = false, colours = true, progress = () => {}, cancelled = () => false} = {}) {
  if (!renderer.capabilities.isWebGL2) throw new Error('Baking needs WebGL 2.');
  const layout = await layoutScene(THREE, receivers, {pages, progress, simplify, groundTiles: groundTilesFor(pages)});
  progress('Building the ray-tracing structure of the scene…'); await new Promise(r => setTimeout(r, 0));
  const swap = new Map(); for (const e of layout.entries) if (!e.kind.region && e.kind.source && e.kind.source !== e.kind.original) swap.set(e.mesh, e.kind.source);
  const occ = occluderGeometry(THREE, occluders, plants, swap);
  const tree = new bvhModule.MeshBVH(occ, {maxLeafSize: 4});
  const struct = new bvhModule.MeshBVHUniformStruct(); struct.updateFrom(tree);
  const colourTexture = colours && bvhModule.FloatVertexAttributeTexture ? new bvhModule.FloatVertexAttributeTexture() : null;
  if (colourTexture) colourTexture.updateFrom(occ.attributes.color);
  const envSize = environment && environment.mapping === THREE.CubeUVReflectionMapping ? cubeUVSize(environment) : null;
  const target = () => new THREE.WebGLRenderTarget(PAGE, PAGE, {type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false});
  const gbuffer = new THREE.WebGLRenderTarget(PAGE, PAGE, {count: 2, type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false});
  const gmat = new THREE.RawShaderMaterial({glslVersion: THREE.GLSL3, vertexShader: GBUFFER_VERT, fragmentShader: GBUFFER_FRAG, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
    uniforms: {normalWorld: {value: new THREE.Matrix3()}, rect: {value: new THREE.Vector4()}}});
  const rotation = new THREE.Matrix3();
  if (envRotation) { const e = envRotation.clone(); e.x *= -1; e.y *= -1; e.z *= -1; rotation.setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(e)); }
  const tmat = new THREE.RawShaderMaterial({glslVersion: THREE.GLSL3, vertexShader: QUAD_VERT, fragmentShader: traceFragment(THREE, bvhModule, envSize), depthTest: false, depthWrite: false,
    uniforms: {scene: {value: struct}, gPos: {value: gbuffer.textures[0]}, gNor: {value: gbuffer.textures[1]}, previous: {value: null}, envMap: {value: envSize ? environment : null}, hasEnv: {value: envSize ? 1 : 0},
      sunDir: {value: sun ? sun.direction.clone().normalize() : new THREE.Vector3(0, 1, 0)}, sunColor: {value: sun ? sun.color.clone() : new THREE.Vector3()}, withSun: {value: withSun && sun ? 1 : 0}, sunCos: {value: Math.cos(THREE.MathUtils.degToRad(0.8))}, envIntensity: {value: envIntensity},
      envRotation: {value: rotation}, skyFlat: {value: new THREE.Vector3(...skyFlat)}, albedo: {value: 0.35}, frame: {value: 0}, eps: {value: 0.03},
      colours: {value: colourTexture}, hasColours: {value: colourTexture ? 1 : 0}, sunBounce: {value: sunBounce && sun ? 1 : 0}}});
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), tmat), quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false; quadScene.add(quad);
  const before = {target: renderer.getRenderTarget(), clear: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), auto: renderer.autoClear, xr: renderer.xr.enabled};
  const out = [];
  // between batches the app draws its own frames: give it back its target and clear settings
  const pause = async () => { renderer.setRenderTarget(before.target); renderer.setClearColor(before.clear, before.alpha); renderer.autoClear = before.auto;
    await new Promise(r => typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 0)); };
  try {
    for (let pageIndex = 0; pageIndex < layout.pages; pageIndex++) {
      if (cancelled()) throw new Error('Baking stopped.');
      // G-buffer: every mesh on this page drawn into its block
      // this page's meshes; a ground's tile: the part of its light map this page holds
      const gscene = new THREE.Scene(), list = layout.entries.filter(e => e.page === pageIndex || (e.tiles > 1 && pageIndex > e.page && pageIndex < e.page + e.tiles * e.tiles));
      for (const e of list) {
        const g = e.kind.geometry; if (!g.attributes.normal) g.computeVertexNormals();
        const mesh = new THREE.Mesh(g, gmat); mesh.matrixAutoUpdate = false; mesh.matrix.copy(e.mesh.matrixWorld); mesh.matrixWorld.copy(e.mesh.matrixWorld); mesh.frustumCulled = false;
        const [x, y, w, h] = e.rect, normalWorld = new THREE.Matrix3().getNormalMatrix(e.mesh.matrixWorld), n = e.tiles || 1, k = pageIndex - e.page;
        const rect = n > 1 ? new THREE.Vector4(-(k % n), -Math.floor(k / n), n, n) : new THREE.Vector4(x / PAGE, y / PAGE, w / PAGE, h / PAGE);
        mesh.onBeforeRender = () => { gmat.uniforms.normalWorld.value.copy(normalWorld); gmat.uniforms.rect.value.copy(rect); gmat.uniformsNeedUpdate = true; };
        gscene.add(mesh);
      }
      renderer.setRenderTarget(gbuffer); renderer.setClearColor(0x000000, 0); renderer.autoClear = true; renderer.clear(); renderer.render(gscene, quadCam);
      // samples, added up
      let a = target(), b = target();
      renderer.setRenderTarget(a); renderer.clear(); renderer.setRenderTarget(b); renderer.clear();
      for (let s = 0; s < samples; s++) {
        if (cancelled()) { a.dispose(); b.dispose(); throw new Error('Baking stopped.'); }
        tmat.uniforms.previous.value = a.texture; tmat.uniforms.frame.value = s + pageIndex * 7919;
        renderer.setRenderTarget(b); renderer.render(quadScene, quadCam); [a, b] = [b, a];
        if (s % 4 === 3 || s === samples - 1) { progress(`Baking light: page ${pageIndex + 1} of ${layout.pages}, ${s + 1} of ${samples} samples…`); await pause(); }
      }
      const sum = new Float32Array(PAGE * PAGE * 4), pos = new Float32Array(PAGE * PAGE * 4), nor = new Float32Array(PAGE * PAGE * 4);
      renderer.readRenderTargetPixels(a, 0, 0, PAGE, PAGE, sum);
      renderer.readRenderTargetPixels(gbuffer, 0, 0, PAGE, PAGE, pos, undefined, 0);
      renderer.readRenderTargetPixels(gbuffer, 0, 0, PAGE, PAGE, nor, undefined, 1);
      a.dispose(); b.dispose();
      out.push(finishPage(sum, pos, nor));
    }
  } finally {
    renderer.setRenderTarget(before.target); renderer.setClearColor(before.clear, before.alpha); renderer.autoClear = before.auto;
    gbuffer.dispose(); gmat.dispose(); tmat.dispose(); quad.geometry.dispose(); occ.dispose(); colourTexture?.dispose(); struct.index?.dispose?.(); struct.position?.dispose?.(); struct.bvhBounds?.dispose?.(); struct.bvhContents?.dispose?.();
  }
  // one brightness scale for every page
  const scale = brightnessScale(out);
  const canvases = joinGroundTiles(layout, out.map(page => encodePage(page, scale)));
  return {layout, canvases, scale, samples, pages: layout.pages, density: layout.density, withSun: !!(withSun && sun), sunBounce: !!(sunBounce && sun), envIntensity, simplified: !!simplify};
}

// A ground's pages joined into its one texture; the ground's entry then names that texture.
// Tile (tx, ty) holds light map u from tx/n, v from ty/n; a canvas's top row is the highest v.
export function joinGroundTiles(layout, canvases) {
  if (!layout.entries.some(e => e.tiles > 1)) return canvases;
  const out = canvases.slice(0, layout.objectPages);
  for (const e of layout.entries.filter(e => e.kind.region)) {
    const n = e.tiles || 1, first = e.page;
    if (n === 1) { e.page = out.length; out.push(canvases[first]); continue; }
    const big = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1);
    big.width = big.height = PAGE * n; const ctx = big.getContext('2d');
    for (let k = 0; k < n * n; k++) ctx.drawImage(canvases[first + k], (k % n) * PAGE, (n - 1 - Math.floor(k / n)) * PAGE);
    e.page = out.length; e.tiles = 1; out.push(big);
  }
  return out;
}

// ------------------------------------------------------------------ 3. finish
// Average, a light blur among similar neighbours, then empty texels filled from their neighbours.
export function finishPage(sum, pos, nor, size = PAGE) {
  const n = size * size, light = new Float32Array(n * 3), valid = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (pos[i * 4 + 3] > 0.5 && sum[i * 4 + 3] > 0) { valid[i] = 1; const k = sum[i * 4 + 3]; light[i * 3] = sum[i * 4] / k; light[i * 3 + 1] = sum[i * 4 + 1] / k; light[i * 3 + 2] = sum[i * 4 + 2] / k; }
  const blurred = new Float32Array(light);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x; if (!valid[i]) continue;
    let r = 0, g = 0, b = 0, w = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue; const j = yy * size + xx; if (!valid[j]) continue;
      const dn = nor[i * 4] * nor[j * 4] + nor[i * 4 + 1] * nor[j * 4 + 1] + nor[i * 4 + 2] * nor[j * 4 + 2];
      const dp = Math.hypot(pos[i * 4] - pos[j * 4], pos[i * 4 + 1] - pos[j * 4 + 1], pos[i * 4 + 2] - pos[j * 4 + 2]);
      if (dn < 0.9 || dp > 1.5) continue; const k = dx || dy ? 0.6 : 1;
      r += light[j * 3] * k; g += light[j * 3 + 1] * k; b += light[j * 3 + 2] * k; w += k;
    }
    blurred[i * 3] = r / w; blurred[i * 3 + 1] = g / w; blurred[i * 3 + 2] = b / w;
  }
  // fill the gaps round charts, a ring at a time
  let filled = valid.slice();
  for (let pass = 0; pass < PAD * 2 + 2; pass++) {
    const next = filled.slice();
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x; if (filled[i]) continue;
      let r = 0, g = 0, b = 0, w = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue; const j = yy * size + xx; if (!filled[j]) continue; r += blurred[j * 3]; g += blurred[j * 3 + 1]; b += blurred[j * 3 + 2]; w++; }
      if (w) { blurred[i * 3] = r / w; blurred[i * 3 + 1] = g / w; blurred[i * 3 + 2] = b / w; next[i] = 1; }
    }
    filled = next;
  }
  return {light: blurred, valid, size};
}
export function brightnessScale(pages) {
  const values = [];
  for (const p of pages) for (let i = 0; i < p.valid.length; i += 7) if (p.valid[i]) values.push(Math.max(p.light[i * 3], p.light[i * 3 + 1], p.light[i * 3 + 2]));
  if (!values.length) return 1;
  values.sort((a, b) => a - b);
  return Math.max(1e-4, values[Math.min(values.length - 1, Math.floor(values.length * 0.997))]);
}
const toSRGB = v => v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
// sRGB 8-bit, as the phone reads it (the GPU turns it back to linear light)
export function encodePage(page, scale) {
  const {size, light} = page, canvas = (typeof OffscreenCanvas === 'function' && typeof document === 'undefined') ? new OffscreenCanvas(size, size) : document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(size, size);
  // the render target's first row is the bottom one; the canvas's is the top
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, o = ((size - 1 - y) * size + x) * 4;
    for (let c = 0; c < 3; c++) image.data[o + c] = Math.round(255 * Math.min(1, Math.max(0, toSRGB(light[i * 3 + c] / scale))));
    image.data[o + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

// ------------------------------------------------------------------ the phone scene
// A copy of the scene for the phone export: the baked meshes with their light map geometry and
// materials (shared textures, the light map on uv1); everything else shared with the live scene.
export function bakedCopy(THREE, root, bake) {
  const copy = root.clone(true), byMesh = new Map(bake.layout.entries.map(e => [e.mesh, e]));
  const textures = bake.canvases.map(canvas => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.channel = 1;
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.name = 'Phone light map'; return t; });
  const sources = [], copies = []; root.traverse(o => sources.push(o)); copy.traverse(o => copies.push(o));
  let baked = 0;
  sources.forEach((o, i) => {
    const e = byMesh.get(o); if (!e) return;
    const c = copies[i], [x, y, w, h] = e.rect, map = textures[e.page].clone();
    map.offset.set(x / PAGE, y / PAGE); map.repeat.set(w / PAGE, h / PAGE); map.updateMatrix();
    // its page and its place on it: the exported viewer lays another light's pages on the same way
    const one = m => { const n = m.clone(); n.lightMap = map; n.lightMapIntensity = bake.scale; n.userData = {...m.userData, rta_phone_bake: true, rta_phone_page: e.page, rta_phone_rect: [x, y, w, h]}; return n; };
    c.geometry = e.kind.geometry; c.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material); baked++;
  });
  copy.userData = {...copy.userData};
  return {root: copy, baked, textures};
}

// The bake shown in the live view (3D tab, Preview baked light): the baked meshes take their light
// map geometry and a copy of their materials with the light map (their own shader changes kept),
// and the sky's diffuse light comes from the light map instead of the live sky, as in the exported
// viewer. undo() puts back every geometry and material as it was.
export function previewBake(THREE, bake) {
  const textures = bake.canvases.map(canvas => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.channel = 1;
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; });
  const maps = THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '/* the sky\'s diffuse light is in the light map */');
  const saved = [], made = [];
  for (const e of bake.layout.entries) {
    const mesh = e.mesh; if (!mesh?.isMesh || !mesh.parent) continue;
    const [x, y, w, h] = e.rect, map = textures[e.page].clone();
    map.offset.set(x / PAGE, y / PAGE); map.repeat.set(w / PAGE, h / PAGE); map.updateMatrix(); made.push(map);
    const one = m => {
      const n = m.clone(), before = m.onBeforeCompile, key = m.customProgramCacheKey;
      n.lightMap = map; n.lightMapIntensity = bake.scale;
      n.onBeforeCompile = function (shader, r) { before?.call(this, shader, r); shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', maps); };
      n.customProgramCacheKey = function () { return (key ? key.call(m) : '') + '|rta-bake-preview'; };
      made.push(n); return n;
    };
    saved.push([mesh, mesh.geometry, mesh.material]); mesh.userData.rtaBakePreview = mesh.geometry;
    mesh.geometry = e.kind.geometry; mesh.material = Array.isArray(mesh.material) ? mesh.material.map(one) : one(mesh.material);
  }
  return {count: saved.length, undo() { for (const [mesh, g, m] of saved) { mesh.geometry = g; mesh.material = m; delete mesh.userData.rtaBakePreview; } for (const x of made) x.dispose(); for (const t of textures) t.dispose(); }};
}

// What the bake was made for: the meshes, where they are and the light. A different answer means
// the bake no longer matches the scene.
export function sceneFingerprint(roots, light) {
  let h = 2166136261; const mix = v => { h ^= Math.round(v * 1000) | 0; h = Math.imul(h, 16777619); };
  for (const root of roots) { if (!root) continue; root.updateMatrixWorld(true);
    // only what is baked counts: plants' instanced levels come and go as the camera moves
    root.traverse(o => { if (!o.isMesh || o.isInstancedMesh || inPlant(o) || !visibleInTree(o)) return; for (const c of o.uuid) mix(c.charCodeAt(0)); for (const v of o.matrixWorld.elements) mix(v); mix((o.userData.rtaBakePreview || o.geometry)?.attributes?.position?.count || 0); }); }
  return (h >>> 0).toString(16) + '|' + light;
}
