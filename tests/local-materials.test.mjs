import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createLocalMaterialEditor, PLAIN} from '../road_texture/ui/local-materials.js';
import {captureWebScene} from '../road_texture/ui/web-export.js';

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

// A saved HTML comes back as new objects; older files kept only the UV remap record.
async function savedScene({legacy}) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial({name: 'Wall'})), root = new THREE.Group();
  root.add(mesh);
  await createLocalMaterialEditor(LOCAL, root).assign(0, udim);
  const scene = new THREE.Scene(); scene.add(root);
  const state = captureWebScene(THREE, {scene, world: root, camera: new THREE.PerspectiveCamera(), controls: {target: new THREE.Vector3()}, renderer: {toneMappingExposure: 1}});
  const json = JSON.parse(JSON.stringify(state.scene));
  if (legacy) for (const m of json.materials) delete m.userData.object_material;
  else assert.deepEqual(json.materials[0].userData.object_material, {id: udim.id, kind: 'udim', columns: 2, rows: 1});
  const reopened = new THREE.ObjectLoader().parse(json);
  return reopened.getObjectByProperty('isMesh', true).parent;
}

for (const legacy of [false, true]) test(`opening Materials on a saved UDIM keeps its look, and restore gives plain white (${legacy ? 'older file' : 'new file'})`, async () => {
  const root = await savedScene({legacy}), mesh = root.children[0], saved = mesh.material, before = uvsOf(mesh);
  const editor = createLocalMaterialEditor(LOCAL, root);
  assert.deepEqual(uvsOf(mesh), before, 'opening the window does not change the UVs under the UDIM material');
  assert.equal(mesh.material, saved);
  const slot = editor.catalog().slots[0];
  assert.equal(slot.original_saved, false); assert.ok(slot.replacement); assert.match(slot.name, /original not saved/);
  await editor.assign(0, null);
  assert.equal(mesh.material.name, 'Plain white'); assert.equal(mesh.material.map, null); assert.equal(mesh.material.color.getHex(), 0xffffff);
  const plain = Array.from(new THREE.PlaneGeometry(4, 4).toNonIndexed().getAttribute('uv').array);
  uvsOf(mesh).forEach((v, i) => assert.ok(Math.abs(v - plain[i]) < 1e-6, 'original UVs recovered'));
  assert.equal(mesh.userData.rta_udim, undefined);
  await editor.assign(0, udim);
  assert.deepEqual(uvsOf(mesh), remappedOnce(), 'a new UDIM maps once over the original UVs');
});

test('Plain white clears a slot to a principled material with no images', async () => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial({name: 'Wall', map: new THREE.Texture()})), root = new THREE.Group();
  root.add(mesh);
  const editor = createLocalMaterialEditor(LOCAL, root), original = mesh.material;
  await editor.assign(0, udim);
  const catalog = await editor.assign(0, PLAIN);
  assert.equal(catalog.slots[0].replacement, PLAIN);
  assert.equal(mesh.material.name, 'Plain white'); assert.equal(mesh.material.map, null); assert.equal(mesh.material.normalMap, null);
  assert.equal(mesh.userData.rta_udim, undefined, 'no UDIM remap left behind');
  await editor.assign(0, null);
  assert.equal(mesh.material, original, 'within a session the real original comes back');
});

test('explicit original-material action propagates to matching scene objects only',async()=>{
 const scene=new THREE.Scene(),a=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({name:'Concrete'})),b=a.clone(),c=a.clone();b.material=a.material.clone();c.material=a.material.clone();
 a.material.userData.original_material={key:'source-a:0'};b.material.userData.original_material={key:'source-a:0'};c.material.userData.original_material={key:'source-b:0'};scene.add(a,b,c);
 const editor=createLocalMaterialEditor(THREE,a);await editor.assign(0,PLAIN);assert.notEqual(b.material.userData.object_material?.id,PLAIN);
 assert.equal((await editor.applyOriginal(0)).count,2);assert.equal(b.material.userData.object_material.id,PLAIN);assert.equal(b.material.userData.original_material.key,'source-a:0');assert.equal(c.material.name,'Concrete');
});
