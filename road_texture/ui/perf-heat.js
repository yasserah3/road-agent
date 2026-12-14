// Frame cost view (console "fps heat"): every object of the scene drawn from green (cheap) to red (costly) by
// what it adds to a frame, with a legend bar, the scene's total, the object under the mouse (the middle of
// the view while walking) and the heaviest objects. Each object's cost is worked out from what the graphics
// card does for it in a moving frame: its draw calls (CPU, shared when look-alike objects are drawn
// together), its triangles (in view, and again for each shadow picture it is drawn into) and the pixels it
// really covers (an ID picture of the view, read back a few frames later so nothing waits) times how heavy
// its material is. These are milliseconds of a mid-range card, scaled to this computer once: the scene is
// timed with and without its objects when the view is turned on ("fps heat measure" times it again).
// Nothing in the scene changes: the colours are swapped in for the frame only. While it is on, every
// measurement of a moving frame is recorded; when it is turned off a plain-text report (computer, settings,
// totals, where the time goes, the heaviest objects, parts and textures, suggestions) is offered for
// download in the view (`lastReport()`, console "fps heat report").
const CPU_DRAW = .012, TRI = 4e-7, PX = 2.5e-7, LOW = .05, HIGH = 2, BUCKETS = 16, ID_W = 240;
const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'displacementMap', 'lightMap', 'clearcoatNormalMap'];

export function createPerfHeat(THREE, { renderer, host, objectOf, weightOf = () => 1, shared = () => null, sunShadow = () => null, occluded = () => false, sunSkipped = () => false, simpler = () => null, onChange = () => {}, context = () => ({}) }) {
  const gl = renderer.getContext();
  const frustum = new THREE.Frustum(), mat4 = new THREE.Matrix4(), sphere = new THREE.Sphere(), size = new THREE.Vector2(), lp = new THREE.Vector3();
  let on = false, parts = false, k = 1, base = 0, calibrated = false, measuring = false;
  let rows = [], byMesh = new Map(), objects = [], frameMs = 0, lastStats = 0, lastId = 0, statsDirty = true, colours = new Map();
  let coverage = new Map(), idRT = null, pbo = null, fence = null, pend = null, ids = null, ui = null, mouse = null, lastUi = 0, waiters = [];
  let idStale = true, statsStale = false, calWait = 0;
  let rec = null, lastFrameT = 0, lastRep = null, card = null, timed = { full: 0, empty: 0 };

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
    const { list, lights } = collect(scene, camera), sh = shared(), shadows = renderer.shadowMap.enabled, sunL = shadows ? sunFrusta() : [], px = size.x * size.y;
    for (const r of list) {
      const m = r.mesh, mats = [].concat(m.material || []), tris = trisOf(m), draws = drawsOf(m), cpu = CPU_DRAW * draws / (sh?.get(m) || 1);
      const occ = !!occluded(m), inView = !occ && (!m.frustumCulled || frustum.intersectsObject(m));    // skipped behind walls: not drawn in the view
      let lamp = 0;
      if (shadows && m.castShadow && lights.length) {
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        sphere.copy(m.geometry.boundingSphere).applyMatrix4(m.matrixWorld);
        for (const L of lights) if (!(L.distance > 0) || L.getWorldPosition(lp).distanceTo(sphere.center) < L.distance + sphere.radius) lamp += L.isPointLight ? 6 : 1;
      }
      const w = mats.length ? mats.reduce((a, x) => a + weight(x), 0) / mats.length : 0;
      r.tris = tris; r.draws = draws; r.cov = coverage.get(m) || 0; r.px = r.cov * px;
      r.main = inView ? cpu + TRI * tris : 0;
      r.frag = r.px * PX * w * (m.receiveShadow && shadows ? 1.25 : 1);
      r.lamp = lamp * (cpu + TRI * tris);
      // the sun: each of its shadow pictures that holds the part, as often as that picture is really redrawn while moving
      // (a picture that leaves it out because the sun cannot reach it costs nothing)
      let sunN = 0, sunOut = 0;
      if (m.castShadow) for (let i = 0; i < sunL.length; i++) {
        const s = sunL[i];
        if (sunSkipped(m, i)) { sunOut++; continue; }
        if (s.rate > 0 && (!m.frustumCulled || s.f.intersectsObject(m))) sunN += s.rate;
      }
      r.sun = sunN * (cpu + TRI * tris);
      r.c = cpu; r.v = TRI * tris; r.inView = inView; r.lampN = lamp; r.passes = lamp + sunN; r.occ = occ; r.sunOut = sunOut;
    }
    return list;
  }
  // ---- the sun's shadow pictures: how often each one is really redrawn in the moving frames (its fit changed: the
  // view left it, or the sun turned; a light without its own redraw rule every frame) and which parts it holds
  let sunSnap = [], sunFrames = 0, sunHits = [], sunRate = [];
  const sunFr = [], sunCam = new THREE.OrthographicCamera(), sunTgt = new THREE.Vector3(), sunMat = new THREE.Matrix4();
  const snapOf = l => { const c = l.shadow.camera, p = l.position; return [p.x, p.y, p.z, c.left, c.right, c.top, c.bottom, c.far, l.shadow.mapSize.x].join(); };
  function watchSun(count) {
    const L = sunShadow() || [];
    if (count) { sunFrames++; if (rec) rec.sunFrames++; }
    L.forEach((l, i) => {
      const s = snapOf(l), redrawn = l.shadow.autoUpdate !== false || sunSnap[i] !== s; sunSnap[i] = s;
      if (count && redrawn) { sunHits[i] = (sunHits[i] || 0) + 1; if (rec) rec.sunHits[i] = (rec.sunHits[i] || 0) + 1; }
    });
  }
  function sunFrusta() {
    const L = sunShadow() || [];
    if (sunFrames) { sunRate = L.map((l, i) => (sunHits[i] || 0) / sunFrames); sunFrames = 0; sunHits = []; }
    return L.map((l, i) => {                                         // as three places the shadow camera (nothing of the light is changed)
      sunCam.copy(l.shadow.camera, false); sunCam.position.setFromMatrixPosition(l.matrixWorld);
      sunCam.lookAt(sunTgt.setFromMatrixPosition(l.target.matrixWorld)); sunCam.updateMatrixWorld();
      const f = sunFr[i] ||= new THREE.Frustum();
      f.setFromProjectionMatrix(sunMat.multiplyMatrices(sunCam.projectionMatrix, sunCam.matrixWorldInverse));
      return { f, rate: sunRate[i] || 0 };
    });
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
      base = Math.max(0, empty); calibrated = true; statsDirty = true; timed = { full, empty };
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
    if (rec && calibrated && ids) record();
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

  // ---- the recording (every measured moving frame while the view is on) and the report made from it
  const CATS = ['draw calls (CPU)', 'triangles in view', 'shadow pictures', 'pixels on screen'];
  function newRecording() { return { at: new Date(), onMs: 0, playMs: 0, samples: 0, frame: { sum: 0, min: Infinity, max: 0 }, cat: [0, 0, 0, 0], objs: new Map(), meshes: new Map(), lamps: 0, sunFrames: 0, sunHits: [], skip: { frames: 0, view: 0, viewTris: 0, sun: 0, sunTris: 0 } }; }
  function record() {
    const R = rec, seen = new Map();
    R.samples++; R.frame.sum += frameMs; R.frame.min = Math.min(R.frame.min, frameMs); R.frame.max = Math.max(R.frame.max, frameMs);
    R.skip.frames++;
    for (const r of rows) {
      if (r.occ) { R.skip.view++; R.skip.viewTris += r.tris; }
      if (r.sunOut) { R.skip.sun++; R.skip.sunTris += r.tris; }
      const inv = r.inView ? 1 : 0, cat = [k * r.c * inv, k * r.v * inv, k * (r.c + r.v) * r.passes, k * r.frag];   // the view's draws, its triangles, every shadow pass, pixels
      let o = seen.get(r.ob.key); if (!o) seen.set(r.ob.key, o = { name: r.ob.name || 'Object', ms: 0, cat: [0, 0, 0, 0], tris: 0, draws: 0, cov: 0, parts: 0 });
      for (let i = 0; i < 4; i++) { R.cat[i] += cat[i]; o.cat[i] += cat[i]; }
      o.ms += r.ms; o.tris += r.tris; o.draws += r.draws; o.cov += r.cov; o.parts++;
      let p = R.meshes.get(r.mesh);
      if (!p) R.meshes.set(r.mesh, p = { key: r.ob.key, ob: r.ob.name || 'Object', name: r.mesh.name || '', sum: 0, max: 0, tris: 0, draws: 0, lamp: 0, cov: 0, cat: [0, 0, 0, 0] });
      p.sum += r.ms; p.max = Math.max(p.max, r.ms); p.tris = Math.max(p.tris, r.tris); p.draws = r.draws; p.lamp = Math.max(p.lamp, r.lampN); p.cov = Math.max(p.cov, r.cov);
      for (let i = 0; i < 4; i++) p.cat[i] += cat[i];
      R.lamps = Math.max(R.lamps, r.lampN);
    }
    for (const [key, o] of seen) {
      let a = R.objs.get(key); if (!a) R.objs.set(key, a = { key, name: o.name, sum: 0, max: 0, cat: [0, 0, 0, 0], tris: 0, draws: 0, parts: 0, cov: 0 });
      a.sum += o.ms; a.max = Math.max(a.max, o.ms); for (let i = 0; i < 4; i++) a.cat[i] += o.cat[i];
      a.tris = Math.max(a.tris, o.tris); a.draws = Math.max(a.draws, o.draws); a.parts = Math.max(a.parts, o.parts); a.cov = Math.max(a.cov, o.cov);
    }
  }
  const texSize = t => { const i = t?.image; if (!i || Array.isArray(i)) return [0, 0]; return [i.width || i.videoWidth || t.mipmaps?.[0]?.width || 0, i.height || i.videoHeight || t.mipmaps?.[0]?.height || 0]; };
  const texBytes = t => t.isCompressedTexture && t.mipmaps?.length ? t.mipmaps.reduce((a, m) => a + (m.data?.byteLength || 0), 0) : (([w, h]) => w * h * 4 * 4 / 3)(texSize(t));
  function matDesc(mesh) {
    const mats = [].concat(mesh.material || []).filter(Boolean), types = [...new Set(mats.map(m => m.type.replace('Material', '')))], flags = new Set(), maps = [];
    for (const m of mats) {
      if (m.transmission > 0) flags.add('glass/transmission'); if (m.transparent) flags.add('transparent'); if (m.side === THREE.DoubleSide) flags.add('two-sided');
      if (m.alphaTest > 0) flags.add('cut-out'); if (weightOf(m) > 1) flags.add('relief');
      for (const key of MAPS) if (m[key]) { const [w, h] = texSize(m[key]); maps.push(`${key.replace('Map', '') || 'colour'} ${w}×${h}`); }
    }
    return `${types.join('+')}${flags.size ? ' (' + [...flags].join(', ') + ')' : ''}${maps.length ? ' · ' + [...new Set(maps)].slice(0, 4).join(', ') : ''}${mesh.isInstancedMesh ? ` · ${mesh.count} copies` : ''}${mesh.castShadow ? ' · casts shadow' : ''}`;
  }
  const dur = ms => { const s = Math.round(ms / 1000); return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`; };
  const fpsOf = ms => ms > 0 ? Math.round(1000 / ms) : 0;
  const cut = (s, n) => (s = String(s)).length > n ? s.slice(0, n - 1) + '…' : s.padEnd(n);
  const num = (v, n, d = 2) => (typeof v === 'number' ? v.toFixed(d) : String(v)).padStart(n);
  function reportName() {
    let scene = ''; try { scene = context()?.scene || ''; } catch {}
    const slug = scene.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'scene', d = rec?.at || new Date(), p = v => String(v).padStart(2, '0');
    return `frame-cost-report-${slug}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.txt`;
  }
  function reportText() {
    const R = rec, n = R.samples, ctx = (() => { try { return context() || {}; } catch { return {}; } })(), L = [], avg = R.frame.sum / n;
    let gpu = ''; try { const e = gl.getExtension('WEBGL_debug_renderer_info'); gpu = gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER); } catch {}
    renderer.getDrawingBufferSize(size);
    // scene totals and textures from every part seen
    const mats = new Set(), texs = new Map();
    let tris = 0, draws = 0;
    for (const [mesh, p] of R.meshes) {
      tris += p.tris; draws += p.draws;
      for (const m of [].concat(mesh.material || []).filter(Boolean)) {
        mats.add(m);
        for (const v of Object.values(m)) if (v?.isTexture && !v.isRenderTargetTexture) {
          const key = v.source || v; let t = texs.get(key);
          if (!t) texs.set(key, t = { tex: v, users: new Set(), bytes: texBytes(v), size: texSize(v) });
          t.users.add(p.ob);
        }
      }
    }
    const texMB = [...texs.values()].reduce((a, t) => a + t.bytes, 0) / 1048576;
    L.push('Road Texture Agent — frame cost report', '======================================');
    L.push(`Made ${R.at.toLocaleString()} · scene: ${ctx.scene || '—'}`);
    L.push(`Watched ${dur(R.onMs)}${R.playMs > 500 ? ` (${dur(R.playMs)} of it in Play)` : ''} · ${n} measured moving frame${n === 1 ? '' : 's'}`);
    L.push('All numbers are estimates of a moving frame on this computer (see HOW IT IS WORKED OUT at the end).', '');
    L.push('COMPUTER');
    L.push(`  Graphics: ${gpu || 'unknown'}`);
    L.push(`  Drawing size: ${size.x}×${size.y} px (pixel ratio ${+renderer.getPixelRatio().toFixed(2)})`);
    L.push(`  Timed here: the scene with its objects ${timed.full.toFixed(1)} ms, without ${timed.empty.toFixed(1)} ms (view only, off screen) → scale ×${k.toFixed(2)} of the reference card`, '');
    if (ctx.settings?.length) { L.push('SETTINGS'); for (const [a, b] of ctx.settings) L.push(`  ${a}: ${b}`); L.push(''); }
    L.push('SCENE');
    L.push(`  Objects: ${R.objs.size} · parts (meshes): ${R.meshes.size} · triangles: ${fmtN(tris)} · draw calls (est.): ${draws}`);
    L.push(`  Materials: ${mats.size} · textures: ${texs.size} (≈ ${texMB.toFixed(0)} MB of graphics memory)${R.lamps ? ` · up to ${R.lamps} lamp shadow pictures per part` : ''}`, '');
    L.push('FRAME (estimated, while moving)');
    L.push(`  Average ${avg.toFixed(1)} ms (${fpsOf(avg)} fps) · best ${R.frame.min.toFixed(1)} ms (${fpsOf(R.frame.min)} fps) · worst ${R.frame.max.toFixed(1)} ms (${fpsOf(R.frame.max)} fps)`);
    L.push(`  Of which sky, effects and the rest of the frame: ≈ ${base.toFixed(1)} ms`);
    if (R.sunFrames) {
      const h = R.sunHits, pct = i => Math.round((h[i] || 0) / R.sunFrames * 100), names = h.length === 3 ? ['nearest', 'middle', 'farthest'] : null;
      const each = Array.from({ length: Math.max(h.length, (sunShadow() || []).length) }, (_, i) => `${names ? names[i] : '#' + (i + 1)} ${pct(i)}%`).join(', ');
      L.push(`  Sun shadow pictures redrawn while moving: ${each} of the moving frames (the rest of the time they are reused)`);
    }
    const K = R.skip, per = v => K.frames ? v / K.frames : 0;
    if (ctx.occlusion?.view) L.push(`  Skipped behind walls while moving: on average ${per(K.view).toFixed(1)} parts (${fmtN(Math.round(per(K.viewTris)))} triangles) a frame not drawn in the view`);
    if (ctx.occlusion?.sun) L.push(`  Left out of the sun's shadow pictures (the sun can't reach them): on average ${per(K.sun).toFixed(1)} parts (${fmtN(Math.round(per(K.sunTris)))} triangles)`);
    L.push('');
    const catTot = R.cat.reduce((a, b) => a + b, 0) || 1;
    L.push('WHERE THE OBJECTS\' TIME GOES (average a frame)');
    CATS.forEach((c, i) => L.push(`  ${c.padEnd(20)} ${num(R.cat[i] / n, 7)} ms  ${num(R.cat[i] / catTot * 100, 4, 0)}%`));
    L.push('');
    const objs = [...R.objs.values()].sort((a, b) => b.sum - a.sum);
    L.push('HEAVIEST OBJECTS (average over the whole watch · worst frame · fps it takes in the average frame)');
    L.push(`  ${'#'.padStart(3)}  ${'Object'.padEnd(34)} ${'avg ms'.padStart(7)} ${'worst'.padStart(7)} ${'−fps'.padStart(6)} ${'share'.padStart(6)} ${'triangles'.padStart(10)} ${'draws'.padStart(6)} ${'parts'.padStart(6)} ${'view'.padStart(5)}  biggest cost`);
    objs.slice(0, 30).forEach((a, i) => {
      const m = a.sum / n, gain = avg > m ? 1000 / (avg - m) - 1000 / avg : 0, top = a.cat.indexOf(Math.max(...a.cat));
      L.push(`  ${String(i + 1).padStart(3)}  ${cut(a.name, 34)} ${num(m, 7)} ${num(a.max, 7)} ${num(gain, 6, 1)} ${num(m / avg * 100, 5, 0)}% ${fmtN(a.tris).padStart(10)} ${String(a.draws).padStart(6)} ${String(a.parts).padStart(6)} ${num(a.cov * 100, 4, 0)}%  ${a.sum > 0 ? CATS[top] : '—'}`);
    });
    if (objs.length > 30) L.push(`  … and ${objs.length - 30} more objects, together ${(objs.slice(30).reduce((s, a) => s + a.sum, 0) / n).toFixed(2)} ms`);
    L.push('');
    const partsList = [...R.meshes.entries()].sort((a, b) => b[1].sum - a[1].sum).slice(0, 25);
    L.push('HEAVIEST PARTS (average ms · worst ms · triangles · draws · material)');
    for (const [mesh, p] of partsList) L.push(`  ${cut(p.ob + (p.name ? ' / ' + p.name : ''), 44)} ${num(p.sum / n, 6)} ${num(p.max, 6)} ${fmtN(p.tris).padStart(7)} ${String(p.draws).padStart(4)}  ${matDesc(mesh)}`);
    L.push('');
    const bigTex = [...texs.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 12);
    if (bigTex.length) {
      L.push('BIGGEST TEXTURES (size · graphics memory · used by)');
      for (const t of bigTex) L.push(`  ${cut(t.tex.name || t.tex.source?.data?.src?.split('/').pop() || 'texture', 30)} ${(t.size[0] + '×' + t.size[1]).padStart(11)} ${num(t.bytes / 1048576, 6, 1)} MB  ${[...t.users].slice(0, 3).join(', ')}${t.users.size > 3 ? ` +${t.users.size - 3}` : ''}`);
      L.push('');
    }
    // suggestions from what each heavy object costs most
    const tips = [];
    for (const a of objs.slice(0, 15)) {
      const m = a.sum / n, s = a.cat.map(c => c / (a.sum || 1)), big = i => a.cat[i] / n >= .1;   // a cost type adding a tenth of a millisecond or more
      if (m < .25 && a.max < .5) continue;
      if (s[0] >= .4 && big(0) && a.draws >= 30) tips.push(`${a.name}: ${a.draws} draw calls from ${a.parts} parts take most of its ${m.toFixed(2)} ms — join the parts that share a material (fewer, bigger meshes), or keep "Draw look-alike materials together" on.`);
      if (s[1] >= .4 && big(1) && a.tris >= 3e5) {
        let has = false, none = false;                                  // what Simplify far detail made of its parts
        for (const [mesh, p] of R.meshes) if (p.key === a.key) { const v = simpler(mesh); if (v === true) has = true; else if (v === false) none = true; }
        tips.push(`${a.name}: ${fmtN(a.tris)} triangles — ${has ? 'Simplify far detail already draws it simpler from afar; a lighter model is what helps close up.'
          : none ? 'Simplify far detail leaves it whole (no simpler version kept its look); a lighter model (a low-poly shape with a normal map) is what helps.'
          : ctx.meshlets ? 'a lighter model (meshlets already draw far views with fewer triangles).'
          : ctx.simplify ? 'a lighter model (Simplify far detail does not make it simpler).'
          : 'a lighter model, or "Simplify far detail" / meshlets so far views draw fewer.'}`);
      }
      if (s[2] >= .35 && big(2)) tips.push(`${a.name}: ${Math.round(s[2] * 100)}% of its cost is drawing it into shadow pictures — if it lies flat (a rug, a mat) or is small or far, right-click it → No shadow${R.lamps ? ', or let fewer lamps cast shadows' : ''}.`);
      if (s[3] >= .4 && big(3) && a.cov >= .05) tips.push(`${a.name}: covers up to ${Math.round(a.cov * 100)}% of the view and its material is costly per pixel — a lighter material (no glass/transmission, fewer maps) helps most when close.`);
    }
    const huge = [...texs.values()].filter(t => Math.max(...t.size) >= 4096);
    if (huge.length) tips.push(`${huge.length} texture${huge.length === 1 ? '' : 's'} of 4096 px or more (${(huge.reduce((a2, t) => a2 + t.bytes, 0) / 1048576).toFixed(0)} MB) — 2048 px uses a quarter of the memory and loads faster.`);
    if (draws > 1500) tips.push(`${draws} draw calls in all — many small parts; joining parts with the same material saves CPU time every frame.`);
    if (R.lamps >= 6) tips.push('Lamps cast shadows: a point light draws 6 shadow pictures of everything near it every frame — keep shadows on the few lamps that need them.');
    L.push('SUGGESTIONS');
    if (tips.length) for (const t of tips.slice(0, 20)) L.push(`  - ${t}`); else L.push('  Nothing stands out: every object is cheap in the frames measured.');
    L.push('');
    L.push('HOW IT IS WORKED OUT');
    L.push(`  Per part and moving frame (reference mid-range card): ${CPU_DRAW} ms per draw call (shared within a batch of look-alike objects),`);
    L.push(`  ${+(TRI * 1e3).toFixed(6)} ms per 1000 triangles in view; draws and triangles again per shadow picture it is drawn into (sun: each of its pictures that holds the part, as often as that picture is really redrawn while moving; lamps: point 6, spot 1, every frame),`);
    L.push(`  ${+(PX * 1e3).toFixed(6)} ms per 1000 pixels it really covers (measured from an ID picture of the view) × its material's weight;`);
    L.push(`  all × ${k.toFixed(2)} for this computer (from the timing above). An object out of view, or skipped behind walls, costs only its shadow pictures; a sun picture that leaves it out (the sun cannot reach it) costs nothing.`);
    L.push(`  The frame cost view draws plain colours, so the fps counter while it is on is not the scene's.`);
    return L.join('\n') + '\n';
  }
  function download(rep) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([rep.text], { type: 'text/plain;charset=utf-8' })); a.download = rep.name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function showCard(rep) {
    if (!card) {
      card = document.createElement('div'); card.className = 'rta-heat-report'; card.setAttribute('role', 'status');
      card.style.cssText = 'position:absolute;left:10px;bottom:56px;z-index:22;width:300px;max-width:calc(100% - 20px);box-sizing:border-box;padding:10px 11px 11px;border-radius:10px;background:rgba(15,23,42,.9);'
        + 'color:#e2e8f0;font:12px/1.45 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.35)';
      host.appendChild(card);
    }
    const kb = Math.max(1, Math.round(new Blob([rep.text]).size / 1024)), R = rec;
    card.innerHTML = '<div style="display:flex;align-items:center;font-weight:600">Frame cost report'
      + '<button type="button" data-r="close" aria-label="Close the report" title="Close" style="margin-left:auto;border:0;background:none;color:#cbd5e1;font-size:15px;line-height:1;padding:0 2px;cursor:pointer">×</button></div>'
      + '<div style="display:flex;align-items:center;gap:8px;margin-top:7px">'
      + '<svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true" style="flex:none"><path d="M2 1h8l4 4v12H2z" fill="none" stroke="#94a3b8" stroke-width="1.3"/><path d="M10 1v4h4M5 9h6M5 12h6M5 15h4" fill="none" stroke="#94a3b8" stroke-width="1.3"/></svg>'
      + `<span data-r="name" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" title="${esc(rep.name)}">${esc(rep.name)}</span>`
      + '<button type="button" data-r="dl" style="flex:none;border:0;border-radius:6px;padding:4px 10px;background:#2563eb;color:#fff;font:600 12px system-ui,-apple-system,Segoe UI,sans-serif;cursor:pointer">Download</button></div>'
      + `<div data-r="note" style="margin-top:5px;font-size:11px;color:#94a3b8">${kb} KB · ${R ? `watched ${dur(R.onMs)} · ${R.objs.size} objects` : ''}</div>`;
    card.querySelector('[data-r=dl]').onclick = () => { download(rep); card.querySelector('[data-r=note]').textContent = `${kb} KB · downloaded — find it in your Downloads folder`; };
    card.querySelector('[data-r=close]').onclick = () => { card.hidden = true; };
    card.hidden = false;
  }

  function set(next, opt = {}) {
    if (opt.parts !== undefined && opt.parts !== parts) { parts = !!opt.parts; statsDirty = true; }
    next = next === undefined ? !on : !!next;
    if (next === on) { if (opt.measure && on) { calibrated = false; calWait = 2; statsDirty = true; } return on; }
    on = next;
    if (on) {
      calibrated = false; calWait = 2; statsDirty = true; idStale = true; legend().hidden = false; addEventListener('pointermove', onMove, { passive: true });
      sunSnap = []; sunFrames = 0; sunHits = []; sunRate = []; watchSun(false);   // where the sun's pictures are now
      rec = newRecording(); lastFrameT = 0; lastRep = null; if (card) card.hidden = true;   // a new recording, a new report
    } else {
      if (ui) ui.hidden = true; removeEventListener('pointermove', onMove);
      try { const text = rec?.samples ? reportText() : null; if (text) { lastRep = { name: reportName(), text }; showCard(lastRep); } }
      catch (e) { console.warn('[frame cost report]', e); }
      rec = null;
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
      if (changed) watchSun(true);                                     // the sun's pictures this moving frame
      const t = performance.now();
      if (rec && lastFrameT) { const dt = Math.min(250, t - lastFrameT); rec.onMs += dt; if (document.body.hasAttribute('data-rta-play')) rec.playMs += dt; }
      lastFrameT = t;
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
    // the last report ({name, text}) and its download (console "fps heat report")
    lastReport: () => lastRep,
    download: () => (lastRep ? (download(lastRep), true) : false),
    // the report once the first full measurement (timing + ID picture) is in
    measured: () => on && calibrated && ids && !statsDirty ? Promise.resolve(report()) : new Promise(res => { if (!on) res(null); else waiters.push(res); }),
    dispose() { set(false); idRT?.dispose(); if (pbo) gl.deleteBuffer(pbo); for (const m of paints.values()) m.dispose(); for (const m of idMats) m.dispose(); matcap?.dispose(); ui?.remove(); ui = null; card?.remove(); card = null; },
  };
}
