import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {captureWebScene, packWebMeshes, unpackMeshes, unpackImages, buildWebHTML} from '../road_texture/ui/web-export.js';

const capture = world => {const scene = new THREE.Scene(); scene.add(world); return captureWebScene(THREE, {scene, world, camera: new THREE.PerspectiveCamera(), controls: {target: new THREE.Vector3()}, renderer: {toneMappingExposure: 1}});};
// Every restored vertex snapped to the nearest original one; triangles compared as sets.
function compare(original, restored) {
  const P = original.attributes.position, Q = restored.attributes.position, size = .01, cells = new Map();
  const cell = (x, y, z) => [x, y, z].map(v => Math.floor(v / size));
  for (let i = 0; i < P.count; i++) { const k = cell(P.getX(i), P.getY(i), P.getZ(i)).join(); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); }
  let worst = 0;
  const snap = i => {
    const x = Q.getX(i), y = Q.getY(i), z = Q.getZ(i), b = cell(x, y, z); let best = -1, distance = Infinity;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (let e = -1; e <= 1; e++) for (const j of cells.get([b[0] + a, b[1] + c, b[2] + e].join()) || []) {
      const d = Math.hypot(P.getX(j) - x, P.getY(j) - y, P.getZ(j) - z); if (d < distance) { distance = d; best = j; }
    }
    worst = Math.max(worst, distance); return best;
  };
  const key = (g, i) => [g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i)].map(v => Math.round(v * 1000)).join();
  const canon = c => { const s = c.indexOf([...c].sort()[0]); return [0, 1, 2].map(k => c[(s + k) % 3]).join('|'); };
  const counts = new Map(), add = (k, v) => counts.set(k, (counts.get(k) || 0) + v);
  for (let t = 0; t < original.index.count; t += 3) add(canon([0, 1, 2].map(k => key(original, original.index.getX(t + k)))), 1);
  for (let t = 0; t < restored.index.count; t += 3) add(canon([0, 1, 2].map(k => key(original, snap(restored.index.getX(t + k))))), -1);
  return {mismatched: [...counts.values()].filter(Boolean).length, worst};
}

test('large meshes travel packed and come back with the same triangles', async () => {
  const geometry = new THREE.BufferGeometry().copy(new THREE.SphereGeometry(40, 300, 150)); // 45,451 vertices, two material groups
  geometry.addGroup(0, 90000, 0); geometry.addGroup(90000, geometry.index.count - 90000, 1);
  const mesh = new THREE.Mesh(geometry, [new THREE.MeshStandardMaterial({color: 'red'}), new THREE.MeshStandardMaterial({color: 'blue'})]);
  mesh.position.set(5, 0, 2);
  const state = capture(mesh);
  assert.equal(state.pendingMeshes.size, 1);
  assert.throws(() => buildWebHTML(state, {}), /Pack the large meshes/);
  await packWebMeshes(state);
  const text = JSON.stringify(state.scene), plain = JSON.stringify(mesh.toJSON());
  assert(text.length < plain.length / 4, `packed ${text.length} vs JSON ${plain.length}`);
  const restored = await new THREE.ObjectLoader().parseAsync(await unpackMeshes(unpackImages(JSON.parse(text))));
  const copy = restored.children[0];
  assert.equal(copy.material.length, 2);
  assert.deepEqual(copy.geometry.groups.map(g => [g.start, g.count, g.materialIndex]), geometry.groups.map(g => [g.start, g.count, g.materialIndex]));
  const {mismatched, worst} = compare(geometry, copy.geometry);
  assert.equal(mismatched, 0); assert(worst <= Math.sqrt(3) * .00025 + 1e-6, `moved ${worst} m`);
  // Positions within half a millimetre; normals and UVs close.
  // Seams repeat a position with different UVs/normals: compare with the closest match there.
  const near = (a, b, name, tolerance) => {
    const at = g => { const m = new Map(), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 100)).join(); if (!m.has(k)) m.set(k, []); m.get(k).push(i); } return m; };
    const ka = at(a), kb = at(b), x = a.attributes[name], y = b.attributes[name]; let worst = 0, checked = 0;
    for (const [k, js] of kb) { const is = ka.get(k); if (!is) continue; for (const j of js) { checked++; let best = Infinity; for (const i of is) { let d = 0; for (let c = 0; c < x.itemSize; c++) d = Math.max(d, Math.abs(x.array[i * x.itemSize + c] - y.array[j * y.itemSize + c])); best = Math.min(best, d); } worst = Math.max(worst, best); } }
    assert(checked > 1000); assert(worst <= tolerance, `${name} differs by ${worst}`);
  };
  near(geometry, copy.geometry, 'normal', .002); near(geometry, copy.geometry, 'uv', 1 / 60000);
});

test('small meshes stay plain and the viewer runtime embeds the decoder', async () => {
  const state = capture(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  assert.equal(state.pendingMeshes.size, 0); await packWebMeshes(state); assert(!state.scene.rtaMeshes);
  const html = buildWebHTML(state, {}), runtime = html.match(/<script>\(([\s\S]+)\)\(\);<\/script>/)[1];
  assert(!html.includes('UNPACK_MESHES')); assert(html.includes('DecompressionStream')); new Function('return (' + runtime + ')');
});
