import test from 'node:test';import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createSceneEditState} from '../road_texture/ui/scene-edit-state.js';
test('drafts change transforms and shared materials without replacing geometry; reset and commit are distinct',async()=>{
 const scene=new THREE.Scene(),m=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.8}),g=new THREE.BoxGeometry(),a=new THREE.Mesh(g,m),b=new THREE.Mesh(g,m);a.position.set(1,2,3);scene.add(a,b);let invalidations=0;
 const controller=createSceneEditState({THREE,scene,invalidate:()=>invalidations++}),edits={objects:{[a.uuid]:{position:[7,8,9],rotation:[.1,.2,.3],scale:[2,3,4]}},materials:{[m.uuid]:{values:{color:0xff3300,roughness:.1},maps:{}}}};
 await controller.apply(edits);assert.equal(a.geometry,g);assert.equal(b.material,m);assert.equal(m.roughness,.1);assert.deepEqual(a.position.toArray(),[7,8,9]);
 await controller.reset();assert.deepEqual(a.position.toArray(),[1,2,3]);assert.equal(m.roughness,.8);
 controller.rememberObject(a);a.position.x=99;await controller.apply({objects:{[a.uuid]:{position:[99,2,3]}}});await controller.reset();assert.equal(a.position.x,1);
 await controller.commit(edits);await controller.apply({objects:{[a.uuid]:{position:[10,0,0]}},materials:{}});await controller.reset();assert.deepEqual(a.position.toArray(),[7,8,9]);assert.equal(m.roughness,.1);assert(invalidations>=5);controller.dispose();
});
test('map tiling clones textures for the edited material and can be discarded',async()=>{
 const texture=new THREE.Texture(),scene=new THREE.Scene(),a=new THREE.MeshStandardMaterial({map:texture}),b=new THREE.MeshStandardMaterial({map:texture});scene.add(new THREE.Mesh(new THREE.BoxGeometry(),a),new THREE.Mesh(new THREE.BoxGeometry(),b));const c=createSceneEditState({THREE,scene});
 await c.apply({materials:{[a.uuid]:{maps:{map:{uuid:'draft-map',source:texture.uuid,repeat:[3,4]}}}}});assert.notEqual(a.map,texture);assert.equal(b.map,texture);assert.deepEqual(a.map.repeat.toArray(),[3,4]);await c.reset();assert.equal(a.map,texture);assert.deepEqual(texture.repeat.toArray(),[1,1]);c.dispose();
});
