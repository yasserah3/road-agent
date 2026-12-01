import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {applySceneLayerMaterialOverrides,applySceneLayerLivePatch,rememberSceneLayerPoses,sceneLayerPoseMatrix} from '../road_texture/ui/scene-layer-material-overrides.js';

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

 // Turning the override off immediately restores the original materials on layer-a without touching layer-b
 const restored=applySceneLayerMaterialOverrides(root,[{id:'layer-a',visible:true,material_override:{enabled:false,specular:{enabled:true,value:.3},roughness:{enabled:true,value:.9},metalness:{enabled:false,value:.6}}}]);
 assert.equal(restored,1);
 assert.equal(a.children[0].material[0],first);
 assert.equal(a.children[0].material[1],second);
});

test('disabled master or disabled individual properties leave imported materials unchanged',()=>{
 const root=new THREE.Group(),owner=new THREE.Group(),material=new THREE.MeshStandardMaterial({roughness:.2,metalness:.1});
 owner.userData.road_object={copy_id:'layer'};owner.add(new THREE.Mesh(new THREE.BoxGeometry(),material));root.add(owner);
 assert.equal(applySceneLayerMaterialOverrides(root,[{id:'layer',visible:true,material_override:{enabled:false,roughness:{enabled:true,value:.9}}}]),0);
 assert.equal(applySceneLayerMaterialOverrides(root,[{id:'layer',visible:true,material_override:{enabled:true,roughness:{enabled:false,value:.9}}}]),0);
 assert.equal(owner.children[0].material.roughness,.2);
});

test('applySceneLayerLivePatch updates position, rotation, scale, visibility, and overrides immediately for only the target object',()=>{
 const root=new THREE.Group();
 // Native GLB style: wrapper has identity matrix, child mesh has initial pose baked into its matrix
 const wrapperA=new THREE.Group();
 wrapperA.userData.road_object={copy_id:'layer-a',name:'Building A',scene_role:'building',kind:'building'};
 const childA=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({roughness:.6}));
 const initLayerA={id:'layer-a',name:'Building A',role:'building',visible:true,position:[10,0,-20],rotation_deg:0,scale:1,material_override:{enabled:false}};
 childA.applyMatrix4(sceneLayerPoseMatrix(initLayerA));
 wrapperA.add(childA);

 const wrapperB=new THREE.Group();
 wrapperB.userData.road_object={copy_id:'layer-b',name:'Building B',scene_role:'building',kind:'building'};
 const childB=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial({roughness:.5}));
 const initLayerB={id:'layer-b',name:'Building B',role:'building',visible:true,position:[-5,2,15],rotation_deg:0,scale:1};
 childB.applyMatrix4(sceneLayerPoseMatrix(initLayerB));
 wrapperB.add(childB);

 root.add(wrapperA,wrapperB);
 rememberSceneLayerPoses(root,[initLayerA,initLayerB]);

 // Move Building A to [25, 3, -40], rotate 90 deg, scale 2x, and enable roughness override 0.15
 const res=applySceneLayerLivePatch(root,{
  id:'layer-a',name:'Tower A',role:'building',visible:true,
  position:[25,3,-40],rotation_deg:90,scale:2,
  material_override:{enabled:true,roughness:{enabled:true,value:.15},specular:{enabled:false,value:.5},metalness:{enabled:false,value:0}}
 });
 assert.equal(res.found,1);
 childA.updateWorldMatrix(true,false);
 const worldOriginA=new THREE.Vector3(0,0,0).applyMatrix4(childA.matrixWorld);
 assert.ok(Math.abs(worldOriginA.x-25)<1e-4);
 assert.ok(Math.abs(worldOriginA.y-3)<1e-4);
 assert.ok(Math.abs(worldOriginA.z - -40)<1e-4);
 assert.ok(Math.abs(wrapperA.scale.x-2)<1e-4);
 assert.equal(childA.material.roughness,.15);
 assert.equal(wrapperA.userData.road_object.name,'Tower A');

 // Building B was untouched
 childB.updateWorldMatrix(true,false);
 const worldOriginB=new THREE.Vector3(0,0,0).applyMatrix4(childB.matrixWorld);
 assert.ok(Math.abs(worldOriginB.x - -5)<1e-4);
 assert.equal(childB.material.roughness,.5);
});

import {applyOriginalMaterialValues} from '../road_texture/ui/original-material-values.js';

test('applyOriginalMaterialValues updates all instances sharing originalKey when objectId is omitted',()=>{
 const root=new THREE.Group();
 const mk=(oid,key,r)=>{
  const g=new THREE.Group();g.userData.road_object={object_id:oid};
  const m=new THREE.MeshStandardMaterial({roughness:r});
  m.userData={original_material:{key}};
  g.add(new THREE.Mesh(new THREE.BoxGeometry(),m));
  return g;
 };
 const a=mk('obj1','shared-mat',0.8),b=mk('obj2','shared-mat',0.8),c=mk('obj3','other-mat',0.8);
 root.add(a,b,c);

 // Single-object edit updates only obj1
 applyOriginalMaterialValues(THREE,root,{objectId:'obj1',slot:0,originalKey:'shared-mat',values:{roughness:0.25,metallic:0,normal_scale:1,occlusion_strength:1,alpha_mode:'OPAQUE',alpha_cutoff:.5,double_sided:false}});
 assert.equal(a.children[0].material.roughness,0.25);
 assert.equal(b.children[0].material.roughness,0.8);

 // Apply-to-all (objectId omitted) updates both obj1 and obj2, leaving obj3 untouched
 applyOriginalMaterialValues(THREE,root,{slot:0,originalKey:'shared-mat',values:{roughness:0.1,metallic:0,normal_scale:1,occlusion_strength:1,alpha_mode:'OPAQUE',alpha_cutoff:.5,double_sided:false}});
 assert.equal(a.children[0].material.roughness,0.1);
 assert.equal(b.children[0].material.roughness,0.1);
 assert.equal(c.children[0].material.roughness,0.8);
});
