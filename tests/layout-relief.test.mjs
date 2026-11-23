import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {captureWebScene} from '../road_texture/ui/web-export.js';
import {applySurfaceRelief} from '../road_texture/ui/surface-relief.js';
import { isImportedObjectMesh, markImportedAssetRoot, markImportedSceneRoot, collectEditableObjects } from '../road_texture/ui/road-material-scope.js';

test('assets appended through the 3D tab are excluded from road material processing', () => {
  const root = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({color: 0x7b6543, roughness: 0.92});
  material.name = 'Road_asphalt';
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), material);
  root.add(mesh);

  markImportedAssetRoot(root);
  assert.equal(root.userData.rta_imported_asset, true);
  assert.equal(isImportedObjectMesh(mesh, root), true, 'the appended asset root protects every descendant mesh');

  const generated = new THREE.Group();
  const generatedMesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial());
  generated.add(generatedMesh);
  assert.equal(isImportedObjectMesh(generatedMesh, generated), false, 'generated road geometry remains eligible for road processing');
  const objectRoot = new THREE.Group();
  objectRoot.userData.road_object = {object_id: 'asset-1'};
  const objectMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  objectRoot.add(objectMesh);
  assert.equal(isImportedObjectMesh(objectMesh, objectRoot), true, 'existing linked object wrappers remain protected');

  const roadObjectsRoot = new THREE.Group();
  roadObjectsRoot.userData.roadObjects = 'collection-1';
  const roadObjectMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  roadObjectsRoot.add(roadObjectMesh);
  assert.equal(isImportedObjectMesh(roadObjectMesh, roadObjectsRoot), true, 'road-object collections remain protected');
  const importedScene = new THREE.Group();
  markImportedSceneRoot(importedScene);
  const sceneMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  importedScene.add(sceneMesh);
  assert.equal(isImportedObjectMesh(sceneMesh, importedScene), true, 'standalone imported scenes are also isolated from road runtime state');
});



test('HTML Studio lists imported object roots but never generated street meshes', () => {
  const world = new THREE.Group();
  const generatedRoad = new THREE.Group();
  generatedRoad.add(new THREE.Mesh(new THREE.PlaneGeometry(12, 4), new THREE.MeshStandardMaterial({name: 'Road_asphalt'})));
  world.add(generatedRoad);
  const systemRoad = new THREE.Group();
  systemRoad.userData.rta_system_road = true;
  systemRoad.add(new THREE.Mesh(new THREE.PlaneGeometry(8, 3), new THREE.MeshStandardMaterial({name: 'Road_asphalt'})));
  world.add(systemRoad);
  const asset = new THREE.Group();
  markImportedAssetRoot(asset);
  asset.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({name: 'Road_asphalt'})));
  world.add(asset);
  const building = new THREE.Group();
  building.userData.road_object = {object_id: 'building-1'};
  building.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  world.add(building);

  const editable = collectEditableObjects(world);
  assert.equal(editable.length, 2);
  assert.ok(editable.includes(asset), 'the appended asset is listed as one object');
  assert.ok(editable.includes(building), 'the linked building object remains listed');
  assert.ok(!editable.includes(generatedRoad), 'generated road geometry is not an editable object');
  assert.ok(!editable.includes(systemRoad), 'the system road is not an editable object');
});

function sceneWith(material) {
  const scene = new THREE.Scene(), world = new THREE.Group();
  world.add(new THREE.Mesh(new THREE.PlaneGeometry(40, 30), material));
  scene.add(world);
  const camera = new THREE.PerspectiveCamera(45, 1, .1, 5000);
  return {scene, world, camera, controls: {target: new THREE.Vector3()}, renderer: {toneMappingExposure: 1}};
}
const rgba = () => { const t = new THREE.DataTexture(new Uint8Array([200, 120, 80, 0, 90, 160, 70, 255, 30, 40, 50, 128, 250, 250, 250, 64]), 2, 2); t.needsUpdate = true; return t; };

test('a layout surface exports its one colour+height texture losslessly and drops editor-only maps', () => {
  const map = rgba(), normal = rgba();
  map.rtaPackedPNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  normal.rtaDerived = true;
  const material = new THREE.MeshStandardMaterial({map, normalMap: normal});
  material.userData.surface_relief = {depth_m: 4.02, channel: 3, size_m: [40, 30]};
  const state = captureWebScene(THREE, sceneWith(material));
  const saved = state.scene.materials.find(m => m.userData?.surface_relief);
  assert.deepEqual(saved.userData.surface_relief, {depth_m: 4.02, channel: 3, size_m: [40, 30]});
  assert.equal(saved.normalMap, undefined, 'the derived normal map is rebuilt by the viewer, not exported');
  const texture = state.scene.textures.find(t => t.uuid === saved.map), image = state.scene.images.find(i => i.uuid === texture.image);
  assert.equal(image.url, map.rtaPackedPNG, 'the original PNG is embedded, not a canvas re-encode');
});

test('older layout materials keep their relief channel through export', () => {
  const material = new THREE.MeshStandardMaterial({map: rgba()});
  material.userData = {layout_surface: true, relief: {index: 2, channel: 2, depth_m: .03}};
  const saved = captureWebScene(THREE, sceneWith(material)).scene.materials.find(m => m.userData?.surface_relief);
  assert.deepEqual(saved.userData.surface_relief, {depth_m: .03, channel: 2});
});

test('the portable parallax shader reads height from alpha and shades from it for the single texture', () => {
  const compile = channel => {
    const material = new THREE.MeshStandardMaterial({map: rgba()});
    applySurfaceRelief(THREE, material, material.map, 2, channel);
    const shader = {uniforms: {}, fragmentShader: 'void main(){\n#include <map_fragment>\n#include <normal_fragment_maps>\n#include <roughnessmap_fragment>\n}'};
    material.onBeforeCompile(shader);
    return {shader, key: material.customProgramCacheKey()};
  };
  const single = compile(3), legacy = compile(2);
  assert.match(single.shader.fragmentShader, /texture2D\(layoutHeight,uv\)\.a/);
  assert.match(single.shader.fragmentShader, /textureSize\(layoutHeight,0\)/, 'normals are derived from the heights');
  assert.match(legacy.shader.fragmentShader, /texture2D\(layoutHeight,uv\)\.b/);
  assert.doesNotMatch(legacy.shader.fragmentShader, /textureSize\(layoutHeight/);
  assert.notEqual(single.key, legacy.key, 'the two variants never share a compiled program');
  assert.equal(single.shader.uniforms.layoutDepth.value, 2);
  assert.match(single.shader.fragmentShader, /lsgn/, 'tangents follow the UV handedness, so relief is never inverted');
});

test('a road added from the system stays recognisable after the HTML is saved', () => {
  const road = new THREE.Group(); road.name = 'System road'; road.userData.rta_system_road = true; road.userData.editorCache = 'dropped';
  const material = new THREE.MeshStandardMaterial();
  material.userData = {dry:{roughness:0.8},wetStreet:true,object_material:{id:'abcdef123456',kind:'standard'},original_material:{key:'source-material'}};
  road.add(new THREE.Mesh(new THREE.PlaneGeometry(10, 4), material));
  const importedAsset = new THREE.Group(); importedAsset.name = 'Appended asset'; importedAsset.userData.rta_imported_asset = true;
  importedAsset.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  const importedScene = new THREE.Group(); importedScene.name = 'Imported scene'; importedScene.userData.rta_material_isolated = true;
  importedScene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  const scene = new THREE.Scene(), world = new THREE.Group(); world.add(road, importedAsset, importedScene); scene.add(world);
  const state = captureWebScene(THREE, {scene, world, camera: new THREE.PerspectiveCamera(), controls: {target: new THREE.Vector3()}, renderer: {toneMappingExposure: 1}});
  const found = []; const walk = n => { if (['System road','Appended asset','Imported scene'].includes(n.name)) found.push(n); (n.children || []).forEach(walk); }; walk(state.scene.object);
  assert.deepEqual(found.find(n=>n.name==='System road').userData, {rta_system_road: true}, 'only the system-road tag survives, not editor caches');
  assert.deepEqual(found.find(n=>n.name==='Appended asset').userData, {rta_imported_asset: true}, 'appended-asset scope survives HTML export');
  assert.deepEqual(found.find(n=>n.name==='Imported scene').userData, {rta_material_isolated: true}, 'imported-scene material isolation survives HTML export');
  const savedMaterial=state.scene.materials.find(m=>m.userData?.object_material?.id==='abcdef123456');
  assert.ok(savedMaterial,'source material assignment metadata survives export');
  assert.deepEqual(savedMaterial.userData.original_material,{key:'source-material'});
  assert.equal(savedMaterial.userData.dry,undefined,'wet-road baseline is runtime-only');
  assert.equal(savedMaterial.userData.wetStreet,undefined,'wet-road flag is runtime-only');
});
