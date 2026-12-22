import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sanitizeProperties } from '../road_texture/ui/web-selection.js';
import { embedPropertyImages } from '../road_texture/ui/web-export.js';

const PANO_ID = 'b'.repeat(64);
const PLAN_ID = 'a'.repeat(64);
const GAL_ID = 'c'.repeat(64);

test('sanitizeProperties keeps valid pano_enabled and pano_image and discards private URLs', () => {
  const clean = sanitizeProperties({
    units: [
      { id: 'u1', floor: 1, pano_enabled: true, pano_image: PANO_ID, plan_image: PLAN_ID, gallery: [GAL_ID] },
      { id: 'u2', floor: 1, pano_enabled: 1, pano_image: 'https://private.invalid/secret.jpg' },
      { id: 'u3', floor: 2 },
    ],
  });
  assert.equal(clean.units[0].pano_enabled, true);
  assert.equal(clean.units[0].pano_image, PANO_ID);
  assert.equal(clean.units[1].pano_enabled, true);
  assert.equal(clean.units[1].pano_image, '');
  assert.equal(clean.units[2].pano_enabled, false);
  assert.equal(clean.units[2].pano_image, '');
});

test('embedPropertyImages embeds unit pano_image once alongside plan_image and gallery', async () => {
  const properties = sanitizeProperties({
    units: [
      { id: 'u1', floor: 1, pano_enabled: true, pano_image: PANO_ID, plan_image: PLAN_ID, gallery: [GAL_ID, PANO_ID] },
    ],
  });
  const state = { scene: { object: { userData: { road_object: { properties } }, children: [] } } };
  const fetched = [];
  await embedPropertyImages(state, async (url) => {
    fetched.push(url);
    return { ok: true, arrayBuffer: async () => new Uint8Array([255, 216, 255]).buffer };
  });
  assert.equal(fetched.length, 3, 'plan_image, pano_image, and gallery image should each be fetched once');
  assert.ok(state.propertyImages[PANO_ID], 'pano_image must be embedded in state.propertyImages');
  assert.ok(state.propertyImages[PLAN_ID], 'plan_image must be embedded');
  assert.ok(state.propertyImages[GAL_ID], 'gallery image must be embedded');
});

test('exported HTML template and authoring editors wire 360° experience controls', () => {
  const webExport = fs.readFileSync(new URL('../road_texture/ui/web-export.js', import.meta.url), 'utf8');
  for (const id of ['unitExploreAction', 'unitPanoAction', 'unitPanoViewer', 'unitPanoCanvas', 'unitPanoWalk', 'unitPanoClose']) {
    assert.ok(webExport.includes(`id="${id}"`), `web-export.js missing #${id}`);
  }
  const webFloors = fs.readFileSync(new URL('../road_texture/ui/web-floors.js', import.meta.url), 'utf8');
  for (const token of ['openPano', 'closePano', 'isPanoOpen', 'unitPanoAction', 'unitPanoViewer', 'SphereGeometry(500,60,40)', 'geo.scale(-1,1,1)']) {
    assert.ok(webFloors.includes(token), `web-floors.js missing ${token}`);
  }
  const unitEditor = fs.readFileSync(new URL('../road_texture/ui/unit-editor.js', import.meta.url), 'utf8');
  assert.ok(unitEditor.includes('pano_enabled') && unitEditor.includes('pano_image'), 'unit-editor.js must edit pano_enabled/pano_image');
  const survey = fs.readFileSync(new URL('../road_texture/ui/building-survey.js', import.meta.url), 'utf8');
  assert.ok(survey.includes('pano_enabled') && survey.includes('pano_image'), 'building-survey.js must edit pano_enabled/pano_image');
  const bi = fs.readFileSync(new URL('../road_texture/ui/building-import.js', import.meta.url), 'utf8');
  assert.ok(bi.includes('pano_enabled') && bi.includes('pano_image'), 'building-import.js must forward pano_enabled/pano_image');
});
