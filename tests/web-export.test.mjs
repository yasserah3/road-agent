import assert from 'node:assert/strict';
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {captureWebScene, packImages, unpackImages, buildWebHTML, scriptJSON} from '../road_texture/ui/web-export.js';
import {restoreExportTextureTransforms} from '../road_texture/ui/export-textures.js';
import {captureBakedLight, setupWebLighting} from '../road_texture/ui/web-lighting.js';
import {selectedExportSkies, captureWebSky} from '../road_texture/ui/web-skies.js';

let count = 0;
async function test(name, run) { await run(); count++; console.log('PASS ' + name); }
const scene = new THREE.Scene(), world = new THREE.Group();
world.name = 'Road and buildings'; scene.add(world);
scene.background = new THREE.Color('#a8c6df');
const pixels = new Uint8Array([210,180,130,255, 230,220,180,255, 160,140,110,255, 200,180,140,255]);
const texture = new THREE.DataTexture(pixels, 2, 2); texture.needsUpdate = true; texture.colorSpace = THREE.SRGBColorSpace;
const asphalt = new THREE.Mesh(new THREE.BoxGeometry(60, 0.2, 14), new THREE.MeshStandardMaterial({color: '#343b43'}));
asphalt.name = 'Road'; world.add(asphalt);
const buildings = new THREE.InstancedMesh(new THREE.BoxGeometry(7, 10, 7), new THREE.MeshStandardMaterial({map: texture}), 2);
buildings.name = 'Buildings'; buildings.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-12, 5, -15)); buildings.setMatrixAt(1, new THREE.Matrix4().makeTranslation(12, 5, -15));
buildings.userData.privateCache = 'editor data'; buildings.material.userData.cache = 'not portable'; world.add(buildings);
const light = new THREE.DirectionalLight(0xffffff, 3); light.position.set(10, 30, 10); light.target.position.set(5, 0, 0); scene.add(light, light.target);
scene.add(new THREE.HemisphereLight(0xc7deff, 0x554f3e, 2));
const lampGroup = new THREE.Group(), spot = new THREE.SpotLight(0xffffff, 30);
spot.position.set(0, 9, 0); spot.target.position.set(4, 0, 0); lampGroup.add(spot, spot.target); scene.add(lampGroup);
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 5000); camera.position.set(48, 40, 65);
const target = new THREE.Vector3(0, 0, -5);
const args = {scene, world, camera, controls: {target}, renderer: {toneMappingExposure: 1}, extra: [lampGroup]};
let state;
await test('snapshot preserves geometry, instances, camera, textures and light targets', async () => {
  state = captureWebScene(THREE, args);
  const restored = await new THREE.ObjectLoader().parseAsync(unpackImages(structuredClone(state.scene)));
  const mesh = restored.getObjectByName('Buildings'), matrix = new THREE.Matrix4(); mesh.getMatrixAt(1, matrix);
  assert(mesh.isInstancedMesh); assert.equal(mesh.count, 2); assert.equal(matrix.elements[12], 12);
  assert.deepEqual([...mesh.material.map.image.data], [...pixels]);
  assert.deepEqual(state.camera.position, [48, 40, 65]); assert.deepEqual(state.camera.target, [0, 0, -5]);
  const lights = []; restored.traverse(o => {if (o.isLight && o.target) lights.push(o);});
  assert.equal(lights.length, 2);
  for (const l of lights) assert(restored.getObjectByProperty('uuid', l.target.uuid), 'light target is part of scene');
  assert.equal(lights.find(l => l.isDirectionalLight).target.position.x, 5);
});
await test('HTML export preserves imported material IDs, glTF metadata and face material groups', async () => {
  const geometry = new THREE.BufferGeometry().copy(new THREE.BoxGeometry(4, 1, 2));
  const half = geometry.index.count / 2;
  geometry.clearGroups(); geometry.addGroup(0, half, 0); geometry.addGroup(half, geometry.index.count - half, 1);
  const first = new THREE.MeshStandardMaterial({color: '#334455', roughness: 0.73});
  first.userData = {
    sourceMaterialId: 'fbx-material-0',
    extras: {materialGuid: 'GUID-ROAD-001', sourceSlot: 0},
    gltfExtensions: {KHR_materials_specular: {specularFactor: 0.35}},
    original_material: {key: 'source-street:0'},
    object_material: {id: 'a1b2c3d4e5f6', kind: 'standard'},
    cache: 'must-not-export'
  };
  const second = new THREE.MeshStandardMaterial({color: '#ccaa77', metalness: 0.2});
  second.userData = {sourceMaterialId: 'fbx-material-1', extras: {materialGuid: 'GUID-ROAD-002', sourceSlot: 1}};
  const mesh = new THREE.Mesh(geometry, [first, second]); mesh.name = 'Imported FBX street';
  const localScene = new THREE.Scene(); localScene.add(mesh);
  const saved = captureWebScene(THREE, {scene: localScene, world: mesh, camera: new THREE.PerspectiveCamera(),
    controls: {target: new THREE.Vector3()}, renderer: {toneMappingExposure: 1}, packMeshes: false});
  const restored = await new THREE.ObjectLoader().parseAsync(unpackImages(structuredClone(saved.scene)));
  const copy = restored.getObjectByName('Imported FBX street');
  assert.equal(copy.material.length, 2);
  assert.deepEqual(copy.geometry.groups.map(g => g.materialIndex), [0, 1]);
  assert.equal(copy.material[0].userData.sourceMaterialId, 'fbx-material-0');
  assert.deepEqual(copy.material[0].userData.extras, {materialGuid: 'GUID-ROAD-001', sourceSlot: 0});
  assert.deepEqual(copy.material[0].userData.gltfExtensions, {KHR_materials_specular: {specularFactor: 0.35}});
  assert.equal(copy.material[0].userData.original_material.key, 'source-street:0');
  assert.equal(copy.material[0].userData.object_material.id, 'a1b2c3d4e5f6');
  assert.equal(copy.material[1].userData.sourceMaterialId, 'fbx-material-1');
  assert.equal(copy.material[1].userData.extras.materialGuid, 'GUID-ROAD-002');
  assert.equal(copy.material[0].userData.cache, undefined, 'editor caches stay out of HTML');
});
await test('glTF custom texture matrices survive HTML scene serialization and restoration', async () => {
  const uvTexture=new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1);
  uvTexture.needsUpdate=true;
  uvTexture.offset.set(0.17,0.29);uvTexture.repeat.set(2.4,0.65);uvTexture.rotation=0.37;
  // GLTFLoader's KHR_texture_transform uses T * R * S, not Three's auto-updated T * S * R.
  uvTexture.matrix.set(2.4*Math.cos(0.37),0.65*Math.sin(0.37),0.17,
    -2.4*Math.sin(0.37),0.65*Math.cos(0.37),0.29,0,0,1);
  uvTexture.matrixAutoUpdate=false;
  const expected=uvTexture.matrix.elements.slice();
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(8,8),new THREE.MeshStandardMaterial({map:uvTexture}));
  world.add(mesh);
  try{
    const saved=captureWebScene(THREE,{...args,packMeshes:false});
    const record=saved.scene.textures.find(t=>Array.isArray(t.userData?.rtaExportTextureMatrix));
    assert(record,'serialized texture retains its custom glTF transform metadata');
    assert.deepEqual(record.userData.rtaExportTextureMatrix,expected);
    const restored=await new THREE.ObjectLoader().parseAsync(unpackImages(structuredClone(saved.scene)));
    let mappedMesh=null;
    restored.traverse(o=>{if(!mappedMesh&&o.isMesh&&o.material?.map&&Array.isArray(o.material.map.userData?.rtaExportTextureMatrix))mappedMesh=o;});
    assert(mappedMesh,'restored scene contains the test mesh with its custom UV transform');
    const loaded=mappedMesh.material.map;
    assert.notEqual(loaded.matrixAutoUpdate,false,'Three ObjectLoader alone does not restore the custom matrix');
    restoreExportTextureTransforms(restored);
    assert.equal(loaded.matrixAutoUpdate,false);
    assert.deepEqual(loaded.matrix.elements,expected);
    assert.equal(uvTexture.matrixAutoUpdate,false,'export must not mutate the live imported texture');
    assert.equal(uvTexture.userData.rtaExportTextureMatrix,undefined);
  }finally{world.remove(mesh);}
});
await test('capture leaves live editor objects and material caches intact', () => {
  assert.equal(buildings.userData.privateCache, 'editor data'); assert.equal(buildings.material.userData.cache, 'not portable');
  assert.equal(world.parent, scene); assert.equal(spot.target.position.x, 4);
  assert(!JSON.stringify(state).includes('privateCache')); assert(!JSON.stringify(state).includes('not portable'));
});
await test('HDR environment pixel values survive packing exactly', () => {
  const values = [0, 15360, 32768, 65535];
  const data = {images: [{url: {data: values, type: 'Uint16Array', width: 1, height: 1}}]};
  assert.equal(typeof packImages(data).images[0].url.data, 'string');
  assert.deepEqual([...unpackImages(data).images[0].url.data], values);
});
await test('portable skies reduce export size without changing source pixels or mapping', async () => {
  const sky = new THREE.DataTexture(new Uint16Array(1024 * 512 * 4).fill(15360), 1024, 512, THREE.RGBAFormat, THREE.HalfFloatType);
  sky.mapping = THREE.EquirectangularReflectionMapping;
  const background = scene.background; scene.background = sky;
  try {
    const saved = captureWebScene(THREE, {...args, environment: sky});
    const restored = await new THREE.ObjectLoader().parseAsync(unpackImages(saved.scene));
    assert.equal(restored.background.image.width, 512); assert.equal(restored.background.image.height, 256);
    assert.equal(restored.environment.mapping, THREE.EquirectangularReflectionMapping);
    assert.equal(restored.environment.image.data[0], 15360);
    assert.equal(sky.image.width, 1024); assert.equal(sky.image.data.length, 1024 * 512 * 4);
    const excluded = captureWebScene(THREE,{...args,environment:sky,includeSky:false});
    assert(!excluded.scene.images.some(image=>image.uuid===sky.source.uuid));assert(!excluded.scene.object.environment);
  } finally {scene.background = background;}
});
await test('incomplete scenes, custom shaders and external texture URLs fail explicitly', () => {
  assert.throws(() => captureWebScene(THREE, {...args, world: null}), /Generate/);
  const hidden = world.visible; world.visible = false; assert.throws(() => captureWebScene(THREE, args), /complete/); world.visible = hidden;
  const custom = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.ShaderMaterial()); world.add(custom);
  assert.throws(() => captureWebScene(THREE, args), /custom shader/); world.remove(custom);
  const previous = texture.source.data;
  // Image-like input serializes as its URL outside the browser; it must not leak into exports.
  texture.source.data = {src: 'http://127.0.0.1/private.png'};
  try { assert.throws(() => captureWebScene(THREE, args), /embedded/); } finally { texture.source.data = previous; }
});
const base = new URL('../road_texture/ui/vendor/three/', import.meta.url);
const [core, three, controls, license] = await Promise.all(['three.core.min.js','three.module.min.js','addons/controls/OrbitControls.js','LICENSE'].map(p => readFile(new URL(p, base), 'utf8')));
const [lighting, sky, skyLicense, navigation, selection] = await Promise.all(['web-lighting.js', 'sky_blender.js', 'vendor/blender-sky/LICENSES.txt', 'web-navigation.js','web-selection.js'].map(p => readFile(new URL('../road_texture/ui/' + p, import.meta.url), 'utf8')));
const libraries = {core, three: three.replaceAll('./three.core.min.js', 'three/core'), controls, license, lighting, sky, skyLicense, navigation,selection};
let packedSkyFixture;
await test('export sky selection includes only checked built-in and imported entries', () => {
  const entries=[{id:'day',builtin:true},{id:'custom',builtin:false},{id:'night',builtin:true}];
  assert.deepEqual(selectedExportSkies(entries,new Set(['custom','night','missing'])),[entries[1],entries[2]]);
  assert.deepEqual(selectedExportSkies(entries,[]),[]);
});
await test('HDRI packing embeds background, environment, preview and attribution without source URLs', () => {
  const before=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){}}),toDataURL:()=> 'data:image/jpeg;base64,AA=='})};
  try{
    const half=new Uint16Array(2*1*4).fill(THREE.DataUtils.toHalfFloat(1));
    const h={bg:{width:2,height:1},env:{image:{width:2,height:1,data:half}},sun:{dir:[Math.SQRT1_2,Math.SQRT1_2,0],Y:2,rgb:[2,2,2]},scale:10,level:40,horizon:[1,1,1],kind:'overcast'};
    const renderer={readRenderTargetPixels(t,x,y,w,h,data){data.set(half);}};
    packedSkyFixture=captureWebSky(THREE,renderer,h,{id:'custom',name:'Imported sky',file_url:'/api/skies/custom/file',authors:['Test author'],licence:'CC0'});
    assert.equal(packedSkyFixture.environment.width,2);assert(packedSkyFixture.thumb.startsWith('data:'));
    assert(!JSON.stringify(packedSkyFixture).includes('/api/'));assert.deepEqual(packedSkyFixture.attribution.authors,['Test author']);
  }finally{globalThis.document=before;}
});

let bakedFixture;
await test('baked HDR maps keep their exact GPU values, height data and projection', async () => {
  const bake = {time:'day', map:{width:8,height:8,texture:{type:THREE.HalfFloatType}}, matrix:new THREE.Matrix4().set(1/70,0,0,0.5, 0,0,1/24,0.5, 0,1,0,0, 0,0,0,1), tol:[0.04,0.08], base:0, walls:null};
  const fakeRenderer = {readRenderTargetPixels(target,x,y,w,h,pixels) {for(let i=0;i<pixels.length;i+=4) pixels.set([THREE.DataUtils.toHalfFloat(1.2),THREE.DataUtils.toHalfFloat(0.9),THREE.DataUtils.toHalfFloat(0.6),THREE.DataUtils.toHalfFloat(0.1)],i);}};
  const view = await readFile(new URL('../road_texture/ui/view3d.js', import.meta.url),'utf8');
  const shader = name => view.match(new RegExp('const ' + name + ' = `([\\s\\S]*?)`;'))[1];
  const baked = captureBakedLight(THREE,fakeRenderer,bake,shader('BAKE_WORLD_VERT'),shader('BAKE_FRAG'));
  bakedFixture = baked;
  assert.equal(baked.map.array,'Uint16Array'); assert.deepEqual(baked.tol,[0.04,0.08,0,0]);
  const bytes = Uint8Array.from(atob(baked.map.pixels), c=>c.charCodeAt(0));
  assert.equal(new Uint16Array(bytes.buffer)[3], THREE.DataUtils.toHalfFloat(0.1));
  assert.equal(captureBakedLight(THREE,fakeRenderer,null),null);
  const directory = new URL('../.dev-workspace/web-export/', import.meta.url); await mkdir(directory,{recursive:true});
  await writeFile(new URL('baked-road-scene.html',directory),buildWebHTML({...state,bake:baked},libraries));
});
await test('lighting edits invalidate a bake and Restore recovers the original sun and bake', async () => {
  const nodes = new Map(), node = id => {if(!nodes.has(id)) nodes.set(id,{value:'',textContent:'',disabled:false,checked:false,hidden:false,setAttribute(){}}); return nodes.get(id);};
  const before = globalThis.document;
  globalThis.document = {getElementById:node, querySelectorAll:()=>[]};
  try {
    const restored = await new THREE.ObjectLoader().parseAsync(unpackImages(structuredClone(state.scene)));
    const lighting = await setupWebLighting({THREE,scene:restored,renderer:{toneMappingExposure:1},camera,controls:{target},data:{...state,bake:bakedFixture},libs:libraries,moduleURL:()=>''});
    assert.equal(node('bakedLight').checked,true); assert.equal(node('bakedLight').disabled,false);
    const light = restored.children.find(o=>o.isDirectionalLight), initial = light.intensity;
    node('sunPower').value = '150'; node('sunPower').oninput();
    assert.equal(node('bakedLight').checked,false); assert.equal(node('bakedLight').disabled,true); assert.equal(light.intensity,initial*1.5);
    lighting.restore(); assert.equal(light.intensity,initial); assert.equal(node('bakedLight').checked,true); assert.equal(node('bakedLight').disabled,false);
    node('skyRotate').value='90'; node('skyRotate').oninput(); assert.equal(node('bakedLight').checked,false);
    lighting.restore(); assert.equal(restored.backgroundRotation.y,0); assert.equal(node('bakedLight').checked,true);
    lighting.settings.mode='night';node('sunPower').value='100';node('sunPower').oninput();
    assert.equal(node('sunAzimuthLabel').textContent,'Moon direction');assert.equal(node('sunElevationLabel').textContent,'Moon height');assert.equal(node('sunPowerLabel').textContent,'Moon strength');
    lighting.restore();assert.equal(node('sunAzimuthLabel').textContent,'Sun direction');
  } finally {globalThis.document=before;}
});
await test('embedded HDRI selection controls light, sky rotation and strength without fetching', async () => {
  const nodes=new Map(),node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',setAttribute(){},appendChild(){}});return nodes.get(id);};
  const before=globalThis.document;globalThis.document={getElementById:node,querySelectorAll:()=>[],createElement:()=>({})};
  try{
    const restored=await new THREE.ObjectLoader().parseAsync(unpackImages(structuredClone(state.scene)));
    const lighting=await setupWebLighting({THREE,scene:restored,renderer:{toneMappingExposure:1},camera,controls:{target},data:{...state,skies:[packedSkyFixture,{...packedSkyFixture,id:'night-hdri',kind:'night'}]},libs:libraries,moduleURL:()=>{throw new Error('HDRI must not fetch or import source assets');}});
    await lighting.selectSky('custom');assert.equal(node('skyPreset').value,'custom');assert.equal(restored.background.image.width,2);
    const light=restored.children.find(o=>o.isDirectionalLight);assert.equal(light.intensity,20);
    node('skyPower').value='1';node('skyPower').oninput();assert.equal(light.intensity,40);assert.equal(restored.environmentIntensity,20);
    node('skyRotate').value='45';node('skyRotate').oninput();
    const direction=light.position.clone().sub(light.target.position).normalize();
    assert(direction.distanceTo(new THREE.Vector3(Math.SQRT1_2,Math.SQRT1_2,0).applyAxisAngle(new THREE.Vector3(0,1,0),Math.PI/4))<1e-8);
    await assert.rejects(lighting.selectSky('not-exported'),/not included/);
    await lighting.selectSky('night-hdri');assert.equal(node('sunPowerLabel').textContent,'Moon strength');
    await lighting.selectSky('custom');assert.equal(node('sunPowerLabel').textContent,'Sun strength');
    lighting.restore();assert.equal(node('skyPreset').value,'physical');
  }finally{globalThis.document=before;}
});
await test('portable HTML safely embeds scene, dependencies, license and extension hook', async () => {
  assert(!scriptJSON({name: '</script><script>alert(1)</script>'}).includes('</script>'));
  const html = buildWebHTML(state, libraries);
  assert(html.includes('road-viewer-ready')); assert(html.includes('window.roadViewer'));
  assert(html.includes('Free camera')); assert(html.includes('The MIT License'));
  assert(html.includes('rtaExportTextureMatrix'),'standalone HTML embeds custom texture transform restoration');
  assert(!html.includes('UNPACK_IMAGES')); assert(!html.includes('src="http')); assert(!html.includes('/api/'));
  const inline = html.match(/<script>\(([\s\S]+)\)\(\);<\/script>/)[1]; new Function('return (' + inline + ')');
  const directory = new URL('../.dev-workspace/web-export/', import.meta.url); await mkdir(directory, {recursive: true});
  await writeFile(new URL('road-scene.html', directory), html);
});
await test('live and exported renderers use higher desktop sampling and the supported PCF shadow mode without raising phone costs', async () => {
  const view = await readFile(new URL('../road_texture/ui/view3d.js', import.meta.url), 'utf8');
  const web = await readFile(new URL('../road_texture/ui/web-export.js', import.meta.url), 'utf8');
  assert.match(view, /setPixelRatio\(Math\.min\(window\.devicePixelRatio \|\| 1, 1\.75\)\)/);
  assert.match(view, /shadowMap\.type = THREE\.PCFShadowMap/,'live viewport uses the supported PCF shadow mode in the current Three.js release');
  assert.match(web, /WebGLRenderer\(\{antialias: !mobileQ,/,'desktop export enables hardware MSAA; phone export keeps it off');
  assert.match(web, /mobileQ \? mobileQ\.dpr : 1\.75/,'desktop export receives the higher pixel-ratio ceiling while phones retain their quality preset');
  assert.match(web, /renderer\.shadowMap\.type = THREE\.PCFShadowMap/,'exported desktop and mobile viewers use the supported PCF shadow mode');
  assert.match(web, /low:\{mapSize:1024,shadowRadius:1\},medium:\{mapSize:2048,shadowRadius:1\.5\},high:\{mapSize:3072,shadowRadius:2\.5\},ultra:\{mapSize:4096,shadowRadius:3\}/,'desktop HTML exposes four shadow quality levels');
  assert.match(web, /data\.shadowQuality\] \|\| desktopShadowPresets\.medium/,'exported desktop viewer uses the selected shadow preset with a safe default');
  assert.match(web, /mobileQ \? \(mobileQ\.shadows \? \{count: mobileQ\.shadows, mapSize: mobileQ\.mapSize/,'mobile shadow map presets remain independent of desktop quality');
  const lighting = await readFile(new URL('../road_texture/ui/web-lighting.js', import.meta.url), 'utf8');
  assert.match(lighting, /shadow\.radius=Math\.max\(0,Number\(shadowRadius\)\|\|0\)/,'cascade lights apply the requested PCF softness');
  assert.match(lighting, /Math\.min\(maxSize,mapSize\|\|/,'cascade map sizes are clamped to the GPU texture limit');
});
await test('mobile shadow cascade fitting follows camera movement at responsive cadence', async () => {
  const {createShadowUpdateThrottle}=await import('../road_texture/ui/web-lighting.js');
  const due=createShadowUpdateThrottle(33);
  assert.equal(due(1000),true); assert.equal(due(1016),false); assert.equal(due(1032),false);
  assert.equal(due(1033),true); assert.equal(due(1049),false); assert.equal(due(1066),true);
  const desktop=createShadowUpdateThrottle(0); assert.equal(desktop(0),true); assert.equal(desktop(1),true);
  const source=await readFile(new URL('../road_texture/ui/web-export.js',import.meta.url),'utf8');
  assert.match(source,/dynamicInterval:\s*100,\s*updateInterval:\s*33,\s*cameraSettleMs:\s*0/,'initial mobile shadow setup refits during orbit without a settle gate');
  assert.match(source,/dynamicInterval:100,updateInterval:33,cameraSettleMs:0/,'quality changes keep mobile shadow refits active during orbit');
  assert.match(source,/updateInterval: 33, dynamicInterval: 80/,'desktop shadows use the faster 33 ms camera cadence');
  assert.match(source,/cameraSettleMs: 80, dynamicInterval: 100/,'phone-bake shadows use the shorter static refresh delay');
});

await test('an initially saved HDRI stays HDRI when sun direction or height is edited', async () => {
  const nodes=new Map(),node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',disabled:false,checked:false,hidden:false,setAttribute(){},appendChild(){}});return nodes.get(id);};
  const before=globalThis.document;globalThis.document={getElementById:node,querySelectorAll:()=>[],createElement:()=>({})};
  try{
    const restored=await new THREE.ObjectLoader().parseAsync(unpackImages(structuredClone(state.scene)));
    const initialHDRI={id:'custom',rotation:45,strength:0.5,sun:80,lamps:50};
    const data={...state,skies:[packedSkyFixture],skyCurrent:'custom',initialHDRI};
    const lighting=await setupWebLighting({THREE,scene:restored,renderer:{toneMappingExposure:1},camera,controls:{target},data,libs:libraries,moduleURL:()=>{throw new Error('A saved HDRI sun edit must not generate a physical sky');}});
    assert.equal(lighting.settings.mode,'saved'); assert.equal(node('skyPreset').value,'custom');
    const bg=restored.background,env=restored.environment;
    node('sunAzimuth').value='220';node('sunAzimuth').oninput();
    assert.equal(lighting.settings.mode,'hdri');assert.equal(lighting.settings.rotation,45);assert.equal(lighting.settings.sky,0.5);assert.equal(lighting.settings.sun,80);assert.equal(lighting.settings.lamps,50);
    assert.equal(restored.background,bg);assert.equal(restored.environment,env);assert.equal(node('skyPreset').value,'custom');
    node('sunElevation').value='35';node('sunElevation').oninput();
    assert.equal(lighting.settings.mode,'hdri');assert.equal(restored.background,bg);assert.equal(restored.environment,env);
    lighting.dispose();
  }finally{globalThis.document=before;}
});


await test('mobile adaptive resolution resizes the canvas before drawing the frame', async () => {
  const fs = await import('node:fs/promises');
  const viewer = await fs.readFile(new URL('../road_texture/ui/web-export.js', import.meta.url), 'utf8');
  const start = viewer.indexOf('renderer.setAnimationLoop(now => {');
  const end = viewer.indexOf('\n    });', start);
  assert(start >= 0 && end > start, 'viewer animation loop exists');
  const loop = viewer.slice(start, end);
  const frameCalls = [...loop.matchAll(/mobileKit\?\.frame\(now\)/g)].map(m => m.index);
  const renderCalls = [...loop.matchAll(/present\(\)/g)].map(m => m.index);
  assert.equal(frameCalls.length, 2, 'both camera-animation paths apply mobile frame adaptation');
  assert.equal(renderCalls.length, 2, 'both camera-animation paths present a frame');
  assert(frameCalls[0] < renderCalls[0], 'hero/floor camera path resizes before drawing');
  assert(frameCalls[1] < renderCalls[1], 'normal camera path resizes before drawing');
});

await test('export controls distinguish shared texture settings from the desktop-only file format', async () => {
  const html = await readFile(new URL('../road_texture/ui/index.html', import.meta.url), 'utf8');
  const shared = html.indexOf('Shared by desktop and mobile');
  const compression = html.indexOf('id="webTextureCompression"');
  const size = html.indexOf('id="webTextureSize"');
  const desktop = html.indexOf('Desktop version', size);
  const shadow = html.indexOf('id="webShadowQuality"', desktop);
  const format = html.indexOf('id="webExportMode"', desktop);
  assert(shared >= 0 && shared < compression, 'shared section precedes compression');
  assert(compression < size && size < desktop && desktop < shadow && shadow < format, 'desktop shadow quality is selectable before the export format');
  assert.match(html, /value="low">Low · 1024 px/);
  assert.match(html, /value="medium" selected>Medium · 2048 px/);
  assert.match(html, /value="high">High · 3072 px/);
  assert.match(html, /value="ultra">Ultra · 4096 px/);
});

await test('weather fog and camera depth of field are preserved in the live and exported viewers', async () => {
  const view = await readFile(new URL('../road_texture/ui/view3d.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../road_texture/ui/index.html', import.meta.url), 'utf8');
  const web = await readFile(new URL('../road_texture/ui/web-export.js', import.meta.url), 'utf8');
  const look = await readFile(new URL('../road_texture/ui/web-look.js', import.meta.url), 'utf8');
  for (const mode of ['clear','haze','dust','fog','dense']) assert.match(html, new RegExp('value="'+mode+'"'));
  assert.match(view, /setWeatherBaseFog\(new THREE\.FogExp2/);
  assert.match(view, /state\.dof = \{ on: !forMobile && DOF\.on/);
  assert.match(web, /dof: data\.dof \|\| null/);
  assert.match(look, /new THREE\.DepthTexture/);
  assert.match(look, /dofEnabled = !!dof\?\.on && !mobile/);
  assert.match(look, /WEB_DOF_FRAG/);
});

await test('scene fog is retained by the portable HTML scene snapshot', async () => {
  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xc8ad87, 0.0012);
  const world = new THREE.Group(); scene.add(world);
  const state = captureWebScene(THREE, {scene, world, camera:new THREE.PerspectiveCamera(), controls:{target:new THREE.Vector3()}, renderer:{toneMappingExposure:1}, packMeshes:false});
  assert.ok(state.scene.object.fog, 'the snapshot contains fog settings');
  assert.equal(state.scene.object.fog.density, 0.0012);
});

await test('global illumination and indirect light are preserved in the live viewport and desktop/mobile HTML exports', async () => {
  const view = await readFile(new URL('../road_texture/ui/view3d.js', import.meta.url), 'utf8');
  const phone = await readFile(new URL('../road_texture/ui/phone-bake.js', import.meta.url), 'utf8');
  const lighting = await readFile(new URL('../road_texture/ui/web-lighting.js', import.meta.url), 'utf8');
  const web = await readFile(new URL('../road_texture/ui/web-export.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../road_texture/ui/index.html', import.meta.url), 'utf8');

  assert.match(view, /pt\.bounces = 5/, 'the viewport bake traces multiple light bounces');
  assert.match(view, /function applyBake\(\)/, 'the baked GI can be enabled in the live 3D viewport');
  assert.match(view, /state\.bake = includeCurrentSky && !useBake \? captureBakedLight/, 'the current path-traced bake is captured for desktop exports with live light');
  assert.match(view, /const lightBake = wantsBake\(lightKind\) && !PATCHES \? await ensureLightBake\(lightKind, status\) : null/, 'each version bakes at export when its Light choice is Baked');
  assert.match(view, /if\(useBake\) state\.phoneBake = \{[^}]*target: lightKind\}/, 'the full-scene bake metadata says which version it was baked for');
  assert.match(view, /simplify: true[^\n]*\n[^\n]*simplify: false/, 'the phone bakes its simplified meshes, the desktop its full meshes');
  assert.match(html, /id="webExportLight"[\s\S]*id="mobileExportLight"/, 'desktop and mobile each have a Light choice');
  assert.match(web, /desktopBake \? liveShadowOptions/, 'a desktop bake keeps the live sun cascades');

  assert.match(lighting, /export function captureBakedLight/, 'the path-traced GI bake can be serialized');
  assert.match(lighting, /const allBakes = \[data\.bake, \.\.\.\(data\.bakes \|\| \[\]\)\]/, 'HTML viewers restore the path-traced GI bake and the bakes of other lights');
  assert.match(lighting, /if \(allBakes\.length\)/, 'the bake shader is set up whenever the file carries a bake');
  assert.match(view, /state\.bakes = useBake \? \[\] : BAKE\.list\.filter/, 'the bakes of the other lights go into desktop exports with live light');
  assert.match(view, /reflectedLight\.indirectDiffuse = mix/, 'the baked result replaces the live indirect diffuse contribution');
  assert.match(lighting, /bake\.fragment/, 'the HTML viewer restores the serialized indirect-light shader');
  assert.match(lighting, /if \(data\.phoneBake\)/, 'HTML viewers also restore the full-scene mobile light maps');
  assert.match(phone, /one bounce off the surfaces they hit/, 'the mobile light-map path includes bounced sky light');
  assert.match(phone, /n\.lightMap = map/, 'the mobile bake is applied as a light map');
  assert.match(web, /mobileWebHTML\(template\)/, 'the mobile HTML is generated from the same scene state and lighting data');
  assert.match(html, /Global illumination and indirect light/, 'the 3D tab explains the GI and export behavior to the user');
});

await test('Play Simulation owns TAB tools, object-only material editing, GPS, weather and photo capture', async () => {
  const web = await readFile(new URL('../road_texture/ui/web-export.js', import.meta.url), 'utf8');
  const editor = await readFile(new URL('../road_texture/ui/web-client-editor.js', import.meta.url), 'utf8');
  const walk = await readFile(new URL('../road_texture/ui/walk-sim.js', import.meta.url), 'utf8');
  for (const tab of ['materials','gps','day','buildings','photo','weather']) assert.match(web, new RegExp('data-rpt-tab="' + tab + '"'));
  assert.match(web, /const setupPlayTools=\(\)=>\{\s*if\(walkSim&&clientEditor\)\{/, 'Play tools are initialized inside a local setup function, not by returning from viewerRuntime');
  assert.match(web, /return null;\s*\};\s*playTools=setupPlayTools\(\);/, 'viewer initialization continues after Play tools are created');
  assert.match(web, /body\[data-rta-play\] #clientEditorToggle/, 'the regular Wizard is hidden during simulation');
  assert.match(web, /onKey:e=>\(playTools\?\.key\?\.\(e\)===true\)/, 'Tab is handled by the walk simulation before browser focus navigation');
  assert.match(web, /clientEditor\.showTab\('measure'\)/, 'GPS uses the existing top-view route measurement mode');
  assert.match(web, /await focusBuilding\(bounds\)/, 'building selection uses the smooth camera focus transition');
  assert.match(web, /renderer\.domElement\.toBlob/, 'Photo Mode saves the post-processed viewport as PNG');
  assert.match(web, /data-rpt-mount="weather"/, 'weather controls are hosted inside the Play panel');
  assert.match(editor, /enterMode\(\)/);
  assert.match(editor, /roles\.some\(role => role === 'building' \|\| role\.includes\('building'\)\)/, 'building-role objects cannot be selected for material editing');
  assert.match(editor, /ignoreRoot = aimRoot \|\| S\.root/, 'Escape deselects the selected material object');
  assert.match(editor, /showTab: setWizardView/, 'Play tools can switch the existing Wizard tabs');
  assert.doesNotMatch(editor, /if \(\(e\.key === 'm' \|\| e\.key === 'M'\) && isFree\?\.\(\)\)/, 'M-key material editing is disabled outside Play Simulation');
  assert.match(walk, /o\.afterStop\?\.\(\)/, 'normal viewer controls are restored when Play Simulation stops');
});

console.log(`${count + 1} web export tests passed`);
