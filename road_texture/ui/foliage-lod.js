// Building a plant's levels of detail in the browser, at import (ui/foliage-optimizer.js):
//  * simplified meshes: meshoptimizer's simplifier (the one game engines use for their LODs)
//    reduces each part to a share of its triangles, keeping its outline; parts that are many
//    separate leaf cards cannot be reduced that way, so the "sloppy" simplifier merges them;
//  * an impostor: the plant photographed from 8 directions at 2 heights into one atlas, as
//    plain colour with its cut-out, drawn far away on a single card (ui/foliage-field.js).
// The levels are only new triangle lists over the plant's own vertices, so the server stores
// them next to the object (app/foliage_lod.py) and every scene reuses them.
import {MeshoptSimplifier} from './vendor/meshoptimizer/meshopt_simplifier.js';

export const DEFAULT_RATIOS = [1, 0.35, 0.1];
export const DEFAULT_IMPOSTOR = {frames: 8, elevations: [0, 40 * Math.PI / 180], tile: 256};

const positionsOf = geometry => {
  const a = geometry.attributes.position, out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
  return out;
};
const indexOf = geometry => geometry.index ? Uint32Array.from(geometry.index.array) : Uint32Array.from({length: geometry.attributes.position.count}, (_, i) => i);

// The plant's parts from its source model (app/foliage_lod.py: meshes named part_<n>).
export function sourceParts(root) {
  const parts = [];
  root.updateWorldMatrix(true, true);
  root.traverse(n => {
    if (!n.isMesh) return;
    const named = /part_(\d+)/.exec(n.name) || /part_(\d+)/.exec(n.parent?.name || '');
    parts.push({part: named ? +named[1] : parts.length, mesh: n, geometry: n.geometry, material: n.material});
  });
  return parts.sort((a, b) => a.part - b.part);
}

// Each level: its ratio, and for every part a triangle list (indices into that part's vertices).
export async function simplifyLevels(parts, ratios = DEFAULT_RATIOS, onStep = () => {}) {
  await MeshoptSimplifier.ready;
  const prepared = parts.map(p => ({part: p.part, index: indexOf(p.geometry), positions: positionsOf(p.geometry)}));
  const levels = [];
  for (let li = 0; li < ratios.length; li++) {
    const ratio = Math.min(1, Math.max(0.005, ratios[li]));
    const level = {ratio, parts: [], triangles: 0, error: 0, method: li === 0 ? 'original' : 'simplify'};
    for (const p of prepared) {
      let index = p.index, error = 0;
      if (li > 0 && p.index.length >= 3) {
        const target = Math.max(3, Math.floor(p.index.length * ratio / 3) * 3);
        let [out, err] = MeshoptSimplifier.simplify(p.index, p.positions, 3, target, li === 1 ? 0.02 : 0.08, ['Prune']);
        if (out.length > target * 1.35) {
          // separate leaf cards: nothing to collapse inside a card, so fewer cards (the
          // branches and other large pieces stay), then simplified further if still too many
          const thinned = thinCards(out, p.positions, target);
          if (thinned.length < out.length) {
            out = thinned; level.method = 'fewer cards';
            if (out.length > target * 1.35) [out, err] = MeshoptSimplifier.simplify(out, p.positions, 3, target, 0.2, ['Prune']);
          }
        }
        if (out.length >= 3) { index = out; error = err; }
      }
      level.parts.push({part: p.part, index});
      level.triangles += index.length / 3;
      level.error = Math.max(level.error, error);
      await onStep();
    }
    levels.push(level);
  }
  return levels;
}

// Pieces (cards) of a triangle list: vertices at the same place join a piece. Small pieces
// (up to 8 triangles: leaf cards) are kept in a fixed, well-spread order until the target is
// met; larger ones (trunk, branches) are always kept.
export function thinCards(index, positions, target) {
  const remap = MeshoptSimplifier.generatePositionRemap(positions, 3), parent = new Uint32Array(remap.length);
  for (let i = 0; i < parent.length; i++) parent[i] = i;
  const find = a => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  for (let t = 0; t < index.length; t += 3) {
    const a = find(remap[index[t]]), b = find(remap[index[t + 1]]), c = find(remap[index[t + 2]]);
    parent[b] = a; parent[find(c)] = find(a);
  }
  const pieces = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const key = find(remap[index[t]]);
    let list = pieces.get(key);
    if (!list) pieces.set(key, list = []);
    list.push(t);
  }
  const big = [], small = [];
  for (const [key, list] of pieces) (list.length > 8 ? big : small).push([key, list]);
  if (small.length < 8) return index;
  // a fixed shuffle (hash of the piece), so the cards left are spread over the whole crown
  const hash = k => { let h = (k * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; return (h ^ (h >>> 13)) >>> 0; };
  small.sort((a, b) => hash(a[0]) - hash(b[0]));
  const keep = [];
  let count = 0;
  for (const [, list] of big) { keep.push(list); count += list.length * 3; }
  for (const [, list] of small) { if (count >= target) break; keep.push(list); count += list.length * 3; }
  const out = new Uint32Array(count);
  let at = 0;
  for (const list of keep) for (const t of list) { out[at++] = index[t]; out[at++] = index[t + 1]; out[at++] = index[t + 2]; }
  return out;
}

// A level as three geometries (the part's own vertices, the level's triangles), for previews.
export function levelGeometries(THREE, parts, level) {
  return level.parts.map(lp => {
    const source = parts.find(p => p.part === lp.part), g = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(source.geometry.attributes)) g.setAttribute(name, attribute);
    g.setIndex(new THREE.BufferAttribute(lp.index, 1));
    g.boundingBox = source.geometry.boundingBox; g.boundingSphere = source.geometry.boundingSphere;
    if (!g.boundingSphere) g.computeBoundingSphere();
    return {part: lp.part, geometry: g, material: source.material, matrix: source.mesh.matrixWorld.clone()};
  });
}

// The impostor atlas: the plant from `frames` directions round it at each elevation, unlit
// colour with alpha, one tile each (4 tiles a row). Transparent pixels take their neighbours'
// colour (alpha stays 0), so the far, blurred mip levels keep the leaves' colour, not black.
export function bakeImpostor(THREE, parts, options = {}) {
  const {frames, elevations, tile} = {...DEFAULT_IMPOSTOR, ...options};
  const cols = 4, rows = Math.ceil(frames * elevations.length / cols);
  const renderer = new THREE.WebGLRenderer({alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: true});
  try {
    renderer.setPixelRatio(1); renderer.setSize(tile, tile, false); renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
    const scene = new THREE.Scene(), box = new THREE.Box3(), materials = [];
    for (const p of parts) {
      const source = Array.isArray(p.material) ? p.material[0] : p.material;
      const material = new THREE.MeshBasicMaterial({map: source?.map || null, color: source?.color || 0xffffff, alphaTest: Math.max(0.5, source?.alphaTest || 0) * (source?.map ? 1 : 0),
                                                   side: THREE.DoubleSide, vertexColors: !!p.geometry.attributes.color});
      materials.push(material);
      const mesh = new THREE.Mesh(p.geometry, material);
      if (p.matrix) { mesh.matrixAutoUpdate = false; mesh.matrix.copy(p.matrix); }
      scene.add(mesh); mesh.updateMatrixWorld(true); box.expandByObject(mesh);
    }
    const sphere = box.getBoundingSphere(new THREE.Sphere()), R = Math.max(0.05, sphere.radius), c = sphere.center;
    const camera = new THREE.OrthographicCamera(-R, R, R, -R, 0.01, R * 4);
    const atlas = document.createElement('canvas'); atlas.width = cols * tile; atlas.height = rows * tile;
    const ctx = atlas.getContext('2d');
    elevations.forEach((e, ei) => {
      for (let a = 0; a < frames; a++) {
        const az = a / frames * Math.PI * 2, index = ei * frames + a;
        camera.position.set(c.x + Math.sin(az) * Math.cos(e) * R * 2, c.y + Math.sin(e) * R * 2, c.z + Math.cos(az) * Math.cos(e) * R * 2);
        camera.up.set(0, 1, 0); camera.lookAt(c); camera.updateMatrixWorld();
        renderer.render(scene, camera);
        ctx.drawImage(renderer.domElement, (index % cols) * tile, Math.floor(index / cols) * tile);
      }
    });
    dilate(ctx, atlas.width, atlas.height, 6);
    materials.forEach(m => m.dispose());
    return {canvas: atlas, frames, elevations, cols, rows, tile, radius: R, center: [c.x, c.y, c.z], alphaTest: 0.4};
  } finally {
    renderer.dispose(); renderer.forceContextLoss?.();
  }
}

function dilate(ctx, w, h, passes) {
  const image = ctx.getImageData(0, 0, w, h), d = image.data, filled = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) filled[i] = d[i * 4 + 3] > 8 ? 1 : 0;
  for (let pass = 0; pass < passes; pass++) {
    const next = filled.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (filled[i]) continue;
      let r = 0, g = 0, b = 0, k = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const j = Y * w + X;
        if (!filled[j]) continue;
        r += d[j * 4]; g += d[j * 4 + 1]; b += d[j * 4 + 2]; k++;
      }
      if (k) { d[i * 4] = r / k; d[i * 4 + 1] = g / k; d[i * 4 + 2] = b / k; d[i * 4 + 3] = 0; next[i] = 1; }
    }
    filled.set(next);
  }
  ctx.putImageData(image, 0, 0);
}

const base64 = array => {
  const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

// Store the levels and the atlas with the object: the server writes its LOD file from them.
export async function saveOptimization(api, objectId, {levels, impostor, distances}) {
  const blob = await new Promise((resolve, reject) => impostor.canvas.toBlob(b => b ? resolve(b) : reject(new Error('The impostor image could not be encoded.')), 'image/png'));
  const data = {
    distances,
    impostor: {frames: impostor.frames, elevations: impostor.elevations, cols: impostor.cols, rows: impostor.rows, tile: impostor.tile,
               radius: impostor.radius, center: impostor.center, alphaTest: impostor.alphaTest},
    levels: levels.map(l => ({ratio: l.ratio, error: l.error, method: l.method, parts: l.parts.map(p => ({part: p.part, indices: base64(Uint32Array.from(p.index))}))})),
  };
  const fd = new FormData();
  fd.append('atlas', blob, 'impostor.png');
  fd.append('data', new Blob([JSON.stringify(data)], {type: 'application/json'}), 'lod.json');
  const response = await fetch(api + '/api/objects/' + objectId + '/foliage-lod', {method: 'POST', body: fd});
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.detail || 'The optimisation could not be saved.');
  return result;
}
