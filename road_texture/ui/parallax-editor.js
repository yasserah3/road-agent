// Parallax Editor & 3D Parallax Section
// Full-window studio modal (like Decal Editor) for authoring parallax-mapped planes
// with XZ-only transforms, Layers tab (Add / Duplicate / Hide-Show), Properties tab,
// right-side Import Map + Apply Map, and Save as Preset or Individual layers.
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DB_NAME = 'rta-parallax-editor';
const DB_STORE = 'layers';

function defaultSettings() {
  return {
    depth: 0.35,
    relief: 100,
    brightness: 0,
    contrast: 0,
    saturation: 100,
    glow: 15,
    opacity: 100,
    repeatX: 1,
    repeatZ: 1,
    flipU: false,
    flipV: false,
  };
}

function defaultPlane(index = 1) {
  return {
    id: 'pl_' + Math.random().toString(36).slice(2, 10),
    name: `Plane ${index}`,
    visible: true,
    x: 0,
    z: 0,
    rot: 0,
    scaleX: 6,
    scaleZ: 6,
    mapUrl: null,
    mapName: '',
    settings: defaultSettings(),
  };
}

// ---------- IndexedDB persistence (supports full-resolution image data URLs without 5MB localStorage limits)
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(DB_STORE)) {
        req.result.createObjectStore(DB_STORE, { keyPath: 'sceneKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbLoadScene(sceneKey) {
  try {
    const db = await openDB();
    return await new Promise(res => {
      const q = db.transaction(DB_STORE).objectStore(DB_STORE).get(sceneKey);
      q.onsuccess = () => res(q.result?.layers || []);
      q.onerror = () => res([]);
    });
  } catch {
    return [];
  }
}

async function dbSaveScene(sceneKey, layers) {
  try {
    const db = await openDB();
    await new Promise(res => {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put({ sceneKey, layers });
      tx.oncomplete = res;
      tx.onerror = res;
    });
  } catch (e) {
    console.warn('Parallax Editor save:', e);
  }
}

// ---------- GPU Parallax Occlusion Shader Material
function createParallaxMaterial(THREE, texture, settings, wireframe = false) {
  const s = { ...defaultSettings(), ...(settings || {}) };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    wireframe: !!wireframe,
    uniforms: {
      uMap: { value: texture || null },
      uHasMap: { value: texture ? 1.0 : 0.0 },
      uDepth: { value: s.depth },
      uRelief: { value: s.relief / 100 },
      uBrightness: { value: s.brightness },
      uContrast: { value: s.contrast },
      uSaturation: { value: s.saturation / 100 },
      uGlow: { value: s.glow / 100 },
      uOpacity: { value: s.opacity / 100 },
      uRepeat: { value: new THREE.Vector2(s.repeatX || 1, s.repeatZ || 1) },
      uFlip: { value: new THREE.Vector2(s.flipU ? 1 : 0, s.flipV ? 1 : 0) },
      uSelected: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldTangent;
      varying vec3 vWorldBitangent;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        mat3 nm = mat3(modelMatrix);
        vWorldNormal = normalize(nm * normal);
        vWorldTangent = normalize(nm * vec3(1.0, 0.0, 0.0));
        vWorldBitangent = normalize(cross(vWorldNormal, vWorldTangent));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform float uDepth;
      uniform float uRelief;
      uniform float uBrightness;
      uniform float uContrast;
      uniform float uSaturation;
      uniform float uGlow;
      uniform float uOpacity;
      uniform vec2 uRepeat;
      uniform vec2 uFlip;
      uniform float uSelected;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldTangent;
      varying vec3 vWorldBitangent;

      float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

      void main() {
        vec2 uv = vUv;
        if (uFlip.x > 0.5) uv.x = 1.0 - uv.x;
        if (uFlip.y > 0.5) uv.y = 1.0 - uv.y;
        uv *= uRepeat;

        if (uHasMap < 0.5) {
          vec2 g = abs(fract(uv * 4.0 - 0.5) - 0.5) / fwidth(uv * 4.0);
          float line = 1.0 - min(min(g.x, g.y), 1.0);
          vec3 base = mix(vec3(0.11, 0.16, 0.23), vec3(0.22, 0.34, 0.46), line * 0.55);
          if (uSelected > 0.5) base = mix(base, vec3(0.20, 0.96, 0.77), 0.16);
          gl_FragColor = vec4(base, 0.92 * uOpacity);
          return;
        }

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 viewTS = normalize(vec3(dot(V, vWorldTangent), dot(V, vWorldBitangent), max(abs(dot(V, vWorldNormal)), 0.18)));

        float scale = clamp(uDepth * uRelief * 0.18, 0.0, 0.45);
        const int STEPS = 14;
        float layerDepth = 1.0 / float(STEPS);
        vec2 deltaUv = (viewTS.xy / viewTS.z) * scale / float(STEPS);
        vec2 curUv = uv;
        float curLayer = 0.0;
        float h = 1.0 - luma(texture2D(uMap, fract(curUv)).rgb);
        for (int i = 0; i < STEPS; i++) {
          if (curLayer >= h) break;
          curUv -= deltaUv;
          h = 1.0 - luma(texture2D(uMap, fract(curUv)).rgb);
          curLayer += layerDepth;
        }
        vec2 prevUv = curUv + deltaUv;
        float afterH = h - curLayer;
        float beforeH = (1.0 - luma(texture2D(uMap, fract(prevUv)).rgb)) - (curLayer - layerDepth);
        float w = clamp(afterH / max(afterH - beforeH, 0.0001), 0.0, 1.0);
        vec2 finalUv = fract(mix(curUv, prevUv, w));

        vec4 tex = texture2D(uMap, finalUv);
        vec3 col = tex.rgb;
        col += vec3(uBrightness * 0.5);
        col = (col - 0.5) * (1.0 + uContrast) + 0.5;
        float gVal = luma(col);
        col = mix(vec3(gVal), col, uSaturation);
        col *= (1.0 + uGlow * 0.85);
        col = clamp(col, 0.0, 2.0);
        if (uSelected > 0.5) {
          vec2 edge = min(vUv, 1.0 - vUv);
          float border = 1.0 - smoothstep(0.012, 0.022, min(edge.x, edge.y));
          col = mix(col, vec3(0.20, 0.96, 0.77), border * 0.85);
        }
        gl_FragColor = vec4(col, tex.a * uOpacity);
      }
    `,
  });
  return mat;
}

function updateParallaxUniforms(mat, settings, selected = false) {
  if (!mat?.uniforms) return;
  const s = { ...defaultSettings(), ...(settings || {}) };
  mat.uniforms.uDepth.value = s.depth;
  mat.uniforms.uRelief.value = s.relief / 100;
  mat.uniforms.uBrightness.value = s.brightness;
  mat.uniforms.uContrast.value = s.contrast;
  mat.uniforms.uSaturation.value = s.saturation / 100;
  mat.uniforms.uGlow.value = s.glow / 100;
  mat.uniforms.uOpacity.value = s.opacity / 100;
  mat.uniforms.uRepeat.value.set(s.repeatX || 1, s.repeatZ || 1);
  mat.uniforms.uFlip.value.set(s.flipU ? 1 : 0, s.flipV ? 1 : 0);
  mat.uniforms.uSelected.value = selected ? 1.0 : 0.0;
}

function loadTextureFromUrl(THREE, url) {
  return new Promise((resolve, reject) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      resolve(tex);
    };
    img.onerror = () => reject(new Error('Could not load image'));
    img.src = url;
  });
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

function renderHeightPreview(canvas, img) {
  if (!canvas || !img) return;
  const w = canvas.width = 256, h = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const id = ctx.getImageData(0, 0, w, h), d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = Math.round(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(id, 0, 0);
}

// ---------- Styles (matching Decal Editor dark studio aesthetic)
function ensureStyles() {
  if (document.getElementById('parallax-editor-css')) return;
  const st = document.createElement('style');
  st.id = 'parallax-editor-css';
  st.textContent = `
    .pe-backdrop {
      position: fixed; inset: 0; z-index: 12100;
      background: rgba(5, 8, 14, 0.84); backdrop-filter: blur(6px);
      display: flex; align-items: center; justify-content: center; padding: 16px;
    }
    .pe-modal {
      width: min(1280px, 96vw); height: min(840px, 92vh);
      background: #0d1117; color: #e5ecf4;
      border: 1px solid #263142; border-radius: 12px;
      box-shadow: 0 24px 64px rgba(0,0,0,0.68);
      display: flex; flex-direction: column; overflow: hidden;
      font-family: inherit;
    }
    .pe-topbar {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 10px 14px; background: #121822; border-bottom: 1px solid #222c3c;
    }
    .pe-title { display: flex; align-items: center; gap: 10px; font-weight: 600; font-size: 14px; }
    .pe-dot { width: 8px; height: 8px; border-radius: 50%; background: #34f5c5; box-shadow: 0 0 8px #34f5c5; }
    .pe-name-in {
      background: #0b0f15; border: 1px solid #283548; border-radius: 6px;
      color: #e5ecf4; padding: 5px 10px; font-size: 13px; width: 220px;
    }
    .pe-actions { display: flex; align-items: center; gap: 8px; position: relative; }
    .pe-btn {
      width: auto; margin: 0; padding: 6px 12px; border-radius: 6px; font-size: 12px; font-weight: 500;
      border: 1px solid #2c394d; background: #1a2230; color: #e5ecf4; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap;
    }
    .pe-btn:hover { border-color: #34f5c5; }
    .pe-btn.primary { background: #2563eb; border-color: #3b82f6; color: #fff; }
    .pe-btn.primary:hover { background: #1d4ed8; }
    .pe-btn.green { background: #15803d; border-color: #22c55e; color: #fff; }
    .pe-btn.green:hover { background: #166534; }
    .pe-btn.active { background: rgba(52,245,197,0.16); border-color: #34f5c5; color: #34f5c5; }
    .pe-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .pe-save-menu {
      position: absolute; top: calc(100% + 6px); right: 64px; z-index: 40;
      width: 248px; background: #121a26; border: 1px solid #2e425b; border-radius: 10px;
      box-shadow: 0 18px 40px rgba(0,0,0,0.65); padding: 6px; display: flex; flex-direction: column; gap: 4px;
    }
    .pe-save-opt {
      width: 100%; text-align: left; padding: 9px 10px; border-radius: 7px;
      border: 1px solid transparent; background: transparent; color: #e5ecf4; cursor: pointer;
      display: flex; flex-direction: column; gap: 2px;
    }
    .pe-save-opt:hover { background: rgba(52,245,197,0.12); border-color: rgba(52,245,197,0.35); }
    .pe-save-opt strong { font-size: 12.5px; color: #34f5c5; }
    .pe-save-opt span { font-size: 11px; color: #94a3b8; }
    .pe-body { flex: 1; min-height: 0; display: grid; grid-template-columns: 300px 1fr 290px; }
    .pe-left, .pe-right {
      background: #10151e; overflow-y: auto; padding: 12px;
      display: flex; flex-direction: column; gap: 10px;
    }
    .pe-left { border-right: 1px solid #222c3c; }
    .pe-right { border-left: 1px solid #222c3c; }
    .pe-tabs {
      display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 3px;
      background: #090d13; border: 1px solid #1f2a3a; border-radius: 8px;
    }
    .pe-tab {
      padding: 6px 8px; border-radius: 6px; border: 1px solid transparent;
      background: transparent; color: #94a3b8; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .pe-tab[aria-selected="true"] { background: #1a2434; color: #34f5c5; border-color: rgba(52,245,197,0.35); }
    .pe-sec-h {
      display: flex; align-items: center; justify-content: space-between;
      font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase;
      color: #8fa3bf; font-weight: 700; padding-bottom: 6px; border-bottom: 1px solid #1f2937;
    }
    .pe-box {
      background: rgba(255,255,255,0.025); border: 1px solid #1e293b; border-radius: 8px;
      padding: 10px; display: flex; flex-direction: column; gap: 8px;
    }
    .pe-layer-list { display: flex; flex-direction: column; gap: 5px; max-height: 220px; overflow-y: auto; }
    .pe-layer-row {
      display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 7px;
      border: 1px solid #1e293b; background: #0c1119; cursor: pointer; font-size: 12px;
    }
    .pe-layer-row.active { border-color: #34f5c5; background: rgba(52,245,197,0.10); }
    .pe-layer-row .pe-lname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pe-icon-btn {
      width: 24px; height: 24px; padding: 0; border-radius: 5px; border: 1px solid #263447;
      background: #131c29; color: #cbd5e1; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; font-size: 12px;
    }
    .pe-icon-btn:hover { border-color: #34f5c5; color: #34f5c5; }
    .pe-icon-btn.off { opacity: 0.45; }
    .pe-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .pe-field { display: flex; flex-direction: column; gap: 3px; font-size: 11.5px; color: #cbd5e1; }
    .pe-field-row { display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; color: #cbd5e1; }
    .pe-val { font-size: 11px; color: #34f5c5; font-variant-numeric: tabular-nums; }
    .pe-field input[type="number"], .pe-field input[type="text"] {
      width: 100%; background: #090d13; border: 1px solid #283548; border-radius: 5px;
      color: #e5ecf4; padding: 5px 7px; font-size: 12px;
    }
    .pe-field input[type="range"] { width: 100%; accent-color: #34f5c5; cursor: pointer; }
    .pe-center { position: relative; min-width: 0; min-height: 0; background: radial-gradient(circle at 50% 40%, #152132, #090d14); overflow: hidden; }
    .pe-center canvas { display: block; width: 100%; height: 100%; }
    .pe-vp-bar {
      position: absolute; top: 10px; left: 10px; right: 10px; z-index: 5;
      display: flex; align-items: center; justify-content: space-between; gap: 8px; pointer-events: none;
    }
    .pe-vp-bar > * { pointer-events: auto; }
    .pe-vp-group { display: flex; gap: 4px; background: rgba(11,16,24,0.82); border: 1px solid #243244; padding: 4px; border-radius: 8px; backdrop-filter: blur(8px); }
    .pe-vp-hint {
      position: absolute; bottom: 10px; left: 10px; z-index: 5;
      font-size: 11px; color: #94a3b8; background: rgba(11,16,24,0.78);
      border: 1px solid #243244; padding: 5px 10px; border-radius: 7px; pointer-events: none;
    }
    .pe-preview-box {
      width: 100%; aspect-ratio: 1; border-radius: 8px; border: 1px solid #243244;
      background: #090d13; overflow: hidden; display: flex; align-items: center; justify-content: center;
      color: #64748b; font-size: 12px; text-align: center; padding: 8px;
    }
    .pe-preview-box img, .pe-preview-box canvas { width: 100%; height: 100%; object-fit: cover; display: block; }
    .pe-check { display: flex; align-items: center; gap: 7px; font-size: 12px; color: #e2e8f0; cursor: pointer; }
    .pe-check input { width: auto; margin: 0; accent-color: #34f5c5; }

    /* 3D Sidebar Parallax Section */
    #parallaxSectionPanel .pxs-list { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
    #parallaxSectionPanel .pxs-row {
      display: flex; align-items: center; gap: 6px; padding: 6px 8px;
      border-radius: 7px; border: 1px solid var(--line, #263142); background: var(--field, #0d131d);
      font-size: 12px;
    }
    #parallaxSectionPanel .pxs-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
    #parallaxSectionPanel .pxs-badge {
      font-size: 10px; padding: 2px 6px; border-radius: 999px;
      background: rgba(52,245,197,0.12); color: #34f5c5; border: 1px solid rgba(52,245,197,0.3);
      white-space: nowrap;
    }
    .pxs-settings-pop {
      position: fixed; z-index: 12200; width: 290px; max-height: 76vh; overflow-y: auto;
      background: #0f1622; color: #e5ecf4; border: 1px solid rgba(52,245,197,0.4);
      border-radius: 12px; box-shadow: 0 20px 52px rgba(0,0,0,0.68); padding: 12px;
      display: flex; flex-direction: column; gap: 8px;
    }
    .pxs-settings-hdr {
      display: flex; align-items: center; justify-content: space-between;
      padding-bottom: 6px; border-bottom: 1px solid #223044; font-size: 12.5px; font-weight: 600; color: #34f5c5;
    }
  `;
  document.head.appendChild(st);
}

// ---------- Parallax Editor Full-Window Modal
export function openParallaxEditor(THREE, { initialLayer = null, onSave } = {}) {
  ensureStyles();
  const planes = initialLayer
    ? structuredClone(initialLayer.planes).map((p, idx) => ({ ...defaultPlane(idx + 1), ...p, settings: { ...defaultSettings(), ...(p.settings || {}) } }))
    : [defaultPlane(1)];
  let selectedId = planes[0]?.id || null;
  let activeTab = 'layers';
  let txMode = 'select'; // select | move | rotate | scale
  let wireframe = false;
  let stagedMapUrl = null;
  let stagedMapName = '';
  let stagedImg = null;
  let closed = false;

  const backdrop = document.createElement('div');
  backdrop.className = 'pe-backdrop';
  backdrop.innerHTML = `
    <div class="pe-modal" role="dialog" aria-modal="true" aria-label="Parallax Editor">
      <div class="pe-topbar">
        <div class="pe-title">
          <span class="pe-dot"></span>
          <span>Parallax Editor</span>
          <input type="text" class="pe-name-in" data-name placeholder="Parallax name" maxlength="80" value="${(initialLayer?.name || 'Parallax Layer').replace(/"/g, '&quot;')}">
        </div>
        <div class="pe-actions">
          <span data-status style="font-size:11.5px;color:#94a3b8;margin-right:4px"></span>
          <button type="button" class="pe-btn green" data-save-btn>Save ▾</button>
          <div class="pe-save-menu" data-save-menu hidden>
            <button type="button" class="pe-save-opt" data-save-preset>
              <strong>Save all layers as Preset</strong>
              <span>Saves all planes together as 1 layer with shared settings</span>
            </button>
            <button type="button" class="pe-save-opt" data-save-individual>
              <strong>Save as Individual layers</strong>
              <span>Saves each plane as its own separate layer &amp; settings</span>
            </button>
          </div>
          <button type="button" class="pe-btn" data-close>Close</button>
        </div>
      </div>
      <div class="pe-body">
        <aside class="pe-left">
          <div class="pe-tabs" role="tablist">
            <button type="button" class="pe-tab" data-tab="layers" aria-selected="true">Layers</button>
            <button type="button" class="pe-tab" data-tab="props" aria-selected="false">Properties</button>
          </div>
          <div data-pane="layers" style="display:flex;flex-direction:column;gap:10px">
            <div class="pe-box">
              <div class="pe-sec-h"><span>Viewport Planes</span><span data-plane-count style="color:#34f5c5">1</span></div>
              <div class="pe-grid-2">
                <button type="button" class="pe-btn primary" data-add-plane>+ Add Plane</button>
                <button type="button" class="pe-btn" data-dup-plane>Duplicate</button>
              </div>
              <div class="pe-layer-list" data-layer-list></div>
            </div>
            <div class="pe-box" data-tx-box>
              <div class="pe-sec-h"><span>Transform (X / Z)</span><span data-tx-label style="color:#34f5c5">Plane 1</span></div>
              <div class="pe-grid-2">
                <div class="pe-field"><label>Move X (m)</label><input type="number" step="0.1" data-tx="x"></div>
                <div class="pe-field"><label>Move Z (m)</label><input type="number" step="0.1" data-tx="z"></div>
              </div>
              <div class="pe-field">
                <div class="pe-field-row"><span>Rotate XZ (°)</span><span class="pe-val" data-rot-val>0°</span></div>
                <input type="range" min="-180" max="180" step="1" data-tx="rot">
              </div>
              <div class="pe-grid-2">
                <div class="pe-field"><label>Scale X</label><input type="number" step="0.1" min="0.1" data-tx="scaleX"></div>
                <div class="pe-field"><label>Scale Z</label><input type="number" step="0.1" min="0.1" data-tx="scaleZ"></div>
              </div>
            </div>
          </div>
          <div data-pane="props" hidden style="display:flex;flex-direction:column;gap:10px">
            <div class="pe-box" data-props-host></div>
          </div>
        </aside>

        <main class="pe-center" data-vp>
          <div class="pe-vp-bar">
            <div class="pe-vp-group">
              <button type="button" class="pe-btn active" data-mode="select">Select</button>
              <button type="button" class="pe-btn" data-mode="move">Move XZ</button>
              <button type="button" class="pe-btn" data-mode="rotate">Rotate</button>
              <button type="button" class="pe-btn" data-mode="scale">Scale XZ</button>
            </div>
            <div class="pe-vp-group">
              <button type="button" class="pe-btn" data-reset-view>Reset View</button>
              <button type="button" class="pe-btn" data-wire>Wireframe</button>
            </div>
          </div>
          <div class="pe-vp-hint">Drag to orbit · Scroll to zoom · Click a plane to select · Use Move/Rotate/Scale XZ to adjust on plane</div>
        </main>

        <aside class="pe-right">
          <div class="pe-sec-h"><span>Parallax Map</span><span data-map-res style="color:#64748b">—</span></div>
          <input type="file" data-file accept=".png,.jpg,.jpeg,.webp" hidden>
          <button type="button" class="pe-btn primary" data-import-btn style="width:100%">Import Map…</button>
          <div class="pe-grid-2">
            <button type="button" class="pe-btn green" data-apply-map disabled>Apply Map</button>
            <button type="button" class="pe-btn" data-apply-all disabled>Apply All</button>
          </div>
          <div class="pe-box">
            <div class="pe-sec-h"><span>Color Map</span><span data-map-name style="color:#34f5c5;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">None</span></div>
            <div class="pe-preview-box" data-color-prev>Import an image to preview &amp; apply onto the plane</div>
          </div>
          <div class="pe-box">
            <div class="pe-sec-h"><span>Derived Depth / Height</span></div>
            <div class="pe-preview-box" style="aspect-ratio:16/10" data-height-prev>
              <canvas data-height-canvas style="display:none"></canvas>
              <span data-height-empty>Auto-generated from imported map</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const $ = q => backdrop.querySelector(q);
  const $$ = q => [...backdrop.querySelectorAll(q)];
  const currentPlane = () => planes.find(p => p.id === selectedId) || planes[0] || null;

  // ---------- Three.js Viewport
  const vpHost = $('[data-vp]');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x0b111b, 1);
  vpHost.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
  camera.position.set(0, 9.5, 11.5);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, 0, 0);

  const grid = new THREE.GridHelper(40, 40, 0x26415c, 0x162233);
  grid.position.y = -0.02;
  scene.add(grid);

  const meshById = new Map();
  const texCache = new Map();
  const planeGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  planeGeo.rotateX(-Math.PI / 2);

  async function ensureTex(url) {
    if (!url) return null;
    if (texCache.has(url)) return texCache.get(url);
    const t = await loadTextureFromUrl(THREE, url);
    texCache.set(url, t);
    return t;
  }

  async function syncMesh(p) {
    let mesh = meshById.get(p.id);
    const tex = await ensureTex(p.mapUrl);
    if (closed) return;
    if (!mesh) {
      const mat = createParallaxMaterial(THREE, tex, p.settings, wireframe);
      mesh = new THREE.Mesh(planeGeo, mat);
      mesh.userData.planeId = p.id;
      scene.add(mesh);
      meshById.set(p.id, mesh);
    } else {
      mesh.material.uniforms.uMap.value = tex;
      mesh.material.uniforms.uHasMap.value = tex ? 1.0 : 0.0;
      mesh.material.wireframe = wireframe;
    }
    mesh.visible = !!p.visible;
    mesh.position.set(Number(p.x) || 0, 0, Number(p.z) || 0);
    mesh.rotation.set(0, THREE.MathUtils.degToRad(Number(p.rot) || 0), 0);
    mesh.scale.set(Math.max(0.1, Number(p.scaleX) || 1), 1, Math.max(0.1, Number(p.scaleZ) || 1));
    updateParallaxUniforms(mesh.material, p.settings, p.id === selectedId);
  }

  function syncAllMeshes() {
    const alive = new Set(planes.map(p => p.id));
    for (const [id, m] of meshById) {
      if (!alive.has(id)) {
        scene.remove(m);
        m.material.dispose();
        meshById.delete(id);
      }
    }
    planes.forEach(p => syncMesh(p));
  }

  // ---------- Viewport Picking & XZ Dragging
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  let dragState = null;

  function toRay(e) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }

  renderer.domElement.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    toRay(e);
    const meshes = [...meshById.values()].filter(m => m.visible);
    const hit = ray.intersectObjects(meshes, false)[0];
    if (hit) {
      const pid = hit.object.userData.planeId;
      if (pid && pid !== selectedId) {
        selectedId = pid;
        renderUI();
        syncAllMeshes();
      }
      if (txMode !== 'select') {
        const p = currentPlane();
        const pt = new THREE.Vector3();
        if (p && ray.ray.intersectPlane(groundPlane, pt)) {
          dragState = { plane: p, startPt: pt.clone(), x0: p.x, z0: p.z, rot0: p.rot, sx0: p.scaleX, sz0: p.scaleZ, clientX: e.clientX };
          controls.enabled = false;
        }
      }
    }
  });

  window.addEventListener('pointermove', e => {
    if (!dragState || closed) return;
    const p = dragState.plane;
    toRay(e);
    const pt = new THREE.Vector3();
    if (!ray.ray.intersectPlane(groundPlane, pt)) return;
    const dx = pt.x - dragState.startPt.x;
    const dz = pt.z - dragState.startPt.z;
    if (txMode === 'move') {
      p.x = Number((dragState.x0 + dx).toFixed(2));
      p.z = Number((dragState.z0 + dz).toFixed(2));
    } else if (txMode === 'rotate') {
      p.rot = Math.round(dragState.rot0 + (e.clientX - dragState.clientX) * 0.6);
      if (p.rot > 180) p.rot -= 360;
      if (p.rot < -180) p.rot += 360;
    } else if (txMode === 'scale') {
      p.scaleX = Number(Math.max(0.2, dragState.sx0 + dx * 0.6).toFixed(2));
      p.scaleZ = Number(Math.max(0.2, dragState.sz0 + dz * 0.6).toFixed(2));
    }
    syncMesh(p);
    renderTransformInputs();
  });

  window.addEventListener('pointerup', () => {
    if (dragState) {
      dragState = null;
      controls.enabled = true;
    }
  });

  // ---------- UI Rendering
  function renderTransformInputs() {
    const p = currentPlane();
    $('[data-tx-box]').hidden = !p;
    if (!p) return;
    $('[data-tx-label]').textContent = p.name;
    $('[data-tx="x"]').value = p.x;
    $('[data-tx="z"]').value = p.z;
    $('[data-tx="rot"]').value = p.rot;
    $('[data-rot-val]').textContent = `${p.rot}°`;
    $('[data-tx="scaleX"]').value = p.scaleX;
    $('[data-tx="scaleZ"]').value = p.scaleZ;
  }

  function renderLayerList() {
    const list = $('[data-layer-list]');
    $('[data-plane-count]').textContent = String(planes.length);
    list.innerHTML = '';
    planes.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'pe-layer-row' + (p.id === selectedId ? ' active' : '');
      row.innerHTML = `
        <button type="button" class="pe-icon-btn ${p.visible ? '' : 'off'}" data-eye title="${p.visible ? 'Hide plane' : 'Show plane'}">${p.visible ? '👁' : '◌'}</button>
        <span class="pe-lname" title="${p.name}">${p.name}</span>
        <span style="font-size:10px;color:#64748b">${p.mapUrl ? 'Map' : 'Empty'}</span>
        ${planes.length > 1 ? '<button type="button" class="pe-icon-btn" data-del title="Delete plane">×</button>' : ''}
      `;
      row.onclick = e => {
        if (e.target.closest('button')) return;
        selectedId = p.id;
        renderUI();
        syncAllMeshes();
      };
      row.querySelector('[data-eye]').onclick = () => {
        p.visible = !p.visible;
        syncMesh(p);
        renderLayerList();
      };
      const del = row.querySelector('[data-del]');
      if (del) del.onclick = () => {
        planes.splice(idx, 1);
        if (selectedId === p.id) selectedId = planes[0]?.id || null;
        renderUI();
        syncAllMeshes();
      };
      list.appendChild(row);
    });
  }

  function renderProperties() {
    const host = $('[data-props-host]');
    const p = currentPlane();
    if (!p) { host.innerHTML = '<div style="font-size:12px;color:#64748b">Select a plane to edit properties.</div>'; return; }
    const s = p.settings;
    const sliders = [
      ['depth', 'Parallax Depth', 0, 2.5, 0.05, v => Number(v).toFixed(2)],
      ['relief', 'Height / Relief', 0, 200, 1, v => `${Math.round(v)}%`],
      ['brightness', 'Brightness', -1, 1, 0.02, v => Number(v).toFixed(2)],
      ['contrast', 'Contrast', -1, 1, 0.02, v => Number(v).toFixed(2)],
      ['saturation', 'Saturation', 0, 200, 1, v => `${Math.round(v)}%`],
      ['glow', 'Interior / Night Glow', 0, 200, 1, v => `${Math.round(v)}%`],
      ['opacity', 'Opacity', 0, 100, 1, v => `${Math.round(v)}%`],
      ['repeatX', 'Tile Repeat X', 1, 8, 1, v => `${Math.round(v)}×`],
      ['repeatZ', 'Tile Repeat Z', 1, 8, 1, v => `${Math.round(v)}×`],
    ];
    host.innerHTML = `
      <div class="pe-sec-h"><span>Map Settings · ${p.name}</span><button type="button" class="pe-btn" data-reset-props style="padding:2px 7px;font-size:11px">Reset</button></div>
      ${sliders.map(([k, lbl, min, max, step, fmt]) => `
        <div class="pe-field">
          <div class="pe-field-row"><span>${lbl}</span><span class="pe-val" data-pval="${k}">${fmt(s[k])}</span></div>
          <input type="range" min="${min}" max="${max}" step="${step}" value="${s[k]}" data-prop="${k}">
        </div>
      `).join('')}
      <div class="pe-grid-2" style="padding-top:4px">
        <label class="pe-check"><input type="checkbox" data-prop-chk="flipU" ${s.flipU ? 'checked' : ''}> Flip U</label>
        <label class="pe-check"><input type="checkbox" data-prop-chk="flipV" ${s.flipV ? 'checked' : ''}> Flip V</label>
      </div>
    `;
    sliders.forEach(([k, , , , , fmt]) => {
      const inp = host.querySelector(`[data-prop="${k}"]`);
      inp.oninput = () => {
        s[k] = Number(inp.value);
        host.querySelector(`[data-pval="${k}"]`).textContent = fmt(s[k]);
        syncMesh(p);
      };
    });
    ['flipU', 'flipV'].forEach(k => {
      const cb = host.querySelector(`[data-prop-chk="${k}"]`);
      cb.onchange = () => { s[k] = cb.checked; syncMesh(p); };
    });
    host.querySelector('[data-reset-props]').onclick = () => {
      p.settings = defaultSettings();
      renderProperties();
      syncMesh(p);
    };
  }

  function renderUI() {
    renderLayerList();
    renderTransformInputs();
    renderProperties();
  }

  // ---------- Event Wiring
  $$('[data-tab]').forEach(btn => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab;
      $$('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === activeTab)));
      $$('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== activeTab; });
    };
  });

  $$('[data-mode]').forEach(btn => {
    btn.onclick = () => {
      txMode = btn.dataset.mode;
      $$('[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === txMode));
    };
  });

  $('[data-add-plane]').onclick = () => {
    const next = defaultPlane(planes.length + 1);
    next.x = Number(((planes.length % 4) * 2.5).toFixed(1));
    planes.push(next);
    selectedId = next.id;
    renderUI();
    syncAllMeshes();
  };

  $('[data-dup-plane]').onclick = () => {
    const src = currentPlane();
    if (!src) return;
    const copy = structuredClone(src);
    copy.id = 'pl_' + Math.random().toString(36).slice(2, 10);
    copy.name = src.name + ' copy';
    copy.x = Number((src.x + Math.max(1.5, src.scaleX * 0.5 + 1)).toFixed(2));
    planes.push(copy);
    selectedId = copy.id;
    renderUI();
    syncAllMeshes();
  };

  $$('[data-tx]').forEach(inp => {
    inp.oninput = () => {
      const p = currentPlane();
      if (!p) return;
      const k = inp.dataset.tx;
      const v = Number(inp.value);
      if (!Number.isFinite(v)) return;
      p[k] = k === 'scaleX' || k === 'scaleZ' ? Math.max(0.1, v) : v;
      if (k === 'rot') $('[data-rot-val]').textContent = `${p.rot}°`;
      syncMesh(p);
    };
  });

  $('[data-reset-view]').onclick = () => {
    camera.position.set(0, 9.5, 11.5);
    controls.target.set(0, 0, 0);
    controls.update();
  };

  $('[data-wire]').onclick = e => {
    wireframe = !wireframe;
    e.currentTarget.classList.toggle('active', wireframe);
    syncAllMeshes();
  };

  // Right-side Map Import & Apply
  $('[data-import-btn]').onclick = () => $('[data-file]').click();
  $('[data-file]').onchange = async () => {
    const file = $('[data-file]').files?.[0];
    $('[data-file]').value = '';
    if (!file) return;
    try {
      stagedMapUrl = await fileToDataUrl(file);
      stagedMapName = file.name;
      stagedImg = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = stagedMapUrl; });
      $('[data-map-name]').textContent = stagedMapName;
      $('[data-map-res]').textContent = `${stagedImg.width}×${stagedImg.height}`;
      $('[data-color-prev]').innerHTML = `<img src="${stagedMapUrl}" alt="Imported parallax map">`;
      const hc = $('[data-height-canvas]');
      hc.style.display = 'block';
      $('[data-height-empty]').style.display = 'none';
      renderHeightPreview(hc, stagedImg);
      $('[data-apply-map]').disabled = false;
      $('[data-apply-all]').disabled = false;
      $('[data-status]').textContent = 'Map imported — click Apply Map to update the plane.';
    } catch (err) {
      $('[data-status]').textContent = 'Failed to import image: ' + err.message;
    }
  };

  $('[data-apply-map]').onclick = async () => {
    const p = currentPlane();
    if (!p || !stagedMapUrl) return;
    p.mapUrl = stagedMapUrl;
    p.mapName = stagedMapName;
    await syncMesh(p);
    renderLayerList();
    $('[data-status]').textContent = `Applied "${stagedMapName}" to ${p.name}.`;
  };

  $('[data-apply-all]').onclick = async () => {
    if (!stagedMapUrl) return;
    for (const p of planes) {
      p.mapUrl = stagedMapUrl;
      p.mapName = stagedMapName;
      await syncMesh(p);
    }
    renderLayerList();
    $('[data-status]').textContent = `Applied "${stagedMapName}" to all ${planes.length} planes.`;
  };

  // Save Dropdown (Preset vs Individual)
  const saveMenu = $('[data-save-menu]');
  $('[data-save-btn]').onclick = e => {
    e.stopPropagation();
    saveMenu.hidden = !saveMenu.hidden;
  };
  backdrop.addEventListener('click', e => {
    if (!saveMenu.hidden && !e.target.closest('[data-save-menu]') && !e.target.closest('[data-save-btn]')) {
      saveMenu.hidden = true;
    }
  });

  const doSave = mode => {
    const baseName = $('[data-name]').value.trim() || 'Parallax Layer';
    const cleanPlanes = planes.map(p => structuredClone(p));
    saveMenu.hidden = true;
    onSave?.({ mode, name: baseName, planes: cleanPlanes, replaceId: initialLayer?.id || null });
    close();
  };
  $('[data-save-preset]').onclick = () => doSave('preset');
  $('[data-save-individual]').onclick = () => doSave('individual');

  // Lifecycle
  const resize = () => {
    const w = vpHost.clientWidth, h = vpHost.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(vpHost);
  renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });

  const onKey = e => { if (e.key === 'Escape') close(); };
  window.addEventListener('keydown', onKey);

  function close() {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onKey);
    renderer.setAnimationLoop(null);
    ro.disconnect();
    controls.dispose();
    planeGeo.dispose();
    for (const m of meshById.values()) m.material.dispose();
    for (const t of texCache.values()) t?.dispose?.();
    renderer.dispose();
    backdrop.remove();
  }
  $('[data-close]').onclick = close;

  renderUI();
  syncAllMeshes();
  resize();
}

// ---------- 3D Tab Parallax Section + Live Scene Layer Manager
export function createParallaxSection(THREE, { host, scene = null, sceneKey }) {
  ensureStyles();
  const group = new THREE.Group();
  group.name = 'ParallaxEditorPlanes';
  group.userData.rta_runtime = true;
  if (scene) scene.add(group);
  const attachScene = s => { if (s && group.parent !== s) s.add(group); };

  let layers = []; // [{ id, kind: 'preset'|'individual', name, visible, settings, planes: [...] }]
  let activeSettingsPop = null;
  const sceneMeshes = new Map(); // layerId -> THREE.Group
  const sceneTexCache = new Map();
  const sharedGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  sharedGeo.rotateX(-Math.PI / 2);

  // Mount Parallax Section panel in 3D tab left sidebar
  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.id = 'parallaxSectionPanel';
  panel.innerHTML = `
    <div class="panel-h">Parallax <small data-px-count></small></div>
    <div class="panel-b">
      <button type="button" class="btn" id="btnOpenParallaxEditor" style="width:100%">Parallax Editor…</button>
      <div class="pxs-list" data-px-list></div>
      <div class="note" data-px-empty style="margin-top:6px">Open Parallax Editor to create and apply parallax plane layers (Preset or Individual).</div>
    </div>
  `;
  if (host) host.appendChild(panel);

  const listEl = panel.querySelector('[data-px-list]');
  const emptyEl = panel.querySelector('[data-px-empty]');
  const countEl = panel.querySelector('[data-px-count]');

  function closeSettingsPop() {
    if (activeSettingsPop) { activeSettingsPop.remove(); activeSettingsPop = null; }
  }

  async function getSceneTex(url) {
    if (!url) return null;
    if (sceneTexCache.has(url)) return sceneTexCache.get(url);
    const t = await loadTextureFromUrl(THREE, url);
    sceneTexCache.set(url, t);
    return t;
  }

  async function rebuild3D() {
    for (const grp of sceneMeshes.values()) {
      group.remove(grp);
      grp.traverse(n => { if (n.isMesh) n.material?.dispose?.(); });
    }
    sceneMeshes.clear();

    for (const layer of layers) {
      const lg = new THREE.Group();
      lg.name = 'ParallaxLayer_' + layer.name;
      lg.visible = layer.visible !== false;
      for (const p of layer.planes || []) {
        const effSettings = layer.kind === 'preset' ? { ...defaultSettings(), ...(layer.settings || {}) } : { ...defaultSettings(), ...(p.settings || {}) };
        const tex = await getSceneTex(p.mapUrl);
        const mat = createParallaxMaterial(THREE, tex, effSettings, false);
        const mesh = new THREE.Mesh(sharedGeo, mat);
        mesh.visible = p.visible !== false;
        mesh.position.set(Number(p.x) || 0, 0.04, Number(p.z) || 0);
        mesh.rotation.set(0, THREE.MathUtils.degToRad(Number(p.rot) || 0), 0);
        mesh.scale.set(Math.max(0.1, Number(p.scaleX) || 1), 1, Math.max(0.1, Number(p.scaleZ) || 1));
        mesh.userData.parallaxLayerId = layer.id;
        lg.add(mesh);
      }
      group.add(lg);
      sceneMeshes.set(layer.id, lg);
    }
  }

  function applySettingsLive(layer) {
    const lg = sceneMeshes.get(layer.id);
    if (!lg) return;
    lg.visible = layer.visible !== false;
    const eff = layer.kind === 'preset' ? layer.settings : (layer.planes?.[0]?.settings || layer.settings);
    lg.traverse(n => {
      if (n.isMesh && n.material?.uniforms) updateParallaxUniforms(n.material, eff, false);
    });
  }

  function openLayerSettings(layer, anchorBtn) {
    closeSettingsPop();
    const pop = document.createElement('div');
    pop.className = 'pxs-settings-pop';
    const rect = anchorBtn.getBoundingClientRect();
    pop.style.left = Math.min(window.innerWidth - 310, Math.max(12, rect.right + 10)) + 'px';
    pop.style.top = Math.min(window.innerHeight - 420, Math.max(12, rect.top - 20)) + 'px';

    const targetSettings = layer.kind === 'preset'
      ? (layer.settings ||= defaultSettings())
      : (layer.planes[0].settings ||= defaultSettings());

    const sliders = [
      ['depth', 'Parallax Depth', 0, 2.5, 0.05, v => Number(v).toFixed(2)],
      ['relief', 'Height / Relief', 0, 200, 1, v => `${Math.round(v)}%`],
      ['brightness', 'Brightness', -1, 1, 0.02, v => Number(v).toFixed(2)],
      ['contrast', 'Contrast', -1, 1, 0.02, v => Number(v).toFixed(2)],
      ['saturation', 'Saturation', 0, 200, 1, v => `${Math.round(v)}%`],
      ['glow', 'Interior / Night Glow', 0, 200, 1, v => `${Math.round(v)}%`],
      ['opacity', 'Opacity', 0, 100, 1, v => `${Math.round(v)}%`],
      ['repeatX', 'Tile Repeat X', 1, 8, 1, v => `${Math.round(v)}×`],
      ['repeatZ', 'Tile Repeat Z', 1, 8, 1, v => `${Math.round(v)}×`],
    ];

    pop.innerHTML = `
      <div class="pxs-settings-hdr">
        <span>${layer.name} · ${layer.kind === 'preset' ? 'Preset (All Planes)' : 'Individual'}</span>
        <button type="button" class="pe-icon-btn" data-close-pop>×</button>
      </div>
      ${sliders.map(([k, lbl, min, max, step, fmt]) => `
        <div class="pe-field">
          <div class="pe-field-row"><span>${lbl}</span><span class="pe-val" data-sval="${k}">${fmt(targetSettings[k])}</span></div>
          <input type="range" min="${min}" max="${max}" step="${step}" value="${targetSettings[k]}" data-sprop="${k}">
        </div>
      `).join('')}
      <div class="pe-grid-2">
        <label class="pe-check"><input type="checkbox" data-schk="flipU" ${targetSettings.flipU ? 'checked' : ''}> Flip U</label>
        <label class="pe-check"><input type="checkbox" data-schk="flipV" ${targetSettings.flipV ? 'checked' : ''}> Flip V</label>
      </div>
    `;
    document.body.appendChild(pop);
    activeSettingsPop = pop;

    const persist = () => {
      if (layer.kind === 'preset') {
        for (const p of layer.planes) p.settings = structuredClone(targetSettings);
      } else {
        layer.settings = structuredClone(targetSettings);
      }
      applySettingsLive(layer);
      dbSaveScene(sceneKey(), layers);
    };

    sliders.forEach(([k, , , , , fmt]) => {
      const inp = pop.querySelector(`[data-sprop="${k}"]`);
      inp.oninput = () => {
        targetSettings[k] = Number(inp.value);
        pop.querySelector(`[data-sval="${k}"]`).textContent = fmt(targetSettings[k]);
        persist();
      };
    });
    ['flipU', 'flipV'].forEach(k => {
      const cb = pop.querySelector(`[data-schk="${k}"]`);
      cb.onchange = () => { targetSettings[k] = cb.checked; persist(); };
    });
    pop.querySelector('[data-close-pop]').onclick = closeSettingsPop;
  }

  function renderSidebar() {
    countEl.textContent = layers.length ? `${layers.length}` : '';
    emptyEl.hidden = layers.length > 0;
    listEl.innerHTML = '';
    layers.forEach((layer, idx) => {
      const row = document.createElement('div');
      row.className = 'pxs-row';
      const badge = layer.kind === 'preset' ? `Preset · ${layer.planes.length}` : 'Plane';
      row.innerHTML = `
        <button type="button" class="pe-icon-btn ${layer.visible !== false ? '' : 'off'}" data-vis title="Show / hide">${layer.visible !== false ? '👁' : '◌'}</button>
        <span class="pxs-name" title="${layer.name}">${layer.name}</span>
        <span class="pxs-badge">${badge}</span>
        <button type="button" class="pe-icon-btn" data-gear title="Parallax map settings">⚙</button>
        <button type="button" class="pe-icon-btn" data-edit title="Edit in Parallax Editor">✎</button>
        <button type="button" class="pe-icon-btn" data-rm title="Remove layer">×</button>
      `;
      row.querySelector('[data-vis]').onclick = () => {
        layer.visible = layer.visible === false;
        applySettingsLive(layer);
        dbSaveScene(sceneKey(), layers);
        renderSidebar();
      };
      row.querySelector('[data-gear]').onclick = e => {
        e.stopPropagation();
        openLayerSettings(layer, e.currentTarget);
      };
      row.querySelector('[data-edit]').onclick = () => {
        closeSettingsPop();
        openParallaxEditor(THREE, { initialLayer: layer, onSave: handleSave });
      };
      row.querySelector('[data-rm]').onclick = () => {
        closeSettingsPop();
        layers.splice(idx, 1);
        dbSaveScene(sceneKey(), layers);
        renderSidebar();
        rebuild3D();
      };
      listEl.appendChild(row);
    });
  }

  function handleSave({ mode, name, planes, replaceId }) {
    if (replaceId) {
      const i = layers.findIndex(l => l.id === replaceId);
      if (i >= 0) layers.splice(i, 1);
    }
    if (mode === 'preset') {
      const shared = structuredClone(planes[0]?.settings || defaultSettings());
      layers.push({
        id: 'pxp_' + Math.random().toString(36).slice(2, 10),
        kind: 'preset',
        name,
        visible: true,
        settings: shared,
        planes: planes.map(p => ({ ...p, settings: structuredClone(shared) })),
      });
    } else {
      planes.forEach((p, idx) => {
        const label = planes.length === 1 ? name : `${name} · ${p.name || ('Plane ' + (idx + 1))}`;
        layers.push({
          id: 'pxi_' + Math.random().toString(36).slice(2, 10),
          kind: 'individual',
          name: label,
          visible: p.visible !== false,
          settings: structuredClone(p.settings || defaultSettings()),
          planes: [structuredClone(p)],
        });
      });
    }
    dbSaveScene(sceneKey(), layers);
    renderSidebar();
    rebuild3D();
  }

  panel.querySelector('#btnOpenParallaxEditor').onclick = () => {
    closeSettingsPop();
    openParallaxEditor(THREE, { onSave: handleSave });
  };

  async function reload() {
    closeSettingsPop();
    layers = await dbLoadScene(sceneKey());
    renderSidebar();
    await rebuild3D();
  }

  reload();
  return { group, attachScene, reload, openEditor: () => openParallaxEditor(THREE, { onSave: handleSave }) };
}
