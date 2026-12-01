import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../road_texture/ui/vendor/three/three.module.min.js';
import {
  extractTopology,
  moveVertices,
  mergeVertices,
  smoothVertices,
  deleteFaces,
  extrudeFaces,
  insetFaces,
  subdivideFaces,
  flipFaceNormals,
  pokeFaces,
  duplicateFaces,
  flattenFaces,
  bridgeEdges,
  selectEdgeLoop,
  projectBoxUV,
  projectCylinderUV,
  projectSphereUV,
  packUVIslands,
  weldUVs,
  alignUVs,
  snapUVs,
  relaxUVs,
  unwrapFacesToEmptyUdimTile,
} from '../road_texture/ui/mesh-edit-ops.js';

test('extractTopology finds unique vertices, real edges, and coplanar polygon faces on indexed and non-indexed boxes', () => {
  const box = new THREE.BoxGeometry(2, 2, 2);
  const indexedTopo = extractTopology(box);
  assert.equal(indexedTopo.vertices.length, 8);
  assert.equal(indexedTopo.faces.length, 12);
  assert.equal(indexedTopo.polys.length, 6);
  assert.equal(indexedTopo.edges.filter(e => !e.isInternal).length, 12);

  const topo = extractTopology(box.toNonIndexed());
  assert.equal(topo.vertices.length, 8);
  assert.equal(topo.faces.length, 12);
  assert.equal(topo.edges.length, 18);
  assert.equal(topo.polys.length, 6);
  assert.equal(topo.edges.filter(e => !e.isInternal).length, 12);

  // Extruding a full coplanar quad face omits the internal diagonal wall (6 real faces, 16 outer edges, 0 diagonals shown)
  const extQuad = extrudeFaces(THREE, box.toNonIndexed(), topo.polys[0].faces, 0.5);
  const extTopo = extractTopology(extQuad);
  assert.equal(extTopo.faces.length, 20);
  assert.equal(extTopo.polys.length, 6);
  assert.equal(extTopo.edges.filter(e => !e.isInternal).length, 16);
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

test('Blender-style edit ops: smoothVertices, pokeFaces, duplicateFaces, flattenFaces, bridgeEdges, selectEdgeLoop', () => {
  const box = new THREE.BoxGeometry(2, 2, 2).toNonIndexed();

  const moved = moveVertices(box, [0], [2, 2, 2]);
  const smoothed = smoothVertices(moved, [0], 0.5);
  const v0Orig = extractTopology(moved).vertices[0];
  const v0Smooth = extractTopology(smoothed).vertices[0];
  assert.ok(v0Smooth.x < v0Orig.x && v0Smooth.y < v0Orig.y && v0Smooth.z < v0Orig.z);

  const poked = pokeFaces(THREE, box, [0]);
  assert.equal(extractTopology(poked).faces.length, 14);

  const duped = duplicateFaces(THREE, box, [0, 1], 0.5);
  assert.equal(extractTopology(duped).faces.length, 14);

  const flat = flattenFaces(moved, [0]);
  assert.equal(extractTopology(flat).faces.length, 12);

  const bridged = bridgeEdges(THREE, box, [0, 2]);
  assert.equal(extractTopology(bridged).faces.length, 14);

  const loop = selectEdgeLoop(box, [0]);
  assert.ok(loop.length >= 1);
});

test('Blender-style UV ops: cylinder/sphere projections, packUVIslands, weldUVs, alignUVs, snapUVs, relaxUVs', () => {
  const box = new THREE.BoxGeometry(2, 2, 2).toNonIndexed();

  const cyl = projectCylinderUV(THREE, box);
  assert.ok(cyl.attributes.uv && cyl.attributes.uv.count === 36);

  const sph = projectSphereUV(THREE, box);
  assert.ok(sph.attributes.uv && sph.attributes.uv.count === 36);

  const packed = packUVIslands(THREE, projectBoxUV(THREE, box), 0.02);
  const pUv = packed.attributes.uv;
  for (let i = 0; i < pUv.count; i++) {
    assert.ok(pUv.getX(i) >= 0 && pUv.getX(i) <= 1.0001);
    assert.ok(pUv.getY(i) >= 0 && pUv.getY(i) <= 1.0001);
  }

  const welded = weldUVs(packed, [0, 1]);
  assert.ok(Math.abs(welded.attributes.uv.getX(0) - welded.attributes.uv.getX(1)) < 1e-6);

  const alignedU = alignUVs(packed, [0, 2], 'u');
  assert.ok(Math.abs(alignedU.attributes.uv.getX(0) - alignedU.attributes.uv.getX(2)) < 1e-6);

  const alignedV = alignUVs(packed, [0, 2], 'v');
  assert.ok(Math.abs(alignedV.attributes.uv.getY(0) - alignedV.attributes.uv.getY(2)) < 1e-6);

  const snapped = snapUVs(packed, [0, 1, 2], 8);
  assert.ok(Math.abs(snapped.attributes.uv.getX(0) * 8 - Math.round(snapped.attributes.uv.getX(0) * 8)) < 1e-6);

  const relaxed = relaxUVs(packed, [0, 1, 2], 0.5);
  assert.equal(relaxed.attributes.uv.count, 36);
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
