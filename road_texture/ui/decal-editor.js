import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const MAP_DEFS = [
  { key: 'albedo',    letter: 'A', label: 'ALBEDO' },
  { key: 'opacity',   letter: 'O', label: 'OPACITY' },
  { key: 'normal',    letter: 'N', label: 'NORMAL' },
  { key: 'height',    letter: 'H', label: 'HEIGHT' },
  { key: 'roughness', letter: 'R', label: 'ROUGHNESS' },
];

const MIX_MODES = ['multiply', 'add', 'overlay', 'screen', 'subtract', 'blend'];

function defaultParams() {
  return {
    albedo:    { saturation: 100, hue: 0, shadows: 0, contrast: 0, noise: 0, mixEnabled: false, mixMode: 'multiply', mixImg: null, mixName: '' },
    opacity:   { sharpen: 0, soften: 0, strength: 100, invert: false, mixEnabled: false, mixMode: 'multiply', mixImg: null, mixName: '' },
    normal:    { strength: 100, type: 'opengl', mathEnabled: false, mathOp: 'multiply', mathVal: 1, mixEnabled: false, mixMode: 'multiply', mixImg: null, mixName: '' },
    height:    { strength: 100, mathEnabled: false, mathOp: 'multiply', mathVal: 1, mixEnabled: false, mixMode: 'multiply', mixImg: null, mixName: '' },
    roughness: { strength: 100, mixEnabled: false, mixMode: 'multiply', mixImg: null, mixName: '' },
  };
}

function ensureEditorStyles() {
  if (document.getElementById('decal-editor-css')) return;
  const st = document.createElement('style');
  st.id = 'decal-editor-css';
  st.textContent = `
    .de-backdrop {
      position: fixed; inset: 0; z-index: 12000;
      background: rgba(5, 8, 14, 0.82); backdrop-filter: blur(6px);
      display: flex; align-items: center; justify-content: center; padding: 18px;
    }
    .de-modal {
      width: min(1240px, 95vw); height: min(820px, 90vh);
      background: #0d1117; color: #e5ecf4;
      border: 1px solid #263142; border-radius: 12px;
      box-shadow: 0 24px 64px rgba(0,0,0,0.65);
      display: flex; flex-direction: column; overflow: hidden;
      font-family: inherit;
    }
    .de-topbar {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 10px 14px; background: #121822; border-bottom: 1px solid #222c3c;
    }
    .de-title { display: flex; align-items: center; gap: 10px; font-weight: 600; font-size: 14px; }
    .de-dot { width: 8px; height: 8px; border-radius: 50%; background: #4ade80; box-shadow: 0 0 8px #4ade80; }
    .de-name-in {
      background: #0b0f15; border: 1px solid #283548; border-radius: 6px;
      color: #e5ecf4; padding: 5px 10px; font-size: 13px; width: 220px;
    }
    .de-actions { display: flex; align-items: center; gap: 8px; }
    .de-btn {
      width: auto; margin: 0; padding: 6px 12px; border-radius: 6px; font-size: 12px; font-weight: 500;
      border: 1px solid #2c394d; background: #1a2230; color: #e5ecf4; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap;
    }
    .de-btn:hover { border-color: #38bdf8; }
    .de-btn.primary { background: #2563eb; border-color: #3b82f6; color: #fff; }
    .de-btn.primary:hover { background: #1d4ed8; }
    .de-btn.green { background: #15803d; border-color: #22c55e; color: #fff; }
    .de-btn.green:hover { background: #166534; }
    .de-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .de-body {
      flex: 1; min-height: 0;
      display: grid; grid-template-columns: 290px 1fr 300px;
    }
    .de-left, .de-right {
      background: #10151e; overflow-y: auto; padding: 12px;
      display: flex; flex-direction: column; gap: 12px;
    }
    .de-left { border-right: 1px solid #222c3c; }
    .de-right { border-left: 1px solid #222c3c; position: relative; }
    .de-sec-h {
      display: flex; align-items: center; justify-content: space-between;
      font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase;
      color: #8fa3bf; font-weight: 700; padding-bottom: 6px; border-bottom: 1px solid #1f2937;
    }
    .de-sec-h .de-green { color: #4ade80; display: inline-flex; align-items: center; gap: 6px; }
    .de-ctrl { display: flex; flex-direction: column; gap: 4px; }
    .de-ctrl-row { display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: #cbd5e1; }
    .de-ctrl-val { font-size: 11px; color: #7dd3fc; font-variant-numeric: tabular-nums; }
    .de-ctrl input[type="range"] { width: 100%; accent-color: #38bdf8; cursor: pointer; }
    .de-ctrl select, .de-ctrl input[type="number"] {
      width: 100%; background: #0a0e14; border: 1px solid #283548; border-radius: 5px;
      color: #e5ecf4; padding: 5px 8px; font-size: 12px;
    }
    .de-check { display: flex; align-items: center; gap: 8px; font-size: 12px; color: #e2e8f0; cursor: pointer; }
    .de-check input { width: auto; margin: 0; accent-color: #4ade80; }
    .de-box {
      background: rgba(255,255,255,0.025); border: 1px solid #1e293b; border-radius: 8px;
      padding: 10px; display: flex; flex-direction: column; gap: 8px;
    }
    .de-viewport {
      position: relative; background: radial-gradient(circle at 50% 40%, #1c2432 0%, #090c12 100%);
      overflow: hidden; min-width: 0; min-height: 0;
    }
    .de-viewport canvas { display: block; width: 100%; height: 100%; }
    .de-vp-bar {
      position: absolute; top: 10px; left: 10px; right: 10px;
      display: flex; align-items: center; justify-content: space-between; gap: 8px; pointer-events: none;
    }
    .de-vp-bar > * { pointer-events: auto; }
    .de-vp-hint {
      position: absolute; bottom: 10px; left: 12px; font-size: 11px; color: rgba(226,232,240,0.65);
      background: rgba(0,0,0,0.45); padding: 4px 8px; border-radius: 5px; pointer-events: none;
    }
    .de-maps-grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 10px;
    }
    .de-map-item { display: flex; flex-direction: column; gap: 5px; cursor: pointer; }
    .de-map-card {
      position: relative; aspect-ratio: 1 / 1; border-radius: 7px;
      background: #14171c; border: 1px solid #262c36;
      display: flex; align-items: center; justify-content: center; overflow: hidden;
      transition: border-color 0.15s, box-shadow 0.15s;
    }
    .de-map-item:hover .de-map-card { border-color: #475569; }
    .de-map-item.is-active .de-map-card {
      border-color: #4ade80; box-shadow: 0 0 0 1px rgba(74, 222, 128, 0.45);
    }
    .de-map-card canvas {
      width: 100%; height: 100%; object-fit: contain; display: block;
    }
    .de-map-letter {
      font-size: 16px; font-weight: 600; color: #525d6d; letter-spacing: 0.08em; user-select: none;
    }
    .de-corner { position: absolute; width: 9px; height: 9px; border-color: #36404e; border-style: solid; pointer-events: none; }
    .de-corner.tl { top: 6px; left: 6px; border-width: 1.5px 0 0 1.5px; }
    .de-corner.tr { top: 6px; right: 6px; border-width: 1.5px 1.5px 0 0; }
    .de-corner.bl { bottom: 6px; left: 6px; border-width: 0 0 1.5px 1.5px; }
    .de-corner.br { bottom: 6px; right: 6px; border-width: 0 1.5px 1.5px 0; }
    .de-map-label {
      font-size: 10.5px; letter-spacing: 0.09em; color: #8b9bb4; font-weight: 600;
    }
    .de-map-item.is-active .de-map-label { color: #4ade80; }
    .de-hover-pop {
      position: fixed; inset: 0; z-index: 12100;
      background: rgba(4, 7, 12, 0.65); display: flex; align-items: center; justify-content: center;
    }
    .de-hover-card {
      width: min(460px, 92vw); background: #121822; border: 1px solid #334155;
      border-radius: 10px; padding: 14px; box-shadow: 0 20px 50px rgba(0,0,0,0.7);
      display: flex; flex-direction: column; gap: 10px;
    }
    .de-layer-up {
      display: flex; align-items: center; gap: 10px; padding: 8px 10px;
      background: #0b0f16; border: 1px solid #222c3c; border-radius: 7px;
    }
    .de-layer-badge {
      width: 28px; height: 28px; border-radius: 6px; background: #1e293b; color: #94a3b8;
      display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 12px;
    }
  `;
  document.head.appendChild(st);
}

function imageToCanvas(img, maxDim = 1024) {
  let w = img.naturalWidth || img.width || 512;
  let h = img.naturalHeight || img.height || 512;
  if (Math.max(w, h) > maxDim) {
    const s = maxDim / Math.max(w, h);
    w = Math.max(1, Math.round(w * s));
    h = Math.max(1, Math.round(h * s));
  }
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').drawImage(img, 0, 0, w, h);
  return c;
}

function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => { URL.revokeObjectURL(url); resolve(im); };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read image')); };
    im.src = url;
  });
}

function clamp255(v) { return v < 0 ? 0 : v > 255 ? 255 : v | 0; }

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = t => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [Math.round(hue2rgb(h + 1 / 3) * 255), Math.round(hue2rgb(h) * 255), Math.round(hue2rgb(h - 1 / 3) * 255)];
}

function blendChannel(a, b, mode) {
  const an = a / 255, bn = b / 255;
  let out = an;
  if (mode === 'multiply') out = an * bn;
  else if (mode === 'add') out = Math.min(1, an + bn);
  else if (mode === 'subtract') out = Math.max(0, an - bn);
  else if (mode === 'screen') out = 1 - (1 - an) * (1 - bn);
  else if (mode === 'overlay') out = an < 0.5 ? 2 * an * bn : 1 - 2 * (1 - an) * (1 - bn);
  else out = (an + bn) * 0.5;
  return clamp255(out * 255);
}

function applyMixMap(outImgData, mixImg, mixMode) {
  if (!mixImg) return;
  const w = outImgData.width, h = outImgData.height;
  const tmp = document.createElement('canvas');
  tmp.width = w; tmp.height = h;
  const tctx = tmp.getContext('2d');
  tctx.drawImage(mixImg, 0, 0, w, h);
  const m = tctx.getImageData(0, 0, w, h).data;
  const d = outImgData.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i]     = blendChannel(d[i],     m[i],     mixMode);
    d[i + 1] = blendChannel(d[i + 1], m[i + 1], mixMode);
    d[i + 2] = blendChannel(d[i + 2], m[i + 2], mixMode);
  }
}

function blurGray(src, w, h, radius) {
  if (radius <= 0) return src;
  const r = Math.min(12, Math.round(radius));
  const tmp = new Float32Array(src.length);
  const dst = new Float32Array(src.length);
  const div = r * 2 + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) {
        const xx = Math.max(0, Math.min(w - 1, x + k));
        acc += src[row + xx];
      }
      tmp[row + x] = acc / div;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) {
        const yy = Math.max(0, Math.min(h - 1, y + k));
        acc += tmp[yy * w + x];
      }
      dst[y * w + x] = acc / div;
    }
  }
  return dst;
}

export function openDecalEditor(THREE, { onSaved } = {}) {
  ensureEditorStyles();
  const params = defaultParams();
  const sources = { albedo: null, opacity: null, normal: null, height: null, roughness: null };
  const outCanvases = {};
  for (const m of MAP_DEFS) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    outCanvases[m.key] = c;
  }

  let selectedMap = 'albedo';
  let decalName = 'Custom Decal';

  const backdrop = document.createElement('div');
  backdrop.className = 'de-backdrop';
  backdrop.innerHTML = `
    <div class="de-modal" role="dialog" aria-label="Decal Editor">
      <div class="de-topbar">
        <div class="de-title">
          <span class="de-dot"></span>
          <span>Decal Editor</span>
          <input type="text" class="de-name-in" data-de-name value="${decalName}" aria-label="Decal name">
        </div>
        <div class="de-actions">
          <span style="font-size:12px;color:#94a3b8" data-de-status>Upload an image or all maps to begin</span>
          <button type="button" class="de-btn green" data-de-save disabled>Save to Decals</button>
          <button type="button" class="de-btn" data-de-close>Close</button>
        </div>
      </div>
      <div class="de-body">
        <aside class="de-left" data-de-left></aside>
        <div class="de-viewport" data-de-vp>
          <div class="de-vp-bar">
            <div style="display:flex;gap:6px">
              <button type="button" class="de-btn" data-vp-reset>Reset View</button>
              <button type="button" class="de-btn" data-vp-wire>Wireframe</button>
            </div>
            <div style="display:flex;align-items:center;gap:6px;background:rgba(13,17,23,0.75);padding:4px 8px;border-radius:6px;border:1px solid #263142;font-size:11px">
              <span>Surface</span>
              <select data-vp-surf style="background:#0a0e14;color:#e5ecf4;border:1px solid #283548;border-radius:4px;padding:2px 6px;font-size:11px">
                <option value="asphalt">Asphalt</option>
                <option value="concrete">Concrete</option>
                <option value="dark">Studio Dark</option>
              </select>
            </div>
          </div>
          <div class="de-vp-hint">Drag to orbit • Scroll to zoom • Right-drag to pan</div>
        </div>
        <aside class="de-right">
          <div class="de-sec-h"><span>Import Options</span></div>
          <div style="display:flex;flex-direction:column;gap:6px">
            <button type="button" class="de-btn primary" data-up-single>Upload Image & Generate Maps</button>
            <button type="button" class="de-btn" data-gen-maps disabled>Regenerate Maps from Albedo</button>
            <button type="button" class="de-btn" data-up-all>Upload All Maps…</button>
            <input type="file" data-file-single accept=".png,.webp,.jpg,.jpeg" hidden>
            <input type="file" data-file-reupload accept=".png,.webp,.jpg,.jpeg" hidden>
          </div>

          <div class="de-sec-h" style="margin-top:4px">
            <span class="de-green"><span class="de-dot"></span>MAPS</span>
            <span style="font-size:10px;color:#64748b">Double-click to replace</span>
          </div>
          <div class="de-maps-grid" data-maps-grid></div>
        </aside>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const $ = s => backdrop.querySelector(s);
  const setStatus = t => { $('[data-de-status]').textContent = t; };

  // Build 3D Viewport inside modal
  const vpEl = $('[data-de-vp]');
  const vpRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  vpRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  vpRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  vpRenderer.toneMappingExposure = 1.1;
  vpEl.appendChild(vpRenderer.domElement);

  const vpScene = new THREE.Scene();
  vpScene.background = new THREE.Color(0x0b0f16);
  const vpCam = new THREE.PerspectiveCamera(40, 1, 0.05, 100);
  vpCam.position.set(0, 2.2, 2.5);
  const vpControls = new OrbitControls(vpCam, vpRenderer.domElement);
  vpControls.enableDamping = true;

  vpScene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const keyLight = new THREE.DirectionalLight(0xfff6ea, 1.9);
  keyLight.position.set(2.5, 4.0, 2.2);
  vpScene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.7);
  rimLight.position.set(-2.5, 2.0, -2.5);
  vpScene.add(rimLight);

  const floorMat = new THREE.MeshStandardMaterial({ color: 0x1e242d, roughness: 0.92, metalness: 0.05 });
  const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = -0.01;
  vpScene.add(floorMesh);
  const grid = new THREE.GridHelper(8, 16, 0x334155, 0x1e293b);
  grid.position.y = -0.005;
  vpScene.add(grid);

  const textures = {};
  for (const m of MAP_DEFS) {
    const tex = new THREE.CanvasTexture(outCanvases[m.key]);
    if (m.key === 'albedo') tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    textures[m.key] = tex;
  }

  const decalMat = new THREE.MeshStandardMaterial({
    map: textures.albedo,
    alphaMap: textures.opacity,
    normalMap: textures.normal,
    displacementMap: textures.height,
    displacementScale: 0.06,
    roughnessMap: textures.roughness,
    roughness: 1.0,
    metalness: 0.02,
    transparent: true,
    alphaTest: 0.02,
    side: THREE.DoubleSide,
  });
  const decalGeo = new THREE.PlaneGeometry(2.2, 2.2, 96, 96);
  decalGeo.rotateX(-Math.PI / 2);
  const decalMesh = new THREE.Mesh(decalGeo, decalMat);
  vpScene.add(decalMesh);

  let rafId = 0;
  let disposed = false;
  function resizeVP() {
    const r = vpEl.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      vpRenderer.setSize(r.width, r.height, false);
      vpCam.aspect = r.width / r.height;
      vpCam.updateProjectionMatrix();
    }
  }
  const ro = new ResizeObserver(resizeVP);
  ro.observe(vpEl);
  resizeVP();

  function tick() {
    if (disposed) return;
    vpControls.update();
    vpRenderer.render(vpScene, vpCam);
    rafId = requestAnimationFrame(tick);
  }
  tick();

  // Map processing pipeline
  function processMap(key) {
    const src = sources[key];
    const dst = outCanvases[key];
    if (!src) return;
    const resized = dst.width !== src.width || dst.height !== src.height;
    dst.width = src.width;
    dst.height = src.height;
    if (resized) {
      textures[key]?.dispose();
      const nt = new THREE.CanvasTexture(dst);
      if (key === 'albedo') nt.colorSpace = THREE.SRGBColorSpace;
      nt.anisotropy = 4;
      textures[key] = nt;
    }
    const w = src.width, h = src.height;
    const sdata = src.getContext('2d').getImageData(0, 0, w, h);
    const out = new ImageData(new Uint8ClampedArray(sdata.data), w, h);
    const d = out.data;
    const p = params[key];

    if (key === 'albedo') {
      const sat = p.saturation / 100;
      const hueShift = p.hue / 360;
      const contrastF = Math.pow((p.contrast + 100) / 100, 2);
      const shadowShift = p.shadows * 0.9;
      const noiseAmt = p.noise * 1.1;
      for (let i = 0; i < d.length; i += 4) {
        let r = d[i], g = d[i + 1], b = d[i + 2];
        if (hueShift !== 0 || sat !== 1) {
          let [hh, ss, ll] = rgbToHsl(r, g, b);
          hh = (hh + hueShift + 1) % 1;
          ss = Math.max(0, Math.min(1, ss * sat));
          [r, g, b] = hslToRgb(hh, ss, ll);
        }
        if (shadowShift !== 0) {
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          const weight = Math.pow(1 - lum, 1.8);
          r += shadowShift * weight;
          g += shadowShift * weight;
          b += shadowShift * weight;
        }
        if (contrastF !== 1) {
          r = (r - 128) * contrastF + 128;
          g = (g - 128) * contrastF + 128;
          b = (b - 128) * contrastF + 128;
        }
        if (noiseAmt > 0) {
          const n = (Math.random() - 0.5) * noiseAmt;
          r += n; g += n; b += n;
        }
        d[i] = clamp255(r); d[i + 1] = clamp255(g); d[i + 2] = clamp255(b);
      }
    } else if (key === 'height') {
      const str = p.strength / 100;
      for (let i = 0; i < d.length; i += 4) {
        let v = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        v = 128 + (v - 128) * str;
        if (p.mathEnabled) {
          v = p.mathOp === 'add' ? v + p.mathVal * 255 : v * p.mathVal;
        }
        const c = clamp255(v);
        d[i] = d[i + 1] = d[i + 2] = c; d[i + 3] = 255;
      }
    } else if (key === 'normal') {
      const str = p.strength / 100;
      const flipY = p.type === 'directx';
      for (let i = 0; i < d.length; i += 4) {
        let nx = (d[i] / 255) * 2 - 1;
        let ny = (d[i + 1] / 255) * 2 - 1;
        let nz = (d[i + 2] / 255) * 2 - 1;
        if (flipY) ny = -ny;
        nx *= str; ny *= str;
        if (p.mathEnabled) {
          if (p.mathOp === 'add') { nx += p.mathVal; ny += p.mathVal; }
          else { nx *= p.mathVal; ny *= p.mathVal; }
        }
        const len = Math.hypot(nx, ny, nz) || 1;
        d[i]     = clamp255(((nx / len) * 0.5 + 0.5) * 255);
        d[i + 1] = clamp255(((ny / len) * 0.5 + 0.5) * 255);
        d[i + 2] = clamp255(((nz / len) * 0.5 + 0.5) * 255);
        d[i + 3] = 255;
      }
    } else if (key === 'opacity') {
      let gray = new Float32Array(w * h);
      for (let i = 0, j = 0; i < d.length; i += 4, j++) {
        gray[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      }
      if (p.soften > 0) gray = blurGray(gray, w, h, p.soften);
      if (p.sharpen > 0) {
        const blurred = blurGray(gray, w, h, 1);
        const amt = p.sharpen / 25;
        for (let j = 0; j < gray.length; j++) {
          gray[j] = gray[j] + (gray[j] - blurred[j]) * amt;
        }
      }
      const str = p.strength / 100;
      for (let i = 0, j = 0; i < d.length; i += 4, j++) {
        let c = clamp255(gray[j] * str);
        if (p.invert) c = 255 - c;
        d[i] = d[i + 1] = d[i + 2] = c; d[i + 3] = 255;
      }
    } else if (key === 'roughness') {
      const str = p.strength / 100;
      for (let i = 0; i < d.length; i += 4) {
        const v = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) * str;
        const c = clamp255(v);
        d[i] = d[i + 1] = d[i + 2] = c; d[i + 3] = 255;
      }
    }

    if (p.mixEnabled && p.mixImg) applyMixMap(out, p.mixImg, p.mixMode);
    dst.getContext('2d').putImageData(out, 0, 0);

    // Refresh preview card canvas & 3D texture
    textures[key].needsUpdate = true;
    if (resized) updateMaterialBindings();
    if (key === 'albedo') {
      const aspect = w / h;
      decalMesh.scale.set(aspect >= 1 ? 1 : aspect, 1, aspect >= 1 ? 1 / aspect : 1);
    }
    const cardCanvas = backdrop.querySelector(`[data-card-canvas="${key}"]`);
    if (cardCanvas) {
      cardCanvas.width = 256; cardCanvas.height = 256;
      const cctx = cardCanvas.getContext('2d');
      cctx.clearRect(0, 0, 256, 256);
      cctx.drawImage(dst, 0, 0, 256, 256);
    }
  }

  function processAll() {
    for (const m of MAP_DEFS) if (sources[m.key]) processMap(m.key);
    updateMaterialBindings();
  }

  function updateMaterialBindings() {
    decalMat.map = sources.albedo ? textures.albedo : null;
    decalMat.alphaMap = sources.opacity ? textures.opacity : null;
    decalMat.normalMap = sources.normal ? textures.normal : null;
    decalMat.displacementMap = sources.height ? textures.height : null;
    decalMat.roughnessMap = sources.roughness ? textures.roughness : null;
    decalMat.needsUpdate = true;
    $('[data-de-save]').disabled = !sources.albedo;
    $('[data-gen-maps]').disabled = !sources.albedo;
  }

  function extractOpacityFromAlbedoLuminance() {
    const alb = sources.albedo;
    if (!alb) return;
    const w = alb.width, h = alb.height;
    const adata = alb.getContext('2d').getImageData(0, 0, w, h).data;
    const opC = document.createElement('canvas'); opC.width = w; opC.height = h;
    const opImg = opC.getContext('2d').createImageData(w, h);
    for (let i = 0; i < adata.length; i += 4) {
      const l = 0.299 * adata[i] + 0.587 * adata[i + 1] + 0.114 * adata[i + 2];
      const a = clamp255((l - 14) * (255 / 206));
      opImg.data[i] = opImg.data[i + 1] = opImg.data[i + 2] = a;
      opImg.data[i + 3] = 255;
    }
    opC.getContext('2d').putImageData(opImg, 0, 0);
    sources.opacity = opC;
  }

  // Synthesize Opacity, Height, Normal, Roughness from Albedo
  function generateMapsFromAlbedo() {
    const alb = sources.albedo;
    if (!alb) return;
    const w = alb.width, h = alb.height;
    const adata = alb.getContext('2d').getImageData(0, 0, w, h).data;

    // Detect if albedo has alpha transparency or is a black-and-white mask
    let hasAlpha = false;
    let sampled = 0, darkPx = 0, chromaSum = 0;
    for (let i = 0; i < adata.length; i += 16) {
      if (adata[i + 3] < 250) hasAlpha = true;
      const r = adata[i], g = adata[i + 1], b = adata[i + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      chromaSum += Math.max(r, g, b) - Math.min(r, g, b);
      if (l < 30) darkPx++;
      sampled++;
    }
    const isBwMask = !hasAlpha && sampled > 0 && (chromaSum / sampled) < 25 && (darkPx / sampled) >= 0.2;

    // 1. Opacity
    if (isBwMask) {
      extractOpacityFromAlbedoLuminance();
    } else {
      const opC = document.createElement('canvas'); opC.width = w; opC.height = h;
      const opImg = opC.getContext('2d').createImageData(w, h);
      for (let i = 0; i < adata.length; i += 4) {
        const a = hasAlpha ? adata[i + 3] : 255;
        opImg.data[i] = opImg.data[i + 1] = opImg.data[i + 2] = a;
        opImg.data[i + 3] = 255;
      }
      opC.getContext('2d').putImageData(opImg, 0, 0);
      sources.opacity = opC;
    }

    // 2. Height (normalized luminance)
    const lum = new Float32Array(w * h);
    let minL = 255, maxL = 0;
    for (let i = 0, j = 0; i < adata.length; i += 4, j++) {
      const l = 0.299 * adata[i] + 0.587 * adata[i + 1] + 0.114 * adata[i + 2];
      lum[j] = l;
      if (l < minL) minL = l;
      if (l > maxL) maxL = l;
    }
    const span = Math.max(12, maxL - minL);
    const hC = document.createElement('canvas'); hC.width = w; hC.height = h;
    const hImg = hC.getContext('2d').createImageData(w, h);
    const hNorm = new Float32Array(w * h);
    for (let j = 0, i = 0; j < lum.length; j++, i += 4) {
      const v = ((lum[j] - minL) / span) * 255;
      hNorm[j] = v;
      const c = clamp255(v);
      hImg.data[i] = hImg.data[i + 1] = hImg.data[i + 2] = c;
      hImg.data[i + 3] = 255;
    }
    hC.getContext('2d').putImageData(hImg, 0, 0);
    sources.height = hC;

    // 3. Normal (Sobel on height)
    const nC = document.createElement('canvas'); nC.width = w; nC.height = h;
    const nImg = nC.getContext('2d').createImageData(w, h);
    const strength = 2.2;
    const samp = (x, y) => hNorm[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))] / 255;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const tl = samp(x - 1, y - 1), t = samp(x, y - 1), tr = samp(x + 1, y - 1);
        const l  = samp(x - 1, y),                          r  = samp(x + 1, y);
        const bl = samp(x - 1, y + 1), b = samp(x, y + 1), br = samp(x + 1, y + 1);
        const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
        const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
        let nx = -dx * strength, ny = -dy * strength, nz = 1.0;
        const len = Math.hypot(nx, ny, nz) || 1;
        const i = (y * w + x) * 4;
        nImg.data[i]     = clamp255(((nx / len) * 0.5 + 0.5) * 255);
        nImg.data[i + 1] = clamp255(((ny / len) * 0.5 + 0.5) * 255);
        nImg.data[i + 2] = clamp255(((nz / len) * 0.5 + 0.5) * 255);
        nImg.data[i + 3] = 255;
      }
    }
    nC.getContext('2d').putImageData(nImg, 0, 0);
    sources.normal = nC;

    // 4. Roughness (matte-oriented inverse luminance with micro-detail)
    const rC = document.createElement('canvas'); rC.width = w; rC.height = h;
    const rImg = rC.getContext('2d').createImageData(w, h);
    for (let j = 0, i = 0; j < hNorm.length; j++, i += 4) {
      const v = clamp255(215 - hNorm[j] * 0.45);
      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = v;
      rImg.data[i + 3] = 255;
    }
    rC.getContext('2d').putImageData(rImg, 0, 0);
    sources.roughness = rC;

    renderMapsGrid();
    processAll();
    setStatus('Generated Opacity, Normal, Height & Roughness maps.');
  }

  function renderMapsGrid() {
    const gridEl = $('[data-maps-grid]');
    gridEl.replaceChildren();
    for (const m of MAP_DEFS) {
      const item = document.createElement('div');
      item.className = `de-map-item${selectedMap === m.key ? ' is-active' : ''}`;
      item.title = `${m.label} — click to edit, double-click to upload`;
      item.innerHTML = `
        <div class="de-map-card">
          <span class="de-corner tl"></span><span class="de-corner tr"></span>
          <span class="de-corner bl"></span><span class="de-corner br"></span>
          ${sources[m.key]
            ? `<canvas data-card-canvas="${m.key}"></canvas>`
            : `<span class="de-map-letter">${m.letter}</span>`}
        </div>
        <span class="de-map-label">${m.label}</span>
      `;
      item.onclick = () => { selectedMap = m.key; renderMapsGrid(); renderLeftPanel(); };
      item.ondblclick = () => { triggerReupload(m.key); };
      gridEl.appendChild(item);
      if (sources[m.key]) processMap(m.key);
    }
  }

  let reuploadTarget = 'albedo';
  function triggerReupload(key) {
    reuploadTarget = key;
    $('[data-file-reupload]').click();
  }
  $('[data-file-reupload]').onchange = async () => {
    const f = $('[data-file-reupload]').files[0];
    $('[data-file-reupload]').value = '';
    if (!f) return;
    try {
      const im = await loadImageFile(f);
      sources[reuploadTarget] = imageToCanvas(im);
      selectedMap = reuploadTarget;
      renderMapsGrid();
      processAll();
      renderLeftPanel();
      setStatus(`Uploaded ${reuploadTarget.toUpperCase()} map (${f.name}).`);
    } catch (e) { setStatus(e.message); }
  };

  function makeSlider(label, val, min, max, step, unit, onChange) {
    const wrap = document.createElement('div');
    wrap.className = 'de-ctrl';
    wrap.innerHTML = `
      <div class="de-ctrl-row"><span>${label}</span><span class="de-ctrl-val">${val}${unit}</span></div>
      <input type="range" min="${min}" max="${max}" step="${step}" value="${val}">
    `;
    const inp = wrap.querySelector('input');
    const valEl = wrap.querySelector('.de-ctrl-val');
    inp.oninput = () => {
      const n = Number(inp.value);
      valEl.textContent = `${n}${unit}`;
      onChange(n);
    };
    return wrap;
  }

  function renderLeftPanel() {
    const left = $('[data-de-left]');
    left.replaceChildren();
    const def = MAP_DEFS.find(m => m.key === selectedMap);
    const p = params[selectedMap];

    const hdr = document.createElement('div');
    hdr.className = 'de-sec-h';
    hdr.innerHTML = `<span class="de-green"><span class="de-dot"></span>${def.label} OPTIONS</span>`;
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'de-btn';
    resetBtn.style.padding = '2px 7px';
    resetBtn.textContent = 'Reset';
    resetBtn.onclick = () => {
      const mixImg = p.mixImg, mixName = p.mixName;
      params[selectedMap] = defaultParams()[selectedMap];
      params[selectedMap].mixImg = mixImg; params[selectedMap].mixName = mixName;
      processMap(selectedMap);
      renderLeftPanel();
    };
    hdr.appendChild(resetBtn);
    left.appendChild(hdr);

    const box = document.createElement('div');
    box.className = 'de-box';

    if (selectedMap === 'albedo') {
      box.append(
        makeSlider('Saturation', p.saturation, 0, 200, 1, '%', v => { p.saturation = v; processMap('albedo'); }),
        makeSlider('Hue', p.hue, -180, 180, 1, '°', v => { p.hue = v; processMap('albedo'); }),
        makeSlider('Shadows', p.shadows, -100, 100, 1, '', v => { p.shadows = v; processMap('albedo'); }),
        makeSlider('Contrast', p.contrast, -100, 100, 1, '', v => { p.contrast = v; processMap('albedo'); }),
        makeSlider('Noise', p.noise, 0, 100, 1, '', v => { p.noise = v; processMap('albedo'); }),
      );
    } else if (selectedMap === 'height') {
      box.append(makeSlider('Strength', p.strength, 0, 300, 1, '%', v => { p.strength = v; processMap('height'); }));
      box.append(buildMathControls('height'));
    } else if (selectedMap === 'normal') {
      box.append(makeSlider('Strength', p.strength, 0, 400, 1, '%', v => { p.strength = v; processMap('normal'); }));
      const typeCtrl = document.createElement('div');
      typeCtrl.className = 'de-ctrl';
      typeCtrl.innerHTML = `
        <div class="de-ctrl-row"><span>Normal Type</span></div>
        <select>
          <option value="opengl">OpenGL (+Y)</option>
          <option value="directx">DirectX (-Y)</option>
        </select>
      `;
      const sel = typeCtrl.querySelector('select');
      sel.value = p.type;
      sel.onchange = () => { p.type = sel.value; processMap('normal'); };
      box.append(typeCtrl, buildMathControls('normal'));
    } else if (selectedMap === 'opacity') {
      box.append(
        makeSlider('Sharpen', p.sharpen, 0, 100, 1, '', v => { p.sharpen = v; processMap('opacity'); }),
        makeSlider('Soften', p.soften, 0, 12, 1, 'px', v => { p.soften = v; processMap('opacity'); }),
        makeSlider('Strength', p.strength, 0, 200, 1, '%', v => { p.strength = v; processMap('opacity'); }),
      );
      const invLbl = document.createElement('label');
      invLbl.className = 'de-check';
      invLbl.innerHTML = `<input type="checkbox" ${p.invert ? 'checked' : ''}><span>Invert Opacity</span>`;
      invLbl.querySelector('input').onchange = e => { p.invert = e.target.checked; processMap('opacity'); };
      const maskBtn = document.createElement('button');
      maskBtn.type = 'button';
      maskBtn.className = 'de-btn';
      maskBtn.textContent = 'Mask from Albedo Brightness';
      maskBtn.onclick = () => {
        if (!sources.albedo) return;
        extractOpacityFromAlbedoLuminance();
        processMap('opacity');
        updateMaterialBindings();
        setStatus('Extracted Opacity mask from Albedo brightness.');
      };
      box.append(invLbl, maskBtn);
    } else if (selectedMap === 'roughness') {
      box.append(makeSlider('Strength', p.strength, 0, 200, 1, '%', v => { p.strength = v; processMap('roughness'); }));
    }
    left.appendChild(box);

    // Mix Map section (available for every map)
    const mixBox = document.createElement('div');
    mixBox.className = 'de-box';
    mixBox.innerHTML = `
      <label class="de-check"><input type="checkbox" data-mix-en ${p.mixEnabled ? 'checked' : ''}><span>Mix with another map</span></label>
      <div data-mix-body ${p.mixEnabled ? '' : 'hidden'} style="display:${p.mixEnabled ? 'flex' : 'none'};flex-direction:column;gap:8px">
        <div class="de-ctrl">
          <div class="de-ctrl-row"><span>Mix Type</span></div>
          <select data-mix-mode>${MIX_MODES.map(m => `<option value="${m}">${m[0].toUpperCase() + m.slice(1)}</option>`).join('')}</select>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <button type="button" class="de-btn" data-mix-up style="flex:1">Upload Mix Map…</button>
          <input type="file" data-mix-file accept=".png,.webp,.jpg,.jpeg" hidden>
        </div>
        <span style="font-size:11px;color:#94a3b8" data-mix-name>${p.mixName || 'No mix map selected'}</span>
      </div>
    `;
    const mixEn = mixBox.querySelector('[data-mix-en]');
    const mixBody = mixBox.querySelector('[data-mix-body]');
    const mixModeSel = mixBox.querySelector('[data-mix-mode]');
    mixModeSel.value = p.mixMode;
    mixEn.onchange = () => {
      p.mixEnabled = mixEn.checked;
      mixBody.hidden = !p.mixEnabled;
      mixBody.style.display = p.mixEnabled ? 'flex' : 'none';
      processMap(selectedMap);
    };
    mixModeSel.onchange = () => { p.mixMode = mixModeSel.value; processMap(selectedMap); };
    mixBox.querySelector('[data-mix-up]').onclick = () => mixBox.querySelector('[data-mix-file]').click();
    mixBox.querySelector('[data-mix-file]').onchange = async e => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try {
        p.mixImg = await loadImageFile(f);
        p.mixName = f.name;
        mixBox.querySelector('[data-mix-name]').textContent = f.name;
        processMap(selectedMap);
      } catch (err) { setStatus(err.message); }
    };
    left.appendChild(mixBox);

    // Quick re-upload button
    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'de-btn';
    upBtn.textContent = `Replace ${def.label} Map…`;
    upBtn.onclick = () => triggerReupload(selectedMap);
    left.appendChild(upBtn);
  }

  function buildMathControls(key) {
    const p = params[key];
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:6px;padding-top:4px;border-top:1px solid #1e293b';
    wrap.innerHTML = `
      <label class="de-check"><input type="checkbox" data-math-en ${p.mathEnabled ? 'checked' : ''}><span>Multiply / Add value</span></label>
      <div data-math-body style="display:${p.mathEnabled ? 'grid' : 'none'};grid-template-columns:1fr 1fr;gap:6px">
        <select data-math-op style="background:#0a0e14;color:#e5ecf4;border:1px solid #283548;border-radius:5px;padding:4px 6px;font-size:12px">
          <option value="multiply">Multiply</option>
          <option value="add">Add</option>
        </select>
        <input type="number" data-math-val step="0.05" value="${p.mathVal}" style="background:#0a0e14;color:#e5ecf4;border:1px solid #283548;border-radius:5px;padding:4px 6px;font-size:12px">
      </div>
    `;
    const en = wrap.querySelector('[data-math-en]');
    const body = wrap.querySelector('[data-math-body]');
    const op = wrap.querySelector('[data-math-op]');
    const val = wrap.querySelector('[data-math-val]');
    op.value = p.mathOp;
    en.onchange = () => {
      p.mathEnabled = en.checked;
      body.style.display = p.mathEnabled ? 'grid' : 'none';
      processMap(key);
    };
    op.onchange = () => {
      p.mathOp = op.value;
      if (op.value === 'add' && p.mathVal === 1) { p.mathVal = 0; val.value = 0; }
      if (op.value === 'multiply' && p.mathVal === 0) { p.mathVal = 1; val.value = 1; }
      processMap(key);
    };
    val.oninput = () => {
      const n = Number(val.value);
      if (Number.isFinite(n)) { p.mathVal = n; processMap(key); }
    };
    return wrap;
  }

  // Hover window for "Upload All Maps"
  function openUploadAllHover() {
    const pop = document.createElement('div');
    pop.className = 'de-hover-pop';
    pop.innerHTML = `
      <div class="de-hover-card">
        <div class="de-sec-h">
          <span class="de-green"><span class="de-dot"></span>UPLOAD ALL MAPS</span>
          <button type="button" class="de-btn" data-pop-close style="padding:3px 9px">Done</button>
        </div>
        <div data-pop-rows style="display:flex;flex-direction:column;gap:7px"></div>
      </div>
    `;
    const rowsEl = pop.querySelector('[data-pop-rows]');
    for (const m of MAP_DEFS) {
      const row = document.createElement('div');
      row.className = 'de-layer-up';
      row.innerHTML = `
        <span class="de-layer-badge">${m.letter}</span>
        <div style="flex:1;min-width:0">
          <div style="font-size:12px;font-weight:600">${m.label}</div>
          <div style="font-size:11px;color:#64748b" data-st>${sources[m.key] ? `${sources[m.key].width}×${sources[m.key].height}px loaded` : 'Not uploaded'}</div>
        </div>
        <button type="button" class="de-btn primary" data-up>Upload</button>
        <input type="file" accept=".png,.webp,.jpg,.jpeg" hidden>
      `;
      const fIn = row.querySelector('input');
      row.querySelector('[data-up]').onclick = () => fIn.click();
      fIn.onchange = async () => {
        const f = fIn.files[0];
        fIn.value = '';
        if (!f) return;
        try {
          const im = await loadImageFile(f);
          sources[m.key] = imageToCanvas(im);
          row.querySelector('[data-st]').textContent = `${f.name} (${sources[m.key].width}×${sources[m.key].height}px)`;
          renderMapsGrid();
          processAll();
          renderLeftPanel();
          setStatus(`Loaded ${m.label} map.`);
        } catch (err) { setStatus(err.message); }
      };
      rowsEl.appendChild(row);
    }
    pop.querySelector('[data-pop-close]').onclick = () => pop.remove();
    pop.onclick = e => { if (e.target === pop) pop.remove(); };
    document.body.appendChild(pop);
  }

  // Wire up import, viewport controls, save, and close
  $('[data-de-name]').oninput = e => { decalName = e.target.value.trim() || 'Custom Decal'; };
  $('[data-up-single]').onclick = () => $('[data-file-single]').click();
  $('[data-file-single]').onchange = async () => {
    const f = $('[data-file-single]').files[0];
    $('[data-file-single]').value = '';
    if (!f) return;
    try {
      const im = await loadImageFile(f);
      sources.albedo = imageToCanvas(im);
      decalName = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 50) || 'Custom Decal';
      $('[data-de-name]').value = decalName;
      generateMapsFromAlbedo();
      renderLeftPanel();
    } catch (e) { setStatus(e.message); }
  };
  $('[data-gen-maps]').onclick = generateMapsFromAlbedo;
  $('[data-up-all]').onclick = openUploadAllHover;
  $('[data-vp-reset]').onclick = () => { vpCam.position.set(0, 2.2, 2.5); vpControls.target.set(0, 0, 0); vpControls.update(); };
  $('[data-vp-wire]').onclick = e => { decalMat.wireframe = !decalMat.wireframe; e.currentTarget.classList.toggle('primary', decalMat.wireframe); };
  $('[data-vp-surf]').onchange = e => {
    const v = e.target.value;
    floorMat.color.setHex(v === 'asphalt' ? 0x1e242d : v === 'concrete' ? 0x6b7280 : 0x0f172a);
  };

  $('[data-de-save]').onclick = async () => {
    if (!sources.albedo) return;
    const saveBtn = $('[data-de-save]');
    saveBtn.disabled = true;
    setStatus('Saving decal & PBR maps…');
    try {
      // Composite Albedo + Opacity into the main RGBA PNG
      const comp = document.createElement('canvas');
      comp.width = outCanvases.albedo.width;
      comp.height = outCanvases.albedo.height;
      const cctx = comp.getContext('2d');
      cctx.drawImage(outCanvases.albedo, 0, 0);
      if (sources.opacity) {
        const aData = cctx.getImageData(0, 0, comp.width, comp.height);
        const opTmp = document.createElement('canvas');
        opTmp.width = comp.width; opTmp.height = comp.height;
        opTmp.getContext('2d').drawImage(outCanvases.opacity, 0, 0, comp.width, comp.height);
        const oData = opTmp.getContext('2d').getImageData(0, 0, comp.width, comp.height).data;
        for (let i = 0; i < aData.data.length; i += 4) aData.data[i + 3] = oData[i];
        cctx.putImageData(aData, 0, 0);
      }
      const toBlob = c => new Promise(res => c.toBlob(res, 'image/png'));
      const mainBlob = await toBlob(comp);
      const fd = new FormData();
      fd.append('file', mainBlob, `${decalName.replace(/[^a-z0-9_-]+/gi, '_')}.png`);
      const r = await fetch('/api/decals/import', { method: 'POST', body: fd });
      const created = await r.json();
      if (!r.ok) throw new Error(created.detail || r.statusText);

      // Upload PBR maps if present
      const mfd = new FormData();
      let hasMaps = false;
      for (const k of ['normal', 'height', 'roughness', 'opacity']) {
        if (sources[k]) {
          mfd.append(k, await toBlob(outCanvases[k]), `${k}.png`);
          hasMaps = true;
        }
      }
      if (hasMaps) {
        await fetch(`/api/decals/${created.id}/maps`, { method: 'POST', body: mfd });
      }
      setStatus(`Saved “${created.name}”!`);
      if (onSaved) await onSaved(created);
      close();
    } catch (e) {
      setStatus('Save failed: ' + e.message);
      saveBtn.disabled = false;
    }
  };

  function close() {
    disposed = true;
    cancelAnimationFrame(rafId);
    ro.disconnect();
    vpControls.dispose();
    vpRenderer.dispose();
    backdrop.remove();
  }
  $('[data-de-close]').onclick = close;
  backdrop.onclick = e => { if (e.target === backdrop) close(); };

  renderMapsGrid();
  renderLeftPanel();
}
