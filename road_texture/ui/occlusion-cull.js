// Skip hidden objects (View "Skip objects hidden behind walls", console "occlusion on|off"): while the view moves,
// a heavy mesh whose box the last frames found fully hidden behind what they drew is left out of the view's own
// drawing. Its shadows are drawn as before (only the view's frustum test is answered "no"), and at rest everything
// is drawn, so the still picture is exact.
// How: WebGL2 occlusion queries. A tiny probe is drawn last in the view's scene pass; right after it each
// candidate's box (larger by 0.3 m and by how far the camera goes in 8 frames) is drawn with no colour and no depth
// writes against the picture's depth. The answers are read a frame or more later, never waited for. A box reaching
// the camera or not wholly in the view counts as seen; a mesh is skipped after 3 answers in a row say hidden and is
// drawn again from the frame after one says seen. Nothing in the scene is changed: a candidate gets its own
// intersectsFrustum, which asks three's usual test except in the view's pass while it is skipped.
// Shadows the sun cannot reach (View "Skip shadows the sun can't reach", console "occlusion sun on|off"): the same
// boxes (larger by 5 cm) are drawn against each sun shadow picture's own depth, as it was drawn. A box with nothing
// of it nearer the sun than what is already in that picture can add nothing to it (every point of the mesh is
// behind something else, so is its shadow): after 2 such answers in a row the mesh is left out of that picture's
// redraws while the view moves. Only a box wholly inside the picture (sides and the sun's side) is asked; the
// answers are kept while the sun and the scene stay as they are (a new sun direction, a pause, a jump or a scene
// change asks again). One that says seen again redraws the pictures it was left out of; at rest every picture
// drawn without something is redrawn whole, so the still picture is exact.
export function createOcclusionCull(THREE, { renderer, minTriangles = 2000, maxMeshes = 800, groupOf = () => null, sunLights = () => null, sunBudget = 96 }) {
  const gl = renderer.getContext();
  const ok = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  const items = new Map();                 // mesh -> {box (local), lo, hi (world, padded), q, pending, epoch, hidden answers in a row, group}
  const hidden = new Set(), installed = new Map();
  const expect = new THREE.Frustum(), vpM = new THREE.Matrix4(), vpA = new Float32Array(16);
  const box = new THREE.Box3(), v = new THREE.Vector4(), camPos = new THREE.Vector3(), lastPos = new THREE.Vector3();
  let topCount = -1, armed = false, queryNow = false, armCam = null, mainF = null, root = null, frame = 0, gathered = -1e9, epoch = 0;
  let lastBegin = 0, travel = 0, prog = null, vao = null, uVP = null, uLo = null, uHi = null, toQuery = [], skippedNow = 0, asked = 0, seenN = 0, hiddenN = 0;
  let probe = null;
  // the sun's shadow pictures: index by frustum, each picture's view-projection as it was drawn, what was left out of it
  const cascIdx = new Map(), mapVP = [], mapRev = [], mapStamp = [], inMap = [], sunSkip = [], vpv = new THREE.Vector4(), sunDir = new THREE.Vector3(), sunTo = new THREE.Vector3();
  let sunArmed = false, sunLightsNow = null, sunEpoch = 0, sunKey = '', casters = '', sunQueue = [], sunRR = [0, 0, 0, 0, 0, 0, 0, 0], sunAsked = 0, sunSeenN = 0, sunHiddenN = 0, sunSkippedNow = 0;

  // ---- the view's frustum test, answered "no" for a skipped mesh in the view's own pass only
  function isMain(f) {
    if (f === mainF) return true;
    if (mainF) return false;
    for (let i = 0; i < 4; i++) {                                       // learnt once: three's view frustum has the view's side planes
      const a = f.planes[i], b = expect.planes[i];
      if (Math.abs(a.constant - b.constant) > 1e-4 * (1 + Math.abs(b.constant)) || a.normal.distanceToSquared(b.normal) > 1e-8) return false;
    }
    mainF = f; return true;
  }
  function guarded(f) {
    if (armed && hidden.has(this) && isMain(f)) { skippedNow++; return false; }
    const c = cascIdx.get(f);
    if (c !== undefined) {                                               // one of the sun's pictures is being drawn
      const st = renderer.info.render.frame;
      if (mapStamp[c] !== st) {                                          // a new drawing of it: its depth as it is drawn now
        mapStamp[c] = st; inMap[c].clear();
        const cam = sunLightsNow[c].shadow.camera; mapVP[c].multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); mapRev[c] = !!cam.reversedDepth;
      }
      if (sunArmed && sunSkip[c].has(this)) { inMap[c].add(this); sunSkippedNow++; return false; }
    }
    const own = installed.get(this);
    return own ? own.call(this, f) : f.intersectsObject(this);
  }
  function install(m) {
    if (m.intersectsFrustum === guarded) return;
    installed.set(m, Object.prototype.hasOwnProperty.call(m, 'intersectsFrustum') ? m.intersectsFrustum : null);
    m.intersectsFrustum = guarded;
  }
  function uninstall(m) {
    if (!installed.has(m)) return;
    const own = installed.get(m); installed.delete(m);
    if (own) m.intersectsFrustum = own; else delete m.intersectsFrustum;
  }

  // ---- the candidates: plain meshes with enough triangles in the scene's world, biggest first
  function trisOf(g) { return g?.attributes?.position ? (g.index ? g.index.count : g.attributes.position.count) / 3 : 0; }
  function gather(world) {
    const list = [];
    world.traverseVisible(o => {
      if (!o.isMesh || o.isInstancedMesh || o.isBatchedMesh || o.isSkinnedMesh || !o.frustumCulled) return;
      const u = o.userData; if (u?.rta_runtime || u?.rtaOverlay || u?.interiorMark) return;
      const g = o.geometry, t = trisOf(g); if (t < minTriangles || g.morphAttributes?.position?.length) return;
      list.push([o, t]);
    });
    list.sort((a, b) => b[1] - a[1]);
    const keep = new Set();
    for (const [m] of list.slice(0, maxMeshes)) {
      keep.add(m);
      if (!items.has(m)) {
        const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox();
        items.set(m, { slot: items.size & 3, box: g.boundingBox.clone(), lo: new THREE.Vector3(), hi: new THREE.Vector3(), slo: new THREE.Vector3(), shi: new THREE.Vector3(), q: null, pending: false, epoch: -1, n0: 0, group: groupOf(m), valid: false, wait: 0, sun: [] });
        install(m);
      }
    }
    for (const [m, it] of items) if (!keep.has(m)) { if (it.q) gl.deleteQuery(it.q); for (const e of it.sun) if (e?.q) gl.deleteQuery(e.q); items.delete(m); hidden.delete(m); uninstall(m); }
    root = world; gathered = frame; topCount = world.children.length;
  }

  // the padded box is wholly in the view and in front of the camera (else its answer cannot be trusted)
  function inView(it) {
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? it.hi.x : it.lo.x, i & 2 ? it.hi.y : it.lo.y, i & 4 ? it.hi.z : it.lo.z, 1).applyMatrix4(vpM);
      if (v.w <= 1e-3) return false;
      if (Math.abs(v.x) > v.w || Math.abs(v.y) > v.w || Math.abs(v.z) > v.w) return false;   // beyond the sides, the near or the far plane
    }
    return true;
  }

  // ---- each moving frame, before anything is drawn: read the answers that came back, choose what is skipped
  function begin(world, camera, { skipGroup = null, main = true } = {}) {
    if (!ok || !world) { idle(); return 0; }
    frame++;
    const now = performance.now();
    camera.updateMatrixWorld(); camPos.setFromMatrixPosition(camera.matrixWorld);
    travel = now - lastBegin > 1000 ? 0 : camPos.distanceTo(lastPos);
    if (now - lastBegin > 1000 || travel > 3 || root !== world) reset();          // after a pause, a jump or a new scene: everything seen again
    lastBegin = now; lastPos.copy(camPos);
    if (root !== world || frame - gathered > 30 || world.children.length !== topCount) gather(world);   // new objects join soon
    for (const it of items.values()) if (it.pending) {
      if (!gl.getQueryParameter(it.q, gl.QUERY_RESULT_AVAILABLE)) {      // an answer that never comes (a lost frame): asked again
        if (++it.wait > 30) { gl.deleteQuery(it.q); it.q = null; it.pending = false; it.n0 = 0; }
        continue;
      }
      const seen = gl.getQueryParameter(it.q, gl.QUERY_RESULT) > 0; it.pending = false;
      if (it.epoch !== epoch) continue;                                   // asked before a reset
      it.n0 = seen ? 0 : it.n0 + 1; if (seen) seenN++; else hiddenN++;
    }
    vpM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const pad = 0.3 + 8 * travel;
    hidden.clear(); toQuery = [];
    for (const [m, it] of items) {
      box.copy(it.box).applyMatrix4(m.matrixWorld);
      it.slo.copy(box.min).subScalar(0.05); it.shi.copy(box.max).addScalar(0.05);
      it.lo.copy(box.min).subScalar(pad); it.hi.copy(box.max).addScalar(pad);
      it.valid = main && inView(it) && !(skipGroup && it.group != null && skipGroup(it.group));
      if (!it.valid) { it.n0 = 0; continue; }
      // seen: asked again every 4th frame (it is drawn meanwhile); with a hidden answer, or not asked since the last start, every frame
      if (!it.pending && (it.n0 > 0 || it.epoch !== epoch || ((frame + it.slot) & 3) === 0)) toQuery.push(it);
      if (it.n0 >= 3) hidden.add(m);
    }
    sunBegin();
    return hidden.size;
  }
  // a still frame: nothing skipped; a sun picture drawn without something is drawn whole again
  function idle() { hidden.clear(); armed = false; queryNow = false; if (probe) probe.visible = false; sunRest(); }
  function reset() { epoch++; sunEpoch++; for (const it of items.values()) it.n0 = 0; hidden.clear(); }
  function sunRest() { sunArmed = false; sunQueue = []; flush(); }
  // every sun picture drawn without something is drawn whole at the next render
  function flush() { if (sunLightsNow) inMap.forEach((s, c) => { if (s.size) { sunLightsNow[c].shadow.needsUpdate = true; s.clear(); } }); }
  function sunOff() { sunRest(); for (const s of sunSkip) s?.clear(); cascIdx.clear(); sunLightsNow = null; }

  // the sun's part of a moving frame: read its answers, choose what each picture leaves out, queue the next questions
  function sunBegin() {
    const L = sunLights() || null;
    if (!L?.length) { if (sunLightsNow) sunOff(); return; }
    if (L !== sunLightsNow || cascIdx.size !== L.length) {
      if (sunLightsNow) sunOff();
      sunLightsNow = L; sunEpoch++;
      L.forEach((l, c) => { cascIdx.set(l.shadow.getFrustum(), c); mapVP[c] ||= new THREE.Matrix4(); inMap[c] ||= new Set(); sunSkip[c] ||= new Set(); mapStamp[c] = -1; });
    }
    L[0].updateMatrixWorld(); sunDir.setFromMatrixPosition(L[0].target.matrixWorld).sub(sunTo.setFromMatrixPosition(L[0].matrixWorld)).normalize();
    const key = sunDir.x.toFixed(4) + ',' + sunDir.y.toFixed(4) + ',' + sunDir.z.toFixed(4);
    if (key !== sunKey) { sunKey = key; sunEpoch++; flush(); }          // the sun turned: what it reaches changes
    for (const [m, it] of items) for (let c = 0; c < it.sun.length; c++) {
      const e = it.sun[c]; if (!e?.pending) continue;
      if (!gl.getQueryParameter(e.q, gl.QUERY_RESULT_AVAILABLE)) { if (++e.wait > 30) { gl.deleteQuery(e.q); e.q = null; e.pending = false; e.n = 0; } continue; }
      const seen = gl.getQueryParameter(e.q, gl.QUERY_RESULT) > 0; e.pending = false;
      if (e.epoch !== sunEpoch) continue;
      if (!seen) { e.n++; sunHiddenN++; continue; }
      e.n = 0; sunSeenN++;
      if (inMap[c]?.has(m)) { inMap[c].delete(m); L[c].shadow.needsUpdate = true; }   // left out by mistake: its shadow back this frame
    }
    // what casts in the scene (visible meshes that cast, and which): a change (floors hidden, objects removed) asks again
    let cnt = 0, ids = 0;
    root.traverseVisible(o => { if (o.isMesh && o.castShadow) { cnt++; ids = (ids + o.id * 2654435761) % 4294967296; } });
    const sig = cnt + ':' + ids;
    if (sig !== casters) { if (casters) { sunEpoch++; flush(); } casters = sig; }
    // per picture: those not asked since the last start first, then those with one hidden answer to confirm, then
    // every other one again in turn from a small share (the answers stay right while the sun and the scene do)
    for (const s of sunSkip) s?.clear();
    const lists = L.map(() => [[], [], []]);
    for (let c = 0; c < L.length; c++) {
      if (mapStamp[c] < 0 || !L[c].shadow.map) continue;               // not drawn yet
      for (const [m, it] of items) {
        if (!m.castShadow || !m.visible) continue;
        const e = it.sun[c] ||= { q: null, pending: false, epoch: -1, n: 0, wait: 0 };
        if (e.epoch === sunEpoch && e.n >= 2) sunSkip[c].add(m);
        if (!e.pending) lists[c][e.epoch !== sunEpoch ? 0 : e.n === 1 ? 1 : 2].push(it);
      }
    }
    const per = L.map(() => []), at = L.map(() => 0);
    let left = sunBudget;
    for (const k of [1, 0]) {                                            // confirmations, then new ones: the pictures take turns
      at.fill(0);
      for (let more = true; more && left > 0;) {
        more = false;
        for (let c = 0; c < L.length && left > 0; c++) {
          const list = lists[c][k];
          while (at[c] < list.length) { const it = list[at[c]++]; if (insideMap(c, it)) { per[c].push(it); left--; break; } }
          if (at[c] < list.length) more = true;
        }
      }
    }
    for (let c = 0, again = Math.min(left, Math.ceil(sunBudget / 4)); c < L.length && again > 0; c++) {   // known ones again, in turn
      const list = lists[c][2], n = list.length, share = Math.ceil(again / (L.length - c));
      let took = 0;
      for (let k = 0; k < n && took < share; k++) { const it = list[(sunRR[c] + k) % n]; if (insideMap(c, it)) { per[c].push(it); took++; } }
      sunRR[c] = (sunRR[c] + share) % Math.max(1, n); again -= took;
    }
    sunQueue = [];
    per.forEach((list, c) => { for (const it of list) sunQueue.push(c, it); });   // grouped by picture: one framebuffer switch each
    sunArmed = true;
  }
  // the 5 cm larger box wholly inside picture c, and wholly behind its sun-side plane (an orthographic picture), and
  // covering at most an eighth of it (a bigger box costs many shadow texels to test and is seldom out of the sun)
  function insideMap(c, it) {
    const e = mapVP[c].elements, lo = it.slo, hi = it.shi;
    const cx = (lo.x + hi.x) / 2, cy = (lo.y + hi.y) / 2, cz = (lo.z + hi.z) / 2, hx = (hi.x - lo.x) / 2, hy = (hi.y - lo.y) / 2, hz = (hi.z - lo.z) / 2;
    let area = 1;
    for (let r = 0; r < 3; r++) {
      const v = e[r] * cx + e[4 + r] * cy + e[8 + r] * cz + e[12 + r], x = Math.abs(e[r]) * hx + Math.abs(e[4 + r]) * hy + Math.abs(e[8 + r]) * hz;
      if (r < 2) { if (v - x < -1 || v + x > 1) return false; area *= x; }
      else if (mapRev[c] ? v + x > 1 : v - x < -1) return false;
    }
    return area <= 1 / 8;
  }

  // ---- around the view's scene pass
  function arm(scene, camera) {
    if (!ok || !root) return;
    camera.updateMatrixWorld();
    vpM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    expect.setFromProjectionMatrix(vpM, camera.coordinateSystem, camera.reversedDepth);
    if (!probe) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
      probe = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, fog: false, toneMapped: false }));
      probe.name = 'occlusion probe'; probe.frustumCulled = false; probe.renderOrder = 1e9; probe.raycast = () => {};
      probe.userData.rta_runtime = true; probe.visible = false;
      probe.onAfterRender = (r, s, cam) => { if (queryNow && cam === armCam) { queryNow = false; ask(cam); } };
    }
    if (probe.parent !== scene) scene.add(probe);
    probe.visible = true; armed = true; queryNow = toQuery.length > 0 || sunQueue.length > 0; armCam = camera; skippedNow = 0; sunSkippedNow = 0;
  }
  function disarm() { armed = false; queryNow = false; sunArmed = false; if (probe) probe.visible = false; }

  // the boxes drawn against the picture's depth (the probe's state: depth test on, no colour or depth writes, no culling)
  function setup() {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const vs = sh(gl.VERTEX_SHADER, '#version 300 es\nuniform mat4 vp;uniform vec3 lo,hi;layout(location=0) in vec3 p;void main(){gl_Position=vp*vec4(mix(lo,hi,p),1.0);}');
    const fs = sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision lowp float;out vec4 c;void main(){c=vec4(0.0);}');
    prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl.deleteProgram(prog); prog = null; return false; }
    uVP = gl.getUniformLocation(prog, 'vp'); uLo = gl.getUniformLocation(prog, 'lo'); uHi = gl.getUniformLocation(prog, 'hi');
    const c = [], f = [[0, 2, 6, 4], [1, 3, 7, 5], [0, 1, 5, 4], [2, 3, 7, 6], [0, 1, 3, 2], [4, 5, 7, 6]];   // corners: bit 0 x, 1 y, 2 z
    for (const [a, b, d, e] of f) for (const k of [a, b, d, a, d, e]) c.push(k & 1, (k >> 1) & 1, (k >> 2) & 1);
    const prevVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING), prevBuf = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(c), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(prevVao); gl.bindBuffer(gl.ARRAY_BUFFER, prevBuf);
    return true;
  }
  function ask(camera) {
    if (!prog && !setup()) return;
    const prevProg = gl.getParameter(gl.CURRENT_PROGRAM), prevVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    vpM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).toArray(vpA);
    gl.useProgram(prog); gl.bindVertexArray(vao); gl.uniformMatrix4fv(uVP, false, vpA);
    for (const it of toQuery) {
      gl.uniform3f(uLo, it.lo.x, it.lo.y, it.lo.z); gl.uniform3f(uHi, it.hi.x, it.hi.y, it.hi.z);
      const q = it.q ||= gl.createQuery();
      gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, q); gl.drawArrays(gl.TRIANGLES, 0, 36); gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
      it.pending = true; it.epoch = epoch; it.wait = 0; asked++;
    }
    toQuery = [];
    if (sunQueue.length && sunLightsNow) askSun();
    gl.useProgram(prevProg); gl.bindVertexArray(prevVao);
  }
  // against each sun picture's depth: its framebuffer bound and its size as the viewport for the moment, then put back
  function askSun() {
    const prevDraw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), prevRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    renderer.getCurrentViewport(vpv);
    const scissor = gl.isEnabled(gl.SCISSOR_TEST); if (scissor) gl.disable(gl.SCISSOR_TEST);
    let cur = -1;
    for (let i = 0; i < sunQueue.length; i += 2) {
      const c = sunQueue[i], it = sunQueue[i + 1], e = it.sun[c];
      if (c !== cur) {
        const map = sunLightsNow[c]?.shadow.map; let fb = map && renderer.properties.get(map).__webglFramebuffer;
        if (Array.isArray(fb)) fb = fb[0];
        if (!fb) { cur = -2; continue; }
        cur = c; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, map.width, map.height);
        gl.uniformMatrix4fv(uVP, false, mapVP[c].toArray(vpA));
      } else if (cur === -2) continue;
      gl.uniform3f(uLo, it.slo.x, it.slo.y, it.slo.z); gl.uniform3f(uHi, it.shi.x, it.shi.y, it.shi.z);
      const q = e.q ||= gl.createQuery();
      gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, q); gl.drawArrays(gl.TRIANGLES, 0, 36); gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
      if (e.epoch !== sunEpoch) e.n = 0;                                 // answers count again from a new start
      e.pending = true; e.epoch = sunEpoch; e.wait = 0; sunAsked++;
    }
    sunQueue = [];
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, prevDraw); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prevRead);
    gl.viewport(vpv.x, vpv.y, vpv.z, vpv.w);
    if (scissor) gl.enable(gl.SCISSOR_TEST);
  }

  function dispose() {
    disarm(); hidden.clear(); sunOff();
    for (const it of items.values()) { if (it.q) gl.deleteQuery(it.q); for (const e of it.sun) if (e?.q) gl.deleteQuery(e.q); }
    for (const m of [...installed.keys()]) uninstall(m);
    items.clear(); root = null;
    if (probe) { probe.removeFromParent(); probe.geometry.dispose(); probe.material.dispose(); probe = null; }
    if (prog) { gl.deleteProgram(prog); prog = null; } if (vao) { gl.deleteVertexArray(vao); vao = null; }
  }

  return {
    get supported() { return ok; },
    begin, idle, arm, disarm, reset, dispose,
    // the sun's answers start again (something that casts was moved, hidden, removed or stopped casting)
    sunReset() { sunEpoch++; for (const s of sunSkip) s?.clear(); flush(); },
    skipped: m => hidden.has(m),
    sunSkipped: (m, c) => !!sunSkip[c]?.has(m),
    stats: () => ({ candidates: items.size, hidden: hidden.size, skippedLastPass: skippedNow, tested: [...items.values()].filter(i => i.valid).length, asked, answers: { seen: seenN, hidden: hiddenN },
      sun: { pictures: sunLightsNow?.length || 0, leftOut: sunSkip.map(s => s?.size || 0), leftOutLastRedraw: sunSkippedNow, drawnWithout: inMap.map(s => s?.size || 0), asked: sunAsked, answers: { seen: sunSeenN, hidden: sunHiddenN } } }),
  };
}
