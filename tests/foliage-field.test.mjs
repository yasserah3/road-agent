import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {createFoliageField, createFoliageFields, defaultDistances, encodeInstances, decodeInstances, impostorMaterial, assembleTemplate, templateFrom, STRIDE} from '../road_texture/ui/foliage-field.js';

const box = (n = 1) => new THREE.BoxGeometry(n, n, n);
function template() {
  const leaf = new THREE.MeshStandardMaterial({alphaTest: .5}), bark = new THREE.MeshStandardMaterial();
  return {name: 'tree', height: 5, radius: 3, distances: [50, 150, 1000],
          levels: [[{geometry: box(2), material: leaf}, {geometry: box(1), material: bark}], [{geometry: box(1), material: leaf}]],
          impostor: {frames: 8, elevations: [0, .7], cols: 4, rows: 4, radius: 3, center: [0, 3, 0], material: {map: null}}};
}
function row(count, step) {
  // copies straight ahead of a camera at the origin looking down -Z
  const values = new Float32Array(count * STRIDE);
  for (let i = 0; i < count; i++) values.set([0, 0, -(i + 1) * step, i, 1], i * STRIDE);
  return values;
}
const camera = () => { const c = new THREE.PerspectiveCamera(60, 1, .1, 5000); c.position.set(0, 2, 0); c.lookAt(0, 2, -10); c.updateMatrixWorld(); return c; };

test('copies survive the trip through the exported scene', () => {
  const values = row(50, 3.5), back = decodeInstances(encodeInstances(values));
  assert.deepEqual([...back], [...values]);
  const d = defaultDistances(6, 3, true);
  assert.equal(d.length, 4);
  for (let i = 1; i < d.length; i++) assert(d[i] > d[i - 1], 'each level reaches further');
  assert(d.at(-1) >= 1500, 'impostors reach far');
});

test('each copy is drawn at the level its distance asks for, all copies of a level in one draw call', () => {
  const field = createFoliageField(THREE, {template: template(), instances: row(120, 10), name: 'tree'});
  new THREE.Scene().add(field.group);
  assert(field.update(camera()), 'the first view fills the levels');
  const s = field.stats();
  // copies at 10, 20 ... 1200 m: under 50 m LOD0, to 150 LOD1, to 1000 the impostor, then none
  assert.deepEqual(s.drawn, [4, 10, 85]);
  assert.equal(s.drawCalls, 4, 'two parts at LOD0, one at LOD1, one impostor card');
  assert.equal(s.triangles, 4 * (12 + 12) + 10 * 12 + 85 * 2);
  assert.equal(field.update(camera()), false, 'an unmoved camera changes nothing');
  field.setBias(2); field.update(camera());
  assert.deepEqual(field.stats().drawn, [9, 20, 91], 'more detail further out, impostors further too');
  field.setEnabled(false); field.update(camera());
  assert.deepEqual(field.stats().drawn, [120, 0, 0], 'optimisation off: every copy in full');
  for (const mesh of field.group.children) { assert(mesh.isInstancedMesh); assert.equal(mesh.frustumCulled, false); assert.equal(mesh.raycast.length, 0); }
  field.dispose();
  assert.equal(field.group.parent, null);
});

test('copies out of view are culled, but those near the camera stay for their shadows', () => {
  const values = new Float32Array([0, 0, -30, 0, 1, 0, 0, 30, 0, 1, 0, 0, 400, 0, 1]);   // ahead, close behind, far behind
  const field = createFoliageField(THREE, {template: template(), instances: values});
  field.update(camera());
  assert.deepEqual(field.stats().drawn, [2, 0, 0]);
});

test('the impostor card turns to the camera and blends its two nearest views', () => {
  const material = impostorMaterial(THREE, {map: new THREE.Texture()}, {frames: 8, elevations: [0, .7], cols: 4, rows: 4, radius: 2, center: [0, 2, 0]});
  const shader = {uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader};
  material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /vec3 transformed = impCenter/);
  assert.doesNotMatch(shader.vertexShader, /#include <begin_vertex>|#include <beginnormal_vertex>/);
  assert.match(shader.fragmentShader, /mix\(texture2D\(map, vImpA\), texture2D\(map, vImpB\), vImpT\)/);
  assert.equal(shader.uniforms.impGrid.value.x, 8);
  assert.equal(material.customProgramCacheKey(), 'rta-plant-impostor-1');
});

test('a template from the LOD file round-trips as exported meshes, and the viewer rebuilds its field', () => {
  const file = new THREE.Group(), quad = new THREE.PlaneGeometry(1, 1);
  for (const [name, g] of [['LOD0_part_0', box(2)], ['LOD0_part_1', box(1)], ['LOD1_part_0', box(1)], ['Impostor', quad]]) { const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({map: name === 'Impostor' ? new THREE.DataTexture(new Uint8Array(4), 1, 1) : null})); m.name = name; file.add(m); }
  const node = assembleTemplate(THREE, file, {name: 'tree', height: 5, radius: 3, distances: [50, 150, 1000], instances: encodeInstances(row(30, 10)), count: 30,
                                              impostor: {frames: 8, elevations: [0, .7], cols: 4, rows: 4, radius: 3, center: [0, 3, 0]}});
  const t = templateFrom(node);
  assert.equal(t.levels.length, 2); assert.equal(t.levels[0].length, 2); assert(t.impostor.material.map);
  assert(node.children.every(c => !c.visible), 'the template itself is never drawn');
  // as the viewer: parsed back from JSON, then its field built and updated
  const scene = new THREE.Scene(); scene.add(node);
  const parsed = new THREE.ObjectLoader().parse(JSON.parse(JSON.stringify(scene.toJSON())));
  const fields = createFoliageFields(THREE, parsed);
  assert.equal(fields.fields.length, 1);
  fields.update(camera());
  assert.equal(fields.stats().copies, 30);
  assert.deepEqual(fields.fields[0].stats().drawn, [4, 10, 16]);
  assert.equal(createFoliageFields(THREE, parsed).fields.length, 0, 'a field is built once');
  fields.dispose();
});
