import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read = file => readFile(new URL('../road_texture/ui/' + file, import.meta.url), 'utf8');

test('Golden hour is a light preset in the 3D tab and in the exported viewer, with the same sun', async () => {
  const view = await read('view3d.js'), lighting = await read('web-lighting.js'), web = await read('web-export.js'), html = await read('index.html');
  assert.match(view, /golden: \{ elev: 10, azim: 255, sky: true,[^}]*lamps: 0/, '3D tab: a low warm sun in the west, lamps off');
  assert.match(html, /data-time3d="golden"/, '3D tab button');
  assert.match(web, /data-light-time="golden">Golden hour</, 'viewer button');
  assert.match(lighting, /mode === 'golden' \? 10 :/, 'viewer: the same sun height');
  assert.match(lighting, /mode === 'golden' \? 255 :/, 'viewer: the same sun direction');
  assert.match(lighting, /settings\.mode === 'golden' \? 0 :/, 'viewer: lamps off');
});
