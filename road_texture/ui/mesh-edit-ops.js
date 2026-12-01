// Pure geometry & UV editing operations for the Object Editor (Edit Mode & UV Tab).
// Works directly on Three.js BufferGeometry without DOM dependencies.

function ensureNonIndexed(geometry) {
  return geometry.index ? geometry.toNonIndexed() : geometry.clone();
}

export function extractTopology(geometry, eps = 1e-4) {
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const count = pos ? pos.count : 0;
  const vertMap = new Map();
  const vertices = []; // { id, x, y, z, indices: number[] }
  const cornerToVert = new Int32Array(count);

  const keyOf = (x, y, z) =>
    `${Math.round(x / eps)}_${Math.round(y / eps)}_${Math.round(z / eps)}`;

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = keyOf(x, y, z);
    let v = vertMap.get(k);
    if (!v) {
      v = { id: vertices.length, x, y, z, indices: [] };
      vertMap.set(k, v);
      vertices.push(v);
    }
    v.indices.push(i);
    cornerToVert[i] = v.id;
  }

  const triCount = Math.floor(count / 3);
  const faces = []; // { id, corners: [c0,c1,c2], verts: [v0,v1,v2], edges: [e0,e1,e2] }
  const edgeMap = new Map();
  const edges = []; // { id, v0, v1, faces: number[], corners: Array<[c0, c1]> }

  const getEdge = (va, vb, c0, c1, faceId) => {
    const a = Math.min(va, vb), b = Math.max(va, vb);
    const k = `${a}_${b}`;
    let e = edgeMap.get(k);
    if (!e) {
      e = { id: edges.length, v0: a, v1: b, faces: [], corners: [] };
      edgeMap.set(k, e);
      edges.push(e);
    }
    if (!e.faces.includes(faceId)) e.faces.push(faceId);
    e.corners.push([c0, c1]);
    return e.id;
  };

  for (let f = 0; f < triCount; f++) {
    const c0 = f * 3, c1 = f * 3 + 1, c2 = f * 3 + 2;
    const v0 = cornerToVert[c0], v1 = cornerToVert[c1], v2 = cornerToVert[c2];
    const e0 = getEdge(v0, v1, c0, c1, f);
    const e1 = getEdge(v1, v2, c1, c2, f);
    const e2 = getEdge(v2, v0, c2, c0, f);
    faces.push({ id: f, corners: [c0, c1, c2], verts: [v0, v1, v2], edges: [e0, e1, e2] });
  }

  const uvCount = uv ? uv.count : 0;
  return { vertices, edges, faces, cornerToVert, hasUV: uvCount === count };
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
  for (const f of topo.faces) {
    const p0 = pt(f.corners[0]), p1 = pt(f.corners[1]), p2 = pt(f.corners[2]);
    if (!insetSet.has(f.id)) { pushTri(p0, p1, p2); continue; }
    const ctr = {
      x: (p0.x + p1.x + p2.x) / 3, y: (p0.y + p1.y + p2.y) / 3, z: (p0.z + p1.z + p2.z) / 3,
      u: (p0.u + p1.u + p2.u) / 3, v: (p0.v + p1.v + p2.v) / 3,
    };
    const q0 = lerpPt(p0, ctr, t), q1 = lerpPt(p1, ctr, t), q2 = lerpPt(p2, ctr, t);
    pushTri(q0, q1, q2);
    pushTri(p0, p1, q1); pushTri(p0, q1, q0);
    pushTri(p1, p2, q2); pushTri(p1, q2, q1);
    pushTri(p2, p0, q0); pushTri(p2, q0, q2);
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
  for (const f of topo.faces) {
    const p0 = pt(f.corners[0]), p1 = pt(f.corners[1]), p2 = pt(f.corners[2]);
    if (!extSet.has(f.id)) { pushTri(p0, p1, p2); continue; }
    const ux = p1.x - p0.x, uy = p1.y - p0.y, uz = p1.z - p0.z;
    const vx = p2.x - p0.x, vy = p2.y - p0.y, vz = p2.z - p0.z;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx = (nx / len) * distance; ny = (ny / len) * distance; nz = (nz / len) * distance;
    const q0 = { ...p0, x: p0.x + nx, y: p0.y + ny, z: p0.z + nz };
    const q1 = { ...p1, x: p1.x + nx, y: p1.y + ny, z: p1.z + nz };
    const q2 = { ...p2, x: p2.x + nx, y: p2.y + ny, z: p2.z + nz };
    pushTri(q0, q1, q2);
    pushTri(p0, p1, q1); pushTri(p0, q1, q0);
    pushTri(p1, p2, q2); pushTri(p1, q2, q1);
    pushTri(p2, p0, q0); pushTri(p2, q0, q2);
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
