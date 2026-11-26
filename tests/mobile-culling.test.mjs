import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createMobileSceneCuller} from '../road_texture/ui/mobile-culling.js';
function fixture() {
 const scene=new THREE.Scene(),visible=new Map(),rows=[['near',[0,0,-20]],['far',[0,0,-1800]],['side',[300,0,0]]];
 for(const [id,p] of rows){const root=new THREE.Group();root.userData.road_object={id};root.position.set(...p);root.add(new THREE.Mesh(new THREE.BoxGeometry(12,12,12),new THREE.MeshBasicMaterial()));scene.add(root);visible.set(id,true);}
 const road=new THREE.Group();road.userData.rta_system_road=true;road.position.set(300,0,0);road.add(new THREE.Mesh(new THREE.BoxGeometry(80,1,8),new THREE.MeshBasicMaterial()));scene.add(road);visible.set('road',true);
 const selection={list:()=>rows.map(([id])=>({id})),roots:id=>[scene.children.find(r=>r.userData.road_object.id===id)],setCulled(id,v){visible.set(id,!v);}};
 const camera=new THREE.PerspectiveCamera(60,1,.1,5000);camera.position.set(0,2,0);camera.lookAt(0,2,-10);camera.updateMatrixWorld();return {scene,selection,visible,camera};
}
test('mobile culling evaluates the live camera immediately and hides distant or off-screen cells',()=>{
 const f=fixture(),c=createMobileSceneCuller(THREE,f.selection,{scene:f.scene,maxDistance:900,updateInterval:50});
 assert.equal(c.stats.objects,4);assert.equal(c.update(100,f.camera),true);assert.equal(c.pending,false);
 assert.equal(f.visible.get('near'),true);assert.equal(f.visible.get('far'),false);assert.equal(f.visible.get('side'),false);
 assert.equal(f.scene.children.find(r=>r.userData.rta_system_road).visible,false);
 c.dispose();assert.equal(f.visible.get('far'),true);assert.equal(f.visible.get('side'),true);assert.equal(f.scene.children.find(r=>r.userData.rta_system_road).visible,true);
});
test('camera rotation refreshes the frustum during orbit instead of waiting for a settled frame',()=>{
 const scene=new THREE.Scene(),root=new THREE.Group();root.userData.road_object={id:'turn-in'};root.position.set(18,0,-20);root.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial()));scene.add(root);
 const visible=new Map([['turn-in',true]]),selection={list:()=>[{id:'turn-in'}],roots:()=>[root],setCulled(id,hidden){visible.set(id,!hidden);}};
 const camera=new THREE.PerspectiveCamera(60,1,.1,1000);camera.position.set(0,0,0);camera.lookAt(0,0,-1);camera.updateMatrixWorld();
 // no always-kept zone (55 m), cell padding (24 m) or edge margin: this tests the frustum alone
 const c=createMobileSceneCuller(THREE,selection,{updateInterval:50,batchSize:1,nearKeep:0,padding:0,transitionDistance:0});
 assert.equal(c.update(0,camera),true);assert.equal(visible.get('turn-in'),false);
 camera.lookAt(18,0,-20);camera.updateMatrixWorld();
 assert.equal(c.update(50,camera),true);assert.equal(visible.get('turn-in'),true,'object entering the camera view is revealed during orbit');
 camera.lookAt(0,0,-1);camera.updateMatrixWorld();
 assert.equal(c.update(100,camera),true);assert.equal(visible.get('turn-in'),false,'object leaving the camera view is culled against the new pose');
 c.dispose();
});
test('three metre view-edge margin keeps nearby off-screen objects resident',()=>{
 const scene=new THREE.Scene(),root=new THREE.Group();root.userData.road_object={id:'edge'};root.position.set(60.5,0,-100);root.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial()));scene.add(root);
 const visible=new Map([['edge',true]]),selection={list:()=>[{id:'edge'}],roots:()=>[root],setCulled(id,v){visible.set(id,!v);}};
 const camera=new THREE.PerspectiveCamera(60,1,.1,1000);camera.position.set(0,0,0);camera.lookAt(0,0,-1);camera.updateMatrixWorld();
 const c=createMobileSceneCuller(THREE,selection,{updateInterval:16,transitionDistance:3});
 assert.equal(c.update(0,camera),true);assert.equal(visible.get('edge'),true);c.dispose();
});
test('culler applies large scenes in bounded batches and accepts a new quality distance',()=>{
 const f=fixture(),c=createMobileSceneCuller(THREE,f.selection,{updateInterval:50,batchSize:1});
 // three cells (the side building and the road share one): one cell per update
 assert.equal(c.stats.cells,3);
 assert.equal(c.update(0,f.camera),true);assert.equal(c.pending,true);
 assert.equal(c.update(50,f.camera),true);assert.equal(c.pending,true);
 assert.equal(c.update(100,f.camera),true);assert.equal(c.pending,false);
 c.setMaxDistance(700);assert.equal(c.stats.maxDistance,700);assert.equal(c.pending,true);
 assert.equal(c.update(200,f.camera),true);c.dispose();
});

test('paired building LOD keeps full detail in scope, a low proxy in the 3 m edge shell, then hides both',()=>{
 const stateAt=x=>{
  const scene=new THREE.Scene(),wrapper=new THREE.Group();wrapper.userData.road_object={id:'lod-building'};wrapper.position.set(x,0,-20);
  const full=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial());full.name='full';
  const low=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial());low.name='low';low.visible=false;
  wrapper.add(full,low);wrapper.userData.rta_lod_pair={full:full.uuid,low:low.uuid};scene.add(wrapper);scene.updateMatrixWorld(true);
  const selection={list:()=>[{id:'lod-building'}],roots:()=>[wrapper],setCulled:(id,hidden)=>{wrapper.visible=!hidden;}};
  const camera=new THREE.PerspectiveCamera(60,1,.1,5000);camera.position.set(0,0,0);camera.lookAt(0,0,-1);camera.updateMatrixWorld();
  const c=createMobileSceneCuller(THREE,selection,{scene,maxDistance:900,updateInterval:50,lodGrace:3});
  assert.equal(c.stats.lodPairs,1);assert.equal(c.update(100,camera),true);
  const result={full:full.visible,low:low.visible};c.dispose();return result;
 };
 assert.deepEqual(stateAt(0),{full:true,low:false});
 assert.deepEqual(stateAt(14),{full:false,low:true});
 assert.deepEqual(stateAt(20),{full:false,low:false});
});
