import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {captureWebScene,unpackImages,buildWebHTML} from '../road_texture/ui/web-export.js';
import {replaceWebScene} from '../road_texture/ui/web-scene-update.js';
import {createLocalMaterialEditor} from '../road_texture/ui/local-materials.js';
import {createWebNavigation} from '../road_texture/ui/web-navigation.js';
import {applySurfaceRelief} from '../road_texture/ui/surface-relief.js';
import {captureBakedLight,restoreBakedLight} from '../road_texture/ui/web-lighting.js';

test('live replacement retains scene/canvas ownership, replaces geometry/lights and releases old resources',async()=>{
 const scene=new THREE.Scene(),old=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial()),disposed=[];scene.add(old);old.geometry.addEventListener('dispose',()=>disposed.push('geometry'));old.material.addEventListener('dispose',()=>disposed.push('material'));
 const fresh=new THREE.Scene(),building=new THREE.Mesh(new THREE.BoxGeometry(4,12,6),new THREE.MeshStandardMaterial({color:'#c77445'}));building.name='New building';building.position.set(20,6,8);fresh.add(building);const sun=new THREE.DirectionalLight(0xffffff,4);sun.position.set(12,25,6);fresh.add(sun,sun.target);fresh.background=new THREE.Color('#b8dfff');
 const camera=new THREE.PerspectiveCamera(55,1,.2,5000);camera.position.set(30,25,40);const state=captureWebScene(THREE,{scene:fresh,world:building,camera,controls:{target:new THREE.Vector3(20,6,8)},renderer:{toneMappingExposure:1.4}}),original=JSON.stringify(state);
 let swap=0;const result=await replaceWebScene(THREE,scene,state,unpackImages,()=>{assert.equal(scene.children[0],old);assert.equal(disposed.length,0);swap++;});assert.equal(result,scene);assert.equal(swap,1);assert.deepEqual(disposed.sort(),['geometry','material']);assert(!scene.children.includes(old));assert.deepEqual(scene.getObjectByName('New building').position.toArray(),[20,6,8]);const light=scene.children.find(n=>n.isDirectionalLight);assert.equal(light.intensity,4);assert(scene.getObjectByProperty('uuid',light.target.uuid));assert.equal(JSON.stringify(state),original);
 await assert.rejects(replaceWebScene(THREE,scene,{format:'invalid'},unpackImages),/Invalid/);assert(scene.getObjectByName('New building'));
});

test('linked navigation accepts new ground/bounds without losing scroll speed',()=>{
 const camera=new THREE.PerspectiveCamera(),controls={target:new THREE.Vector3(),update(){}};camera.position.set(0,5,10);const n=createWebNavigation(THREE,camera,controls,{maxDistance:100});n.setScrollSpeed(2.5);n.configure({groundY:20,maxDistance:700});n.constrain();assert.equal(n.maxDistance,700);assert.equal(controls.maxDistance,700);assert.equal(n.scrollSpeed,2.5);assert(camera.position.y>=20.6);
});

test('linked HTML slots include every mesh material and preview geometry is isolated from the original',async()=>{
 const group=new THREE.Group(),shared=new THREE.MeshStandardMaterial({name:'Shared render'}),other=new THREE.MeshStandardMaterial({name:'Glass'});const a=new THREE.Mesh(new THREE.BoxGeometry(),shared),b=new THREE.Mesh(new THREE.BoxGeometry(),shared),c=new THREE.Mesh(new THREE.PlaneGeometry(),other);group.add(a,b,c);const editor=createLocalMaterialEditor(THREE,group);assert.equal(editor.catalog().slots.length,2);assert.equal(editor.catalog().slots[0].pieces,2);const preview=editor.preview();assert.notEqual(preview.children[0].geometry,a.geometry);assert.notEqual(preview.children[0].material,a.material);assert.equal(preview.children[2].material.userData.preview_slot,1);preview.children[0].geometry.translate(100,0,0);assert.equal(a.geometry.getAttribute('position').getX(0),.5);await editor.assign(0,null);assert.equal(a.material,shared);assert.equal(b.material,shared);
});

test('layout parallax metadata, texture and shader travel with an HTML snapshot',async()=>{
 const pixels=new Uint8Array([255,180,120,255]),map=new THREE.DataTexture(pixels,1,1),packed=new THREE.DataTexture(pixels.slice(),1,1);map.needsUpdate=packed.needsUpdate=true;const material=new THREE.MeshStandardMaterial({map,roughnessMap:packed});material.userData={layout_surface:true,relief:{depth_m:.035,index:9}};const world=new THREE.Mesh(new THREE.PlaneGeometry(8,8),material),scene=new THREE.Scene();scene.add(world);const camera=new THREE.PerspectiveCamera();const state=captureWebScene(THREE,{scene,world,camera,controls:{target:new THREE.Vector3()},renderer:{toneMappingExposure:1}});const restored=await new THREE.ObjectLoader().parseAsync(unpackImages(structuredClone(state.scene))),m=restored.children[0].material;assert.equal(m.userData.surface_relief.depth_m,.035);assert(m.roughnessMap);applySurfaceRelief(THREE,m,m.roughnessMap,.035);const shader={uniforms:{},fragmentShader:'#include <map_fragment>\n#include <normal_fragment_maps>\n#include <roughnessmap_fragment>'};m.onBeforeCompile(shader);assert.equal(shader.uniforms.layoutDepth.value,.035);assert.match(shader.fragmentShader,/for\(int i=0;i<64;i\+\+\)/);assert.match(shader.fragmentShader,/texture2D\(layoutHeight,uv\)\.b/,'older surfaces keep their blue-channel height');assert(!shader.fragmentShader.includes('vNormalMapUv'));const html=buildWebHTML(state,{});assert(html.includes('layout-parallax-v4-'));assert(!html.includes('REPLACE_WEB_SCENE'));assert(!html.includes('APPLY_SURFACE_RELIEF'));const runtime=html.match(/<script>\(([\s\S]+)\)\(\);<\/script>/)[1];new Function('return ('+runtime+')');
});

test('local UDIM assignment changes only the selected slot and restores shared original UVs',async()=>{
 const geometry=new THREE.PlaneGeometry(4,4),originalUV=Array.from(geometry.getAttribute('uv').array),a=new THREE.MeshStandardMaterial({name:'A'}),b=new THREE.MeshStandardMaterial({name:'B'}),root=new THREE.Group();root.add(new THREE.Mesh(geometry,a),new THREE.Mesh(geometry,a),new THREE.Mesh(new THREE.PlaneGeometry(),b));
 class Loader{async loadAsync(){const texture=new THREE.DataTexture(new Uint8Array([255,100,30,255]),1,1);texture.needsUpdate=true;return texture;}}
 const editor=createLocalMaterialEditor({...THREE,TextureLoader:Loader},root),meta={id:'abcdef123456',name:'Tile atlas',kind:'udim',columns:2,rows:1,channels:['base_color','metallic_roughness','normal','specular','ambient_occlusion'],input_channels:[]};
 await editor.assign(0,meta);assert.equal(root.children[0].material,root.children[1].material);assert.equal(root.children[2].material,b);assert.equal(root.children[0].material.map.flipY,false);assert.equal(root.children[0].material.map.colorSpace,THREE.SRGBColorSpace);assert(root.children[0].material.specularColorMap);assert(root.children[0].material.aoMap);assert.equal(Math.max(...Array.from(root.children[0].geometry.getAttribute('uv').array).filter((_,i)=>i%2===0)),.5);assert.deepEqual(Array.from(geometry.getAttribute('uv').array),originalUV);
 await editor.assign(0,null);assert.equal(root.children[0].geometry,geometry);assert.equal(root.children[1].geometry,geometry);assert.equal(root.children[0].material,a);
});

test('linked baked lighting restores exact map values and re-exports without a GPU readback',()=>{
 const values=new Uint16Array([1,12000,15360,15360]),pixels=Buffer.from(values.buffer).toString('base64'),map={width:1,height:1,type:THREE.HalfFloatType,array:'Uint16Array',pixels},source={time:'day',vertex:'vertex code',fragment:'fragment code',map,matrix:new THREE.Matrix4().toArray(),tol:[.03,.06,2,0],walls:{map:{...map},pos:[1,2,3],mats:[new THREE.Matrix4().toArray()],rects:[[0,0,1,1]]}};
 const restored=restoreBakedLight(THREE,source);assert.deepEqual([...restored.map.texture.image.data],[...values]);assert.equal(restored.base,2);const packed=captureBakedLight(THREE,{readRenderTargetPixels(){throw new Error('Imported bake should not read a render target.');}},restored,source.vertex,source.fragment);assert.deepEqual(packed,source);restored.map.dispose();restored.walls.map.dispose();
});
