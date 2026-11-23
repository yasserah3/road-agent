import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {MeshoptSimplifier} from '../road_texture/ui/vendor/meshoptimizer/meshopt_simplifier.js';
import {simplifiedForPhone} from '../road_texture/ui/web-mobile-lite.js';

test('phone simplification passes every UV channel into the attribute error metric', async () => {
  await MeshoptSimplifier.ready;
  const geometry = new THREE.PlaneGeometry(100, 100, 72, 72);
  geometry.setAttribute('uv1', geometry.attributes.uv.clone());
  const originalCount = geometry.index.count;
  const simplifyWithAttributes = MeshoptSimplifier.simplifyWithAttributes;
  const simplifyPositionOnly = MeshoptSimplifier.simplify;
  let received = null;
  MeshoptSimplifier.simplifyWithAttributes = (...args) => {
    received = args;
    return [args[0].slice(0, args[7]), 0];
  };
  MeshoptSimplifier.simplify = () => {
    throw new Error('textured geometry must use attribute-aware simplification');
  };
  try {
    const reduced = simplifiedForPhone(THREE, geometry);
    assert(reduced, 'the test mesh produces a reduced phone geometry');
    assert(received, 'the attribute-aware simplifier was called');
    assert.equal(received[1].length, geometry.attributes.position.count * 3);
    assert.equal(received[2], 3, 'position stride');
    assert.equal(received[4], 7, 'normal, UV0 and UV1 are all included');
    assert.equal(received[3].length, geometry.attributes.position.count * 7);
    assert.equal(received[5].length, 7, 'one error weight per attribute component');
    assert(received[5].filter(weight => weight >= 10).length >= 4,
      'both UV channels receive texture-preservation weights');
    assert(reduced.index.count < originalCount);
    assert.equal(reduced.attributes.uv, geometry.attributes.uv, 'UV data remains attached to its original vertices');
    assert.equal(reduced.attributes.uv1, geometry.attributes.uv1, 'the second UV channel remains attached');
  } finally {
    MeshoptSimplifier.simplifyWithAttributes = simplifyWithAttributes;
    MeshoptSimplifier.simplify = simplifyPositionOnly;
    geometry.dispose();
  }
});

test('Original images disables the phone-only image downscale', async () => {
  const {phoneImageLimit, smallerImage} = await import('../road_texture/ui/web-mobile-lite.js');
  const original = 'data:image/jpeg;base64,AAAA';
  assert.equal(phoneImageLimit('off', 2048), Infinity,
    'Original images must bypass the phone-only 1024 px resize');
  assert.equal(phoneImageLimit('on', 2048), 2048,
    'compressed exports use the selected shared maximum size for any uncompressed fallback images');
  assert.equal(phoneImageLimit('small', 4096), 4096);
  assert.equal(await smallerImage(original, phoneImageLimit('off', 2048)), original);
});


test('Original images setting reaches both mobile scene textures and building images', async () => {
  const {lightenForPhone} = await import('../road_texture/ui/web-mobile-lite.js');
  const previous = globalThis.createImageBitmap;
  const calls = [];
  globalThis.createImageBitmap = async (_blob, options = {}) => {
    calls.push(options);
    if (options.resizeWidth !== undefined) throw new Error('unexpected mobile image resize');
    return {width: 4096, height: 2048, close() {}};
  };
  const original = 'data:image/jpeg;base64,AAAA';
  const state = {
    scene: {
      object: {children: [], userData: {}},
      geometries: [],
      images: [{uuid: 'scene-texture', url: original}],
      textures: [],
      materials: []
    },
    propertyImages: {building: original}
  };
  try {
    const lite = await lightenForPhone(state, null, () => {}, {maxImageSize: Infinity});
    assert.equal(lite.scene.images[0].url, original);
    assert.equal(lite.propertyImages.building, original);
    assert.equal(calls.length, 2, 'both image paths inspect the source image');
    assert(calls.every(options => options.resizeWidth === undefined),
      'neither scene textures nor building images should request resized bitmaps');
  } finally {
    if (previous === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = previous;
  }
});

test('mobile image resizing honours the selected maximum for scene and building images', async () => {
  const {lightenForPhone} = await import('../road_texture/ui/web-mobile-lite.js');
  const previous = globalThis.createImageBitmap;
  const resizeOptions = [];
  globalThis.createImageBitmap = async (_blob, options = {}) => {
    if (options.resizeWidth !== undefined) resizeOptions.push([options.resizeWidth, options.resizeHeight]);
    return {width: 4096, height: 2048, close() {}};
  };
  const original = 'data:image/jpeg;base64,AAAA';
  const state = {
    scene: {
      object: {children: [], userData: {}},
      geometries: [],
      images: [{uuid: 'scene-texture', url: original}],
      textures: [],
      materials: []
    },
    propertyImages: {building: original}
  };
  try {
    await lightenForPhone(state, null, () => {}, {maxImageSize: 2048});
    assert.deepEqual(resizeOptions, [[2048, 1024], [2048, 1024]],
      'both mobile image paths use the requested 2048 px maximum');
  } finally {
    if (previous === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = previous;
  }
});
