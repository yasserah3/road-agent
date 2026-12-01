// Pure geometry & UV editing operations for the Object Editor (Edit Mode & UV Tab).
// Works directly on Three.js BufferGeometry without DOM dependencies.

function ensureNonIndexed(geometry) {
  return geometry.index ? geometry.toNonIndexed() : geometry.clone();
}

export function extractTopology(geometry, eps = 1e-4) {
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const idxAttr = geometry.index;
  const count = pos ? pos.count : 0;
  const vertMap = new Map();
  const vertices = []; // { id, x, y, z, indices: number[], faces: number[] }
  const cornerToVert = new Int32Array(count).fill(-1);

  const keyOf = (x, y, z) =>
    `${Math.round(x / eps)}_${Math.round(y / eps)}_${Math.round(z / eps)}`;

  const registerCorner = c => {
    if (cornerToVert[c] !== -1) return cornerToVert[c];
    const x = pos.getX(c), y = pos.getY(c), z = pos.getZ(c);
    const k = keyOf(x, y, z);
    let v = vertMap.get(k);
    if (!v) {
      v = { id: vertices.length, x, y, z, indices: [], faces: [] };
      vertMap.set(k, v);
      vertices.push(v);
    }
    v.indices.push(c);
    cornerToVert[c] = v.id;
    return v.id;
  };

  if (!idxAttr) {
    for (let i = 0; i < count; i++) registerCorner(i);
  }

  const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(count / 3);
  const faces = []; // { id, corners, verts, edges, normal, center, polyId }
  const edgeMap = new Map();
  const edges = []; // { id, v0, v1, faces: number[], corners: Array<[c0, c1]>, isInternal: boolean }

  const getEdge = (va, vb, c0, c1, faceId) => {
    const a = Math.min(va, vb), b = Math.max(va, vb);
    const k = `${a}_${b}`;
    let e = edgeMap.get(k);
    if (!e) {
      e = { id: edges.length, v0: a, v1: b, faces: [], corners: [], isInternal: false };
      edgeMap.set(k, e);
      edges.push(e);
    }
    if (!e.faces.includes(faceId)) e.faces.push(faceId);
    e.corners.push([c0, c1]);
    return e.id;
  };

  for (let f = 0; f < triCount; f++) {
    const c0 = idxAttr ? idxAttr.getX(f * 3) : f * 3;
    const c1 = idxAttr ? idxAttr.getX(f * 3 + 1) : f * 3 + 1;
    const c2 = idxAttr ? idxAttr.getX(f * 3 + 2) : f * 3 + 2;
    const v0 = registerCorner(c0), v1 = registerCorner(c1), v2 = registerCorner(c2);
    const e0 = getEdge(v0, v1, c0, c1, f);
    const e1 = getEdge(v1, v2, c1, c2, f);
    const e2 = getEdge(v2, v0, c2, c0, f);

    const ax = pos.getX(c0), ay = pos.getY(c0), az = pos.getZ(c0);
    const bx = pos.getX(c1), by = pos.getY(c1), bz = pos.getZ(c1);
    const cx = pos.getX(c2), cy = pos.getY(c2), cz = pos.getZ(c2);
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nLen = Math.hypot(nx, ny, nz);
    if (nLen > 1e-12) { nx /= nLen; ny /= nLen; nz /= nLen; }

    for (const vid of [v0, v1, v2]) {
      const vf = vertices[vid].faces;
      if (vf[vf.length - 1] !== f) vf.push(f);
    }

    faces.push({
      id: f,
      corners: [c0, c1, c2],
      verts: [v0, v1, v2],
      edges: [e0, e1, e2],
      normal: [nx, ny, nz],
      center: [(ax + bx + cx) / 3, (ay + by + cy) / 3, (az + bz + cz) / 3],
      polyId: f,
    });
  }

  // Group connected coplanar triangles into real polygon faces (quads / n-gons)
  // and mark shared coplanar interior edges as internal triangulation diagonals.
  const COPLANAR_ADJ_DOT = 0.9985;
  const COPLANAR_SEED_DOT = 0.998;
  const facePoly = new Int32Array(faces.length).fill(-1);
  const polys = [];
  for (let f = 0; f < faces.length; f++) {
    if (facePoly[f] !== -1) continue;
    const pid = polys.length;
    const seedN = faces[f].normal;
    const seedLen = Math.hypot(seedN[0], seedN[1], seedN[2]);
    const pFaces = [f];
    facePoly[f] = pid;
    if (seedLen > 0.5) {
      const stack = [f];
      while (stack.length) {
        const cur = stack.pop();
        const curN = faces[cur].normal;
        for (const eid of faces[cur].edges) {
          const e = edges[eid];
          if (e.faces.length !== 2) continue;
          const nxt = e.faces[0] === cur ? e.faces[1] : e.faces[0];
          if (facePoly[nxt] !== -1) continue;
          const nxtN = faces[nxt].normal;
          const dotAdj = curN[0] * nxtN[0] + curN[1] * nxtN[1] + curN[2] * nxtN[2];
          const dotSeed = seedN[0] * nxtN[0] + seedN[1] * nxtN[1] + seedN[2] * nxtN[2];
          if (dotAdj >= COPLANAR_ADJ_DOT && dotSeed >= COPLANAR_SEED_DOT) {
            facePoly[nxt] = pid;
            pFaces.push(nxt);
            stack.push(nxt);
          }
        }
      }
    }
    for (const pf of pFaces) faces[pf].polyId = pid;
    polys.push({ id: pid, faces: pFaces, boundaryEdges: [], verts: [], normal: seedN });
  }

  for (const e of edges) {
    e.isInternal = e.faces.length === 2 && faces[e.faces[0]].polyId === faces[e.faces[1]].polyId;
    if (!e.isInternal) {
      for (const fid of e.faces) {
        const poly = polys[faces[fid].polyId];
        if (poly && !poly.boundaryEdges.includes(e.id)) poly.boundaryEdges.push(e.id);
      }
    }
  }
  for (const poly of polys) {
    const vSet = new Set();
    for (const fid of poly.faces) for (const vid of faces[fid].verts) vSet.add(vid);
    poly.verts = [...vSet];
  }

  const uvCount = uv ? uv.count : 0;
  return { vertices, edges, faces, polys, cornerToVert, hasUV: uvCount === count };
}

function copyCornerAttributes(src, dst, cornerIndices) {
  for (const name of Object.keys(src.attributes)) {
    const attr = src.attributes[name];
    const itemSize = attr.itemSize;
    const Arr = attr.array.constructor;
    const out = new Arr(cornerIndices.length * itemSize);
    for (let i = 0; i < cornerIndices.length; i++) {
      const c = cornerIndices[i];
      for (let k = 0; k < itemSize; k++) out[i * itemSize + k] = attr.array[c * itemSize + k];
    }
    dst.setAttribute(name, new attr.constructor(out, itemSize, attr.normalized));
  }
}

export function rebuildGeometryFromTriangles(THREE, srcGeometry, triCornerLists) {
  const g = new THREE.BufferGeometry();
  const flat = [];
  for (const tri of triCornerLists) flat.push(tri[0], tri[1], tri[2]);
  copyCornerAttributes(srcGeometry, g, flat);
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export function moveVertices(geometry, vertexIds, delta) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const pos = g.attributes.position;
  const [dx, dy, dz] = delta;
  for (const vid of vertexIds) {
    const v = topo.vertices[vid];
    if (!v) continue;
    for (const c of v.indices) pos.setXYZ(c, pos.getX(c) + dx, pos.getY(c) + dy, pos.getZ(c) + dz);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export function mergeVertices(geometry, vertexIds) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const pos = g.attributes.position;
  const valid = [...new Set(vertexIds)].filter(id => topo.vertices[id]);
  if (valid.length < 2) return g;
  let cx = 0, cy = 0, cz = 0;
  for (const id of valid) {
    cx += topo.vertices[id].x; cy += topo.vertices[id].y; cz += topo.vertices[id].z;
  }
  cx /= valid.length; cy /= valid.length; cz /= valid.length;
  for (const id of valid) {
    for (const c of topo.vertices[id].indices) pos.setXYZ(c, cx, cy, cz);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export function snapVertices(geometry, vertexIds, step = 0.25) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const pos = g.attributes.position;
  const s = Math.max(0.01, Number(step) || 0.25);
  for (const id of vertexIds) {
    const v = topo.vertices[id];
    if (!v) continue;
    const nx = Math.round(v.x / s) * s, ny = Math.round(v.y / s) * s, nz = Math.round(v.z / s) * s;
    for (const c of v.indices) pos.setXYZ(c, nx, ny, nz);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export function deleteVertices(THREE, geometry, vertexIds) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const del = new Set(vertexIds);
  const kept = topo.faces.filter(f => !f.verts.some(v => del.has(v))).map(f => f.corners);
  return rebuildGeometryFromTriangles(THREE, g, kept);
}

export function deleteEdges(THREE, geometry, edgeIds) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const del = new Set(edgeIds);
  const kept = topo.faces.filter(f => !f.edges.some(e => del.has(e))).map(f => f.corners);
  return rebuildGeometryFromTriangles(THREE, g, kept);
}

export function deleteFaces(THREE, geometry, faceIds) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const del = new Set(faceIds);
  const kept = topo.faces.filter(f => !del.has(f.id)).map(f => f.corners);
  return rebuildGeometryFromTriangles(THREE, g, kept);
}

export function flipFaceNormals(THREE, geometry, faceIds) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const flipSet = new Set(faceIds);
  const tris = topo.faces.map(f => flipSet.has(f.id) ? [f.corners[0], f.corners[2], f.corners[1]] : f.corners);
  return rebuildGeometryFromTriangles(THREE, g, tris);
}

export function subdivideFaces(THREE, geometry, faceIds) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const subSet = new Set(faceIds);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  const newPos = [], newUV = [];
  const pushTri = (a, b, c) => {
    for (const p of [a, b, c]) {
      newPos.push(p.x, p.y, p.z);
      if (uv) newUV.push(p.u, p.v);
    }
  };
  const pt = c => ({
    x: pos.getX(c), y: pos.getY(c), z: pos.getZ(c),
    u: uv ? uv.getX(c) : 0, v: uv ? uv.getY(c) : 0,
  });
  const mid = (a, b) => ({
    x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5, z: (a.z + b.z) * 0.5,
    u: (a.u + b.u) * 0.5, v: (a.v + b.v) * 0.5,
  });
  for (const f of topo.faces) {
    const p0 = pt(f.corners[0]), p1 = pt(f.corners[1]), p2 = pt(f.corners[2]);
    if (!subSet.has(f.id)) { pushTri(p0, p1, p2); continue; }
    const m01 = mid(p0, p1), m12 = mid(p1, p2), m20 = mid(p2, p0);
    pushTri(p0, m01, m20);
    pushTri(m01, p1, m12);
    pushTri(m20, m12, p2);
    pushTri(m01, m12, m20);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(newPos, 3));
  if (uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(newUV, 2));
  out.computeVertexNormals();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

export function insetFaces(THREE, geometry, faceIds, amount = 0.2) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const insetSet = new Set(faceIds);
  const t = Math.max(0.05, Math.min(0.85, Number(amount) || 0.2));
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  const newPos = [], newUV = [];
  const pushTri = (a, b, c) => {
    for (const p of [a, b, c]) {
      newPos.push(p.x, p.y, p.z);
      if (uv) newUV.push(p.u, p.v);
    }
  };
  const pt = c => ({
    x: pos.getX(c), y: pos.getY(c), z: pos.getZ(c),
    u: uv ? uv.getX(c) : 0, v: uv ? uv.getY(c) : 0,
  });
  const lerpPt = (a, b, k) => ({
    x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k,
    u: a.u + (b.u - a.u) * k, v: a.v + (b.v - a.v) * k,
  });

  // Compute shared centroid per coplanar polygon group inside insetSet
  const regionCtr = new Map();
  const visited = new Set();
  for (const fid of insetSet) {
    if (visited.has(fid) || !topo.faces[fid]) continue;
    const polyId = topo.faces[fid].polyId;
    const group = [fid];
    visited.add(fid);
    const stack = [fid];
    while (stack.length) {
      const cur = stack.pop();
      for (const eid of topo.faces[cur].edges) {
        const e = topo.edges[eid];
        for (const nb of e.faces) {
          if (!visited.has(nb) && insetSet.has(nb) && topo.faces[nb].polyId === polyId) {
            visited.add(nb);
            group.push(nb);
            stack.push(nb);
          }
        }
      }
    }
    const vertSeen = new Set();
    let sx = 0, sy = 0, sz = 0, su = 0, sv = 0, n = 0;
    for (const gf of group) {
      for (const c of topo.faces[gf].corners) {
        const vid = topo.cornerToVert[c];
        if (vertSeen.has(vid)) continue;
        vertSeen.add(vid);
        const p = pt(c);
        sx += p.x; sy += p.y; sz += p.z; su += p.u; sv += p.v; n++;
      }
    }
    const ctr = { x: sx / (n || 1), y: sy / (n || 1), z: sz / (n || 1), u: su / (n || 1), v: sv / (n || 1) };
    for (const gf of group) regionCtr.set(gf, ctr);
  }

  const isRegionBoundaryEdge = (eid, fid) => {
    const e = topo.edges[eid];
    if (e.faces.length !== 2) return true;
    const other = e.faces[0] === fid ? e.faces[1] : e.faces[0];
    return !(insetSet.has(other) && topo.faces[other].polyId === topo.faces[fid].polyId);
  };

  for (const f of topo.faces) {
    const p0 = pt(f.corners[0]), p1 = pt(f.corners[1]), p2 = pt(f.corners[2]);
    if (!insetSet.has(f.id)) { pushTri(p0, p1, p2); continue; }
    const ctr = regionCtr.get(f.id);
    const q0 = lerpPt(p0, ctr, t), q1 = lerpPt(p1, ctr, t), q2 = lerpPt(p2, ctr, t);
    pushTri(q0, q1, q2);
    if (isRegionBoundaryEdge(f.edges[0], f.id)) { pushTri(p0, p1, q1); pushTri(p0, q1, q0); }
    if (isRegionBoundaryEdge(f.edges[1], f.id)) { pushTri(p1, p2, q2); pushTri(p1, q2, q1); }
    if (isRegionBoundaryEdge(f.edges[2], f.id)) { pushTri(p2, p0, q0); pushTri(p2, q0, q2); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(newPos, 3));
  if (uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(newUV, 2));
  out.computeVertexNormals();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

export function extrudeFaces(THREE, geometry, faceIds, distance = 0.5) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const extSet = new Set(faceIds);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  const newPos = [], newUV = [];
  const pushTri = (a, b, c) => {
    for (const p of [a, b, c]) {
      newPos.push(p.x, p.y, p.z);
      if (uv) newUV.push(p.u, p.v);
    }
  };
  const pt = c => ({
    x: pos.getX(c), y: pos.getY(c), z: pos.getZ(c),
    u: uv ? uv.getX(c) : 0, v: uv ? uv.getY(c) : 0,
  });
  const isExtrudeBoundary = (eid, fid) => {
    const e = topo.edges[eid];
    if (e.faces.length !== 2) return true;
    const other = e.faces[0] === fid ? e.faces[1] : e.faces[0];
    return !(extSet.has(other) && topo.faces[other].polyId === topo.faces[fid].polyId);
  };
  for (const f of topo.faces) {
    const p0 = pt(f.corners[0]), p1 = pt(f.corners[1]), p2 = pt(f.corners[2]);
    if (!extSet.has(f.id)) { pushTri(p0, p1, p2); continue; }
    const [fnx, fny, fnz] = f.normal;
    const nx = fnx * distance, ny = fny * distance, nz = fnz * distance;
    const q0 = { ...p0, x: p0.x + nx, y: p0.y + ny, z: p0.z + nz };
    const q1 = { ...p1, x: p1.x + nx, y: p1.y + ny, z: p1.z + nz };
    const q2 = { ...p2, x: p2.x + nx, y: p2.y + ny, z: p2.z + nz };
    pushTri(q0, q1, q2);
    if (isExtrudeBoundary(f.edges[0], f.id)) { pushTri(p0, p1, q1); pushTri(p0, q1, q0); }
    if (isExtrudeBoundary(f.edges[1], f.id)) { pushTri(p1, p2, q2); pushTri(p1, q2, q1); }
    if (isExtrudeBoundary(f.edges[2], f.id)) { pushTri(p2, p0, q0); pushTri(p2, q0, q2); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(newPos, 3));
  if (uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(newUV, 2));
  out.computeVertexNormals();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

// --- UV Operations ---

export function ensureUVAttribute(THREE, geometry) {
  const pos = geometry.attributes.position;
  if (!geometry.attributes.uv && pos) {
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.count * 2), 2));
  }
  return geometry.attributes.uv;
}

export function projectBoxUV(THREE, geometry, faceIds = null) {
  const g = geometry.clone();
  const pos = g.attributes.position;
  const uv = ensureUVAttribute(THREE, g);
  g.computeBoundingBox();
  const box = g.boundingBox;
  const size = [
    Math.max(1e-4, box.max.x - box.min.x),
    Math.max(1e-4, box.max.y - box.min.y),
    Math.max(1e-4, box.max.z - box.min.z),
  ];
  const scale = Math.max(...size);
  const topo = extractTopology(g);
  const targetFaces = faceIds && faceIds.length ? new Set(faceIds) : null;

  for (const f of topo.faces) {
    if (targetFaces && !targetFaces.has(f.id)) continue;
    const [c0, c1, c2] = f.corners;
    const ax = pos.getX(c0), ay = pos.getY(c0), az = pos.getZ(c0);
    const bx = pos.getX(c1), by = pos.getY(c1), bz = pos.getZ(c1);
    const cx = pos.getX(c2), cy = pos.getY(c2), cz = pos.getZ(c2);
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = Math.abs(uy * vz - uz * vy);
    const ny = Math.abs(uz * vx - ux * vz);
    const nz = Math.abs(ux * vy - uy * vx);
    for (const c of f.corners) {
      const px = (pos.getX(c) - box.min.x) / scale;
      const py = (pos.getY(c) - box.min.y) / scale;
      const pz = (pos.getZ(c) - box.min.z) / scale;
      if (ny >= nx && ny >= nz) uv.setXY(c, px, pz);
      else if (nx >= ny && nx >= nz) uv.setXY(c, pz, py);
      else uv.setXY(c, px, py);
    }
  }
  uv.needsUpdate = true;
  return g;
}

export function projectPlanarUV(THREE, geometry, faceIds = null, axis = 'y') {
  const g = geometry.clone();
  const pos = g.attributes.position;
  const uv = ensureUVAttribute(THREE, g);
  g.computeBoundingBox();
  const box = g.boundingBox;
  const sx = Math.max(1e-4, box.max.x - box.min.x);
  const sy = Math.max(1e-4, box.max.y - box.min.y);
  const sz = Math.max(1e-4, box.max.z - box.min.z);
  const topo = extractTopology(g);
  const targetFaces = faceIds && faceIds.length ? new Set(faceIds) : null;
  for (const f of topo.faces) {
    if (targetFaces && !targetFaces.has(f.id)) continue;
    for (const c of f.corners) {
      const nx = (pos.getX(c) - box.min.x) / sx;
      const ny = (pos.getY(c) - box.min.y) / sy;
      const nz = (pos.getZ(c) - box.min.z) / sz;
      if (axis === 'x') uv.setXY(c, nz, ny);
      else if (axis === 'z') uv.setXY(c, nx, ny);
      else uv.setXY(c, nx, nz);
    }
  }
  uv.needsUpdate = true;
  return g;
}

export function transformUVs(geometry, cornerIndices, { du = 0, dv = 0, scaleU = 1, scaleV = 1, rotDeg = 0 } = {}) {
  const g = geometry.clone();
  const uv = g.attributes.uv;
  if (!uv || !cornerIndices.length) return g;
  const unique = [...new Set(cornerIndices)];
  let cu = 0, cv = 0;
  for (const c of unique) { cu += uv.getX(c); cv += uv.getY(c); }
  cu /= unique.length; cv /= unique.length;
  const rad = (rotDeg * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad);
  for (const c of unique) {
    const x = (uv.getX(c) - cu) * scaleU;
    const y = (uv.getY(c) - cv) * scaleV;
    const rx = x * cos - y * sin;
    const ry = x * sin + y * cos;
    uv.setXY(c, cu + rx + du, cv + ry + dv);
  }
  uv.needsUpdate = true;
  return g;
}

export function findEmptyUdimTile(geometry, { cols = 2, rows = 1 } = {}) {
  const uv = geometry.attributes.uv;
  const total = Math.max(1, cols * rows);
  if (!uv) return { col: 0, row: 0, tile: 1001 };
  const occupied = new Set();
  for (let i = 0; i < uv.count; i++) {
    const col = Math.floor(uv.getX(i));
    const row = Math.floor(uv.getY(i));
    if (col >= 0 && col < cols && row >= 0 && row < rows) occupied.add(row * cols + col);
  }
  for (let idx = 0; idx < total; idx++) {
    if (!occupied.has(idx)) {
      const col = idx % cols, row = Math.floor(idx / cols);
      return { col, row, tile: 1001 + row * 10 + col };
    }
  }
  const lastCol = (total - 1) % cols, lastRow = Math.floor((total - 1) / cols);
  return { col: lastCol, row: lastRow, tile: 1001 + lastRow * 10 + lastCol };
}

export function unwrapFacesToEmptyUdimTile(THREE, geometry, faceIds, { cols = 2, rows = 1, margin = 0.04 } = {}) {
  if (cols * rows <= 1) throw new Error('UDIM layout (more than 1:1) must be enabled to group faces into an empty UDIM space.');
  if (!faceIds || !faceIds.length) throw new Error('Select at least one face first.');
  const tileInfo = findEmptyUdimTile(geometry, { cols, rows });
  const g = projectBoxUV(THREE, geometry, faceIds);
  const uv = g.attributes.uv;
  const topo = extractTopology(g);
  const faceSet = new Set(faceIds);
  let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
  const corners = [];
  for (const f of topo.faces) {
    if (!faceSet.has(f.id)) continue;
    for (const c of f.corners) {
      corners.push(c);
      const u = uv.getX(c), v = uv.getY(c);
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }
  }
  const spanU = Math.max(1e-4, maxU - minU), spanV = Math.max(1e-4, maxV - minV);
  const span = Math.max(spanU, spanV);
  const inner = 1 - 2 * margin;
  for (const c of corners) {
    const nu = tileInfo.col + margin + ((uv.getX(c) - minU) / span) * inner;
    const nv = tileInfo.row + margin + ((uv.getY(c) - minV) / span) * inner;
    uv.setXY(c, nu, nv);
  }
  uv.needsUpdate = true;
  return { geometry: g, tile: tileInfo };
}

// --- Additional Blender-style Edit Mode Operations ---

export function smoothVertices(geometry, vertexIds, factor = 0.5) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const pos = g.attributes.position;
  const neighbors = new Map();
  for (const e of topo.edges) {
    if (!neighbors.has(e.v0)) neighbors.set(e.v0, new Set());
    if (!neighbors.has(e.v1)) neighbors.set(e.v1, new Set());
    neighbors.get(e.v0).add(e.v1);
    neighbors.get(e.v1).add(e.v0);
  }
  const updates = [];
  for (const vid of vertexIds) {
    const v = topo.vertices[vid], nb = neighbors.get(vid);
    if (!v || !nb?.size) continue;
    let ax = 0, ay = 0, az = 0;
    for (const n of nb) { ax += topo.vertices[n].x; ay += topo.vertices[n].y; az += topo.vertices[n].z; }
    ax /= nb.size; ay /= nb.size; az /= nb.size;
    updates.push([v.indices, v.x + (ax - v.x) * factor, v.y + (ay - v.y) * factor, v.z + (az - v.z) * factor]);
  }
  for (const [indices, x, y, z] of updates) {
    for (const c of indices) pos.setXYZ(c, x, y, z);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export function pokeFaces(THREE, geometry, faceIds) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const pokeSet = new Set(faceIds);
  const pos = g.attributes.position, uv = g.attributes.uv;
  const newPos = [], newUV = [];
  const pt = c => ({
    x: pos.getX(c), y: pos.getY(c), z: pos.getZ(c),
    u: uv ? uv.getX(c) : 0, v: uv ? uv.getY(c) : 0,
  });
  const pushTri = (a, b, c) => {
    for (const p of [a, b, c]) {
      newPos.push(p.x, p.y, p.z);
      if (uv) newUV.push(p.u, p.v);
    }
  };
  for (const f of topo.faces) {
    const p0 = pt(f.corners[0]), p1 = pt(f.corners[1]), p2 = pt(f.corners[2]);
    if (!pokeSet.has(f.id)) { pushTri(p0, p1, p2); continue; }
    const ctr = {
      x: (p0.x + p1.x + p2.x) / 3, y: (p0.y + p1.y + p2.y) / 3, z: (p0.z + p1.z + p2.z) / 3,
      u: (p0.u + p1.u + p2.u) / 3, v: (p0.v + p1.v + p2.v) / 3,
    };
    pushTri(p0, p1, ctr);
    pushTri(p1, p2, ctr);
    pushTri(p2, p0, ctr);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(newPos, 3));
  if (uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(newUV, 2));
  out.computeVertexNormals();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

export function duplicateFaces(THREE, geometry, faceIds, offset = 0.25) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const dupSet = new Set(faceIds);
  const pos = g.attributes.position, uv = g.attributes.uv;
  const newPos = [], newUV = [];
  const pt = c => ({
    x: pos.getX(c), y: pos.getY(c), z: pos.getZ(c),
    u: uv ? uv.getX(c) : 0, v: uv ? uv.getY(c) : 0,
  });
  const pushTri = (a, b, c) => {
    for (const p of [a, b, c]) {
      newPos.push(p.x, p.y, p.z);
      if (uv) newUV.push(p.u, p.v);
    }
  };
  for (const f of topo.faces) {
    const p0 = pt(f.corners[0]), p1 = pt(f.corners[1]), p2 = pt(f.corners[2]);
    pushTri(p0, p1, p2);
    if (dupSet.has(f.id)) {
      const ux = p1.x - p0.x, uy = p1.y - p0.y, uz = p1.z - p0.z;
      const vx = p2.x - p0.x, vy = p2.y - p0.y, vz = p2.z - p0.z;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx = (nx / len) * offset; ny = (ny / len) * offset; nz = (nz / len) * offset;
      pushTri(
        { ...p0, x: p0.x + nx, y: p0.y + ny, z: p0.z + nz },
        { ...p1, x: p1.x + nx, y: p1.y + ny, z: p1.z + nz },
        { ...p2, x: p2.x + nx, y: p2.y + ny, z: p2.z + nz }
      );
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(newPos, 3));
  if (uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(newUV, 2));
  out.computeVertexNormals();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

export function flattenFaces(geometry, faceIds) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const pos = g.attributes.position;
  const fids = [...new Set(faceIds)].filter(id => topo.faces[id]);
  if (!fids.length) return g;
  const vertIds = new Set();
  let nx = 0, ny = 0, nz = 0, cx = 0, cy = 0, cz = 0;
  for (const fid of fids) {
    const f = topo.faces[fid];
    f.verts.forEach(v => vertIds.add(v));
    const [c0, c1, c2] = f.corners;
    const ux = pos.getX(c1) - pos.getX(c0), uy = pos.getY(c1) - pos.getY(c0), uz = pos.getZ(c1) - pos.getZ(c0);
    const vx = pos.getX(c2) - pos.getX(c0), vy = pos.getY(c2) - pos.getY(c0), vz = pos.getZ(c2) - pos.getZ(c0);
    nx += uy * vz - uz * vy; ny += uz * vx - ux * vz; nz += ux * vy - uy * vx;
  }
  const nlen = Math.hypot(nx, ny, nz) || 1;
  nx /= nlen; ny /= nlen; nz /= nlen;
  for (const vid of vertIds) {
    const v = topo.vertices[vid];
    cx += v.x; cy += v.y; cz += v.z;
  }
  cx /= vertIds.size; cy /= vertIds.size; cz /= vertIds.size;
  for (const vid of vertIds) {
    const v = topo.vertices[vid];
    const d = (v.x - cx) * nx + (v.y - cy) * ny + (v.z - cz) * nz;
    for (const c of v.indices) pos.setXYZ(c, v.x - d * nx, v.y - d * ny, v.z - d * nz);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export function bridgeEdges(THREE, geometry, edgeIds) {
  const g = ensureNonIndexed(geometry);
  const topo = extractTopology(g);
  const valid = [...new Set(edgeIds)].filter(id => topo.edges[id]);
  if (valid.length < 2) return g;
  const eA = topo.edges[valid[0]], eB = topo.edges[valid[1]];
  const a0 = topo.vertices[eA.v0], a1 = topo.vertices[eA.v1];
  const b0 = topo.vertices[eB.v0], b1 = topo.vertices[eB.v1];
  const dDirect = Math.hypot(a0.x - b0.x, a0.y - b0.y, a0.z - b0.z) + Math.hypot(a1.x - b1.x, a1.y - b1.y, a1.z - b1.z);
  const dCross = Math.hypot(a0.x - b1.x, a0.y - b1.y, a0.z - b1.z) + Math.hypot(a1.x - b0.x, a1.y - b0.y, a1.z - b0.z);
  const pB0 = dCross < dDirect ? b1 : b0;
  const pB1 = dCross < dDirect ? b0 : b1;
  const pos = g.attributes.position, uv = g.attributes.uv;
  const newPos = Array.from(pos.array), newUV = uv ? Array.from(uv.array) : null;
  const push = (p, u, v) => { newPos.push(p.x, p.y, p.z); if (newUV) newUV.push(u, v); };
  push(a0, 0, 0); push(a1, 1, 0); push(pB1, 1, 1);
  push(a0, 0, 0); push(pB1, 1, 1); push(pB0, 0, 1);
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(newPos, 3));
  if (newUV) out.setAttribute('uv', new THREE.Float32BufferAttribute(newUV, 2));
  out.computeVertexNormals();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

export function selectEdgeLoop(geometry, edgeIds) {
  const topo = extractTopology(geometry);
  const out = new Set(edgeIds);
  const vertEdges = new Map();
  for (const e of topo.edges) {
    if (!vertEdges.has(e.v0)) vertEdges.set(e.v0, []);
    if (!vertEdges.has(e.v1)) vertEdges.set(e.v1, []);
    vertEdges.get(e.v0).push(e);
    vertEdges.get(e.v1).push(e);
  }
  const queue = [...edgeIds];
  while (queue.length) {
    const eid = queue.shift(), e = topo.edges[eid];
    if (!e) continue;
    const va = topo.vertices[e.v0], vb = topo.vertices[e.v1];
    const dx = vb.x - va.x, dy = vb.y - va.y, dz = vb.z - va.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const dir = [dx / len, dy / len, dz / len];
    for (const vid of [e.v0, e.v1]) {
      let best = null, bestDot = 0.85;
      for (const cand of (vertEdges.get(vid) || [])) {
        if (out.has(cand.id)) continue;
        const otherId = cand.v0 === vid ? cand.v1 : cand.v0;
        const ov = topo.vertices[otherId], cv = topo.vertices[vid];
        const cdx = ov.x - cv.x, cdy = ov.y - cv.y, cdz = ov.z - cv.z;
        const clen = Math.hypot(cdx, cdy, cdz) || 1;
        const dot = Math.abs((cdx / clen) * dir[0] + (cdy / clen) * dir[1] + (cdz / clen) * dir[2]);
        if (dot > bestDot) { bestDot = dot; best = cand.id; }
      }
      if (best !== null) { out.add(best); queue.push(best); }
    }
  }
  return [...out];
}

// --- Additional Blender-style UV Operations ---

export function projectCylinderUV(THREE, geometry, faceIds = null) {
  const g = geometry.clone();
  const pos = g.attributes.position, uv = ensureUVAttribute(THREE, g);
  g.computeBoundingBox();
  const box = g.boundingBox;
  const cx = (box.min.x + box.max.x) * 0.5, cz = (box.min.z + box.max.z) * 0.5;
  const sy = Math.max(1e-4, box.max.y - box.min.y);
  const topo = extractTopology(g);
  const target = faceIds && faceIds.length ? new Set(faceIds) : null;
  for (const f of topo.faces) {
    if (target && !target.has(f.id)) continue;
    for (const c of f.corners) {
      const ang = Math.atan2(pos.getZ(c) - cz, pos.getX(c) - cx);
      uv.setXY(c, (ang + Math.PI) / (2 * Math.PI), (pos.getY(c) - box.min.y) / sy);
    }
  }
  uv.needsUpdate = true;
  return g;
}

export function projectSphereUV(THREE, geometry, faceIds = null) {
  const g = geometry.clone();
  const pos = g.attributes.position, uv = ensureUVAttribute(THREE, g);
  g.computeBoundingBox();
  const c = [(g.boundingBox.min.x + g.boundingBox.max.x) * 0.5, (g.boundingBox.min.y + g.boundingBox.max.y) * 0.5, (g.boundingBox.min.z + g.boundingBox.max.z) * 0.5];
  const topo = extractTopology(g);
  const target = faceIds && faceIds.length ? new Set(faceIds) : null;
  for (const f of topo.faces) {
    if (target && !target.has(f.id)) continue;
    for (const k of f.corners) {
      const dx = pos.getX(k) - c[0], dy = pos.getY(k) - c[1], dz = pos.getZ(k) - c[2];
      const r = Math.hypot(dx, dy, dz) || 1;
      uv.setXY(k, (Math.atan2(dz, dx) + Math.PI) / (2 * Math.PI), Math.acos(Math.max(-1, Math.min(1, dy / r))) / Math.PI);
    }
  }
  uv.needsUpdate = true;
  return g;
}

export function packUVIslands(THREE, geometry, margin = 0.02) {
  const g = geometry.clone();
  const uv = ensureUVAttribute(THREE, g);
  const topo = extractTopology(g);
  const visited = new Uint8Array(topo.faces.length);
  const islands = [];
  for (let i = 0; i < topo.faces.length; i++) {
    if (visited[i]) continue;
    const queue = [i], faces = [];
    visited[i] = 1;
    while (queue.length) {
      const fid = queue.shift();
      faces.push(topo.faces[fid]);
      for (const eid of topo.faces[fid].edges) {
        for (const nf of (topo.edges[eid]?.faces || [])) {
          if (!visited[nf]) { visited[nf] = 1; queue.push(nf); }
        }
      }
    }
    let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
    for (const f of faces) for (const c of f.corners) {
      const u = uv.getX(c), v = uv.getY(c);
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }
    islands.push({ faces, minU, minV, spanU: Math.max(1e-4, maxU - minU), spanV: Math.max(1e-4, maxV - minV) });
  }
  const n = Math.max(1, islands.length);
  const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
  const cellW = 1 / cols, cellH = 1 / rows;
  islands.forEach((isl, idx) => {
    const col = idx % cols, row = Math.floor(idx / cols);
    const pad = margin * Math.min(cellW, cellH);
    const scale = Math.min((cellW - 2 * pad) / isl.spanU, (cellH - 2 * pad) / isl.spanV);
    const ox = col * cellW + pad, oy = row * cellH + pad;
    for (const f of isl.faces) for (const c of f.corners) {
      uv.setXY(c, ox + (uv.getX(c) - isl.minU) * scale, oy + (uv.getY(c) - isl.minV) * scale);
    }
  });
  uv.needsUpdate = true;
  return g;
}

export function weldUVs(geometry, cornerIndices) {
  const g = geometry.clone();
  const uv = g.attributes.uv;
  if (!uv || !cornerIndices.length) return g;
  const topo = extractTopology(g);
  const selVerts = new Set(cornerIndices.map(c => topo.cornerToVert[c]));
  for (const vid of selVerts) {
    const v = topo.vertices[vid];
    if (!v || v.indices.length < 2) continue;
    let au = 0, av = 0;
    for (const c of v.indices) { au += uv.getX(c); av += uv.getY(c); }
    au /= v.indices.length; av /= v.indices.length;
    for (const c of v.indices) uv.setXY(c, au, av);
  }
  uv.needsUpdate = true;
  return g;
}

export function alignUVs(geometry, cornerIndices, axis = 'u') {
  const g = geometry.clone();
  const uv = g.attributes.uv;
  if (!uv || !cornerIndices.length) return g;
  const unique = [...new Set(cornerIndices)];
  let avg = 0;
  for (const c of unique) avg += axis === 'u' ? uv.getX(c) : uv.getY(c);
  avg /= unique.length;
  for (const c of unique) {
    if (axis === 'u') uv.setX(c, avg);
    else uv.setY(c, avg);
  }
  uv.needsUpdate = true;
  return g;
}

export function snapUVs(geometry, cornerIndices, divisions = 16) {
  const g = geometry.clone();
  const uv = g.attributes.uv;
  if (!uv || !cornerIndices.length) return g;
  const d = Math.max(2, divisions);
  for (const c of new Set(cornerIndices)) {
    uv.setXY(c, Math.round(uv.getX(c) * d) / d, Math.round(uv.getY(c) * d) / d);
  }
  uv.needsUpdate = true;
  return g;
}

export function relaxUVs(geometry, cornerIndices, factor = 0.5) {
  const g = geometry.clone();
  const uv = g.attributes.uv;
  if (!uv || !cornerIndices.length) return g;
  const topo = extractTopology(g);
  const selVerts = new Set(cornerIndices.map(c => topo.cornerToVert[c]));
  const neighbors = new Map();
  for (const e of topo.edges) {
    if (!neighbors.has(e.v0)) neighbors.set(e.v0, new Set());
    if (!neighbors.has(e.v1)) neighbors.set(e.v1, new Set());
    neighbors.get(e.v0).add(e.v1);
    neighbors.get(e.v1).add(e.v0);
  }
  const updates = [];
  for (const vid of selVerts) {
    const v = topo.vertices[vid], nb = neighbors.get(vid);
    if (!v || !nb?.size) continue;
    let au = 0, av = 0, cnt = 0;
    for (const n of nb) {
      const nv = topo.vertices[n];
      if (!nv?.indices.length) continue;
      au += uv.getX(nv.indices[0]); av += uv.getY(nv.indices[0]); cnt++;
    }
    if (!cnt) continue;
    au /= cnt; av /= cnt;
    const cu = uv.getX(v.indices[0]), cv = uv.getY(v.indices[0]);
    updates.push([v.indices, cu + (au - cu) * factor, cv + (av - cv) * factor]);
  }
  for (const [indices, nu, nv] of updates) {
    for (const c of indices) uv.setXY(c, nu, nv);
  }
  uv.needsUpdate = true;
  return g;
}
