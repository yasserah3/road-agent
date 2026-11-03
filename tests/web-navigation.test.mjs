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
console.log(`${count} web navigation tests passed`);
