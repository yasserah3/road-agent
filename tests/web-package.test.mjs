import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {captureWebScene,packWebMeshes,unpackMeshes} from '../road_texture/ui/web-export.js';
import {planWebPackage,buildWebPackage,splitWebPackageMeshes} from '../road_texture/ui/web-package.js';
import {readWebState} from '../road_texture/ui/web-state.js';
import {indexSceneObjects,entityFromHit} from '../road_texture/ui/web-selection.js';
const capture=world=>captureWebScene(THREE,{world,scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),controls:{target:new THREE.Vector3()},renderer:{toneMappingExposure:1}});
async function files(zip){const bytes=new Uint8Array(await zip.arrayBuffer()),view=new DataView(bytes.buffer),out=new Map();let at=0;while(view.getUint32(at,true)===0x04034b50){const size=view.getUint32(at+18,true),n=view.getUint16(at+26,true),extra=view.getUint16(at+28,true),path=new TextDecoder().decode(bytes.subarray(at+30,at+30+n));out.set(path,new TextDecoder().decode(bytes.subarray(at+30+n+extra,at+30+n+extra+size)));at+=30+n+extra+size;}return out;}
async function read(file){const context={};vm.runInNewContext(file,{window:context});const {header,parts}=context.__roadResource;return (await readWebState({getElementById:id=>({textContent:id==='road-scene'?JSON.stringify(header):parts[Number(id.slice(13))]})})).value;}

test('folder viewer restores external libraries into the JSON payload before cache-aware startup',async()=>{
 const world=new THREE.Group();world.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()));
 const libs={core:'core-source',three:'three-source',controls:'controls-source'},entries=await files(await buildWebPackage(capture(world),libs));
 const viewer=entries.get('ui/viewer.js'),prefix=viewer.slice(0,viewer.indexOf('\n'));
 const node={textContent:''};const context={window:{},document:{getElementById:id=>{assert.equal(id,'road-libraries');return node;}}};
 vm.runInNewContext(entries.get('ui/libraries.js'),context);vm.runInNewContext(prefix,context);
 assert.deepEqual(JSON.parse(node.textContent),libs);
 assert(viewer.indexOf("textContent=JSON.stringify(window.__roadLibraries)")<viewer.indexOf('async function viewerRuntime'));
});
test('folder export stores shared assets once and every building is independently pickable',async()=>{
 const world=new THREE.Group(),geometry=new THREE.BoxGeometry(2,4,2),material=new THREE.MeshBasicMaterial();for(let i=0;i<464;i++){const root=new THREE.Group();root.userData.road_object={id:'source',copy_id:'copy_'+i,name:'Villa '+i,kind:'building',scene_role:'building'};root.position.set(i*4,0,0);root.add(new THREE.Mesh(geometry,material));world.add(root);}
 const state=capture(world),plan=planWebPackage(state);assert.equal(plan.resources.filter(r=>r.kind==='geometries').length,1);assert.equal(plan.resources.filter(r=>r.kind==='materials').length,1);assert.equal(plan.patches.flat().length,464);
 const restored=await new THREE.ObjectLoader().parseAsync(plan.initial.scene),loader=new THREE.ObjectLoader(),geometries=loader.parseGeometries(state.scene.geometries,{}),materials=loader.parseMaterials(state.scene.materials,{});
 for(const patch of plan.patches)for(const item of patch)restored.getObjectByProperty('uuid',item.parent).add(loader.parseObject(item.object,geometries,materials,{},{}));
 restored.updateMatrixWorld(true);const index=indexSceneObjects(restored);assert.equal(index.size,464);
 for(let i=0;i<464;i++){const hits=new THREE.Raycaster(new THREE.Vector3(i*4,10,0),new THREE.Vector3(0,-1,0)).intersectObject(restored);assert.equal(entityFromHit(hits[0],index).info.copy_id,'copy_'+i);}
 const zip=await buildWebPackage(state,{}),entries=await files(zip);assert(entries.has('road-scene.html'));assert(entries.has('ui/styles.css'));assert(entries.has('ui/viewer.js'));assert(!entries.get('road-scene.html').includes('Villa 463'));assert(!entries.get('road-scene.html').includes('gzip-json-records'));
 const resource=[...entries].find(([name])=>name.startsWith('objects/'));assert((await read(resource[1])).uuid);
});
test('large mesh patches preserve triangle count, UVs, material groups and source geometry',async()=>{
 const world=new THREE.Group(),geometry=new THREE.PlaneGeometry(100,100,128,128);geometry.clearGroups();geometry.addGroup(0,128*128*3,0);geometry.addGroup(128*128*3,128*128*3,1);const mesh=new THREE.Mesh(geometry,[new THREE.MeshBasicMaterial(),new THREE.MeshBasicMaterial()]);mesh.position.set(10,20,30);world.add(mesh);
 const sourceIndex=geometry.index.array.slice(),state=capture(world);assert(splitWebPackageMeshes(THREE,state,4000)>1);assert.deepEqual(geometry.index.array,sourceIndex);assert.equal(mesh.geometry,geometry);
 await packWebMeshes(state);const json=structuredClone(state.scene);await unpackMeshes(json);const restored=await new THREE.ObjectLoader().parseAsync(json);let triangles=0,groups=0;restored.traverse(n=>{if(!n.isMesh)return;triangles+=n.geometry.index.count/3;groups+=n.geometry.groups.length;assert(n.geometry.attributes.uv);assert(n.geometry.index.count/3<=4000);});assert.equal(triangles,128*128*2);assert(groups>=2);assert.deepEqual(restored.children[0].children[0].position.toArray(),[10,20,30]);
});

test('mesh-owned building identities survive deferred patches and detail assets are external',async()=>{
 const world=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());mesh.userData.road_object={id:'building',kind:'building',copy_id:'copy'};world.add(mesh);const state=capture(world);state.floorImages={floor:'a-large-floor-image'};state.floorCatalog={object:{floors:[]}};
 const plan=planWebPackage(state);assert.equal(plan.initial.progressivePackage,true);assert.equal(plan.patches[0][0].object.userData.road_object.copy_id,'copy');
 const entries=await files(await buildWebPackage(state,{})),boot=entries.get('ui/package.js'),manifest=JSON.parse(boot.slice('window.__roadPackage='.length,boot.indexOf(';'))),initial=await read(entries.get(manifest.initial));assert.deepEqual(initial.floorImages,{});assert.deepEqual(initial.floorCatalog,{});const detail=manifest.details.find(d=>d.kind==='floorImages');assert.deepEqual(await read(entries.get(detail.path)),state.floorImages);
});
