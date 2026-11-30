// Off-thread MeshBVH builder for three-gpu-pathtracer's setBVHWorker().
// Keeps large scenes (hundreds of objects) responsive while building the ray-tracing BVH.
import { MeshBVH } from 'three-mesh-bvh';

export function createBVHWorker() {
  let workerURLPromise = null;
  const getWorkerURL = () => {
    if (workerURLPromise) return workerURLPromise;
    workerURLPromise = (async () => {
      const coreURL = new URL('./vendor/three/three.core.min.js', import.meta.url).href;
      const threeURL = new URL('./vendor/three/three.module.min.js', import.meta.url).href;
      const bvhURL = new URL('./vendor/three-mesh-bvh/index.module.js', import.meta.url).href;
      const [threeSrc, bvhSrc] = await Promise.all([
        fetch(threeURL).then(r => { if (!r.ok) throw new Error('Failed to load Three.js for BVH worker'); return r.text(); }),
        fetch(bvhURL).then(r => { if (!r.ok) throw new Error('Failed to load three-mesh-bvh for BVH worker'); return r.text(); }),
      ]);
      const threeBlobURL = URL.createObjectURL(new Blob([threeSrc.replaceAll('./three.core.min.js', coreURL)], { type: 'text/javascript' }));
      const bvhBlobURL = URL.createObjectURL(new Blob([bvhSrc.replace(/from\s+['"]three['"]/g, `from ${JSON.stringify(threeBlobURL)}`)], { type: 'text/javascript' }));
      const workerCode = `
        import { BufferGeometry, BufferAttribute } from ${JSON.stringify(threeBlobURL)};
        import { MeshBVH } from ${JSON.stringify(bvhBlobURL)};
        self.onmessage = ({ data }) => {
          try {
            const geo = new BufferGeometry();
            geo.setAttribute('position', new BufferAttribute(data.position, 3));
            if (data.index) geo.setIndex(new BufferAttribute(data.index, 1));
            const opts = { ...data.options, onProgress: p => self.postMessage({ type: 'progress', progress: p }) };
            const bvh = new MeshBVH(geo, opts);
            const serialized = MeshBVH.serialize(bvh, { cloneBuffers: false });
            const transfer = serialized.roots.map(r => r.buffer);
            if (serialized.index?.buffer) transfer.push(serialized.index.buffer);
            self.postMessage({ type: 'done', serialized }, transfer);
          } catch (err) {
            self.postMessage({ type: 'error', message: err?.message || String(err) });
          }
        };
      `;
      return URL.createObjectURL(new Blob([workerCode], { type: 'text/javascript' }));
    })();
    return workerURLPromise;
  };

  return {
    async generate(geometry, options = {}) {
      const url = await getWorkerURL();
      const worker = new Worker(url, { type: 'module' });
      const { onProgress, ...serialOpts } = options || {};
      const posArr = new Float32Array(geometry.attributes.position.array);
      const idxAttr = geometry.index;
      const idxArr = idxAttr ? (idxAttr.array instanceof Uint32Array ? new Uint32Array(idxAttr.array) : new Uint16Array(idxAttr.array)) : null;
      const transfer = [posArr.buffer];
      if (idxArr) transfer.push(idxArr.buffer);
      return await new Promise((resolve, reject) => {
        worker.onmessage = ({ data }) => {
          if (data.type === 'progress') onProgress?.(data.progress);
          else if (data.type === 'done') {
            worker.terminate();
            try {
              const bvh = MeshBVH.deserialize(data.serialized, geometry, { setIndex: false });
              if (data.serialized.index && geometry.index) geometry.index.array.set(data.serialized.index);
              resolve(bvh);
            } catch (e) { reject(e); }
          } else if (data.type === 'error') {
            worker.terminate();
            reject(new Error(data.message));
          }
        };
        worker.onerror = err => { worker.terminate(); reject(new Error(err?.message || 'BVH worker failed')); };
        worker.postMessage({ position: posArr, index: idxArr, options: serialOpts }, transfer);
      });
    },
    dispose() {},
  };
}
