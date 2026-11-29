// Render when still (the exported viewer): once the camera has rested for a moment, the view is
// path traced, as the 3D tab's Render photo does it: light bounced between surfaces, soft shadows
// from the sun and the sky, true reflections. It sharpens for as long as nothing moves, is cleared
// of noise by the denoiser (Open Image Denoise, denoise.js) and fades in over the live view. Any
// touch, drag, scroll, key or change of the light returns to the live view at once.
// Desktop: automatic. Phones: a "Render this view" button (path tracing is heavy for a phone).
//
// The tracer (three-gpu-pathtracer) does not trace instanced meshes: the plants and lamps nearest
// the camera are added as ordinary meshes for it, up to a triangle budget.

const STILL_MS = 650;
const LIGHT_SETTLE_MS = 900;          // after a change of the light: this much longer (1.55 s in all)                 // the camera at rest this long: rendering starts (desktop)
const FIRST_STILL_MS = 1500;          // the first time (the ray-tracing structure is built then, once)

// Only what the visitor changes counts (layers hidden or shown, floors, clip). What the viewer
// itself switches as the camera moves does not: the plants' levels of detail and picture cards,
// the phone's hiding of what is out of view, selection outlines. Counting those rebuilt the
// tracer's scene (a freeze of seconds) every time the camera came to rest.
const viewerManaged = o => { for (let n = o; n; n = n.parent) if (n.userData?.rta_foliage || n.userData?.rta_runtime || n.userData?.webSelectionOverlay || n.userData?.rta_lod_pair || /^LOD\d+$/.test(n.name) || n.name === 'Impostor') return true; return false; };
// three-gpu-pathtracer reads every texture with a mesh's first UV set, while three.js reads each
// texture's own channel (models from 3ds Max often put a material's maps on map channel 2). For the
// tracer's scene build only, such a mesh gets a stand-in geometry that shares all its data and has
// that UV set as its first. Returns the function that puts the meshes' own geometry back.
const TRACED_MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'transmissionMap', 'clearcoatMap', 'sheenColorMap', 'specularColorMap', 'iridescenceMap'];
export function tracerUvSets(THREE, scene) {
  const swapped = [];
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry?.isBufferGeometry) return;
    let channel = 0;
    for (const m of [].concat(o.material || [])) {
      for (const key of TRACED_MAPS) { const t = m?.[key]; if (t?.isTexture && t.channel) { channel = t.channel; break; } }
      if (channel) break;
    }
    const g = o.geometry, set = channel && g.getAttribute('uv' + channel);
    if (!set) return;
    const stand = new THREE.BufferGeometry();
    stand.index = g.index; Object.assign(stand.attributes, g.attributes, {uv: set});
    Object.assign(stand, {morphAttributes: g.morphAttributes, morphTargetsRelative: g.morphTargetsRelative, groups: g.groups, drawRange: g.drawRange,
      boundingBox: g.boundingBox, boundingSphere: g.boundingSphere, userData: g.userData});
    o.geometry = stand; swapped.push([o, g]);
  });
  return () => { for (const [o, g] of swapped) o.geometry = g; };
}

export function sceneKey(scene, extra = null) {
  let h = 2166136261; const mix = v => { h ^= v | 0; h = Math.imul(h, 16777619); };
  const shown = o => { for (let n = o; n; n = n.parent) if (!n.visible && !n.userData?.rta_culled) return false; return true; };
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o === extra || o.parent === extra || viewerManaged(o)) return;
    mix(o.id); const on = shown(o); mix(on ? 1 : 0); if (on) for (const e of o.matrixWorld.elements) mix(Math.round(e * 100));
  });
  return String(h >>> 0);
}

export function createStillRender(THREE, {renderer, scene, camera, present, load, mobile = false, busy = () => false, focus = null, grade = () => null, host = document.body}) {
  const settings = mobile
    ? {auto: false, pixels: 0.4e6, target: 96, denoiseAt: [12, 48, 96], tiles: 4, triangles: 1e5}
    : {auto: true, pixels: 1.0e6, target: 1024, denoiseAt: [16, 64, 256, 1024], tiles: 3, triangles: 4e5};
  // Each frame traces one tile (of tiles x tiles) of about pixels: small enough that a drag or a
  // scroll is answered at once even on a mid-range card. The denoiser then makes the picture sharp.
  let pt = null, Denoiser = null, denoiser = null, weightsURL = null, loading = null;
  let active = false, preparing = false, builtKey = '', lightsDirty = true, stillSince = 0, failed = null;
  let extra = null, clean = null, nextDenoise = 0, denoising = false, enabled = true;
  // Camera culling: only what is within `region` of the view is traced (its shadows and reflections
  // included); further away it is left out. The structure is built again only when the view has
  // gone well away from that area or zoomed far out, not on each turn of the camera.
  const region = {centre: new THREE.Vector3(), radius: 0};
  const reach = () => { const f = focus?.(); const d = f ? camera.position.distanceTo(f) : camera.position.y; return Math.min(3000, Math.max(150, 2.5 * Math.max(0, d) + 120)); };
  // built once for the whole scene: moving the camera never builds it again (that froze the view)
  const regionStale = () => !region.radius;
  const sphere = new THREE.Sphere();
  const outside = o => { const g = o.geometry; if (!g) return false; if (!g.boundingSphere) g.computeBoundingSphere(); sphere.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); return sphere.center.distanceTo(region.centre) - sphere.radius > region.radius; };
  // the visitor's own choice, kept on this computer: ray tracing when the camera rests, on or off
  // off until the visitor turns it on (its one-time build pauses the view for a moment)
  enabled = false;
  try { if (localStorage.getItem('rta-still-render') === 'on') enabled = true; } catch (_) {}
  const last = new THREE.Matrix4(), size = new THREE.Vector2();
  // Not on software graphics (SwiftShader, llvmpipe): the tracer's shader takes minutes there and
  // can crash the graphics process. Nor after the graphics context was ever lost on this page.
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
  if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) failed = new Error('software graphics: ' + gpu);
  if (!gl.getExtension('EXT_color_buffer_float')) failed = new Error('this graphics card cannot draw into float pictures');
  renderer.domElement.addEventListener('webglcontextlost', () => { failed = new Error('the graphics context was lost'); active = preparing = false; say(''); if (button) button.hidden = true; if (toggle) toggle.hidden = true; });

  // ---------------------------------------------------------------- the badge
  const badge = document.createElement('div');
  badge.setAttribute('role', 'status'); badge.className = 'rta-still-badge';
  badge.style.cssText = (mobile ? 'position:fixed;right:16px;bottom:16px;' : 'position:fixed;right:16px;top:124px;') + 'z-index:30;padding:6px 12px;border-radius:999px;font:500 12px/1.4 system-ui,sans-serif;'
    + 'color:#e2e8f0;background:rgba(15,23,42,.72);backdrop-filter:blur(8px);border:1px solid rgba(148,163,184,.25);pointer-events:none;opacity:0;transition:opacity .25s';
  host.append(badge);
  const say = text => { badge.textContent = text; badge.style.opacity = text ? '1' : '0'; };
  let button = null, toggle = null;
  if (!mobile) {
    toggle = document.createElement('button'); toggle.type = 'button';
    toggle.style.cssText = 'position:fixed;right:16px;top:88px;z-index:30;padding:5px 11px;border-radius:999px;border:1px solid rgba(148,163,184,.3);'
      + 'background:rgba(15,23,42,.72);color:#cbd5e1;font:500 12px system-ui,sans-serif;cursor:pointer;backdrop-filter:blur(8px)';
    toggle.title = 'When the camera rests, path trace the view (light bounced between surfaces, soft shadows, true reflections). Turn it off to keep only the live view.';
    const label = () => { toggle.textContent = 'Ray trace when still: ' + (enabled ? 'On' : 'Off'); toggle.setAttribute('aria-pressed', String(enabled)); };
    toggle.addEventListener('click', e => { e.stopPropagation(); enabled = !enabled; if (!enabled) stop(); try { localStorage.setItem('rta-still-render', enabled ? 'on' : 'off'); } catch (_) {} label(); });
    label(); host.append(toggle);
    if (failed) toggle.hidden = true;
  }
  if (mobile) {
    button = document.createElement('button'); button.type = 'button'; button.textContent = 'Render this view';
    button.style.cssText = 'position:fixed;right:12px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:30;padding:9px 14px;border-radius:999px;border:1px solid rgba(148,163,184,.35);'
      + 'background:rgba(15,23,42,.82);color:#e2e8f0;font:600 13px system-ui,sans-serif';
    button.addEventListener('click', e => { e.stopPropagation(); active || preparing ? stop() : start(); });
    host.append(button);
    if (failed) button.hidden = true;
  }

  // ---------------------------------------------------------------- the scene as the tracer sees it
  // the instanced plants and lamps nearest the camera, as ordinary meshes, within the budget
  function instancesAsMeshes() {
    const group = new THREE.Group(); group.name = 'Still render instances';
    const list = [], m = new THREE.Matrix4(), p = new THREE.Vector3();
    scene.updateMatrixWorld(true);
    scene.traverseVisible(o => {
      if (!o.isInstancedMesh || !o.count || Array.isArray(o.material) || !o.geometry?.attributes?.position) return;
      const tris = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); p.setFromMatrixPosition(m); if (p.distanceTo(region.centre) > region.radius) continue; list.push({o, matrix: m.clone(), tris, d: p.distanceToSquared(camera.position)}); }
    });
    list.sort((a, b) => a.d - b.d);
    let used = 0; const take = new Map();
    for (const item of list) { if (used + item.tris > settings.triangles) break; used += item.tris; if (!take.has(item.o)) take.set(item.o, []); take.get(item.o).push(item.matrix); }
    for (const [o, matrices] of take) group.add(merged(o.geometry, o.material, matrices));
    return group;
  }
  function merged(geometry, material, matrices) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry, n = g.attributes.position.count, out = new THREE.BufferGeometry();
    const names = ['position', 'normal', 'uv'].filter(k => g.attributes[k]);
    const arrays = Object.fromEntries(names.map(k => [k, new Float32Array(n * matrices.length * g.attributes[k].itemSize)]));
    const v = new THREE.Vector3(), normal = new THREE.Matrix3();
    matrices.forEach((matrix, c) => {
      normal.getNormalMatrix(matrix);
      for (let i = 0; i < n; i++) {
        const at = (c * n + i) * 3;
        v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(matrix); arrays.position.set([v.x, v.y, v.z], at);
        if (arrays.normal) { v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(normal).normalize(); arrays.normal.set([v.x, v.y, v.z], at); }
        if (arrays.uv) arrays.uv.set([g.attributes.uv.getX(i), g.attributes.uv.getY(i)], (c * n + i) * 2);
      }
    });
    for (const k of names) out.setAttribute(k, new THREE.BufferAttribute(arrays[k], g.attributes[k].itemSize));
    if (g !== geometry) g.dispose();
    const mesh = new THREE.Mesh(out, material); mesh.frustumCulled = false; return mesh;
  }
  // what makes the traced scene out of date: the meshes, whether they show, where they are
  const keyOfScene = () => sceneKey(scene, extra);

  // ---------------------------------------------------------------- start, stop
  async function libraries() {
    if (!loading) loading = (async () => {
      const mods = await load();
      pt = new mods.WebGLPathTracer(renderer);
      Object.assign(pt, {renderDelay: 0, minSamples: 2, fadeDuration: 350, rasterizeScene: true, dynamicLowRes: false, bounces: 5, filterGlossyFactor: 0.5});
      pt.tiles.set(settings.tiles, settings.tiles);
      // the tracer leaves its own picture as the drawing target: both draw to the screen
      pt.rasterizeSceneCallback = () => { renderer.setRenderTarget(null); present(); };
      // the denoised picture, once there is one, instead of the samples so far
      // graded like the live view (the exported look: film response, colour, LUT) when the file
      // has one, so the rendered picture and the live view match; else as the tracer draws it
      pt.renderToCanvasCallback = (target, r, quad) => {
        const picture = clean?.shown ? clean.out.texture : target.texture, look = grade?.();
        if (look?.present) { look.present(picture); return; }
        quad.material.map = picture; r.setRenderTarget(null); const auto = r.autoClear; r.autoClear = false; quad.render(r); r.autoClear = auto;
      };
      Denoiser = mods.Denoiser; weightsURL = mods.weightsURL;
    })();
    return loading;
  }
  async function start() {
    if (active || preparing || failed || !enabled || busy()) return;
    preparing = true; say('Preparing the render…');
    try {
      await libraries();
      const key = keyOfScene();
      if (key !== builtKey || !extra || regionStale()) {
        region.centre.copy(camera.position); region.radius = Infinity;
        if (extra) { scene.remove(extra); extra.traverse(o => o.geometry?.dispose()); extra = null; }
        extra = instancesAsMeshes(); scene.add(extra);
        say('Preparing the render (once): building the ray-tracing structure…');
        // the merged copies are for the tracer only: the live view keeps drawing the instances
        // built here (the async build needs a web worker the single-file viewer does not have);
        // one frame first so the badge shows while it works
        await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
        // what the phone hid only for being out of view still casts shadows and shows in reflections
        const unhidden = []; scene.traverse(o => { if (o.userData?.rta_culled && !o.visible) { o.visible = true; unhidden.push(o); } });
        // camera culling: meshes beyond the region are left out of the tracer's scene
        const culled = []; scene.traverseVisible(o => { if (o.isMesh && !o.isInstancedMesh && o.parent !== extra && outside(o)) { o.visible = false; culled.push(o); } });
        const ownUv = tracerUvSets(THREE, scene);
        try { pt.setScene(scene, camera); } finally { ownUv(); extra.visible = false; for (const o of unhidden) o.visible = false; for (const o of culled) o.visible = true; }
        builtKey = keyOfScene(); lightsDirty = false;
      } else {
        pt.updateCamera();
        if (lightsDirty) { pt.updateLights(); pt.updateEnvironment(); lightsDirty = false; }
      }
      // as many pixels as the budget allows (the denoiser's time grows with them too)
      renderer.getDrawingBufferSize(size);
      pt.renderScale = Math.min(1, Math.sqrt(settings.pixels / Math.max(1, size.x * size.y)));
      pt.reset(); clean = null; nextDenoise = 0;
      camera.updateMatrixWorld(); last.copy(camera.matrixWorld);
      if (preparing) active = true;          // stop() during preparing cancels
    } catch (error) {
      failed = error; say(''); console.warn('Render when still is not available here:', error);
      if (button) button.hidden = true;
    } finally { preparing = false; }
  }
  function stop() {
    preparing = false;
    if (!active) { say(''); return; }
    active = false; say('');
    if (clean) clean.shown = false;
  }

  // ---------------------------------------------------------------- the denoiser
  function auxMaterial(m, kind) {
    const a = m.clone();
    a.fog = false; a.toneMapped = false; a.transparent = false; a.blending = THREE.NoBlending; a.lightMap = null;
    if (m.transparent && (m.map || m.alphaMap)) a.alphaTest = Math.max(m.alphaTest || 0, 0.5);
    a.onBeforeCompile = sh => {
      const normal = sh.fragmentShader.includes('#include <normal_fragment_begin>') ? 'normal' : 'vec3(0.0)';
      const out = kind === 'albedo' ? 'gl_FragColor = vec4(clamp(diffuseColor.rgb, 0.0, 1.0), 1.0);' : `gl_FragColor = vec4(${normal}, 1.0);`;
      sh.fragmentShader = sh.fragmentShader.replace(/}\s*$/, out + '\n}');
    };
    a.customProgramCacheKey = () => 'rta-still-aux-' + kind;
    return a;
  }
  function renderAux(w, h) {
    const make = () => new THREE.WebGLRenderTarget(w, h, {type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter});
    const out = {albedo: make(), normal: make()}, keep = {target: renderer.getRenderTarget(), bg: scene.background, fog: scene.fog, shadows: renderer.shadowMap.autoUpdate, clear: renderer.getClearAlpha()};
    const swapped = []; scene.traverseVisible(o => { if (o.isMesh && o.material) swapped.push([o, o.material]); });
    renderer.shadowMap.autoUpdate = false; scene.fog = null;
    try {
      for (const kind of ['albedo', 'normal']) {
        const made = new Map(), one = x => { if (!made.has(x)) made.set(x, auxMaterial(x, kind)); return made.get(x); };
        for (const [o, m] of swapped) o.material = Array.isArray(m) ? m.map(one) : one(m);
        scene.background = kind === 'albedo' ? keep.bg : null;
        renderer.setRenderTarget(out[kind]); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, camera);
        for (const material of made.values()) material.dispose();
      }
    } finally {
      for (const [o, m] of swapped) o.material = m;
      scene.background = keep.bg; scene.fog = keep.fog; renderer.shadowMap.autoUpdate = keep.shadows;
      renderer.setRenderTarget(keep.target); renderer.setClearAlpha(keep.clear);
    }
    return out;
  }
  async function denoise() {
    if (denoising || !Denoiser) return;
    denoising = true;
    try {
      if (!denoiser) denoiser = await Denoiser.load(renderer.getContext(), weightsURL);
      if (!active) return;
      const target = pt.target, w = target.width, h = target.height;
      if (!clean || clean.w !== w || clean.h !== h) {
        if (clean) for (const t of [clean.albedo, clean.normal, clean.out]) t.dispose();
        const aux = renderAux(w, h), out = new THREE.WebGLRenderTarget(w, h, {type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter});
        renderer.initRenderTarget(out);
        clean = {w, h, albedo: aux.albedo, normal: aux.normal, out, shown: false};
      }
      const tex = t => renderer.properties.get(t.texture).__webglTexture;
      try { denoiser.denoise({color: tex(target), albedo: tex(clean.albedo), normal: tex(clean.normal), output: tex(clean.out), width: w, height: h}); }
      finally { renderer.resetState(); }
      clean.shown = true;
    } catch (error) {
      Denoiser = null; console.warn('The denoiser is not available here:', error);
    } finally { denoising = false; }
  }

  // ---------------------------------------------------------------- every frame
  // Returns true when it drew the frame (the viewer then does not draw its own).
  function frame(now) {
    camera.updateMatrixWorld();
    const moved = !last.equals(camera.matrixWorld);
    if (moved) { last.copy(camera.matrixWorld); stillSince = Math.max(stillSince, now); if (active || preparing) stop(); return false; }
    if (busy() || held.size) { if (active) stop(); if (held.size) stillSince = now; return false; }
    if (!active) {
      if (settings.auto && enabled && !preparing && !failed && now - stillSince > (builtKey ? STILL_MS : FIRST_STILL_MS)) start();
      return false;
    }
    const samples = Math.floor(pt.samples);
    pt.renderSample();                         // past the target it only shows the picture (sampleCap)
    if (!denoising && samples >= (settings.denoiseAt[nextDenoise] ?? Infinity)) { nextDenoise++; denoise(); }
    say(samples >= settings.target ? 'Rendered' : `Rendering · ${samples} samples`);
    return true;
  }
  // stop sampling once the target is reached: the tracer then only shows its picture
  const sampleCap = () => { if (pt) pt.pausePathTracing = active && pt.samples >= settings.target; };

  // anything the visitor does returns to the live view; a change of the light also updates it
  // A slider being dragged (a pointer held down) never starts it, and after a change of the light
  // it waits LIGHT_SETTLE_MS more: the picture does not swap between the live and the traced light
  // while the sun is being moved (that was a flicker).
  const held = new Set();
  const interrupt = (extra = 0) => { stillSince = Math.max(stillSince, performance.now() + extra); if (active || preparing) stop(); };
  for (const type of ['pointerdown', 'wheel', 'keydown']) addEventListener(type, e => { if (button && e.target === button) return; if (type === 'pointerdown') held.add(e.pointerId); interrupt(); }, {capture: true, passive: true});
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => { held.delete(e.pointerId); }, {capture: true, passive: true});
  addEventListener('blur', () => held.clear());
  // (a change that hides or moves meshes is found by keyOfScene when rendering starts again)
  for (const type of ['input', 'change']) document.addEventListener(type, () => { lightsDirty = true; interrupt(LIGHT_SETTLE_MS); }, true);

  return {
    frame(now) { sampleCap(); return frame(now); },
    stop, start,
    set enabled(v) { enabled = !!v; if (!enabled) stop(); },
    get enabled() { return enabled; },
    get active() { return active; },
    invalidate() { lightsDirty = true; builtKey = ''; interrupt(); },
    dispose() { stop(); badge.remove(); button?.remove(); toggle?.remove(); if (extra) scene.remove(extra); pt?.dispose(); },
  };
}
