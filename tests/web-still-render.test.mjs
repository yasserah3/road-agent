import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read = file => readFile(new URL('../road_texture/ui/' + file, import.meta.url), 'utf8');

test('Render when still is exported only when chosen, with everything it needs', async () => {
  const view = await read('view3d.js'), web = await read('web-export.js'), html = await read('index.html');
  assert.match(html, /id="webExportStill" checked/, 'desktop: on by default');
  assert.match(html, /id="mobileExportStill">/, 'phone: off by default');
  assert.match(view, /state\.stillRender = forMobile \? stillPhone : stillDesktop/, 'the file says whether it has it');
  assert.match(view, /Object\.assign\(libraries, await stillRenderLibraries\(\)\)/, 'its libraries go in only when chosen');
  for (const file of ['vendor/three-gpu-pathtracer/index.module.js', 'vendor/three/addons/postprocessing/Pass.js', 'denoise.js', 'web-still-render.js', 'vendor/oidn/rt_hdr_calb_cnrm.tza'])
    assert.ok(web.includes(file), file + ' is packaged');
  assert.match(web, /'three-mesh-bvh': bvhURL, 'three\/examples\/jsm\/postprocessing\/Pass\.js'/, 'the tracer finds its imports in the viewer');
  assert.match(web, /if\(still\?\.frame\(now\)\)return;\n\s*present\(\);/, 'the still render draws instead of the live frame');
});

test('the still render returns to the live view on any input and stays out of moving scenes', async () => {
  const still = await read('web-still-render.js'), web = await read('web-export.js');
  assert.match(still, /\['pointerdown', 'wheel', 'keydown'\]/);
  assert.match(still, /if \(moved\) \{[^}]*stop\(\)/, 'a camera move stops it');
  assert.match(web, /busy: \(\) => !!traffic\?\.settings\?\.enabled/, 'not while traffic runs');
  assert.match(still, /extra\.visible = false/, 'the merged plant copies are for the tracer only');
  assert.match(still, /mobile\s*\n?\s*\? \{auto: false/, 'phones render only from the button');
  assert.match(still, /tiles: 3, triangles: 4e5/, 'desktop: small tiles and a modest plant budget, so input stays responsive');
  assert.match(still, /outside\(o\)\) \{ o\.visible = false; culled\.push\(o\)/, 'camera culling: far meshes are left out of the traced scene');
  assert.match(still, /for \(const o of culled\) o\.visible = true/, 'and shown again in the live view');
  assert.match(still, /localStorage\.setItem\('rta-still-render'/, 'the visitor can turn it off, and it stays off');
});

test('the scene key ignores what the viewer switches as the camera moves, and sees what the visitor changes', async () => {
  const {registerHooks} = await import('node:module');
  registerHooks({resolve(specifier, context, next) { if (specifier === 'three') return {url: new URL('../road_texture/ui/vendor/three/three.module.min.js', import.meta.url).href, shortCircuit: true}; return next(specifier, context); }});
  const THREE = await import('../road_texture/ui/vendor/three/three.module.min.js');
  const {sceneKey} = await import('../road_texture/ui/web-still-render.js');
  const scene = new THREE.Scene(), box = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  const house = box(); scene.add(house);
  const plant = new THREE.Group(); plant.userData.rta_foliage = true; const level = new THREE.Group(); level.name = 'LOD1'; level.add(box()); plant.add(level); scene.add(plant);
  const card = box(); card.name = 'Impostor'; scene.add(card);
  const outline = box(); outline.userData.webSelectionOverlay = true; scene.add(outline);
  const culled = new THREE.Group(); culled.add(box()); scene.add(culled);
  scene.updateMatrixWorld(true);
  const before = sceneKey(scene);
  level.visible = false; card.visible = false; outline.position.x = 5; culled.visible = false; culled.userData.rta_culled = true; scene.updateMatrixWorld(true);
  assert.equal(sceneKey(scene), before, 'plant levels, picture cards, outlines and out-of-view hiding: same scene');
  house.visible = false;
  assert.notEqual(sceneKey(scene), before, 'a layer hidden by the visitor: a new scene');
  house.visible = true; house.position.x = 3; scene.updateMatrixWorld(true);
  assert.notEqual(sceneKey(scene), before, 'a moved object: a new scene');
});

test('the path traced picture is graded like the live view when the file has a look', async () => {
  const still = await read('web-still-render.js'), look = await read('web-look.js'), web = await read('web-export.js');
  assert.match(look, /present\(texture\)\{[\s\S]*?uniforms\.tDiffuse\.value = texture;[\s\S]*?renderer\.render\(quad, screen\)/, 'the look can grade a picture already rendered');
  assert.match(still, /const picture = clean\?\.shown \? clean\.out\.texture : target\.texture, look = grade\?\.\(\);\s*if \(look\?\.present\) \{ look\.present\(picture\); return; \}/, 'the traced (or denoised) picture goes through it');
  assert.match(web, /grade: \(\) => grade,/, 'the viewer hands over its current look');
});
