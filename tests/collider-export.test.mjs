import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

const threeURL = new URL('../road_texture/ui/vendor/three/three.module.min.js', import.meta.url).href;
register(`data:text/javascript,export async function resolve(s,c,n){if(s==='three')return{url:${JSON.stringify(threeURL)},shortCircuit:true};return n(s,c);}`);

const THREE = await import('three');
const {
  defaultCollider,
  normalizeCollider,
  resolveNodeCollider,
  propagateColliderToArrays,
  computeConcaveCells,
  computeConvexBounds,
  buildColliderPreviewGroup,
  checkColliderWall,
} = await import('../road_texture/ui/collider-utils.js');
const { sanitizeProperties } = await import('../road_texture/ui/web-selection.js');

test('collider normalization & extra options (convex, concave, mesh)', () => {
  const def = defaultCollider();
  assert.equal(def.enabled, false);
  assert.equal(def.type, 'convex');
  assert.equal(def.collisionLayer, 'default');

  const concave = normalizeCollider({
    enabled: true,
    type: 'concave',
    isTrigger: true,
    doubleSided: true,
    stepClimb: true,
    margin: 0.15,
    friction: 0.9,
    bounciness: 0.4,
    collisionLayer: 'building',
    showWireframe: false,
  });
  assert.equal(concave.enabled, true);
  assert.equal(concave.type, 'concave');
  assert.equal(concave.isTrigger, true);
  assert.equal(concave.doubleSided, true);
  assert.equal(concave.stepClimb, true);
  assert.equal(concave.margin, 0.15);
  assert.equal(concave.collisionLayer, 'building');
  assert.equal(concave.showWireframe, false);

  const meshCol = normalizeCollider({ enabled: true, type: 'mesh', collisionLayer: 'invalid_layer' });
  assert.equal(meshCol.type, 'mesh');
  assert.equal(meshCol.collisionLayer, 'default');
});

test('propagateColliderToArrays copies collider to every array & instance object sharing object_id', () => {
  const scene = new THREE.Group();
  const makeInstance = (copyId, objId, arrayId = '') => {
    const grp = new THREE.Group();
    grp.userData.road_object = { id: `${objId}:${copyId}`, object_id: objId, copy_id: copyId, properties: {} };
    if (arrayId) grp.userData.arrayId = arrayId;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial());
    grp.add(mesh);
    scene.add(grp);
    return { grp, mesh };
  };

  const a1 = makeInstance('c1', 'obj_arch', 'arr_1');
  const a2 = makeInstance('c2', 'obj_arch', 'arr_1');
  const a3 = makeInstance('c3', 'obj_other');

  const col = normalizeCollider({ enabled: true, type: 'concave', margin: 0.12, collisionLayer: 'prop' });
  const count = propagateColliderToArrays(scene, 'obj_arch', col);
  assert.equal(count, 2);

  assert.equal(resolveNodeCollider(a1.mesh).enabled, true);
  assert.equal(resolveNodeCollider(a1.mesh).type, 'concave');
  assert.equal(resolveNodeCollider(a2.mesh).enabled, true);
  assert.equal(resolveNodeCollider(a2.mesh).margin, 0.12);
  assert.equal(resolveNodeCollider(a3.mesh), null);
});

test('concave cells, convex hull bounds, preview wireframe groups & wall collision enforcement', () => {
  const root = new THREE.Group();
  const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 0.4), new THREE.MeshBasicMaterial());
  wallMesh.position.set(0, 1.5, -2);
  root.add(wallMesh);
  root.updateMatrixWorld(true);

  const cells = computeConcaveCells(THREE, [wallMesh], { resolution: 4, margin: 0.05 });
  assert.ok(cells.length > 0);
  const hull = computeConvexBounds(THREE, [wallMesh], { margin: 0.05 });
  assert.ok(hull && hull.dirs.length === 26);

  for (const type of ['convex', 'concave', 'mesh']) {
    const grp = buildColliderPreviewGroup(THREE, root, { enabled: true, type });
    assert.ok(grp.children.length > 0, `expected wireframe geometry for ${type}`);
  }

  const ray = new THREE.Raycaster();
  const from = new THREE.Vector3(0, 1.0, 0);
  const dir = new THREE.Vector3(0, 0, -1);

  // Collider ON -> blocks movement within margin
  wallMesh.userData.rta_collider = normalizeCollider({ enabled: true, type: 'mesh', margin: 0.1 });
  assert.equal(checkColliderWall(THREE, ray, from, dir, 1.85, [wallMesh]), true);

  // Collider OFF -> pass-through
  wallMesh.userData.rta_collider = normalizeCollider({ enabled: false, type: 'mesh' });
  assert.equal(checkColliderWall(THREE, ray, from, dir, 1.85, [wallMesh]), false);

  // Trigger Only -> pass-through
  wallMesh.userData.rta_collider = normalizeCollider({ enabled: true, type: 'convex', isTrigger: true });
  assert.equal(checkColliderWall(THREE, ray, from, dir, 1.85, [wallMesh]), false);
});

test('web-selection sanitizeProperties preserves collider for HTML export', () => {
  const clean = sanitizeProperties({
    name: 'Bench',
    collider: {
      enabled: true,
      type: 'concave',
      isTrigger: false,
      doubleSided: true,
      stepClimb: true,
      margin: 0.08,
      friction: 0.75,
      bounciness: 0.1,
      collisionLayer: 'prop',
      showWireframe: true,
    },
  });
  assert.ok(clean.collider);
  assert.equal(clean.collider.enabled, true);
  assert.equal(clean.collider.type, 'concave');
  assert.equal(clean.collider.doubleSided, true);
  assert.equal(clean.collider.margin, 0.08);
});
