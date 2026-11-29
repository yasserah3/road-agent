import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {tracerUvSets} from '../road_texture/ui/web-still-render.js';

test('the path tracer is given each texture\'s own UV set, and the meshes get their geometry back', () => {
  const scene = new THREE.Scene();
  const geometry = new THREE.PlaneGeometry(1, 1), second = new THREE.BufferAttribute(new Float32Array(geometry.attributes.uv.count * 2).fill(.25), 2);
  geometry.setAttribute('uv1', second);
  const map = new THREE.Texture(); map.channel = 1;
  const onSecond = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({map}));
  const plain = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({map: new THREE.Texture()}));
  const missing = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({map}));   // channel 1 but no uv1: left as it is
  scene.add(onSecond, plain, missing);
  const before = [onSecond.geometry, plain.geometry, missing.geometry];
  const restore = tracerUvSets(THREE, scene);
  assert.notEqual(onSecond.geometry, before[0]);
  assert.equal(onSecond.geometry.attributes.uv, second, 'the second set reads as the first');
  assert.equal(onSecond.geometry.attributes.position, before[0].attributes.position, 'the data is shared, not copied');
  assert.equal(onSecond.geometry.index, before[0].index);
  assert.equal(before[0].attributes.uv !== second, true, 'the mesh\'s own geometry is untouched');
  assert.equal(plain.geometry, before[1]); assert.equal(missing.geometry, before[2]);
  restore();
  assert.deepEqual([onSecond.geometry, plain.geometry, missing.geometry], before);
});
