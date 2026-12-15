// Render passes of the 3D view, for the Agent's renders (the same channels as the training set):
//   beauty    the view as it is drawn (its still, refined picture);
//   albedo    the colour of each surface with its maps, no light (sRGB);
//   normal    camera space: R = +X (right), G = +Y (up), B = +Z (toward the camera), as 0.5 + n / 2;
//   depth     the distance along the view, near = white, far = black, nothing = black;
//   ao        ambient occlusion worked out from depth and normal (white = open);
//   lighting  the light each pixel gets: beauty ÷ albedo (half, so twice the albedo is white);
//   clay      every surface one light grey under the scene's lights, with the view's tone mapping;
//   wireframe the triangles' edges over clay (only for scenes up to 3 M triangles in view);
//   ids       one flat colour per scene object (layer copy), for masks.
// Each pass is drawn into a render target with stand-in materials made from the scene's own (their maps
// kept, so cut-out leaves stay cut out) for one moment, then every material is put back. Parts drawn by
// shaders of their own (clouds, impostors), helpers, gizmos, labels, stars and the grid are left out of the
// passes other than beauty. Nothing in the scene is changed.

export const PASS_ORDER = ['beauty', 'albedo', 'normal', 'depth', 'ao', 'lighting', 'clay', 'wireframe', 'ids', 'mask'];
export const PASS_INFO = {
  beauty: 'The view as drawn', albedo: 'Surface colour, no light', normal: 'Camera-space normals (R=+X, G=+Y, B=+Z to camera)',
  depth: 'Distance along the view, near = white', ao: 'Ambient occlusion, white = open', lighting: 'Light per pixel (beauty ÷ albedo)',
  clay: 'One grey under the scene’s lights', wireframe: 'Triangle edges over clay', ids: 'One colour per object', mask: 'Where there is a surface',
};
export const DEFAULT_PASSES = ['beauty', 'albedo', 'normal', 'depth', 'ao', 'lighting', 'clay', 'ids'];

const sleep = ms => new Promise(r => setTimeout(r, ms));

// the 3D view must exist; it is made the first time the 3D tab opens
export async function ensureView() {
  if (window.rta3DView?.renderer) return window.rta3DView;
  const back = document.querySelector('.tabs[role="tablist"] .tab[aria-selected="true"]');
  document.querySelector('.tabs[role="tablist"] .tab[data-tab="view3d"]')?.click();
  for (let i = 0; i < 100 && !window.rta3DView?.renderer; i++) await sleep(50);
  await sleep(120);
  if (back && back.dataset.tab !== 'view3d') back.click();
  if (!window.rta3DView?.renderer) throw new Error('The 3D view could not start (WebGL2 is needed).');
  return window.rta3DView;
}

function skipNode(o) {
  if (o.isLight || o.isPoints || o.isSprite || o.isLine || o.isLineSegments || o.isLineLoop || o.type === 'GridHelper') return true;
  if (o.isTransformControlsRoot || o.isTransformControlsGizmo || o.isTransformControlsPlane || /^TransformControls/.test(o.type || '')) return true;
  const u = o.userData || {};
  if (u.rta_runtime || u.rtaOverlay || u.interiorMark) return true;
  const n = o.name || '';
  if (n === 'grid' || n === '_rtaClouds' || (n.startsWith('_') && n !== '_decals3D')) return true;
  return false;
}
const ownShader = m => m.isShaderMaterial || m.isRawShaderMaterial || m.type === 'ShaderMaterial';
const usable = m => m && m.visible !== false && m.colorWrite !== false && !ownShader(m) && m.blending !== 2 /* AdditiveBlending */;

// what the passes draw: [mesh, its material] for the meshes they can stand in for; the rest is hidden
function collect(scene) {
  const meshes = [], hide = [];
  const walk = o => {
    if (!o.visible) return;
    if (o !== scene && skipNode(o)) { hide.push(o); return; }
    if (o.isMesh) {
      const ms = [].concat(o.material);
      if (ms.some(usable)) meshes.push([o, o.material]);
      else hide.push(o);
    }
    for (const c of o.children) walk(c);
  };
  walk(scene);
  return { meshes, hide };
}

const MAPPED = (m) => m.map && (m.alphaTest > 0 || m.transparent || m.map.format === 1023 /* RGBAFormat */);
function cutOut(m, a) {
  // keep a cut-out picture's holes (leaves, fences): its alpha, with alpha test
  if (MAPPED(m)) { a.map = m.map; a.alphaTest = Math.max(m.alphaTest || 0, 0.5); }
  if (m.alphaMap) { a.alphaMap = m.alphaMap; a.alphaTest = Math.max(m.alphaTest || 0, 0.5); }
  a.side = m.side; a.transparent = false; a.depthWrite = true; a.fog = false;
  if (m.displacementMap) { a.displacementMap = m.displacementMap; a.displacementScale = m.displacementScale; a.displacementBias = m.displacementBias; }
  return a;
}
function toneFn(THREE, renderer) {
  const t = renderer.toneMapping;
  return t === THREE.AgXToneMapping ? 'AgXToneMapping' : t === THREE.ACESFilmicToneMapping ? 'ACESFilmicToneMapping' : t === THREE.NeutralToneMapping ? 'NeutralToneMapping'
    : t === THREE.ReinhardToneMapping ? 'ReinhardToneMapping' : t === THREE.CineonToneMapping ? 'CineonToneMapping' : t === THREE.LinearToneMapping ? 'LinearToneMapping' : '';
}

// a stand-in material for one pass (kept per source material and pass, so the next render is quick)
const STAND_INS = new WeakMap();
function standIn(THREE, m, kind, renderer, cache, idColor) {
  if (!usable(m)) { const x = new THREE.MeshBasicMaterial({ visible: false }); return x; }
  let c = cache.get(m);
  // a material changed since (a new map, other settings): its stand-ins are made again
  if (c && c.ver !== m.version) { for (const [k, a] of Object.entries(c)) if (k !== 'ver') a.dispose(); c = null; }
  if (!c) cache.set(m, c = { ver: m.version });
  const key = kind === 'ids' ? 'ids' + idColor.getHexString() : kind.endsWith('clay') ? kind + toneFn(THREE, renderer) : kind;
  if (c[key]) { if (kind === 'albedo' && m.color) c[key].color.copy(m.color); return c[key]; }
  let a;
  if (kind === 'albedo') {
    a = cutOut(m, new THREE.MeshBasicMaterial({ color: m.color ? m.color.clone() : new THREE.Color(0.8, 0.8, 0.8), vertexColors: !!m.vertexColors }));
    a.map = m.map || null; a.toneMapped = false;
    a.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor = sRGBTransferOETF(vec4(clamp(diffuseColor.rgb, 0.0, 1.0), 1.0));'); };
  } else if (kind === 'normal' || kind === 'depth') {
    a = cutOut(m, new THREE.MeshMatcapMaterial({ flatShading: !!m.flatShading }));
    if (kind === 'normal' && m.normalMap) { a.normalMap = m.normalMap; a.normalMapType = m.normalMapType; if (m.normalScale) a.normalScale = m.normalScale.clone(); }
    if (kind === 'normal' && m.bumpMap) { a.bumpMap = m.bumpMap; a.bumpScale = m.bumpScale; }
    a.toneMapped = false;
    const out = kind === 'normal' ? 'gl_FragColor = vec4(normalize(normal) * 0.5 + 0.5, 1.0);' : 'gl_FragColor = vec4(vViewPosition.z, 0.0, 0.0, 1.0);';
    a.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n' + out); };
  } else if (kind === 'clay' || kind === 'wireclay') {
    a = cutOut(m, new THREE.MeshStandardMaterial({ color: new THREE.Color(0.62, 0.62, 0.62), roughness: 0.85, metalness: 0, flatShading: !!m.flatShading }));
    if (m.normalMap) { a.normalMap = m.normalMap; a.normalMapType = m.normalMapType; if (m.normalScale) a.normalScale = m.normalScale.clone(); }
    if (kind === 'wireclay') { a.polygonOffset = true; a.polygonOffsetFactor = 1; a.polygonOffsetUnits = 1; }
    const tone = toneFn(THREE, renderer);
    a.onBeforeCompile = sh => {
      // three leaves the tone-mapping functions out of shaders drawn into a render target: bring them in
      if (tone) sh.fragmentShader = sh.fragmentShader.replace('void main() {', `#ifndef TONE_MAPPING\n${THREE.ShaderChunk.tonemapping_pars_fragment}\n#endif\nvoid main() {`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = diffuse;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>\ngl_FragColor = sRGBTransferOETF(vec4(${tone ? tone + '(outgoingLight)' : 'clamp(outgoingLight, 0.0, 1.0)'}, 1.0));`);
    };
  } else if (kind === 'wire') {
    a = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.02, 0.03, 0.05), wireframe: true, side: m.side, depthTest: true, polygonOffset: false });
    a.toneMapped = false;
  } else if (kind === 'ids') {
    a = cutOut(m, new THREE.MeshBasicMaterial({ color: idColor.clone() }));
    a.toneMapped = false;
    a.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor = vec4(diffuse, 1.0);'); };
  }
  a.customProgramCacheKey = () => 'ag-pass-' + key.replace(/^ids.*/, 'ids');
  return c[key] = a;
}

// the scene object (layer copy) a mesh belongs to
function ownerId(o) {
  for (let x = o; x; x = x.parent) { const id = x.userData?.road_object?.copy_id; if (id != null) return String(id); }
  return 'mesh:' + o.id;
}
function idColour(THREE, key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  const hue = ((h >>> 0) % 997) / 997, sat = 0.55 + ((h >>> 10) % 40) / 100, val = 0.6 + ((h >>> 18) % 35) / 100;
  const c = new THREE.Color().setHSL(hue, sat, val * 0.6);
  return new THREE.Color().setRGB(Math.round(c.r * 255) / 255, Math.round(c.g * 255) / 255, Math.round(c.b * 255) / 255, THREE.LinearSRGBColorSpace);
}

function readRT(renderer, rt, w, h, float) {
  const buf = float ? new Float32Array(w * h * 4) : new Uint8Array(w * h * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf);
  // rows bottom-up -> top-down
  const row = w * 4, out = float ? new Float32Array(buf.length) : new Uint8ClampedArray(buf.length);
  for (let y = 0; y < h; y++) out.set(buf.subarray((h - 1 - y) * row, (h - y) * row), y * row);
  return out;
}

// draw the passes; returns {w, h, passes: {name: ImageData}, depthRange, ids: {hex: copyId}, ms, left: n}
export async function renderPasses(THREE, kinds = DEFAULT_PASSES, { maxSide = 1600, onProgress = null } = {}) {
  const t0 = performance.now();
  const view = await ensureView();
  const { renderer, scene, camera } = view;
  const ctl = window.view3dControl;
  const want = new Set(kinds);
  if (want.has('lighting')) { want.add('beauty'); want.add('albedo'); }
  if (want.has('ao')) { want.add('depth'); want.add('normal'); }
  if (want.has('wireframe')) want.add('clay');
  const cw = renderer.domElement.width || 1280, ch = renderer.domElement.height || 720;
  const k = Math.min(1, maxSide / Math.max(cw, ch));
  const w = Math.max(16, Math.round(cw * k)), h = Math.max(16, Math.round(ch * k));
  const out = { w, h, passes: {}, ids: {}, depthRange: null, left: 0 };
  const step = (name, i, n) => onProgress?.(name, i, n);
  let done = 0; const total = want.size;

  // beauty: the view as it is drawn
  if (want.has('beauty')) {
    step('beauty', done, total);
    // without the selection's outline and gizmo: the selection is put back right after
    const sapi = window.rtaSceneAPI, sel = [...(sapi?.selectedIds || [])];
    let url;
    if (sel.length && sapi.clearSelection) { sapi.clearSelection(); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }
    try { url = ctl?.capture?.(); }
    finally { if (sel.length && sapi.selectIds) sapi.selectIds(sel); }
    if (!url) throw new Error('The 3D view could not draw.');
    out.passes.beauty = await imageDataOf(url, w, h);
    done++;
  }
  const others = ['albedo', 'normal', 'depth', 'clay', 'ids'].filter(x => want.has(x));
  if (others.length) {
    const { meshes, hide } = collect(scene);
    out.left = hide.length;
    const keep = { target: renderer.getRenderTarget(), colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), auto: renderer.autoClear,
      shadows: renderer.shadowMap.autoUpdate, bg: scene.background, fog: scene.fog, over: scene.overrideMaterial, xr: renderer.xr?.enabled };
    const hidden = hide.map(o => [o, o.visible]);
    const cache = STAND_INS;
    const idCols = new Map();
    const rts = [];
    try {
      for (const [o] of hidden) o.visible = false;
      scene.background = null; scene.fog = null; scene.overrideMaterial = null;
      renderer.shadowMap.autoUpdate = false;
      renderer.autoClear = true;
      const draw = (kind, opt = {}) => {
        const rt = new THREE.WebGLRenderTarget(w, h, { type: opt.float ? THREE.FloatType : THREE.UnsignedByteType, samples: opt.samples ?? 4, depthBuffer: true });
        rts.push(rt);
        for (const [o, m] of meshes) {
          let col = null;
          if (kind === 'ids') { const id = ownerId(o); col = idCols.get(id); if (!col) { col = idColour(THREE, id); idCols.set(id, col); out.ids['#' + col.getHexString()] = id; } }
          o.material = Array.isArray(m) ? m.map(x => standIn(THREE, x, kind, renderer, cache, col)) : standIn(THREE, m, kind, renderer, cache, col);
        }
        renderer.setRenderTarget(rt);
        renderer.setClearColor(opt.clear ?? 0x000000, 0);
        renderer.clear();
        renderer.render(scene, camera);
        if (opt.then) opt.then(rt);
        return readRT(renderer, rt, w, h, !!opt.float);
      };
      for (const kind of others) {
        step(kind, done, total);
        if (kind === 'albedo') out.passes.albedo = toImage(draw('albedo'), w, h);
        else if (kind === 'normal') out.passes.normal = toImage(draw('normal'), w, h);
        else if (kind === 'ids') { const px = draw('ids', { samples: 0 }); out.passes.ids = toImage(px, w, h); out.passes.mask = maskOf(px, w, h); }
        else if (kind === 'depth') {
          const f = draw('depth', { float: true, samples: 0 });
          out.depthView = new Float32Array(w * h);
          for (let i = 0; i < w * h; i++) out.depthView[i] = f[i * 4 + 3] > 0 ? f[i * 4] : 0;
          const r = depthImage(out.depthView, w, h);
          out.passes.depth = r.img; out.depthRange = r.range;
        } else if (kind === 'clay') {
          out.passes.clay = toImage(draw('clay'), w, h);
          if (want.has('wireframe')) {
            const st = ctl?.stats?.();
            if (st && st.triangles > 3e6) out.wireSkipped = `The view has ${st.triangles.toLocaleString('en-US')} triangles; the wireframe is drawn for up to 3 M.`;
            else {
              // clay pushed back a little, then the edges on top into the same target (no multisampling, so its
              // depth stays and hidden edges stay hidden)
              const wire = draw('wireclay', { samples: 0, then: () => {
                for (const [o, m] of meshes) o.material = Array.isArray(m) ? m.map(x => standIn(THREE, x, 'wire', renderer, cache)) : standIn(THREE, m, 'wire', renderer, cache);
                renderer.autoClear = false; renderer.render(scene, camera); renderer.autoClear = true;
              } });
              out.passes.wireframe = toImage(wire, w, h);
            }
            done++;
          }
        }
        done++;
        await sleep(0);
      }
    } finally {
      for (const [o, m] of meshes) o.material = m;
      for (const [o, v] of hidden) o.visible = v;
      scene.background = keep.bg; scene.fog = keep.fog; scene.overrideMaterial = keep.over;
      renderer.setRenderTarget(keep.target); renderer.setClearColor(keep.colour, keep.alpha);
      renderer.autoClear = keep.auto; renderer.shadowMap.autoUpdate = keep.shadows;
      for (const rt of rts) rt.dispose();
    }
  }
  if (want.has('ao') && out.depthView && out.passes.normal) { step('ao', done, total); out.passes.ao = aoImage(THREE, out.depthView, out.passes.normal, w, h, camera); done++; }
  if (want.has('lighting') && out.passes.beauty && out.passes.albedo) { step('lighting', done, total); out.passes.lighting = lightingImage(out.passes.beauty, out.passes.albedo, out.passes.mask); done++; }
  for (const k2 of Object.keys(out.passes)) if (!kinds.includes(k2) && !(k2 === 'mask' && kinds.includes('ids')) && !(k2 === 'wireframe' && kinds.includes('wireframe'))) delete out.passes[k2];
  out.camera = { position: camera.position.toArray().map(v => +v.toFixed(3)), fov: camera.fov, near: camera.near, far: camera.far, ortho: !!camera.isOrthographicCamera };
  out.ms = Math.round(performance.now() - t0);
  return out;
}

// ------------------------------------------------------------------ images
export async function imageDataOf(src, w, h) {
  const blob = src instanceof Blob ? src : await (await fetch(src)).blob();
  const bmp = await createImageBitmap(blob);
  const W = w || bmp.width, H = h || bmp.height;
  const c = new OffscreenCanvas(W, H), g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, W, H);
  bmp.close?.();
  return g.getImageData(0, 0, W, H);
}
function toImage(px, w, h) {
  const d = new Uint8ClampedArray(px.length);
  for (let i = 0; i < px.length; i += 4) { const a = px[i + 3]; d[i] = a ? px[i] : 0; d[i + 1] = a ? px[i + 1] : 0; d[i + 2] = a ? px[i + 2] : 0; d[i + 3] = 255; }
  return new ImageData(d, w, h);
}
function maskOf(px, w, h) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const v = px[i * 4 + 3] ? 255 : 0; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  return new ImageData(d, w, h);
}
function depthImage(z, w, h) {
  const vals = [];
  for (let i = 0; i < z.length; i += Math.max(1, Math.floor(z.length / 20000))) if (z[i] > 0) vals.push(z[i]);
  vals.sort((a, b) => a - b);
  const near = vals.length ? vals[Math.floor(vals.length * 0.005)] : 0, far = vals.length ? vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.995))] : 1;
  const span = Math.max(1e-6, far - near), d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < z.length; i++) { const v = z[i] > 0 ? Math.round(255 * (1 - Math.min(1, Math.max(0, (z[i] - near) / span)))) : 0; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  return { img: new ImageData(d, w, h), range: { near: +near.toFixed(3), far: +far.toFixed(3) } };
}
const LIN = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
export const toLinear = v => LIN[v];
export const toSRGB = x => { x = Math.min(1, Math.max(0, x)); return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055)); };
function lightingImage(beauty, albedo, mask) {
  const b = beauty.data, a = albedo.data, m = mask?.data, d = new Uint8ClampedArray(b.length);
  for (let i = 0; i < b.length; i += 4) {
    if (m && !m[i]) { d[i] = d[i + 1] = d[i + 2] = 0; d[i + 3] = 255; continue; }
    for (let c = 0; c < 3; c++) d[i + c] = toSRGB(LIN[b[i + c]] / Math.max(0.04, LIN[a[i + c]]) * 0.5);
    d[i + 3] = 255;
  }
  return new ImageData(d, beauty.width, beauty.height);
}
// screen-space ambient occlusion from the view depth (metres along the view) and the camera-space normals
function aoImage(THREE, z, normalImg, w, h, cam) {
  const n = normalImg.data, out = new Float32Array(w * h);
  const persp = !cam.isOrthographicCamera;
  const tanY = persp ? Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) : 1, tanX = tanY * w / h;
  const oh = cam.isOrthographicCamera ? (cam.top - cam.bottom) / cam.zoom : 0, ow = cam.isOrthographicCamera ? (cam.right - cam.left) / cam.zoom : 0;
  const px = (x, zz) => persp ? ((x + 0.5) / w * 2 - 1) * zz * tanX : ((x + 0.5) / w - 0.5) * ow;
  const py = (y, zz) => persp ? (1 - (y + 0.5) / h * 2) * zz * tanY : (0.5 - (y + 0.5) / h) * oh;
  // the radius: half a metre, at least what 2 px are at the median distance
  const zs = []; for (let i = 0; i < z.length; i += 97) if (z[i] > 0) zs.push(z[i]);
  zs.sort((a, b) => a - b);
  const zMed = zs[zs.length >> 1] || 10;
  const R = Math.max(0.35, Math.min(2.5, zMed * 0.02));
  const N = 12, golden = 2.399963;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, zz = z[i];
    if (!(zz > 0)) { out[i] = 1; continue; }
    const nx = n[i * 4] / 127.5 - 1, ny = n[i * 4 + 1] / 127.5 - 1, nz = n[i * 4 + 2] / 127.5 - 1;
    const Px = px(x, zz), Py = py(y, zz), Pz = -zz;
    const rpx = Math.min(48, Math.max(2, persp ? R / (zz * 2 * tanY / h) : R / (oh / h)));
    let occ = 0;
    const rot = ((x * 7 + y * 13) % 16) / 16 * 6.283;
    for (let s = 0; s < N; s++) {
      const t = (s + 0.5) / N, a = s * golden + rot, rr = rpx * Math.sqrt(t);
      const sx = Math.round(x + Math.cos(a) * rr), sy = Math.round(y + Math.sin(a) * rr);
      if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
      const qz = z[sy * w + sx];
      if (!(qz > 0)) continue;
      const vx = px(sx, qz) - Px, vy = py(sy, qz) - Py, vz = -qz - Pz;
      const d2 = vx * vx + vy * vy + vz * vz, d = Math.sqrt(d2) || 1e-6;
      const c = (nx * vx + ny * vy + nz * vz) / d - 0.08;
      if (c > 0) occ += c / (1 + d2 / (R * R));
    }
    out[i] = Math.max(0, 1 - 2 * occ / N);
  }
  // a small blur that keeps edges (depth-aware)
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, zz = z[i];
    let s = 0, ws = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const j = Y * w + X, wt = zz > 0 && z[j] > 0 ? 1 / (1 + Math.abs(z[j] - zz) / (0.05 * zz)) : (zz > 0) === (z[j] > 0) ? 1 : 0;
      s += out[j] * wt; ws += wt;
    }
    const v = Math.round(255 * (ws ? s / ws : out[i]));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
  }
  return new ImageData(d, w, h);
}

// PNG blobs of the passes (in parallel)
export async function pngOf(img) {
  const c = new OffscreenCanvas(img.width, img.height);
  c.getContext('2d').putImageData(img, 0, 0);
  return c.convertToBlob({ type: 'image/png' });
}
// save a set of passes on the server; returns its meta ({id, passes, ...})
export async function saveRender(passes, meta = {}) {
  const fd = new FormData();
  const names = Object.keys(passes);
  const blobs = await Promise.all(names.map(n => pngOf(passes[n])));
  names.forEach((n, i) => fd.append(n, blobs[i], n + '.png'));
  fd.append('meta', JSON.stringify(meta));
  const r = await fetch('/api/agent/renders', { method: 'POST', body: fd });
  if (!r.ok) throw new Error('Saving the render failed: ' + (await r.text()).slice(0, 200));
  return r.json();
}
export const passUrl = (rid, name) => `/api/agent/renders/${encodeURIComponent(rid)}/${encodeURIComponent(name)}.png`;
