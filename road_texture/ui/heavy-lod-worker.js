// Simplified levels of one heavy mesh (heavy-lod.js), off the main thread: meshoptimizer's
// simplifier, each level from the one before. Errors are in the mesh's own units, summed
// over the levels (an upper bound of how far a level's surface strays from the original).
// A level is kept only while its surface area stays within 3% of the original: thin parts
// (wool strands, grass, wires, railings) are not thinned out, so the look stays the same.
import { MeshoptSimplifier } from './vendor/meshoptimizer/meshopt_simplifier.js';

const RATIOS = [0.25, 0.06, 0.015, 0.004];
const AREA_TOLERANCE = 0.03;

function area(index, p){
  let a = 0;
  for (let i = 0; i < index.length; i += 3) {
    const i0 = index[i] * 3, i1 = index[i + 1] * 3, i2 = index[i + 2] * 3;
    const ux = p[i1] - p[i0], uy = p[i1 + 1] - p[i0 + 1], uz = p[i1 + 2] - p[i0 + 2];
    const vx = p[i2] - p[i0], vy = p[i2 + 1] - p[i0 + 1], vz = p[i2 + 2] - p[i0 + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    a += Math.sqrt(cx * cx + cy * cy + cz * cz);
  }
  return a / 2;
}

// A mesh without an index (each triangle its own vertices): vertices equal in every attribute
// are joined, each pointing at the first of them, so the triangles connect and can be simplified.
function weld(count, attrs){
  const bits = attrs.map(a => new Uint32Array(a.array.buffer, a.array.byteOffset, a.array.length));
  const seen = new Map(), index = new Uint32Array(count);
  for (let v = 0; v < count; v++) {
    let key = '';
    for (let k = 0; k < attrs.length; k++) { const s = attrs[k].size, b = bits[k]; for (let c = 0; c < s; c++) key += b[v * s + c] + ','; }
    const first = seen.get(key);
    if (first === undefined) { seen.set(key, v); index[v] = v; } else index[v] = first;
  }
  return index;
}

// Only the vertices the triangles use, renumbered: the simplifier locks vertices that share a
// position with unused ones. `rep` maps the new numbers back to the original vertices.
function compact(index, positions){
  const map = new Int32Array(positions.length / 3).fill(-1), rep = [], ci = new Uint32Array(index.length);
  for (let i = 0; i < index.length; i++) { const v = index[i]; let m = map[v]; if (m < 0) { m = map[v] = rep.length; rep.push(v); } ci[i] = m; }
  const cp = new Float32Array(rep.length * 3);
  for (let u = 0; u < rep.length; u++) { cp[u * 3] = positions[rep[u] * 3]; cp[u * 3 + 1] = positions[rep[u] * 3 + 1]; cp[u * 3 + 2] = positions[rep[u] * 3 + 2]; }
  return { index: ci, positions: cp, rep: Uint32Array.from(rep) };
}

self.onmessage = async (e) => {
  const { id, positions, attrs } = e.data;
  try {
    await MeshoptSimplifier.ready;
    const c = compact(e.data.index || weld(positions.length / 3, attrs), positions);
    const index = c.index, pts = c.positions;
    const scale = MeshoptSimplifier.getScale(pts, 3);
    const full = area(index, pts);
    const levels = [];
    let src = index, error = 0;
    for (const ratio of RATIOS) {
      const target = Math.max(3 * 128, Math.floor(index.length * ratio / 3) * 3);
      if (target >= src.length) continue;
      const [out, err] = MeshoptSimplifier.simplify(src, pts, 3, target, 1, []);
      if (out.length > src.length * 0.7 || out.length < 3) break;   // it no longer gets much simpler
      if (full > 0 && Math.abs(area(out, pts) - full) > full * AREA_TOLERANCE) break;   // thin parts would go
      error += err * scale;
      levels.push({ out, error });
      src = out;
    }
    for (const l of levels) { const o = new Uint32Array(l.out.length); for (let i = 0; i < o.length; i++) o[i] = c.rep[l.out[i]]; l.index = o; delete l.out; }
    self.postMessage({ id, levels }, levels.map(l => l.index.buffer));
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
