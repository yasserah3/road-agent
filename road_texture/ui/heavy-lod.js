// Level of detail for heavy meshes in the 3D tab (View > "Simplify far detail").
// A mesh of many triangles (a wool rug, a sculpted statue) gets simplified copies of itself,
// built once in a worker (heavy-lod-worker.js, meshoptimizer). Each frame, while the view is
// drawn, the simplest copy whose surface strays less than a pixel from the original takes its
// place, and the original is put back right after: picking, selection, exports, captures and
// everything else outside the drawing keep the full mesh. The copies share the original's
// vertex buffers (only a smaller index is added) and its bounds.
export function createHeavyLod(THREE, { minTriangles = 50000, maxPixelError = 1, isOff = () => false } = {}) {
  const data = new WeakMap();        // original geometry -> { key, state: 'queued'|'building'|'ready', levels }
  const built = new Set();           // entries with levels, to free them when the scene changes
  const queue = [];
  let meshes = [], root = null, frame = 0, worker = null, failed = false, busy = null, nextId = 1;
  const sph = new THREE.Sphere(), camPos = new THREE.Vector3();

  const keyOf = g => `${g.attributes.position.version}|${g.index.version}|${g.index.count}`;
  function eligible(o){
    if(!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material)) return false;
    const g = o.geometry;
    if(!g?.isBufferGeometry || !g.index || !g.attributes.position || Object.keys(g.morphAttributes || {}).length) return false;
    if(g.drawRange.start !== 0 || g.drawRange.count < g.index.count) return false;
    if(g.groups.length > 1 || (g.groups.length === 1 && (g.groups[0].start !== 0 || g.groups[0].count < g.index.count))) return false;
    return g.index.count / 3 >= minTriangles;
  }
  function freeLevels(entry){
    for(const l of entry.levels || []){ l.geometry.attributes = {}; l.geometry.dispose(); }   // frees only the added index
    entry.levels = []; built.delete(entry);
  }
  function getWorker(){
    if(worker || failed || typeof Worker === 'undefined') return worker;
    try{
      worker = new Worker(new URL('./heavy-lod-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = e => done(e.data);
      worker.onerror = () => { failed = true; worker = null; busy = null; queue.length = 0; };
    }catch(e){ failed = true; worker = null; }
    return worker;
  }
  function pump(){
    if(busy || !queue.length || !getWorker()) return;
    const g = queue.shift(), entry = data.get(g);
    if(!entry || entry.state !== 'queued') return pump();
    const pos = g.attributes.position, n = pos.count, positions = new Float32Array(n * 3);
    for(let i = 0; i < n; i++){ positions[i * 3] = pos.getX(i); positions[i * 3 + 1] = pos.getY(i); positions[i * 3 + 2] = pos.getZ(i); }
    const index = Uint32Array.from(g.index.array.subarray(0, g.index.count));
    entry.state = 'building';
    busy = { id: nextId++, g, key: entry.key };
    worker.postMessage({ id: busy.id, positions, index }, [positions.buffer, index.buffer]);
  }
  function done(msg){
    const job = busy; busy = null;
    if(!job || msg.id !== job.id){ pump(); return; }
    const g = job.g, entry = data.get(g);
    if(entry && entry.key === job.key && !msg.error){
      if(!g.boundingSphere) g.computeBoundingSphere();
      if(!g.boundingBox) g.computeBoundingBox();
      entry.levels = (msg.levels || []).map(l => {
        const lg = new THREE.BufferGeometry();
        for(const name in g.attributes) lg.setAttribute(name, g.attributes[name]);
        lg.setIndex(new THREE.BufferAttribute(l.index, 1));
        lg.boundingSphere = g.boundingSphere; lg.boundingBox = g.boundingBox;
        lg.name = g.name; lg.userData.heavyLodOf = g;
        return { geometry: lg, error: l.error };
      });
      entry.state = 'ready';
      if(entry.levels.length) built.add(entry);
    }else if(entry && entry.key === job.key) entry.state = 'ready';   // could not simplify: drawn as it is
    pump();
  }
  // Which meshes are heavy, and which need (new) copies: on a new scene, then every 30 frames.
  function scan(target){
    if(target !== root){ for(const e of [...built]) freeLevels(e); queue.length = 0; root = target; }
    meshes = [];
    if(!root) return;
    root.traverse(o => {
      if(!eligible(o)) return;
      meshes.push(o);
      const g = o.geometry, key = keyOf(g);
      let entry = data.get(g);
      if(entry && entry.key === key) return;
      if(entry) freeLevels(entry);                                       // its shape was edited
      entry = { key, state: 'queued', levels: [] };
      data.set(g, entry); queue.push(g);
    });
    pump();
  }
  return {
    // Swap in the copies for this frame; returns the function that puts the originals back.
    apply(target, camera, heightPx){
      if(target !== root || ++frame % 30 === 0) scan(target);
      if(isOff() || !meshes.length || !camera) return null;
      const persp = !!camera.isPerspectiveCamera;
      const k = persp ? heightPx / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))
                      : heightPx * (camera.zoom || 1) / Math.max(1e-6, camera.top - camera.bottom);
      camPos.setFromMatrixPosition(camera.matrixWorld);
      const swapped = [];
      for(const m of meshes){
        const entry = data.get(m.geometry);
        if(!entry || !entry.levels.length) continue;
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
    stats(){
      let ready = 0, tris = 0; for(const m of meshes){ const e = data.get(m.geometry); if(e?.levels.length) ready++; tris += m.geometry.index.count / 3; }
      return { heavy: meshes.length, ready, queued: queue.length + (busy ? 1 : 0), tris };
    },
  };
}
