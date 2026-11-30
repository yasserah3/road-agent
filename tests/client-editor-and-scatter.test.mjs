import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const threeURL = new URL('../road_texture/ui/vendor/three/three.module.min.js', import.meta.url).href;
register(`data:text/javascript,export async function resolve(s,c,n){if(s==='three')return{url:${JSON.stringify(threeURL)},shortCircuit:true};return n(s,c);}`);

const { kelvinToRGB } = await import('../road_texture/ui/web-lighting.js');
const { LOOK_PRESETS } = await import('../road_texture/ui/web-look.js');
const { scatterArray, scatterAlongSpline, sampleSpline2D, lampDefinitionsForAssets, createAssetLayer, recomputeLayerItems, flattenAssetLayers, maskToWorldXZ, worldToMaskXZ } = await import('../road_texture/ui/asset-scatter.js');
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

test('scatterAlongSpline distributes evenly from start to end ignoring gap and double_lamp emits two light definitions', () => {
  const pts = [[0, 0], [20, 10], [40, 0], [60, 10]];
  const smooth = sampleSpline2D(pts, 8);
  assert.ok(smooth.length > pts.length);
  const items = scatterAlongSpline(pts, { count: 5, gap: 999, kind: 'double_lamp' });
  assert.equal(items.length, 5);
  assert.ok(Math.hypot(items[0].x - 0, items[0].z - 0) < 1e-6);
  assert.ok(Math.hypot(items[4].x - 60, items[4].z - 10) < 1e-6);
  const lamps = lampDefinitionsForAssets(items);
  assert.equal(lamps.length, 10);
});

test('createAssetLayer, recomputeLayerItems, and flattenAssetLayers support editing layers', () => {
  const layer = createAssetLayer({
    name: 'Boulevard Lamps',
    kind: 'single_lamp',
    mode: 'spline',
    count: 3,
    gap: 50,
    points: [[0, 0], [10, 0], [20, 0]],
    y: 0.5,
  });
  assert.equal(layer.items.length, 3);
  assert.equal(layer.items[0].x, 0);
  assert.equal(layer.items[2].x, 20);

  layer.count = 5;
  layer.kind = 'double_lamp';
  layer.offsetX = 2;
  recomputeLayerItems(layer);
  assert.equal(layer.items.length, 5);
  assert.equal(layer.items[0].x, 2);
  assert.equal(layer.items[4].x, 22);
  assert.equal(layer.items[0].kind, 'double_lamp');

  const flat = flattenAssetLayers([layer]);
  assert.equal(flat.length, 5);
  assert.equal(flat[0].layerId, layer.id);
});

test('buildWebHTML includes Client Editor drawer with Sky, Weather, Lamps (2000K-10000K), Look/LUT, Materials, and Camera', () => {
  const html = buildWebHTML({ version: 1, scene: { object: {} }, camera: { fov: 50, near: 0.1, far: 1000, position: [0, 10, 10], target: [0, 0, 0], navigation: {} } }, {});
  for (const id of ['clientEditorToggle', 'clientEditorPanel', 'lightingPanel', 'skyPreset', 'ceWeatherMode', 'ceWeatherDensity', 'lampPower', 'ceLampTemp', 'ceLookPreset', 'ceMatSelect', 'ceMatPackage', 'ceCamFov']) {
    assert.ok(html.includes(`id="${id}"`), `expected #${id} in exported HTML`);
  }
  assert.ok(html.includes('min="2000" max="10000"'), 'expected 2000K-10000K range on Kelvin slider');
});

test('maskToWorldXZ and worldToMaskXZ preserve exact imported scene plan origin (x0, z0) and autoY snaps to surface', () => {
  const planMask = { width: 1000, height: 800, plan: { x0: -120, z0: 45, mpp: 0.5 } };
  const [wx, wz] = maskToWorldXZ(300, 200, planMask, 1.1);
  assert.equal(wx, -120 + 300 * 0.5);
  assert.equal(wz, 45 + 200 * 0.5);
  assert.deepEqual(worldToMaskXZ(wx, wz, planMask, 1.1), [300, 200]);

  const roadMask = { width: 400, height: 200 };
  assert.deepEqual(maskToWorldXZ(250, 100, roadMask, 2.0), [100, 0]);
  assert.deepEqual(worldToMaskXZ(100, 0, roadMask, 2.0), [250, 100]);

  const layer = createAssetLayer({ kind: 'street_lamp', mode: 'individual', autoY: true, y: 0.2, points: [[wx, wz]] });
  const defs = lampDefinitionsForAssets(flattenAssetLayers([layer]), () => 3.5);
  assert.deepEqual(defs[0].slice(0, 3), [wx, 3.7, wz]);
});
