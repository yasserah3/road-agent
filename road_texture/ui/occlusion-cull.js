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
export function createOcclusionCull(THREE, { renderer, minTriangles = 2000, maxMeshes = 800, groupOf = () => null }) {
  const gl = renderer.getContext();
  const ok = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  const items = new Map();                 // mesh -> {box (local), lo, hi (world, padded), q, pending, epoch, hidden answers in a row, group}
  const hidden = new Set(), installed = new Map();
  const expect = new THREE.Frustum(), vpM = new THREE.Matrix4(), vpA = new Float32Array(16);
  const box = new THREE.Box3(), v = new THREE.Vector4(), camPos = new THREE.Vector3(), lastPos = new THREE.Vector3();
  let topCount = -1, armed = false, queryNow = false, armCam = null, mainF = null, root = null, frame = 0, gathered = -1e9, epoch = 0;
  let lastBegin = 0, travel = 0, prog = null, vao = null, uVP = null, uLo = null, uHi = null, toQuery = [], skippedNow = 0, asked = 0, seenN = 0, hiddenN = 0;
  let probe = null;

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
        items.set(m, { box: g.boundingBox.clone(), lo: new THREE.Vector3(), hi: new THREE.Vector3(), q: null, pending: false, epoch: -1, n0: 0, group: groupOf(m), valid: false, wait: 0 });
        install(m);
      }
    }
    for (const [m, it] of items) if (!keep.has(m)) { if (it.q) gl.deleteQuery(it.q); items.delete(m); hidden.delete(m); uninstall(m); }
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
  function begin(world, camera, { skipGroup = null } = {}) {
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
      it.lo.copy(box.min).subScalar(pad); it.hi.copy(box.max).addScalar(pad);
      it.valid = inView(it) && !(skipGroup && it.group != null && skipGroup(it.group));
      if (!it.valid) { it.n0 = 0; continue; }
      if (!it.pending) toQuery.push(it);
      if (it.n0 >= 3) hidden.add(m);
    }
    return hidden.size;
  }
  // a still frame: nothing skipped
  function idle() { hidden.clear(); armed = false; queryNow = false; if (probe) probe.visible = false; }
  function reset() { epoch++; for (const it of items.values()) it.n0 = 0; hidden.clear(); }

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
    probe.visible = true; armed = true; queryNow = toQuery.length > 0; armCam = camera; skippedNow = 0;
  }
  function disarm() { armed = false; queryNow = false; if (probe) probe.visible = false; }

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
    gl.useProgram(prevProg); gl.bindVertexArray(prevVao);
  }

  function dispose() {
    disarm(); hidden.clear();
    for (const it of items.values()) if (it.q) gl.deleteQuery(it.q);
    for (const m of [...installed.keys()]) uninstall(m);
    items.clear(); root = null;
    if (probe) { probe.removeFromParent(); probe.geometry.dispose(); probe.material.dispose(); probe = null; }
    if (prog) { gl.deleteProgram(prog); prog = null; } if (vao) { gl.deleteVertexArray(vao); vao = null; }
  }

  return {
    get supported() { return ok; },
    begin, idle, arm, disarm, reset, dispose,
    skipped: m => hidden.has(m),
    stats: () => ({ candidates: items.size, hidden: hidden.size, skippedLastPass: skippedNow, tested: [...items.values()].filter(i => i.valid).length, asked, answers: { seen: seenN, hidden: hiddenN } }),
  };
}
