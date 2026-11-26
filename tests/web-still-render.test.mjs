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
});
