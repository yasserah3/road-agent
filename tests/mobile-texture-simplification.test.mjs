import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {MeshoptSimplifier} from '../road_texture/ui/vendor/meshoptimizer/meshopt_simplifier.js';
import {simplifiedForPhone, packPhoneMeshes} from '../road_texture/ui/web-mobile-lite.js';
import {keepGeometryForPhone} from '../road_texture/ui/export-detail.js';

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


test('3D-tab imported assets keep original geometry in mobile exports', async () => {
  await MeshoptSimplifier.ready;
  const root = new THREE.Group();
  root.userData.rta_imported_asset = true;
  const geometry = new THREE.PlaneGeometry(20, 20, 80, 80);
  assert(geometry.attributes.position.count >= 4000, 'fixture exceeds phone simplification threshold');
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
  root.add(mesh);
  const keep = keepGeometryForPhone(geometry, [mesh]);
  assert.equal(keep, true, 'the imported-asset marker on its root protects child geometry');
  const pending = new Map([['imported-fbx', {geometry, worldScale: 1, reorder: false, keep}]]);
  const phone = await packPhoneMeshes(THREE, pending);
  assert.deepEqual(Object.keys(phone.packs), [],
    'the phone LOD builder must not decimate imported-asset geometry');
  assert.equal(phone.before, 0);
  assert.equal(phone.after, 0);
  root.clear();
  geometry.dispose();
});

test('ordinary generated geometry remains eligible for phone simplification', () => {
  const root = new THREE.Group();
  const geometry = new THREE.PlaneGeometry(20, 20, 80, 80);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
  root.add(mesh);
  assert.equal(keepGeometryForPhone(geometry, [mesh]), false,
    'this safeguard is scoped to explicitly imported assets');
  root.clear();
  geometry.dispose();
});
