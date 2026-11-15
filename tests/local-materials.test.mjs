import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createLocalMaterialEditor} from '../road_texture/ui/local-materials.js';

class Loader { async loadAsync() { const t = new THREE.DataTexture(new Uint8Array([255, 100, 30, 255]), 1, 1); t.needsUpdate = true; return t; } }
const LOCAL = {...THREE, TextureLoader: Loader};
const udim = {id: 'abcdef123456', name: 'Tiles', kind: 'udim', columns: 2, rows: 1, channels: ['base_color', 'normal'], input_channels: []};
const uvsOf = mesh => Array.from(mesh.geometry.getAttribute('uv').array);
// The editor remaps a non-indexed copy (6 vertices for a plane), once.
const remappedOnce = () => Array.from(new THREE.PlaneGeometry(4, 4).toNonIndexed().getAttribute('uv').array).map((v, i) => i % 2 === 0 ? v / 2 : v);

test('assigning a UDIM again, after reopening the Materials window, does not remap the UVs again', async () => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial({name: 'Wall'})), root = new THREE.Group();
  root.add(mesh);
  const original = uvsOf(mesh);
  const once = remappedOnce();
  await createLocalMaterialEditor(LOCAL, root).assign(0, udim);
  assert.deepEqual(uvsOf(mesh), once);
  for (let open = 0; open < 3; open++) await createLocalMaterialEditor(LOCAL, root).assign(0, udim);   // the window is opened again each time
  assert.deepEqual(uvsOf(mesh), once, 'still remapped exactly once');
  await createLocalMaterialEditor(LOCAL, root).assign(0, null);
  assert.deepEqual(uvsOf(mesh), original, 'restoring the slot returns the original UVs');
});

test('a scene saved with a UDIM and edited in a later session recovers its original UVs', async () => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial()), root = new THREE.Group();
  root.add(mesh);
  const original = uvsOf(mesh);
  await createLocalMaterialEditor(LOCAL, root).assign(0, udim);
  // A later session: the saved scene comes back as new objects carrying the remap record.
  const reopened = new THREE.ObjectLoader().parse(JSON.parse(JSON.stringify(root.toJSON())));
  const copy = reopened.children[0];
  assert.deepEqual(copy.userData.rta_udim, [{start: 0, count: 6, columns: 2, rows: 1}]);
  await createLocalMaterialEditor(LOCAL, reopened).assign(0, udim);
  assert.deepEqual(uvsOf(copy), remappedOnce());
  await createLocalMaterialEditor(LOCAL, reopened).assign(0, null);
  const plain = Array.from(new THREE.PlaneGeometry(4, 4).toNonIndexed().getAttribute('uv').array);
  uvsOf(copy).forEach((v, i) => assert.ok(Math.abs(v - plain[i]) < 1e-6, 'original UVs recovered'));
});
