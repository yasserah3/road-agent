// Collider utilities for Object Editor, Array Inheritance, Walk Simulation & Exported HTML.
// Pure module accepting THREE as parameter so it works in editor, exported HTML runtime, and Node tests.

export const COLLIDER_TYPES = ['convex', 'concave', 'mesh'];
export const COLLISION_LAYERS = ['default', 'building', 'prop', 'ground', 'invisible_wall'];

export function defaultCollider(overrides = {}) {
  return normalizeCollider({
    enabled: false,
    type: 'convex',
    isTrigger: false,
    doubleSided: false,
    stepClimb: false,
    margin: 0.05,
    friction: 0.6,
    bounciness: 0.0,
    collisionLayer: 'default',
    showWireframe: true,
    ...overrides,
  });
}

export function normalizeCollider(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      enabled: false,
      type: 'convex',
      isTrigger: false,
      doubleSided: false,
      stepClimb: false,
      margin: 0.05,
      friction: 0.6,
      bounciness: 0.0,
      collisionLayer: 'default',
      showWireframe: true,
    };
  }
  const typeRaw = String(raw.type || 'convex').toLowerCase().trim();
  const type = COLLIDER_TYPES.includes(typeRaw) ? typeRaw : 'convex';
  const layerRaw = String(raw.collisionLayer || 'default').toLowerCase().trim();
  const collisionLayer = COLLISION_LAYERS.includes(layerRaw) ? layerRaw : 'default';
  const clampNum = (v, lo, hi, def) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 1000) / 1000)) : def;
  };
  return {
    enabled: !!raw.enabled,
    type,
    isTrigger: !!raw.isTrigger,
    doubleSided: !!raw.doubleSided,
    stepClimb: !!raw.stepClimb,
    margin: clampNum(raw.margin, 0, 5, 0.05),
    friction: clampNum(raw.friction, 0, 2, 0.6),
    bounciness: clampNum(raw.bounciness, 0, 1, 0.0),
    collisionLayer,
    showWireframe: raw.showWireframe !== false,
  };
}

/**
 * Resolves explicit collider metadata for any mesh or group by inspecting its own userData
 * and walking up its parent chain (`road_object.properties.collider` or `rta_collider`).
 */
export function resolveNodeCollider(node) {
  for (let cur = node; cur; cur = cur.parent) {
    const ud = cur.userData;
    if (!ud) continue;
    if (ud.rta_collider && typeof ud.rta_collider === 'object') {
      return normalizeCollider(ud.rta_collider);
    }
    if (ud.road_object?.properties?.collider && typeof ud.road_object.properties.collider === 'object') {
      return normalizeCollider(ud.road_object.properties.collider);
    }
  }
  return null;
}

/**
 * Propagates collider configuration to all instances, duplicates, and array objects in a scene
 * sharing the same `object_id`, `instance_of` origin, or `arrayId` / `scatterLayerId`.
 */
export function propagateColliderToArrays(root, objectId, collider, { sourceCopyId = '', arrayId = '' } = {}) {
  if (!root || !collider) return 0;
  const cleanCol = normalizeCollider(collider);
  let updated = 0;
  root.traverse(node => {
    const ro = node.userData?.road_object;
    const matchObject = objectId && ro && (ro.object_id === objectId || ro.id === objectId || String(ro.id || '').startsWith(objectId + ':'));
    const matchCopy = sourceCopyId && ro && (ro.copy_id === sourceCopyId || ro.instance_of === sourceCopyId);
    const matchArray = (arrayId && (node.userData?.arrayId === arrayId || node.userData?.scatterLayerId === arrayId || ro?.array_id === arrayId))
      || (objectId && node.userData?.rta_array_object_id === objectId);
    // a plant / array field of this object (its template node; the copies are drawn instanced)
    const fol = objectId && node.userData?.rta_foliage?.object_id === objectId ? node.userData.rta_foliage : null;
    if (fol) fol.collider = { ...cleanCol };
    if (matchObject || matchCopy || matchArray || fol) {
      if (ro) {
        ro.properties = ro.properties || {};
        ro.properties.collider = { ...cleanCol };
      }
      node.userData.rta_collider = { ...cleanCol };
      updated++;
    }
  });
  return updated;
}

/**
 * Computes spatial-grid decomposed sub-boxes for Concave approximation so hollow doorways,
 * arches, or L-shaped footprints remain open inside concave bounds.
 */
export function computeConcaveCells(THREE, meshes, { resolution = 6, margin = 0 } = {}) {
  const worldBox = new THREE.Box3();
  const points = [];
  for (const m of meshes) {
    if (!m.isMesh || !m.geometry?.attributes?.position) continue;
    m.updateMatrixWorld(true);
    const pos = m.geometry.attributes.position;
    const stride = Math.max(1, Math.floor(pos.count / 2400));
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += stride) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      worldBox.expandByPoint(v);
      points.push([v.x, v.y, v.z]);
    }
  }
  if (worldBox.isEmpty() || !points.length) return [];
  const size = worldBox.getSize(new THREE.Vector3());
  const min = worldBox.min;
  const rx = Math.max(1, size.x > 0.01 ? resolution : 1);
  const ry = Math.max(1, size.y > 0.01 ? resolution : 1);
  const rz = Math.max(1, size.z > 0.01 ? resolution : 1);
  const dx = Math.max(1e-4, size.x) / rx;
  const dy = Math.max(1e-4, size.y) / ry;
  const dz = Math.max(1e-4, size.z) / rz;
  const occupied = new Map();

  for (const [x, y, z] of points) {
    const ix = Math.min(rx - 1, Math.max(0, Math.floor((x - min.x) / dx)));
    const iy = Math.min(ry - 1, Math.max(0, Math.floor((y - min.y) / dy)));
    const iz = Math.min(rz - 1, Math.max(0, Math.floor((z - min.z) / dz)));
    const key = `${ix},${iy},${iz}`;
    if (!occupied.has(key)) occupied.set(key, [ix, iy, iz]);
  }

  const cells = [];
  for (const [ix, iy, iz] of occupied.values()) {
    const bmin = new THREE.Vector3(min.x + ix * dx - margin, min.y + iy * dy - margin, min.z + iz * dz - margin);
    const bmax = new THREE.Vector3(min.x + (ix + 1) * dx + margin, min.y + (iy + 1) * dy + margin, min.z + (iz + 1) * dz + margin);
    cells.push(new THREE.Box3(bmin, bmax));
  }
  return cells;
}

/**
 * Computes a tight faceted 26-axis Convex Polytope / Hull approximation around sampled vertices.
 */
export function computeConvexBounds(THREE, meshes, { margin = 0 } = {}) {
  const box = new THREE.Box3();
  const sphereCenter = new THREE.Vector3();
  const sampleDirs = [];
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        if (x === 0 && y === 0 && z === 0) continue;
        sampleDirs.push(new THREE.Vector3(x, y, z).normalize());
      }
    }
  }
  const maxProj = new Array(sampleDirs.length).fill(-Infinity);
  const v = new THREE.Vector3();
  let count = 0;

  for (const m of meshes) {
    if (!m.isMesh || !m.geometry?.attributes?.position) continue;
    m.updateMatrixWorld(true);
    const pos = m.geometry.attributes.position;
    const stride = Math.max(1, Math.floor(pos.count / 1800));
    for (let i = 0; i < pos.count; i += stride) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      box.expandByPoint(v);
      sphereCenter.add(v);
      count++;
      for (let d = 0; d < sampleDirs.length; d++) {
        const p = v.dot(sampleDirs[d]);
        if (p > maxProj[d]) maxProj[d] = p;
      }
    }
  }
  if (!count || box.isEmpty()) return null;
  sphereCenter.divideScalar(count);
  box.expandByScalar(margin);
  for (let d = 0; d < sampleDirs.length; d++) maxProj[d] += margin;

  // Clip an oversized cube sequentially by the 26 extremal half-spaces to get a crisp watertight convex hull geometry
  const size = box.getSize(new THREE.Vector3());
  const extent = Math.max(size.x, size.y, size.z, 1) * 1.4;
  return { box, center: sphereCenter, dirs: sampleDirs, maxProj, extent };
}

/**
 * Builds a clean Three.js wireframe preview group representing the selected collider type
 * (`convex` | `concave` | `mesh`) in the Object Editor or Scene Viewport.
 */
export function buildColliderPreviewGroup(THREE, root, collider) {
  const col = normalizeCollider(collider);
  const grp = new THREE.Group();
  grp.name = '__rta_collider_preview__';
  grp.userData.rta_runtime = true;
  if (!root) return grp;

  const meshes = [];
  root.traverse(n => {
    if (n.isMesh && n.geometry?.attributes?.position && !n.userData?.rta_runtime) meshes.push(n);
  });
  if (!meshes.length) return grp;

  const colorHex = !col.enabled
    ? 0x64748b
    : col.isTrigger
      ? 0xfbbf24
      : col.type === 'concave'
        ? 0x10b981
        : col.type === 'mesh'
          ? 0x38bdf8
          : 0x22d3ee;

  const lineMat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: col.enabled ? 0.92 : 0.38,
    depthTest: true,
  });

  if (col.type === 'mesh') {
    for (const m of meshes.slice(0, 64)) {
      const geo = m.geometry;
      const wfGeo = new THREE.WireframeGeometry(geo);
      const lines = new THREE.LineSegments(wfGeo, lineMat);
      m.updateMatrixWorld(true);
      lines.matrixAutoUpdate = false;
      lines.matrix.copy(m.matrixWorld);
      lines.matrixWorld.copy(m.matrixWorld);
      if (col.margin > 0) {
        const sc = 1 + Math.min(0.15, col.margin * 0.2);
        lines.matrix.scale(new THREE.Vector3(sc, sc, sc));
      }
      lines.renderOrder = 40;
      grp.add(lines);
    }
    return grp;
  }

  if (col.type === 'concave') {
    const cells = computeConcaveCells(THREE, meshes, { resolution: 5, margin: col.margin });
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const unitEdges = new THREE.EdgesGeometry(unitBox);
    unitBox.dispose();
    const fillMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: col.enabled ? 0.08 : 0.03,
      depthWrite: false,
    });
    const fillBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    for (const b of cells.slice(0, 180)) {
      const s = b.getSize(new THREE.Vector3());
      const c = b.getCenter(new THREE.Vector3());
      const seg = new THREE.LineSegments(unitEdges, lineMat);
      seg.position.copy(c);
      seg.scale.set(Math.max(1e-3, s.x), Math.max(1e-3, s.y), Math.max(1e-3, s.z));
      seg.renderOrder = 40;
      grp.add(seg);
      const fill = new THREE.Mesh(fillBoxGeo, fillMat);
      fill.position.copy(c);
      fill.scale.copy(seg.scale);
      grp.add(fill);
    }
    return grp;
  }

  // Convex hull preview (extremal convex capsule / OBB + beveled diagonal hull ribs)
  const hull = computeConvexBounds(THREE, meshes, { margin: col.margin });
  if (hull) {
    const { box } = hull;
    const s = box.getSize(new THREE.Vector3());
    const c = box.getCenter(new THREE.Vector3());
    // Build a smooth octahedral/icosahedral convex wrap squeezed against our 26 extremal planes
    const ico = new THREE.IcosahedronGeometry(1, 2);
    const pos = ico.attributes.position;
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).normalize();
      let minDist = Infinity;
      for (let d = 0; d < hull.dirs.length; d++) {
        const dot = p.dot(hull.dirs[d]);
        if (dot > 1e-4) {
          const planeLimit = (hull.maxProj[d] - c.dot(hull.dirs[d])) / dot;
          if (planeLimit > 0 && planeLimit < minDist) minDist = planeLimit;
        }
      }
      if (!Number.isFinite(minDist)) minDist = Math.max(s.x, s.y, s.z) * 0.5;
      p.multiplyScalar(minDist).add(c);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    ico.computeVertexNormals();
    const edges = new THREE.EdgesGeometry(ico, 8);
    ico.dispose();
    const hullLines = new THREE.LineSegments(edges, lineMat);
    hullLines.renderOrder = 40;
    grp.add(hullLines);
  }
  return grp;
}

// ---- convex colliders: a 26-sided hull (k-DOP) around the mesh's points in world space
const HULL_DIRS = [];
for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
  if (!x && !y && !z) continue;
  const l = Math.hypot(x, y, z); HULL_DIRS.push([x / l, y / l, z / l]);
}
const hullPoints = new WeakMap();     // geometry -> sampled local points (at most ~2000)
const hulls = new WeakMap();          // mesh -> {at: matrixWorld elements, max: Float64Array(26)}
function sampledPoints(geometry) {
  const pos = geometry.attributes.position;
  let pts = hullPoints.get(geometry);
  if (pts && pts.count === pos.count && pts.version === pos.version) return pts.xyz;
  const stride = Math.max(1, Math.floor(pos.count / 2000)), xyz = [];
  for (let i = 0; i < pos.count; i += stride) xyz.push(pos.getX(i), pos.getY(i), pos.getZ(i));
  pts = { count: pos.count, version: pos.version, xyz: Float64Array.from(xyz) };
  hullPoints.set(geometry, pts);
  return pts.xyz;
}
// the hull of a mesh in world space (null for an instanced mesh or a mesh without points)
export function convexHullOf(mesh) {
  if (!mesh?.isMesh || mesh.isInstancedMesh || !mesh.geometry?.attributes?.position) return null;
  const e = mesh.matrixWorld.elements;
  let h = hulls.get(mesh);
  if (h && h.geometry === mesh.geometry && h.version === mesh.geometry.attributes.position.version && h.at.every((v, i) => v === e[i])) return h;
  const xyz = sampledPoints(mesh.geometry), max = new Float64Array(HULL_DIRS.length).fill(-Infinity);
  for (let i = 0; i < xyz.length; i += 3) {
    const x = xyz[i], y = xyz[i + 1], z = xyz[i + 2];
    const wx = e[0] * x + e[4] * y + e[8] * z + e[12], wy = e[1] * x + e[5] * y + e[9] * z + e[13], wz = e[2] * x + e[6] * y + e[10] * z + e[14];
    for (let d = 0; d < HULL_DIRS.length; d++) { const p = wx * HULL_DIRS[d][0] + wy * HULL_DIRS[d][1] + wz * HULL_DIRS[d][2]; if (p > max[d]) max[d] = p; }
  }
  if (!xyz.length) return null;
  // its narrowest width across, level with the ground (a trunk, a post: well under a metre)
  let thin = Infinity;
  for (let d = 0; d < HULL_DIRS.length; d++) {
    const [x, y, z] = HULL_DIRS[d];
    if (y) continue;
    const back = HULL_DIRS.findIndex(v => v[0] === -x && v[1] === 0 && v[2] === -z);
    thin = Math.min(thin, max[d] + max[back]);
  }
  h = { at: Array.from(e), geometry: mesh.geometry, version: mesh.geometry.attributes.position.version, max, thin };
  hulls.set(mesh, h);
  return h;
}
// how far a point is outside the hull (negative inside), measured on its 26 sides
export function hullDepth(hull, x, y, z) {
  let out = -Infinity;
  for (let d = 0; d < HULL_DIRS.length; d++) {
    const v = x * HULL_DIRS[d][0] + y * HULL_DIRS[d][1] + z * HULL_DIRS[d][2] - hull.max[d];
    if (v > out) out = v;
  }
  return out;
}

let doubleSided = null, proxyMesh = null;
// a ray against a collider's triangles from both sides (a collider that is on blocks from inside
// and outside alike), through a stand-in mesh that shares the geometry and the transform
function hitsBothSides(THREE, raycaster, mesh, out) {
  if (mesh.isInstancedMesh || !mesh.isMesh) { raycaster.intersectObject(mesh, false, out); return; }
  if (!doubleSided) { doubleSided = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); proxyMesh = new THREE.Mesh(undefined, doubleSided); proxyMesh.matrixAutoUpdate = false; }
  proxyMesh.geometry = mesh.geometry;
  proxyMesh.matrixWorld.copy(mesh.matrixWorld);
  const from = out.length;
  proxyMesh.raycast(raycaster, out);
  for (let i = from; i < out.length; i++) out[i].object = mesh;
  proxyMesh.geometry = undefined;
}
const blocksWall = (THREE, h, limit) => {
  if (!h.face) return true;
  const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
  return Math.abs(n.y) < limit;
};

/**
 * Checks whether a horizontal ray of length `len` is blocked by scene colliders, respecting
 * per-object `collider` settings (`enabled`, `isTrigger`, `type`, `doubleSided`, `margin`, `stepClimb`).
 * Objects with NO explicit `collider` retain default solid behavior for buildings/walls.
 * A collider that is on: `convex` is its 26-sided hull (entered from outside it blocks; from inside
 * its triangles do), `concave` / `mesh` its triangles from both sides; with `opts.radius` the
 * walker's width counts too (two more rays at its sides, the hull grown by it).
 */
export function checkColliderWall(THREE, raycaster, from, dir, len, candidateMeshes, opts = {}) {
  if (!candidateMeshes || !candidateMeshes.length) return false;
  const radius = Math.max(0, Number(opts.radius) || 0);
  const legacy = [], solid = [];
  for (const m of candidateMeshes) {
    const col = resolveNodeCollider(m);
    if (!col) { legacy.push(m); continue; }
    if (!col.enabled || col.isTrigger) continue;
    const hull = convexHullOf(m);
    if (hull) {
      // len holds the walker's reach ahead (its radius among it): the hull grows by the radius at the sides
      const grow = col.margin + radius, ahead = Math.max(0, len - radius);
      const now = hullDepth(hull, from.x, from.y, from.z);
      const next = hullDepth(hull, from.x + dir.x * ahead, from.y + dir.y * ahead, from.z + dir.z * ahead);
      const shallow = now > -(radius + 0.1), thin = hull.thin < 2 * radius + 0.8;
      // a little inside a thin one (a convex one: or touching it from outside) and stepping out:
      // free, so the walker is never stuck in a trunk; inside a room its walls still block, and the
      // triangles of a concave / mesh one still count from outside
      if (shallow && now < (col.type === 'convex' ? grow : 0) && next >= now - 1e-4 && (thin || now >= 0)) continue;
      if (col.type === 'convex' && shallow) { if (next < grow) return true; continue; }
    }
    solid.push({ m, col });
  }
  raycaster.near = 0;
  // the old rule for objects without a collider: unchanged
  if (legacy.length) {
    raycaster.set(from, dir); raycaster.far = len;
    for (const h of raycaster.intersectObjects(legacy, false)) if (h.distance <= len && blocksWall(THREE, h, 0.7)) return true;
  }
  if (!solid.length) return false;
  const side = radius ? new THREE.Vector3(-dir.z, 0, dir.x) : null;
  if (side && side.lengthSq() > 1e-9) side.normalize().multiplyScalar(radius);
  const starts = side && side.lengthSq() ? [from, from.clone().add(side), from.clone().sub(side)] : [from];
  const maxMargin = solid.reduce((a, s) => Math.max(a, s.col.margin), 0);
  const cols = new Map(solid.map(s => [s.m, s.col]));
  for (const start of starts) {
    raycaster.set(start, dir); raycaster.far = len + maxMargin;
    const hits = [];
    for (const { m } of solid) hitsBothSides(THREE, raycaster, m, hits);
    for (const h of hits) {
      const col = cols.get(h.object) || resolveNodeCollider(h.object);
      if (h.distance > len + col.margin) continue;
      if (blocksWall(THREE, h, col.stepClimb ? 0.55 : 0.72)) return true;
    }
  }
  return false;
}
