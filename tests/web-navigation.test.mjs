import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createWebNavigation} from '../road_texture/ui/web-navigation.js';

let count = 0;
function test(name, run) {run(); count++; console.log('PASS ' + name);}
function fixture(y = 30) {
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 8000); camera.position.set(0,y,50); camera.lookAt(0,0,0);
  const controls = {target:new THREE.Vector3(), update(){camera.lookAt(this.target); camera.updateMatrixWorld();}};
  const nav = createWebNavigation(THREE,camera,controls,{groundY:0,maxDistance:400});
  const wheel = (dy, mode = 0, free = false) => nav.zoom(dy,mode,400,400,{left:0,top:0,width:800,height:800},free);
  return {camera,controls,nav,wheel};
}
test('repeated wheel input reaches eye height then moves forward without crossing ground', () => {
  const {camera,controls,wheel} = fixture();
  for(let i=0;i<150;i++) {wheel(-100); assert(camera.position.y >= 1.6-1e-9);}
  const before = camera.position.clone(), offset = camera.position.clone().sub(controls.target);
  wheel(-100); assert(camera.position.distanceTo(before)>0.1); assert(Math.abs(camera.position.y-1.6)<1e-8);
  assert(camera.position.clone().sub(controls.target).distanceTo(offset)<1e-8);
});
test('wheel zoom-out respects the exported distance limit', () => {
  const {camera,controls,wheel} = fixture();
  for(let i=0;i<100;i++) wheel(100);
  assert(Math.abs(camera.position.distanceTo(controls.target)-400)<1e-7);
  assert.equal(controls.enableZoom,false); assert(controls.maxPolarAngle < Math.PI/2);
});
test('free-camera Q/down and pan corrections cannot cross the minimum ground clearance', () => {
  const {camera,controls,nav} = fixture(2);
  const offset = camera.position.clone().sub(controls.target);
  nav.translate(new THREE.Vector3(10,-100,4)); assert(Math.abs(camera.position.y-0.6)<1e-8);
  assert(camera.position.clone().sub(controls.target).distanceTo(offset)<1e-8);
  camera.position.y=-10; nav.constrain(); assert(Math.abs(camera.position.y-0.6)<1e-8);
});
test('wheel works in free camera and accepts line/page deltas', () => {
  for(const mode of [0,1,2]) {
    const {camera,wheel} = fixture(); const quaternion = camera.quaternion.clone();
    for(let i=0;i<100;i++) wheel(-100,mode,true);
    assert(camera.position.y >= 1.6-1e-8); assert(camera.quaternion.equals(quaternion));
  }
});
test('scroll speed changes wheel movement in both modes while retaining ground and distance limits', () => {
  for(const free of [false,true]){
    const slow=fixture(),normal=fixture(),fast=fixture();
    slow.nav.setScrollSpeed(0.25);fast.nav.setScrollSpeed(4);
    slow.wheel(-100,0,free);normal.wheel(-100,0,free);fast.wheel(-100,0,free);
    assert(slow.camera.position.y>normal.camera.position.y);assert(normal.camera.position.y>fast.camera.position.y);
    for(let i=0;i<100;i++)fast.wheel(-100,0,free);
    assert(fast.camera.position.y>=1.6-1e-8);
    for(let i=0;i<100;i++)fast.wheel(100,0,free);
    assert(fast.camera.position.distanceTo(fast.controls.target)<=400+1e-8);
    assert.equal(fast.nav.setScrollSpeed(NaN),1);assert.equal(fast.nav.setScrollSpeed(100),4);assert.equal(fast.nav.setScrollSpeed(-1),0.25);
  }
});
test('off-centre surface becomes the orbit pivot without a view jump or screen drift', () => {
  const {camera,controls,nav}=fixture();
  const scene=new THREE.Scene(),box=new THREE.Mesh(new THREE.BoxGeometry(4,6,4),new THREE.MeshBasicMaterial());box.position.set(8,3,5);scene.add(box);nav.setPickScene(scene);
  camera.updateMatrixWorld();const screen=box.position.clone().project(camera),bounds={left:0,top:0,width:800,height:800};
  const beforePosition=camera.position.clone(),beforeQuaternion=camera.quaternion.clone();
  const pivot=nav.beginOrbit((screen.x+1)*400,(1-screen.y)*400,bounds);
  assert(pivot.y>0);assert(camera.position.equals(beforePosition));assert(camera.quaternion.equals(beforeQuaternion));
  const anchor=pivot.clone().project(camera);nav.orbit(30,-10,800);controls.update();
  const after=pivot.clone().project(camera);assert(Math.hypot(anchor.x-after.x,anchor.y-after.y)<1e-8);
  assert(camera.position.distanceTo(beforePosition)>1);
});
test('wheel anchors the visible surface under the cursor and falls back to ground', () => {
  const {camera,controls,nav}=fixture(),scene=new THREE.Scene();
  const box=new THREE.Mesh(new THREE.BoxGeometry(10,10,10),new THREE.MeshBasicMaterial());box.position.set(8,5,5);scene.add(box);nav.setPickScene(scene);
  camera.updateMatrixWorld();const p=box.position.clone().project(camera),bounds={left:0,top:0,width:800,height:800};
  const x=(p.x+1)*400,y=(1-p.y)*400,pivot=nav.beginOrbit(x,y,bounds),before=pivot.clone().project(camera);
  const overlay=box.clone();overlay.scale.setScalar(2);overlay.userData.webSelectionOverlay=true;scene.add(overlay);
  assert(nav.beginOrbit(x,y,bounds).distanceTo(pivot)<1e-8);
  nav.zoom(-100,0,x,y,bounds);const after=pivot.clone().project(camera);
  assert(Math.hypot(before.x-after.x,before.y-after.y)<1e-8);assert(camera.position.y>=1.6);
  nav.setPickScene(new THREE.Scene());assert(Math.abs(nav.beginOrbit(400,400,bounds).y)<1e-8);
});
console.log(`${count} web navigation tests passed`);
