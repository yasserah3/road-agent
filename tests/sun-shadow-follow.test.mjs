import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createWebShadowController} from '../road_texture/ui/web-lighting.js';

// The sun turned between two frames at 60 fps (about 16 ms apart): the shadows must follow in the
// very next frame. A frame lit from the new direction but shadowed from the old one, every other
// frame, is the flicker seen while dragging the sun slider.
test('turning the sun: the shadows follow in the next frame, even between throttled updates', () => {
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(); sun.castShadow = true; sun.position.set(-500, 400, -300); scene.add(sun, sun.target);
  const material = new THREE.MeshStandardMaterial();
  for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(14, 12, 10), material); b.position.set(i * 40, 6, 0); b.castShadow = b.receiveShadow = true; scene.add(b); }
  const camera = new THREE.PerspectiveCamera(45, 1.6, .5, 3000); camera.position.set(0, 120, 300); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  let now = 1000;
  const shadows = createWebShadowController(THREE, scene, {capabilities: {maxTextureSize: 4096}}, camera, {target: new THREE.Vector3()}, {updateInterval: 33, dynamicInterval: 80, now: () => now});
  shadows.tick();
  const dirOf = l => l.target.position.clone().sub(l.position).normalize(), sunDir = () => sun.target.position.clone().sub(sun.position).normalize();
  for (let step = 0; step < 6; step++) {
    now += 16;                                                    // the next frame
    sun.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(2));   // the slider moved 2°
    shadows.tick();
    for (const l of shadows.cascades.lights) assert(dirOf(l).distanceTo(sunDir()) < 1e-9, `frame ${step}: a cascade still casts from the old sun direction`);
  }
});
