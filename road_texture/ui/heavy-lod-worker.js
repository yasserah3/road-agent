// Simplified levels of one heavy mesh (heavy-lod.js), off the main thread: meshoptimizer's
// simplifier, each level from the one before. Errors are in the mesh's own units, summed
// over the levels (an upper bound of how far a level's surface strays from the original).
import { MeshoptSimplifier } from './vendor/meshoptimizer/meshopt_simplifier.js';

const RATIOS = [0.25, 0.06, 0.015, 0.004];

self.onmessage = async (e) => {
  const { id, positions, index } = e.data;
  try {
    await MeshoptSimplifier.ready;
    const scale = MeshoptSimplifier.getScale(positions, 3);
    const levels = [];
    let src = index, error = 0;
    for (const ratio of RATIOS) {
      const target = Math.max(3 * 128, Math.floor(index.length * ratio / 3) * 3);
      if (target >= src.length) continue;
      const [out, err] = MeshoptSimplifier.simplify(src, positions, 3, target, 1, []);
      if (out.length > src.length * 0.7 || out.length < 3) break;   // it no longer gets much simpler
      error += err * scale;
      levels.push({ index: out, error });
      src = out;
    }
    self.postMessage({ id, levels }, levels.map(l => l.index.buffer));
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
