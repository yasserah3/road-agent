import test from 'node:test';import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {captureWebScene,unpackImages} from '../road_texture/ui/web-export.js';

test('exports the working renderer depth mode and preserves surface offsets',async()=>{
 const scene=new THREE.Scene(),world=new THREE.Group();scene.add(world);
 const material=new THREE.MeshBasicMaterial({color:0xff0000,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-4});world.add(new THREE.Mesh(new THREE.PlaneGeometry(5,5),material));
 const args={scene,world,camera:new THREE.PerspectiveCamera(),controls:{target:new THREE.Vector3()},renderer:{toneMappingExposure:1,capabilities:{reversedDepthBuffer:false}}};
 const state=captureWebScene(THREE,args);assert.equal(state.rendering.depthMode,'standard');
 const restored=await new THREE.ObjectLoader().parseAsync(unpackImages(state.scene));const copy=restored.children[0].children[0].material;
 assert.equal(copy.polygonOffset,true);assert.equal(copy.polygonOffsetFactor,-1);assert.equal(copy.polygonOffsetUnits,-4);
 assert.equal(captureWebScene(THREE,{...args,renderer:{toneMappingExposure:1,capabilities:{reversedDepthBuffer:true}}}).rendering.depthMode,'reversed');
});
