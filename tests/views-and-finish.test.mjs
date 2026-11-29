import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier, context, next) { if (specifier === 'three') return {url: new URL('../road_texture/ui/vendor/three/three.module.min.js', import.meta.url).href, shortCircuit: true}; return next(specifier, context); }});
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
const {cameraPath, webmFile, webmElements} = await import('../road_texture/ui/web-video.js');
const {levelCamera} = await import('../road_texture/ui/web-navigation.js');
const {cleanShots} = await import('../road_texture/ui/shots-panel.js');
const {createBakedLight} = await import('../road_texture/ui/web-baked.js');

const shots = [{name: 'Street', position: [0, 2, 20], target: [0, 2, 0], fov: 45}, {name: 'Corner', position: [20, 3, 20], target: [0, 4, 0], fov: 40}, {name: 'Roof', position: [10, 30, 0], target: [0, 0, 0], fov: 50}];

test('the fly-through passes through every saved view, starting and ending on them', () => {
  const path = cameraPath(THREE, shots, {seconds: 5});
  assert.ok(path.duration > 5 * 2 * .6 && path.duration < 5 * 2 * 1.8);
  const start = path.at(0), end = path.at(path.duration);
  assert.ok(start.position.distanceTo(new THREE.Vector3(0, 2, 20)) < 1e-6 && start.target.distanceTo(new THREE.Vector3(0, 2, 0)) < 1e-6);
  assert.ok(end.position.distanceTo(new THREE.Vector3(10, 30, 0)) < 1e-6);
  assert.equal(start.fov, 45); assert.ok(Math.abs(end.fov - 50) < 1e-9);
  // smooth: no jump between frames
  let worst = 0, last = path.at(0).position;
  for (let i = 1; i <= 300; i++) { const p = path.at(path.duration * i / 300).position; worst = Math.max(worst, p.distanceTo(last)); last = p; }
  assert.ok(worst < 1, 'largest step between frames ' + worst);
  assert.throws(() => cameraPath(THREE, shots.slice(0, 1)), /at least two views/);
});

test('the WebM file holds its header, track and every frame in order', () => {
  const frames = [0, 1, 2, 3].map(i => ({data: new Uint8Array([i, i, i]), timestamp: i * 33333, key: i % 2 === 0}));
  const bytes = webmFile({width: 640, height: 360, frames, fps: 30});
  const top = webmElements(bytes);
  assert.deepEqual(top.map(e => e.id), [0x1A45DFA3, 0x18538067], 'EBML header, then the segment');
  const segment = webmElements(bytes, top[1].offset, top[1].offset + top[1].size);
  assert.deepEqual(segment.map(e => e.id), [0x1549A966, 0x1654AE6B, 0x1F43B675, 0x1F43B675], 'info, tracks, a cluster per key frame');
  const blocks = segment.filter(e => e.id === 0x1F43B675).flatMap(c => webmElements(bytes, c.offset, c.offset + c.size).filter(e => e.id === 0xA3));
  assert.equal(blocks.length, 4);
  assert.deepEqual(blocks.map(b => bytes[b.offset + 4]), [0, 1, 2, 3], 'the frames, in order');
  assert.deepEqual(blocks.map(b => bytes[b.offset + 3] & 0x80), [0x80, 0, 0x80, 0], 'key frames flagged');
  assert.ok(new TextDecoder().decode(bytes).includes('V_VP9'));
});

test('straight verticals: the camera drawn level, the view shifted, then put back', () => {
  const camera = new THREE.PerspectiveCamera(50, 1.5, .1, 1000);
  camera.position.set(0, 1.6, 20); camera.lookAt(0, 8, 0); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
  const keep = camera.quaternion.clone(), aim = new THREE.Vector3(0, 8, 0).project(camera);
  const back = levelCamera(THREE, camera);
  assert.ok(back);
  const pitch = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').x;
  assert.ok(Math.abs(pitch) < 1e-6, 'held level');
  const shifted = new THREE.Vector3(0, 8, 0).project(camera);
  assert.ok(Math.abs(shifted.x - aim.x) < 1e-4 && Math.abs(shifted.y - aim.y) < 1e-4, 'what was in the middle stays in the middle');
  // a vertical edge stays vertical on the picture
  const a = new THREE.Vector3(5, 0, 0).project(camera), b = new THREE.Vector3(5, 20, 0).project(camera);
  assert.ok(Math.abs(a.x - b.x) < 1e-6);
  back();
  assert.ok(camera.quaternion.angleTo(keep) < 1e-9);
  camera.lookAt(0, -40, 0); camera.updateMatrixWorld();
  assert.equal(levelCamera(THREE, camera), null, 'looking steeply down: left as it is');
});

test('views are cleaned for export', () => {
  const out = cleanShots([...shots, {name: 'bad', position: [0, NaN, 0], target: [0, 0, 0]}, null, {position: [1, 2, 3], target: [0, 0, 0], fov: 400}]);
  assert.equal(out.length, 4); assert.equal(out[3].name, 'View 4'); assert.equal(out[3].fov, 120);
});

test('light shafts: the sun found on the picture, off behind the camera; three new looks', async () => {
  const {placeSun, lookUniforms, applyLookSettings} = await import('../road_texture/ui/web-look.js');
  const u = lookUniforms(); applyLookSettings(u, {shafts: 1});
  const sun = new THREE.DirectionalLight(0xffeedd, 3); sun.position.set(0, 20, -100); sun.target.position.set(0, 0, 0);
  const camera = new THREE.PerspectiveCamera(60, 1.5, .1, 2000); camera.position.set(0, 2, 30); camera.lookAt(0, 8, -100); camera.updateMatrixWorld();
  placeSun(u, sun, camera);
  assert.ok(u.sunSeen.value > .9); assert.ok(Math.abs(u.sunUv.value.x - .5) < .05);
  camera.lookAt(0, 2, 200); camera.updateMatrixWorld(); placeSun(u, sun, camera);
  assert.equal(u.sunSeen.value, 0, 'the sun behind the camera');
  const look = readFileSync(new URL('../road_texture/ui/look.js', import.meta.url), 'utf8');
  for (const name of ['Archviz clean', 'Warm dusk', 'Blue hour']) assert.ok(look.includes(`name: '${name}'`), name);
});

test('baked light brightness: the floor shows brighter by 2^stops at once', async () => {
  const file = readFileSync(new URL('./fixtures/sample-floor.ert', import.meta.url));
  const {placement} = JSON.parse(readFileSync(new URL('./fixtures/sample-floor.json', import.meta.url), 'utf8'));
  const light = createBakedLight(THREE, {load: async () => ({bytes: file, placement, exposure: 1}), decode: () => ({width: 32, height: 32, close() {}})});
  const root = new THREE.Group(), g = new THREE.BoxGeometry(4, 3, .2); g.translate(0, 1.5, 0);
  const wall = new THREE.Mesh(g, new THREE.MeshStandardMaterial()); wall.name = 'Wall_01'; root.add(wall);
  await light.apply({objectId: 'abcdefabcdef', floor: 1, root, frame: new THREE.Matrix4()});
  const shader = {uniforms: {}, fragmentShader: '#include <opaque_fragment>'};
  wall.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.rtaGain.value, 2);
  light.setExposure('abcdefabcdef', 1, -1);
  assert.equal(shader.uniforms.rtaGain.value, .5);
  light.dispose();
});
