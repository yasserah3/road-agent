import test from 'node:test';import assert from 'node:assert/strict';import {registerHooks} from 'node:module';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {accelerateWebPicking} from '../road_texture/ui/web-picking.js';
import {captureWebScene} from '../road_texture/ui/web-export.js';
import {indexSceneObjects,entityFromHit} from '../road_texture/ui/web-selection.js';
registerHooks({resolve(specifier,context,next){if(specifier==='three')return {url:new URL('../road_texture/ui/vendor/three/three.module.min.js',import.meta.url).href,shortCircuit:true};return next(specifier,context);}});
const bvh=await import('../road_texture/ui/vendor/three-mesh-bvh/index.module.js');
test('spatial picking preserves triangle order and the nearest hit',async()=>{
 const geometry=new THREE.PlaneGeometry(100,100,128,128),mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial());mesh.updateMatrixWorld(true);
 const before=geometry.index.array.slice(),ray=new THREE.Raycaster(new THREE.Vector3(1,2,10),new THREE.Vector3(0,0,-1));ray.firstHitOnly=true;
 const expected=ray.intersectObject(mesh)[0];assert.equal(await accelerateWebPicking(mesh,bvh),1);
 const actual=ray.intersectObject(mesh)[0];assert(actual.point.distanceTo(expected.point)<1e-9);assert.deepEqual(geometry.index.array,before);
});
test('464 copies with a shared source ID retain separate exported identities',async()=>{
 const scene=new THREE.Scene();for(const copy of Array.from({length:464},(_,i)=>'copy_'+i)){const root=new THREE.Group();root.userData.road_object={id:'source',copy_id:copy,kind:'building',scene_role:'building',name:copy};root.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()));scene.add(root);}
 const index=indexSceneObjects(scene);assert.equal(index.size,464);
 assert.equal(entityFromHit({object:scene.children[1].children[0]},index).info.copy_id,'copy_1');
 const state=captureWebScene(THREE,{scene,world:scene,camera:new THREE.PerspectiveCamera(),controls:{target:new THREE.Vector3()},renderer:{toneMappingExposure:1}});
 assert.equal(state.exportStats.selectableObjects,464);const restored=await new THREE.ObjectLoader().parseAsync(state.scene);assert.equal(indexSceneObjects(restored).size,464);
});

test('different original objects with colliding IDs remain independently selectable',()=>{
 const scene=new THREE.Scene();for(const object_id of ['source_a','source_b']){const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());mesh.userData.road_object={id:'shared',object_id,kind:'building'};scene.add(mesh);}
 const index=indexSceneObjects(scene);assert.equal(index.size,2);assert.equal(entityFromHit({object:scene.children[1]},index).info.object_id,'source_b');
});
