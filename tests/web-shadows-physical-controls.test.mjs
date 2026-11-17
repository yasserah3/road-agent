import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createWebShadowController} from '../road_texture/ui/web-lighting.js';
import {physicalSkyPose} from '../road_texture/ui/physical-sky-controls.js';

test('physical sky rotates sun and sky consistently and EV strength changes actual illumination',()=>{
 const day={azim:215},pose=physicalSkyPose(day,{rotation:90,strength:1});assert.equal(pose.azimuth,125);assert.equal(pose.rotation,Math.PI/2);assert.equal(pose.gain,2);
 assert.equal(physicalSkyPose(day,{rotation:0,strength:-1}).gain,.5);
 assert.equal(physicalSkyPose({azim:300},{rotation:90,strength:0}).azimuth,210);
});

test('exported shadows follow close-up views with bounded world-space bias and preserve sun direction',()=>{
 const scene=new THREE.Scene(),sun=new THREE.DirectionalLight();sun.castShadow=true;sun.position.set(300,500,-200);scene.add(sun,sun.target);
 const material=new THREE.MeshStandardMaterial({side:THREE.DoubleSide});const wall=new THREE.Mesh(new THREE.BoxGeometry(8,6,.2),material);scene.add(wall);
 const camera=new THREE.PerspectiveCamera();camera.position.set(0,40,50);const controls={target:new THREE.Vector3()};const dir=sun.position.clone().sub(sun.target.position).normalize();
 const shadows=createWebShadowController(THREE,scene,{capabilities:{maxTextureSize:4096}},camera,controls);shadows.tick();const wide=sun.shadow.camera.right;
 camera.position.set(10,6,8);controls.target.set(10,2,0);shadows.tick();assert(sun.shadow.camera.right<wide);assert(sun.shadow.camera.far<wide*6);assert.equal(material.shadowSide,THREE.FrontSide);
 assert(sun.shadow.normalBias>=.015&&sun.shadow.normalBias<=.15);assert(Math.abs(sun.shadow.bias)<.0002);assert(sun.position.clone().sub(sun.target.position).normalize().distanceTo(dir)<1e-12);assert(sun.target.position.distanceTo(controls.target)<.03);
});

test('exported shadows adapt after the light bearing changes',()=>{
 const scene=new THREE.Scene(),sun=new THREE.DirectionalLight();sun.castShadow=true;sun.position.set(0,10,10);scene.add(sun,sun.target);const camera=new THREE.PerspectiveCamera();camera.position.set(3,6,9);const controls={target:new THREE.Vector3()};const shadow=createWebShadowController(THREE,scene,{capabilities:{maxTextureSize:2048}},camera,controls);
 shadow.tick();sun.position.copy(sun.target.position).add(new THREE.Vector3(10,20,0));const direction=sun.position.clone().sub(sun.target.position).normalize();shadow.tick();assert(sun.position.clone().sub(sun.target.position).normalize().distanceTo(direction)<1e-12);assert.equal(sun.shadow.mapSize.x,2048);
});

test('static city shadows are reused while camera, lighting and moving actors still invalidate them',()=>{
 const scene=new THREE.Scene(),sun=new THREE.DirectionalLight();sun.castShadow=true;sun.position.set(0,100,100);scene.add(sun,sun.target);
 const camera=new THREE.PerspectiveCamera();camera.position.set(0,50,80);const controls={target:new THREE.Vector3()};
 const shadows=createWebShadowController(THREE,scene,{capabilities:{maxTextureSize:4096}},camera,controls);
 assert.equal(sun.shadow.autoUpdate,false);assert.equal(shadows.tick(),true);
 sun.shadow.map={dispose(){}};sun.shadow.needsUpdate=false;
 assert.equal(shadows.tick(),false);assert.equal(sun.shadow.needsUpdate,false);
 assert.equal(shadows.tick({dynamic:true}),true);assert.equal(sun.shadow.needsUpdate,true);
 sun.shadow.needsUpdate=false;camera.position.x=10;assert.equal(shadows.tick(),true);
 sun.shadow.needsUpdate=false;sun.position.x+=10;assert.equal(shadows.tick(),true);
});

test('flat ground layers receive but do not cast shadows; shadow offsets follow the texel', async () => {
  const THREE = await import('../road_texture/ui/vendor/three/three.module.min.js');
  const {flatGroundCastsNoShadow, shadowBias, isFlatGround} = await import('../road_texture/ui/web-lighting.js');
  const root = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200, 50, 50)); ground.rotation.x = -Math.PI / 2;
  const kerb = new THREE.Mesh(new THREE.BoxGeometry(80, .15, .3));
  const house = new THREE.Mesh(new THREE.BoxGeometry(10, 9, 10)); house.position.y = 4.5;
  const pole = new THREE.Mesh(new THREE.BoxGeometry(.2, 6, .2));
  for (const m of [ground, kerb, house, pole]) { m.castShadow = m.receiveShadow = true; root.add(m); }
  assert.equal(flatGroundCastsNoShadow(THREE, root), 2);
  assert.equal(ground.castShadow, false); assert.equal(kerb.castShadow, false); assert.equal(ground.receiveShadow, true);
  assert.equal(house.castShadow, true); assert.equal(pole.castShadow, true);
  assert.equal(flatGroundCastsNoShadow(THREE, root), 0, 'already checked meshes are skipped');
  assert.ok(!isFlatGround(THREE, house));
  // A city-wide shadow map (1.5 km, 4096 px): the offset covers more than a texel, not 4 cm.
  const texel = 3000 / 4096, b = shadowBias(texel, 9000);
  assert.ok(b.normalBias >= texel && b.normalBias <= 1.5); assert.ok(b.bias < 0);
  assert.ok(shadowBias(.01, 100).normalBias >= .02, 'close views keep a minimum offset');
});
