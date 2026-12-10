// Meshlet Cluster DAG LOD & Culling System (Nanite-style virtualized geometry for WebGL2)
// Uses meshoptimizer to build a crack-free cluster hierarchy per mesh above a configurable
// triangle threshold, then selects & culls clusters each time the camera moves.
import { MeshoptSimplifier } from './vendor/meshoptimizer/meshopt_simplifier.js';

const STORAGE_KEY = 'rta.meshlet.settings.v2';

export const DEFAULT_MESHLET_SETTINGS = {
  enabled: false,
  minTriangles: 15000,
  clusterTriangles: 96,
  errorMovingPx: 1.5,
  errorStillPx: 1.0,
  frustumCull: true,
  coneCull: true,
  updateMoveM: 0.5,
  updateTurnDeg: 1.0,
  maxLevels: 4,
  debugView: 'off', // 'off' | 'clusters' | 'triangles'
};

export const MESHLET_PRESETS = {
  rtx2070: {
    enabled: true,
    minTriangles: 15000,
    clusterTriangles: 96,
    errorMovingPx: 1.5,
    errorStillPx: 1.0,
    frustumCull: true,
    coneCull: true,
    updateMoveM: 0.5,
    updateTurnDeg: 1.0,
    maxLevels: 4,
  },
  performance: {
    enabled: true,
    minTriangles: 6000,
    clusterTriangles: 128,
    errorMovingPx: 3.0,
    errorStillPx: 1.8,
    frustumCull: true,
    coneCull: true,
    updateMoveM: 1.0,
    updateTurnDeg: 2.0,
    maxLevels: 5,
  },
  quality: {
    enabled: true,
    minTriangles: 20000,
    clusterTriangles: 64,
    errorMovingPx: 1.0,
    errorStillPx: 0.6,
    frustumCull: true,
    coneCull: true,
    updateMoveM: 0.35,
    updateTurnDeg: 0.75,
    maxLevels: 4,
  },
  ultra: {
    enabled: true,
    minTriangles: 35000,
    clusterTriangles: 64,
    errorMovingPx: 0.6,
    errorStillPx: 0.35,
    frustumCull: true,
    coneCull: false,
    updateMoveM: 0.25,
    updateTurnDeg: 0.5,
    maxLevels: 3,
  },
};

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_MESHLET_SETTINGS };
    const parsed = JSON.parse(raw);
    return sanitizeSettings({ ...DEFAULT_MESHLET_SETTINGS, ...parsed });
  } catch {
    return { ...DEFAULT_MESHLET_SETTINGS };
  }
}

function sanitizeSettings(s) {
  const dv = String(s.debugView || 'off').toLowerCase();
  return {
    enabled: s.enabled === true,
    minTriangles: Math.round(clampNum(s.minTriangles, 0, 5000000, DEFAULT_MESHLET_SETTINGS.minTriangles)),
    clusterTriangles: Math.round(clampNum(s.clusterTriangles, 16, 1024, DEFAULT_MESHLET_SETTINGS.clusterTriangles)),
    errorMovingPx: clampNum(s.errorMovingPx, 0.1, 32, DEFAULT_MESHLET_SETTINGS.errorMovingPx),
    errorStillPx: clampNum(s.errorStillPx, 0.05, 32, DEFAULT_MESHLET_SETTINGS.errorStillPx),
    frustumCull: s.frustumCull !== false,
    coneCull: s.coneCull !== false,
    updateMoveM: clampNum(s.updateMoveM, 0, 100, DEFAULT_MESHLET_SETTINGS.updateMoveM),
    updateTurnDeg: clampNum(s.updateTurnDeg, 0, 90, DEFAULT_MESHLET_SETTINGS.updateTurnDeg),
    maxLevels: Math.round(clampNum(s.maxLevels, 1, 6, DEFAULT_MESHLET_SETTINGS.maxLevels)),
    debugView: ['clusters', 'triangles'].includes(dv) ? dv : 'off',
  };
}

function saveSettings(s) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch {}
}

function computeMeshletBounds(posArr, indices, startTri, triCount) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let nxSum = 0, nySum = 0, nzSum = 0;

  for (let t = 0; t < triCount; t++) {
    const base = (startTri + t) * 3;
    const i0 = indices[base] * 3;
    const i1 = indices[base + 1] * 3;
    const i2 = indices[base + 2] * 3;
    const x0 = posArr[i0], y0 = posArr[i0 + 1], z0 = posArr[i0 + 2];
    const x1 = posArr[i1], y1 = posArr[i1 + 1], z1 = posArr[i1 + 2];
    const x2 = posArr[i2], y2 = posArr[i2 + 1], z2 = posArr[i2 + 2];

    if (x0 < minX) minX = x0; if (x0 > maxX) maxX = x0;
    if (y0 < minY) minY = y0; if (y0 > maxY) maxY = y0;
    if (z0 < minZ) minZ = z0; if (z0 > maxZ) maxZ = z0;
    if (x1 < minX) minX = x1; if (x1 > maxX) maxX = x1;
    if (y1 < minY) minY = y1; if (y1 > maxY) maxY = y1;
    if (z1 < minZ) minZ = z1; if (z1 > maxZ) maxZ = z1;
    if (x2 < minX) minX = x2; if (x2 > maxX) maxX = x2;
    if (y2 < minY) minY = y2; if (y2 > maxY) maxY = y2;
    if (z2 < minZ) minZ = z2; if (z2 > maxZ) maxZ = z2;

    const ux = x1 - x0, uy = y1 - y0, uz = z1 - z0;
    const vx = x2 - x0, vy = y2 - y0, vz = z2 - z0;
    const fnx = uy * vz - uz * vy;
    const fny = uz * vx - ux * vz;
    const fnz = ux * vy - uy * vx;
    const fl = Math.hypot(fnx, fny, fnz);
    if (fl > 1e-10) {
      nxSum += fnx / fl;
      nySum += fny / fl;
      nzSum += fnz / fl;
    }
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  let r2 = 0;
  for (let t = 0; t < triCount; t++) {
    const base = (startTri + t) * 3;
    for (let k = 0; k < 3; k++) {
      const iv = indices[base + k] * 3;
      const dx = posArr[iv] - cx, dy = posArr[iv + 1] - cy, dz = posArr[iv + 2] - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) r2 = d2;
    }
  }

  // Normal cone for cluster backface culling
  let coneValid = false;
  let cnx = 0, cny = 1, cnz = 0, coneCutoff = 1;
  const nLen = Math.hypot(nxSum, nySum, nzSum);
  if (nLen > 1e-6) {
    cnx = nxSum / nLen;
    cny = nySum / nLen;
    cnz = nzSum / nLen;
    let minDot = 1;
    for (let t = 0; t < triCount; t++) {
      const base = (startTri + t) * 3;
      const i0 = indices[base] * 3;
      const i1 = indices[base + 1] * 3;
      const i2 = indices[base + 2] * 3;
      const ux = posArr[i1] - posArr[i0], uy = posArr[i1 + 1] - posArr[i0 + 1], uz = posArr[i1 + 2] - posArr[i0 + 2];
      const vx = posArr[i2] - posArr[i0], vy = posArr[i2 + 1] - posArr[i0 + 1], vz = posArr[i2 + 2] - posArr[i0 + 2];
      const fnx = uy * vz - uz * vy;
      const fny = uz * vx - ux * vz;
      const fnz = ux * vy - uy * vx;
      const fl = Math.hypot(fnx, fny, fnz);
      if (fl > 1e-10) {
        const d = (fnx * cnx + fny * cny + fnz * cnz) / fl;
        if (d < minDot) minDot = d;
      }
    }
    if (minDot > 0.05) {
      // cutoff = sin(halfAngle) + small eps; if dot(viewDir, coneAxis) > cutoff, all tris face away
      const sinHalf = Math.sqrt(Math.max(0, 1 - minDot * minDot));
      if (sinHalf < 0.96) {
        coneValid = true;
        coneCutoff = sinHalf + 0.02;
      }
    }
  }

  return {
    cx, cy, cz,
    r: Math.max(1e-4, Math.sqrt(r2)),
    cnx, cny, cnz,
    coneCutoff,
    coneValid,
  };
}

// Spatial morton-like bucket ordering so triangles in each meshlet are spatially compact
function partitionIntoMeshlets(posArr, indices, clusterTris) {
  const triCount = (indices.length / 3) | 0;
  if (triCount <= clusterTris) {
    return [{ indices: new Uint32Array(indices), ...computeMeshletBounds(posArr, indices, 0, triCount) }];
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const centX = new Float32Array(triCount);
  const centY = new Float32Array(triCount);
  const centZ = new Float32Array(triCount);

  for (let t = 0; t < triCount; t++) {
    const b = t * 3;
    const i0 = indices[b] * 3, i1 = indices[b + 1] * 3, i2 = indices[b + 2] * 3;
    const cx = (posArr[i0] + posArr[i1] + posArr[i2]) / 3;
    const cy = (posArr[i0 + 1] + posArr[i1 + 1] + posArr[i2 + 1]) / 3;
    const cz = (posArr[i0 + 2] + posArr[i1 + 2] + posArr[i2 + 2]) / 3;
    centX[t] = cx; centY[t] = cy; centZ[t] = cz;
    if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
    if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
    if (cz < minZ) minZ = cz; if (cz > maxZ) maxZ = cz;
  }

  const invX = 1023 / Math.max(1e-5, maxX - minX);
  const invY = 1023 / Math.max(1e-5, maxY - minY);
  const invZ = 1023 / Math.max(1e-5, maxZ - minZ);

  const part1by2 = n => {
    n &= 0x3ff;
    n = (n ^ (n << 16)) & 0x30000ff;
    n = (n ^ (n << 8)) & 0x300f00f;
    n = (n ^ (n << 4)) & 0x30c30c3;
    n = (n ^ (n << 2)) & 0x9249249;
    return n >>> 0;
  };

  const keys = new Uint32Array(triCount);
  const order = new Uint32Array(triCount);
  for (let t = 0; t < triCount; t++) {
    order[t] = t;
    const qx = Math.min(1023, Math.max(0, ((centX[t] - minX) * invX) | 0));
    const qy = Math.min(1023, Math.max(0, ((centY[t] - minY) * invY) | 0));
    const qz = Math.min(1023, Math.max(0, ((centZ[t] - minZ) * invZ) | 0));
    keys[t] = (part1by2(qx) | (part1by2(qy) << 1) | (part1by2(qz) << 2)) >>> 0;
  }
  order.sort((a, b) => keys[a] - keys[b]);

  const sorted = new Uint32Array(triCount * 3);
  for (let t = 0; t < triCount; t++) {
    const src = order[t] * 3;
    const dst = t * 3;
    sorted[dst] = indices[src];
    sorted[dst + 1] = indices[src + 1];
    sorted[dst + 2] = indices[src + 2];
  }

  const out = [];
  for (let start = 0; start < triCount; start += clusterTris) {
    const count = Math.min(clusterTris, triCount - start);
    const slice = sorted.subarray(start * 3, (start + count) * 3);
    out.push({
      indices: new Uint32Array(slice),
      ...computeMeshletBounds(posArr, sorted, start, count),
    });
  }
  return out;
}

const yieldFrame = () => new Promise(r => setTimeout(r, 0));

export async function buildGroupDAG(posArr, groupIndices, clusterTris, maxLevels, isCancelled = null, sliceMs = 8) {
  const leafMeshlets = partitionIntoMeshlets(posArr, groupIndices, clusterTris);
  const clusters = [];
  let currentLevel = [];
  let sliceStart = performance.now();
  const vertCount = (posArr.length / 3) | 0;
  const stamp = new Uint32Array(vertCount);
  const localOf = new Uint32Array(vertCount);
  let stampGen = 0;

  for (const m of leafMeshlets) {
    const id = clusters.length;
    const node = {
      id,
      level: 0,
      indices: m.indices,
      cx: m.cx, cy: m.cy, cz: m.cz, r: m.r,
      // LOD sphere (what its error is measured from) and its parent's: a cluster and its parent
      // decide with the very same numbers, so exactly one of them is drawn (no holes, no overlap)
      lx: m.cx, ly: m.cy, lz: m.cz, lr: m.r,
      plx: 0, ply: 0, plz: 0, plr: 0,
      cnx: m.cnx, cny: m.cny, cnz: m.cnz,
      coneCutoff: m.coneCutoff,
      coneValid: m.coneValid,
      error: 0,
      parentError: Infinity,
      children: null,
    };
    clusters.push(node);
    currentLevel.push(node);
  }

  for (let lvl = 1; lvl < maxLevels && currentLevel.length > 1; lvl++) {
    if (isCancelled?.()) return null;
    // Sort currentLevel clusters spatially so adjacent clusters merge together
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const c of currentLevel) {
      if (c.cx < minX) minX = c.cx; if (c.cx > maxX) maxX = c.cx;
      if (c.cy < minY) minY = c.cy; if (c.cy > maxY) maxY = c.cy;
      if (c.cz < minZ) minZ = c.cz; if (c.cz > maxZ) maxZ = c.cz;
    }
    const diag = Math.max(1e-4, Math.hypot(maxX - minX, maxY - minY, maxZ - minZ));
    currentLevel.sort((a, b) => (a.cx + a.cy * 1.31 + a.cz * 1.73) - (b.cx + b.cy * 1.31 + b.cz * 1.73));

    const nextLevel = [];
    const groupSize = 4;
    for (let i = 0; i < currentLevel.length; i += groupSize) {
      if (performance.now() - sliceStart > sliceMs) {
        await yieldFrame();
        if (isCancelled?.()) return null;
        sliceStart = performance.now();
      }
      const children = currentLevel.slice(i, i + groupSize);
      if (children.length === 1) {
        nextLevel.push(children[0]);
        continue;
      }

      let totalIdxLen = 0;
      let maxChildErr = 0;
      for (const ch of children) {
        totalIdxLen += ch.indices.length;
        if (ch.error > maxChildErr) maxChildErr = ch.error;
      }
      const merged = new Uint32Array(totalIdxLen);
      let off = 0;
      for (const ch of children) {
        merged.set(ch.indices, off);
        off += ch.indices.length;
      }

      const targetIdxCount = Math.max(12, Math.floor((totalIdxLen / 3) * 0.5) * 3);
      let simpIndices = merged;
      let localErr = 0;
      try {
        // Compact to the vertices this merge references: meshopt copies and scans the whole
        // vertex buffer on every call, so passing the full mesh made large builds quadratic.
        if (++stampGen >= 0xffffffff) { stamp.fill(0); stampGen = 1; }
        const localIdx = new Uint32Array(merged.length);
        const back = [];
        let mnx = Infinity, mny = Infinity, mnz = Infinity, mxx = -Infinity, mxy = -Infinity, mxz = -Infinity;
        for (let k = 0; k < merged.length; k++) {
          const g = merged[k];
          if (stamp[g] !== stampGen) {
            stamp[g] = stampGen;
            localOf[g] = back.length;
            back.push(g);
            const x = posArr[g * 3], y = posArr[g * 3 + 1], z = posArr[g * 3 + 2];
            if (x < mnx) mnx = x; if (x > mxx) mxx = x;
            if (y < mny) mny = y; if (y > mxy) mxy = y;
            if (z < mnz) mnz = z; if (z > mxz) mxz = z;
          }
          localIdx[k] = localOf[g];
        }
        const localPos = new Float32Array(back.length * 3);
        for (let l = 0; l < back.length; l++) {
          const g = back[l] * 3;
          localPos[l * 3] = posArr[g];
          localPos[l * 3 + 1] = posArr[g + 1];
          localPos[l * 3 + 2] = posArr[g + 2];
        }
        const localScale = Math.max(1e-4, mxx - mnx, mxy - mny, mxz - mnz);
        const [resIdx, resErr] = MeshoptSimplifier.simplify(
          localIdx,
          localPos,
          3,
          targetIdxCount,
          0.08,
          ['LockBorder']
        );
        if (resIdx && resIdx.length >= 3 && resIdx.length < merged.length) {
          simpIndices = new Uint32Array(resIdx.length);
          for (let k = 0; k < resIdx.length; k++) simpIndices[k] = back[resIdx[k]];
          localErr = Math.max(1e-4, (Number(resErr) || 0.002) * localScale);
        } else {
          localErr = maxChildErr + diag * 0.005;
        }
      } catch {
        localErr = maxChildErr + diag * 0.005;
      }

      const parentErr = Math.max(maxChildErr + 1e-4, maxChildErr + localErr);
      // the parent's LOD sphere holds its children's: its projected error never falls below theirs
      let sx0 = Infinity, sy0 = Infinity, sz0 = Infinity, sx1 = -Infinity, sy1 = -Infinity, sz1 = -Infinity;
      for (const ch of children) {
        sx0 = Math.min(sx0, ch.lx - ch.lr); sx1 = Math.max(sx1, ch.lx + ch.lr);
        sy0 = Math.min(sy0, ch.ly - ch.lr); sy1 = Math.max(sy1, ch.ly + ch.lr);
        sz0 = Math.min(sz0, ch.lz - ch.lr); sz1 = Math.max(sz1, ch.lz + ch.lr);
      }
      const plx = (sx0 + sx1) * 0.5, ply = (sy0 + sy1) * 0.5, plz = (sz0 + sz1) * 0.5;
      let plr = 1e-4;
      for (const ch of children) plr = Math.max(plr, Math.hypot(ch.lx - plx, ch.ly - ply, ch.lz - plz) + ch.lr);
      for (const ch of children) {
        ch.parentError = parentErr;
        ch.plx = plx; ch.ply = ply; ch.plz = plz; ch.plr = plr;
      }

      const simpTris = (simpIndices.length / 3) | 0;
      const bounds = computeMeshletBounds(posArr, simpIndices, 0, simpTris);
      const pid = clusters.length;
      const parentNode = {
        id: pid,
        level: lvl,
        indices: simpIndices,
        cx: bounds.cx, cy: bounds.cy, cz: bounds.cz, r: bounds.r,
        lx: plx, ly: ply, lz: plz, lr: plr,
        plx: 0, ply: 0, plz: 0, plr: 0,
        cnx: bounds.cnx, cny: bounds.cny, cnz: bounds.cnz,
        coneCutoff: bounds.coneCutoff,
        coneValid: bounds.coneValid,
        error: parentErr,
        parentError: Infinity,
        children: children.map(ch => ch.id),
      };
      clusters.push(parentNode);
      nextLevel.push(parentNode);
    }
    currentLevel = nextLevel;
  }

  return clusters;
}

export function createMeshletController(THREE, { onChange = null } = {}) {
  let settings = loadSettings();
  let rootObj = null;
  let paused = false;
  let simplifierReady = false;
  let buildToken = 0;
  let lastBuildKey = '';

  // One index buffer per geometry, kept across off/on and rebuilds: three never frees the GPU
  // buffer of an index that is swapped out, so a new one each time would pile up in graphics memory.
  const activeCache = new WeakMap();
  const entries = []; // { mesh, geo, origIndex, origGroups, activeAttr, activeArr, isDoubleSide, parts: [{ materialIndex, clusters }] }
  const stats = {
    enabled: settings.enabled,
    meshesTotal: 0,
    meshletizedMeshes: 0,
    totalClusters: 0,
    activeClusters: 0,
    culledClusters: 0,
    fullTris: 0,
    drawnTris: 0,
    lastCutMs: 0,
    ready: false,
  };

  const lastCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  const lastCamQuat = new THREE.Quaternion();
  let forceCut = true;

  const invMat = new THREE.Matrix4();
  const localCamPos = new THREE.Vector3();
  const localFrustum = new THREE.Frustum();
  const worldProj = new THREE.Matrix4();
  const localProj = new THREE.Matrix4();
  const tmpSphere = new THREE.Sphere();
  // every copy that draws a shared geometry is a view the cut must satisfy
  const MAX_VIEWS = 12;
  const viewPool = [];
  const tmpV = new THREE.Vector3();
  const visibleInScene = o => { for (let n = o; n; n = n.parent) if (!n.visible) return false; return true; };

  const listeners = new Set();
  const emitChange = () => {
    for (const fn of listeners) { try { fn(getSettings(), getStats()); } catch {} }
    if (onChange) { try { onChange(getSettings(), getStats()); } catch {} }
  };

  async function ensureSimplifier() {
    if (simplifierReady) return true;
    await MeshoptSimplifier.ready;
    simplifierReady = true;
    return true;
  }

  let workerPool = null;
  let workerFailed = false;
  let nextMsgId = 1;
  function initWorkerPool() {
    if (workerPool || workerFailed || typeof Worker === 'undefined') return workerPool;
    try {
      const count = Math.min(6, Math.max(2, (navigator.hardwareConcurrency || 4) - 1));
      const url = new URL('./meshlet-worker.js', import.meta.url);
      workerPool = Array.from({ length: count }, () => {
        const w = new Worker(url, { type: 'module' });
        const pending = new Map();
        const slot = { w, busy: false, pending };
        w.onmessage = (e) => {
          const { id, parts, error } = e.data || {};
          const cb = pending.get(id);
          if (!cb) return;
          pending.delete(id);
          slot.busy = false;
          if (error) cb.reject(new Error(error));
          else cb.resolve(parts);
        };
        w.onerror = () => {
          workerFailed = true;
          for (const cb of pending.values()) cb.reject(new Error('meshlet worker error'));
          pending.clear();
          slot.busy = false;
        };
        return slot;
      });
    } catch {
      workerFailed = true;
      workerPool = null;
    }
    return workerPool;
  }

  function workerSlots() {
    const pool = initWorkerPool();
    return pool && !workerFailed ? pool.length : 1;
  }

  async function buildSlices(posArr, slices, isCancelled) {
    const pool = initWorkerPool();
    if (pool && !workerFailed) {
      const slot = pool.find(s => !s.busy) || pool[0];
      if (slot && !slot.busy) {
        slot.busy = true;
        const id = nextMsgId++;
        try {
          const transfer = [posArr.buffer];
          for (const s of slices) transfer.push(s.indices.buffer);
          const parts = await new Promise((resolve, reject) => {
            slot.pending.set(id, { resolve, reject });
            slot.w.postMessage({
              id,
              posArr,
              slices,
              clusterTris: settings.clusterTriangles,
              maxLevels: settings.maxLevels,
            }, transfer);
          });
          return parts;
        } catch {
          slot.busy = false;
          // Fall through to main-thread fallback
        }
      }
    }
    if (isCancelled?.()) return null;
    await ensureSimplifier();
    const parts = [];
    for (const s of slices) {
      const clusters = await buildGroupDAG(posArr, s.indices, settings.clusterTriangles, settings.maxLevels, isCancelled);
      if (!clusters || isCancelled?.()) return null;
      parts.push({ materialIndex: s.materialIndex, sliceLength: s.indices.length, clusters });
    }
    return parts;
  }

  const DEBUG_COLORS = [
    0xf43f5e, 0x3b82f6, 0x10b981, 0xf59e0b, 0x8b5cf6, 0x06b6d4,
    0xec4899, 0x84cc16, 0xeab308, 0x6366f1, 0x14b8a6, 0xf97316,
    0xef4444, 0x0ea5e9, 0x22c55e, 0xd946ef, 0xa855f7, 0x38bdf8,
    0xfb7185, 0x4ade80, 0xfbbf24, 0x818cf8, 0x2dd4bf, 0xfb923c,
  ];
  let debugClusterMats = null;
  let debugTriMats = null;
  function getDebugMaterials(mode) {
    if (mode === 'triangles') {
      if (!debugTriMats) {
        debugTriMats = DEBUG_COLORS.map(c => new THREE.MeshBasicMaterial({ color: c }));
      }
      return debugTriMats;
    }
    if (!debugClusterMats) {
      debugClusterMats = DEBUG_COLORS.map(c => new THREE.MeshLambertMaterial({
        color: c,
        emissive: c,
        emissiveIntensity: 0.45,
        flatShading: true,
      }));
    }
    return debugClusterMats;
  }

  function restoreEntry(ent) {
    if (!ent?.geo) return;
    if (ent.origMaterial && ent.mesh) {
      ent.mesh.material = ent.origMaterial;
      ent.origMaterial = null;
    }
    if (ent.sharedMeshes?.length) {
      for (const sm of ent.sharedMeshes) {
        if (sm.origMaterial && sm.mesh) {
          sm.mesh.material = sm.origMaterial;
          sm.origMaterial = null;
        }
      }
    }
    ent.geo.setIndex(ent.origIndex);
    if (ent.origGroups?.length) {
      ent.geo.groups = ent.origGroups.map(g => ({ ...g }));
    } else {
      ent.geo.clearGroups();
    }
    ent.geo.setDrawRange(0, Infinity);
  }

  function clearAll() {
    buildToken++;
    for (const ent of entries) {
      restoreEntry(ent);
      ent.activeAttr?.dispose?.();
    }
    entries.length = 0;
    stats.meshletizedMeshes = 0;
    stats.totalClusters = 0;
    stats.activeClusters = 0;
    stats.culledClusters = 0;
    stats.drawnTris = stats.fullTris;
    stats.ready = false;
  }

  function isEligibleMesh(o, includeInstanced = false) {
    if (!o?.isMesh || o.isSkinnedMesh) return false;
    if (o.isInstancedMesh && !includeInstanced) return false;
    if (o.userData?.rta_runtime || o.userData?.rta_foliage || o.userData?.webSelectionOverlay) return false;
    for (let p = o.parent; p; p = p.parent) {
      if (p.userData?.rta_runtime || p.userData?.rta_foliage || p.userData?.webSelectionOverlay) return false;
    }
    return !!o.geometry?.attributes?.position;
  }

  async function build(targetRoot = rootObj, { force = false } = {}) {
    rootObj = targetRoot;
    if (!rootObj || !settings.enabled || paused) {
      clearAll();
      emitChange();
      return getStats();
    }
    const debugActive = settings.debugView !== 'off';
    const effectiveMinTris = debugActive ? 1 : settings.minTriangles;
    const buildKey = `${effectiveMinTris}|${settings.clusterTriangles}|${settings.maxLevels}|${debugActive ? 1 : 0}`;
    if (!force && buildKey === lastBuildKey && entries.length > 0) return getStats();

    clearAll();
    const myToken = buildToken;
    const isCancelled = () => myToken !== buildToken || !settings.enabled || paused;
    lastBuildKey = buildKey;
    if (isCancelled()) return getStats();

    let meshesTotal = 0;
    let fullTrisTotal = 0;
    let totalClusters = 0;
    const seenGeos = new Map();

    const candidates = [];
    rootObj.traverse(o => {
      if (!isEligibleMesh(o, debugActive)) return;
      meshesTotal++;
      const geo = o.geometry;
      const idxCount = geo.index ? geo.index.count : geo.attributes.position.count;
      const triCount = (idxCount / 3) | 0;
      fullTrisTotal += triCount;
      if (triCount >= effectiveMinTris) {
        candidates.push({ mesh: o, geo, triCount });
      }
    });

    stats.meshesTotal = meshesTotal;
    stats.fullTris = fullTrisTotal;

    // One build per unique geometry; every other mesh using it shares the result.
    const byGeo = new Map();
    for (const cand of candidates) {
      const g = byGeo.get(cand.geo);
      if (g) g.others.push(cand.mesh);
      else byGeo.set(cand.geo, { mesh: cand.mesh, geo: cand.geo, others: [] });
    }
    const jobs = [...byGeo.values()];
    stats.buildTotal = jobs.length;
    stats.buildDone = 0;
    let lastProgress = 0;
    // build progress for the viewport badge and the console (view3d.js, console-commands.js)
    const buildT0 = performance.now();
    const say = (type, detail = {}) => window.dispatchEvent(new CustomEvent(type, { detail: { token: myToken, ...detail } }));
    say('rta-meshlet-build-start', { total: jobs.length, tris: jobs.reduce((s, j) => s + ((((j.geo.index ? j.geo.index.count : j.geo.attributes.position.count) / 3) | 0)), 0) });
    const progress = (changed = false) => {
      stats.buildDone++;
      const now = performance.now();
      if (now - lastProgress > 250 || stats.buildDone === jobs.length) {
        lastProgress = now;
        say('rta-meshlet-progress', { done: stats.buildDone, total: jobs.length, meshes: entries.length });
        if (changed && onChange) { try { onChange(getSettings(), getStats()); } catch {} }
      }
    };

    const processJob = async ({ mesh, geo, others }) => {
      let added = false;
      try {
        const posAttr = geo.attributes.position;
        if (!posAttr || posAttr.count < 3) return;
        // Always a tight private copy: glTF attributes are views on the whole .bin buffer
        // (or interleaved), and posting a view would copy the entire buffer per mesh.
        const posArr = new Float32Array(posAttr.count * 3);
        if (!posAttr.isInterleavedBufferAttribute && posAttr.itemSize === 3 && posAttr.array instanceof Float32Array && !posAttr.normalized) {
          posArr.set(posAttr.array.subarray(0, posAttr.count * 3));
        } else {
          for (let i = 0; i < posAttr.count; i++) {
            posArr[i * 3] = posAttr.getX(i);
            posArr[i * 3 + 1] = posAttr.getY(i);
            posArr[i * 3 + 2] = posAttr.getZ(i);
          }
        }

        let origIndex = geo.index;
        let fullIndices;
        if (origIndex) {
          fullIndices = origIndex.array instanceof Uint32Array
            ? origIndex.array
            : Uint32Array.from(origIndex.array);
        } else {
          fullIndices = new Uint32Array(posAttr.count);
          for (let i = 0; i < posAttr.count; i++) fullIndices[i] = i;
          origIndex = new THREE.BufferAttribute(fullIndices, 1);
        }

        const origGroups = geo.groups?.length ? geo.groups.map(g => ({ ...g })) : [];
        const groupsToBuild = origGroups.length
          ? origGroups
          : [{ start: 0, count: fullIndices.length, materialIndex: 0 }];
        const slices = [];
        for (const grp of groupsToBuild) {
          const end = Math.min(fullIndices.length, grp.start + grp.count);
          if (end - grp.start < 3) continue;
          slices.push({ materialIndex: grp.materialIndex ?? 0, indices: fullIndices.slice(grp.start, end) });
        }
        if (!slices.length) return;

        const built = await buildSlices(posArr, slices, isCancelled);
        if (!built || isCancelled()) return;

        const parts = [];
        let maxActiveIndices = 0;
        for (const p of built) {
          totalClusters += p.clusters.length;
          let leafSum = 0;
          for (const c of p.clusters) if (c.level === 0) leafSum += c.indices.length;
          maxActiveIndices += Math.max(leafSum, p.sliceLength);
          parts.push({ materialIndex: p.materialIndex, clusters: p.clusters });
        }
        if (!parts.length) return;

        if (geo.index !== origIndex) geo.setIndex(origIndex);
        const useU32 = posAttr.count > 65535 || origIndex.array instanceof Uint32Array;
        let activeAttr = activeCache.get(geo);
        if (!activeAttr || activeAttr.array.length < maxActiveIndices || (activeAttr.array instanceof Uint32Array) !== useU32) {
          activeAttr = new THREE.BufferAttribute(useU32 ? new Uint32Array(maxActiveIndices) : new Uint16Array(maxActiveIndices), 1);
          activeAttr.setUsage(THREE.DynamicDrawUsage);
          activeCache.set(geo, activeAttr);
        }
        const activeArr = activeAttr.array;

        const mats = [].concat(mesh.material || []);
        const isDoubleSide = mats.some(m => m?.side === THREE.DoubleSide);

        const ent = {
          mesh,
          sharedMeshes: others.map(m => ({ mesh: m, origMaterial: null })),
          geo,
          origIndex,
          origGroups,
          activeAttr,
          activeArr,
          isDoubleSide,
          isInstanced: !!mesh.isInstancedMesh || others.some(m => m.isInstancedMesh),
          parts,
          fullTris: (fullIndices.length / 3) | 0,
        };
        entries.push(ent);

        stats.meshletizedMeshes = entries.length;
        stats.totalClusters = totalClusters;
        forceCut = true;
        added = true;
      } catch (err) {
        console.warn('[meshlet] skipped mesh:', mesh?.name || '', err);
      } finally {
        progress(added);
      }
    };

    let nextJob = 0;
    const runner = async () => {
      while (nextJob < jobs.length) {
        if (isCancelled()) return;
        await processJob(jobs[nextJob++]);
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, workerSlots()) }, runner));

    if (isCancelled()) { say('rta-meshlet-build-stopped'); return getStats(); }
    stats.meshletizedMeshes = entries.length;
    stats.totalClusters = totalClusters;
    stats.ready = true;
    forceCut = true;
    window.dispatchEvent(new CustomEvent('rta-meshlet-built', { detail: { ...getStats(), token: myToken, ms: performance.now() - buildT0 } }));
    emitChange();
    return getStats();
  }

  function update(camera, viewportHeight = 900, { force = false, isMoving = true, shadows = false } = {}) {
    stats.enabled = settings.enabled && !paused;
    if (!settings.enabled || paused || !entries.length || !camera) return false;

    const movedM = camera.position.distanceTo(lastCamPos);
    const turnRad = 2 * Math.acos(Math.min(1, Math.abs(camera.quaternion.dot(lastCamQuat))));
    const turnDeg = THREE.MathUtils.radToDeg(turnRad);

    if (!force && !forceCut && movedM < settings.updateMoveM && turnDeg < settings.updateTurnDeg) {
      return false;
    }

    forceCut = false;
    lastCamPos.copy(camera.position);
    lastCamQuat.copy(camera.quaternion);

    const t0 = performance.now();
    const errPx = isMoving ? settings.errorMovingPx : settings.errorStillPx;
    const fovRad = THREE.MathUtils.degToRad(camera.fov || 45);
    const projScale = Math.max(1, viewportHeight) / (2 * Math.tan(Math.max(0.05, fovRad) * 0.5));
    const isOrtho = !!camera.isOrthographicCamera;
    const orthoFactor = isOrtho ? Math.max(1, viewportHeight) / Math.max(0.5, (camera.top - camera.bottom) || 20) : 0;

    camera.updateMatrixWorld();
    worldProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);

    let activeClusters = 0;
    let culledClusters = 0;
    let drawnTris = 0;
    const debugMode = settings.debugView !== 'off' ? settings.debugView : null;
    const isTriMode = debugMode === 'triangles';
    const numColors = DEBUG_COLORS.length;
    const debugMats = debugMode ? getDebugMaterials(debugMode) : null;
    // the cut is only redone after the camera moves or turns past a step: culling keeps that
    // much margin so nothing at the edges or turning towards the camera is missing in between
    const turnTan = Math.tan(THREE.MathUtils.degToRad(Math.max(0.1, settings.updateTurnDeg)) * 1.5);
    const moveM = Math.max(0, settings.updateMoveM) * 1.5;

    // Reusable scratch buffers (zero per-frame GC allocations)
    const selClusters = [];
    const clusterBuckets = Array.from({ length: numColors }, () => []);
    const triCounts = new Int32Array(numColors);
    const triOffsets = new Int32Array(numColors);

    for (const ent of entries) {
      const { mesh, geo, activeAttr, activeArr, parts } = ent;
      if (ent.isInstanced ? !mesh.visible : !visibleInScene(mesh) && !ent.sharedMeshes.some(sm => visibleInScene(sm.mesh))) continue;

      if (ent.isInstanced && !debugMode) {
        if (ent.lastDebugMode !== null) {
          restoreEntry(ent);
          ent.lastDebugMode = null;
          ent.lastCutHash = 0;
        }
        continue;
      }

      if (debugMode) {
        if (ent.lastDebugMode !== debugMode) {
          if (!ent.origMaterial) ent.origMaterial = mesh.material;
          mesh.material = debugMats;
          if (ent.sharedMeshes?.length) {
            for (const sm of ent.sharedMeshes) {
              if (!sm.origMaterial) sm.origMaterial = sm.mesh.material;
              sm.mesh.material = debugMats;
            }
          }
        }
        // Instanced meshes don't depend on camera pose in debugMode — skip after first frame
        if (ent.isInstanced && ent.lastDebugMode === debugMode && ent.lastWriteOff >= 0) {
          activeClusters += ent.lastActiveClusters || 0;
          drawnTris += ent.lastDrawnTris || 0;
          continue;
        }
      } else if (ent.lastDebugMode) {
        if (ent.origMaterial) {
          mesh.material = ent.origMaterial;
          ent.origMaterial = null;
        }
        if (ent.sharedMeshes?.length) {
          for (const sm of ent.sharedMeshes) {
            if (sm.origMaterial) {
              sm.mesh.material = sm.origMaterial;
              sm.origMaterial = null;
            }
          }
        }
      }

      // views: every visible copy drawing this geometry (local camera, scale, frustum)
      let nViews = 0, bulkFactor = 0, frontOnly = true, castsShadow = false;
      if (!ent.isInstanced) {
        const all = [mesh];
        for (const sm of ent.sharedMeshes) all.push(sm.mesh);
        const vis = all.filter(visibleInScene);
        for (const m of vis) {
          if (m.castShadow) castsShadow = true;
          for (const mt of [].concat(m.material || [])) if (mt && mt.side !== THREE.FrontSide) frontOnly = false;
        }
        if (vis.length > MAX_VIEWS) {
          // many copies: one detail level for all of them, from the nearest copy; no cluster culling
          if (!geo.boundingSphere) geo.computeBoundingSphere();
          const bs = geo.boundingSphere;
          for (const m of vis) {
            const me = m.matrixWorld.elements;
            const sc = Math.max(Math.hypot(me[0], me[1], me[2]), Math.hypot(me[4], me[5], me[6]), Math.hypot(me[8], me[9], me[10]), 1e-4);
            const f = isOrtho ? sc * orthoFactor
              : sc * projScale / Math.max(0.1, tmpV.copy(bs.center).applyMatrix4(m.matrixWorld).distanceTo(camera.position) - bs.radius * sc);
            if (f > bulkFactor) bulkFactor = f;
          }
        } else {
          for (const m of vis) {
            let v = viewPool[nViews];
            if (!v) v = viewPool[nViews] = { inv: new THREE.Matrix4(), cam: new THREE.Vector3(), proj: new THREE.Matrix4(), frustum: new THREE.Frustum(), scale: 1, move: 0 };
            v.inv.copy(m.matrixWorld).invert();
            v.cam.copy(camera.position).applyMatrix4(v.inv);
            const me = m.matrixWorld.elements;
            v.scale = Math.max(Math.hypot(me[0], me[1], me[2]), Math.hypot(me[4], me[5], me[6]), Math.hypot(me[8], me[9], me[10]), 1e-4);
            v.move = moveM / v.scale;
            if (settings.frustumCull) {
              v.proj.multiplyMatrices(worldProj, m.matrixWorld);
              v.frustum.setFromProjectionMatrix(v.proj);
            }
            nViews++;
          }
        }
      }
      // faces facing away from the camera or outside the view still cast shadows into it
      const cullOK = !ent.isInstanced && !bulkFactor && !(shadows && castsShadow);
      const doFrustum = cullOK && settings.frustumCull;
      const doCone = cullOK && settings.coneCull && frontOnly && !isOrtho;
      // projected error in pixels of an error measured from a sphere (the largest over the views)
      const projErr = (err, x, y, z, r) => {
        if (!(err > 0)) return 0;
        if (!Number.isFinite(err)) return Infinity;
        if (bulkFactor) return err * bulkFactor;
        let best = 0;
        for (let vi = 0; vi < nViews; vi++) {
          const v = viewPool[vi];
          const px = isOrtho ? err * v.scale * orthoFactor
            : (err * v.scale * projScale) / Math.max(0.1, (Math.hypot(v.cam.x - x, v.cam.y - y, v.cam.z - z) - r) * v.scale);
          if (px > best) best = px;
        }
        return best;
      };
      // 0: not in the cut, 1: in the cut but culled, 2: drawn
      const judge = c => {
        if (!(projErr(c.error, c.lx ?? c.cx, c.ly ?? c.cy, c.lz ?? c.cz, c.lr ?? c.r) <= errPx)) return 0;
        if (Number.isFinite(c.parentError) && !(projErr(c.parentError, c.plx, c.ply, c.plz, c.plr) > errPx)) return 0;
        if (doFrustum) {
          let inView = false;
          for (let vi = 0; vi < nViews && !inView; vi++) {
            const v = viewPool[vi];
            const d = Math.hypot(v.cam.x - c.cx, v.cam.y - c.cy, v.cam.z - c.cz);
            tmpSphere.center.set(c.cx, c.cy, c.cz);
            tmpSphere.radius = c.r + v.move + d * turnTan;
            inView = v.frustum.intersectsSphere(tmpSphere);
          }
          if (!inView) return 1;
        }
        if (doCone && c.coneValid) {
          let away = true;
          for (let vi = 0; vi < nViews && away; vi++) {
            const v = viewPool[vi];
            const vx = c.cx - v.cam.x, vy = c.cy - v.cam.y, vz = c.cz - v.cam.z;
            const vLen = Math.hypot(vx, vy, vz);
            const pad = c.r + v.move;
            away = vLen > pad * 1.1 && (vx * c.cnx + vy * c.cny + vz * c.cnz) > c.coneCutoff * vLen + pad;
          }
          if (away) return 1;
        }
        return 2;
      };

      // Pass 1: select visible clusters & compute cutHash (FNV-1a 32-bit)
      let cutHash = 2166136261 | 0;
      let entActive = 0;
      let entCulled = 0;
      selClusters.length = 0;

      if (debugMode) {
        for (let pi = 0; pi < parts.length; pi++) {
          const clusters = parts[pi].clusters;
          for (let ci = 0; ci < clusters.length; ci++) {
            const c = clusters[ci];
            if (ent.isInstanced) {
              if (c.level !== 0) continue;
            } else {
              const j = judge(c);
              if (j === 0) continue;
              if (j === 1) { entCulled++; continue; }
            }
            selClusters.push(c);
            cutHash = Math.imul(cutHash ^ (c.id + 1), 16777619);
            entActive++;
          }
        }
      } else {
        for (let pi = 0; pi < parts.length; pi++) {
          const part = parts[pi];
          const clusters = part.clusters;
          cutHash = Math.imul(cutHash ^ (pi + 101), 16777619);
          for (let ci = 0; ci < clusters.length; ci++) {
            const c = clusters[ci];
            const j = judge(c);
            if (j === 0) continue;
            if (j === 1) { entCulled++; continue; }
            selClusters.push({ c, partIdx: pi });
            cutHash = Math.imul(cutHash ^ (c.id + 1), 16777619);
            entActive++;
          }
        }
      }

      culledClusters += entCulled;
      activeClusters += entActive;

      // Fast path: if cluster selection & debugMode haven't changed, skip copying & GPU upload
      if (ent.lastDebugMode === debugMode && ent.lastCutHash === cutHash && ent.lastWriteOff >= 0) {
        drawnTris += ent.lastDrawnTris || 0;
        continue;
      }

      let writeOff = 0;
      const newGroups = [];

      if (isTriMode) {
        // Zero-allocation 2-pass direct write into activeArr (O(1) bucket count per cluster)
        triCounts.fill(0);
        let triTotal = 0;
        for (let si = 0; si < selClusters.length; si++) {
          const triCount = (selClusters[si].indices.length / 3) | 0;
          const q = (triCount / numColors) | 0;
          const r = triCount % numColors;
          if (q > 0) {
            const addQ = q * 3;
            for (let b = 0; b < numColors; b++) triCounts[b] += addQ;
          }
          for (let i = 0; i < r; i++) {
            triCounts[(triTotal + i) % numColors] += 3;
          }
          triTotal += triCount;
        }
        let acc = 0;
        for (let b = 0; b < numColors; b++) {
          const cnt = triCounts[b];
          triOffsets[b] = acc;
          if (cnt > 0 && acc + cnt <= activeArr.length) {
            newGroups.push({ start: acc, count: cnt, materialIndex: b });
          }
          acc += cnt;
        }
        writeOff = Math.min(acc, activeArr.length);
        let triIdx = 0;
        for (let si = 0; si < selClusters.length; si++) {
          const idx = selClusters[si].indices;
          for (let k = 0; k < idx.length; k += 3) {
            const b = (triIdx++) % numColors;
            const dst = triOffsets[b];
            if (dst + 3 <= activeArr.length) {
              activeArr[dst] = idx[k];
              activeArr[dst + 1] = idx[k + 1];
              activeArr[dst + 2] = idx[k + 2];
              triOffsets[b] = dst + 3;
            }
          }
        }
      } else if (debugMode) {
        for (let b = 0; b < numColors; b++) clusterBuckets[b].length = 0;
        for (let si = 0; si < selClusters.length; si++) {
          const c = selClusters[si];
          clusterBuckets[c.id % numColors].push(c);
        }
        for (let b = 0; b < numColors; b++) {
          const list = clusterBuckets[b];
          if (!list.length) continue;
          const grpStart = writeOff;
          for (let li = 0; li < list.length; li++) {
            const idx = list[li].indices;
            if (writeOff + idx.length <= activeArr.length) {
              activeArr.set(idx, writeOff);
              writeOff += idx.length;
            }
          }
          if (writeOff > grpStart) {
            newGroups.push({ start: grpStart, count: writeOff - grpStart, materialIndex: b });
          }
        }
      } else {
        let curPi = -1;
        let grpStart = 0;
        for (let si = 0; si < selClusters.length; si++) {
          const item = selClusters[si];
          if (item.partIdx !== curPi) {
            if (curPi !== -1) {
              newGroups.push({ start: grpStart, count: writeOff - grpStart, materialIndex: parts[curPi].materialIndex });
            }
            curPi = item.partIdx;
            grpStart = writeOff;
          }
          const idx = item.c.indices;
          if (writeOff + idx.length <= activeArr.length) {
            activeArr.set(idx, writeOff);
            writeOff += idx.length;
          }
        }
        if (curPi !== -1) {
          newGroups.push({ start: grpStart, count: writeOff - grpStart, materialIndex: parts[curPi].materialIndex });
        }
      }

      if (geo.index !== activeAttr) geo.setIndex(activeAttr);
      activeAttr.clearUpdateRanges?.();
      if (writeOff > 0) activeAttr.addUpdateRange?.(0, writeOff);
      activeAttr.needsUpdate = true;
      if (debugMode || ent.origGroups.length) {
        geo.groups = newGroups;
      } else {
        geo.clearGroups();
      }
      geo.setDrawRange(0, writeOff);

      const entTris = (writeOff / 3) | 0;
      ent.lastDebugMode = debugMode;
      ent.lastCutHash = cutHash;
      ent.lastWriteOff = writeOff;
      ent.lastActiveClusters = entActive;
      ent.lastDrawnTris = entTris;
      drawnTris += entTris;
    }

    stats.activeClusters = activeClusters;
    stats.culledClusters = culledClusters;
    stats.drawnTris = drawnTris;
    stats.lastCutMs = Math.round((performance.now() - t0) * 100) / 100;
    return true;
  }

  function setSettings(patch = {}) {
    const prev = settings;
    settings = sanitizeSettings({ ...settings, ...patch });
    saveSettings(settings);
    stats.enabled = settings.enabled && !paused;

    const prevDebug = prev.debugView !== 'off';
    const nextDebug = settings.debugView !== 'off';
    const needRebuild =
      prev.enabled !== settings.enabled ||
      prev.minTriangles !== settings.minTriangles ||
      prev.clusterTriangles !== settings.clusterTriangles ||
      prev.maxLevels !== settings.maxLevels ||
      prevDebug !== nextDebug;

    if (!settings.enabled) {
      clearAll();
      emitChange();
    } else if (needRebuild && rootObj) {
      build(rootObj, { force: true });
    } else {
      forceCut = true;
      emitChange();
    }
    return getSettings();
  }

  function applyPreset(name) {
    const key = String(name || '').toLowerCase();
    if (!MESHLET_PRESETS[key]) return null;
    return setSettings(MESHLET_PRESETS[key]);
  }

  function setPaused(on) {
    const next = !!on;
    if (paused === next) return;
    paused = next;
    if (paused) {
      for (const ent of entries) restoreEntry(ent);
    } else if (settings.enabled && rootObj) {
      if (!entries.length) build(rootObj, { force: true });
      else forceCut = true;
    }
    stats.enabled = settings.enabled && !paused;
  }

  function getSettings() {
    return { ...settings };
  }

  function getStats() {
    return { ...stats, settings: getSettings() };
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  const api = {
    getSettings,
    setSettings,
    applyPreset,
    reset: () => setSettings(DEFAULT_MESHLET_SETTINGS),
    getStats,
    build,
    update,
    setPaused,
    clear: clearAll,
    forceUpdate: () => { forceCut = true; },
    subscribe,
    presets: Object.keys(MESHLET_PRESETS),
  };
  window.rtaMeshletController = api;
  return api;
}
