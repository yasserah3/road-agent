import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {surfaceSlots, slotIslands, scatter, label} from '../road_texture/ui/scene-islands.js';

function scene() {
  const root = new THREE.Group(), grass = new THREE.MeshStandardMaterial({name: 'Grass'}), stone = new THREE.MeshStandardMaterial({name: 'Stone'});
  const patch = (w, d, x, z, m) => { const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mesh = new THREE.Mesh(g, m); mesh.position.set(x, 0, z); root.add(mesh); };
  patch(20, 10, -20, 0, grass); patch(10, 10, 20, 5, grass);          // two grass islands
  patch(8, 8, 0, 0, stone);                                          // a stone square between them
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 5), grass); wall.position.set(0, 2.5, -15); root.add(wall);   // upright: not plantable
  return {root, grass, stone};
}
const frame = {x0: -40, z0: -20, mpp: .5, width: 160, height: 80};

test('material slots are the materials facing up, largest first', () => {
  const {root} = scene(), slots = surfaceSlots(THREE, root);
  assert.deepEqual(slots.map(s => [s.name, s.area_m2]), [['Grass', 300], ['Stone', 64]], 'the upright wall adds nothing');
});

test('a slot\'s islands are its separate patches seen from above, numbered from the largest', () => {
  const {root, grass} = scene(), result = slotIslands(THREE, root, grass.uuid, frame);
  assert.equal(result.islands.length, 2);
  const [big, small] = result.islands;
  assert.equal(big.id, 1); assert(Math.abs(big.area_m2 - 200) < 12, 'the 20 x 10 m patch'); assert(Math.abs(small.area_m2 - 100) < 10);
  assert(Math.abs(big.cx * frame.mpp + frame.x0 - -20) < .5, 'its centre in the scene\'s metres');
  const at = (x, z) => result.labels[Math.floor((z - frame.z0) / frame.mpp) * frame.width + Math.floor((x - frame.x0) / frame.mpp)];
  assert.equal(at(-20, 0), 1); assert.equal(at(20, 5), 2); assert.equal(at(0, 0), 0, 'stone is another slot');
});

test('scattering fills only the chosen islands, a spacing apart, the same for the same seed', () => {
  const {root, grass} = scene(), islands = slotIslands(THREE, root, grass.uuid, frame), spacing = 3 / frame.mpp;
  const points = scatter(islands, [2], {spacing, seed: 7});
  assert(points.length > 6 && points.length < 20, 'about 100 m² / 3 m spacing: ' + points.length);
  for (const p of points) assert.equal(islands.labels[Math.floor(p.y) * frame.width + Math.floor(p.x)], 2);
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++)
    assert(Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) >= spacing - 1e-9);
  assert.deepEqual(scatter(islands, [2], {spacing, seed: 7}), points);
  assert.match(points[0].id, /^2-\d+$/);
  assert.equal(scatter(islands, [], {spacing, seed: 7}).length, 0);
});

test('specks smaller than the minimum are not islands', () => {
  const mask = new Uint8Array(100); mask[0] = 1; for (let i = 50; i < 70; i++) mask[i] = 1;
  const result = label(mask, 10, 10, 4);
  assert.equal(result.islands.length, 1); assert.equal(result.labels[0], 0); assert.equal(result.islands[0].pixels, 20);
});
