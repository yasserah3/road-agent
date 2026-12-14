// Draw together, while the view moves, the many small objects that share a material: one three.js
// BatchedMesh per material holds copies of their shapes and draws them all in one call (a few
// hundred calls instead of thousands, which is what costs the CPU each frame). The originals stay
// where they are; they are hidden only for the frame and shown again right after it, so picking,
// editing, outlines, exports and the resting (finished) picture always use them.
// Only plain, opaque, single-material meshes with ordinary materials (or shader hooks marked
// `rtaBatchSafe`) join; a member that changes (material, shape, flags, mirrored) is drawn on its
// own at once and its group is rebuilt later, while the view rests.
// maxTriangles: per object; maxVertices: per batch; maxTotal: vertices copied in all (memory), the
// groups that save the most draw calls first.
// mergeLooks(): materials that look the same (same type, settings and texture images, same compiled
// shader) are drawn together even when they are separate copies (imports make one per object);
// extraKey(material): per-material shader state the app keeps elsewhere (a string, '' if none).
export function createBatchDraw(THREE, { maxTriangles = 10000, maxVertices = 1 << 22, maxTotal = 4e6, isOff = () => false, mergeLooks = () => false, extraKey = () => '' } = {}) {
  const baseHook = THREE.Material.prototype.onBeforeCompile;
  const baseMatRender = THREE.Material.prototype.onBeforeRender;
  const baseRender = THREE.Object3D.prototype.onBeforeRender, baseAfter = THREE.Object3D.prototype.onAfterRender;
  const KINDS = new Set(['MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshLambertMaterial', 'MeshPhongMaterial',
    'MeshBasicMaterial', 'MeshToonMaterial', 'MeshMatcapMaterial', 'MeshNormalMaterial', 'MeshDepthMaterial', 'MeshDistanceMaterial']);
  const plain = m => !!m && !Array.isArray(m) && KINDS.has(m.type) && !m.isShaderMaterial
    && (m.onBeforeCompile === baseHook || m.onBeforeCompile?.rtaBatchSafe === true)
    && (m.onBeforeRender === baseMatRender);
  const drawable = m => plain(m) && m.visible !== false && !m.transparent && !(m.transmission > 0);
  let root = null, groups = new Map(), todo = [], scans = 0, lastApply = 0, applies = 0;

  // What a material looks like, as a string: equal strings draw the same. null: not comparable.
  const SKIP = new Set(['uuid', 'id', 'name', 'userData', 'version', '_listeners', 'onBeforeCompile', 'onBeforeRender', 'customProgramCacheKey', 'rtaProbeHooks', 'needsUpdate']);
  const TEX = ['wrapS', 'wrapT', 'magFilter', 'minFilter', 'anisotropy', 'format', 'internalFormat', 'type', 'colorSpace', 'channel', 'flipY', 'generateMipmaps', 'premultiplyAlpha', 'unpackAlignment', 'matrixAutoUpdate'];
  // Duplicate pictures: each texture image is fingerprinted once by its pixels (texture-hash-worker.js),
  // so the same picture loaded twice counts as one. Until a fingerprint is ready, or when there can be
  // none, the image counts as its own (as before). A changed image (source.version) is fingerprinted again.
  const prints = new WeakMap();   // source -> {version, hash: string | null | undefined while waiting}
  let hasher = null, hashId = 0, hashWait = new Map(), hashing = 0;
  const fnv = (bytes) => { let a = 0x811c9dc5, b = 0x9747b28c; for (let i = 0; i < bytes.length; i++) { const v = bytes[i]; a = Math.imul(a ^ v, 16777619); b = Math.imul(b ^ v, 0x5bd1e995); b ^= b >>> 13; } return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36); };
  function printOf(source) {
    if (!source) return null;
    const p = prints.get(source);
    if (p && p.version === source.version) return p.hash || null;
    const rec = { version: source.version, hash: undefined };
    prints.set(source, rec);
    const img = source.data;
    const done = h => { rec.hash = h || null; if (h) scans = 0; };   // scans = 0: regroup on the next idle call
    try {
      if (img && ArrayBuffer.isView(img.data) && img.width > 0) {   // DataTexture: hash its numbers here (small ones only)
        done(img.data.byteLength <= (8 << 20) ? 'd' + img.width + 'x' + img.height + 'x' + (img.depth || 1) + ':' + img.data.constructor.name + ':' + fnv(new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength)) : null);
      } else if (typeof createImageBitmap === 'function' && typeof Worker === 'function' && img && img.width > 0 && img.height > 0
        && ((typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) || (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement && img.complete))) {
        hashing++;
        createImageBitmap(img, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).then(bmp => {
          hasher ||= new Worker(new URL('./texture-hash-worker.js', import.meta.url));
          hasher.onmessage ||= e => { const f = hashWait.get(e.data.id); hashWait.delete(e.data.id); f?.(e.data.hash); };
          const id = ++hashId;
          hashWait.set(id, h => { hashing--; done(h ? 'i' + h : null); });
          hasher.postMessage({ id, bmp }, [bmp]);
        }).catch(() => { hashing--; done(null); });
      } else done(null);   // canvases, videos, cube maps: only the same image
    } catch { done(null); }
    return null;
  }
  // raw: textures by their own image (source.uuid), not the pixel fingerprint: what the material itself
  // holds, used to notice a material that really changed (a fingerprint arriving is not a change).
  function valueKey(v, raw = false) {
    if (v === null || v === undefined || typeof v !== 'object') return typeof v === 'function' ? null : String(v);
    if (v.isTexture) {
      if (v.isVideoTexture || v.isCanvasTexture || v.isRenderTargetTexture || v.isFramebufferTexture) return 't' + v.id;   // live pictures: only the same one
      return 's' + ((raw ? null : printOf(v.source)) || v.source?.uuid || v.uuid) + ':' + TEX.map(k => v[k]).join(',') + ':' + v.offset.toArray() + ':' + v.repeat.toArray() + ':' + v.center.toArray()
        + ':' + v.rotation + (v.matrixAutoUpdate ? '' : ':' + v.matrix.toArray());
    }
    if (v.isColor) return v.r + ',' + v.g + ',' + v.b;
    if (v.isVector2 || v.isVector3 || v.isVector4 || v.isEuler || v.isQuaternion || v.isMatrix3 || v.isMatrix4) return v.toArray().join(',');
    if (Array.isArray(v)) return v.every(x => x === null || typeof x !== 'object') ? '[' + v.join(',') + ']' : v.length ? null : '[]';   // numbers (iridescenceThicknessRange) compare; clipping planes only when there are none
    try { const j = JSON.stringify(v); return j && j.length < 2000 ? j : null; } catch { return null; }
  }
  // The look as a list of 'name=value' parts; null with the name of what cannot be compared.
  function partsOf(mat, raw = false) {
    let extra;
    try { extra = extraKey(mat); } catch { extra = null; }
    if (extra === null) return { parts: null, blocker: 'shader state' };
    const parts = ['type=' + mat.type, 'shader=' + String(mat.customProgramCacheKey()), 'extra=' + extra];
    for (const k of Object.keys(mat).sort()) {
      if (SKIP.has(k)) continue;
      const v = valueKey(mat[k], raw);
      if (v === null) return { parts: null, blocker: k };
      parts.push(k + '=' + v);
    }
    return { parts };
  }
  function lookOf(mat, raw = false) {
    const { parts } = partsOf(mat, raw);
    return parts ? parts.join('|') : null;
  }
  const matKey = (mat, raw = false) => (mergeLooks() && lookOf(mat, raw)) || 'm' + mat.id;

  function signature(g) {
    if (!g?.isBufferGeometry || !g.attributes.position || Object.keys(g.morphAttributes || {}).length) return null;
    const total = g.index ? g.index.count : g.attributes.position.count;
    if (!total || total / 3 > maxTriangles || g.drawRange.start !== 0 || g.drawRange.count < total) return null;
    if (g.index && (g.index.isInterleavedBufferAttribute || !g.index.array)) return null;
    const parts = [];
    for (const name in g.attributes) {
      const a = g.attributes[name];
      if (!a?.array || a.isInterleavedBufferAttribute || a.isInstancedBufferAttribute) return null;
      parts.push(name + ':' + a.itemSize + ':' + (a.normalized ? 1 : 0) + ':' + a.array.constructor.name);
    }
    return parts.sort().join(',') + (g.index ? '|i' : '|n');
  }
  // The buffers (and their versions) a member was copied from: any change and it is drawn on its own.
  const buffersOf = g => { const b = [g.index]; for (const name in g.attributes) b.push(g.attributes[name]); return b; };
  const versionsOf = b => b.map(a => a ? a.version : -1);
  const same = (mem, g) => {
    if (g !== mem.geo) return false;
    let k = 1;
    if (g.index !== mem.bufs[0] || (g.index && g.index.version !== mem.vers[0])) return false;
    for (const name in g.attributes) { const a = g.attributes[name]; if (a !== mem.bufs[k] || a.version !== mem.vers[k]) return false; k++; }
    return k === mem.bufs.length && g.drawRange.start === 0 && g.drawRange.count >= mem.total;
  };
  // Why a mesh cannot join (for the fps probe); the order follows keyOf.
  function reason(m) {
    if (m.isInstancedMesh) return 'instanced';
    if (m.isSkinnedMesh || m.morphTargetInfluences?.length) return 'animated';
    if (m.onBeforeRender !== baseRender || m.onAfterRender !== baseAfter) return 'own draw hook';
    const mat = m.material;
    if (Array.isArray(mat)) return 'several materials';
    if (!mat || !KINDS.has(mat.type) || mat.isShaderMaterial) return 'custom shader';
    if (mat.onBeforeCompile !== baseHook && mat.onBeforeCompile?.rtaBatchSafe !== true) return 'material shader hook';
    if (mat.onBeforeRender !== baseMatRender) return 'material draw hook';
    if (mat.transparent || mat.transmission > 0) return 'transparent';
    if (m.matrixWorld.determinant() <= 0) return 'mirrored';
    const g = m.geometry, total = g?.index ? g.index.count : g?.attributes?.position?.count || 0;
    if (total / 3 > maxTriangles) return 'over ' + (maxTriangles / 1000) + 'k tris';
    if (!signature(g)) return 'geometry layout';
    return 'other';
  }
  function keyOf(m) {
    if (!m.isMesh || m.isInstancedMesh || m.isBatchedMesh || m.isSkinnedMesh || m.morphTargetInfluences?.length) return null;
    if (m.onBeforeRender !== baseRender || m.onAfterRender !== baseAfter || m.userData?.webSelectionOverlay || m.userData?.reflectionProbeHelper) return null;
    if (!drawable(m.material) || (m.customDepthMaterial && !plain(m.customDepthMaterial)) || (m.customDistanceMaterial && !plain(m.customDistanceMaterial))) return null;
    if (m.matrixWorld.determinant() <= 0) return null;   // mirrored: three turns its faces round per object
    const sig = signature(m.geometry);
    if (!sig) return null;
    return [matKey(m.material), m.customDepthMaterial?.id || 0, m.customDistanceMaterial?.id || 0, m.castShadow ? 1 : 0, m.receiveShadow ? 1 : 0,
      m.frustumCulled ? 1 : 0, m.renderOrder, m.layers.mask, sig].join('|');
  }
  function free(group) { group.batch?.dispose(); group.batch = null; group.members = []; }
  function clear() { for (const g of groups.values()) free(g); groups.clear(); todo = []; }

  // Which meshes share what: groups whose members changed are queued for (re)building.
  function scan(target) {
    if (target !== root) { clear(); root = target; }
    if (!root) return;
    const found = new Map();
    root.traverse(m => { const k = keyOf(m); if (k) { let list = found.get(k); if (!list) found.set(k, list = []); list.push(m); } });
    const next = new Map();
    for (const [key, list] of found) {
      if (list.length < 2) continue;
      let chunk = [], verts = 0, n = 0;
      const flush = () => { if (chunk.length > 1) next.set(key + '#' + n++, chunk); chunk = []; verts = 0; };
      const seen = new Set();
      for (const m of list) {
        const v = seen.has(m.geometry) ? 0 : m.geometry.attributes.position.count;
        if (verts + v > maxVertices) { flush(); seen.clear(); }
        if (!seen.has(m.geometry)) { seen.add(m.geometry); verts += m.geometry.attributes.position.count; }
        chunk.push(m);
      }
      flush();
    }
    let room = maxTotal;
    for (const [key, list] of [...next].sort((a, b) => b[1].length - a[1].length)) {
      const verts = [...new Set(list.map(m => m.geometry))].reduce((n, g) => n + g.attributes.position.count, 0);
      if (verts > room) next.delete(key); else room -= verts;
    }
    for (const [key, g] of groups) if (!next.has(key)) { free(g); groups.delete(key); }
    todo = [];
    for (const [key, list] of next) {
      const id = list.map(m => m.id + ':' + m.geometry.id).join(',');
      let g = groups.get(key);
      if (!g) groups.set(key, g = { key, id: '', members: [], batch: null, dirty: true, list });
      if (g.id !== id || g.dirty || !g.batch) { g.list = list; g.id = id; g.dirty = true; todo.push(g); }
    }
  }
  function build(g) {
    free(g);
    const list = g.list.filter(m => keyOf(m) && g.key.startsWith(keyOf(m) + '#'));
    g.dirty = false;
    if (list.length < 2) return;
    const geos = new Map();
    let verts = 0, index = 0;
    for (const m of list) if (!geos.has(m.geometry)) { geos.set(m.geometry, -1); verts += m.geometry.attributes.position.count; index += m.geometry.index ? m.geometry.index.count : 0; }
    const first = list[0], batch = new THREE.BatchedMesh(list.length, verts, index, first.material);
    batch.name = 'rta-batch'; batch.userData.rtaBatch = true;
    batch.castShadow = first.castShadow; batch.receiveShadow = first.receiveShadow;
    batch.customDepthMaterial = first.customDepthMaterial; batch.customDistanceMaterial = first.customDistanceMaterial;
    batch.renderOrder = first.renderOrder; batch.layers.mask = first.layers.mask;
    batch.frustumCulled = false; batch.perObjectFrustumCulled = first.frustumCulled;
    batch.matrixAutoUpdate = false; batch.matrixWorldAutoUpdate = false;
    for (const geo of geos.keys()) geos.set(geo, batch.addGeometry(geo));
    g.stale = null;
    g.looks = new Map();   // each member's material and what it looked like (copies that look the same share a batch)
    for (const m of list) if (!g.looks.has(m.material)) g.looks.set(m.material, matKey(m.material, true));   // checked while moving: a real change only
    for (const m of list) {
      const inst = batch.addInstance(geos.get(m.geometry));
      batch.setMatrixAt(inst, m.matrixWorld);
      const bufs = buffersOf(m.geometry);
      g.members.push({ mesh: m, mat: m.material, geo: m.geometry, bufs, vers: versionsOf(bufs), inst, e: m.matrixWorld.elements.slice(),
        total: m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count, shown: true });
    }
    g.batch = batch; g.material = first.material; g.depth = first.customDepthMaterial; g.distance = first.customDistanceMaterial;
    g.flags = [first.castShadow, first.receiveShadow, first.frustumCulled, first.renderOrder, first.layers.mask];
  }

  return {
    // While the camera is still: look for changes now and then, and build a few groups (ms per call).
    idle(target, ms = 6) {
      if (isOff()) { if (groups.size) clear(); return; }
      if (target !== root || ++scans % 60 === 1) scan(target);
      const t0 = performance.now();
      while (todo.length && performance.now() - t0 < ms) build(todo.shift());
    },
    // The meshes a built batch draws and how many share its draw call (the frame cost view divides it among them).
    shared() { const m = new Map(); for (const g of groups.values()) if (g.batch && !g.dirty) for (const mem of g.members) m.set(mem.mesh, g.members.length); return m; },
    // Hides the members drawn by a batch for this frame; returns the function that shows them again.
    apply(target, scene) {
      if (isOff() || target !== root || !root || !scene || !groups.size) return null;
      let live = !!root.parent;
      for (let p = root; live && p; p = p.parent) live = p.visible && (p.parent || p === scene);
      if (!live) return null;
      root.updateMatrixWorld();
      // A material copy edited since its group was built no longer looks like the others: checked when
      // the view starts moving (and now and then while it moves), not every frame (it costs).
      const now = performance.now(), check = now - lastApply > 150 || ++applies % 30 === 0;
      lastApply = now;
      const hidden = [], added = [];
      for (const g of groups.values()) {
        const b = g.batch;
        if (!b || g.dirty) continue;
        const mat = g.material;
        if (!drawable(mat) || (g.depth && !plain(g.depth)) || (g.distance && !plain(g.distance))) { g.dirty = true; todo.push(g); continue; }
        if (check && g.looks.size > 1) {
          // A copy is drawn on its own (until the group is rebuilt at rest) once it no longer looks like the
          // batch's material. Only when something changed (the copy or the batch's material): a change made to
          // every copy alike (a shader hook added to all, a picture fingerprint arriving) keeps the batch.
          const matNow = matKey(mat, true), matChanged = matNow !== g.looks.get(mat);
          let matLook = null, newStale = false;
          for (const [m2, key] of g.looks) {
            if (m2 === mat || g.stale?.has(m2)) continue;
            const now = matKey(m2, true);
            if (!drawable(m2) || ((matChanged || now !== key) && matKey(m2) !== (matLook ??= matKey(mat)))) { (g.stale ||= new Set()).add(m2); newStale = true; }
            else if (now !== key) g.looks.set(m2, now);
          }
          if (matChanged) g.looks.set(mat, matNow);
          if (newStale && !g.dirty) { g.dirty = true; todo.push(g); }
        }
        let shown = 0;
        for (const mem of g.members) {
          const m = mem.mesh;
          let visible = m.visible, p = m.parent;
          while (p && p !== root) { visible = visible && p.visible; p = p.parent; }
          const ok = p === root && m.material === mem.mat && !g.stale?.has(mem.mat) && m.customDepthMaterial === g.depth && m.customDistanceMaterial === g.distance
            && m.castShadow === g.flags[0] && m.receiveShadow === g.flags[1] && m.frustumCulled === g.flags[2] && m.renderOrder === g.flags[3]
            && m.layers.mask === g.flags[4] && m.onBeforeRender === baseRender && m.onAfterRender === baseAfter
            && same(mem, m.geometry) && m.matrixWorld.determinant() > 0;
          if (!ok && !g.dirty) { g.dirty = true; todo.push(g); }
          const draw = ok && visible;
          if (draw !== mem.shown) { b.setVisibleAt(mem.inst, draw); mem.shown = draw; }
          if (!draw) continue;
          const e = m.matrixWorld.elements, s = mem.e;
          for (let i = 0; i < 16; i++) if (e[i] !== s[i]) { b.setMatrixAt(mem.inst, m.matrixWorld); for (let j = 0; j < 16; j++) s[j] = e[j]; break; }
          m.visible = false; hidden.push(m); shown++;
        }
        if (shown) { scene.add(b); added.push(b); }
      }
      if (!hidden.length && !added.length) return null;
      return () => { for (const m of hidden) m.visible = true; for (const b of added) b.removeFromParent(); };
    },
    stats() {
      let built = 0, members = 0;
      for (const g of groups.values()) if (g.batch) { built++; members += g.members.length; }
      return { groups: groups.size, built, members, queued: todo.length, mergeLooks: !!mergeLooks() };
    },
    // How many materials the visible meshes under target use, and how many different looks they are.
    looks(target) {
      const mats = new Set(), looks = new Set();
      target?.traverseVisible(m => { if (m.isMesh && !m.isBatchedMesh) for (const x of [].concat(m.material || [])) mats.add(x); });
      // Also: which setting keeps the most materials apart (looks left if it were ignored), and why
      // some cannot be compared at all.
      const lists = [], notPlain = {}, blockers = {};
      for (const x of mats) {
        if (!plain(x)) { const r = Array.isArray(x) ? 'several materials' : !KINDS.has(x.type) || x.isShaderMaterial ? 'custom shader ' + x.type : x.onBeforeRender !== baseMatRender ? 'material draw hook' : 'material shader hook'; notPlain[r] = (notPlain[r] || 0) + 1; looks.add('m' + x.id); continue; }
        const { parts, blocker } = partsOf(x);
        if (!parts) { blockers[blocker] = (blockers[blocker] || 0) + 1; looks.add('m' + x.id); continue; }
        looks.add(parts.join('|')); lists.push(parts);
      }
      const names = new Set(); for (const l of lists) for (const q of l) names.add(q.slice(0, q.indexOf('=')));
      const apart = [];
      for (const n of names) {
        const set = new Set(); for (const l of lists) set.add(l.filter(q => !q.startsWith(n + '=')).join('|'));
        if (set.size < lists.length) apart.push({ name: n, looks: set.size });
      }
      apart.sort((a, b) => a.looks - b.looks);
      return { materials: mats.size, looks: looks.size, comparable: lists.length, notPlain, blockers, apart: apart.slice(0, 6), comparingPictures: hashing };
    },
    // Counts of the visible meshes under target by why they are not drawn together.
    why(target) {
      const out = { off: !!isOff() };
      const shared = new Map();
      target?.traverseVisible(m => {
        if (!m.isMesh || m.isBatchedMesh) return;
        const k = keyOf(m);
        if (k) { shared.set(k, (shared.get(k) || 0) + 1); return; }
        const r = reason(m);
        out[r] = (out[r] || 0) + 1;
      });
      for (const n of shared.values()) if (n < 2) out['alone with its material'] = (out['alone with its material'] || 0) + 1; else out.joinable = (out.joinable || 0) + n;
      return out;
    },
    dispose() { clear(); root = null; }   // fingerprints (and the hashing worker) are kept: pictures are not compared twice
  };
}
