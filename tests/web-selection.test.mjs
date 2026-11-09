import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {sanitizeObjectInfo,indexSceneObjects,entityFromHit,objectBounds,createSelectionHighlight,setupWebSelection} from '../road_texture/ui/web-selection.js';
import {captureWebScene,unpackImages} from '../road_texture/ui/web-export.js';
let count=0;async function test(name,run){await run();count++;console.log('PASS '+name);}
function building(id,x){const group=new THREE.Group();group.position.set(x,0,0);group.userData={road_object:{id,name:'Villa <script>text</script>',kind:'building',building:'source1',size_m:[4,6,8],storeys:2,rooms:5,private_path:'do not export'},private_cache:'private'};const mesh=new THREE.Mesh(new THREE.BoxGeometry(4,6,8),new THREE.MeshStandardMaterial());mesh.position.y=3;group.add(mesh);return group;}
const scene=new THREE.Scene(),world=new THREE.Group();scene.add(world);const a=building('copy-a',0),b=building('copy-b',20);world.add(a,b);scene.updateMatrixWorld(true);
await test('copies remain distinct and clicking any child resolves to its whole building',()=>{
 const index=indexSceneObjects(scene);assert.equal(index.size,2);
 assert.equal(entityFromHit({object:a.children[0]},index).info.id,'copy-a');assert.equal(entityFromHit({object:b.children[0]},index).info.id,'copy-b');
 assert.equal(entityFromHit({object:new THREE.Mesh()},index),null);
 const bounds=objectBounds(THREE,index.get('copy-b'));assert.deepEqual(bounds.getSize(new THREE.Vector3()).toArray(),[4,6,8]);assert.equal(bounds.getCenter(new THREE.Vector3()).x,20);
});
await test('export preserves only the explicit safe information and leaves the live scene untouched',async()=>{
 const camera=new THREE.PerspectiveCamera();camera.position.set(0,20,30);
 const state=captureWebScene(THREE,{scene,world,camera,controls:{target:new THREE.Vector3()},renderer:{toneMappingExposure:1}});
 const restored=await new THREE.ObjectLoader().parseAsync(unpackImages(state.scene)),index=indexSceneObjects(restored);
 assert.equal(index.size,2);assert.equal(index.get('copy-a').info.storeys,2);assert.equal(index.get('copy-a').info.rooms,5);
 assert(!JSON.stringify(state).includes('private_path'));assert(!JSON.stringify(state).includes('private_cache'));assert.equal(a.userData.private_cache,'private');
 assert.equal(index.get('copy-a').info.name,'Villa <script>text</script>');
});
await test('incomplete or invalid metadata never becomes a guessed building',()=>{
 assert.equal(sanitizeObjectInfo(null),null);assert.equal(sanitizeObjectInfo({name:'Villa'}),null);
 const info=sanitizeObjectInfo({id:'model',kind:'tree',size_m:[NaN,-2,5],rooms:Infinity,storeys:-1});
 assert.equal(info.kind,'object');assert(!info.size_m);assert(!('rooms' in info));assert(!('storeys' in info));
 const hidden=building('hidden',40);hidden.visible=false;scene.add(hidden);assert.equal(indexSceneObjects(scene).size,2);
});
await test('emissive selection follows every mesh and transform without changing source materials',()=>{
 const root=building('shape',15),roof=new THREE.Mesh(new THREE.ConeGeometry(4,3,4),new THREE.MeshStandardMaterial());roof.position.y=7;root.add(roof);root.rotation.y=0.6;
 const stage=new THREE.Scene();stage.position.x=5;stage.add(root);stage.updateMatrixWorld(true);
 const original=root.children.map(mesh=>mesh.material),geometries=root.children.map(mesh=>mesh.geometry),highlight=createSelectionHighlight(THREE,stage);
 highlight.show({roots:[root]});assert.equal(highlight.group.children.length,2);
 highlight.group.children.forEach((overlay,i)=>{
  assert.equal(overlay.geometry,geometries[i]);assert(overlay.matrixWorld.equals(root.children[i].matrixWorld));
  assert.equal(overlay.material.emissive.getHex(),0x0066ff);assert.equal(overlay.material.emissiveIntensity,1.5);assert(overlay.material.transparent);
  assert.equal(root.children[i].material,original[i]);assert.notEqual(overlay.material,original[i]);assert(overlay.userData.webSelectionOverlay);
 });
 let disposed=0;highlight.group.children[0].material.addEventListener('dispose',()=>disposed++);
 highlight.clear();assert.equal(disposed,1);assert.equal(highlight.group.children.length,0);assert.equal(root.children[0].material,original[0]);
});
await test('first building click waits for hero completion before a second click can select floors',async()=>{
 const oldDocument=globalThis.document,oldWindow=globalThis.window,elements=new Map(),events=[],pending=[];
 class Element{constructor(){this.children=[];}append(...nodes){this.children.push(...nodes);}replaceChildren(){this.children=[];}setAttribute(){}removeAttribute(){}addEventListener(){}}
 globalThis.document={getElementById:id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);},createElement:()=>new Element()};
 globalThis.window={addEventListener(){},dispatchEvent:event=>events.push(event)};
 try{
  const scene=new THREE.Scene();scene.add(building('A',0),building('B',20));scene.updateMatrixWorld(true);
  const api=setupWebSelection({THREE,scene,camera:new THREE.PerspectiveCamera(),renderer:{domElement:new Element()},onSelect:()=>new Promise(resolve=>pending.push(resolve))});
  assert(api.select('A'));assert(api.isFocusing);assert.equal(events.at(-1).detail.floors_ready,false);assert.equal(api.select('A'),false);
  pending.shift()(true);await Promise.resolve();assert.equal(api.isFocusing,false);assert.equal(events.at(-1).type,'road-building-focused');
  assert(api.select('A'));assert.equal(events.at(-1).detail.floors_ready,true);assert.equal(pending.length,0);
  api.select('B');api.clear();const before=events.length;pending.shift()(true);await Promise.resolve();assert.equal(events.length,before);assert.equal(api.selected,null);
 }finally{globalThis.document=oldDocument;globalThis.window=oldWindow;}
});
console.log(`${count} web selection tests passed`);
