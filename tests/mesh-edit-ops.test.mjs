import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {
  extractTopology,
  moveVertices,
  mergeVertices,
  deleteFaces,
  extrudeFaces,
  insetFaces,
  subdivideFaces,
  flipFaceNormals,
  projectBoxUV,
  unwrapFacesToEmptyUdimTile,
} from '../road_texture/ui/mesh-edit-ops.js';

test('extractTopology finds unique vertices, edges, and faces on a box', () => {
  const box = new THREE.BoxGeometry(2, 2, 2);
  const topo = extractTopology(box.toNonIndexed());
  assert.equal(topo.vertices.length, 8);
  assert.equal(topo.faces.length, 12);
  assert.equal(topo.edges.length, 18);
});

test('moveVertices, mergeVertices, extrudeFaces, insetFaces, subdivideFaces, flipFaceNormals, and deleteFaces update geometry', () => {
  const box = new THREE.BoxGeometry(2, 2, 2).toNonIndexed();
  const moved = moveVertices(box, [0], [0, 1, 0]);
  assert.ok(extractTopology(moved).vertices.some(v => Math.abs(v.y - 2) < 1e-4));

  const merged = mergeVertices(box, [0, 1]);
  assert.equal(extractTopology(merged).vertices.length, 7);

  const sub = subdivideFaces(THREE, box, [0, 1]);
  assert.equal(extractTopology(sub).faces.length, 18);

  const ins = insetFaces(THREE, box, [0], 0.25);
  assert.equal(extractTopology(ins).faces.length, 18);

  const ext = extrudeFaces(THREE, box, [0], 0.5);
  assert.equal(extractTopology(ext).faces.length, 18);

  const flipped = flipFaceNormals(THREE, box, [0]);
  assert.equal(extractTopology(flipped).faces.length, 12);

  const deleted = deleteFaces(THREE, box, [0, 1]);
  assert.equal(extractTopology(deleted).faces.length, 10);
});

test('unwrapFacesToEmptyUdimTile requires UDIM (>1:1) and places grouped faces into empty tile', () => {
  const box = projectBoxUV(THREE, new THREE.BoxGeometry(2, 2, 2).toNonIndexed());
  assert.throws(() => unwrapFacesToEmptyUdimTile(THREE, box, [0, 1], { cols: 1, rows: 1 }), /1:1/);

  const res = unwrapFacesToEmptyUdimTile(THREE, box, [0, 1], { cols: 2, rows: 1 });
  assert.equal(res.tile.tile, 1002);
  assert.equal(res.tile.col, 1);
  const uv = res.geometry.attributes.uv;
  // Face 0 corners should now be inside U=[1..2], V=[0..1]
  assert.ok(uv.getX(0) >= 1.0 && uv.getX(0) <= 2.0);
  assert.ok(uv.getY(0) >= 0.0 && uv.getY(0) <= 1.0);
});
