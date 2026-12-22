import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sanitizeProperties } from '../road_texture/ui/web-selection.js';
import { embedPropertyImages } from '../road_texture/ui/web-export.js';

const PANO_ID = 'b'.repeat(64);
const PLAN_ID = 'a'.repeat(64);
const GAL_ID = 'c'.repeat(64);
const DEPTH_ID = 'd'.repeat(64);
const SEG_ID = 'e'.repeat(64);

test('sanitizeProperties keeps valid pano_enabled, pano_image, pano_depth, pano_seg, and pano_elements', () => {
  const clean = sanitizeProperties({
    units: [
      {
        id: 'u1',
        floor: 1,
        pano_enabled: true,
        pano_image: PANO_ID,
        pano_depth: DEPTH_ID,
        pano_seg: SEG_ID,
        pano_elements: [
          { id: 1, name: 'Wall', category: 'wall', color: '#DCD8CE', area_pct: 42.5, depth_avg: 0.31 },
          { id: 2, name: 'Furniture 1', category: 'furniture', color: 'invalid', area_pct: 8.2, depth_avg: 0.65 },
          { id: 0, name: 'Invalid zero id', category: 'wall' },
        ],
        plan_image: PLAN_ID,
        gallery: [GAL_ID],
      },
      { id: 'u2', floor: 1, pano_enabled: 1, pano_image: 'https://private.invalid/secret.jpg', pano_depth: 'bad' },
      { id: 'u3', floor: 2 },
    ],
  });
  assert.equal(clean.units[0].pano_enabled, true);
  assert.equal(clean.units[0].pano_image, PANO_ID);
  assert.equal(clean.units[0].pano_depth, DEPTH_ID);
  assert.equal(clean.units[0].pano_seg, SEG_ID);
  assert.equal(clean.units[0].pano_elements.length, 2);
  assert.equal(clean.units[0].pano_elements[0].color, '#dcd8ce');
  assert.equal(clean.units[0].pano_elements[1].color, '#8899aa');
  assert.equal(clean.units[1].pano_enabled, true);
  assert.equal(clean.units[1].pano_image, '');
  assert.equal(clean.units[1].pano_depth, '');
  assert.equal(clean.units[2].pano_enabled, false);
  assert.equal(clean.units[2].pano_image, '');
  assert.deepEqual(clean.units[2].pano_elements, []);
});

test('embedPropertyImages embeds JPEG pano/plan/gallery and lossless PNG depth/seg maps once', async () => {
  const properties = sanitizeProperties({
    units: [
      {
        id: 'u1',
        floor: 1,
        pano_enabled: true,
        pano_image: PANO_ID,
        pano_depth: DEPTH_ID,
        pano_seg: SEG_ID,
        plan_image: PLAN_ID,
        gallery: [GAL_ID, PANO_ID],
      },
    ],
  });
  const state = { scene: { object: { userData: { road_object: { properties } }, children: [] } } };
  const fetched = [];
  await embedPropertyImages(state, async (url) => {
    const s = String(url);
    fetched.push(s);
    const isPng = s.endsWith(DEPTH_ID) || s.endsWith(SEG_ID);
    const bytes = isPng ? new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]) : new Uint8Array([255, 216, 255]);
    return { ok: true, arrayBuffer: async () => bytes.buffer };
  });
  assert.equal(fetched.length, 5, 'plan, pano, depth, seg, and gallery should each be fetched once');
  assert.ok(state.propertyImages[PANO_ID].startsWith('data:image/jpeg;base64,'));
  assert.ok(state.propertyImages[DEPTH_ID].startsWith('data:image/png;base64,'));
  assert.ok(state.propertyImages[SEG_ID].startsWith('data:image/png;base64,'));
  assert.ok(state.propertyImages[PLAN_ID].startsWith('data:image/jpeg;base64,'));
  assert.ok(state.propertyImages[GAL_ID].startsWith('data:image/jpeg;base64,'));
});

test('exported HTML template and authoring editors wire 360° depth map, Tab Materials panel, and element picking', () => {
  const webExport = fs.readFileSync(new URL('../road_texture/ui/web-export.js', import.meta.url), 'utf8');
  for (const id of [
    'unitExploreAction', 'unitPanoAction', 'unitPanoViewer', 'unitPanoCanvas',
    'unitPanoTabBtn', 'unitPanoDepthBtn', 'unitPanoMatPanel', 'unitPanoColor',
    'unitPanoStrength', 'unitPanoPresets', 'unitPanoElementList', 'unitPanoWalk', 'unitPanoClose',
  ]) {
    assert.ok(webExport.includes(`id="${id}"`), `web-export.js missing #${id}`);
  }
  const webFloors = fs.readFileSync(new URL('../road_texture/ui/web-floors.js', import.meta.url), 'utf8');
  for (const token of [
    'openPano', 'closePano', 'isPanoOpen', 'PANO_MAT_PRESETS', 'pickElementAt',
    "e.key==='Tab'", 'SphereGeometry(500,60,40)', 'geo.scale(-1,1,1)', 'CanvasTexture',
  ]) {
    assert.ok(webFloors.includes(token), `web-floors.js missing ${token}`);
  }
  for (const rel of ['../road_texture/ui/unit-editor.js', '../road_texture/ui/building-survey.js', '../road_texture/ui/building-import.js']) {
    const src = fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
    for (const k of ['pano_enabled', 'pano_image', 'pano_depth', 'pano_seg', 'pano_elements']) {
      assert.ok(src.includes(k), `${rel} missing ${k}`);
    }
  }
});
