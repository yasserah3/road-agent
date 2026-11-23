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
