import test from 'node:test';import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createReflectionProbes} from '../road_texture/ui/reflection-probes.js';
import {captureWebScene,buildWebHTML} from '../road_texture/ui/web-export.js';
function fixture(){let disposed=0,created=0;class PMREM{fromEquirectangular(){created++;return {texture:{image:{width:768,height:1024}},dispose(){disposed++;}};}dispose(){}}
 const scene=new THREE.Scene(),material=new THREE.MeshStandardMaterial(),mesh=new THREE.Mesh(new THREE.BoxGeometry(),material);scene.add(mesh);
 return {scene,material,engine:createReflectionProbes({...THREE,PMREMGenerator:PMREM},{scene,renderer:{}}),get created(){return created;},get disposed(){return disposed;}};
}
const asset={pixels:btoa(String.fromCharCode(...new Uint8Array(64*32*4*2))),width:64,height:32,type:THREE.HalfFloatType,array:'Uint16Array'};
const probe={id:'one',sky:'sky',position:[0,1,0],radius:10,strength:1};
test('HDRIs are prepared once and shared; radius changes update uniforms without recapturing',()=>{
 const f=fixture();f.engine.set([probe,{...probe,id:'two',position:[20,1,0]}],{sky:asset});assert.equal(f.created,1);
 const shader={uniforms:{},vertexShader:'#include <project_vertex>',fragmentShader:'#include <envmap_physical_pars_fragment>'};f.material.onBeforeCompile(shader);
 assert.equal(shader.uniforms.rpRadius0.value,10);assert(shader.fragmentShader.includes('smoothstep'));assert(shader.vertexShader.includes('instanceMatrix'));
 f.engine.move('one',[4,5,6]);assert.deepEqual(shader.uniforms.rpCenter0.value.toArray(),[4,5,6]);assert.equal(f.created,1);
 f.engine.adjust('one',{radius:25,rotation:90});assert.equal(shader.uniforms.rpRadius0.value,25);assert.equal(shader.uniforms.rpRotation0.value,Math.PI/2);assert.equal(f.created,1);
 assert(shader.fragmentShader.includes('rp_bilinearCubeUV( envMap, sampleDir, mipInt, rpWidth, rpHeight, rpMip )'));
 f.engine.set([{...probe,radius:20,enabled:false}],{sky:asset});assert.equal(f.created,1);assert.equal(shader.uniforms.rpRadius0.value,0);
 f.engine.set([],{sky:asset});assert.equal(f.disposed,1);f.engine.dispose();
});
test('invalid radius and more than four probes fail explicitly',()=>{
 const f=fixture();assert.throws(()=>f.engine.set([{...probe,radius:NaN}],{}),/Invalid/);assert.throws(()=>f.engine.set(Array.from({length:5},()=>probe),{}),/four/);f.engine.dispose();
});
test('portable export embeds probe effects while editor helpers stay out of the scene',()=>{
 const scene=new THREE.Scene(),world=new THREE.Group();world.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial()));scene.add(world);
 const helper=new THREE.Mesh(new THREE.SphereGeometry(),new THREE.MeshBasicMaterial({wireframe:true}));helper.userData.reflectionProbeHelper=true;scene.add(helper);
 const state=captureWebScene(THREE,{scene,world,camera:new THREE.PerspectiveCamera(),controls:{target:new THREE.Vector3()},renderer:{toneMappingExposure:1},packMeshes:false});
 state.reflectionProbes={probes:[probe],assets:{sky:asset}};assert(!JSON.stringify(state.scene).includes('reflectionProbeHelper'));
 const html=buildWebHTML(state,{});assert(html.includes('createReflectionProbes'));assert(!html.includes('CREATE_REFLECTION_PROBES'));assert(html.includes('"reflectionProbes"'));
});
test('a captured probe is parallax-corrected on its sphere; captures render without any probe',()=>{
 const f=fixture();f.engine.set([{...probe,source:'capture',sky:'capture:one'}],{'capture:one':asset});
 const shader={uniforms:{},vertexShader:'#include <project_vertex>',fragmentShader:'#include <envmap_physical_pars_fragment>'};f.material.onBeforeCompile(shader);
 assert.equal(shader.uniforms.rpParallax0.value,1);assert.match(shader.fragmentShader,/rpParallax0>\.5/);
 f.engine.suspend(true);assert.equal(shader.uniforms.rpRadius0.value,0);f.engine.suspend(false);assert.equal(shader.uniforms.rpRadius0.value,10);
 f.engine.set([probe],{sky:asset});assert.equal(shader.uniforms.rpParallax0.value,0,'an HDRI is infinitely far: no parallax');
});
test('a captured reflection bends round where it was captured, not where the probe was moved since',()=>{
 const f=fixture();f.engine.set([{...probe,source:'capture',sky:'capture:one',captured_at:[5,2,5]}],{'capture:one':asset});
 const shader={uniforms:{},vertexShader:'#include <project_vertex>',fragmentShader:'#include <envmap_physical_pars_fragment>'};f.material.onBeforeCompile(shader);
 assert.deepEqual(shader.uniforms.rpOrigin0.value.toArray(),[5,2,5]);assert.deepEqual(shader.uniforms.rpCenter0.value.toArray(),[0,1,0]);
 f.engine.move('one',[9,1,9]);assert.deepEqual(shader.uniforms.rpOrigin0.value.toArray(),[5,2,5],'moving does not move the photo');
 assert.match(shader.fragmentShader,/rpWorld-rpOrigin0/);
});
