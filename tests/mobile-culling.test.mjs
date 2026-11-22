import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createMobileSceneCuller} from '../road_texture/ui/mobile-culling.js';
function fixture() {
 const scene=new THREE.Scene(),visible=new Map(),rows=[['near',[0,0,-20]],['far',[0,0,-1800]],['side',[1800,0,0]]];
 for(const [id,p] of rows){const root=new THREE.Group();root.userData.road_object={id};root.position.set(...p);root.add(new THREE.Mesh(new THREE.BoxGeometry(12,12,12),new THREE.MeshBasicMaterial()));scene.add(root);visible.set(id,true);}
 const selection={list:()=>rows.map(([id])=>({id})),roots:id=>[scene.children.find(r=>r.userData.road_object.id===id)],setCulled(id,v){visible.set(id,!v);}};
 const camera=new THREE.PerspectiveCamera(60,1,.1,5000);camera.position.set(0,2,0);camera.lookAt(0,2,-10);camera.updateMatrixWorld();return {scene,selection,visible,camera};
}
test('mobile culling keeps nearby objects and hides distant or off-screen cells',()=>{const f=fixture(),c=createMobileSceneCuller(THREE,f.selection,{maxDistance:900,updateInterval:50});assert.equal(c.stats.objects,3);assert.equal(c.update(100,f.camera),true);assert.equal(f.visible.get('near'),true);assert.equal(f.visible.get('far'),false);assert.equal(f.visible.get('side'),false);c.dispose();assert.equal(f.visible.get('far'),true);assert.equal(f.visible.get('side'),true);});
test('culler throttles updates and accepts a new quality distance',()=>{const f=fixture(),c=createMobileSceneCuller(THREE,f.selection,{updateInterval:120});assert.equal(c.update(100,f.camera),true);assert.equal(c.update(150,f.camera),false);c.setMaxDistance(700);assert.equal(c.stats.maxDistance,700);assert.equal(c.update(230,f.camera),true);c.dispose();});
