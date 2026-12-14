// Frame cost view (console "fps heat"): every object of the scene drawn from green (cheap) to red (costly) by
// what it adds to a frame, with a legend bar, the scene's total, the object under the mouse (the middle of
// the view while walking) and the heaviest objects. Each object's cost is worked out from what the graphics
// card does for it in a moving frame: its draw calls (CPU, shared when look-alike objects are drawn
// together), its triangles (in view, and again for each shadow picture it is drawn into) and the pixels it
// really covers (an ID picture of the view, read back a few frames later so nothing waits) times how heavy
// its material is. These are milliseconds of a mid-range card, scaled to this computer once: the scene is
// timed with and without its objects when the view is turned on ("fps heat measure" times it again).
// Nothing in the scene changes: the colours are swapped in for the frame only.
const CPU_DRAW = .012, TRI = 4e-7, PX = 2.5e-7, LOW = .05, HIGH = 2, BUCKETS = 16, ID_W = 240;
const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'displacementMap', 'lightMap', 'clearcoatNormalMap'];

export function createPerfHeat(THREE, { renderer, host, objectOf, weightOf = () => 1, shared = () => null, sunPasses = () => 0, onChange = () => {} }) {
  const gl = renderer.getContext();
  const frustum = new THREE.Frustum(), mat4 = new THREE.Matrix4(), sphere = new THREE.Sphere(), size = new THREE.Vector2(), lp = new THREE.Vector3();
  let on = false, parts = false, k = 1, base = 0, calibrated = false, measuring = false;
  let rows = [], byMesh = new Map(), objects = [], frameMs = 0, lastStats = 0, lastId = 0, statsDirty = true, colours = new Map();
  let coverage = new Map(), idRT = null, pbo = null, fence = null, pend = null, ids = null, ui = null, mouse = null, lastUi = 0, waiters = [];
  let idStale = true, statsStale = false, calWait = 0;

  // ---- costs
  const trisOf = m => {
    const g = m.geometry; if (!g?.attributes?.position) return 0;
    const n = g.index ? g.index.count : g.attributes.position.count, dr = g.drawRange;
    const c = Math.max(0, Math.min(n - dr.start, dr.count === Infinity ? n : dr.count));
    return c / 3 * (m.isInstancedMesh ? m.count : 1);
  };
  const drawsOf = m => Array.isArray(m.material) && m.geometry?.groups?.length ? m.geometry.groups.filter(g => m.material[g.materialIndex]).length : 1;
  function weight(m) {
    if (!m) return 0;
    let w = m.isMeshPhysicalMaterial ? 1.6 : m.isMeshStandardMaterial ? 1 : m.isMeshPhongMaterial ? .7 : m.isMeshLambertMaterial ? .5 : m.isMeshBasicMaterial ? .3 : m.isShaderMaterial ? 1 : .8;
    if (m.isMeshPhysicalMaterial) w += (m.transmission > 0 ? 1.5 : 0) + (m.clearcoat > 0 ? .3 : 0) + (m.sheen > 0 ? .3 : 0) + (m.iridescence > 0 ? .3 : 0);
    for (const k2 of MAPS) if (m[k2]) w += .06;
    return w * (m.transparent ? 1.3 : 1) * (weightOf(m) || 1);
  }
  function collect(scene, camera) {
    const list = [], lights = [];
    scene.traverseVisible(o => {
      if (o.isLight) { if (o.castShadow && o.intensity > 0 && (o.isPointLight || o.isSpotLight) && o.shadow?.autoUpdate !== false) lights.push(o); return; }
      if (!o.isMesh || o.isBatchedMesh || !camera.layers.test(o.layers)) return;
      const ob = objectOf(o); if (ob) list.push({ mesh: o, ob });
    });
    return { list, lights };
  }
  // per mesh: { main, frag, shadow } in reference milliseconds (main + the shadows lamps redraw every frame = what the timing sees)
  function costs(scene, camera) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(mat4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    renderer.getDrawingBufferSize(size);
    const { list, lights } = collect(scene, camera), sh = shared(), shadows = renderer.shadowMap.enabled, sun = shadows ? sunPasses() : 0, px = size.x * size.y;
    for (const r of list) {
      const m = r.mesh, mats = [].concat(m.material || []), tris = trisOf(m), draws = drawsOf(m), cpu = CPU_DRAW * draws / (sh?.get(m) || 1);
      const inView = !m.frustumCulled || frustum.intersectsObject(m);
      let lamp = 0;
      if (shadows && m.castShadow && lights.length) {
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        sphere.copy(m.geometry.boundingSphere).applyMatrix4(m.matrixWorld);
        for (const L of lights) if (!(L.distance > 0) || L.getWorldPosition(lp).distanceTo(sphere.center) < L.distance + sphere.radius) lamp += L.isPointLight ? 6 : 1;
      }
      const w = mats.length ? mats.reduce((a, x) => a + weight(x), 0) / mats.length : 0;
      r.tris = tris; r.draws = draws; r.px = (coverage.get(m) || 0) * px;
      r.main = inView ? cpu + TRI * tris : 0;
      r.frag = r.px * PX * w * (m.receiveShadow && shadows ? 1.25 : 1);
      r.lamp = lamp * (cpu + TRI * tris);
      r.sun = (m.castShadow ? sun : 0) * (cpu + TRI * tris);
    }
    return list;
  }
  // the scene drawn (off screen, as the view draws it) with and without its objects, timed to the end
  function timeIt(scene, camera, n) {
    renderer.getDrawingBufferSize(size);
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { depthBuffer: true }), px = new Uint8Array(4), prev = renderer.getRenderTarget(), out = [];
    try {
      renderer.setRenderTarget(rt);
      for (let i = 0; i <= n; i++) {
        renderer.readRenderTargetPixels(rt, 0, 0, 1, 1, px);
        const t0 = performance.now(); renderer.render(scene, camera); renderer.readRenderTargetPixels(rt, 0, 0, 1, 1, px);
        if (i) out.push(performance.now() - t0);                       // the first one compiles and uploads
      }
    } finally { renderer.setRenderTarget(prev); rt.dispose(); }
    out.sort((a, b) => a - b); return out[out.length >> 1] || 0;
  }
  function calibrate(scene, camera) {
    measuring = true;
    try {
      const list = costs(scene, camera), full = timeIt(scene, camera, 3), hidden = [];
      for (const r of list) if (r.mesh.visible) { r.mesh.visible = false; hidden.push(r.mesh); }
      let empty = 0; try { empty = timeIt(scene, camera, 3); } finally { for (const m of hidden) m.visible = true; }
      const model = list.reduce((a, r) => a + r.main + r.frag + r.lamp, 0);
      k = model > .05 && full > empty ? Math.min(8, Math.max(.25, (full - empty) / model)) : 1;
      base = Math.max(0, empty); calibrated = true; statsDirty = true;
    } finally { measuring = false; }
  }

  // ---- the ID picture: which object covers each pixel (low resolution), read back without waiting
  const idMats = [];
  function idPass(scene, camera, list) {
    renderer.getDrawingBufferSize(size);
    const w = ID_W, h = Math.max(1, Math.round(ID_W * size.y / Math.max(1, size.x)));
    if (!idRT) { idRT = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true }); pbo = gl.createBuffer(); }
    if (idRT.width !== w || idRT.height !== h) idRT.setSize(w, h);
    const keep = [], hid = [], inList = new Set();
    list.forEach((r, i) => {
      const m = r.mesh, first = [].concat(m.material || [])[0];
      const im = idMats[i] ||= new THREE.MeshBasicMaterial({ fog: false, toneMapped: false });
      const id = i + 1; im.color.setRGB((id & 255) / 255, ((id >> 8) & 255) / 255, ((id >> 16) & 255) / 255, THREE.LinearSRGBColorSpace);
      im.side = first?.side ?? THREE.FrontSide; im.clippingPlanes = first?.clippingPlanes || null;
      keep.push([m, m.material, m.instanceColor]); inList.add(m);
      m.material = Array.isArray(m.material) ? m.material.map(() => im) : im; if (m.isInstancedMesh) m.instanceColor = null;
    });
    scene.traverseVisible(o => { if ((o.isMesh || o.isLine || o.isPoints || o.isSprite) && !inList.has(o)) hid.push(o); });
    for (const o of hid) o.visible = false;
    const bg = scene.background, fog = scene.fog, prev = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
    scene.background = null; scene.fog = null;
    try {
      renderer.setRenderTarget(idRT); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
      pend = { w, h, list: list.map(r => r.mesh) };
    } finally {
      scene.background = bg; scene.fog = fog; renderer.setRenderTarget(prev); renderer.setClearColor(cc, ca);
      for (const o of hid) o.visible = true;
      for (const [m, mat, ic] of keep) { m.material = mat; if (m.isInstancedMesh) m.instanceColor = ic; }
    }
  }
  function poll() {
    if (!fence) return false;
    const s = gl.clientWaitSync(fence, 0, 0);
    if (s === gl.TIMEOUT_EXPIRED) return false;
    gl.deleteSync(fence); fence = null;
    if (s === gl.WAIT_FAILED || !pend) return false;
    const buf = new Uint8Array(pend.w * pend.h * 4);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, buf); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const counts = new Float64Array(pend.list.length + 1), n = pend.w * pend.h;
    for (let i = 0; i < n; i++) { const id = buf[i * 4] | (buf[i * 4 + 1] << 8) | (buf[i * 4 + 2] << 16); if (id <= pend.list.length) counts[id]++; }
    coverage = new Map(); pend.list.forEach((m, i) => { if (counts[i + 1]) coverage.set(m, counts[i + 1] / n); });
    ids = { ...pend, buf }; pend = null;
    return true;
  }

  // ---- colours: a matcap shading (no lights needed) tinted green → yellow → red
  let matcap = null; const paints = new Map(), clipIds = new WeakMap(); let clipN = 0;
  const tOf = ms => ms <= LOW ? 0 : Math.min(1, Math.log(ms / LOW) / Math.log(HIGH / LOW));
  const cssOf = t => `hsl(${Math.round(120 * (1 - t))} 78% 46%)`;
  function paintMat(b, side, clip) {
    const key = b + '|' + side + '|' + (clip ? (clipIds.get(clip) ?? (clipIds.set(clip, ++clipN), clipN)) : 0);
    let m = paints.get(key);
    if (!m) {
      if (!matcap) {
        const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(22, 20, 3, 32, 32, 34);
        g.addColorStop(0, '#ffffff'); g.addColorStop(.55, '#ececec'); g.addColorStop(1, '#9a9a9a'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
        matcap = new THREE.CanvasTexture(c); matcap.colorSpace = THREE.SRGBColorSpace;
      }
      m = new THREE.MeshMatcapMaterial({ matcap, side, fog: false, toneMapped: false });
      m.color.setHSL((1 - b / (BUCKETS - 1)) / 3, .85, .5); m.clippingPlanes = clip || null;
      paints.set(key, m);
    }
    return m;
  }
  function paint() {
    const keep = [];
    for (const r of rows) {
      const m = r.mesh, mats = [].concat(m.material || []);
      if (!mats.length || mats.some(x => x.isShaderMaterial || x.isRawShaderMaterial || x.isPointsMaterial)) continue;   // own vertex shaders (impostors) keep theirs
      const b = colours.get(parts ? m : r.ob.key) ?? 0, pm = x => paintMat(b, x.side, x.clippingPlanes);
      keep.push([m, m.material, m.instanceColor]); m.material = Array.isArray(m.material) ? m.material.map(pm) : pm(m.material);
      if (m.isInstancedMesh) m.instanceColor = null;                   // the plants' own tints would change the colours
    }
    return () => { for (const [m, mat, ic] of keep) { m.material = mat; if (m.isInstancedMesh) m.instanceColor = ic; } };
  }

  // ---- statistics per object
  function stats(scene, camera) {
    rows = costs(scene, camera); byMesh = new Map();
    const objs = new Map();
    let total = 0;
    for (const r of rows) {
      r.ms = k * (r.main + r.frag + r.lamp + r.sun); total += r.ms; byMesh.set(r.mesh, r);
      const o = objs.get(r.ob.key) || objs.set(r.ob.key, { key: r.ob.key, name: r.ob.name || 'Object', ms: 0, tris: 0, draws: 0, px: 0, parts: 0 }).get(r.ob.key);
      o.ms += r.ms; o.tris += r.tris; o.draws += r.draws; o.px += r.px; o.parts++;
    }
    objects = [...objs.values()].sort((a, b) => b.ms - a.ms);
    frameMs = base + total;
    let changed = false; const next = new Map();
    const bucket = ms => Math.round(tOf(ms) * (BUCKETS - 1));
    if (parts) for (const r of rows) next.set(r.mesh, bucket(r.ms)); else for (const o of objects) next.set(o.key, bucket(o.ms));
    if (next.size !== colours.size) changed = true; else for (const [key, b] of next) if (colours.get(key) !== b) { changed = true; break; }
    colours = next; statsDirty = false; lastStats = performance.now();
    if (calibrated && waiters.length && ids) { const w = waiters; waiters = []; for (const f of w) f(report()); }
    return changed;
  }
  const fpsGain = ms => frameMs > 0 ? Math.max(0, 1000 / Math.max(1, frameMs - ms) - 1000 / frameMs) : 0;
  const fmtMs = ms => ms >= 10 ? ms.toFixed(0) : ms >= 1 ? ms.toFixed(1) : ms.toFixed(2);
  const fmtN = n => n >= 1e6 ? (n / 1e6).toFixed(1) + ' M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(Math.round(n));
  function describe(o) { return { name: o.name, ms: o.ms, fps: fpsGain(o.ms), share: frameMs ? o.ms / frameMs : 0, tris: o.tris, draws: o.draws, parts: o.parts }; }
  function report() { return { frameMs, fps: frameMs ? 1000 / frameMs : 0, scale: k, objects: objects.map(describe) }; }

  // ---- legend
  function legend() {
    if (ui) return ui;
    ui = document.createElement('div'); ui.className = 'rta-heat'; ui.setAttribute('role', 'status');
    ui.style.cssText = 'position:absolute;left:10px;bottom:10px;z-index:6;width:272px;padding:9px 11px 10px;border-radius:10px;background:rgba(15,23,42,.86);'
      + 'color:#e2e8f0;font:12px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.35);pointer-events:none;font-variant-numeric:tabular-nums';
    ui.innerHTML = '<div style="display:flex;align-items:center;gap:6px;font-weight:600">Frame cost<span data-h="total" style="margin-left:auto;font-weight:500;color:#cbd5e1"></span>'
      + '<button type="button" data-h="close" aria-label="Turn the frame cost view off" title="Turn off (fps heat off)" style="pointer-events:auto;border:0;background:none;color:#cbd5e1;font-size:15px;line-height:1;padding:0 2px;cursor:pointer">×</button></div>'
      + `<div style="height:10px;margin:7px 0 3px;border-radius:5px;background:linear-gradient(90deg,${[0, .25, .5, .75, 1].map(cssOf).join(',')})"></div>`
      + `<div style="display:flex;justify-content:space-between;font-size:11px;color:#94a3b8"><span>safe · ${LOW} ms</span><span>${Math.sqrt(LOW * HIGH).toFixed(1)} ms</span><span>${HIGH}+ ms · heavy</span></div>`
      + '<div data-h="at" style="margin-top:7px;min-height:34px"></div><div data-h="top" style="margin-top:6px;border-top:1px solid rgba(148,163,184,.25);padding-top:5px;font-size:11.5px"></div>';
    ui.querySelector('[data-h=close]').onclick = () => set(false);
    host.appendChild(ui); return ui;
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const line = o => `<span style="display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px;background:${cssOf(tOf(o.ms))}"></span>`
    + `${esc(o.name)} <span style="color:#cbd5e1">${fmtMs(o.ms)} ms · ${fmtFps(fpsGain(o.ms))}</span>`;
  const fmtFps = g => g < .1 ? '<0.1 fps' : `−${g.toFixed(g < 10 ? 1 : 0)} fps`;
  function pointed() {
    if (!ids) return null;
    const locked = !!document.pointerLockElement || document.body.hasAttribute('data-rta-play'), r = renderer.domElement.getBoundingClientRect();
    const u = locked || !mouse ? .5 : (mouse.x - r.left) / r.width, v = locked || !mouse ? .5 : (mouse.y - r.top) / r.height;
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    const x = Math.min(ids.w - 1, Math.floor(u * ids.w)), y = Math.min(ids.h - 1, Math.floor((1 - v) * ids.h)), i = (y * ids.w + x) * 4;
    const id = ids.buf[i] | (ids.buf[i + 1] << 8) | (ids.buf[i + 2] << 16), mesh = id ? ids.list[id - 1] : null, r2 = mesh && byMesh.get(mesh);
    return r2 ? (parts ? { name: r2.ob.name + ' · ' + (mesh.name || 'part'), ms: r2.ms, tris: r2.tris, draws: r2.draws, parts: 1 } : objects.find(o => o.key === r2.ob.key)) : null;
  }
  function refresh() {
    const el = legend();
    el.querySelector('[data-h=total]').textContent = measuring || !calibrated ? 'measuring…' : `≈ ${fmtMs(frameMs)} ms · ${Math.round(1000 / Math.max(.1, frameMs))} fps`;
    const o = pointed(), locked = !!document.pointerLockElement || document.body.hasAttribute('data-rta-play');
    el.querySelector('[data-h=at]').innerHTML = o ? `${line(o)}<div style="font-size:11px;color:#94a3b8;margin-top:1px">${(frameMs ? o.ms / frameMs : 0) < .01 ? '<1' : Math.round(o.ms / frameMs * 100)}% of the frame · ${fmtN(o.tris)} triangles · ${o.draws} draw${o.draws === 1 ? '' : 's'}${o.parts > 1 ? ` · ${o.parts} parts` : ''}</div>`
      : `<span style="color:#94a3b8">${locked ? 'Aim at an object to see its cost.' : 'Point at an object to see its cost.'}</span>`;
    el.querySelector('[data-h=top]').innerHTML = objects.length ? '<div style="color:#94a3b8;margin-bottom:2px">Heaviest</div>' + objects.slice(0, 3).map(o => `<div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${line(o)}</div>`).join('') : '';
    lastUi = performance.now();
  }
  const onMove = e => { mouse = { x: e.clientX, y: e.clientY }; };

  function set(next, opt = {}) {
    if (opt.parts !== undefined && opt.parts !== parts) { parts = !!opt.parts; statsDirty = true; }
    next = next === undefined ? !on : !!next;
    if (next === on) { if (opt.measure && on) { calibrated = false; calWait = 2; statsDirty = true; } return on; }
    on = next;
    if (on) { calibrated = false; calWait = 2; statsDirty = true; idStale = true; legend().hidden = false; addEventListener('pointermove', onMove, { passive: true }); }
    else {
      if (ui) ui.hidden = true; removeEventListener('pointermove', onMove);
      if (fence) { gl.deleteSync(fence); fence = null; } pend = null; ids = null; coverage = new Map(); rows = []; byMesh = new Map(); colours = new Map();
      const w = waiters; waiters = []; for (const f of w) f(null);
    }
    onChange(on); return on;
  }

  return {
    get on() { return on; }, get parts() { return parts; }, set,
    // one frame of the view (in place of the usual drawing): true when it has to be drawn again
    frame(scene, camera, changed) {
      if (!on) return false;
      let redraw = !!changed;
      if (changed) { idStale = true; statsStale = true; }
      if (!calibrated) {
        if (calWait > 0) { calWait--; refresh(); return true; }     // the legend says "measuring…" before the timing holds a frame
        calibrate(scene, camera); redraw = true;
      }
      if (poll()) statsDirty = true;
      const now = performance.now();
      if (!fence && idStale && now - lastId > 300) { idPass(scene, camera, collect(scene, camera).list); lastId = now; idStale = false; }
      if (statsDirty || (statsStale && now - lastStats > 400)) { redraw = stats(scene, camera) || redraw; statsStale = false; }
      if (ui && (redraw || now - lastUi > 150)) refresh();
      return redraw;
    },
    paint,
    report: () => (on && calibrated ? report() : null),
    // the report once the first full measurement (timing + ID picture) is in
    measured: () => on && calibrated && ids && !statsDirty ? Promise.resolve(report()) : new Promise(res => { if (!on) res(null); else waiters.push(res); }),
    dispose() { set(false); idRT?.dispose(); if (pbo) gl.deleteBuffer(pbo); for (const m of paints.values()) m.dispose(); for (const m of idMats) m.dispose(); matcap?.dispose(); ui?.remove(); ui = null; },
  };
}
