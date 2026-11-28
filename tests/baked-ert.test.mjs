import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
const {parseERT, objectGeometry, transferUVs, bakedMaterial, createBakedLight, nameKey} = await import('../road_texture/ui/web-baked.js');

const file = readFileSync(new URL('./fixtures/sample-floor.ert', import.meta.url));
const {placement} = JSON.parse(readFileSync(new URL('./fixtures/sample-floor.json', import.meta.url), 'utf8'));
const fakeImage = () => ({width: 32, height: 32, close() {}});

test('the .ert file is read and checked', async () => {
  const ert = await parseERT(file);
  assert.equal(ert.manifest.format, 'ert');
  assert.deepEqual(ert.manifest.objects.map(o => o.name), ['Wall 01', 'Sofa']);
  assert.deepEqual(ert.manifest.maps, ['lighting', 'ambient_occlusion']);
  const g = await objectGeometry(ert, ert.manifest.objects[0]);
  assert.equal(g.positions.length, 12 * 9); assert.equal(g.uvs.length, 12 * 6);
  const bad = new Uint8Array(file); bad[70] ^= 1;
  await assert.rejects(parseERT(bad), /damaged/);
  const part = new Uint8Array(file); part[part.length - 40] ^= 1;
  const opened = await parseERT(part);
  await assert.rejects((async () => { for (const o of opened.manifest.objects) for (const ref of Object.values(o.maps)) await opened.chunk(ref.chunk); })(), /checksum/);
  await assert.rejects(parseERT(new Uint8Array(100)), /not an .ert/);
  assert.equal(nameKey('Wall 01'), 'Wall_01');
});

// the file's wall in building coordinates
async function wall() {
  const ert = await parseERT(file), g = await objectGeometry(ert, ert.manifest.objects[0]), m = new THREE.Matrix4().fromArray(placement), tri = new Float32Array(g.positions.length), v = new THREE.Vector3();
  for (let i = 0; i < tri.length; i += 3) { v.set(g.positions[i], g.positions[i + 1], g.positions[i + 2]).applyMatrix4(m); tri.set([v.x, v.y, v.z], i); }
  return {tri, uvs: g.uvs};
}
const uvAt = (tri, uvs, p, n) => {   // the file's UV at a point of one of its faces (reference)
  for (let t = 0; t < tri.length / 9; t++) {
    const a = new THREE.Vector3(...tri.slice(t * 9, t * 9 + 3)), b = new THREE.Vector3(...tri.slice(t * 9 + 3, t * 9 + 6)), c = new THREE.Vector3(...tri.slice(t * 9 + 6, t * 9 + 9));
    const nn = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize(); if (nn.dot(n) < .9) continue;
    const w = new THREE.Triangle(a, b, c).getBarycoord(p, new THREE.Vector3()); if (Math.min(w.x, w.y, w.z) < -1e-4 || Math.abs(p.clone().sub(a).dot(nn)) > 1e-4) continue;
    return [w.x * uvs[t * 6] + w.y * uvs[t * 6 + 2] + w.z * uvs[t * 6 + 4], w.x * uvs[t * 6 + 1] + w.y * uvs[t * 6 + 3] + w.z * uvs[t * 6 + 5]];
  }
  return null;
};

test('bake UVs are carried onto a mesh with other triangles, split at seams', async () => {
  const {tri, uvs} = await wall();
  // the same wall, made by three.js (its own triangles and vertex order, 2 x 2 segments on each side)
  const geometry = new THREE.BoxGeometry(4, 3, .2, 2, 2, 1); geometry.translate(0, 1.5, 0);
  const out = transferUVs(THREE, geometry, tri, uvs);
  assert.ok(out); assert.equal(out.total, geometry.index.count / 3); assert.equal(out.matched, out.total, 'every triangle found its place');
  const pos = out.geometry.getAttribute('position'), uv1 = out.geometry.getAttribute('uv1'), index = out.geometry.index;
  assert.ok(out.geometry.getAttribute('uv') && out.geometry.getAttribute('normal'), 'its own attributes are kept');
  // every corner's UV is the file's UV at that point of that face
  for (let f = 0; f < index.count / 3; f++) {
    const ids = [0, 1, 2].map(k => index.getX(f * 3 + k)), p = ids.map(i => new THREE.Vector3().fromBufferAttribute(pos, i));
    const n = new THREE.Vector3().crossVectors(p[1].clone().sub(p[0]), p[2].clone().sub(p[0])).normalize();
    ids.forEach((i, k) => { const want = uvAt(tri, uvs, p[k], n); assert.ok(want); assert.ok(Math.abs(uv1.getX(i) - want[0]) < 1e-4 && Math.abs(uv1.getY(i) - want[1]) < 1e-4, `corner ${f}/${k}`); });
  }
  assert.equal(out.geometry.groups.length, geometry.groups.length, 'material groups kept');
});

test('a mesh elsewhere takes nothing', async () => {
  const {tri, uvs} = await wall();
  const geometry = new THREE.BoxGeometry(1, 1, 1); geometry.translate(20, 0, 0);
  assert.equal(transferUVs(THREE, geometry, tri, uvs).matched, 0);
});

test('baked materials show the baked light alone', () => {
  const t = new THREE.Texture(), ao = new THREE.Texture(), own = new THREE.MeshStandardMaterial({color: 0x336699, map: new THREE.Texture(), transparent: true, opacity: .5});
  const lit = bakedMaterial(THREE, own, {lighting: t, ambient_occlusion: ao});
  assert.ok(lit.isMeshBasicMaterial, 'lit by nothing else'); assert.equal(lit.lightMap, t); assert.equal(lit.aoMap, ao); assert.equal(lit.map, own.map); assert.equal(lit.color.getHex(), 0x336699);
  assert.equal(lit.lightMapIntensity, Math.PI); assert.ok(lit.transparent); assert.equal(lit.opacity, .5);
  const complete = bakedMaterial(THREE, own, {complete: t});
  assert.equal(complete.map, t); assert.equal(complete.lightMap, null); assert.equal(complete.color.getHex(), 0xffffff);
  const shadows = bakedMaterial(THREE, own, {shadows: ao});
  assert.equal(shadows.lightMap, ao);
});

test('the controller bakes a floor by names (and boxes for units), only where asked, and takes it off', async () => {
  const root = new THREE.Group(), frame = new THREE.Matrix4().makeTranslation(100, 0, 50);
  const holder = new THREE.Group(); holder.matrixAutoUpdate = true; holder.position.set(100, 0, 50); root.add(holder);
  const wallGeometry = new THREE.BoxGeometry(4, 3, .2); wallGeometry.translate(0, 1.5, 0);
  const wallMesh = new THREE.Mesh(wallGeometry, new THREE.MeshStandardMaterial()); wallMesh.name = 'Wall_01'; holder.add(wallMesh);
  const sofaGeometry = new THREE.BoxGeometry(2, .5, 1); sofaGeometry.translate(1, .25, 1);
  const sofa = new THREE.Mesh(sofaGeometry, new THREE.MeshStandardMaterial()); sofa.name = 'rtaunit-unit_abcd'; holder.add(sofa);   // renamed by the floor view
  const other = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()); other.name = 'Wall_02'; holder.add(other);
  let loads = 0;
  const light = createBakedLight(THREE, {load: async (id, floor) => { loads++; assert.deepEqual([id, floor], ['abcdefabcdef', 1]); return {bytes: file, placement}; }, decode: fakeImage});
  const own = {wall: [wallMesh.geometry, wallMesh.material], other: [other.geometry, other.material]};
  const r = await light.apply({objectId: 'abcdefabcdef', floor: 1, root, frame});
  assert.equal(r.applied, 2); assert.equal(light.active, 2);
  assert.ok(wallMesh.material.isMeshBasicMaterial && wallMesh.material.lightMap && wallMesh.material.aoMap);
  assert.equal(wallMesh.material.lightMap.channel, 1); assert.ok(wallMesh.geometry.getAttribute('uv1'));
  assert.ok(sofa.material.isMeshBasicMaterial, 'found by its box');
  assert.equal(other.material, own.other[1], 'not in the file: live light');
  light.restore();
  assert.equal(wallMesh.geometry, own.wall[0]); assert.equal(wallMesh.material, own.wall[1]); assert.equal(light.active, 0);
  // a unit: only what is inside it
  const r2 = await light.apply({objectId: 'abcdefabcdef', floor: 1, root, frame, within: box => box.min.x > -.5});
  assert.equal(r2.applied, 1); assert.ok(sofa.material.isMeshBasicMaterial); assert.equal(wallMesh.material, own.wall[1]);
  assert.equal(loads, 1, 'the floor is read once');
  light.dispose(); assert.equal(light.active, 0);
});
