import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {applySceneLayerMaterialOverrides} from '../road_texture/ui/scene-layer-material-overrides.js';

test('layer overrides affect every material on only the selected imported object and keep maps',()=>{
 const root=new THREE.Group(),a=new THREE.Group(),b=new THREE.Group();
 a.userData.road_object={copy_id:'layer-a'};b.userData.road_object={copy_id:'layer-b'};
 const texture=new THREE.Texture(),first=new THREE.MeshStandardMaterial({map:texture,roughness:.25,metalness:.1}),second=new THREE.MeshStandardMaterial({roughness:.8,metalness:.4});
 a.add(new THREE.Mesh(new THREE.BoxGeometry(),[first,second]));b.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({roughness:.7,metalness:.2})));root.add(a,b);
 const count=applySceneLayerMaterialOverrides(root,[{id:'layer-a',visible:true,material_override:{enabled:true,specular:{enabled:true,value:.3},roughness:{enabled:true,value:.9},metalness:{enabled:false,value:.6}}}]);
 assert.equal(count,2);const [one,two]=a.children[0].material;
 assert.equal(one.roughness,.9);assert.equal(two.roughness,.9);assert.equal(one.metalness,.1);assert.equal(two.metalness,.4);
 assert.equal(one.specularIntensity,.3);assert.equal(two.specularIntensity,.3);assert.equal(one.map,texture);assert.equal(two.map,null);
 assert.equal(b.children[0].material.roughness,.7);assert.equal(first.roughness,.25);assert.equal(first.metalness,.1);
});

test('disabled master or disabled individual properties leave imported materials unchanged',()=>{
 const root=new THREE.Group(),owner=new THREE.Group(),material=new THREE.MeshStandardMaterial({roughness:.2,metalness:.1});
 owner.userData.road_object={copy_id:'layer'};owner.add(new THREE.Mesh(new THREE.BoxGeometry(),material));root.add(owner);
 assert.equal(applySceneLayerMaterialOverrides(root,[{id:'layer',visible:true,material_override:{enabled:false,roughness:{enabled:true,value:.9}}}]),0);
 assert.equal(applySceneLayerMaterialOverrides(root,[{id:'layer',visible:true,material_override:{enabled:true,roughness:{enabled:false,value:.9}}}]),0);
 assert.equal(owner.children[0].material.roughness,.2);
});
