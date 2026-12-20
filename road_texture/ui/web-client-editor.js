// Standalone Client Editor for the exported HTML viewer. No editor dependencies.
import { LOOK_PRESETS, LOOK_NEUTRAL } from './web-look.js';

export const NON_ROAD_SURFACE_RE = /\b(sidewalk|sidewalks|kerb|kerbs|curb|curbs|block|blocks|grass|lawn|turf|garden|park|median|medians|island|islands|paving|pavement|pavet|paver|pavers|terrain|ground|plaza|walkway|footpath|footway|courtyard|lot|parcel|building|wall|roof|divider|roundabout|planter|barrier|bollard|kiosk|fountain|statue|monument|fence|railing|stairs|step|deck|terrace)\b/i;
const MARKINGS_OVERLAY_RE = /\b(roadmarkings|roadmarkingsyellow|markings|marking|zebra|crosswalk|decal|decals|cloud|rain|sky|star|stars)\b/i;
const STREET_NAME_RE = /\b(street|streets|road|roads|asphalt|lane|lanes|avenue|boulevard|bridgedeck)\b|street|road|asphalt|avenue|boulevard|bridgedeck/i;

export function findObjectRoadMeta(node, scene) {
  let cur = node;
  while (cur && cur !== scene) {
    if (cur.userData?.road_object) return cur.userData.road_object;
    cur = cur.parent;
  }
  return null;
}

export function isBuildingNode(node, scene = null) {
  let cur = node;
  while (cur && cur !== scene) {
    const ro = cur.userData?.road_object;
    if (ro) {
      if (ro.kind === 'building' || ro.scene_role === 'building' || /building/i.test(ro.object_group || '')) return cur;
    }
    cur = cur.parent;
  }
  return null;
}

export function filterMaterialsForObject(categories, objInfo = null) {
  const oid = String(objInfo?.objectId || '').trim();
  const cid = String(objInfo?.copyId || '').trim();
  const oname = String(objInfo?.name || '').trim().toLowerCase();
  const matchesTarget = (ids, names) => {
    const hasIds = Array.isArray(ids) && ids.length > 0;
    const hasNames = Array.isArray(names) && names.length > 0;
    if (!hasIds && !hasNames) return true; // unlinked = global
    if (!oid && !cid && !oname) return false; // no object selected -> hide object-specific materials
    if (hasIds && ids.some(id => {
      const s = String(id || '').trim();
      return s && (s === oid || s === cid || (oid && s.startsWith(oid + ':')) || (oid && oid.startsWith(s + ':')));
    })) return true;
    if (hasNames && oname && names.some(nm => String(nm || '').trim().toLowerCase() === oname)) return true;
    return false;
  };
  const out = [];
  for (const cat of (categories || [])) {
    if (!matchesTarget(cat.linkedObjectIds, cat.linkedObjectNames)) continue;
    const filteredVars = (cat.variants || []).filter(v => matchesTarget(v.linkedObjectIds, v.linkedObjectNames));
    if (filteredVars.length) out.push({ ...cat, variants: filteredVars });
  }
  return out;
}

export function isNonRoadMaterial(mat) {
  if (!mat) return false;
  const part = String(mat.userData?.part || '').toLowerCase();
  if (part === 'paving' || part === 'objects') return true;
  const surf = String(mat.userData?.surface || '').toLowerCase();
  if (surf && ['paving', 'concrete', 'ground', 'grass', 'soil', 'sand', 'stone'].includes(surf)) return true;
  if (surf === 'asphalt') return false;
  if (NON_ROAD_SURFACE_RE.test(mat.name || '') && !STREET_NAME_RE.test(mat.name || '')) return true;
  // Detect untextured green grass/park slabs inside combined layout meshes
  if (!mat.map && mat.color && mat.color.g > mat.color.r * 1.14 && mat.color.g > mat.color.b * 1.14 && mat.color.g > 0.12) return true;
  return false;
}

// Passable overlays NEVER block streets: runtime traffic/UI helpers, weather, and flat painted road stripes/decals.
// All physical 3D objects at street height (buildings, sidewalks, medians, blocks, barriers, parked cars, trees, props)
// MUST be carved so GPS routes strictly avoid objects overlapped on the street.
export function isPassableStreetOverlay(node, scene = null) {
  let cur = node;
  while (cur && cur !== scene) {
    if (cur.userData?.webSelectionOverlay || cur.userData?.rta_runtime) return true;
    const ro = cur.userData?.road_object;
    if (ro) {
      const grp = String(ro.object_group || '').toLowerCase();
      if (/\b(decals?|markings?|zebra|crosswalk)\b/i.test(grp)) return true;
    }
    if (MARKINGS_OVERLAY_RE.test(cur.name || '')) return true;
    cur = cur.parent;
  }
  return false;
}

export function isStreetLayoutMesh(mesh, scene = null) {
  if (!mesh) return 0;
  if (MARKINGS_OVERLAY_RE.test(mesh.name || '')) return 0;
  if (NON_ROAD_SURFACE_RE.test(mesh.name || '') && !STREET_NAME_RE.test(mesh.name || '')) return 0;
  if (!Array.isArray(mesh.material) && isNonRoadMaterial(mesh.material)) return 0;
  let cur = mesh;
  while (cur && cur !== scene) {
    const ro = cur.userData?.road_object;
    if (ro) {
      const role = String(ro.scene_role || ro.kind || '').toLowerCase();
      const grp = String(ro.object_group || '').toLowerCase();
      if (role === 'layout' && /street|road/.test(grp)) return 1; // Tier 1: layout / street
      if ((/street|road/.test(grp) || role === 'street') && role !== 'asset' && role !== 'foliage' && role !== 'building') return 2;
    }
    if (cur.userData?.rta_system_road === true) return 2; // Tier 2: System road ("Road", "BridgeDeck")
    cur = cur.parent;
  }
  if (STREET_NAME_RE.test(mesh.name || '')) return 3; // Tier 3: name fallback
  return 0;
}

function collectObjectFootprintXZ(THREE, obj, maxEdges = 450) {
  const edges = [];
  const pts = [];
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) return { edges, pts, box };
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const instM = new THREE.Matrix4();
  const worldM = new THREE.Matrix4();
  obj.traverse(m => {
    if (!m.isMesh || !m.visible || !m.geometry?.attributes?.position) return;
    const pos = m.geometry.attributes.position;
    const index = m.geometry.index;
    const triCount = Math.floor((index ? index.count : pos.count) / 3);
    if (!triCount) return;
    const instCount = m.isInstancedMesh ? Math.min(m.count || 0, 12) : 1;
    const triStep = Math.max(1, Math.ceil((triCount * instCount) / maxEdges));
    for (let inst = 0; inst < instCount; inst++) {
      let mat = m.matrixWorld;
      if (m.isInstancedMesh) {
        m.getMatrixAt(inst, instM);
        worldM.multiplyMatrices(m.matrixWorld, instM);
        mat = worldM;
      }
      for (let t = 0; t < triCount; t += triStep) {
        const b = t * 3;
        const i0 = index ? index.getX(b) : b;
        const i1 = index ? index.getX(b + 1) : b + 1;
        const i2 = index ? index.getX(b + 2) : b + 2;
        v0.fromBufferAttribute(pos, i0).applyMatrix4(mat);
        v1.fromBufferAttribute(pos, i1).applyMatrix4(mat);
        v2.fromBufferAttribute(pos, i2).applyMatrix4(mat);
        if (Math.hypot(v1.x - v0.x, v1.z - v0.z) > 0.2) edges.push([v0.x, v0.z, v1.x, v1.z]);
        if (Math.hypot(v2.x - v1.x, v2.z - v1.z) > 0.2) edges.push([v1.x, v1.z, v2.x, v2.z]);
        if (Math.hypot(v0.x - v2.x, v0.z - v2.z) > 0.2) edges.push([v2.x, v2.z, v0.x, v0.z]);
        pts.push([v0.x, v0.z]);
      }
    }
  });
  return { edges, pts, box };
}

function closestFootprintPoint(fp, wx, wz, y) {
  const { box, edges, pts } = fp;
  if (edges && edges.length) {
    let bx = wx, bz = wz, bestD2 = Infinity;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      const dx = e[2] - e[0], dz = e[3] - e[1];
      const l2 = dx * dx + dz * dz;
      let t = l2 > 1e-8 ? ((wx - e[0]) * dx + (wz - e[1]) * dz) / l2 : 0;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const px = e[0] + t * dx, pz = e[1] + t * dz;
      const d2 = (wx - px) * (wx - px) + (wz - pz) * (wz - pz);
      if (d2 < bestD2) { bestD2 = d2; bx = px; bz = pz; }
    }
    if (Number.isFinite(bestD2)) return { x: bx, y, z: bz, dist: Math.sqrt(bestD2) };
  }
  const bestX = Math.max(box.min.x, Math.min(box.max.x, wx));
  const bestZ = Math.max(box.min.z, Math.min(box.max.z, wz));
  const bestD = Math.hypot(wx - bestX, wz - bestZ);
  if (pts.length) {
    let vx = bestX, vz = bestZ, vBest = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const dx = pts[i][0] - wx, dz = pts[i][1] - wz;
      const d2 = dx * dx + dz * dz;
      if (d2 < vBest) { vBest = d2; vx = pts[i][0]; vz = pts[i][1]; }
    }
    const vd = Math.sqrt(vBest);
    if (vd < bestD) return { x: vx, y, z: vz, dist: vd };
  }
  return { x: bestX, y, z: bestZ, dist: bestD };
}

function buildStreetGridInBounds(THREE, scene, streetMeshes, streetMeshSet, allVisibleMeshes, tierCounts, bounds, maxCells = 420, excludeObjs = []) {
  const spanX = Math.max(10, bounds.max.x - bounds.min.x);
  const spanZ = Math.max(10, bounds.max.z - bounds.min.z);
  const maxSpan = Math.max(spanX, spanZ);
  const cell = Math.max(0.55, maxSpan / maxCells);
  const cols = Math.max(8, Math.ceil(spanX / cell) + 1);
  const rows = Math.max(8, Math.ceil(spanZ / cell) + 1);
  const n = cols * rows;
  const walkable = new Uint8Array(n);
  const heightY = new Float32Array(n).fill(-1e9);
  const solidBlockers = new Uint8Array(n);
  const minX = bounds.min.x, minZ = bounds.min.z;
  const maxXBound = minX + cols * cell, maxZBound = minZ + rows * cell;
  const excludeSet = new Set(excludeObjs.filter(Boolean));
  const isInsideExcluded = node => {
    let cur = node;
    while (cur && cur !== scene) {
      if (excludeSet.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3();
  const instMat = new THREE.Matrix4(), worldInstMat = new THREE.Matrix4();
  const sphere = new THREE.Sphere();

  const rasterizeTri = (a, b, c, requireUpward, onCell, coverEdges = false) => {
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    nrm.crossVectors(e1, e2);
    const len = nrm.length();
    if (len < 1e-6) return;
    const nyRatio = Math.abs(nrm.y) / len;
    if (requireUpward && nyRatio < 0.45) return;
    const isSteep = nyRatio < 0.35;

    const triMinX = Math.min(a.x, b.x, c.x), triMaxX = Math.max(a.x, b.x, c.x);
    const triMinZ = Math.min(a.z, b.z, c.z), triMaxZ = Math.max(a.z, b.z, c.z);
    if (triMaxX < minX || triMinX > maxXBound || triMaxZ < minZ || triMinZ > maxZBound) return;
    const triMinY = Math.min(a.y, b.y, c.y), triMaxY = Math.max(a.y, b.y, c.y);

    if (coverEdges) {
      const stepEdge = (p0, p1) => {
        const dist = Math.hypot(p1.x - p0.x, p1.z - p0.z);
        const steps = Math.max(1, Math.ceil(dist / (cell * 0.45)));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const ex = p0.x + (p1.x - p0.x) * t;
          const ey = p0.y + (p1.y - p0.y) * t;
          const ez = p0.z + (p1.z - p0.z) * t;
          const gx = Math.floor((ex - minX) / cell);
          const gz = Math.floor((ez - minZ) / cell);
          if (gx >= 0 && gx < cols && gz >= 0 && gz < rows) {
            onCell(gx + gz * cols, ey, triMinY, triMaxY, isSteep);
          }
        }
      };
      stepEdge(a, b); stepEdge(b, c); stepEdge(c, a);
    }

    const tx0 = Math.max(0, Math.floor((triMinX - minX) / cell));
    const tx1 = Math.min(cols - 1, Math.floor((triMaxX - minX) / cell));
    const tz0 = Math.max(0, Math.floor((triMinZ - minZ) / cell));
    const tz1 = Math.min(rows - 1, Math.floor((triMaxZ - minZ) / cell));
    const d0x = b.x - a.x, d0z = b.z - a.z;
    const d1x = c.x - a.x, d1z = c.z - a.z;
    const denom = d0x * d1z - d1x * d0z;
    if (Math.abs(denom) < 1e-6) return;
    const invD = 1 / denom;
    for (let gz = tz0; gz <= tz1; gz++) {
      const pz = minZ + (gz + 0.5) * cell;
      for (let gx = tx0; gx <= tx1; gx++) {
        const px = minX + (gx + 0.5) * cell;
        const qx = px - a.x, qz = pz - a.z;
        const u = (qx * d1z - d1x * qz) * invD;
        const v = (d0x * qz - qx * d0z) * invD;
        if (u >= -0.002 && v >= -0.002 && (u + v) <= 1.002) {
          const triY = a.y + u * (b.y - a.y) + v * (c.y - a.y);
          onCell(gx + gz * cols, triY, triMinY, triMaxY, isSteep);
        }
      }
    }
  };

  const iterMeshTris = (m, rangeStart, rangeCount, cb) => {
    const pos = m.geometry.attributes?.position;
    if (!pos) return;
    const index = m.geometry.index;
    const totalVerts = index ? index.count : pos.count;
    const start = Math.max(0, rangeStart || 0);
    const count = rangeCount != null ? Math.min(rangeCount, totalVerts - start) : (totalVerts - start);
    const triCount = Math.floor(count / 3);
    if (triCount <= 0) return;

    if (m.isInstancedMesh) {
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const baseSphere = m.geometry.boundingSphere;
      const visibleInsts = [];
      for (let inst = 0; inst < (m.count || 0); inst++) {
        m.getMatrixAt(inst, instMat);
        worldInstMat.multiplyMatrices(m.matrixWorld, instMat);
        if (baseSphere) {
          sphere.copy(baseSphere).applyMatrix4(worldInstMat);
          if (sphere.center.x + sphere.radius < minX || sphere.center.x - sphere.radius > maxXBound ||
              sphere.center.z + sphere.radius < minZ || sphere.center.z - sphere.radius > maxZBound) continue;
        }
        visibleInsts.push(inst);
      }
      if (!visibleInsts.length) return;
      const budget = Math.max(1, Math.floor(300000 / visibleInsts.length));
      const step = triCount > budget ? Math.ceil(triCount / budget) : 1;
      for (const inst of visibleInsts) {
        m.getMatrixAt(inst, instMat);
        worldInstMat.multiplyMatrices(m.matrixWorld, instMat);
        for (let t = 0; t < triCount; t += step) {
          const base = start + t * 3;
          const i0 = index ? index.getX(base) : base;
          const i1 = index ? index.getX(base + 1) : base + 1;
          const i2 = index ? index.getX(base + 2) : base + 2;
          vA.fromBufferAttribute(pos, i0).applyMatrix4(worldInstMat);
          vB.fromBufferAttribute(pos, i1).applyMatrix4(worldInstMat);
          vC.fromBufferAttribute(pos, i2).applyMatrix4(worldInstMat);
          cb(vA, vB, vC);
        }
      }
      return;
    }

    const step = triCount > 350000 ? Math.ceil(triCount / 350000) : 1;
    const mat = m.matrixWorld;
    for (let t = 0; t < triCount; t += step) {
      const base = start + t * 3;
      const i0 = index ? index.getX(base) : base;
      const i1 = index ? index.getX(base + 1) : base + 1;
      const i2 = index ? index.getX(base + 2) : base + 2;
      vA.fromBufferAttribute(pos, i0).applyMatrix4(mat);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(mat);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(mat);
      cb(vA, vB, vC);
    }
  };

  // Pass 1: Rasterize drivable street surfaces (combining Layout/Streets + System Road primitives, splitting non-road materials)
  const inlineBlockerGroups = [];
  const markStreetCell = (idx, y) => {
    if (!walkable[idx]) {
      walkable[idx] = 1;
      heightY[idx] = y;
    } else if (y > heightY[idx]) {
      // Keep true top drivable asphalt Y (never -0.003 sub-road fill)
      heightY[idx] = y;
    }
  };

  for (const m of streetMeshes) {
    const mats = Array.isArray(m.material) ? m.material : null;
    const groups = mats && Array.isArray(m.geometry.groups) && m.geometry.groups.length ? m.geometry.groups : null;
    if (groups) {
      for (const g of groups) {
        const mat = mats[g.materialIndex];
        if (isNonRoadMaterial(mat)) {
          inlineBlockerGroups.push({ mesh: m, start: g.start, count: g.count });
          continue;
        }
        iterMeshTris(m, g.start, g.count, (a, b, c) => {
          rasterizeTri(a, b, c, true, markStreetCell, false);
        });
      }
    } else {
      iterMeshTris(m, 0, null, (a, b, c) => {
        rasterizeTri(a, b, c, true, markStreetCell, false);
      });
    }
  }

  // Bridge only single-cell triangulation seams on flat street surfaces BEFORE obstacle carving
  const preWalk = new Uint8Array(walkable);
  for (let gz = 1; gz < rows - 1; gz++) {
    for (let gx = 1; gx < cols - 1; gx++) {
      const idx = gx + gz * cols;
      if (preWalk[idx]) continue;
      if (preWalk[idx - 1] && preWalk[idx + 1] && preWalk[idx - cols] && preWalk[idx + cols]) {
        const avg = (heightY[idx - 1] + heightY[idx + 1] + heightY[idx - cols] + heightY[idx + cols]) * 0.25;
        walkable[idx] = 1;
        heightY[idx] = avg;
      }
    }
  }

  let globalStreetMinY = Infinity, globalStreetMaxY = -Infinity, streetCells = 0;
  for (let i = 0; i < n; i++) {
    if (!walkable[i]) continue;
    streetCells++;
    if (heightY[i] < globalStreetMinY) globalStreetMinY = heightY[i];
    if (heightY[i] > globalStreetMaxY) globalStreetMaxY = heightY[i];
  }
  if (!streetCells) return null;

  // Pass 2: Carve EVERY non-street object overlapping the street surface at driving height [sy - 0.005, sy + 2.6],
  // while NEVER letting strictly subterranean ground/fill layers (y < sy - 0.005) or high overhead spans (> sy + 2.6) carve streets.
  const carveCell = (idx, triY, triMinY, triMaxY, isSteep, isBldg, blockerMode) => {
    if (walkable[idx]) {
      const sy = heightY[idx];
      if (isBldg) {
        if (triMinY <= sy + 6.0 && triMaxY >= sy - 1.5) walkable[idx] = 0;
      } else if (isSteep) {
        if (triMinY <= sy + 2.6 && triMaxY >= sy + 0.004) walkable[idx] = 0;
      } else {
        if (triY >= sy - 0.005 && triY <= sy + 2.6) walkable[idx] = 0;
      }
    }
    if (blockerMode) {
      const refY = walkable[idx] ? heightY[idx] : globalStreetMinY;
      const minH = blockerMode === 2 ? 0.04 : 0.35;
      if (isBldg ? (triMinY <= refY + 6.0 && triMaxY >= refY - 1.5)
        : (isSteep ? (triMinY <= refY + 4.0 && triMaxY >= refY + minH)
          : (triY >= refY + minH && triY <= refY + 4.0))) {
        solidBlockers[idx] = 1;
      }
    }
  };

  for (const bg of inlineBlockerGroups) {
    iterMeshTris(bg.mesh, bg.start, bg.count, (a, b, c) => {
      rasterizeTri(a, b, c, false, (idx, y, yMin, yMax, isSteep) => carveCell(idx, y, yMin, yMax, isSteep, false, 0), true);
    });
  }

  const tmpBox = new THREE.Box3();
  for (const m of allVisibleMeshes) {
    if (streetMeshSet.has(m)) continue;
    if (isPassableStreetOverlay(m, scene)) continue;
    tmpBox.setFromObject(m);
    if (tmpBox.isEmpty()) continue;
    if (tmpBox.max.x < minX || tmpBox.min.x > maxXBound || tmpBox.max.z < minZ || tmpBox.min.z > maxZBound) continue;
    if (tmpBox.max.y < globalStreetMinY - 0.006 || tmpBox.min.y > globalStreetMaxY + 6.1) continue;

    const bldgNode = isBuildingNode(m, scene);
    const isBldg = !!bldgNode;
    if (!isBldg && tmpBox.min.y > globalStreetMaxY + 2.8) continue;
    const blockerMode = isInsideExcluded(m)
      ? 0
      : (isBldg ? 1 : (/median|island|divider|barrier|wall|fence|planter|bollard|kerb/i.test(m.name || '') ? 2 : (/ground|terrain/i.test(m.name || '') ? 0 : 1)));

    iterMeshTris(m, 0, null, (a, b, c) => {
      rasterizeTri(a, b, c, false, (idx, y, yMin, yMax, isSteep) => carveCell(idx, y, yMin, yMax, isSteep, isBldg, blockerMode), true);
    });
  }

  const walkableList = [];
  for (let i = 0; i < n; i++) if (walkable[i]) walkableList.push(i);
  if (!walkableList.length) return null;

  // Pass 3: BFS curb/obstacle clearance + 8-way no-corner-cutting connected components
  const clearance = new Uint8Array(n);
  const bfsQ = new Int32Array(n);
  let qHead = 0, qTail = 0;
  for (const idx of walkableList) {
    const gx = idx % cols, gz = (idx / cols) | 0;
    const isEdge = gx === 0 || gx === cols - 1 || gz === 0 || gz === rows - 1
      || !walkable[idx - 1] || !walkable[idx + 1] || !walkable[idx - cols] || !walkable[idx + cols];
    if (isEdge) {
      clearance[idx] = 1;
      bfsQ[qTail++] = idx;
    }
  }
  while (qHead < qTail) {
    const cur = bfsQ[qHead++];
    const dNext = Math.min(255, clearance[cur] + 1);
    const cx = cur % cols, cz = (cur / cols) | 0;
    if (cx > 0 && walkable[cur - 1] && !clearance[cur - 1]) { clearance[cur - 1] = dNext; bfsQ[qTail++] = cur - 1; }
    if (cx < cols - 1 && walkable[cur + 1] && !clearance[cur + 1]) { clearance[cur + 1] = dNext; bfsQ[qTail++] = cur + 1; }
    if (cz > 0 && walkable[cur - cols] && !clearance[cur - cols]) { clearance[cur - cols] = dNext; bfsQ[qTail++] = cur - cols; }
    if (cz < rows - 1 && walkable[cur + cols] && !clearance[cur + cols]) { clearance[cur + cols] = dNext; bfsQ[qTail++] = cur + cols; }
  }

  const compId = new Int32Array(n);
  const compSize = [0];
  let nextComp = 0;
  for (const seed of walkableList) {
    if (compId[seed]) continue;
    nextComp++;
    let head = 0, tail = 0;
    compId[seed] = nextComp;
    bfsQ[tail++] = seed;
    while (head < tail) {
      const cur = bfsQ[head++];
      const cx = cur % cols, cz = (cur / cols) | 0;
      for (let dz = -1; dz <= 1; dz++) {
        const nz = cz + dz;
        if (nz < 0 || nz >= rows) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = cx + dx;
          if (nx < 0 || nx >= cols) continue;
          if (dx && dz && (!walkable[(cx + dx) + cz * cols] || !walkable[cx + (cz + dz) * cols])) continue;
          const ni = nx + nz * cols;
          if (walkable[ni] && !compId[ni]) {
            compId[ni] = nextComp;
            bfsQ[tail++] = ni;
          }
        }
      }
    }
    compSize[nextComp] = tail;
  }

  const { tier1, tier2 } = tierCounts;
  const sourceLabel = tier1 && tier2 ? 'Streets (Layout + System)' : (tier1 ? 'Layout / Streets' : (tier2 ? 'Streets' : 'Road Surface'));
  return { cols, rows, cell, minX, minZ, maxSpan, walkable, solidBlockers, clearance, compId, compSize, heightY, walkableList, sourceLabel };
}

function segmentHitsBlockerGrid(grid, x0, z0, x1, z1, includeWalkableObstacles = true) {
  const { cols, rows, cell, minX, minZ, solidBlockers, walkable } = grid;
  const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (cell * 0.45)));
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const gx = Math.floor((x0 + (x1 - x0) * t - minX) / cell);
    const gz = Math.floor((z0 + (z1 - z0) * t - minZ) / cell);
    if (gx < 0 || gx >= cols || gz < 0 || gz >= rows) continue;
    const k = gx + gz * cols;
    if (solidBlockers[k]) return true;
    if (includeWalkableObstacles && walkable[k]) continue;
  }
  return false;
}

function routeConnectorAroundObstacles(THREE, grid, pFrom, pTo, yLift = 0) {
  if (!segmentHitsBlockerGrid(grid, pFrom.x, pFrom.z, pTo.x, pTo.z, false)) {
    return [pFrom, pTo];
  }
  const { cols, rows, cell, minX, minZ, solidBlockers } = grid;
  const toGrid = p => [
    Math.max(0, Math.min(cols - 1, Math.floor((p.x - minX) / cell))),
    Math.max(0, Math.min(rows - 1, Math.floor((p.z - minZ) / cell))),
  ];
  const [sx, sz] = toGrid(pFrom);
  const [gx, gz] = toGrid(pTo);
  const start = sx + sz * cols, goal = gx + gz * cols;
  if (start === goal) return [pFrom, pTo];

  // Bounded local window A* so sidewalk approaches route smoothly around buildings/walls
  const pad = Math.max(12, Math.ceil(Math.hypot(gx - sx, gz - sz) * 0.8));
  const xMin = Math.max(0, Math.min(sx, gx) - pad), xMax = Math.min(cols - 1, Math.max(sx, gx) + pad);
  const zMin = Math.max(0, Math.min(sz, gz) - pad), zMax = Math.min(rows - 1, Math.max(sz, gz) + pad);

  const gScore = new Map([[start, 0]]);
  const came = new Map();
  const closed = new Set();
  const heap = [[start, Math.hypot(gx - sx, gz - sz)]];
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      while (true) {
        let l = i * 2 + 1, r = i * 2 + 2, s = i;
        if (l < heap.length && heap[l][1] < heap[s][1]) s = l;
        if (r < heap.length && heap[r][1] < heap[s][1]) s = r;
        if (s === i) break;
        [heap[i], heap[s]] = [heap[s], heap[i]];
        i = s;
      }
    }
    return top[0];
  };
  const push = (idx, f) => {
    heap.push([idx, f]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][1] <= heap[i][1]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const dirs = [[-1,0,1],[1,0,1],[0,-1,1],[0,1,1],[-1,-1,1.4142],[1,-1,1.4142],[-1,1,1.4142],[1,1,1.4142]];
  let found = false;
  let guard = 0;
  while (heap.length && guard++ < 25000) {
    const cur = pop();
    if (cur === goal) { found = true; break; }
    if (closed.has(cur)) continue;
    closed.add(cur);
    const cx = cur % cols, cz = (cur / cols) | 0;
    for (const [dx, dz, cost] of dirs) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < xMin || nx > xMax || nz < zMin || nz > zMax) continue;
      const ni = nx + nz * cols;
      if (closed.has(ni)) continue;
      if (ni !== goal && ni !== start && solidBlockers[ni]) continue;
      if (dx && dz && solidBlockers[(cx + dx) + cz * cols] && solidBlockers[cx + (cz + dz) * cols]) continue;
      const ng = gScore.get(cur) + cost;
      if (ng < (gScore.get(ni) ?? Infinity)) {
        gScore.set(ni, ng);
        came.set(ni, cur);
        push(ni, ng + Math.hypot(gx - nx, gz - nz));
      }
    }
  }
  if (!found) return [pFrom, pTo];

  const cells = [];
  for (let c = goal; c !== undefined; c = came.get(c)) {
    cells.push(c);
    if (c === start) break;
  }
  cells.reverse();
  const out = [pFrom];
  for (let i = 1; i < cells.length - 1; i++) {
    const cx = cells[i] % cols, cz = (cells[i] / cols) | 0;
    const pt = new THREE.Vector3(minX + (cx + 0.5) * cell, pFrom.y + (pTo.y - pFrom.y) * (i / cells.length) + yLift, minZ + (cz + 0.5) * cell);
    const prev = out[out.length - 1];
    if (!segmentHitsBlockerGrid(grid, prev.x, prev.z, pt.x, pt.z, false) && out.length >= 2) {
      const pprev = out[out.length - 2];
      if (!segmentHitsBlockerGrid(grid, pprev.x, pprev.z, pt.x, pt.z, false)) out.pop();
    }
    out.push(pt);
  }
  out.push(pTo);
  return out;
}

function solveAStarOnGrid(THREE, grid, objA, objB, fpA, fpB) {
  const { cols, rows, cell, minX, minZ, maxSpan, walkable, clearance, compId, compSize, heightY, walkableList, sourceLabel } = grid;
  const cellToWorld = idx => {
    const gx = idx % cols, gz = (idx / cols) | 0;
    return new THREE.Vector3(minX + (gx + 0.5) * cell, heightY[idx] + 0.45, minZ + (gz + 0.5) * cell);
  };

  const candidatesFor = (fp, obj, limit = 18) => {
    const { box } = fp;
    const cx = (box.min.x + box.max.x) * 0.5, cz = (box.min.z + box.max.z) * 0.5;
    const scored = [];
    for (const idx of walkableList) {
      const gx = idx % cols, gz = (idx / cols) | 0;
      const wx = minX + (gx + 0.5) * cell, wz = minZ + (gz + 0.5) * cell;
      const fpPt = closestFootprintPoint(fp, wx, wz, heightY[idx]);
      const centerTie = Math.hypot(wx - cx, wz - cz) * 0.015;
      const clrBonus = Math.min(1.8, (clearance[idx] - 1) * 0.55);
      const blockedPenalty = segmentHitsBlockerGrid(grid, wx, wz, fpPt.x, fpPt.z, false) ? 600 : 0;
      const smallCompPenalty = (compSize[compId[idx]] || 0) < 8 ? 350 : 0;
      const score = fpPt.dist + centerTie - clrBonus + blockedPenalty + smallCompPenalty;
      scored.push({ idx, score, edgeDist: fpPt.dist, fpPt, comp: compId[idx] });
    }
    scored.sort((a, b) => a.score - b.score);
    const out = [];
    const seen = new Set();
    for (const item of scored) {
      if (seen.has(item.idx)) continue;
      seen.add(item.idx);
      out.push(item);
      if (out.length >= limit) break;
    }
    return out;
  };

  const candsA = candidatesFor(fpA, objA, 18);
  const candsB = candidatesFor(fpB, objB, 28);
  if (!candsA.length || !candsB.length) return null;

  // Choose the best pair (startIdx, goalSet) sharing the SAME connected open-street component
  const byCompA = new Map();
  for (const c of candsA) if (!byCompA.has(c.comp)) byCompA.set(c.comp, c);
  let bestPair = null;
  for (const b of candsB) {
    const a = byCompA.get(b.comp);
    if (!a) continue;
    const wxA = minX + ((a.idx % cols) + 0.5) * cell, wzA = minZ + (((a.idx / cols) | 0) + 0.5) * cell;
    const wxB = minX + ((b.idx % cols) + 0.5) * cell, wzB = minZ + (((b.idx / cols) | 0) + 0.5) * cell;
    const est = a.score + b.score + Math.hypot(wxB - wxA, wzB - wzA) * 0.05;
    if (!bestPair || est < bestPair.est) bestPair = { a, b, est, comp: b.comp };
  }
  if (!bestPair) return null;

  const startIdx = bestPair.a.idx;
  // Multi-goal set: allow A* to arrive cleanly at any top-ranking cell in B's shared component,
  // optimizing street length + approach quality to B's actual facade!
  const goalMap = new Map();
  for (const b of candsB) {
    if (b.comp === bestPair.comp && (b.score <= bestPair.b.score + 18 || goalMap.size < 4)) {
      goalMap.set(b.idx, b);
    }
  }
  const goalList = [...goalMap.keys()];

  const n = cols * rows;
  const gScore = new Float32Array(n).fill(Infinity);
  const cameFrom = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const h = idx => {
    const cx = idx % cols, cz = (idx / cols) | 0;
    let best = Infinity;
    for (let i = 0; i < goalList.length; i++) {
      const gi = goalList[i];
      const d = Math.hypot(cx - (gi % cols), cz - ((gi / cols) | 0));
      if (d < best) best = d;
    }
    return best;
  };

  const heap = [];
  const push = (idx, f) => {
    heap.push([idx, f]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][1] <= heap[i][1]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      while (true) {
        let l = i * 2 + 1, r = i * 2 + 2, s = i;
        if (l < heap.length && heap[l][1] < heap[s][1]) s = l;
        if (r < heap.length && heap[r][1] < heap[s][1]) s = r;
        if (s === i) break;
        [heap[i], heap[s]] = [heap[s], heap[i]];
        i = s;
      }
    }
    return top[0];
  };

  gScore[startIdx] = 0;
  push(startIdx, h(startIdx));
  const dirs = [[-1,0,1],[1,0,1],[0,-1,1],[0,1,1],[-1,-1,1.4142],[1,-1,1.4142],[-1,1,1.4142],[1,1,1.4142]];
  let reachedGoal = -1;

  while (heap.length) {
    const cur = pop();
    if (goalMap.has(cur)) { reachedGoal = cur; break; }
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cx = cur % cols, cz = (cur / cols) | 0;
    for (const [dx, dz, cost] of dirs) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
      const ni = nx + nz * cols;
      if (closed[ni] || !walkable[ni]) continue;
      if (dx !== 0 && dz !== 0 && (!walkable[(cx + dx) + cz * cols] || !walkable[cx + (cz + dz) * cols])) continue;
      const edgePenalty = 1.65 / (1 + (clearance[ni] || 1));
      // Add B's approach quality on terminal steps so closer clear frontages beat slightly farther ones
      const goalBias = goalMap.has(ni) ? (goalMap.get(ni).score / cell) * 0.75 : 0;
      const ng = gScore[cur] + cost + edgePenalty + goalBias;
      if (ng < gScore[ni]) {
        gScore[ni] = ng;
        cameFrom[ni] = cur;
        push(ni, ng + h(ni));
      }
    }
  }
  if (reachedGoal < 0) return null;

  const rawCells = [];
  for (let cur = reachedGoal; cur !== -1; cur = cameFrom[cur]) rawCells.push(cur);
  rawCells.reverse();

  const hasWalkableLOS = (idx1, idx2) => {
    const x1 = idx1 % cols, z1 = (idx1 / cols) | 0;
    const x2 = idx2 % cols, z2 = (idx2 / cols) | 0;
    const minClr = Math.min(clearance[idx1] || 1, clearance[idx2] || 1);
    const reqClr = minClr >= 3 ? minClr - 1 : minClr;
    const steps = Math.max(4, Math.ceil(Math.hypot(x2 - x1, z2 - z1) * 4));
    for (let s = 1; s < steps; s++) {
      const fx = x1 + (x2 - x1) * (s / steps);
      const fz = z1 + (z2 - z1) * (s / steps);
      const x0 = Math.floor(fx), x1c = Math.ceil(fx);
      const z0 = Math.floor(fz), z1c = Math.ceil(fz);
      for (let gz = z0; gz <= z1c; gz++) {
        if (gz < 0 || gz >= rows) return false;
        for (let gx = x0; gx <= x1c; gx++) {
          if (gx < 0 || gx >= cols) return false;
          const k = gx + gz * cols;
          if (!walkable[k]) return false;
          if (reqClr >= 2 && clearance[k] < reqClr) return false;
        }
      }
    }
    return true;
  };

  const smoothCells = [rawCells[0]];
  let anchor = 0;
  while (anchor < rawCells.length - 1) {
    let far = rawCells.length - 1;
    while (far > anchor + 1 && !hasWalkableLOS(rawCells[anchor], rawCells[far])) far--;
    smoothCells.push(rawCells[far]);
    anchor = far;
  }

  const pts = smoothCells.map(cellToWorld);
  const safeHalfWidths = smoothCells.map(idx => Math.max(0.55, ((clearance[idx] || 1) - 0.15) * cell));

  const fpEdgeA = closestFootprintPoint(fpA, pts[0].x, pts[0].z, pts[0].y);
  const fpEdgeB = closestFootprintPoint(fpB, pts[pts.length - 1].x, pts[pts.length - 1].z, pts[pts.length - 1].y);
  const edgeA = new THREE.Vector3(fpEdgeA.x, pts[0].y, fpEdgeA.z);
  const edgeB = new THREE.Vector3(fpEdgeB.x, pts[pts.length - 1].y, fpEdgeB.z);

  const approachA = edgeA.distanceTo(pts[0]) > 0.35
    ? routeConnectorAroundObstacles(THREE, grid, edgeA, pts[0])
    : [];
  const approachB = edgeB.distanceTo(pts[pts.length - 1]) > 0.35
    ? routeConnectorAroundObstacles(THREE, grid, pts[pts.length - 1], edgeB)
    : [];

  const connectors = [];
  if (approachA.length >= 2) {
    for (let i = 1; i < approachA.length; i++) connectors.push([approachA[i - 1], approachA[i]]);
  }
  if (approachB.length >= 2) {
    for (let i = 1; i < approachB.length; i++) connectors.push([approachB[i - 1], approachB[i]]);
  }

  let dist = 0;
  for (let i = 1; i < pts.length; i++) dist += pts[i].distanceTo(pts[i - 1]);
  for (const [p0, p1] of connectors) dist += p0.distanceTo(p1);
  return {
    pts, safeHalfWidths, connectors, edgeA, edgeB, approachA, approachB,
    dist, mode: sourceLabel, span: maxSpan, disconnected: false, cellSize: cell,
  };
}

export function findShortestStreetRoute(THREE, scene, objA, objB) {
  scene.updateMatrixWorld(true);
  const fpA = collectObjectFootprintXZ(THREE, objA);
  const fpB = collectObjectFootprintXZ(THREE, objB);
  const cA = fpA.box.getCenter(new THREE.Vector3());
  const cB = fpB.box.getCenter(new THREE.Vector3());
  const directDist = Math.hypot(cB.x - cA.x, cB.z - cA.z);

  const tier1 = [], tier2 = [], tier3 = [], allVisibleMeshes = [];
  scene.traverse(o => {
    if (!o.isMesh || !o.visible || o.userData?.webSelectionOverlay || o.userData?.rta_runtime || !o.geometry) return;
    if (o.name === 'WeatherRain' || o.name === 'stars') return;
    allVisibleMeshes.push(o);
    const tier = isStreetLayoutMesh(o, scene);
    if (tier === 1) tier1.push(o);
    else if (tier === 2) tier2.push(o);
    else if (tier === 3) tier3.push(o);
  });

  // Always combine Layout/Streets (tier1) + System road (tier2); never drop System roads when Layout streets exist
  const streetMeshes = (tier1.length || tier2.length) ? [...tier1, ...tier2] : tier3;
  const tierCounts = { tier1: tier1.length, tier2: tier2.length, tier3: tier3.length };
  if (!streetMeshes.length) {
    const y = Math.max(fpA.box.min.y, fpB.box.min.y) + 0.8;
    return {
      pts: [new THREE.Vector3(cA.x, y, cA.z), new THREE.Vector3(cB.x, y, cB.z)],
      connectors: [], dist: directDist, directDist,
      mode: 'Direct (no streets found)', span: directDist, disconnected: true,
    };
  }

  const streetMeshSet = new Set(streetMeshes);
  const fullBounds = new THREE.Box3();
  for (const m of streetMeshes) fullBounds.expandByObject(m);
  if (fullBounds.isEmpty()) {
    const y = Math.max(fpA.box.min.y, fpB.box.min.y) + 0.8;
    return {
      pts: [new THREE.Vector3(cA.x, y, cA.z), new THREE.Vector3(cB.x, y, cB.z)],
      connectors: [], dist: directDist, directDist,
      mode: 'Direct (no streets found)', span: directDist, disconnected: true,
    };
  }

  const fullSpan = Math.max(fullBounds.max.x - fullBounds.min.x, fullBounds.max.z - fullBounds.min.z);
  const pad = Math.max(240, directDist * 1.45);
  const roiBounds = new THREE.Box3(fpA.box.min.clone(), fpA.box.max.clone()).union(fpB.box);
  roiBounds.min.x = Math.max(fullBounds.min.x, roiBounds.min.x - pad);
  roiBounds.max.x = Math.min(fullBounds.max.x, roiBounds.max.x + pad);
  roiBounds.min.z = Math.max(fullBounds.min.z, roiBounds.min.z - pad);
  roiBounds.max.z = Math.min(fullBounds.max.z, roiBounds.max.z + pad);

  const roiSpan = Math.max(roiBounds.max.x - roiBounds.min.x, roiBounds.max.z - roiBounds.min.z);
  const excludeObjs = [objA, objB];

  // Try crisp local ROI corridor grid first (0.55m-1.5m precision on large cities),
  // automatically widening to fullBounds if an outer detour is needed.
  let solved = null;
  if (roiSpan < fullSpan * 0.85 && fullSpan > 500) {
    const roiGrid = buildStreetGridInBounds(THREE, scene, streetMeshes, streetMeshSet, allVisibleMeshes, tierCounts, roiBounds, 420, excludeObjs);
    if (roiGrid) solved = solveAStarOnGrid(THREE, roiGrid, objA, objB, fpA, fpB);
  }
  if (!solved) {
    const fullGrid = buildStreetGridInBounds(THREE, scene, streetMeshes, streetMeshSet, allVisibleMeshes, tierCounts, fullBounds, 440, excludeObjs);
    if (fullGrid) solved = solveAStarOnGrid(THREE, fullGrid, objA, objB, fpA, fpB);
  }

  if (!solved) {
    const y = Math.max(fpA.box.min.y, fpB.box.min.y) + 0.8;
    return {
      pts: [new THREE.Vector3(cA.x, y, cA.z), new THREE.Vector3(cB.x, y, cB.z)],
      connectors: [], dist: directDist, directDist,
      mode: 'No clear unblocked street route (blocked / disconnected)', span: fullSpan, disconnected: true,
    };
  }
  return { ...solved, directDist };
}

export function setupClientEditor({ THREE, scene, camera, controls = null, renderer = null, lighting, getGrade, onGradeChange, home, levels = null, activeLevel = 'main', onLevelSwitch = null, isFree = null, setFree = null, geoRef = null }) {
  const $ = id => document.getElementById(id) || window.__roadClientDoc?.getElementById(id);
  const panel = $('clientEditorPanel');
  const toggle = $('clientEditorToggle');
  if (!panel || !toggle) return null;
  const menu = $('sceneMenu');
  const wizardBack = $('wizardBack');
  const wizardTitle = $('wizardTitle');
  const wizardList = panel.querySelector('.ce-tabs');
  const tabs = [...panel.querySelectorAll('[data-ce-tab]')];
  const panes = [...panel.querySelectorAll('[data-ce-pane]')];
  let wizardPane = null; // null = Wizard option list, string = active option pane
  let onMaterialsShown = null;
  let onMeasureTabChange = null;

  const setWizardView = name => {
    wizardPane = name || null;
    if (wizardList) wizardList.hidden = !!wizardPane;
    for (const b of tabs) b.setAttribute('aria-pressed', String(b.dataset.ceTab === wizardPane));
    for (const p of panes) p.hidden = p.dataset.cePane !== wizardPane;
    const activeBtn = wizardPane ? tabs.find(b => b.dataset.ceTab === wizardPane) : null;
    if (wizardTitle) wizardTitle.textContent = activeBtn ? activeBtn.dataset.ceLabel || activeBtn.textContent.trim() : 'Wizard';
    if (wizardBack) {
      wizardBack.textContent = wizardPane ? '← Wizard' : '← Menu';
      wizardBack.setAttribute('aria-label', wizardPane ? 'Back to Wizard options' : 'Back to main menu');
    }
    if (wizardPane === 'materials') onMaterialsShown?.();
    onMeasureTabChange?.(wizardPane);
  };

  const setOpen = open => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    menu?.classList.toggle('wizard-open', open);
    if (open) setWizardView(null);
  };

  toggle.onclick = e => {
    e?.stopPropagation?.();
    setOpen(panel.hidden);
    toggle.blur();
  };
  if (wizardBack) {
    wizardBack.onclick = e => {
      e?.stopPropagation?.();
      if (wizardPane) setWizardView(null);
      else setOpen(false);
    };
  }
  const closeBtn = $('clientEditorClose');
  if (closeBtn) closeBtn.onclick = () => setOpen(false);

  // When the outer menu closes, reset Wizard back to root cleanly
  if (menu && typeof MutationObserver === 'function') {
    new MutationObserver(() => {
      if (!menu.classList.contains('open') && !panel.hidden) setOpen(false);
    }).observe(menu, { attributes: true, attributeFilter: ['class'] });
  }

  for (const b of tabs) {
    b.onclick = e => {
      e?.stopPropagation?.();
      setWizardView(b.dataset.ceTab);
    };
  }
  setWizardView(null);

  // --- Project Levels (bottom-right icon dock) ---
  let currentLevelId = activeLevel || (levels?.[0]?.id ?? 'main');
  const levelsDock = $('levelsDock');
  const shortLevelCode = (lv, idx) => {
    const raw = String(lv?.name || '').trim();
    if (!raw) return 'L' + (idx + 1);
    if (/^main$/i.test(raw)) return 'M';
    if (/^ground/i.test(raw)) return 'GF';
    const b = raw.match(/^(?:basement|b)\s*(\d+)/i);
    if (b) return 'B' + b[1];
    const l = raw.match(/^(?:level|floor|l)\s*(\d+)/i);
    if (l) return 'L' + l[1];
    const words = raw.split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
    return raw.slice(0, 2).toUpperCase();
  };
  if (levelsDock && Array.isArray(levels) && levels.length) {
    levelsDock.hidden = false;
    const renderLevels = () => {
      levelsDock.replaceChildren(...levels.map((lv, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'lvl-btn';
        const active = lv.id === currentLevelId;
        const times = Array.isArray(lv.lighting?.times) ? lv.lighting.times.join(', ') : 'All times';
        const label = `${lv.name || 'Level'}${lv.is_main ? ' (Main)' : ''} · ${times || 'HDRI only'}`;
        b.title = label;
        b.setAttribute('aria-label', label);
        b.setAttribute('aria-pressed', String(active));
        b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/></svg><span>${shortLevelCode(lv, idx)}</span>`;
        b.onclick = async () => {
          currentLevelId = lv.id;
          renderLevels();
          await onLevelSwitch?.(lv);
          onGradeChange?.();
        };
        return b;
      }));
    };
    renderLevels();
  } else if (levelsDock) {
    levelsDock.hidden = true;
  }

  // --- Weather (icon strip at top of Light settings popover) ---
  const wMode = $('ceWeatherMode'), wDensity = $('ceWeatherDensity'), wVal = $('ceWeatherDensityVal');
  const wButtons = [...document.querySelectorAll('[data-weather-mode]')];
  if (lighting && (wMode || wButtons.length) && wDensity) {
    const syncWeather = () => {
      const w = lighting.getWeather();
      if (wMode) wMode.value = w.mode;
      for (const wb of wButtons) wb.setAttribute('aria-pressed', String(wb.dataset.weatherMode === w.mode));
      wDensity.value = w.density;
      if (wVal) wVal.textContent = Math.round(w.density) + '%';
      wDensity.disabled = w.mode === 'clear';
    };
    if (wMode) wMode.onchange = () => { lighting.setWeather({ mode: wMode.value }); syncWeather(); onGradeChange?.(); };
    for (const wb of wButtons) {
      wb.onclick = () => {
        lighting.setWeather({ mode: wb.dataset.weatherMode });
        syncWeather();
        onGradeChange?.();
      };
    }
    wDensity.oninput = () => { lighting.setWeather({ density: Number(wDensity.value) }); syncWeather(); onGradeChange?.(); };
    syncWeather();
  }

  // --- Street Lamps (Strength + Kelvin 2000 K – 10000 K) ---
  const lampTemp = $('ceLampTemp'), lampTempVal = $('ceLampTempVal'), lampSwatch = $('ceLampSwatch');
  const syncTempUI = k => {
    if (!lampTemp) return;
    lampTemp.value = k;
    lampTempVal.textContent = Math.round(k) + ' K';
    if (lampSwatch && lighting?.kelvinToRGB) {
      const [r, g, b] = lighting.kelvinToRGB(k);
      lampSwatch.style.background = `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
    }
  };
  if (lighting && lampTemp) {
    syncTempUI(lighting.getLampTemp());
    lampTemp.oninput = () => {
      const k = lighting.setLampTemp(Number(lampTemp.value));
      syncTempUI(k);
      onGradeChange?.();
    };
  }

  // --- Look & LUT + Light Shafts ---
  const lookSelect = $('ceLookPreset'), lookExp = $('ceLookExposure'), lookCon = $('ceLookContrast'),
    lookSat = $('ceLookSaturation'), lookWarm = $('ceLookWarmth'), lookVig = $('ceLookVignette'),
    lookMix = $('ceLookLutMix'), lightShafts = $('ceLightShafts'), lookShafts = $('ceLookShafts'), lookReset = $('ceLookReset');
  const initialLook = { ...(getGrade?.()?.settings || LOOK_NEUTRAL) };
  if (lookSelect) {
    for (const [key, entry] of Object.entries(LOOK_PRESETS)) {
      const o = document.createElement('option'); o.value = key; o.textContent = entry.label;
      lookSelect.append(o);
    }
  }
  const syncLookUI = () => {
    const s = getGrade?.()?.settings || LOOK_NEUTRAL;
    const set = (el, valId, v, fmt = x => x.toFixed(2)) => {
      if (!el) return;
      el.value = v;
      const out = $(valId);
      if (out) out.textContent = fmt(Number(v));
    };
    set(lookExp, 'ceLookExposureVal', s.exposure ?? 0, x => (x >= 0 ? '+' : '') + x.toFixed(2) + ' EV');
    set(lookCon, 'ceLookContrastVal', s.contrast ?? 0);
    set(lookSat, 'ceLookSaturationVal', s.saturation ?? 1);
    set(lookWarm, 'ceLookWarmthVal', s.warmth ?? 0);
    set(lookVig, 'ceLookVignetteVal', s.vignette ?? 0);
    set(lookMix, 'ceLookLutMixVal', s.lut_mix ?? 1, x => Math.round(x * 100) + '%');
    const shaftPct = Math.round(Math.min(2, Math.max(0, Number(s.shafts) || 0)) * 100);
    set(lightShafts, 'ceLightShaftsVal', shaftPct, x => Math.round(x) + '%');
    set(lookShafts, 'ceLookShaftsVal', shaftPct, x => Math.round(x) + '%');
  };
  const applyLookPatch = patch => {
    const g = getGrade?.();
    if (!g?.update) return;
    g.update(patch);
    syncLookUI();
    onGradeChange?.();
  };
  if (lookSelect) {
    lookSelect.onchange = () => {
      const preset = LOOK_PRESETS[lookSelect.value];
      if (preset) applyLookPatch(preset.settings);
    };
  }
  for (const [el, key] of [[lookExp, 'exposure'], [lookCon, 'contrast'], [lookSat, 'saturation'], [lookWarm, 'warmth'], [lookVig, 'vignette'], [lookMix, 'lut_mix']]) {
    if (el) el.oninput = () => applyLookPatch({ [key]: Number(el.value) });
  }
  for (const el of [lightShafts, lookShafts]) {
    if (el) el.oninput = () => applyLookPatch({ shafts: Number(el.value) / 100 });
  }
  if (lookReset) lookReset.onclick = () => { if (lookSelect) lookSelect.value = 'neutral'; applyLookPatch(initialLook); };
  syncLookUI();

  // --- Materials & Per-Object Material Packages ---
  const matSelect = $('ceMatSelect'), matPkgRow = $('ceMatPackageRow'), matPkgSelect = $('ceMatPackage'),
    matColor = $('ceMatColor'), matRough = $('ceMatRoughness'),
    matMetal = $('ceMatMetalness'), matEmissive = $('ceMatEmissive'), matReset = $('ceMatReset');
  const materials = [];
  const originals = new WeakMap();
  const baseMeshes = new WeakMap();
  const origUVs = new WeakMap();
  const activePackageChoice = new Map();
  let packagesByObject = new Map();

  const findRoadObject = node => {
    for (let p = node; p; p = p.parent) {
      if (p.userData?.road_object) return p.userData.road_object;
    }
    return null;
  };
  const collectPackages = () => {
    packagesByObject = new Map();
    const pkgRoot = scene.getObjectByName('__rta_material_packages__');
    if (!pkgRoot) return;
    pkgRoot.traverse(n => {
      const oid = n.userData?.rta_package_for;
      const meta = n.userData?.rta_package_mat;
      const mat = Array.isArray(n.material) ? n.material[0] : n.material;
      if (!oid || !meta || !mat) return;
      if (!packagesByObject.has(oid)) packagesByObject.set(oid, []);
      packagesByObject.get(oid).push({ ...meta, mat });
    });
  };
  const collectMaterials = () => {
    collectPackages();
    materials.length = 0;
    const seen = new Set();
    const pkgRoot = scene.getObjectByName('__rta_material_packages__');
    scene.traverse(o => {
      if (!o.isMesh || o.userData?.webSelectionOverlay || o.name === 'WeatherRain') return;
      if (pkgRoot && (o === pkgRoot || pkgRoot.contains(o))) return;
      const ro = findRoadObject(o);
      const objectId = ro?.object_id || ro?.id || '';
      const objName = (ro?.properties?.name || ro?.name || o.name || '').trim();
      const arr = Array.isArray(o.material) ? o.material : [o.material];
      arr.forEach((m, slotIdx) => {
        if (!m) return;
        const baseMat = baseMeshes.get(m) || m;
        const key = `${objectId || o.uuid}::${baseMat.uuid}`;
        if (!originals.has(m)) {
          originals.set(m, {
            color: m.color ? m.color.getHex() : 0xffffff,
            roughness: m.roughness ?? 0.5,
            metalness: m.metalness ?? 0,
            emissiveIntensity: m.emissiveIntensity ?? 0,
          });
        }
        let entry = seen.has(key) ? materials.find(x => x.key === key) : null;
        if (!entry) {
          const matName = (m.name || 'Material').trim();
          const label = objName && objName !== matName ? `${objName} · ${matName}` : matName;
          entry = { key, m, baseMat, objectId, label, refs: [] };
          seen.add(key);
          materials.push(entry);
        }
        entry.refs.push({ mesh: o, slotIdx, isArray: Array.isArray(o.material), originalMat: baseMat });
      });
    });
    if (matSelect) {
      const prev = matSelect.value;
      matSelect.replaceChildren();
      materials.forEach((entry, idx) => {
        const o = document.createElement('option');
        o.value = String(idx);
        o.textContent = `${entry.label} (${idx + 1})`;
        matSelect.append(o);
      });
      if (prev && Number(prev) < materials.length) matSelect.value = prev;
    }
  };

  // --- Client Editor: Edit Objects Mode + Simulation Focus Material Editor + Apply/Cancel ---
  const editMatChk = $('ceEditMatMode');
  const editMatWrap = $('ceEditMatToggleWrap');
  const editMatStatus = $('ceEditMatStatus');
  const matSlotsBox = $('ceMatSlotsBox');
  const matObjTitle = $('ceMatObjTitle');
  const matSlotsList = $('ceMatSlotsList');
  const matBackObjBtn = $('ceMatBackObj');
  const matActionBar = $('ceMatActionBar');
  const matApplyBtn = $('ceMatApplyBtn');
  const matCancelBtn = $('ceMatCancelBtn');
  const matPresetTitle = $('ceMatPresetTitle');
  const matTreeEl = $('ceMatTree');

  const simPanel = $('simMaterialPanel');
  const simObjTitle = $('simMatObjTitle');
  const simSlotsList = $('simMatSlotsList');
  const simTreeEl = $('simMatTree');
  const simApplyBtn = $('simMatApplyBtn');
  const simCancelBtn = $('simMatCancelBtn');
  const simCloseBtn = $('simMatCloseBtn');
  const simCrosshair = $('simCrosshair');
  const simLookHint = $('simLookHint');

  let editMatActive = false;
  let simMatActive = false;
  let editStage = 'idle'; // 'idle' | 'object' | 'slot'
  let selectedObjRoot = null;
  let selectedObjId = '';
  let selectedObjCopyId = '';
  let selectedObjName = '';
  let selectedObjSlots = []; // array of entries from `materials` belonging to selectedObjRoot
  let activeSlotEntry = null;
  let selHighlightGroup = null;
  let hoverHighlightGroup = null;
  let lastHoverKey = '';
  let simSavedCam = null;
  let simCamAnimRaf = 0;
  const ceExpandedCats = new Set();
  const texLoader = new THREE.TextureLoader();
  const presetMatCache = new Map();
  const stagedSnapshots = new Map(); // entry.key -> { entry, origMat, origProps, origPkg, refMats }

  const captureSlotSnapshot = entry => {
    if (!entry || stagedSnapshots.has(entry.key)) return;
    const m = entry.m;
    stagedSnapshots.set(entry.key, {
      entry,
      origMat: m,
      origPkg: activePackageChoice.get(entry.key) || '',
      origProps: m ? {
        color: m.color ? m.color.getHex() : 0xffffff,
        roughness: m.roughness ?? 0.5,
        metalness: m.metalness ?? 0,
        emissiveIntensity: m.emissiveIntensity ?? 0,
      } : null,
      refMats: entry.refs.map(r => ({
        ref: r,
        mat: r.isArray ? r.mesh.material[r.slotIdx] : r.mesh.material,
        uvArr: r.mesh.geometry?.getAttribute?.('uv')?.array ? new Float32Array(r.mesh.geometry.getAttribute('uv').array) : null,
      })),
    });
    if (matActionBar) matActionBar.hidden = false;
  };

  const commitStagedMaterials = () => {
    stagedSnapshots.clear();
    if (matActionBar) matActionBar.hidden = !activeSlotEntry;
    onGradeChange?.();
  };

  const revertStagedMaterials = () => {
    for (const snap of stagedSnapshots.values()) {
      const { entry, origMat, origProps, origPkg, refMats } = snap;
      for (const rm of refMats) {
        if (rm.ref.isArray) rm.ref.mesh.material[rm.ref.slotIdx] = rm.mat;
        else rm.ref.mesh.material = rm.mat;
        if (rm.uvArr) {
          const uv = rm.ref.mesh.geometry?.getAttribute?.('uv');
          if (uv && uv.array.length === rm.uvArr.length) {
            uv.array.set(rm.uvArr);
            uv.needsUpdate = true;
          }
        }
      }
      if (origMat && origProps) {
        if (origMat.color) origMat.color.setHex(origProps.color);
        origMat.roughness = origProps.roughness;
        origMat.metalness = origProps.metalness;
        origMat.emissiveIntensity = origProps.emissiveIntensity;
        origMat.needsUpdate = true;
      }
      entry.m = origMat;
      activePackageChoice.set(entry.key, origPkg);
    }
    stagedSnapshots.clear();
    if (matActionBar) matActionBar.hidden = true;
    onGradeChange?.();
  };

  const getExportedPreset = () => {
    const raw = window.__RTA_EXPORTED_MATERIALS__;
    if (!raw) return { preset: 'Main Preset', categories: [] };
    if (Array.isArray(raw)) return { preset: 'Main Preset', categories: raw };
    return { preset: raw.preset || 'Main Preset', categories: Array.isArray(raw.categories) ? raw.categories : [] };
  };

  const disposeHighlightGroup = grp => {
    if (!grp) return;
    grp.traverse(n => {
      if (n.geometry && n.userData?.rtaOwnGeo) n.geometry.dispose?.();
      if (n.material) n.material.dispose?.();
    });
    grp.parent?.remove(grp);
  };

  const clearHoverHighlight = () => {
    if (hoverHighlightGroup) {
      disposeHighlightGroup(hoverHighlightGroup);
      hoverHighlightGroup = null;
      lastHoverKey = '';
      onGradeChange?.();
    }
  };

  const clearSelectionHighlight = () => {
    if (selHighlightGroup) {
      disposeHighlightGroup(selHighlightGroup);
      selHighlightGroup = null;
      onGradeChange?.();
    }
  };

  const buildBlueHighlight = (obj, slotEntry, { name, colorHex = 0x3b82f6, opacity = 0.24, withBox = true } = {}) => {
    const grp = new THREE.Group();
    grp.name = name || '__rta_blue_selection__';
    grp.userData.webSelectionOverlay = true;
    if (withBox && THREE.BoxHelper) {
      const box = new THREE.BoxHelper(obj, colorHex);
      box.userData.webSelectionOverlay = true;
      box.userData.rtaOwnGeo = true;
      grp.add(box);
    }
    const blueMat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const targetMeshes = slotEntry?.refs?.length
      ? [...new Set(slotEntry.refs.map(r => r.mesh))]
      : [];
    if (!targetMeshes.length) {
      obj.traverse(n => { if (n.isMesh && n.visible && !n.userData?.webSelectionOverlay) targetMeshes.push(n); });
    }
    obj.updateMatrixWorld(true);
    for (const m of targetMeshes.slice(0, 80)) {
      if (!m.geometry) continue;
      const ov = m.isInstancedMesh
        ? new THREE.InstancedMesh(m.geometry, blueMat, m.count)
        : new THREE.Mesh(m.geometry, blueMat);
      if (m.isInstancedMesh && m.instanceMatrix) {
        ov.instanceMatrix.copy(m.instanceMatrix);
      }
      ov.matrixAutoUpdate = false;
      ov.matrix.copy(m.matrixWorld);
      ov.matrixWorld.copy(m.matrixWorld);
      ov.renderOrder = 999;
      ov.userData.webSelectionOverlay = true;
      grp.add(ov);
    }
    return grp;
  };

  // Vivid Blue Selection Highlight (glowing blue bounding box + translucent blue surface tint)
  const setSelectionHighlight = (obj, slotEntry = null) => {
    clearSelectionHighlight();
    if (!obj) return;
    try {
      selHighlightGroup = buildBlueHighlight(obj, slotEntry, { name: '__rta_blue_selection__', colorHex: 0x3b82f6, opacity: 0.26, withBox: true });
      scene.add(selHighlightGroup);
      onGradeChange?.();
    } catch {}
  };

  // Live Blue Hover Outline across ALL 3D objects & slots while Edit Material is active
  const setHoverHighlight = (obj, slotEntry = null) => {
    const hKey = obj ? `${obj.uuid}::${slotEntry?.key || ''}` : '';
    if (hKey === lastHoverKey) return;
    clearHoverHighlight();
    if (!obj) return;
    lastHoverKey = hKey;
    try {
      hoverHighlightGroup = buildBlueHighlight(obj, slotEntry, { name: '__rta_blue_hover__', colorHex: 0x38bdf8, opacity: 0.16, withBox: !slotEntry });
      scene.add(hoverHighlightGroup);
      onGradeChange?.();
    } catch {}
  };

  // Match the exact snake_case userData keys written by web-export.js so buildings/objects return their FULL root group with all material slots!
  const findLogicalObject = mesh => {
    let cur = mesh;
    let roadObjAncestor = null;
    while (cur && cur.parent && cur.parent !== scene) {
      const ud = cur.userData;
      if (ud?.road_object || ud?.roadObject || ud?.rta_imported_asset || ud?.rta_foliage || ud?.rta_system_road) {
        roadObjAncestor = cur;
        break;
      }
      cur = cur.parent;
    }
    if (roadObjAncestor) return roadObjAncestor;
    // Fallback: if mesh is inside a named multi-part group directly under scene/World, return that group
    cur = mesh;
    while (cur && cur.parent && cur.parent !== scene) {
      if (cur.parent.name === 'World' || cur.parent.name === 'Scene' || cur.parent === scene) return cur;
      cur = cur.parent;
    }
    return mesh;
  };

  const buildPresetThreeMat = v => {
    const key = v.id || `${v.category}::${v.name}`;
    if (presetMatCache.has(key)) return presetMatCache.get(key).clone();
    const isPhys = (v.transmission > 0) || (v.clearcoat > 0) || (v.sheen > 0);
    const MatCtor = (isPhys && THREE.MeshPhysicalMaterial) ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
    const opts = {
      name: v.name || 'Preset Material',
      color: new THREE.Color(v.color || '#cccccc'),
      roughness: Number(v.roughness ?? 0.55),
      metalness: Number(v.metalness ?? 0.0),
    };
    if ((v.opacity ?? 1) < 0.99) {
      opts.transparent = true;
      opts.opacity = Number(v.opacity);
    }
    if (isPhys) {
      if (v.transmission) opts.transmission = Number(v.transmission);
      if (v.clearcoat) opts.clearcoat = Number(v.clearcoat);
      if (v.sheen) opts.sheen = Number(v.sheen);
    }
    const mat = new MatCtor(opts);
    const rep = Array.isArray(v.repeat) && v.repeat.length >= 2 ? v.repeat : [2, 2];
    const loadTex = (url, isColor) => {
      if (!url) return null;
      const t = texLoader.load(url, () => { mat.needsUpdate = true; onGradeChange?.(); });
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rep[0], rep[1]);
      if (isColor && 'colorSpace' in t && THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    if (v.map) {
      mat.map = loadTex(v.map, true);
      mat.color.set('#ffffff');
    }
    if (v.normalMap) mat.normalMap = loadTex(v.normalMap, false);
    if (v.roughnessMap) mat.roughnessMap = loadTex(v.roughnessMap, false);
    presetMatCache.set(key, mat);
    return mat.clone();
  };

  const applyPresetVariantToEntry = (entry, variant) => {
    if (!entry || !variant) return;
    captureSlotSnapshot(entry);
    const nextMat = buildPresetThreeMat(variant);
    if (!originals.has(nextMat)) {
      originals.set(nextMat, {
        color: nextMat.color ? nextMat.color.getHex() : 0xffffff,
        roughness: nextMat.roughness ?? 0.5,
        metalness: nextMat.metalness ?? 0,
        emissiveIntensity: nextMat.emissiveIntensity ?? 0,
      });
    }
    baseMeshes.set(nextMat, entry.baseMat);
    for (const ref of entry.refs) {
      if (ref.isArray) ref.mesh.material[ref.slotIdx] = nextMat;
      else ref.mesh.material = nextMat;
    }
    entry.m = nextMat;
    activePackageChoice.set(entry.key, '');
    syncMatUI();
    onGradeChange?.();
  };

  const updateEditStatus = () => {
    if (!editMatStatus) return;
    if (!editMatActive) {
      editMatStatus.innerHTML = 'Check <b>Edit Objects</b> to select an object, pick its material slots, preview materials, and click <b>Apply</b> or <b>Cancel</b>.';
    } else if (editStage === 'object') {
      editMatStatus.innerHTML = '<b>Step 1 — Select Object:</b> Click any 3D object in the scene to inspect its material slots.';
    } else if (editStage === 'slot') {
      const slotLbl = activeSlotEntry ? activeSlotEntry.label : 'choose a slot';
      editMatStatus.innerHTML = `<b>Step 2 — Material Slot:</b> Editing <b>${slotLbl.replace(/</g, '&lt;')}</b>. Click another surface or pick a material to preview, then click <b>Apply</b> or <b>Cancel</b>.`;
    }
    if (matActionBar) matActionBar.hidden = !(editMatActive && editStage === 'slot');
  };

  const buildSlotPillsInto = listEl => {
    if (!listEl) return;
    listEl.replaceChildren();
    selectedObjSlots.forEach((entry, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ce-slot-pill' + (entry === activeSlotEntry ? ' active' : '');
      const shortName = (entry.m?.name || entry.label || `Slot ${i + 1}`).split(' · ').pop();
      b.textContent = `${i + 1}. ${shortName}`;
      b.onclick = () => {
        activeSlotEntry = entry;
        const idx = materials.indexOf(entry);
        if (idx >= 0 && matSelect) matSelect.value = String(idx);
        setSelectionHighlight(selectedObjRoot, activeSlotEntry);
        renderObjectSlots();
        syncMatUI();
        updateEditStatus();
      };
      listEl.append(b);
    });
  };

  const renderObjectSlots = () => {
    if (matSlotsBox && matSlotsList) {
      const show = editMatActive && editStage === 'slot' && selectedObjSlots.length > 0;
      matSlotsBox.hidden = !show;
      if (show) {
        if (matObjTitle) matObjTitle.textContent = `${selectedObjName || 'Object'} · ${selectedObjSlots.length} slot(s)`;
        buildSlotPillsInto(matSlotsList);
      }
    }
    if (simPanel && simSlotsList && simMatActive) {
      if (simObjTitle) simObjTitle.textContent = selectedObjName || 'Object Materials';
      buildSlotPillsInto(simSlotsList);
    }
  };

  const renderTreeInto = (targetEl, { allowAnyTarget = false } = {}) => {
    if (!targetEl) return;
    const { preset, categories } = getExportedPreset();
    targetEl.replaceChildren();

    const displayCats = [];
    const objPkgs = selectedObjId ? (packagesByObject.get(selectedObjId) || []) : [];
    if (selectedObjRoot && objPkgs.length) {
      const spCatName = `★ ${selectedObjName || 'Object'} (Linked)`;
      ceExpandedCats.add(spCatName);
      displayCats.push({
        category: spCatName,
        special: true,
        variants: objPkgs.map(p => ({
          id: p.id,
          name: `${p.name} (${p.kind || 'pkg'})`,
          color: p.mat?.color ? '#' + p.mat.color.getHexString() : '#64748b',
          isPackage: true,
          pkgId: p.id,
        })),
      });
    }

    const scopedCats = filterMaterialsForObject(categories, {
      objectId: selectedObjId,
      copyId: selectedObjCopyId,
      name: selectedObjName,
    });
    for (const c of scopedCats) {
      if (c.variants?.length) displayCats.push({ ...c, special: false });
    }

    if (!displayCats.length) {
      const empty = document.createElement('p');
      empty.style.fontSize = '11.5px';
      empty.style.color = 'var(--hud-muted, #94a3b8)';
      empty.textContent = selectedObjName
        ? `No materials linked or global for ${selectedObjName}.`
        : 'No exported materials found in this HTML.';
      targetEl.append(empty);
      return;
    }

    displayCats.forEach(cat => {
      const isOpen = ceExpandedCats.has(cat.category);
      const catEl = document.createElement('div');
      catEl.className = 'ce-mat-cat' + (cat.special ? ' special' : '');
      const firstV = cat.variants[0] || {};
      const cThumb = firstV.thumbnail
        ? `<img class="ce-mat-thumb" src="${firstV.thumbnail}" alt="">`
        : `<span class="ce-mat-thumb" style="display:inline-block;background:${firstV.color || '#475569'}"></span>`;
      const row = document.createElement('div');
      row.className = 'ce-mat-cat-row';
      row.innerHTML = `
        <button type="button" class="ce-mat-exp" aria-expanded="${isOpen}">${isOpen ? '−' : '+'}</button>
        ${cThumb}
        <span style="flex:1;font-size:12px;font-weight:600;color:#e2e8f0">${cat.category.replace(/</g, '&lt;')} <span style="color:var(--hud-muted);font-weight:400">(${cat.variants.length})</span></span>
      `;
      row.querySelector('.ce-mat-exp').onclick = () => {
        if (ceExpandedCats.has(cat.category)) ceExpandedCats.delete(cat.category);
        else ceExpandedCats.add(cat.category);
        renderMaterialsTree();
      };
      catEl.append(row);

      if (isOpen) {
        const ch = document.createElement('div');
        ch.className = 'ce-mat-children';
        cat.variants.forEach(v => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ce-mat-var';
          const vThumb = v.thumbnail
            ? `<img class="ce-mat-thumb" src="${v.thumbnail}" alt="">`
            : `<span class="ce-mat-thumb" style="display:inline-block;background:${v.color || '#475569'}"></span>`;
          btn.innerHTML = `${vThumb}<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${(v.name || 'Material').replace(/</g, '&lt;')}</span>`;
          btn.onclick = () => {
            const target = activeSlotEntry || (allowAnyTarget ? materials[Number(matSelect?.value || 0)] : null);
            const activeMode = simMatActive || (editMatActive && editStage === 'slot');
            if (!activeMode || !target) {
              if (editMatStatus) {
                editMatStatus.innerHTML = 'First check <b>Edit Objects</b> and click an object in the 3D scene to choose a material slot.';
              }
              return;
            }
            if (v.isPackage) {
              captureSlotSnapshot(target);
              applyPackageToEntry(target, v.pkgId);
              syncMatUI();
              onGradeChange?.();
            } else {
              applyPresetVariantToEntry(target, v);
            }
          };
          ch.append(btn);
        });
        catEl.append(ch);
      }
      targetEl.append(catEl);
    });
  };

  const renderMaterialsTree = () => {
    const { preset } = getExportedPreset();
    if (matPresetTitle) {
      matPresetTitle.textContent = selectedObjName
        ? `Preset: ${preset} · ${selectedObjName}`
        : `Exported Materials (${preset})`;
    }
    renderTreeInto(matTreeEl, { allowAnyTarget: true });
    if (simMatActive && simTreeEl) renderTreeInto(simTreeEl, { allowAnyTarget: false });
  };

  const returnToObjectSelection = ({ revert = false } = {}) => {
    if (revert) revertStagedMaterials();
    else stagedSnapshots.clear();
    if (!editMatActive) return;
    editStage = 'object';
    selectedObjRoot = null;
    selectedObjId = '';
    selectedObjCopyId = '';
    selectedObjName = '';
    selectedObjSlots = [];
    activeSlotEntry = null;
    clearSelectionHighlight();
    renderObjectSlots();
    renderMaterialsTree();
    updateEditStatus();
  };

  const selectObjectForMaterialEdit = (hitMesh, faceMatIdx = 0) => {
    collectMaterials();
    const root = findLogicalObject(hitMesh);
    const ro = findRoadObject(hitMesh) || findRoadObject(root);
    selectedObjRoot = root;
    selectedObjId = ro?.object_id || ro?.id || '';
    selectedObjCopyId = ro?.copy_id || '';
    selectedObjName = (ro?.properties?.name || ro?.name || root.name || hitMesh.name || 'Object').trim();

    const meshesInRoot = new Set();
    root.traverse(n => { if (n.isMesh && !n.userData?.webSelectionOverlay) meshesInRoot.add(n); });
    selectedObjSlots = materials.filter(entry => entry.refs.some(r => meshesInRoot.has(r.mesh)));
    if (!selectedObjSlots.length) {
      selectedObjSlots = materials.filter(entry => entry.refs.some(r => r.mesh === hitMesh));
    }
    if (!selectedObjSlots.length && hitMesh.material) {
      const mArr = Array.isArray(hitMesh.material) ? hitMesh.material : [hitMesh.material];
      mArr.forEach((m, idx) => {
        if (!m) return;
        const entry = {
          key: `${hitMesh.uuid}::${m.uuid}::${idx}`,
          m,
          baseMat: baseMeshes.get(m) || m,
          objectId: selectedObjId,
          label: `${selectedObjName} · ${m.name || `Slot ${idx + 1}`}`,
          refs: [{ mesh: hitMesh, slotIdx: idx, isArray: Array.isArray(hitMesh.material), originalMat: m }],
        };
        materials.push(entry);
        selectedObjSlots.push(entry);
      });
    }

    const clickedSlot = selectedObjSlots.find(entry =>
      entry.refs.some(r => r.mesh === hitMesh && (!r.isArray || r.slotIdx === faceMatIdx))
    ) || selectedObjSlots[0] || null;

    activeSlotEntry = clickedSlot;
    if (activeSlotEntry && matSelect) {
      const idx = materials.indexOf(activeSlotEntry);
      if (idx >= 0) matSelect.value = String(idx);
    }

    editStage = 'slot';
    setSelectionHighlight(root, activeSlotEntry);
    renderObjectSlots();
    renderMaterialsTree();
    syncMatUI();
    updateEditStatus();
  };

  const animateSimCameraTo = (targetPos, targetLookAt, durationMs = 620) => new Promise(resolve => {
    cancelAnimationFrame(simCamAnimRaf);
    const startPos = camera.position.clone();
    const startQuat = camera.quaternion.clone();
    const dummy = camera.clone();
    dummy.position.copy(targetPos);
    dummy.lookAt(targetLookAt);
    const endQuat = dummy.quaternion.clone();
    const startTarget = controls?.target ? controls.target.clone() : targetLookAt.clone();
    const t0 = performance.now();
    const step = now => {
      const rawT = durationMs <= 0 ? 1 : Math.min(1, (now - t0) / durationMs);
      const ease = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
      camera.position.lerpVectors(startPos, targetPos, ease);
      camera.quaternion.slerpQuaternions(startQuat, endQuat, ease);
      camera.updateMatrixWorld();
      if (controls?.target) {
        controls.target.lerpVectors(startTarget, targetLookAt, ease);
        controls.update?.();
      }
      onGradeChange?.();
      if (rawT < 1) simCamAnimRaf = requestAnimationFrame(step);
      else resolve();
    };
    simCamAnimRaf = requestAnimationFrame(step);
  });

  const openSimMaterialEditorFromCrosshair = async () => {
    if (!isFree?.() || simMatActive) return false;
    scene.updateMatrixWorld(false);
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    const pkgRoot = scene.getObjectByName('__rta_material_packages__');
    const targets = [];
    scene.traverse(o => {
      if (!o.isMesh || !o.visible || o.userData?.webSelectionOverlay || o.name === 'WeatherRain' || o.userData?.rta_runtime) return;
      if (pkgRoot && (o === pkgRoot || pkgRoot.contains(o))) return;
      targets.push(o);
    });
    const hits = raycaster.intersectObjects(targets, false);
    if (!hits.length) {
      if (simLookHint) simLookHint.innerHTML = 'No object under crosshair — aim directly at an object &amp; press <b style="color:#34f5c5">[M]</b>';
      return false;
    }
    const hit = hits[0];
    const matIdx = hit.face?.materialIndex ?? 0;

    simMatActive = true;
    window.__rtaSimMatEditing = true;
    document.body.classList.add('rta-sim-mat-open');
    if (document.pointerLockElement) document.exitPointerLock?.();
    if (simCrosshair) simCrosshair.hidden = true;
    if (simLookHint) simLookHint.hidden = true;

    simSavedCam = {
      pos: camera.position.clone(),
      quat: camera.quaternion.clone(),
      target: controls?.target ? controls.target.clone() : camera.position.clone().add(camera.getWorldDirection(new THREE.Vector3())),
      wasControlsEnabled: controls ? controls.enabled : false,
    };

    selectObjectForMaterialEdit(hit.object, matIdx);
    const box = new THREE.Box3().setFromObject(selectedObjRoot || hit.object);
    const center = box.isEmpty() ? hit.point.clone() : box.getCenter(new THREE.Vector3());
    const radius = box.isEmpty() ? 2.5 : Math.max(1.5, box.getSize(new THREE.Vector3()).length() * 0.5);
    const viewDir = camera.position.clone().sub(center);
    if (viewDir.lengthSq() < 1e-4) viewDir.set(0.6, 0.35, 0.8);
    viewDir.normalize();
    const fovRad = THREE.MathUtils.degToRad(camera.fov || 50);
    const dist = Math.min(Math.max(radius / Math.tan(fovRad * 0.5) * 1.15, 2.2), 65);
    const focusPos = center.clone().addScaledVector(viewDir, dist);
    focusPos.y = Math.max(focusPos.y, center.y + radius * 0.12, 0.8);

    if (simPanel) {
      simPanel.hidden = false;
      requestAnimationFrame(() => simPanel.classList.add('open'));
    }
    if (controls) controls.enabled = true;
    await animateSimCameraTo(focusPos, center, 620);
    renderObjectSlots();
    renderMaterialsTree();
    return true;
  };

  const closeSimMaterialEditor = async ({ apply = false } = {}) => {
    if (!simMatActive) return;
    if (apply) commitStagedMaterials();
    else revertStagedMaterials();

    simMatActive = false;
    window.__rtaSimMatEditing = false;
    document.body.classList.remove('rta-sim-mat-open');
    clearHoverHighlight();
    clearSelectionHighlight();
    selectedObjRoot = null;
    selectedObjId = '';
    selectedObjCopyId = '';
    selectedObjName = '';
    selectedObjSlots = [];
    activeSlotEntry = null;

    if (simPanel) {
      simPanel.classList.remove('open');
      setTimeout(() => { if (!simMatActive && simPanel) simPanel.hidden = true; }, 320);
    }
    if (simSavedCam) {
      const saved = simSavedCam;
      simSavedCam = null;
      await animateSimCameraTo(saved.pos, saved.target, 560);
      camera.quaternion.copy(saved.quat);
      camera.updateMatrixWorld();
      if (controls) controls.enabled = !isFree?.();
    }
    const freeNow = !!isFree?.();
    if (simCrosshair) simCrosshair.hidden = !freeNow;
    if (simLookHint) simLookHint.hidden = !freeNow;
  };

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let downPos = null;
  let hoverRaf = 0;
  let pendingHoverEvt = null;

  const isInsideSelectedRoot = mesh => {
    let cur = mesh;
    while (cur) {
      if (cur === selectedObjRoot) return true;
      cur = cur.parent;
    }
    return false;
  };

  const raycastSceneAt = (clientX, clientY) => {
    const canvas = document.querySelector('#viewport canvas') || document.querySelector('canvas');
    if (!canvas || !camera) return null;
    const rect = canvas.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    scene.updateMatrixWorld(false);
    raycaster.setFromCamera(pointerNdc, camera);

    const pkgRoot = scene.getObjectByName('__rta_material_packages__');
    const targets = [];
    scene.traverse(o => {
      if (!o.isMesh || !o.visible || o.userData?.webSelectionOverlay || o.name === 'WeatherRain' || o.userData?.rta_runtime) return;
      if (pkgRoot && (o === pkgRoot || pkgRoot.contains(o))) return;
      targets.push(o);
    });
    const hits = raycaster.intersectObjects(targets, false);
    return hits.length ? hits[0] : null;
  };

  const onCanvasPointerMove = e => {
    if ((!editMatActive && !simMatActive) || downPos) { clearHoverHighlight(); return; }
    if (e.target.closest?.('#clientEditorPanel,#simMaterialPanel,nav,aside,dialog,button')) { clearHoverHighlight(); return; }
    pendingHoverEvt = e;
    if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0;
      const ev = pendingHoverEvt;
      pendingHoverEvt = null;
      if (!ev || (!editMatActive && !simMatActive) || downPos) { clearHoverHighlight(); return; }
      const hit = raycastSceneAt(ev.clientX, ev.clientY);
      if (!hit) { clearHoverHighlight(); return; }
      if (!simMatActive && editStage === 'object') {
        setHoverHighlight(findLogicalObject(hit.object), null);
      } else if ((simMatActive || editStage === 'slot') && isInsideSelectedRoot(hit.object)) {
        const matIdx = hit.face?.materialIndex ?? 0;
        const picked = selectedObjSlots.find(entry =>
          entry.refs.some(r => r.mesh === hit.object && (!r.isArray || r.slotIdx === matIdx))
        );
        if (picked && picked !== activeSlotEntry) setHoverHighlight(selectedObjRoot, picked);
        else clearHoverHighlight();
      } else {
        clearHoverHighlight();
      }
    });
  };

  const onCanvasPointerDown = e => {
    if ((!editMatActive && !simMatActive) || e.button !== 0) return;
    if (e.target.closest?.('#clientEditorPanel,#simMaterialPanel,nav,aside,dialog,button')) return;
    downPos = [e.clientX, e.clientY];
  };

  const onCanvasPointerUp = e => {
    if ((!editMatActive && !simMatActive) || !downPos || e.button !== 0) return;
    const dx = e.clientX - downPos[0], dy = e.clientY - downPos[1];
    downPos = null;
    if (Math.hypot(dx, dy) > 8) return; // orbit drag, not a click
    if (e.target.closest?.('#clientEditorPanel,#simMaterialPanel,nav,aside,dialog,button')) return;

    const hit = raycastSceneAt(e.clientX, e.clientY);
    if (!hit) return;
    const matIdx = hit.face?.materialIndex ?? 0;

    // Prevent normal HTML click handlers while Edit Objects / Sim Material mode is active
    e.stopImmediatePropagation?.();
    e.preventDefault?.();

    if (!simMatActive && editStage === 'object') {
      clearHoverHighlight();
      selectObjectForMaterialEdit(hit.object, matIdx);
    } else if (simMatActive || editStage === 'slot') {
      if (isInsideSelectedRoot(hit.object)) {
        const picked = selectedObjSlots.find(entry =>
          entry.refs.some(r => r.mesh === hit.object && (!r.isArray || r.slotIdx === matIdx))
        );
        if (picked) {
          clearHoverHighlight();
          activeSlotEntry = picked;
          const idx = materials.indexOf(picked);
          if (idx >= 0 && matSelect) matSelect.value = String(idx);
          setSelectionHighlight(selectedObjRoot, activeSlotEntry);
          renderObjectSlots();
          syncMatUI();
          updateEditStatus();
        }
      }
    }
  };

  window.addEventListener('pointermove', onCanvasPointerMove, true);
  window.addEventListener('pointerdown', onCanvasPointerDown, true);
  window.addEventListener('pointerup', onCanvasPointerUp, true);

  window.addEventListener('keydown', e => {
    if (e.target?.closest?.('input,textarea,select,[contenteditable]')) return;
    // Material editing is intentionally available only through Play Simulation's TAB tools.
    if (e.key === 'Escape') {
      if (simMatActive) {
        e.preventDefault();
        e.stopPropagation();
        closeSimMaterialEditor({ apply: false });
        return;
      }
      if (editMatActive && editStage === 'slot') {
        e.preventDefault();
        e.stopPropagation();
        clearHoverHighlight();
        returnToObjectSelection({ revert: true });
      }
    }
  }, true);

  if (matBackObjBtn) matBackObjBtn.onclick = () => { clearHoverHighlight(); returnToObjectSelection({ revert: false }); };
  if (matApplyBtn) {
    matApplyBtn.onclick = () => {
      commitStagedMaterials();
      if (editMatStatus) editMatStatus.innerHTML = '<b>Applied!</b> Material changes kept. Select another slot/object or uncheck Edit Objects.';
    };
  }
  if (matCancelBtn) {
    matCancelBtn.onclick = () => {
      clearHoverHighlight();
      returnToObjectSelection({ revert: true });
    };
  }
  if (simApplyBtn) simApplyBtn.onclick = () => closeSimMaterialEditor({ apply: true });
  if (simCancelBtn) simCancelBtn.onclick = () => closeSimMaterialEditor({ apply: false });
  if (simCloseBtn) simCloseBtn.onclick = () => closeSimMaterialEditor({ apply: false });

  if (editMatChk) {
    editMatChk.onchange = () => {
      const nextOn = !!editMatChk.checked;
      if (!nextOn && stagedSnapshots.size) revertStagedMaterials();
      editMatActive = nextOn;
      editMatWrap?.classList.toggle('active', editMatActive);
      clearHoverHighlight();
      if (editMatActive) {
        editStage = 'object';
        selectedObjRoot = null;
        selectedObjId = '';
        selectedObjCopyId = '';
        selectedObjName = '';
        selectedObjSlots = [];
        activeSlotEntry = null;
        clearSelectionHighlight();
      } else {
        editStage = 'idle';
        selectedObjRoot = null;
        selectedObjId = '';
        selectedObjCopyId = '';
        selectedObjName = '';
        selectedObjSlots = [];
        activeSlotEntry = null;
        clearSelectionHighlight();
      }
      renderObjectSlots();
      renderMaterialsTree();
      updateEditStatus();
    };
  }

  const applyPackageToEntry = (entry, pkgId) => {
    if (!entry) return;
    const pkgs = entry.objectId ? (packagesByObject.get(entry.objectId) || []) : [];
    const chosen = pkgId ? pkgs.find(p => p.id === pkgId) : null;
    const nextMat = chosen ? chosen.mat.clone() : entry.baseMat;
    if (!originals.has(nextMat)) {
      originals.set(nextMat, {
        color: nextMat.color ? nextMat.color.getHex() : 0xffffff,
        roughness: nextMat.roughness ?? 0.5,
        metalness: nextMat.metalness ?? 0,
        emissiveIntensity: nextMat.emissiveIntensity ?? 0,
      });
    }
    if (chosen) baseMeshes.set(nextMat, entry.baseMat);
    for (const ref of entry.refs) {
      const geo = ref.mesh.geometry;
      const uv = geo?.getAttribute?.('uv');
      if (uv) {
        if (!origUVs.has(geo)) origUVs.set(geo, new Float32Array(uv.array));
        const baseArr = origUVs.get(geo);
        if (chosen?.kind === 'udim' && chosen.columns && chosen.rows) {
          const groups = geo.groups?.length ? geo.groups : [{ start: 0, count: uv.count, materialIndex: 0 }];
          uv.array.set(baseArr);
          for (const g of groups) {
            if (g.materialIndex !== ref.slotIdx) continue;
            const end = Math.min(uv.count, g.start + g.count);
            for (let i = g.start; i < end; i++) {
              uv.setXY(i, baseArr[i * 2] / chosen.columns, (baseArr[i * 2 + 1] + chosen.rows - 1) / chosen.rows);
            }
          }
          uv.needsUpdate = true;
        } else {
          uv.array.set(baseArr);
          uv.needsUpdate = true;
        }
      }
      if (ref.isArray) ref.mesh.material[ref.slotIdx] = nextMat;
      else ref.mesh.material = nextMat;
    }
    entry.m = nextMat;
    activePackageChoice.set(entry.key, pkgId || '');
  };
  const syncMatUI = () => {
    const entry = activeSlotEntry || materials[Number(matSelect?.value || 0)];
    const m = entry?.m;
    const disabled = !m;
    for (const el of [matColor, matRough, matMetal, matEmissive, matReset]) if (el) el.disabled = disabled;
    if (matPkgRow && matPkgSelect) {
      const pkgs = entry?.objectId ? (packagesByObject.get(entry.objectId) || []) : [];
      matPkgRow.hidden = !pkgs.length;
      if (pkgs.length) {
        matPkgSelect.replaceChildren(new Option('Original material', ''), ...pkgs.map(p => new Option(`${p.name} (${p.kind})`, p.id)));
        matPkgSelect.value = activePackageChoice.get(entry.key) || '';
      }
    }
    if (!m) return;
    if (matColor && m.color) matColor.value = '#' + m.color.getHexString();
    if (matRough) { matRough.value = m.roughness ?? 0.5; $('ceMatRoughnessVal').textContent = Number(matRough.value).toFixed(2); }
    if (matMetal) { matMetal.value = m.metalness ?? 0; $('ceMatMetalnessVal').textContent = Number(matMetal.value).toFixed(2); }
    if (matEmissive) { matEmissive.value = m.emissiveIntensity ?? 0; $('ceMatEmissiveVal').textContent = Number(matEmissive.value).toFixed(2); }
  };
  onMaterialsShown = () => { collectMaterials(); renderMaterialsTree(); renderObjectSlots(); syncMatUI(); updateEditStatus(); };
  if (matSelect) {
    collectMaterials();
    renderMaterialsTree();
    syncMatUI();
    updateEditStatus();
    matSelect.onchange = syncMatUI;
    if (matPkgSelect) {
      matPkgSelect.onchange = () => {
        const entry = activeSlotEntry || materials[Number(matSelect.value)];
        if (!entry) return;
        applyPackageToEntry(entry, matPkgSelect.value);
        syncMatUI();
        onGradeChange?.();
      };
    }
    matColor.oninput = () => {
      const m = (activeSlotEntry || materials[Number(matSelect.value)])?.m;
      if (m?.color) { m.color.set(matColor.value); m.needsUpdate = true; onGradeChange?.(); }
    };
    matRough.oninput = () => {
      const m = (activeSlotEntry || materials[Number(matSelect.value)])?.m;
      if (m) { m.roughness = Number(matRough.value); $('ceMatRoughnessVal').textContent = Number(matRough.value).toFixed(2); onGradeChange?.(); }
    };
    matMetal.oninput = () => {
      const m = (activeSlotEntry || materials[Number(matSelect.value)])?.m;
      if (m) { m.metalness = Number(matMetal.value); $('ceMatMetalnessVal').textContent = Number(matMetal.value).toFixed(2); onGradeChange?.(); }
    };
    matEmissive.oninput = () => {
      const m = (activeSlotEntry || materials[Number(matSelect.value)])?.m;
      if (m) { m.emissiveIntensity = Number(matEmissive.value); $('ceMatEmissiveVal').textContent = Number(matEmissive.value).toFixed(2); onGradeChange?.(); }
    };
    matReset.onclick = () => {
      const entry = activeSlotEntry || materials[Number(matSelect.value)];
      if (!entry) return;
      applyPackageToEntry(entry, '');
      const m = entry.m, orig = m && originals.get(m);
      if (!m || !orig) return;
      if (m.color) m.color.setHex(orig.color);
      m.roughness = orig.roughness; m.metalness = orig.metalness; m.emissiveIntensity = orig.emissiveIntensity;
      m.needsUpdate = true;
      syncMatUI();
      onGradeChange?.();
    };
  }

  // --- GPS (Top View + From/To Routing + Car/Cycle/Walk HUD + Book a Ride) ---
  const mToggleBtn = $('ceMeasureToggle');
  const mStatusEl = $('ceMeasureStatus');
  const mResultBox = $('ceMeasureResult');
  const mAEl = $('ceMeasureA');
  const mBEl = $('ceMeasureB');
  const mACoords = $('ceMeasureACoords');
  const mBCoords = $('ceMeasureBCoords');
  const mFromRow = $('ceGpsFromRow');
  const mToRow = $('ceGpsToRow');
  const mSwapBtn = $('ceMeasureSwap');
  const mDistEl = $('ceMeasureDist');
  const mMetaEl = $('ceMeasureMeta');
  const mDirectEl = $('ceMeasureDirect');
  const mCarTime = $('ceGpsCarTime'), mCarDist = $('ceGpsCarDist');
  const mCycleTime = $('ceGpsCycleTime'), mCycleDist = $('ceGpsCycleDist');
  const mWalkTime = $('ceGpsWalkTime'), mWalkDist = $('ceGpsWalkDist');
  const mClearBtn = $('ceMeasureClear');
  const mTopViewBtn = $('ceMeasureTopView');
  const mRestoreCamBtn = $('ceMeasureRestoreCam');
  const mBookBtn = $('ceBookRideBtn');
  const gpsHud = $('gpsRouteHud');
  const hudCarTime = $('hudCarTime'), hudCarDist = $('hudCarDist');
  const hudCycleTime = $('hudCycleTime'), hudCycleDist = $('hudCycleDist');
  const hudWalkTime = $('hudWalkTime'), hudWalkDist = $('hudWalkDist');
  const hudBookBtn = $('gpsBookRideBtn');
  const ridePopover = $('ridePopover');
  const rideClose = $('rideClose');
  const rideRouteSummary = $('rideRouteSummary');
  const rideGeoRow = $('rideGeoRow');
  const rideGeoStatus = $('rideGeoStatus');
  const rideGeoToggle = $('rideGeoToggle');
  const rideGeoForm = $('rideGeoForm');
  const rideOriginLat = $('rideOriginLat');
  const rideOriginLng = $('rideOriginLng');
  const rideOriginNorth = $('rideOriginNorth');
  const rideList = $('rideList');
  const rideMapsLinks = $('rideMapsLinks');
  const rideGmapsLink = $('rideGmapsLink');
  const rideWazeLink = $('rideWazeLink');
  const rideConfirm = $('rideConfirm');
  let lastGpsRoute = null;
  let measureActive = false;
  let measureStartObj = null;
  let measureEndObj = null;
  let measureHoverObj = null;
  let measureHoverAlpha = 0;
  let measureHoverGlow = null;
  let measureStartGlow = null;
  let measureEndGlow = null;
  let measurePathGroup = null;
  let measurePathDrawStart = 0;
  let measurePathCurve = null;
  let measurePathOrb = null;
  let measurePathChevrons = [];
  let measurePathMeshes = [];
  let measureAnimRaf = 0;
  let measureDownPos = null;
  let savedCamPose = null;
  let camAnimRaf = 0;
  let cachedStreetGrid = null;

  // Exposure-compensated HDR color helper so GPS route lines & glows stay vivid under physical sky / AgX / ACES
  const gpsTrackedMats = new Set();
  const gpsExposureBoost = () => {
    const rExp = Number(renderer?.toneMappingExposure);
    const gExp = Number(getGrade?.()?.settings?.exposure) || 0;
    const eff = Math.max(0.015, (Number.isFinite(rExp) && rExp > 0 ? rExp : 0.25) * Math.pow(2, gExp));
    return Math.min(45, Math.max(1.0, 1.45 / eff));
  };
  const makeGpsMat = (hex, opts = {}) => {
    const { boostMul = 1.0, ...matOpts } = opts;
    const mat = new THREE.MeshBasicMaterial({
      color: hex,
      fog: false,
      toneMapped: false,
      ...matOpts,
    });
    mat.userData = { ...(mat.userData || {}), gpsBaseHex: hex, gpsBoostMul: boostMul };
    mat.color.setHex(hex).multiplyScalar(gpsExposureBoost() * boostMul);
    gpsTrackedMats.add(mat);
    return mat;
  };
  const syncGpsColors = () => {
    const boost = gpsExposureBoost();
    for (const mat of gpsTrackedMats) {
      if (mat?.userData?.gpsBaseHex !== undefined) {
        mat.color.setHex(mat.userData.gpsBaseHex).multiplyScalar(boost * (mat.userData.gpsBoostMul ?? 1.0));
      }
    }
  };
  const untrackAndDisposeMeasureGroup = grp => {
    if (!grp) return;
    grp.traverse(n => {
      for (const m of [].concat(n.material || [])) gpsTrackedMats.delete(m);
    });
    disposeHighlightGroup(grp);
  };

  const getObjDisplayName = obj => {
    const ro = findRoadObject(obj);
    return (ro?.properties?.name || ro?.name || obj?.name || 'Building').trim();
  };

  const animateCameraTo = (targetPos, targetLook, durationMs = 720) => {
    if (!camera) return;
    if (camAnimRaf) { cancelAnimationFrame(camAnimRaf); camAnimRaf = 0; }
    const p0 = camera.position.clone();
    const t0 = controls?.target ? controls.target.clone() : p0.clone().add(new THREE.Vector3(0, 0, -10).applyQuaternion(camera.quaternion));
    const startTs = performance.now();
    const step = now => {
      const raw = Math.min(1, (now - startTs) / durationMs);
      // Cubic ease-in-out
      const k = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
      camera.position.lerpVectors(p0, targetPos, k);
      const curLook = new THREE.Vector3().lerpVectors(t0, targetLook, k);
      if (controls?.target) {
        controls.target.copy(curLook);
        controls.update?.();
      } else {
        camera.lookAt(curLook);
      }
      onGradeChange?.();
      if (raw < 1) camAnimRaf = requestAnimationFrame(step);
      else camAnimRaf = 0;
    };
    camAnimRaf = requestAnimationFrame(step);
  };

  const flyCameraToTopView = () => {
    if (!camera) return;
    if (!savedCamPose) {
      savedCamPose = {
        pos: camera.position.clone(),
        target: controls?.target ? controls.target.clone() : camera.position.clone().add(new THREE.Vector3(0, 0, -25).applyQuaternion(camera.quaternion)),
      };
    }
    const mainBox = new THREE.Box3();
    const heroBox = new THREE.Box3();
    const fallbackBox = new THREE.Box3();
    scene.updateMatrixWorld(true);
    scene.traverse(o => {
      if (!o.isMesh || !o.visible || o.userData?.webSelectionOverlay || o.name === 'WeatherRain') return;
      const bNode = isBuildingNode(o);
      if (bNode) {
        const ro = findRoadObject(bNode);
        const grp = String(ro?.object_group || '').toLowerCase();
        if (grp === 'main_building') mainBox.expandByObject(o);
        else if (grp !== 'surrounding') heroBox.expandByObject(o);
        fallbackBox.expandByObject(o);
      } else if (isStreetLayoutMesh(o)) {
        fallbackBox.expandByObject(o);
      }
    });
    const focusBox = !mainBox.isEmpty() ? mainBox : (!heroBox.isEmpty() ? heroBox : (!fallbackBox.isEmpty() ? fallbackBox : new THREE.Box3().setFromObject(scene)));
    const isMainFocus = !mainBox.isEmpty() || !heroBox.isEmpty();
    const center = focusBox.getCenter(new THREE.Vector3());
    const size = focusBox.getSize(new THREE.Vector3());
    const fovRad = THREE.MathUtils.degToRad(camera.fov || 50);
    let dist;
    if (isMainFocus) {
      // Close top-down framing centered on the Main Building + its immediate surrounding streets & neighboring blocks
      const mainSpan = Math.max(size.x, size.z, 30);
      const viewSpan = Math.max(90, Math.min(230, mainSpan * 2.5));
      dist = Math.max(55, (viewSpan * 0.54) / Math.tan(fovRad * 0.5));
    } else {
      const span = Math.max(size.x, size.z, 60);
      dist = Math.max(45, (span * 0.62) / Math.tan(fovRad * 0.5));
    }
    // Slight +0.02 Z offset avoids gimbal lock when looking straight down
    animateCameraTo(new THREE.Vector3(center.x, focusBox.max.y + dist, center.z + 0.02), new THREE.Vector3(center.x, center.y, center.z), 750);
  };

  const restorePrevCamera = () => {
    if (savedCamPose) {
      animateCameraTo(savedCamPose.pos, savedCamPose.target, 650);
      savedCamPose = null;
    } else if (home) {
      home();
    }
  };

  const buildWhiteGlowGroup = (obj, { name, baseOpacity = 0.25, ringColor = 0x4285f4, withBeacon = false } = {}) => {
    const grp = new THREE.Group();
    grp.name = name || '__rta_measure_glow__';
    grp.userData.webSelectionOverlay = true;
    const mat = makeGpsMat(0xffffff, {
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      boostMul: 0.75,
    });
    grp.userData.glowMat = mat;

    if (THREE.BoxHelper) {
      const box = new THREE.BoxHelper(obj, 0xffffff);
      box.material.transparent = true;
      box.material.fog = false;
      box.material.toneMapped = false;
      box.material.opacity = Math.min(1, baseOpacity * 2.2);
      box.material.userData = { ...(box.material.userData || {}), gpsBaseHex: 0xffffff, gpsBoostMul: 1.0 };
      box.material.color.setHex(0xffffff).multiplyScalar(gpsExposureBoost());
      gpsTrackedMats.add(box.material);
      box.userData.webSelectionOverlay = true;
      box.userData.rtaOwnGeo = true;
      grp.userData.boxMat = box.material;
      grp.add(box);
    }

    obj.updateMatrixWorld(true);
    const meshes = [];
    obj.traverse(n => { if (n.isMesh && n.visible && !n.userData?.webSelectionOverlay) meshes.push(n); });
    for (const m of meshes.slice(0, 90)) {
      if (!m.geometry) continue;
      const ov = m.isInstancedMesh
        ? new THREE.InstancedMesh(m.geometry, mat, m.count)
        : new THREE.Mesh(m.geometry, mat);
      if (m.isInstancedMesh && m.instanceMatrix) ov.instanceMatrix.copy(m.instanceMatrix);
      ov.matrixAutoUpdate = false;
      ov.matrix.copy(m.matrixWorld);
      ov.matrixWorld.copy(m.matrixWorld);
      ov.renderOrder = 1000;
      ov.userData.webSelectionOverlay = true;
      grp.add(ov);
    }

    if (withBeacon) {
      const b = new THREE.Box3().setFromObject(obj);
      const c = b.getCenter(new THREE.Vector3());
      const rad = Math.max(2.5, Math.min(9, Math.max(b.max.x - b.min.x, b.max.z - b.min.z) * 0.25));
      const beaconGroup = new THREE.Group();
      beaconGroup.position.set(c.x, b.max.y + 1.4, c.z);

      // Outer crisp white Google GPS pin ring
      const outerGeo = new THREE.CircleGeometry(rad, 36);
      const outerMat = makeGpsMat(0xffffff, { side: THREE.DoubleSide, depthTest: false, depthWrite: false, boostMul: 1.15 });
      const outerDisc = new THREE.Mesh(outerGeo, outerMat);
      outerDisc.rotation.x = -Math.PI / 2;
      outerDisc.renderOrder = 1005;
      outerDisc.userData.webSelectionOverlay = true;
      outerDisc.userData.rtaOwnGeo = true;
      beaconGroup.add(outerDisc);

      // Inner vibrant GPS dot (Google Blue for Start A, GPS Red for Destination B)
      const innerGeo = new THREE.CircleGeometry(rad * 0.64, 36);
      const innerMat = makeGpsMat(ringColor, { side: THREE.DoubleSide, depthTest: false, depthWrite: false, boostMul: 1.1 });
      const innerDisc = new THREE.Mesh(innerGeo, innerMat);
      innerDisc.rotation.x = -Math.PI / 2;
      innerDisc.position.y = 0.05;
      innerDisc.renderOrder = 1006;
      innerDisc.userData.webSelectionOverlay = true;
      innerDisc.userData.rtaOwnGeo = true;
      beaconGroup.add(innerDisc);

      // Soft pulsing white outer halo ring
      const pulseGeo = new THREE.RingGeometry(rad * 1.05, rad * 1.38, 36);
      const pulseMat = makeGpsMat(ringColor, { transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
      const pulseRing = new THREE.Mesh(pulseGeo, pulseMat);
      pulseRing.rotation.x = -Math.PI / 2;
      pulseRing.position.y = -0.02;
      pulseRing.renderOrder = 1004;
      pulseRing.userData.webSelectionOverlay = true;
      pulseRing.userData.rtaOwnGeo = true;
      beaconGroup.add(pulseRing);

      grp.userData.beaconRing = pulseRing;
      grp.add(beaconGroup);
    }
    return grp;
  };

  const clearMeasureVisuals = ({ keepHover = false } = {}) => {
    if (!keepHover && measureHoverGlow) { untrackAndDisposeMeasureGroup(measureHoverGlow); measureHoverGlow = null; measureHoverObj = null; measureHoverAlpha = 0; }
    if (measureStartGlow) { untrackAndDisposeMeasureGroup(measureStartGlow); measureStartGlow = null; }
    if (measureEndGlow) { untrackAndDisposeMeasureGroup(measureEndGlow); measureEndGlow = null; }
    if (measurePathGroup) { untrackAndDisposeMeasureGroup(measurePathGroup); measurePathGroup = null; }
    measurePathMeshes = [];
    measurePathChevrons = [];
    measurePathCurve = null;
    measurePathOrb = null;
    onGradeChange?.();
  };

  const ensureMeasureAnimLoop = () => {
    if (measureAnimRaf) return;
    const tmpPos = new THREE.Vector3();
    const tmpTan = new THREE.Vector3();
    const tick = now => {
      const hasAny = measureActive || measureStartGlow || measureEndGlow || measurePathGroup;
      if (!hasAny) { measureAnimRaf = 0; return; }
      try {
        const tSec = now * 0.001;
        let dirty = false;
        syncGpsColors();

        // Smooth fade-in + gentle shimmer for hovered building white glow
        if (measureHoverGlow?.userData?.glowMat) {
          measureHoverAlpha = Math.min(1, measureHoverAlpha + 0.14);
          const pulse = 0.22 + 0.08 * Math.sin(tSec * 4.2);
          measureHoverGlow.userData.glowMat.opacity = pulse * measureHoverAlpha;
          if (measureHoverGlow.userData.boxMat) measureHoverGlow.userData.boxMat.opacity = Math.min(0.95, 0.78 * measureHoverAlpha);
          dirty = true;
        }

        // Smooth breathing white glow & pulsing GPS beacon for Start (A) & End (B) buildings
        for (const grp of [measureStartGlow, measureEndGlow]) {
          if (!grp?.userData?.glowMat) continue;
          const p = 0.18 + 0.12 * (0.5 + 0.5 * Math.sin(tSec * 2.8));
          grp.userData.glowMat.opacity = p;
          if (grp.userData.boxMat) grp.userData.boxMat.opacity = 0.65 + 0.3 * (0.5 + 0.5 * Math.sin(tSec * 2.8));
          if (grp.userData.beaconRing) {
            const wave = (tSec * 0.85) % 1;
            const s = 1 + 0.45 * wave;
            grp.userData.beaconRing.scale.set(s, s, 1);
            grp.userData.beaconRing.material.opacity = 0.65 * (1 - wave);
          }
          dirty = true;
        }

        // Progressive Google GPS route draw-in (A -> B over 0.9s) + gliding white directional chevrons
        if (measurePathGroup && measurePathMeshes.length) {
          const prog = Math.max(0, Math.min(1, (now - measurePathDrawStart) / 900));
          const eased = 1 - Math.pow(1 - prog, 3);
          for (const pm of measurePathMeshes) {
            const total = pm.userData.totalIndexCount || 0;
            if (total > 0) {
              const count = prog >= 1 ? total : Math.max(6, Math.floor((total * eased) / 3) * 3);
              pm.geometry.setDrawRange(0, Math.min(total, count));
            }
          }
          if (measurePathCurve && measurePathChevrons.length) {
            const count = measurePathChevrons.length;
            const flow = (tSec * 0.22) % 1;
            for (let i = 0; i < count; i++) {
              const ch = measurePathChevrons[i];
              const u = Math.max(0.01, Math.min(0.99, ((i / count) + flow) % 1));
              const vis = u <= eased && u > 0.03 && u < 0.97;
              ch.visible = vis;
              if (vis) {
                measurePathCurve.getPointAt(u, tmpPos);
                measurePathCurve.getTangentAt(u, tmpTan);
                ch.position.set(tmpPos.x, tmpPos.y + 0.22, tmpPos.z);
                ch.rotation.y = Math.atan2(tmpTan.x, tmpTan.z);
              }
            }
          }
          if (measurePathOrb && measurePathCurve) {
            const u = Math.max(0, Math.min(1, prog < 1 ? eased : ((tSec * 0.28) % 1)));
            measurePathCurve.getPointAt(u, tmpPos);
            measurePathOrb.position.set(tmpPos.x, tmpPos.y + 0.26, tmpPos.z);
          }
          dirty = true;
        }

        if (dirty) onGradeChange?.();
      } catch (err) {
        console.warn('Measure animation:', err);
      }
      measureAnimRaf = requestAnimationFrame(tick);
    };
    measureAnimRaf = requestAnimationFrame(tick);
  };

  // --- Street / Layout Navigation Grid + A* Shortest Path ---
  const findShortestStreetPath = (objA, objB) => findShortestStreetRoute(THREE, scene, objA, objB);
  let lastMeasureBlocked = false;

  // Flat ground-hugging ribbon geometry (miter-clamped along XZ, with optional per-vertex safe half-width)
  const buildFlatRibbonGeo = (samples, halfWidthOrArr, yOffset = 0) => {
    const n = samples.length;
    const isArr = Array.isArray(halfWidthOrArr);
    const positions = new Float32Array(n * 2 * 3);
    const indices = new Uint32Array((n - 1) * 6);
    for (let i = 0; i < n; i++) {
      const p = samples[i];
      const hw = isArr ? halfWidthOrArr[i] : halfWidthOrArr;
      let tx = 0, tz = 0;
      if (i === 0) {
        tx = samples[1].x - p.x;
        tz = samples[1].z - p.z;
      } else if (i === n - 1) {
        tx = p.x - samples[n - 2].x;
        tz = p.z - samples[n - 2].z;
      } else {
        let ax = p.x - samples[i - 1].x, az = p.z - samples[i - 1].z;
        let al = Math.hypot(ax, az) || 1;
        ax /= al; az /= al;
        let bx = samples[i + 1].x - p.x, bz = samples[i + 1].z - p.z;
        let bl = Math.hypot(bx, bz) || 1;
        bx /= bl; bz /= bl;
        tx = ax + bx; tz = az + bz;
        if (Math.hypot(tx, tz) < 1e-4) { tx = ax; tz = az; }
      }
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl; tz /= tl;
      const nx = -tz, nz = tx;
      let miter = hw;
      if (i > 0 && i < n - 1) {
        let ax = p.x - samples[i - 1].x, az = p.z - samples[i - 1].z;
        const al = Math.hypot(ax, az) || 1;
        ax /= al; az /= al;
        const anx = -az, anz = ax;
        const dot = Math.max(0.55, nx * anx + nz * anz);
        miter = Math.min(hw * 1.55, hw / dot);
      }
      const y = p.y + yOffset;
      const vi = i * 6;
      positions[vi]     = p.x + nx * miter;
      positions[vi + 1] = y;
      positions[vi + 2] = p.z + nz * miter;
      positions[vi + 3] = p.x - nx * miter;
      positions[vi + 4] = y;
      positions[vi + 5] = p.z - nz * miter;
      if (i < n - 1) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        const ii = i * 6;
        indices[ii]     = a; indices[ii + 1] = b; indices[ii + 2] = c;
        indices[ii + 3] = b; indices[ii + 4] = d; indices[ii + 5] = c;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeBoundingSphere();
    return geo;
  };

  const buildGpsChevronGeo = size => {
    const s = new THREE.Shape();
    // Clean Google Maps directional chevron pointing along +Z (in XZ after rotation.x = -PI/2)
    s.moveTo(0, size * 0.65);
    s.lineTo(size * 0.68, -size * 0.25);
    s.lineTo(size * 0.42, -size * 0.55);
    s.lineTo(0, size * 0.05);
    s.lineTo(-size * 0.42, -size * 0.55);
    s.lineTo(-size * 0.68, -size * 0.25);
    s.closePath();
    const geo = new THREE.ShapeGeometry(s);
    geo.rotateX(Math.PI / 2);
    return geo;
  };

  const renderAnimatedMeasurePath = (routeResOrPts, spanArg = 300, connectorsArg = []) => {
    if (measurePathGroup) { untrackAndDisposeMeasureGroup(measurePathGroup); measurePathGroup = null; }
    measurePathMeshes = [];
    measurePathChevrons = [];
    const res = Array.isArray(routeResOrPts)
      ? { pts: routeResOrPts, span: spanArg, connectors: connectorsArg }
      : (routeResOrPts || {});
    const { pts, span = 300, connectors = [], safeHalfWidths = null, disconnected = false, edgeA = null, edgeB = null } = res;
    if (!pts || pts.length < 2) return;

    const grp = new THREE.Group();
    grp.name = '__rta_measure_path__';
    grp.userData.webSelectionOverlay = true;

    const halfCore = Math.max(1.05, Math.min(2.6, span * 0.0038));
    const halfBorder = halfCore * 1.46;

    // When streets are genuinely blocked or disconnected, NEVER fake a blue GPS ribbon over buildings:
    // render a translucent amber dotted reference indicator instead.
    if (disconnected) {
      const warnOuterMat = makeGpsMat(0xd97706, { transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthTest: false, depthWrite: false, boostMul: 0.9 });
      const warnInnerMat = makeGpsMat(0xfbbf24, { transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false, depthWrite: false, boostMul: 1.0 });
      const dotOutGeo = new THREE.CircleGeometry(halfCore * 0.48, 16);
      const dotInGeo = new THREE.CircleGeometry(halfCore * 0.30, 16);
      const p0 = pts[0], p1 = pts[pts.length - 1];
      const d = p0.distanceTo(p1);
      const steps = Math.max(4, Math.min(36, Math.round(d / Math.max(3.5, halfCore * 2.5))));
      for (let k = 1; k < steps; k++) {
        const p = p0.clone().lerp(p1, k / steps);
        const oMesh = new THREE.Mesh(dotOutGeo, warnOuterMat);
        oMesh.rotation.x = -Math.PI / 2;
        oMesh.position.set(p.x, p.y + 0.2, p.z);
        oMesh.renderOrder = 1002;
        oMesh.userData.webSelectionOverlay = true;
        oMesh.userData.rtaOwnGeo = true;
        grp.add(oMesh);
        const iMesh = new THREE.Mesh(dotInGeo, warnInnerMat);
        iMesh.rotation.x = -Math.PI / 2;
        iMesh.position.set(p.x, p.y + 0.22, p.z);
        iMesh.renderOrder = 1003;
        iMesh.userData.webSelectionOverlay = true;
        iMesh.userData.rtaOwnGeo = true;
        grp.add(iMesh);
      }
      measurePathGroup = grp;
      scene.add(grp);
      ensureMeasureAnimLoop();
      onGradeChange?.();
      return;
    }

    // Deduplicate near-identical points while preserving aligned per-point safeHalfWidths
    const cleanPts = [pts[0].clone()];
    const cleanWidths = [Array.isArray(safeHalfWidths) && safeHalfWidths[0] ? Math.min(halfCore, safeHalfWidths[0]) : halfCore];
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].distanceTo(cleanPts[cleanPts.length - 1]) > 0.15) {
        cleanPts.push(pts[i].clone());
        cleanWidths.push(Array.isArray(safeHalfWidths) && safeHalfWidths[i] ? Math.min(halfCore, safeHalfWidths[i]) : halfCore);
      }
    }
    if (cleanPts.length < 2) return;
    if (cleanPts.length === 2) {
      cleanPts.splice(1, 0, cleanPts[0].clone().lerp(cleanPts[1], 0.5));
      cleanWidths.splice(1, 0, (cleanWidths[0] + cleanWidths[1]) * 0.5);
    }

    // Build an exact straight-segment GPS path with tight intersection corner fillets
    // (avoids Catmull-Rom overshoot/bowing off narrow streets on unequal-length blocks).
    const curve = new THREE.CurvePath();
    let prev = cleanPts[0].clone();
    for (let i = 1; i < cleanPts.length - 1; i++) {
      const cur = cleanPts[i];
      const next = cleanPts[i + 1];
      const dIn = prev.distanceTo(cur);
      const dOut = cur.distanceTo(next);
      const fillet = Math.min(2.8, dIn * 0.35, dOut * 0.35);
      if (fillet > 0.25) {
        const pBefore = cur.clone().lerp(prev, fillet / dIn);
        const pAfter = cur.clone().lerp(next, fillet / dOut);
        if (prev.distanceTo(pBefore) > 0.05) curve.add(new THREE.LineCurve3(prev, pBefore));
        curve.add(new THREE.QuadraticBezierCurve3(pBefore, cur.clone(), pAfter));
        prev = pAfter;
      } else {
        if (prev.distanceTo(cur) > 0.05) curve.add(new THREE.LineCurve3(prev, cur.clone()));
        prev = cur.clone();
      }
    }
    const last = cleanPts[cleanPts.length - 1];
    if (prev.distanceTo(last) > 0.05) curve.add(new THREE.LineCurve3(prev, last.clone()));
    if (!curve.curves.length) curve.add(new THREE.LineCurve3(cleanPts[0], cleanPts[cleanPts.length - 1]));
    measurePathCurve = curve;
    const totalLen = Math.max(1, curve.getLength());
    const segs = Math.max(64, Math.min(360, Math.round(totalLen / 1.4)));
    const sampled = curve.getSpacedPoints(segs);

    // Map each sampled vertex along the street ribbon to its safe lane width so narrow obstacle detours never spill onto curbs/objects
    const coreWidths = sampled.map(sp => {
      let bestW = halfCore, bestD2 = Infinity;
      for (let i = 0; i < cleanPts.length; i++) {
        const dx = sp.x - cleanPts[i].x, dz = sp.z - cleanPts[i].z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) { bestD2 = d2; bestW = cleanWidths[i]; }
      }
      return Math.max(0.55, Math.min(halfCore, bestW));
    });
    const borderWidths = coreWidths.map(w => w * 1.46);

    // 1. Outer deep-blue Google GPS border casing (#1a56db)
    const borderGeo = buildFlatRibbonGeo(sampled, borderWidths, 0.08);
    const borderMat = makeGpsMat(0x1a56db, { side: THREE.DoubleSide, depthTest: false, depthWrite: false, boostMul: 0.95 });
    const borderMesh = new THREE.Mesh(borderGeo, borderMat);
    borderMesh.renderOrder = 1002;
    borderMesh.userData.webSelectionOverlay = true;
    borderMesh.userData.rtaOwnGeo = true;
    borderMesh.userData.totalIndexCount = borderGeo.index.count;
    borderGeo.setDrawRange(0, Math.min(borderGeo.index.count, 12));
    grp.add(borderMesh);

    // 2. Inner vibrant Google Maps GPS blue fill (#4285f4)
    const coreGeo = buildFlatRibbonGeo(sampled, coreWidths, 0.14);
    const coreMat = makeGpsMat(0x4285f4, { side: THREE.DoubleSide, depthTest: false, depthWrite: false, boostMul: 1.05 });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.renderOrder = 1003;
    coreMesh.userData.webSelectionOverlay = true;
    coreMesh.userData.rtaOwnGeo = true;
    coreMesh.userData.totalIndexCount = coreGeo.index.count;
    coreGeo.setDrawRange(0, Math.min(coreGeo.index.count, 12));
    grp.add(coreMesh);

    // 3. Rounded start & end caps matching local street widths
    for (const [endPt, cW, bW] of [
      [sampled[0], coreWidths[0], borderWidths[0]],
      [sampled[sampled.length - 1], coreWidths[coreWidths.length - 1], borderWidths[borderWidths.length - 1]],
    ]) {
      const cb = new THREE.Mesh(new THREE.CircleGeometry(bW, 24), borderMat);
      cb.rotation.x = -Math.PI / 2;
      cb.position.set(endPt.x, endPt.y + 0.08, endPt.z);
      cb.renderOrder = 1002;
      cb.userData.webSelectionOverlay = true;
      cb.userData.rtaOwnGeo = true;
      grp.add(cb);

      const cc = new THREE.Mesh(new THREE.CircleGeometry(cW, 24), coreMat);
      cc.rotation.x = -Math.PI / 2;
      cc.position.set(endPt.x, endPt.y + 0.14, endPt.z);
      cc.renderOrder = 1003;
      cc.userData.webSelectionOverlay = true;
      cc.userData.rtaOwnGeo = true;
      grp.add(cc);
    }

    // 4. Obstacle-free GPS walking dots connecting actual building perimeter walls (A & B) right to street entry/exit
    if (Array.isArray(connectors) && connectors.length) {
      const dotOuterGeo = new THREE.CircleGeometry(halfCore * 0.56, 16);
      const dotInnerGeo = new THREE.CircleGeometry(halfCore * 0.36, 16);
      const dotWhiteMat = makeGpsMat(0xffffff, { side: THREE.DoubleSide, depthTest: false, depthWrite: false, boostMul: 1.15 });
      for (const [p0, p1] of connectors) {
        const d = p0.distanceTo(p1);
        const steps = Math.max(2, Math.min(18, Math.round(d / Math.max(0.9, halfCore * 1.45))));
        for (let k = 0; k <= steps; k++) {
          const p = p0.clone().lerp(p1, k / steps);
          const dOut = new THREE.Mesh(dotOuterGeo, borderMat);
          dOut.rotation.x = -Math.PI / 2;
          dOut.position.set(p.x, p.y + 0.11, p.z);
          dOut.renderOrder = 1002;
          dOut.userData.webSelectionOverlay = true;
          dOut.userData.rtaOwnGeo = true;
          grp.add(dOut);

          const dIn = new THREE.Mesh(dotInnerGeo, dotWhiteMat);
          dIn.rotation.x = -Math.PI / 2;
          dIn.position.set(p.x, p.y + 0.16, p.z);
          dIn.renderOrder = 1004;
          dIn.userData.webSelectionOverlay = true;
          dIn.userData.rtaOwnGeo = true;
          grp.add(dIn);
        }
      }
    }
    if (edgeB) {
      const destRingOut = new THREE.Mesh(new THREE.CircleGeometry(halfCore * 0.85, 20), makeGpsMat(0xef4444, { side: THREE.DoubleSide, depthTest: false, depthWrite: false, boostMul: 1.1 }));
      destRingOut.rotation.x = -Math.PI / 2;
      destRingOut.position.set(edgeB.x, edgeB.y + 0.13, edgeB.z);
      destRingOut.renderOrder = 1004;
      destRingOut.userData.webSelectionOverlay = true;
      destRingOut.userData.rtaOwnGeo = true;
      grp.add(destRingOut);
      const destRingIn = new THREE.Mesh(new THREE.CircleGeometry(halfCore * 0.45, 18), makeGpsMat(0xffffff, { side: THREE.DoubleSide, depthTest: false, depthWrite: false, boostMul: 1.2 }));
      destRingIn.rotation.x = -Math.PI / 2;
      destRingIn.position.set(edgeB.x, edgeB.y + 0.18, edgeB.z);
      destRingIn.renderOrder = 1005;
      destRingIn.userData.webSelectionOverlay = true;
      destRingIn.userData.rtaOwnGeo = true;
      grp.add(destRingIn);
    }

    // 5. Animated white Google GPS directional chevrons (> > >) gliding along the route from A -> B
    const chevronCount = Math.max(4, Math.min(14, Math.round(totalLen / Math.max(16, halfCore * 10))));
    const chevronGeo = buildGpsChevronGeo(Math.min(halfCore * 0.9, coreWidths[0] * 0.92));
    const chevronMat = makeGpsMat(0xffffff, { side: THREE.DoubleSide, depthTest: false, depthWrite: false, boostMul: 1.2 });
    const chevrons = [];
    for (let i = 0; i < chevronCount; i++) {
      const ch = new THREE.Mesh(chevronGeo, chevronMat);
      ch.visible = false;
      ch.renderOrder = 1005;
      ch.userData.webSelectionOverlay = true;
      ch.userData.rtaOwnGeo = true;
      grp.add(ch);
      chevrons.push(ch);
    }

    // 6. Crisp glowing white navigation bead gliding at the leading edge
    const orbGeo = new THREE.CircleGeometry(halfCore * 1.05, 24);
    const orbMat = makeGpsMat(0xffffff, { side: THREE.DoubleSide, depthTest: false, depthWrite: false, boostMul: 1.25 });
    const orb = new THREE.Mesh(orbGeo, orbMat);
    orb.rotation.x = -Math.PI / 2;
    orb.position.set(sampled[0].x, sampled[0].y + 0.26, sampled[0].z);
    orb.renderOrder = 1006;
    orb.userData.webSelectionOverlay = true;
    orb.userData.rtaOwnGeo = true;
    grp.add(orb);

    measurePathMeshes = [borderMesh, coreMesh];
    measurePathChevrons = chevrons;
    measurePathOrb = orb;
    measurePathGroup = grp;
    measurePathDrawStart = performance.now();
    scene.add(grp);
    ensureMeasureAnimLoop();
    onGradeChange?.();
  };

  const escGps = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const formatGpsDist = d => (d >= 1000 ? `${(d / 1000).toFixed(2)} km` : `${Math.round(d)} m`);
  const formatGpsEta = sec => {
    const s = Math.max(10, Math.round(sec));
    if (s < 60) return `${s}s`;
    const mins = Math.round(s / 60);
    if (mins < 60) return `${mins} min`;
    const h = Math.floor(mins / 60), m = mins % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  };
  // Real-world WGS84 geo-reference (from exported map coordinates or manually entered origin)
  const GEO_KEY = 'rta.gpsOrigin';
  const loadGeoRef = () => {
    if (geoRef && Number.isFinite(Number(geoRef.originLat)) && Number.isFinite(Number(geoRef.originLng))) {
      return { originLat: Number(geoRef.originLat), originLng: Number(geoRef.originLng), northDeg: Number(geoRef.northDeg) || 0, source: geoRef.source || 'scene' };
    }
    try {
      const saved = JSON.parse(localStorage.getItem(GEO_KEY) || 'null');
      if (saved && Number.isFinite(Number(saved.originLat)) && Number.isFinite(Number(saved.originLng))) {
        return { originLat: Number(saved.originLat), originLng: Number(saved.originLng), northDeg: Number(saved.northDeg) || 0, source: 'manual' };
      }
    } catch { /* ignore */ }
    return null;
  };
  let activeGeoRef = loadGeoRef();

  const worldToLatLng = (x, z) => {
    if (!activeGeoRef) return null;
    const rad = (activeGeoRef.northDeg || 0) * Math.PI / 180;
    const eastM = x * Math.cos(rad) + (-z) * Math.sin(rad);
    const northM = -x * Math.sin(rad) + (-z) * Math.cos(rad);
    const cosLat = Math.max(0.01, Math.abs(Math.cos(activeGeoRef.originLat * Math.PI / 180)));
    return {
      lat: activeGeoRef.originLat + northM / 111320,
      lng: activeGeoRef.originLng + eastM / (111320 * cosLat),
    };
  };
  const getObjLatLng = obj => {
    if (!obj || !activeGeoRef) return null;
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return null;
    const c = box.getCenter(new THREE.Vector3());
    return worldToLatLng(c.x, c.z);
  };
  const fmtCoord = ll => (ll ? `${ll.lat.toFixed(6)}, ${ll.lng.toFixed(6)}` : '');
  const buildUberUrl = (fromLL, toLL, fromName, toName) => {
    const u = new URL('https://m.uber.com/ul/');
    u.searchParams.set('action', 'setPickup');
    u.searchParams.set('pickup[latitude]', fromLL.lat.toFixed(6));
    u.searchParams.set('pickup[longitude]', fromLL.lng.toFixed(6));
    u.searchParams.set('pickup[nickname]', fromName);
    u.searchParams.set('dropoff[latitude]', toLL.lat.toFixed(6));
    u.searchParams.set('dropoff[longitude]', toLL.lng.toFixed(6));
    u.searchParams.set('dropoff[nickname]', toName);
    return u.toString();
  };
  const buildGmapsUrl = (fromLL, toLL) =>
    `https://www.google.com/maps/dir/?api=1&origin=${fromLL.lat.toFixed(6)},${fromLL.lng.toFixed(6)}&destination=${toLL.lat.toFixed(6)},${toLL.lng.toFixed(6)}&travelmode=driving`;
  const buildWazeUrl = toLL =>
    `https://waze.com/ul?ll=${toLL.lat.toFixed(6)},${toLL.lng.toFixed(6)}&navigate=yes`;

  const syncCoordReadouts = () => {
    const llA = getObjLatLng(measureStartObj);
    const llB = getObjLatLng(measureEndObj);
    if (mACoords) { mACoords.hidden = !llA; mACoords.textContent = llA ? fmtCoord(llA) : ''; }
    if (mBCoords) { mBCoords.hidden = !llB; mBCoords.textContent = llB ? fmtCoord(llB) : ''; }
    if (rideGeoRow && rideGeoStatus && rideGeoToggle) {
      const hasGeo = !!activeGeoRef;
      rideGeoRow.classList.toggle('missing', !hasGeo);
      rideGeoStatus.textContent = hasGeo
        ? `${activeGeoRef.originLat.toFixed(4)}, ${activeGeoRef.originLng.toFixed(4)}${activeGeoRef.northDeg ? ' · ' + activeGeoRef.northDeg + '°' : ''}`
        : 'No GPS origin set';
      rideGeoToggle.textContent = hasGeo ? 'Edit' : 'Set origin';
    }
    if (rideOriginLat && activeGeoRef && !rideOriginLat.matches(':focus')) rideOriginLat.value = activeGeoRef.originLat.toFixed(6);
    if (rideOriginLng && activeGeoRef && !rideOriginLng.matches(':focus')) rideOriginLng.value = activeGeoRef.originLng.toFixed(6);
    if (rideOriginNorth && activeGeoRef && !rideOriginNorth.matches(':focus')) rideOriginNorth.value = String(activeGeoRef.northDeg || 0);
  };

  if (rideGeoToggle && rideGeoForm) {
    rideGeoToggle.onclick = e => { e.stopPropagation(); rideGeoForm.hidden = !rideGeoForm.hidden; syncCoordReadouts(); };
  }
  if (rideGeoForm) {
    rideGeoForm.onsubmit = e => {
      e.preventDefault();
      const lat = Number(rideOriginLat?.value), lng = Number(rideOriginLng?.value), northDeg = Number(rideOriginNorth?.value) || 0;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) return;
      activeGeoRef = { originLat: lat, originLng: lng, northDeg, source: 'manual' };
      try { localStorage.setItem(GEO_KEY, JSON.stringify(activeGeoRef)); } catch { /* ignore */ }
      rideGeoForm.hidden = true;
      syncCoordReadouts();
      renderRideProviders();
    };
  }

  const syncRideExpanded = open => {
    mBookBtn?.setAttribute('aria-expanded', String(open));
    hudBookBtn?.setAttribute('aria-expanded', String(open));
  };

  const renderRideProviders = () => {
    if (!rideList || !rideRouteSummary) return;
    syncCoordReadouts();
    if (rideConfirm) { rideConfirm.hidden = true; rideConfirm.textContent = ''; }
    if (!lastGpsRoute) {
      rideRouteSummary.innerHTML = 'Select <b>From</b> and <b>To</b> points first.';
      rideList.replaceChildren();
      if (rideMapsLinks) rideMapsLinks.hidden = true;
      return;
    }
    const { fromName, toName, distStr } = lastGpsRoute;
    const fromLL = getObjLatLng(measureStartObj);
    const toLL = getObjLatLng(measureEndObj);
    const hasCoords = !!(fromLL && toLL);
    rideRouteSummary.innerHTML = `<b>${escGps(fromName)}</b> → <b>${escGps(toName)}</b> · ${escGps(distStr)}`;
    if (rideMapsLinks) {
      rideMapsLinks.hidden = !hasCoords;
      if (hasCoords) {
        if (rideGmapsLink) rideGmapsLink.href = buildGmapsUrl(fromLL, toLL);
        if (rideWazeLink) rideWazeLink.href = buildWazeUrl(toLL);
      }
    }

    const coordSummary = hasCoords
      ? `From: ${fromName} (${fmtCoord(fromLL)})\nTo: ${toName} (${fmtCoord(toLL)})\nDistance: ${distStr}`
      : `From: ${fromName}\nTo: ${toName}\nDistance: ${distStr}`;

    const showHandoff = (name, webUrl, note) => {
      if (!rideConfirm) return;
      rideConfirm.hidden = false;
      rideConfirm.innerHTML = `<div><b>${escGps(name)}</b> — ${escGps(note)}</div>${hasCoords ? `<code>${escGps(fmtCoord(fromLL))} → ${escGps(fmtCoord(toLL))}</code>` : ''}<div class="ride-confirm-actions"><button type="button" class="primary" data-ride-copy>Copy GPS coords</button><a href="${webUrl}" target="_blank" rel="noopener noreferrer">Open ${escGps(name)}</a></div>`;
      const copyBtn = rideConfirm.querySelector('[data-ride-copy]');
      if (copyBtn) copyBtn.onclick = () => {
        navigator.clipboard?.writeText?.(coordSummary).catch(() => {});
        copyBtn.textContent = 'Copied!';
      };
    };

    const items = [];
    // Uber: official universal deep link (no API key required, no comparative fares shown)
    if (hasCoords) {
      const a = document.createElement('a');
      a.className = 'ride-item';
      a.href = buildUberUrl(fromLL, toLL, fromName, toName);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.innerHTML = `<span class="ride-logo uber">Ub</span><span class="ride-meta"><strong>Uber</strong><span>Pre-filled pickup &amp; drop-off</span></span><span class="ride-price"><strong>Open ↗</strong><span>Deep link</span></span>`;
      items.push(a);
    } else {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ride-item';
      b.innerHTML = `<span class="ride-logo uber">Ub</span><span class="ride-meta"><strong>Uber</strong><span>Set GPS origin for deep link</span></span><span class="ride-price"><strong>Set origin</strong><span>Needs lat/lng</span></span>`;
      b.onclick = () => { if (rideGeoForm) rideGeoForm.hidden = false; rideOriginLat?.focus(); };
      items.push(b);
    }

    // inDrive & DiDi: no public international booking deep-link API — provide copyable GPS coords + web launch
    const handoffs = [
      { id: 'indrive', name: 'inDrive', code: 'in', url: 'https://indrive.com/', desc: 'Paste GPS pins in app', note: 'inDrive has no public booking deep link. Copy the exact GPS coordinates below and paste them in the app.' },
      { id: 'didi', name: 'DiDi', code: 'Di', url: 'https://web.didiglobal.com/', desc: 'Paste GPS pins in app', note: 'DiDi has no public international booking deep link. Copy the exact GPS coordinates below and paste them in the app.' },
    ];
    for (const p of handoffs) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ride-item';
      b.innerHTML = `<span class="ride-logo ${p.id}">${p.code}</span><span class="ride-meta"><strong>${escGps(p.name)}</strong><span>${escGps(p.desc)}</span></span><span class="ride-price"><strong>${hasCoords ? 'Coords' : 'Set origin'}</strong><span>Copy + open</span></span>`;
      b.onclick = () => showHandoff(p.name, p.url, p.note);
      items.push(b);
    }
    rideList.replaceChildren(...items);
  };

  const setRideOpen = (open, anchorEl = null) => {
    if (!ridePopover) return;
    const show = !!open;
    ridePopover.hidden = !show;
    syncRideExpanded(show);
    if (!show) return;
    renderRideProviders();
    ridePopover.style.left = '50%';
    ridePopover.style.bottom = '80px';
    ridePopover.style.transform = 'translateX(-50%)';
    if (anchorEl && anchorEl === mBookBtn && window.innerWidth > 650) {
      const r = anchorEl.getBoundingClientRect();
      const left = Math.min(window.innerWidth - 332, Math.max(12, r.right + 12));
      const bottom = Math.min(window.innerHeight - 360, Math.max(18, window.innerHeight - r.bottom));
      ridePopover.style.left = `${left}px`;
      ridePopover.style.bottom = `${bottom}px`;
      ridePopover.style.transform = 'none';
    }
  };

  if (mBookBtn) mBookBtn.onclick = e => { e.stopPropagation(); setRideOpen(ridePopover?.hidden !== false, mBookBtn); };
  if (hudBookBtn) hudBookBtn.onclick = e => { e.stopPropagation(); setRideOpen(ridePopover?.hidden !== false, hudBookBtn); };
  if (rideClose) rideClose.onclick = () => setRideOpen(false);
  document.addEventListener('pointerdown', e => {
    if (ridePopover && !ridePopover.hidden && !e.target.closest?.('#ridePopover,#ceBookRideBtn,#gpsBookRideBtn')) setRideOpen(false);
  }, true);
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && ridePopover && !ridePopover.hidden) setRideOpen(false);
  });

  const updateGpsCardUI = () => {
    const hasA = !!measureStartObj, hasB = !!measureEndObj;
    if (mAEl) {
      mAEl.textContent = hasA ? getObjDisplayName(measureStartObj) : 'Click start point…';
      mAEl.classList.toggle('placeholder', !hasA);
    }
    if (mBEl) {
      mBEl.textContent = hasB ? getObjDisplayName(measureEndObj) : 'Click destination…';
      mBEl.classList.toggle('placeholder', !hasB);
    }
    if (mFromRow) mFromRow.classList.toggle('active-from', measureActive && (!hasA || hasB));
    if (mToRow) mToRow.classList.toggle('active-to', measureActive && hasA && !hasB);
    if (mSwapBtn) mSwapBtn.disabled = !(hasA && hasB);
    syncCoordReadouts();
  };

  const updateMeasureStatus = () => {
    updateGpsCardUI();
    if (!mStatusEl) return;
    if (!measureActive) {
      mStatusEl.innerHTML = 'GPS paused. Click <b>Top view</b> to resume picking <b>From</b> and <b>To</b>.';
    } else if (!measureStartObj) {
      mStatusEl.innerHTML = 'Top view active. Click the <b>first building</b> to set <b>From</b>.';
    } else if (!measureEndObj) {
      mStatusEl.innerHTML = `<b>From:</b> ${escGps(getObjDisplayName(measureStartObj))}. Now click the <b>destination</b> for <b>To</b>.`;
    } else if (lastMeasureBlocked) {
      mStatusEl.innerHTML = 'No clear unblocked street route reaches that destination. Pick another building.';
    } else {
      mStatusEl.innerHTML = 'Route ready. Click another building to start a new <b>From</b> → <b>To</b> route.';
    }
  };

  const applyGpsRouteResult = res => {
    lastMeasureBlocked = !!res.disconnected;
    renderAnimatedMeasurePath(res);
    const fromName = getObjDisplayName(measureStartObj);
    const toName = getObjDisplayName(measureEndObj);
    const distStr = res.disconnected ? 'Blocked' : formatGpsDist(res.dist);
    const carTime = res.disconnected ? '—' : formatGpsEta(res.dist / 8.33);
    const cycleTime = res.disconnected ? '—' : formatGpsEta(res.dist / 4.17);
    const walkTime = res.disconnected ? '—' : formatGpsEta(res.dist / 1.33);
    const dLabel = res.disconnected ? 'Blocked' : distStr;

    lastGpsRoute = res.disconnected ? null : { fromName, toName, dist: res.dist, distStr };

    if (mResultBox) mResultBox.hidden = false;
    if (mDistEl) mDistEl.textContent = distStr;
    if (mDirectEl) mDirectEl.textContent = `Direct: ${formatGpsDist(res.directDist)}`;
    if (mMetaEl) mMetaEl.textContent = res.disconnected ? `Route: ${res.mode}` : `Route: ${res.mode}`;
    if (mCarTime) mCarTime.textContent = carTime;
    if (mCarDist) mCarDist.textContent = res.disconnected ? 'Car' : `Car · ${dLabel}`;
    if (mCycleTime) mCycleTime.textContent = cycleTime;
    if (mCycleDist) mCycleDist.textContent = res.disconnected ? 'Cycle' : `Cycle · ${dLabel}`;
    if (mWalkTime) mWalkTime.textContent = walkTime;
    if (mWalkDist) mWalkDist.textContent = res.disconnected ? 'Walk' : `Walk · ${dLabel}`;
    if (mBookBtn) mBookBtn.disabled = !!res.disconnected;

    if (gpsHud) gpsHud.hidden = !!res.disconnected;
    if (hudCarTime) hudCarTime.textContent = carTime;
    if (hudCarDist) hudCarDist.textContent = `Car · ${dLabel}`;
    if (hudCycleTime) hudCycleTime.textContent = cycleTime;
    if (hudCycleDist) hudCycleDist.textContent = `Cycle · ${dLabel}`;
    if (hudWalkTime) hudWalkTime.textContent = walkTime;
    if (hudWalkDist) hudWalkDist.textContent = `Walk · ${dLabel}`;
    if (ridePopover && !ridePopover.hidden) renderRideProviders();
    updateMeasureStatus();
  };

  const resetGpsRoute = () => {
    measureStartObj = null;
    measureEndObj = null;
    lastMeasureBlocked = false;
    lastGpsRoute = null;
    clearMeasureVisuals();
    setRideOpen(false);
    if (mResultBox) mResultBox.hidden = true;
    if (gpsHud) gpsHud.hidden = true;
    updateMeasureStatus();
  };

  const setMeasureActive = (on, { flyTop = true, clear = false } = {}) => {
    measureActive = !!on;
    if (mToggleBtn) {
      mToggleBtn.textContent = measureActive ? '✕ Exit GPS' : 'Start GPS (Top View)';
      mToggleBtn.style.background = measureActive ? 'rgba(52,245,197,.18)' : '';
    }
    if (measureActive) {
      // Turn off Edit Material if it was active so pointer events never conflict
      if (editMatActive && editMatChk) { editMatChk.checked = false; editMatChk.onchange(); }
      cachedStreetGrid = null; // refresh street graph in case patches finished loading
      if (flyTop) flyCameraToTopView();
      ensureMeasureAnimLoop();
    } else if (clear) {
      resetGpsRoute();
    }
    updateMeasureStatus();
  };

  // Opening GPS inside Wizard jumps directly to Top View; leaving to another tab pauses picking without wiping the route
  onMeasureTabChange = nextPane => {
    if (nextPane === 'measure') {
      setMeasureActive(true, { flyTop: true });
    } else {
      setRideOpen(false);
      if (measureActive) setMeasureActive(false, { clear: false });
    }
  };

  if (mToggleBtn) mToggleBtn.onclick = () => setMeasureActive(!measureActive, { flyTop: true, clear: true });
  if (mClearBtn) mClearBtn.onclick = () => resetGpsRoute();
  if (mTopViewBtn) mTopViewBtn.onclick = () => { setMeasureActive(true, { flyTop: true }); };
  if (mRestoreCamBtn) mRestoreCamBtn.onclick = () => {
    setMeasureActive(false, { clear: true });
    restorePrevCamera();
  };
  if (mSwapBtn) mSwapBtn.onclick = () => {
    if (!measureStartObj || !measureEndObj) return;
    const prevA = measureStartObj, prevB = measureEndObj;
    clearMeasureVisuals();
    measureStartObj = prevB;
    measureEndObj = prevA;
    measureStartGlow = buildWhiteGlowGroup(measureStartObj, { name: '__rta_measure_start__', baseOpacity: 0.28, ringColor: 0x4285f4, withBeacon: true });
    measureEndGlow = buildWhiteGlowGroup(measureEndObj, { name: '__rta_measure_end__', baseOpacity: 0.28, ringColor: 0xef4444, withBeacon: true });
    scene.add(measureStartGlow);
    scene.add(measureEndGlow);
    applyGpsRouteResult(findShortestStreetPath(measureStartObj, measureEndObj));
  };

  // GPS Hover (smooth white glow on hovered building) & Click (1st click = From, 2nd/last click = To)
  const isUiTarget = el => !!el?.closest?.('#clientEditorPanel, #gpsRouteHud, #ridePopover, #lightQuickBar, #lightingPanel, #levelsDock, nav, aside, dialog, button');
  let mHoverRaf = 0, mPendingEvt = null;
  window.addEventListener('pointermove', e => {
    if (!measureActive || measureDownPos) return;
    if (isUiTarget(e.target)) {
      if (measureHoverGlow) { untrackAndDisposeMeasureGroup(measureHoverGlow); measureHoverGlow = null; measureHoverObj = null; measureHoverAlpha = 0; onGradeChange?.(); }
      return;
    }
    mPendingEvt = e;
    if (mHoverRaf) return;
    mHoverRaf = requestAnimationFrame(() => {
      mHoverRaf = 0;
      const ev = mPendingEvt; mPendingEvt = null;
      if (!ev || !measureActive || measureDownPos) return;
      const hit = raycastSceneAt(ev.clientX, ev.clientY);
      const bldg = hit ? isBuildingNode(hit.object) : null;
      if (!bldg || bldg === measureStartObj || bldg === measureEndObj) {
        if (measureHoverGlow) { untrackAndDisposeMeasureGroup(measureHoverGlow); measureHoverGlow = null; measureHoverObj = null; measureHoverAlpha = 0; onGradeChange?.(); }
        return;
      }
      if (bldg !== measureHoverObj) {
        if (measureHoverGlow) untrackAndDisposeMeasureGroup(measureHoverGlow);
        measureHoverObj = bldg;
        measureHoverAlpha = 0.05;
        measureHoverGlow = buildWhiteGlowGroup(bldg, { name: '__rta_measure_hover__', baseOpacity: 0.05 });
        scene.add(measureHoverGlow);
        ensureMeasureAnimLoop();
      }
    });
  }, true);

  window.addEventListener('pointerdown', e => {
    if (!measureActive || e.button !== 0) return;
    if (isUiTarget(e.target)) return;
    measureDownPos = [e.clientX, e.clientY];
  }, true);

  window.addEventListener('pointerup', e => {
    if (!measureActive || !measureDownPos || e.button !== 0) return;
    const dx = e.clientX - measureDownPos[0], dy = e.clientY - measureDownPos[1];
    measureDownPos = null;
    if (Math.hypot(dx, dy) > 8) return;
    if (isUiTarget(e.target)) return;

    const hit = raycastSceneAt(e.clientX, e.clientY);
    const bldg = hit ? isBuildingNode(hit.object) : null;
    if (!bldg) return;
    e.stopImmediatePropagation?.();
    e.preventDefault?.();

    if (measureHoverGlow) { untrackAndDisposeMeasureGroup(measureHoverGlow); measureHoverGlow = null; measureHoverObj = null; measureHoverAlpha = 0; }

    if (!measureStartObj || (measureStartObj && measureEndObj)) {
      // First click sets From (blue beacon)
      clearMeasureVisuals();
      setRideOpen(false);
      lastMeasureBlocked = false;
      lastGpsRoute = null;
      measureStartObj = bldg;
      measureEndObj = null;
      measureStartGlow = buildWhiteGlowGroup(bldg, { name: '__rta_measure_start__', baseOpacity: 0.28, ringColor: 0x4285f4, withBeacon: true });
      scene.add(measureStartGlow);
      if (mResultBox) mResultBox.hidden = true;
      if (gpsHud) gpsHud.hidden = true;
      ensureMeasureAnimLoop();
      updateMeasureStatus();
    } else if (bldg !== measureStartObj) {
      // Second/last click sets To (red beacon) and computes shortest street path
      measureEndObj = bldg;
      measureEndGlow = buildWhiteGlowGroup(bldg, { name: '__rta_measure_end__', baseOpacity: 0.28, ringColor: 0xef4444, withBeacon: true });
      scene.add(measureEndGlow);
      applyGpsRouteResult(findShortestStreetPath(measureStartObj, measureEndObj));
    }
  }, true);

  // --- Camera ---
  const camFov = $('ceCamFov'), camFovVal = $('ceCamFovVal'), camReset = $('ceCamReset');
  if (camFov && camera) {
    camFov.value = Math.round(camera.fov);
    camFovVal.textContent = Math.round(camera.fov) + '°';
    camFov.oninput = () => {
      camera.fov = Number(camFov.value);
      camera.updateProjectionMatrix();
      camFovVal.textContent = Math.round(camera.fov) + '°';
      onGradeChange?.();
    };
  }
  if (camReset && home) camReset.onclick = () => { home(); onGradeChange?.(); };

  // --- Walk material changer (the HTML's walk simulation): look at an object that has materials to
  // choose (the exported materials linked to it, the unlinked ones, its material packages) and the
  // M prompt shows; M (or a click on the prompt) pauses the walk, the camera flies to the object and
  // the left panel slides in: its material slots (a click on a part of the object chooses its slot),
  // the materials, Undo / Restore slot / Restore all; Apply or Cancel at the bottom; then the camera
  // flies back and the walk goes on. Nothing is saved: the page keeps the change until it reloads.
  const walkMaterials = (() => {
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let walk = null, built = false, prompt = null, panel = null, bar = null;
    let aimAt = 0, aimRoot = null, aimHit = null, targets = null, targetsAt = 0;
    let editMode = false, pointerPos = null, hoverLift = null, hoverGlow = null, ignoreRoot = null;
    const choiceCache = new WeakMap();
    const ray = new THREE.Raycaster();
    const center = new THREE.Vector2(0, 0);
    const S = { open: false, busy: false, root: null, info: null, slots: [], slot: null, undo: [], start: null, cam: null, anim: 0, pulse: null, down: null };
    const css = `
.rta-wm-prompt{position:fixed;left:50%;bottom:calc(12% + 52px);z-index:26;transform:translate(-50%,10px);opacity:0;pointer-events:none;transition:opacity .22s ease,transform .22s ease;display:flex;gap:8px;align-items:center;padding:7px 12px;border-radius:999px;border:1px solid rgba(52,245,197,.35);background:rgba(10,16,24,.78);backdrop-filter:blur(8px);color:#e2e8f0;font:13px/1.2 system-ui,sans-serif;cursor:pointer;white-space:nowrap}
.rta-wm-prompt.show{opacity:1;transform:translate(-50%,0);pointer-events:auto}
.rta-wm-prompt kbd,.rta-wm-bar kbd{display:inline-block;min-width:20px;padding:2px 6px;border-radius:6px;background:#34f5c5;color:#05201a;font:700 12px/1.2 system-ui,sans-serif;text-align:center}
.rta-wm-prompt small{color:#94a3b8;font-size:12px;max-width:240px;overflow:hidden;text-overflow:ellipsis}
.rta-wm-panel{position:fixed;left:16px;top:auto;bottom:76px;height:min(62vh,540px);width:min(330px,calc(100vw - 32px));z-index:40;display:flex;flex-direction:column;border-radius:16px;border:1px solid rgba(148,163,184,.22);background:rgba(10,16,24,.86);backdrop-filter:blur(12px);color:#e2e8f0;font:13px/1.35 system-ui,sans-serif;box-shadow:0 18px 50px rgba(0,0,0,.45);transform:translateX(calc(-100% - 24px));opacity:0;transition:transform .38s cubic-bezier(.2,.8,.2,1),opacity .3s ease;overflow:hidden}
.rta-wm-panel.open{transform:none;opacity:1}
.rta-wm-head{display:flex;align-items:flex-start;gap:10px;padding:14px 14px 10px}
.rta-wm-head h3{margin:0;font-size:15px;font-weight:650;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rta-wm-head p{margin:2px 0 0;color:#94a3b8;font-size:12px}
.rta-wm-x{border:0;background:rgba(148,163,184,.14);color:#e2e8f0;width:28px;height:28px;border-radius:8px;font-size:16px;cursor:pointer;transition:background .15s}
.rta-wm-x:hover{background:rgba(148,163,184,.28)}
.rta-wm-sec{padding:0 14px;color:#94a3b8;font-size:11px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;margin:6px 0 6px}
.rta-wm-slots{display:flex;flex-direction:column;gap:4px;padding:0 10px 8px;max-height:34%;overflow:auto}
.rta-wm-slot{display:flex;align-items:center;gap:9px;padding:6px 8px;border-radius:10px;border:1px solid transparent;background:rgba(148,163,184,.08);color:inherit;font:inherit;text-align:left;cursor:pointer;transition:background .15s,border-color .15s,transform .15s}
.rta-wm-slot:hover{background:rgba(148,163,184,.16)}
.rta-wm-slot.on{border-color:#34f5c5;background:rgba(52,245,197,.12)}
.rta-wm-slot .rta-wm-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rta-wm-slot i{width:7px;height:7px;border-radius:50%;background:#f59e0b;flex:none;opacity:0;transition:opacity .2s}
.rta-wm-slot.changed i{opacity:1}
.rta-wm-sw{width:26px;height:26px;border-radius:7px;flex:none;background:#475569 center/cover;box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}
.rta-wm-tip{padding:0 14px 8px;color:#64748b;font-size:11.5px}
.rta-wm-mats{flex:1;overflow:auto;padding:0 10px 10px}
.rta-wm-cat{margin:4px 4px 6px;color:#cbd5e1;font-size:12px;font-weight:600}
.rta-wm-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin-bottom:10px}
.rta-wm-mat{min-width:0;margin:0;display:flex;flex-direction:column;gap:4px;padding:5px;border-radius:10px;border:1px solid transparent;background:rgba(148,163,184,.07);color:#cbd5e1;font:11px/1.2 system-ui,sans-serif;cursor:pointer;transition:background .15s,border-color .15s,transform .15s;animation:rtaWmIn .3s ease both}
.rta-wm-mat:hover{background:rgba(148,163,184,.18);transform:translateY(-1px)}
.rta-wm-mat.on{border-color:#34f5c5;background:rgba(52,245,197,.12)}
.rta-wm-mat .rta-wm-sw{width:100%;height:auto;aspect-ratio:1;display:block}
.rta-wm-mat .rta-wm-name{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center}
.rta-wm-empty{padding:10px 6px;color:#94a3b8;font-size:12px}
.rta-wm-foot{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;padding:10px;border-top:1px solid rgba(148,163,184,.16)}
.rta-wm-foot button,.rta-wm-bar button{border:1px solid rgba(148,163,184,.25);background:rgba(148,163,184,.1);color:#e2e8f0;border-radius:9px;padding:7px 6px;font:12px/1.2 system-ui,sans-serif;cursor:pointer;transition:background .15s,opacity .15s}
.rta-wm-foot button:hover:not(:disabled),.rta-wm-bar button:hover{background:rgba(148,163,184,.22)}
.rta-wm-foot button:disabled{opacity:.4;cursor:default}
.rta-wm-bar{position:fixed;left:50%;bottom:22px;z-index:41;display:flex;align-items:center;gap:10px;padding:8px 10px 8px 16px;border-radius:14px;border:1px solid rgba(148,163,184,.22);background:rgba(10,16,24,.88);backdrop-filter:blur(10px);color:#e2e8f0;font:13px/1.2 system-ui,sans-serif;box-shadow:0 12px 34px rgba(0,0,0,.4);transform:translate(-50%,calc(100% + 40px));opacity:0;transition:transform .34s cubic-bezier(.2,.8,.2,1),opacity .25s ease}
.rta-wm-bar.show{transform:translate(-50%,0);opacity:1}
.rta-wm-bar button{padding:8px 16px;font-size:13px}
.rta-wm-bar .rta-wm-apply{background:#34f5c5;border-color:#34f5c5;color:#05201a;font-weight:650}
.rta-wm-bar .rta-wm-apply:hover{background:#5ff8d4}
body.rta-wm-open .rta-int-hud{display:none}
@keyframes rtaWmIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.rta-wm-prompt,.rta-wm-panel,.rta-wm-bar,.rta-wm-mat{transition:none;animation:none}}`;
    const build = () => {
      if (built) return;
      built = true;
      const st = document.createElement('style');
      st.textContent = css;
      document.head.append(st);
      prompt = document.createElement('button');
      prompt.type = 'button';
      prompt.className = 'rta-wm-prompt';
      prompt.onclick = () => { if (aimRoot) openFor(aimRoot, aimHit); };
      panel = document.createElement('aside');
      panel.className = 'rta-wm-panel';
      panel.id = 'walkMatPanel';
      panel.hidden = true;
      panel.innerHTML = `<div class="rta-wm-head"><div style="flex:1;min-width:0"><h3 data-wm-title></h3><p data-wm-sub></p></div><button type="button" class="rta-wm-x" data-wm-close title="Close (Esc)" aria-label="Close">×</button></div>
<div class="rta-wm-sec">Material slots</div><div class="rta-wm-slots" data-wm-slots></div><div class="rta-wm-tip">Click a part of the object to choose its slot.</div>
<div class="rta-wm-sec">Materials</div><div class="rta-wm-mats" data-wm-mats></div>
<div class="rta-wm-foot"><button type="button" data-wm-undo title="Undo (Ctrl+Z)">↶ Undo</button><button type="button" data-wm-slot-reset title="Put this slot's original material back">Restore slot</button><button type="button" data-wm-all-reset title="Put every slot's original material back">Restore all</button></div>`;
      bar = document.createElement('div');
      bar.className = 'rta-wm-bar';
      bar.hidden = true;
      bar.innerHTML = `<span data-wm-count></span><button type="button" data-wm-cancel>Cancel</button><button type="button" class="rta-wm-apply" data-wm-apply>Apply</button>`;
      document.body.append(prompt, panel, bar);
      panel.querySelector('[data-wm-close]').onclick = () => close(false);
      panel.querySelector('[data-wm-undo]').onclick = undo;
      panel.querySelector('[data-wm-slot-reset]').onclick = () => { if (S.slot && changedFromBase(S.slot)) step([S.slot], s => restoreSlot(s)); };
      panel.querySelector('[data-wm-all-reset]').onclick = () => { const list = S.slots.filter(changedFromBase); if (list.length) step(list, s => restoreSlot(s)); };
      bar.querySelector('[data-wm-cancel]').onclick = () => close(false);
      bar.querySelector('[data-wm-apply]').onclick = () => close(true);
    };

    // what the object offers: its packages and the exported materials linked to it or to nothing
    const infoOf = root => {
      const ro = findRoadObject(root);
      if (!ro) return null;
      const roles = [ro.scene_role, ro.role, ro.kind, ro.type, ro.building, ro.object_group, ro.properties?.type, ro.properties?.object_type, ro.properties?.kind, ro.properties?.category].map(v => String(v || '').toLowerCase());
      if (roles.some(role => role === 'building' || role.includes('building')) || ro.is_building === true || ro.building === true || root.userData?.rta_building === true) return null;
      return {
        objectId: ro.object_id || ro.id || '',
        copyId: ro.copy_id || '',
        name: String(ro.properties?.name || ro.name || root.name || 'Object').trim() || 'Object',
      };
    };
    const choicesOf = root => {
      if (choiceCache.has(root)) return choiceCache.get(root);
      const info = infoOf(root);
      let groups = [];
      if (info) {
        const pkgs = info.objectId ? (packagesByObject.get(info.objectId) || []) : [];
        if (pkgs.length) groups.push({ category: 'Packages', items: pkgs.map(p => ({ pick: 'p:' + p.id, name: p.name || 'Package', color: p.mat?.color ? '#' + p.mat.color.getHexString() : '#64748b', pkg: p.id })) });
        for (const c of filterMaterialsForObject(getExportedPreset().categories, info)) {
          groups.push({ category: c.category || 'Materials', items: c.variants.map(v => ({ pick: 'v:' + (v.id || `${c.category}::${v.name}`), name: v.name || 'Material', color: v.color || '#64748b', thumb: v.thumbnail || '', variant: v })) });
        }
      }
      const out = { info, groups, count: groups.reduce((n, g) => n + g.items.length, 0) };
      choiceCache.set(root, out);
      return out;
    };
    const rootOf = mesh => {
      if (!mesh || !findRoadObject(mesh)) return null;
      const root = findLogicalObject(mesh);
      for (let p = mesh; p; p = p.parent) if (p.userData?.rta_foliage) return null;
      return infoOf(root) ? root : null;
    };
    const aimTargets = () => {
      const now = performance.now();
      if (targets && now - targetsAt < 2000) return targets;
      const pkgRoot = scene.getObjectByName('__rta_material_packages__');
      targets = [];
      scene.traverseVisible(o => {
        if (!o.isMesh || o.userData?.webSelectionOverlay || o.userData?.rta_runtime || o.name === 'WeatherRain') return;
        if (pkgRoot && (o === pkgRoot || pkgRoot.contains(o))) return;
        targets.push(o);
      });
      targetsAt = now;
      return targets;
    };
    const showPrompt = root => {
      if (root === aimRoot && (!root || prompt.classList.contains('show'))) return;
      aimRoot = root;
      if (!root) { prompt.classList.remove('show'); return; }
      const c = choicesOf(root);
      prompt.innerHTML = `<kbd>M</kbd><span>Change material</span><small>${esc(c.info.name)}</small>`;
      prompt.classList.add('show');
    };

    // ---- the slots of this one copy (the meshes under it grouped by their original material)
    const slotsOf = (root, info) => {
      const map = new Map();
      root.traverse(n => {
        if (!n.isMesh || n.userData?.webSelectionOverlay || n.userData?.rta_runtime) return;
        const arr = Array.isArray(n.material) ? n.material : [n.material];
        arr.forEach((m, i) => {
          if (!m) return;
          const base = baseMeshes.get(m) || m;
          let s = map.get(base.uuid);
          if (!s) {
            s = { key: `walk::${root.uuid}::${base.uuid}`, baseMat: base, m, objectId: info.objectId, label: (base.name || '').trim() || `Material ${map.size + 1}`, refs: [] };
            map.set(base.uuid, s);
          }
          s.refs.push({ mesh: n, slotIdx: i, isArray: Array.isArray(n.material), originalMat: base });
        });
      });
      return [...map.values()];
    };
    const matOf = ref => ref.isArray ? ref.mesh.material[ref.slotIdx] : ref.mesh.material;
    const setMat = (ref, mat) => { if (ref.isArray) ref.mesh.material[ref.slotIdx] = mat; else ref.mesh.material = mat; };
    const changedFromBase = s => s.refs.some(r => matOf(r) !== s.baseMat);
    const snap = s => ({
      slot: s,
      pkg: activePackageChoice.get(s.key) || '',
      mats: s.refs.map(matOf),
      uvs: s.refs.map(r => {
        const geo = r.mesh.geometry, uv = geo?.getAttribute?.('uv');
        return uv && origUVs.has(geo) ? new Float32Array(uv.array) : null;
      }),
    });
    const putBack = rec => {
      const s = rec.slot;
      s.refs.forEach((r, i) => {
        setMat(r, rec.mats[i]);
        const geo = r.mesh.geometry, uv = geo?.getAttribute?.('uv');
        const arr = rec.uvs[i] || (uv && origUVs.get(geo));
        if (uv && arr && arr.length === uv.array.length) { uv.array.set(arr); uv.needsUpdate = true; }
      });
      s.m = rec.mats[0];
      activePackageChoice.set(s.key, rec.pkg);
    };
    // the slot's original material (and its UVs, if a package moved them)
    const restoreSlot = s => {
      for (const r of s.refs) {
        setMat(r, s.baseMat);
        const geo = r.mesh.geometry, uv = geo?.getAttribute?.('uv'), arr = geo && origUVs.get(geo);
        if (uv && arr && arr.length === uv.array.length) { uv.array.set(arr); uv.needsUpdate = true; }
      }
      s.m = s.baseMat;
      activePackageChoice.set(s.key, '');
    };
    // a mesh without UVs cannot show a picture: box-projected UVs from its points (1 unit = 2 m, the
    // object's own scale), the side each point faces choosing the plane; materials without a map
    // never read them, so the original look is the same
    const ensureUV = mesh => {
      const g = mesh.geometry;
      if (!g || g.getAttribute?.('uv') || !g.getAttribute?.('position')) return;
      const pos = g.getAttribute('position');
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      const nor = g.getAttribute('normal'), sc = mesh.getWorldScale(new THREE.Vector3()), uv = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) * sc.x / 2, y = pos.getY(i) * sc.y / 2, z = pos.getZ(i) * sc.z / 2;
        const ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i)), az = Math.abs(nor.getZ(i));
        if (ay >= ax && ay >= az) { uv[i * 2] = x; uv[i * 2 + 1] = z; }
        else if (ax >= az) { uv[i * 2] = z; uv[i * 2 + 1] = y; }
        else { uv[i * 2] = x; uv[i * 2 + 1] = y; }
      }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    };
    const pickMaterial = (s, item) => {
      if (item.pkg) {
        if (packagesByObject.get(s.objectId)?.find(p => p.id === item.pkg)?.mat?.map) for (const r of s.refs) ensureUV(r.mesh);
        applyPackageToEntry(s, item.pkg);
        if (s.m && s.m !== s.baseMat) s.m.userData.rtaWalkPick = item.pick;
        return;
      }
      restoreSlot(s);
      const mat = buildPresetThreeMat(item.variant);
      mat.userData.rtaWalkPick = item.pick;
      if (item.thumb) mat.userData.rtaWalkThumb = item.thumb;
      if (mat.map || mat.normalMap || mat.roughnessMap) for (const r of s.refs) ensureUV(r.mesh);
      baseMeshes.set(mat, s.baseMat);
      for (const r of s.refs) setMat(r, mat);
      s.m = mat;
    };
    // one undo step: what the slots were before
    const step = (list, fn) => {
      S.undo.push(list.map(snap));
      for (const s of list) fn(s);
      changed();
    };
    function undo() {
      const recs = S.undo.pop();
      if (!recs) return;
      recs.forEach(putBack);
      changed();
    }
    const dirty = () => S.start && S.start.some(rec => rec.slot.refs.some((r, i) => matOf(r) !== rec.mats[i]));
    const changed = () => {
      onGradeChange?.();
      renderSlots();
      renderMats();
      const d = dirty();
      const n = S.start ? S.start.filter(rec => rec.slot.refs.some((r, i) => matOf(r) !== rec.mats[i])).length : 0;
      bar.querySelector('[data-wm-count]').textContent = n === 1 ? '1 slot changed' : `${n} slots changed`;
      if (d) { bar.hidden = false; requestAnimationFrame(() => bar.classList.add('show')); }
      else bar.classList.remove('show');
    };

    // ---- drawing the panel
    const swatchOf = mat => {
      if (mat?.userData?.rtaWalkThumb) return `background:#475569 url("${esc(mat.userData.rtaWalkThumb)}") center/cover`;
      const img = mat?.map?.image;
      const col = mat?.color ? '#' + mat.color.getHexString() : '#475569';
      if (img && img.width && img.height && (img instanceof HTMLImageElement || img instanceof HTMLCanvasElement || (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap))) {
        try {
          const cv = document.createElement('canvas');
          cv.width = cv.height = 40;
          cv.getContext('2d').drawImage(img, 0, 0, 40, 40);
          return `background-color:${col};background-image:url(${cv.toDataURL('image/jpeg', 0.8)})`;
        } catch {}
      }
      return `background:${col}`;
    };
    const swatchCache = new WeakMap();
    const swatch = mat => {
      if (!mat) return 'background:#475569';
      if (swatchCache.has(mat)) return swatchCache.get(mat);
      const sw = swatchOf(mat);
      if (!mat.map || mat.userData?.rtaWalkThumb || mat.map.image?.width) swatchCache.set(mat, sw);
      return sw;
    };
    const renderSlots = () => {
      const box = panel.querySelector('[data-wm-slots]');
      box.replaceChildren();
      S.slots.forEach((s, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rta-wm-slot' + (s === S.slot ? ' on' : '') + (changedFromBase(s) ? ' changed' : '');
        b.innerHTML = `<span class="rta-wm-sw" style='${swatch(s.m)}'></span><span class="rta-wm-name">${esc(s.label)}</span><i title="Changed"></i>`;
        b.title = `Slot ${i + 1}: ${s.label}`;
        b.onclick = () => chooseSlot(s);
        box.append(b);
      });
      panel.querySelector('[data-wm-undo]').disabled = !S.undo.length;
      panel.querySelector('[data-wm-slot-reset]').disabled = !(S.slot && changedFromBase(S.slot));
      panel.querySelector('[data-wm-all-reset]').disabled = !S.slots.some(changedFromBase);
    };
    const renderMats = () => {
      const box = panel.querySelector('[data-wm-mats]');
      const keep = box.scrollTop;
      box.replaceChildren();
      const c = choicesOf(S.root);
      if (!c.count) {
        box.innerHTML = '<div class="rta-wm-empty">No materials for this object.</div>';
        return;
      }
      const cur = S.slot?.m?.userData?.rtaWalkPick || '';
      for (const g of c.groups) {
        const h = document.createElement('div');
        h.className = 'rta-wm-cat';
        h.textContent = g.category;
        const grid = document.createElement('div');
        grid.className = 'rta-wm-grid';
        g.items.forEach((it, i) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'rta-wm-mat' + (it.pick === cur && S.slot?.m !== S.slot?.baseMat ? ' on' : '');
          b.style.animationDelay = Math.min(i, 12) * 18 + 'ms';
          b.title = it.name;
          const sw = it.thumb ? `background:${esc(it.color)} url("${esc(it.thumb)}") center/cover` : `background:${esc(it.color)}`;
          b.innerHTML = `<span class="rta-wm-sw" style='${sw}'></span><span class="rta-wm-name">${esc(it.name)}</span>`;
          b.onclick = () => { if (S.slot && !(S.slot.m?.userData?.rtaWalkPick === it.pick && S.slot.m !== S.slot.baseMat)) step([S.slot], s => pickMaterial(s, it)); };
          grid.append(b);
        });
        box.append(h, grid);
      }
      box.scrollTop = keep;
    };
    // a short glow on the chosen slot's surfaces
    const pulse = s => {
      if (S.pulse) { disposeHighlightGroup(S.pulse.grp); S.pulse = null; }
      if (!s || !S.root) return;
      let grp;
      try { grp = buildBlueHighlight(S.root, s, { name: '__rta_walk_mat_pulse__', colorHex: 0x34f5c5, opacity: 0.4, withBox: false }); } catch { return; }
      scene.add(grp);
      const mat = grp.children[0]?.material;
      const p = { grp, t0: performance.now() };
      S.pulse = p;
      const tick = now => {
        if (S.pulse !== p) return;
        const t = Math.min(1, (now - p.t0) / 900);
        if (mat) mat.opacity = 0.4 * (1 - t) * (1 - t);
        onGradeChange?.();
        if (t < 1) requestAnimationFrame(tick);
        else { disposeHighlightGroup(grp); S.pulse = null; onGradeChange?.(); }
      };
      requestAnimationFrame(tick);
    };
    const chooseSlot = s => {
      S.slot = s;
      renderSlots();
      renderMats();
      pulse(s);
    };

    // ---- the camera: to the object (the panel's side left free) and back
    const fly = (pos, quat, ms) => new Promise(resolve => {
      cancelAnimationFrame(S.anim);
      const p0 = camera.position.clone(), q0 = camera.quaternion.clone(), t0 = performance.now();
      const reduce = matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
      const f = now => {
        const t = reduce ? 1 : Math.min(1, (now - t0) / ms);
        const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        camera.position.lerpVectors(p0, pos, e);
        camera.quaternion.slerpQuaternions(q0, quat, e);
        camera.updateMatrixWorld();
        onGradeChange?.();
        if (t < 1) S.anim = requestAnimationFrame(f);
        else resolve();
      };
      S.anim = requestAnimationFrame(f);
    });
    const focusPose = (root, hit) => {
      const box = new THREE.Box3().setFromObject(root);
      const c = box.isEmpty() ? (hit?.point?.clone() || camera.position.clone()) : box.getCenter(new THREE.Vector3());
      const radius = box.isEmpty() ? 0.6 : Math.max(0.3, box.getSize(new THREE.Vector3()).length() * 0.5);
      const dir = camera.position.clone().sub(c);
      if (dir.lengthSq() < 1e-6) dir.set(0, 0.4, 1);
      dir.normalize();
      dir.y = Math.max(dir.y, 0.22);
      dir.normalize();
      const fov = THREE.MathUtils.degToRad(camera.fov || 50);
      let dist = Math.min(Math.max(radius / Math.tan(fov * 0.5) * 1.1, 0.7), 40);
      // stay this side of walls and ceilings between the object and the place the camera goes
      const meshes = aimTargets().filter(m => { for (let p = m; p; p = p.parent) if (p === root) return false; return true; });
      ray.set(c, dir);
      ray.far = dist + 0.3;
      const block = ray.intersectObjects(meshes, false)[0];
      if (block) dist = Math.max(Math.min(radius * 1.05, dist), block.distance - 0.25);
      const pos = c.clone().addScaledVector(dir, dist);
      // look a little left of the object so it stands in the part of the view the panel leaves free
      const look = new THREE.Object3D();
      look.position.copy(pos);
      look.lookAt(c);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(look.quaternion);
      const panelShare = Math.min(0.35, (panel.getBoundingClientRect().width + 32) / Math.max(1, innerWidth));
      const half = dist * Math.tan(fov * 0.5) * (camera.aspect || 1.6);
      const aim = c.clone().addScaledVector(right, -half * panelShare);
      const cam = camera.clone();
      cam.position.copy(pos);
      cam.lookAt(aim);
      return { pos, quat: cam.quaternion.clone() };
    };

    async function openFor(root, hit) {
      if (S.open || S.busy || !walk?.on || !root) return;
      const c = choicesOf(root);
      if (!c.count) return;
      build();
      S.busy = true;
      S.open = true;
      walk.pause?.();
      if (editMode && controls) controls.enabled = false;
      document.body.classList.add('rta-wm-open');
      showPrompt(null);
      S.root = root;
      S.info = c.info;
      S.slots = slotsOf(root, c.info);
      const hitSlot = hit ? S.slots.find(s => s.refs.some(r => r.mesh === hit.object && (!r.isArray || r.slotIdx === (hit.face?.materialIndex ?? 0)))) : null;
      S.slot = hitSlot || S.slots[0] || null;
      S.undo = [];
      S.start = S.slots.map(snap);
      S.cam = editMode ? null : { pos: camera.position.clone(), quat: camera.quaternion.clone(), target: controls?.target?.clone?.() || null };
      panel.querySelector('[data-wm-title]').textContent = c.info.name;
      panel.querySelector('[data-wm-sub]').textContent = S.slots.length === 1 ? '1 material slot' : `${S.slots.length} material slots`;
      renderSlots();
      renderMats();
      bar.classList.remove('show');
      bar.hidden = true;
      panel.hidden = false;
      requestAnimationFrame(() => panel.classList.add('open'));
      if (!editMode) { const pose = focusPose(root, hit); await fly(pose.pos, pose.quat, 650); }
      S.busy = false;
      if (S.open) pulse(S.slot);
    }
    async function close(apply) {
      if (!S.open || S.busy) return;
      S.busy = true;
      if (!apply && S.start) S.start.forEach(putBack);
      if (S.pulse) { disposeHighlightGroup(S.pulse.grp); S.pulse = null; }
      panel.classList.remove('open');
      bar.classList.remove('show');
      onGradeChange?.();
      const saved = S.cam;
      if (saved && walk?.on) {
        await fly(saved.pos, saved.quat, 520);
        if (saved.target && controls?.target) controls.target.copy(saved.target);
      }
      setTimeout(() => { if (!S.open) { panel.hidden = true; bar.hidden = true; } }, 400);
      S.open = false;
      S.busy = false;
      S.root = null; S.slots = []; S.slot = null; S.undo = []; S.start = null; S.cam = null;
      document.body.classList.remove('rta-wm-open');
      aimAt = 0;
      if (editMode) { clearHover(); }
      else if (walk?.on) walk.resume?.();
    }

    const setLift = (root, on) => {
      if (!root) return;
      if (on) {
        if (hoverLift?.root === root) return;
        const parent = root.parent;
        hoverLift = { root, position: root.position.clone() };
        if (parent) {
          root.updateMatrixWorld(true);
          const world = root.getWorldPosition(new THREE.Vector3()); world.y += 0.09;
          root.position.copy(parent.worldToLocal(world));
        } else root.position.y += 0.09;
        root.updateMatrixWorld(true);
        try { hoverGlow = buildBlueHighlight(root, null, { name: '__rta_material_hover__', colorHex: 0x34f5c5, opacity: 0.22, withBox: true }); scene.add(hoverGlow); } catch {}
        onGradeChange?.();
      } else if (hoverLift?.root === root) clearHover();
    };
    function clearHover() {
      if (hoverLift?.root) { hoverLift.root.position.copy(hoverLift.position); hoverLift.root.updateMatrixWorld(true); }
      hoverLift = null;
      if (hoverGlow) { disposeHighlightGroup(hoverGlow); hoverGlow = null; }
      aimRoot = null; aimHit = null;
      onGradeChange?.();
    }
    const setHover = (root, hit) => {
      if (root === aimRoot) { aimHit = hit || aimHit; return; }
      clearHover();
      if (!root) return;
      aimRoot = root; aimHit = hit || null;
      setLift(root, true);
    };

    // While in material edit mode the pointer selects an object; in the editor panel it selects a slot.
    const onPointerMove = e => {
      if (!editMode || !walk?.on || e.target !== renderer?.domElement) return;
      pointerPos = [e.clientX, e.clientY];
    };
    const onDown = e => {
      if (e.button !== 0 || e.target !== renderer?.domElement) return;
      if (!editMode && !S.open) return;
      S.down = [e.clientX, e.clientY];
      if (editMode && !S.open) { e.preventDefault(); e.stopImmediatePropagation(); }
    };
    const onUp = e => {
      if (!S.down || e.button !== 0) return;
      const [x, y] = S.down; S.down = null;
      if (e.target !== renderer?.domElement || Math.hypot(e.clientX - x, e.clientY - y) > 6) return;
      e.stopImmediatePropagation();
      const hit = raycastSceneAt(e.clientX, e.clientY);
      if (editMode && !S.open) {
        const root = hit ? rootOf(hit.object) : null;
        if (root && root !== ignoreRoot && choicesOf(root).count) openFor(root, hit);
        return;
      }
      if (!S.open) return;
      if (!hit) return;
      const idx = hit.face?.materialIndex ?? 0;
      const slot = S.slots.find(sl => sl.refs.some(r => r.mesh === hit.object && (!r.isArray || r.slotIdx === idx)));
      if (slot) chooseSlot(slot);
    };
    addEventListener('pointermove', onPointerMove, true);
    addEventListener('pointerleave', () => { if (editMode && !S.open) { pointerPos = null; clearHover(); } }, true);
    addEventListener('pointerdown', onDown, true);
    addEventListener('pointerup', onUp, true);
    addEventListener('keydown', e => {
      if (e.target?.closest?.('input,textarea,select,[contenteditable]')) return;
      if (S.open && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); ignoreRoot = aimRoot || S.root; close(false); return; }
      if (editMode && e.key === 'Escape' && !S.open) { e.preventDefault(); e.stopImmediatePropagation(); ignoreRoot = aimRoot; clearHover(); return; }
      if (!S.open) return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); undo(); }
      else if (e.key === 'Enter' && dirty()) { e.preventDefault(); e.stopImmediatePropagation(); close(true); }
    }, true);

    return {
      attach(w) { walk = w; },
      get open() { return S.open; },
      // Called every frame: material edit mode uses the free pointer; normal play has no material UI.
      update(walking) {
        if (!walking) {
          if (S.open && !S.busy) close(false);
          if (aimRoot) showPrompt(null);
          return;
        }
        if (editMode) {
          if (S.open || !pointerPos || walk?.paused !== true) return;
          const now = performance.now();
          if (now - aimAt < 80) return;
          aimAt = now;
          if (!packagesByObject.size && scene.getObjectByName('__rta_material_packages__')) collectPackages();
          const rect = renderer?.domElement?.getBoundingClientRect();
          if (!rect?.width || !rect?.height) { clearHover(); return; }
          const mouse = new THREE.Vector2((pointerPos[0] - rect.left) / rect.width * 2 - 1, -(pointerPos[1] - rect.top) / rect.height * 2 + 1);
          ray.setFromCamera(mouse, camera); ray.far = 10000;
          const hit = ray.intersectObjects(aimTargets(), false)[0];
          const root = hit ? rootOf(hit.object) : null;
          if (ignoreRoot && root !== ignoreRoot) ignoreRoot = null;
          setHover(root && root !== ignoreRoot && choicesOf(root).count ? root : null, hit);
          return;
        }
        if (S.open || walk?.paused) return;
        const now = performance.now();
        if (now - aimAt < 120) return;
        aimAt = now;
        build();
        if (!packagesByObject.size && scene.getObjectByName('__rta_material_packages__')) collectPackages();
        ray.setFromCamera(center, camera);
        ray.far = 6;
        const hit = ray.intersectObjects(aimTargets(), false)[0];
        const root = hit ? rootOf(hit.object) : null;
        aimHit = root ? hit : null;
        showPrompt(null);
      },
      enterMode() {
        if (!walk?.on || editMode) return false;
        build(); editMode = true; pointerPos = null; ignoreRoot = null;
        walk.pause?.(); if (controls) controls.enabled = false;
        showPrompt(null); document.body.classList.add('rta-wm-edit-mode');
        return true;
      },
      async exitMode() {
        if (!editMode) return false;
        if (S.open) await close(false);
        editMode = false; pointerPos = null; ignoreRoot = null; clearHover();
        document.body.classList.remove('rta-wm-edit-mode');
        if (controls) controls.enabled = false;
        if (walk?.on) walk.resume?.();
        return true;
      },
      get editMode() { return editMode; },
      key(e) {
        if (editMode || e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !aimRoot || S.open) return false;
        openFor(aimRoot, aimHit);
        return true;
      },
      close: () => close(false),
    };
  })();

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    showTab: setWizardView,
    refreshMaterials: () => { collectMaterials(); syncMatUI(); },
    walkMaterials,
  };
}
