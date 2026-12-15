// Level of detail for heavy meshes in the 3D tab (View > "Simplify far detail").
// A mesh of many triangles (a wool rug, a sculpted statue) gets simplified copies of itself,
// built once in a worker (heavy-lod-worker.js, meshoptimizer). Each frame, while the view is
// drawn, the simplest copy whose surface strays less than half a pixel from the original takes its
// place, and the original is put back right after: picking, selection, exports, captures and
// everything else outside the drawing keep the full mesh. The copies share the original's
// vertex buffers (only a smaller index is added) and its bounds. A copy is kept only while it
// has the original's surface area (thin parts such as strands are never thinned out), and is
// dropped at once when the mesh's shape changes.
export function createHeavyLod(THREE, { minTriangles = 50000, maxPixelError = 0.5, isOff = () => false } = {}) {
  const data = new WeakMap();        // original geometry -> { key, state: 'queued'|'building'|'ready', levels }
  const built = new Set();           // entries with levels, to free them when the scene changes
  const queue = [];
  let meshes = [], root = null, frame = 0, pool = null, failed = '', nextId = 1;
  const sph = new THREE.Sphere(), camPos = new THREE.Vector3();

  const triCount = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
  // The shape a set of copies was made from: the same position and index buffers, unchanged.
  const same = (entry, g) => entry.pos === g.attributes.position && entry.pv === g.attributes.position.version
    && entry.idx === g.index && (!g.index || entry.iv === g.index.version);
  const newEntry = g => ({ g, pos: g.attributes.position, pv: g.attributes.position.version, idx: g.index, iv: g.index?.version, state: 'queued', levels: [] });
  function eligible(o){
    if(!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material)) return false;
    const g = o.geometry;
    if(!g?.isBufferGeometry || !g.attributes.position || Object.keys(g.morphAttributes || {}).length) return false;
    const n = triCount(g) * 3;
    if(g.drawRange.start !== 0 || g.drawRange.count < n) return false;
    if(g.groups.length > 1 || (g.groups.length === 1 && (g.groups[0].start !== 0 || g.groups[0].count < n))) return false;
    return n / 3 >= minTriangles;
  }
  function freeLevels(entry){
    for(const l of entry.levels || []){ l.geometry.attributes = {}; l.geometry.dispose(); }   // frees only the added index
    entry.levels = []; built.delete(entry);
  }
  // Up to 3 workers, each simplifying one mesh at a time.
  function getPool(){
    if(pool || failed || typeof Worker === 'undefined') return pool;
    try{
      const n = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 2));
      pool = Array.from({ length: n }, () => {
        const slot = { w: new Worker(new URL('./heavy-lod-worker.js', import.meta.url), { type: 'module' }), job: null };
        slot.w.onmessage = e => done(slot, e.data);
        slot.w.onerror = e => {                                          // the worker could not start or crashed
          failed = 'worker: ' + (e?.message || 'could not start'); e?.preventDefault?.();
          for(const s of pool || []){ if(s.job) s.job.entry.state = 'ready', s.job.entry.why = failed; try{ s.w.terminate(); }catch(_){} }
          pool = null; queue.length = 0;
        };
        return slot;
      });
    }catch(e){ failed = 'worker: ' + (e?.message || e); pool = null; }
    return pool;
  }
  function pump(){
    if(!queue.length || !getPool()) return;
    const slot = pool.find(s => !s.job); if(!slot) return;
    const g = queue.shift(), entry = data.get(g);
    if(!entry || entry.state !== 'queued') return pump();
    const copy = a => { const n = a.count, size = Math.min(4, a.itemSize), out = new Float32Array(n * size), get = ['getX', 'getY', 'getZ', 'getW'];
      for(let c = 0; c < size; c++){ const f = get[c]; for(let i = 0; i < n; i++) out[i * size + c] = a[f](i); } return { array: out, size }; };
    const positions = copy(g.attributes.position).array;
    const index = g.index ? Uint32Array.from(g.index.array.subarray(0, g.index.count)) : null;
    // without an index, vertices equal in every attribute are joined in the worker
    const attrs = index ? null : Object.values(g.attributes).map(copy);
    entry.state = 'building';
    slot.job = { id: nextId++, g, entry };
    const transfer = [positions.buffer]; if(index) transfer.push(index.buffer); if(attrs) for(const a of attrs) transfer.push(a.array.buffer);
    slot.w.postMessage({ id: slot.job.id, positions, index, attrs }, transfer);
    pump();                                                              // the next free worker
  }
  function done(slot, msg){
    const job = slot.job; slot.job = null;
    if(!job || msg.id !== job.id){ pump(); return; }
    const g = job.g, entry = data.get(g);
    if(entry === job.entry && same(entry, g) && !msg.error){
      if(!g.boundingSphere) g.computeBoundingSphere();
      if(!g.boundingBox) g.computeBoundingBox();
      entry.levels = (msg.levels || []).map(l => {
        const lg = new THREE.BufferGeometry();
        lg.attributes = g.attributes;                                    // the same buffers, even if one is replaced later
        lg.setIndex(new THREE.BufferAttribute(l.index, 1));
        lg.boundingSphere = g.boundingSphere; lg.boundingBox = g.boundingBox;
        lg.name = g.name; lg.userData.heavyLodOf = g;
        return { geometry: lg, error: l.error };
      });
      entry.state = 'ready'; entry.why = msg.why || '';
      if(entry.levels.length) built.add(entry);
    }else if(entry === job.entry){ entry.state = 'ready'; entry.why = msg.error ? 'failed: ' + msg.error : 'changed'; }   // drawn as it is
    pump();
  }
  // Which meshes are heavy, and which need (new) copies: on a new scene, then every 30 frames.
  function scan(target){
    if(target !== root){ for(const e of [...built]){ freeLevels(e); data.delete(e.g); } queue.length = 0; root = target; }
    meshes = [];
    if(!root) return;
    root.traverse(o => {
      if(!eligible(o)) return;
      meshes.push(o);
      const g = o.geometry;
      let entry = data.get(g);
      if(entry && same(entry, g)) return;
      if(entry) freeLevels(entry);                                       // its shape was edited
      entry = newEntry(g);
      data.set(g, entry); queue.push(g);
    });
    pump();
  }
  return {
    // Swap in the copies for this frame; returns the function that puts the originals back.
    apply(target, camera, heightPx){
      if(isOff()) return null;                                           // nothing scanned or built while off
      if(target !== root || ++frame % 30 === 0) scan(target);
      if(!meshes.length || !camera) return null;
      const persp = !!camera.isPerspectiveCamera;
      const k = persp ? heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))
                      : heightPx * (camera.zoom || 1) / Math.max(1e-6, camera.top - camera.bottom);
      camPos.setFromMatrixPosition(camera.matrixWorld);
      const swapped = [];
      for(const m of meshes){
        const entry = data.get(m.geometry);
        if(!entry || !entry.levels.length || !same(entry, m.geometry)) continue;   // edited: the full mesh until rebuilt
        const bs = m.geometry.boundingSphere; if(!bs) continue;
        sph.copy(bs).applyMatrix4(m.matrixWorld);
        const pxPerUnit = persp ? k / Math.max(camera.near, sph.center.distanceTo(camPos) - sph.radius) : k;
        const scale = m.matrixWorld.getMaxScaleOnAxis();
        let pick = null;
        for(const l of entry.levels){ if(l.error * scale * pxPerUnit <= maxPixelError) pick = l; else break; }
        if(pick){ swapped.push(m, m.geometry); m.geometry = pick.geometry; }
      }
      if(!swapped.length) return null;
      return () => { for(let i = 0; i < swapped.length; i += 2) swapped[i].geometry = swapped[i + 1]; };
    },
    // For the frame cost report: true when the mesh has simpler copies, false when it was looked at and has none
    // (none kept its look), null when it is not one of the heavy meshes or not looked at yet.
    simplerOf(m){ const e = data.get(m.geometry); return !e ? null : e.levels.length ? true : e.state === 'ready' ? false : null; },
    // Frees every simpler copy (graphics memory too), e.g. while meshlets draw the heavy meshes instead.
    release(){ for(const e of [...built]){ freeLevels(e); data.delete(e.g); } queue.length = 0; meshes = []; },
    stats(){
      let ready = 0, tris = 0, waiting = 0; const why = {};
      for(const m of meshes){
        const e = data.get(m.geometry); tris += triCount(m.geometry);
        if(e?.levels.length) ready++;
        else if(!e || e.state !== 'ready') waiting++;
        else { const k = e.why || 'no simpler'; why[k] = (why[k] || 0) + 1; }
      }
      return { heavy: meshes.length, ready, queued: waiting, tris, why, failed };
    },
  };
}
