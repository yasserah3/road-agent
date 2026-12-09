// Meshlet cluster-DAG builder worker: runs the meshoptimizer-based hierarchy build off the main
// thread so a large scene builds in parallel without waiting on (or freezing) the 3D render loop.
import { MeshoptSimplifier } from './vendor/meshoptimizer/meshopt_simplifier.js';
import { buildGroupDAG } from './meshlet-lod.js';

self.onmessage = async (e) => {
  const { id, posArr, slices, clusterTris, maxLevels } = e.data || {};
  try {
    await MeshoptSimplifier.ready;
    const parts = [];
    const transfer = [];
    for (const s of slices) {
      const clusters = await buildGroupDAG(posArr, s.indices, clusterTris, maxLevels, null, Infinity);
      if (!clusters) continue;
      for (const c of clusters) transfer.push(c.indices.buffer);
      parts.push({ materialIndex: s.materialIndex, sliceLength: s.indices.length, clusters });
    }
    self.postMessage({ id, parts }, transfer);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) });
  }
};
