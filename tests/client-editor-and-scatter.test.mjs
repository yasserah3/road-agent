import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const threeURL = new URL('../road_texture/ui/vendor/three/three.module.min.js', import.meta.url).href;
register(`data:text/javascript,export async function resolve(s,c,n){if(s==='three')return{url:${JSON.stringify(threeURL)},shortCircuit:true};return n(s,c);}`);

const { kelvinToRGB } = await import('../road_texture/ui/web-lighting.js');
const { LOOK_PRESETS } = await import('../road_texture/ui/web-look.js');
const { scatterArray, scatterAlongSpline, sampleSpline2D, lampDefinitionsForAssets } = await import('../road_texture/ui/asset-scatter.js');
const { buildWebHTML } = await import('../road_texture/ui/web-export.js');

test('kelvinToRGB converts 2000K-10000K accurately', () => {
  const warm = kelvinToRGB(2000);
  const mid = kelvinToRGB(6500);
  const cool = kelvinToRGB(10000);
  assert.ok(warm[0] > warm[2], '2000K should be warmer (more red than blue)');
  assert.ok(Math.abs(mid[0] - mid[2]) < 0.15, '6500K should be near neutral white');
  assert.ok(cool[2] >= cool[0], '10000K should be cooler (blue >= red)');
});

test('LOOK_PRESETS provides named presets for the Client Editor', () => {
  for (const key of ['neutral', 'warm_archviz', 'cool_modern', 'golden_film', 'crisp_day', 'night_cinema', 'high_contrast']) {
    assert.ok(LOOK_PRESETS[key]?.label, `missing label for ${key}`);
    assert.ok(LOOK_PRESETS[key]?.settings, `missing settings for ${key}`);
  }
});

test('scatterArray places exact count spaced by gap with perpendicular normals', () => {
  const items = scatterArray([10, 20], [1, 0], { count: 4, gap: 15, kind: 'street_lamp' });
  assert.equal(items.length, 4);
  assert.deepEqual(items.map(i => i.x), [10, 25, 40, 55]);
  assert.ok(items.every(i => i.z === 20 && Math.abs(i.dx) < 1e-6 && Math.abs(i.dz - 1) < 1e-6));
  const lamps = lampDefinitionsForAssets(items);
  assert.equal(lamps.length, 4);
});

test('scatterAlongSpline samples smooth curve and double_lamp emits two light definitions', () => {
  const pts = [[0, 0], [20, 10], [40, 0], [60, 10]];
  const smooth = sampleSpline2D(pts, 8);
  assert.ok(smooth.length > pts.length);
  const items = scatterAlongSpline(pts, { count: 5, gap: 12, kind: 'double_lamp' });
  assert.equal(items.length, 5);
  const lamps = lampDefinitionsForAssets(items);
  assert.equal(lamps.length, 10);
});

test('buildWebHTML includes Client Editor drawer with Sky, Weather, Lamps (2000K-10000K), Look/LUT, Materials, and Camera', () => {
  const html = buildWebHTML({ version: 1, scene: { object: {} }, camera: { fov: 50, near: 0.1, far: 1000, position: [0, 10, 10], target: [0, 0, 0], navigation: {} } }, {});
  for (const id of ['clientEditorToggle', 'clientEditorPanel', 'lightingPanel', 'skyPreset', 'ceWeatherMode', 'ceWeatherDensity', 'lampPower', 'ceLampTemp', 'ceLookPreset', 'ceMatSelect', 'ceCamFov']) {
    assert.ok(html.includes(`id="${id}"`), `expected #${id} in exported HTML`);
  }
  assert.ok(html.includes('min="2000" max="10000"'), 'expected 2000K-10000K range on Kelvin slider');
});
