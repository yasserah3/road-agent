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
