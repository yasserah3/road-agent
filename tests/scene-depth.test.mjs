import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createSceneDepthController} from '../road_texture/ui/web-navigation.js';

test('city overview preserves centimetre-separated surfaces with a tighter depth range',()=>{
  const scene=new THREE.Scene(),city=new THREE.Mesh(new THREE.BoxGeometry(5000,100,3000));city.position.y=50;scene.add(city);
  const ground=new THREE.Mesh(new THREE.CircleGeometry(6000,128));ground.name='ground';ground.rotateX(-Math.PI/2);scene.add(ground);
  const camera=new THREE.PerspectiveCamera(45,1,.035,1e7);camera.position.set(4500,3500,4500);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
  const error=(near,far,z)=>z*z*(far-near)/(far*near*(2**24-1));
  const before=error(camera.near,camera.far,6000),depth=createSceneDepthController(THREE,camera);depth.setScene(scene);depth.update();
  assert(camera.near>500);assert(camera.far<20000);assert(error(camera.near,camera.far,6000)<.01);
  assert(before/error(camera.near,camera.far,6000)>1000);
  assert.equal(depth.bounds.max.x,2500,'the decorative background must not drive city clipping');
  const frustum=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  for(const x of [-2500,2500])for(const y of [0,100])for(const z of [-1500,1500]){
    const p=new THREE.Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse);
    assert(-p.z>camera.near&&-p.z<camera.far,'all city vertices stay between the clipping planes');
  }
  assert(frustum.intersectsObject(city));
});

test('street-level exploration retains close-up access and moving outside the model refits clipping',()=>{
  const root=new THREE.Group(),city=new THREE.Mesh(new THREE.BoxGeometry(1000,100,1000));city.position.y=50;root.add(city);
  const camera=new THREE.PerspectiveCamera(45,1,.1,5000),depth=createSceneDepthController(THREE,camera);depth.setScene(root);
  camera.position.set(0,1.6,0);depth.update();assert(camera.near<=.2,'eye height still sees close surfaces: '+camera.near);
  camera.position.set(0,10000,20000);depth.update();assert(camera.near>500);assert(camera.far>20000);
  root.position.x=50000;depth.setScene(root);depth.update();assert(camera.far>50000);
  assert.equal(depth.update(),false,'unchanged frames do not rebuild the projection matrix');
  depth.setScene(null);assert.equal(depth.update(),false);
});

test('hidden objects and selection helpers do not expand the clipping bounds',()=>{
  const root=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(10,10,10));root.add(mesh);
  const hidden=mesh.clone();hidden.position.x=1e6;hidden.visible=false;root.add(hidden);
  const overlay=new THREE.Group();overlay.userData.webSelectionOverlay=true;const helper=mesh.clone();helper.position.x=1e7;overlay.add(helper);root.add(overlay);
  const depth=createSceneDepthController(THREE,new THREE.PerspectiveCamera());depth.setScene(root);
  assert.equal(depth.bounds.max.x,5);
});

test('wide-angle and panoramic views keep their frustum corners ahead of the near plane',()=>{
  const root=new THREE.Mesh(new THREE.BoxGeometry(100,100,100));
  for(const fov of [30,90,150])for(const aspect of [.4,1,4]){
    const camera=new THREE.PerspectiveCamera(fov,aspect,.1,10000);camera.position.set(0,0,1000);
    const depth=createSceneDepthController(THREE,camera);depth.setScene(root);depth.update();
    const cosine=1/Math.sqrt(1+Math.tan(fov*Math.PI/360)**2*(1+aspect*aspect));
    assert(camera.near<950*cosine,'even the nearest possible visible corner retains clipping clearance');
  }
});

test('over a city (inside its bounds) the near clip follows the height, so flat layers do not fight',()=>{
  const city=new THREE.Mesh(new THREE.BoxGeometry(3000,200,3000));city.position.y=100;
  const target=new THREE.Vector3(0,0,-400),camera=new THREE.PerspectiveCamera(45,1.6,.035,9000);
  const depth=createSceneDepthController(THREE,camera,{target:()=>target});depth.setScene(city);
  camera.position.set(0,150,0);camera.lookAt(target);camera.updateMatrixWorld(true);depth.update();
  const error=z=>z*z*(camera.far-camera.near)/(camera.far*camera.near*(2**24-1));
  assert(camera.near>=10,'aerial view near: '+camera.near);assert(error(450)<.005,'2 cm apart layers stay apart: '+error(450));
  // An interior close-up on an upper floor: the orbit point is near, so close walls are not cut.
  target.set(2,30,2);camera.position.set(0,31.6,0);depth.update();assert(camera.near<.2,'interior near: '+camera.near);
});

test('manual camera clip uses exactly the values given',()=>{
  const camera=new THREE.PerspectiveCamera(45,1,.1,100),depth=createSceneDepthController(THREE,camera,{clip:{mode:'manual',near:5,far:12000}});
  depth.setScene(new THREE.Mesh(new THREE.BoxGeometry(10,10,10)));depth.update();
  assert.equal(camera.near,5);assert.equal(camera.far,12000);
  depth.setClip({near:2.5});depth.update();assert.equal(camera.near,2.5);
  depth.setClip({mode:'auto'});camera.position.set(0,0,500);depth.update();assert.notEqual(camera.near,2.5);
  assert.deepEqual(depth.clip,{mode:'auto',near:2.5,far:12000});
});
