// Parallax Editor & 3D Parallax Section
// Full-window studio modal (like Decal Editor) for authoring parallax-mapped planes
// with XZ-only transforms, Layers tab (Add / Duplicate / Hide-Show), Properties tab,
// right-side Import Map + Apply Map, and Save as Preset or Individual layers.
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import {
  transformSettings,
  createTransformModeWidget,
  getQuatYawRad,
  localToWorldXZ,
  worldToLocalXZ,
  rotateXZ,
} from './transform-settings.js';

const DB_NAME = 'rta-parallax-editor';
const DB_STORE = 'layers';

function defaultSettings() {
  return {
    layout: 'auto', // 'auto' | 'cross4x3' | 'grid3x3' | 'cross3x4'
    depth: 1.2,
    glass: 18,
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
    scaleZ: 4,
    mapUrl: null,
    mapName: '',
    settings: defaultSettings(),
  };
}

function detectMapLayout(img) {
  if (!img || !img.width || !img.height) return 'cross4x3';
  const ratio = img.width / img.height;
  if (ratio >= 1.15) return 'cross4x3'; // 4x3 OSL horizontal cross (e.g. 2400x1792 = 1.34)
  if (ratio <= 0.85) return 'cross3x4'; // 3x4 vertical cross
  return 'grid3x3';                     // 1:1 wParallax / jiWindowBox 3x3 grid
}

function layoutToCode(layout, tex) {
  const eff = (!layout || layout === 'auto') ? detectMapLayout(tex?.image) : layout;
  if (eff === 'grid3x3') return 1;
  if (eff === 'cross3x4') return 2;
  return 0; // cross4x3
}

function layoutLabel(layout, img) {
  const eff = (!layout || layout === 'auto') ? detectMapLayout(img) : layout;
  const tag = eff === 'grid3x3' ? '3×3 wParallax' : eff === 'cross3x4' ? '3×4 Vertical Cross' : '4×3 OSL Cross';
  return (!layout || layout === 'auto') ? `Auto · ${tag}` : tag;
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

// ---------- GPU OSL Interior Mapping / Parallax Room Shader Material
// Traces the view ray from the window plane into a 3D virtual room box behind the glass,
// sampling Ceiling, Floor, Left, Right, and Back faces from a 4x3 OSL cubemap cross,
// 3x3 wParallax/jiWindowBox atlas, or 3x4 vertical cross.
function createParallaxMaterial(THREE, texture, settings, wireframe = false, planeSize = [6, 4], exposureUniform = null) {
  const s = { ...defaultSettings(), ...(settings || {}) };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    wireframe: !!wireframe,
    uniforms: {
      uMap: { value: texture || null },
      uHasMap: { value: texture ? 1.0 : 0.0 },
      uLayout: { value: layoutToCode(s.layout, texture) },
      uPlaneSize: { value: new THREE.Vector2(planeSize[0] || 6, planeSize[1] || 4) },
      uDepth: { value: s.depth },
      uGlass: { value: (s.glass ?? 18) / 100 },
      uBrightness: { value: s.brightness },
      uContrast: { value: s.contrast },
      uSaturation: { value: s.saturation / 100 },
      uGlow: { value: s.glow / 100 },
      uOpacity: { value: s.opacity / 100 },
      uRepeat: { value: new THREE.Vector2(s.repeatX || 1, s.repeatZ || 1) },
      uFlip: { value: new THREE.Vector2(s.flipU ? 1 : 0, s.flipV ? 1 : 0) },
      uSelected: { value: 0.0 },
      uExposureComp: exposureUniform || { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldRight;
      varying vec3 vWorldUp;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldRight = normalize((modelMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
        vWorldUp = normalize((modelMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        vWorldNormal = normalize(cross(vWorldRight, vWorldUp));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uHasMap;
      uniform int uLayout;
      uniform vec2 uPlaneSize;
      uniform float uDepth;
      uniform float uGlass;
      uniform float uBrightness;
      uniform float uContrast;
      uniform float uSaturation;
      uniform float uGlow;
      uniform float uOpacity;
      uniform vec2 uRepeat;
      uniform vec2 uFlip;
      uniform float uSelected;
      uniform float uExposureComp;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldRight;
      varying vec3 vWorldUp;
      varying vec3 vWorldNormal;

      float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

      vec2 tileUv(float col, float row, float cols, float rows, vec2 local) {
        vec2 inset = clamp(local, vec2(0.0025), vec2(0.9975));
        return vec2((col + inset.x) / cols, (row + inset.y) / rows);
      }

      void main() {
        vec2 uv = vUv;
        if (uFlip.x > 0.5) uv.x = 1.0 - uv.x;
        if (uFlip.y > 0.5) uv.y = 1.0 - uv.y;

        if (uHasMap < 0.5) {
          vec2 g = abs(fract(uv * 6.0 - 0.5) - 0.5) / max(fwidth(uv * 6.0), vec2(0.001));
          float line = 1.0 - min(min(g.x, g.y), 1.0);
          vec3 base = mix(vec3(0.09, 0.13, 0.22), vec3(0.19, 0.27, 0.44), line * 0.55);
          if (uSelected > 0.5) {
            vec2 edge = min(vUv, 1.0 - vUv);
            float border = 1.0 - smoothstep(0.010, 0.020, min(edge.x, edge.y));
            base = mix(base, vec3(0.506, 0.549, 0.973), max(0.18, border * 0.9));
          }
          gl_FragColor = vec4(base * uExposureComp, 0.94 * uOpacity);
          return;
        }

        // Orthonormal window basis (handles front & back viewing gracefully)
        vec3 R = normalize(vWorldRight);
        vec3 U = normalize(vWorldUp);
        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) {
          N = -N;
          R = -R;
        }

        // Ray from camera INTO the room behind the window plane
        vec3 viewRay = normalize(vWorldPos - cameraPosition);
        float ndot = max(dot(viewRay, -N), 0.015);
        vec3 rd = vec3(dot(viewRay, R), dot(viewRay, U), ndot);

        // Multi-room grid cell on the plane
        vec2 rep = max(uRepeat, vec2(1.0));
        vec2 cellUV = fract(uv * rep);
        float roomW = max(uPlaneSize.x / rep.x, 0.1);
        float roomH = max(uPlaneSize.y / rep.y, 0.1);
        float roomD = min(roomW, roomH) * max(uDepth, 0.08);

        // Intersect ray o + d*t with unit interior box [0,1]^3 (z=0 window -> z=1 back wall)
        vec3 o = vec3(cellUV.x, cellUV.y, 0.0);
        vec3 d = vec3(rd.x / roomW, rd.y / roomH, rd.z / roomD);

        float tx = d.x > 1e-5 ? (1.0 - o.x) / d.x : (d.x < -1e-5 ? -o.x / d.x : 1e9);
        float ty = d.y > 1e-5 ? (1.0 - o.y) / d.y : (d.y < -1e-5 ? -o.y / d.y : 1e9);
        float tz = 1.0 / max(d.z, 1e-5);
        float t = min(tx, min(ty, tz));
        vec3 h = clamp(o + d * t, 0.0, 1.0);

        bool hitBack  = tz <= t + 1e-4;
        bool hitVert  = !hitBack && ty <= t + 1e-4;
        bool hitFloor = hitVert && d.y < 0.0;
        bool hitCeil  = hitVert && d.y >= 0.0;
        bool hitLeft  = !hitBack && !hitVert && d.x < 0.0;

        vec2 sampleUv;
        if (uLayout == 1) {
          // 3x3 wParallax / jiWindowBox layout
          if (hitBack)       sampleUv = tileUv(1.0, 1.0, 3.0, 3.0, vec2(h.x, h.y));
          else if (hitFloor) sampleUv = tileUv(1.0, 0.0, 3.0, 3.0, vec2(h.x, h.z));
          else if (hitCeil)  sampleUv = tileUv(1.0, 2.0, 3.0, 3.0, vec2(h.x, 1.0 - h.z));
          else if (hitLeft)  sampleUv = tileUv(0.0, 1.0, 3.0, 3.0, vec2(h.z, h.y));
          else               sampleUv = tileUv(2.0, 1.0, 3.0, 3.0, vec2(1.0 - h.z, h.y));
        } else if (uLayout == 2) {
          // 3x4 Vertical Cross layout
          if (hitBack)       sampleUv = tileUv(1.0, 2.0, 3.0, 4.0, vec2(h.x, h.y));
          else if (hitFloor) sampleUv = tileUv(1.0, 1.0, 3.0, 4.0, vec2(h.x, h.z));
          else if (hitCeil)  sampleUv = tileUv(1.0, 3.0, 3.0, 4.0, vec2(h.x, 1.0 - h.z));
          else if (hitLeft)  sampleUv = tileUv(0.0, 2.0, 3.0, 4.0, vec2(h.z, h.y));
          else               sampleUv = tileUv(2.0, 2.0, 3.0, 4.0, vec2(1.0 - h.z, h.y));
        } else {
          // 4x3 Horizontal Cross (OSL Interior Mapping standard)
          if (hitBack)       sampleUv = tileUv(1.0, 1.0, 4.0, 3.0, vec2(h.x, h.y));
          else if (hitFloor) sampleUv = tileUv(1.0, 0.0, 4.0, 3.0, vec2(h.x, h.z));
          else if (hitCeil)  sampleUv = tileUv(1.0, 2.0, 4.0, 3.0, vec2(h.x, 1.0 - h.z));
          else if (hitLeft)  sampleUv = tileUv(0.0, 1.0, 4.0, 3.0, vec2(h.z, h.y));
          else               sampleUv = tileUv(2.0, 1.0, 4.0, 3.0, vec2(1.0 - h.z, h.y));
        }

        vec3 col = texture2D(uMap, sampleUv).rgb;

        // Color & interior glow adjustments
        col += vec3(uBrightness * 0.5);
        col = (col - 0.5) * (1.0 + uContrast) + 0.5;
        float gVal = luma(col);
        col = mix(vec3(gVal), col, uSaturation);
        col *= (1.0 + uGlow * 0.85);
        col = clamp(col, 0.0, 2.0);

        // Architectural window glass reflection (sky/horizon Fresnel + diagonal glass sheen + sun glint)
        if (uGlass > 0.001) {
          vec3 reflDir = reflect(viewRay, N);
          float cosV = clamp(dot(normalize(cameraPosition - vWorldPos), N), 0.0, 1.0);
          float fresnel = mix(0.16, 0.96, pow(1.0 - cosV, 2.2));
          float skyT = clamp(reflDir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 groundRefl = vec3(0.16, 0.21, 0.29);
          vec3 horizonRefl = vec3(0.66, 0.78, 0.92);
          vec3 zenithRefl = vec3(0.30, 0.49, 0.82);
          vec3 envRefl = skyT < 0.5
            ? mix(groundRefl, horizonRefl, smoothstep(0.12, 0.5, skyT))
            : mix(horizonRefl, zenithRefl, smoothstep(0.5, 0.95, skyT));
          float diag = sin((vUv.x * 0.85 + vUv.y * 0.55) * 6.28318 + reflDir.x * 2.2) * 0.5 + 0.5;
          float sheen = smoothstep(0.52, 0.98, diag) * 0.38;
          vec3 sunDir = normalize(vec3(0.45, 0.65, 0.62));
          float sunSpec = pow(max(dot(reflDir, sunDir), 0.0), 18.0) * 0.95;
          vec3 glassCol = envRefl + vec3(0.75, 0.86, 1.0) * sheen + vec3(1.0, 0.96, 0.88) * sunSpec;
          float reflAmt = clamp(fresnel * uGlass, 0.0, 0.88);
          col = mix(col, glassCol, reflAmt);
        }

        // Crisp selection outline in Parallax Editor / 3D selection
        if (uSelected > 0.5) {
          vec2 edge = min(vUv, 1.0 - vUv);
          float border = 1.0 - smoothstep(0.010, 0.020, min(edge.x, edge.y));
          col = mix(col, vec3(0.506, 0.549, 0.973), border * 0.92);
        }

        // Compensate for 3D viewport HDR tone-mapping exposure so 3D tab matches Parallax Editor brightness
        col *= uExposureComp;
        gl_FragColor = vec4(col, uOpacity);
      }
    `,
  });
  return mat;
}

function updateParallaxUniforms(mat, settings, selected = false, planeSize = null) {
  if (!mat?.uniforms) return;
  const s = { ...defaultSettings(), ...(settings || {}) };
  mat.uniforms.uLayout.value = layoutToCode(s.layout, mat.uniforms.uMap.value);
  if (planeSize) mat.uniforms.uPlaneSize.value.set(planeSize[0] || 6, planeSize[1] || 4);
  mat.uniforms.uDepth.value = s.depth;
  mat.uniforms.uGlass.value = (s.glass ?? 18) / 100;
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
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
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

function renderLayoutPreview(canvas, img, layout) {
  if (!canvas || !img) return;
  const eff = (!layout || layout === 'auto') ? detectMapLayout(img) : layout;
  const w = canvas.width = 256, h = canvas.height = 160;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0b1120';
  ctx.fillRect(0, 0, w, h);

  const cols = eff === 'cross4x3' ? 4 : 3;
  const rows = eff === 'cross3x4' ? 4 : 3;
  const cw = w / cols, ch = h / rows;
  ctx.drawImage(img, 0, 0, w, h);

  // Darken unused cells and label the 5 active interior faces
  const faces = eff === 'cross3x4'
    ? [[1, 0, 'CEIL'], [0, 1, 'LEFT'], [1, 1, 'BACK'], [2, 1, 'RIGHT'], [1, 2, 'FLOOR']]
    : [[1, 0, 'CEIL'], [0, 1, 'LEFT'], [1, 1, 'BACK'], [2, 1, 'RIGHT'], [1, 2, 'FLOOR']];
  const active = new Set(faces.map(([c, r]) => `${c},${r}`));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!active.has(`${c},${r}`)) {
        ctx.fillStyle = 'rgba(11,17,32,0.72)';
        ctx.fillRect(c * cw, r * ch, cw, ch);
      }
    }
  }
  ctx.strokeStyle = '#818cf8';
  ctx.lineWidth = 1.5;
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [c, r, lbl] of faces) {
    ctx.strokeRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);
    ctx.fillStyle = 'rgba(11,17,32,0.62)';
    ctx.fillRect(c * cw + cw * 0.16, r * ch + ch * 0.34, cw * 0.68, ch * 0.32);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(lbl, c * cw + cw * 0.5, r * ch + ch * 0.5);
  }
}

// ---------- Styles (100% aligned with Road-Agent theme.css OLED indigo→cyan design system)
function ensureStyles() {
  if (document.getElementById('parallax-editor-css')) return;
  const st = document.createElement('style');
  st.id = 'parallax-editor-css';
  st.textContent = `
    .pe-backdrop {
      position: fixed; inset: 0; z-index: 12100;
      background: rgba(2, 6, 23, 0.76); backdrop-filter: blur(6px);
      display: flex; align-items: center; justify-content: center; padding: 16px;
    }
    .pe-modal {
      width: min(1280px, 96vw); height: min(840px, 92vh);
      background: linear-gradient(180deg, var(--panel-2, #18223a), var(--panel, #111a2e));
      color: var(--ink, #e2e8f0);
      border: 1px solid var(--line, #243049); border-radius: var(--r-lg, 16px);
      box-shadow: 0 30px 80px -24px rgba(2, 6, 23, 0.98), var(--glow, 0 6px 22px -8px rgba(99,102,241,.65));
      display: flex; flex-direction: column; overflow: hidden;
      font-family: inherit;
    }
    .pe-topbar {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 12px 16px;
      background: linear-gradient(180deg, rgba(17,26,46,.95), rgba(13,20,38,.9));
      border-bottom: 1px solid var(--line, #243049);
    }
    .pe-title { display: flex; align-items: center; gap: 10px; font-weight: 600; font-size: 14.5px; }
    .pe-dot {
      width: 10px; height: 10px; border-radius: 3px;
      background: var(--grad, linear-gradient(135deg,#6366f1 0%,#4f8cf0 55%,#22d3ee 100%));
      box-shadow: var(--glow, 0 6px 22px -8px rgba(99,102,241,.65));
    }
    .pe-name-in {
      background: var(--field, #0c1427); border: 1px solid var(--line, #243049); border-radius: var(--r-sm, 8px);
      color: var(--ink, #e2e8f0); padding: 6px 10px; font-size: 13px; width: 230px;
    }
    .pe-name-in:focus { outline: none; border-color: #818cf8; box-shadow: 0 0 0 3px rgba(129,140,248,.22); }
    .pe-actions { display: flex; align-items: center; gap: 8px; position: relative; }
    .pe-btn {
      width: auto; margin: 0; padding: 7px 13px; border-radius: var(--r-sm, 8px); font-size: 12.5px; font-weight: 550;
      border: 1px solid var(--line, #243049); background: var(--panel-2, #18223a); color: var(--ink, #e2e8f0); cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap;
      transition: border-color 180ms ease, background 180ms ease, box-shadow 180ms ease;
    }
    .pe-btn:hover { border-color: var(--sel-line, #a5b4fc); background: var(--sel-bg, rgba(129,140,248,.20)); }
    .pe-btn.primary, .pe-btn.green {
      border-color: transparent;
      background: var(--grad-btn, linear-gradient(135deg,#4f46e5 0%,#2563eb 55%,#0e7490 100%));
      color: #fff; box-shadow: var(--glow, 0 6px 22px -8px rgba(99,102,241,.65));
    }
    .pe-btn.primary:hover, .pe-btn.green:hover { filter: brightness(1.08); }
    .pe-btn.active {
      background: var(--sel-bg, rgba(129,140,248,.20));
      border-color: var(--sel-line, #a5b4fc);
      color: #fff;
    }
    .pe-btn:disabled { opacity: 0.45; cursor: not-allowed; box-shadow: none; }
    .pe-save-menu {
      position: absolute; top: calc(100% + 6px); right: 68px; z-index: 40;
      width: 260px; background: var(--panel, #111a2e); border: 1px solid var(--sel-line, #a5b4fc);
      border-radius: var(--r-md, 12px); box-shadow: var(--shadow, 0 18px 40px rgba(2,6,23,.85));
      padding: 6px; display: flex; flex-direction: column; gap: 4px;
    }
    .pe-save-opt {
      width: 100%; text-align: left; padding: 9px 10px; border-radius: var(--r-sm, 8px);
      border: 1px solid transparent; background: transparent; color: var(--ink, #e2e8f0); cursor: pointer;
      display: flex; flex-direction: column; gap: 2px; transition: background 150ms ease, border-color 150ms ease;
    }
    .pe-save-opt:hover { background: var(--sel-bg, rgba(129,140,248,.20)); border-color: var(--sel-line, #a5b4fc); }
    .pe-save-opt strong { font-size: 12.5px; color: var(--blue-ink, #a5b4fc); }
    .pe-save-opt span { font-size: 11px; color: var(--muted, #94a3b8); }
    .pe-body { flex: 1; min-height: 0; display: grid; grid-template-columns: 308px 1fr 296px; }
    .pe-left, .pe-right {
      background: var(--panel, #111a2e); overflow-y: auto; padding: 14px;
      display: flex; flex-direction: column; gap: 12px;
      scrollbar-width: thin; scrollbar-color: var(--line, #243049) transparent;
    }
    .pe-left { border-right: 1px solid var(--line, #243049); }
    .pe-right { border-left: 1px solid var(--line, #243049); }
    .pe-tabs {
      display: grid; grid-template-columns: 1fr 1fr; gap: 3px; padding: 3px;
      background: var(--app, #0B1120); border: 1px solid var(--line, #243049); border-radius: 10px;
    }
    .pe-tab {
      padding: 7px 8px; border-radius: 7px; border: 1px solid transparent;
      background: transparent; color: var(--muted, #94a3b8); font-size: 12.5px; font-weight: 600; cursor: pointer;
      transition: background 150ms ease, color 150ms ease, border-color 150ms ease;
    }
    .pe-tab[aria-selected="true"] {
      background: var(--sel-bg, rgba(129,140,248,.20));
      color: var(--ink, #e2e8f0);
      border-color: var(--sel-line, #a5b4fc);
    }
    .pe-sec-h {
      display: flex; align-items: center; justify-content: space-between;
      font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase;
      color: var(--faint, #8a96b2); font-weight: 650; padding-bottom: 6px; border-bottom: 1px solid var(--line, #243049);
    }
    .pe-box {
      background: var(--field, #0c1427); border: 1px solid var(--line, #243049); border-radius: var(--r-md, 12px);
      padding: 12px; display: flex; flex-direction: column; gap: 9px;
    }
    .pe-layer-list { display: flex; flex-direction: column; gap: 5px; max-height: 220px; overflow-y: auto; }
    .pe-layer-row {
      display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: var(--r-sm, 8px);
      border: 1px solid var(--line, #243049); background: var(--panel, #111a2e); cursor: pointer; font-size: 12.5px;
      transition: border-color 150ms ease, background 150ms ease;
    }
    .pe-layer-row:hover { border-color: rgba(165,180,252,.45); }
    .pe-layer-row.active { border-color: var(--sel-line, #a5b4fc); background: var(--sel-bg, rgba(129,140,248,.20)); }
    .pe-layer-row .pe-lname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pe-icon-btn {
      width: 26px; height: 26px; padding: 0; border-radius: 6px; border: 1px solid var(--line, #243049);
      background: var(--panel-2, #18223a); color: var(--muted, #94a3b8); cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; font-size: 12px;
      transition: border-color 150ms ease, color 150ms ease, background 150ms ease;
    }
    .pe-icon-btn:hover { border-color: var(--sel-line, #a5b4fc); color: var(--ink, #e2e8f0); background: var(--sel-bg, rgba(129,140,248,.20)); }
    .pe-icon-btn.off { opacity: 0.45; }
    .pe-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
    .pe-field { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--ink, #e2e8f0); }
    .pe-field-row { display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: var(--ink, #e2e8f0); }
    .pe-val { font-size: 11.5px; color: var(--blue-ink, #a5b4fc); font-family: "IBM Plex Mono", monospace; font-variant-numeric: tabular-nums; }
    .pe-field input[type="number"], .pe-field input[type="text"], .pe-field select {
      width: 100%; background: var(--app, #0B1120); border: 1px solid var(--line, #243049); border-radius: 6px;
      color: var(--ink, #e2e8f0); padding: 6px 8px; font-size: 12.5px; color-scheme: dark;
    }
    .pe-field select option { background: var(--panel, #111a2e); color: var(--ink, #e2e8f0); }
    .pe-field input[type="number"]:focus, .pe-field input[type="text"]:focus, .pe-field select:focus {
      outline: none; border-color: #818cf8; box-shadow: 0 0 0 3px rgba(129,140,248,.22);
    }
    .pe-field input[type="range"] { width: 100%; accent-color: var(--blue, #6366f1); cursor: pointer; }
    .pe-center {
      position: relative; min-width: 0; min-height: 0;
      background: radial-gradient(120% 90% at 60% 30%, #16233d, #0b1120); overflow: hidden;
    }
    .pe-center canvas { display: block; width: 100%; height: 100%; }
    .pe-vp-bar {
      position: absolute; top: 12px; left: 12px; right: 12px; z-index: 5;
      display: flex; align-items: center; justify-content: space-between; gap: 8px; pointer-events: none;
    }
    .pe-vp-bar > * { pointer-events: auto; }
    .pe-vp-group {
      display: flex; gap: 4px; background: rgba(17, 26, 46, 0.86);
      border: 1px solid var(--line, #243049); padding: 4px; border-radius: 10px; backdrop-filter: blur(10px);
    }
    .pe-vp-hint {
      position: absolute; bottom: 12px; left: 12px; z-index: 5;
      font-size: 11.5px; color: var(--muted, #94a3b8); background: rgba(11, 17, 32, 0.78);
      border: 1px solid var(--line, #243049); padding: 6px 10px; border-radius: var(--r-sm, 8px); pointer-events: none;
    }
    .pe-preview-box {
      width: 100%; aspect-ratio: 1; border-radius: var(--r-sm, 8px); border: 1px solid var(--line, #243049);
      background: var(--app, #0B1120); overflow: hidden; display: flex; align-items: center; justify-content: center;
      color: var(--faint, #8a96b2); font-size: 12px; text-align: center; padding: 8px;
    }
    .pe-preview-box img, .pe-preview-box canvas { width: 100%; height: 100%; object-fit: cover; display: block; }
    .pe-check { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--ink, #e2e8f0); cursor: pointer; }
    .pe-check input { width: auto; margin: 0; accent-color: var(--blue, #6366f1); }

    /* 3D Sidebar Parallax Section — matches native .panel & .btn tokens */
    #parallaxSectionPanel .pxs-top-actions { display: grid; grid-template-columns: 1fr auto; gap: 6px; }
    #parallaxSectionPanel .pxs-list { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
    #parallaxSectionPanel .pxs-tree-node { display: flex; flex-direction: column; gap: 5px; }
    #parallaxSectionPanel .pxs-children {
      display: flex; flex-direction: column; gap: 5px;
      margin-left: 13px; padding-left: 10px;
      border-left: 1.5px solid rgba(129,140,248,.38);
    }
    #parallaxSectionPanel .pxs-row {
      position: relative;
      display: flex; align-items: center; gap: 5px; padding: 6px 7px; cursor: pointer;
      border-radius: var(--r-sm, 8px); border: 1px solid var(--line, #243049); background: var(--field, #0c1427);
      font-size: 12.5px; transition: border-color 150ms ease, background 150ms ease;
    }
    #parallaxSectionPanel .pxs-row.is-child::before {
      content: ""; position: absolute; left: -11px; top: 50%; width: 10px; height: 1.5px;
      background: rgba(129,140,248,.38);
    }
    #parallaxSectionPanel .pxs-row:hover { border-color: rgba(165,180,252,.55); }
    #parallaxSectionPanel .pxs-row.active {
      border-color: var(--sel-line, #a5b4fc);
      background: var(--sel-bg, rgba(129,140,248,.20));
    }
    #parallaxSectionPanel .pxs-row.dragging { opacity: 0.42; }
    #parallaxSectionPanel .pxs-row.drop-into {
      border-color: var(--accent, #22d3ee) !important;
      background: rgba(34, 211, 238, 0.18) !important;
      box-shadow: 0 0 0 2px rgba(34, 211, 238, 0.28);
    }
    #parallaxSectionPanel .pxs-row.drop-before::after,
    #parallaxSectionPanel .pxs-row.drop-after::after {
      content: ""; position: absolute; left: 2px; right: 2px; height: 2.5px; z-index: 5;
      border-radius: 999px; pointer-events: none;
      background: linear-gradient(90deg, #6366f1, #22d3ee);
      box-shadow: 0 0 8px rgba(34, 211, 238, 0.75);
    }
    #parallaxSectionPanel .pxs-row.drop-before::after { top: -4px; }
    #parallaxSectionPanel .pxs-row.drop-after::after { bottom: -4px; }
    #parallaxSectionPanel .pxs-list.drop-root-end {
      padding-bottom: 10px;
      border-bottom: 2.5px solid #22d3ee;
    }
    #parallaxSectionPanel .pxs-twisty {
      width: 18px; height: 22px; padding: 0; border: 0; background: transparent;
      color: var(--muted, #94a3b8); font-size: 11px; cursor: pointer; flex-shrink: 0;
      display: inline-flex; align-items: center; justify-content: center; border-radius: 4px;
    }
    #parallaxSectionPanel .pxs-twisty:hover { color: var(--ink, #e2e8f0); background: rgba(129,140,248,.16); }
    #parallaxSectionPanel .pxs-gizmo-bar {
      display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; margin-top: 8px;
      padding: 4px; border-radius: var(--r-sm, 8px);
      background: var(--app, #0B1120); border: 1px solid var(--line, #243049);
    }
    #parallaxSectionPanel .pxs-gbtn {
      height: 30px; padding: 0; border-radius: 6px; cursor: pointer;
      border: 1px solid transparent; background: transparent; color: var(--muted, #94a3b8);
      display: inline-flex; align-items: center; justify-content: center;
      transition: background 150ms ease, color 150ms ease, border-color 150ms ease;
    }
    #parallaxSectionPanel .pxs-gbtn svg { width: 15px; height: 15px; stroke: currentColor; fill: none; stroke-width: 1.85; stroke-linecap: round; stroke-linejoin: round; }
    #parallaxSectionPanel .pxs-gbtn:hover { color: var(--ink, #e2e8f0); background: var(--panel-2, #18223a); border-color: rgba(165,180,252,.35); }
    #parallaxSectionPanel .pxs-gbtn.active {
      background: var(--sel-bg, rgba(129,140,248,.20));
      border-color: var(--sel-line, #a5b4fc);
      color: #fff;
    }
    #parallaxSectionPanel .pxs-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; user-select: none; }
    #parallaxSectionPanel .pxs-badge {
      font-size: 10px; padding: 2px 6px; border-radius: 999px;
      background: var(--sel-bg, rgba(129,140,248,.20)); color: var(--blue-ink, #a5b4fc);
      border: 1px solid rgba(165,180,252,.35); white-space: nowrap;
    }
    #parallaxSectionPanel .pxs-badge.inst {
      background: rgba(34,211,238,.14); color: #67e8f9; border-color: rgba(34,211,238,.4);
    }
    #parallaxSectionPanel .pxs-badge.empty {
      background: rgba(148,163,184,.12); color: var(--muted, #94a3b8); border-color: var(--line, #243049);
    }
    #parallaxSectionPanel .pxs-xf-slot {
      margin-top: 6px;
    }
    #parallaxSectionPanel .pxs-xform {
      margin-top: 7px; padding: 8px; border-radius: var(--r-sm, 8px);
      background: var(--app, #0B1120); border: 1px solid var(--line, #243049);
      display: flex; flex-direction: column; gap: 6px;
    }
    #parallaxSectionPanel .pxs-xform-hdr {
      display: flex; align-items: center; justify-content: space-between;
      font-size: 10.5px; color: var(--blue-ink, #a5b4fc); font-weight: 600;
    }
    #parallaxSectionPanel .pxs-xform-grid3 {
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 5px;
    }
    #parallaxSectionPanel .pxs-xform-field {
      display: flex; flex-direction: column; gap: 2px; font-size: 10.5px; color: var(--faint, #8a96b2); margin: 0;
    }
    #parallaxSectionPanel .pxs-xform-field input {
      width: 100%; box-sizing: border-box; margin: 0; padding: 4px 5px; font-size: 11.5px;
      background: var(--field, #0c1427); border: 1px solid var(--line, #243049); border-radius: 5px; color: var(--ink, #e2e8f0);
    }
    .pxs-settings-pop {
      position: fixed; z-index: 12200; width: 296px; max-height: 76vh; overflow-y: auto;
      background: linear-gradient(180deg, var(--panel-2, #18223a), var(--panel, #111a2e));
      color: var(--ink, #e2e8f0); border: 1px solid var(--sel-line, #a5b4fc);
      border-radius: var(--r-md, 12px); box-shadow: var(--shadow, 0 20px 52px rgba(2,6,23,.85));
      padding: 12px; display: flex; flex-direction: column; gap: 9px;
    }
    .pxs-settings-hdr {
      display: flex; align-items: center; justify-content: space-between;
      padding-bottom: 7px; border-bottom: 1px solid var(--line, #243049);
      font-size: 12.5px; font-weight: 600; color: var(--blue-ink, #a5b4fc);
    }
    .pe-btn.dirty {
      background: linear-gradient(135deg, #b91c1c, #dc2626) !important;
      border-color: rgba(248, 113, 113, 0.7) !important;
      color: #fff !important;
      box-shadow: 0 6px 22px -6px rgba(239, 68, 68, 0.78) !important;
    }
    .pe-confirm-overlay {
      position: fixed; inset: 0; z-index: 12500;
      background: rgba(5, 8, 18, 0.72); backdrop-filter: blur(6px);
      display: flex; align-items: center; justify-content: center; padding: 16px;
    }
    .pe-confirm-card {
      width: 100%; max-width: 390px;
      background: linear-gradient(180deg, var(--panel-2, #18223a), var(--panel, #111a2e));
      border: 1px solid var(--sel-line, #a5b4fc); border-radius: var(--r-md, 12px);
      box-shadow: var(--shadow, 0 24px 60px rgba(2,6,23,.9));
      padding: 18px; display: flex; flex-direction: column; gap: 12px; color: var(--ink, #e2e8f0);
    }
    .pe-confirm-title { font-size: 14px; font-weight: 650; color: #f87171; }
    .pe-confirm-msg { font-size: 12.5px; color: var(--muted, #94a3b8); line-height: 1.5; }
    .pe-confirm-btns { display: flex; justify-content: flex-end; gap: 8px; padding-top: 4px; }
  `;
  document.head.appendChild(st);
}

// ---------- Parallax Editor Full-Window Modal
export function openParallaxEditor(THREE, { initialLayer = null, onSave } = {}) {
  ensureStyles();
  const planes = initialLayer
    ? structuredClone(initialLayer.planes).map((p, idx) => ({ ...defaultPlane(idx + 1), ...p, settings: { ...defaultSettings(), ...(p.settings || {}) } }))
    : [defaultPlane(1)];
  const isEditingLayer = !!initialLayer;
  let selectedId = planes[0]?.id || null;
  const selectedIds = new Set(selectedId ? [selectedId] : []);
  let activeTab = 'layers';
  let txMode = 'select'; // select | move | rotate | scale
  let wireframe = false;
  let stagedMapUrl = null;
  let stagedMapName = '';
  let stagedImg = null;
  let closed = false;
  let dirty = false;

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
          <button type="button" class="pe-btn green" data-save-btn>${isEditingLayer ? 'Save' : 'Save ▾'}</button>
          ${isEditingLayer ? '' : `
          <div class="pe-save-menu" data-save-menu hidden>
            <button type="button" class="pe-save-opt" data-save-preset>
              <strong>Save all layers as Preset</strong>
              <span>Saves all planes together as 1 layer with shared settings</span>
            </button>
            <button type="button" class="pe-save-opt" data-save-individual>
              <strong>Save as Individual layers</strong>
              <span>Saves each plane as its own separate layer &amp; settings</span>
            </button>
          </div>`}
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
              <div class="pe-sec-h"><span>Viewport Planes</span><span data-plane-count style="color:var(--blue-ink,#a5b4fc)">1</span></div>
              <div class="pe-grid-2">
                <button type="button" class="pe-btn primary" data-add-plane>+ Add Plane</button>
                <button type="button" class="pe-btn" data-dup-plane>Duplicate</button>
              </div>
              <div class="pe-layer-list" data-layer-list></div>
            </div>
            <div class="pe-box" data-tx-box>
              <div class="pe-sec-h"><span>Transform (X / Z)</span><span data-tx-label style="color:var(--blue-ink,#a5b4fc)">Plane 1</span></div>
              <div class="pe-grid-2">
                <div class="pe-field"><label data-tx-xlabel>Move X (m)</label><input type="number" step="0.1" data-tx="x"></div>
                <div class="pe-field"><label data-tx-zlabel>Move Z (m)</label><input type="number" step="0.1" data-tx="z"></div>
              </div>
              <div class="pe-field">
                <div class="pe-field-row"><span data-tx-rotlabel>Rotate XZ (°)</span><span class="pe-val" data-rot-val>0°</span></div>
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
            <div class="pe-vp-group" data-pe-xf></div>
            <div class="pe-vp-group">
              <button type="button" class="pe-btn" data-reset-view>Reset View</button>
              <button type="button" class="pe-btn" data-wire>Wireframe</button>
            </div>
          </div>
          <div class="pe-vp-hint">Drag to orbit · Scroll to zoom · Click a plane (Shift+click multi · Alt+click deselect) · Use World/Local &amp; Whole/Individual</div>
        </main>

        <aside class="pe-right">
          <div class="pe-sec-h"><span>Parallax Map</span><span data-map-res style="color:var(--faint,#8a96b2)">—</span></div>
          <input type="file" data-file accept=".png,.jpg,.jpeg,.webp" hidden>
          <button type="button" class="pe-btn primary" data-import-btn style="width:100%">Import Map…</button>
          <div class="pe-grid-2">
            <button type="button" class="pe-btn green" data-apply-map disabled>Apply Map</button>
            <button type="button" class="pe-btn" data-apply-all disabled>Apply All</button>
          </div>
          <div class="pe-box">
            <div class="pe-sec-h"><span>Color Map</span><span data-map-name style="color:var(--blue-ink,#a5b4fc);max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">None</span></div>
            <div class="pe-preview-box" data-color-prev>Import an image to preview &amp; apply onto the plane</div>
          </div>
          <div class="pe-box">
            <div class="pe-sec-h"><span>OSL Interior Layout</span><span data-layout-tag style="color:var(--blue-ink,#a5b4fc)">Auto</span></div>
            <div class="pe-preview-box" style="aspect-ratio:16/10" data-height-prev>
              <canvas data-height-canvas style="display:none"></canvas>
              <span data-height-empty>Auto-detects 4×3 OSL Cross or 3×3 wParallax</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  `;
  document.body.appendChild(backdrop);

  const $ = q => backdrop.querySelector(q);
  const $$ = q => [...backdrop.querySelectorAll(q)];
  const peXfWidget = createTransformModeWidget({ compact: true });
  $('[data-pe-xf]')?.append(peXfWidget);
  const currentPlane = () => planes.find(p => p.id === selectedId) || planes[0] || null;
  const selectedPlanes = () => {
    const list = planes.filter(p => selectedIds.has(p.id));
    if (list.length) return list;
    const c = currentPlane();
    return c ? [c] : [];
  };
  function selectPlane(id, { multi = false, deselect = false } = {}) {
    if (!id) { selectedIds.clear(); selectedId = null; return; }
    if (deselect) {
      selectedIds.delete(id);
      if (selectedId === id) selectedId = selectedIds.size ? [...selectedIds][selectedIds.size - 1] : null;
    } else if (multi) {
      if (selectedIds.has(id) && selectedIds.size > 1) {
        selectedIds.delete(id);
        if (selectedId === id) selectedId = [...selectedIds][selectedIds.size - 1];
      } else {
        selectedIds.add(id);
        selectedId = id;
      }
    } else {
      selectedIds.clear();
      selectedIds.add(id);
      selectedId = id;
    }
  }

  const saveBtn = $('[data-save-btn]');
  function syncSaveBtn() {
    if (!saveBtn) return;
    saveBtn.classList.toggle('dirty', dirty);
    saveBtn.textContent = isEditingLayer
      ? (dirty ? 'Save *' : 'Save')
      : (dirty ? 'Save * ▾' : 'Save ▾');
  }
  function markDirty() {
    if (!dirty) {
      dirty = true;
      syncSaveBtn();
    }
  }

  // ---------- Three.js Viewport
  const vpHost = $('[data-vp]');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(0x0b1120, 1);
  vpHost.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500);
  camera.position.set(0, 2.5, 8.6);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, 2.0, 0);

  const grid = new THREE.GridHelper(40, 40, 0x2d3b5c, 0x18223a);
  grid.position.y = -0.02;
  scene.add(grid);

  const meshById = new Map();
  const texCache = new Map();
  // Upright window plane (front face along +Z, interior room extends into -Z)
  const planeGeo = new THREE.PlaneGeometry(1, 1, 1, 1);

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
    const sx = Math.max(0.1, Number(p.scaleX) || 6);
    const sz = Math.max(0.1, Number(p.scaleZ) || 4);
    if (!mesh) {
      const mat = createParallaxMaterial(THREE, tex, p.settings, wireframe, [sx, sz]);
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
    mesh.position.set(Number(p.x) || 0, sz * 0.5, Number(p.z) || 0);
    mesh.rotation.set(0, THREE.MathUtils.degToRad(Number(p.rot) || 0), 0);
    mesh.scale.set(sx, sz, 1);
    updateParallaxUniforms(mesh.material, p.settings, selectedIds.has(p.id), [sx, sz]);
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
      if (pid) {
        if (e.altKey) {
          selectPlane(pid, { deselect: true });
          renderUI(); syncAllMeshes();
          return;
        }
        if (e.shiftKey || !selectedIds.has(pid)) {
          selectPlane(pid, { multi: e.shiftKey });
          renderUI(); syncAllMeshes();
        }
      }
      if (txMode !== 'select') {
        const list = selectedPlanes();
        const pt = new THREE.Vector3();
        if (list.length && ray.ray.intersectPlane(groundPlane, pt)) {
          let cx = 0, cz = 0;
          for (const pl of list) { cx += Number(pl.x) || 0; cz += Number(pl.z) || 0; }
          cx /= list.length; cz /= list.length;
          const primary = currentPlane() || list[0];
          dragState = {
            startPt: pt.clone(),
            clientX: e.clientX,
            cx,
            cz,
            dragSpace: transformSettings.space,
            dragPivot: transformSettings.pivot,
            primaryYaw: THREE.MathUtils.degToRad(Number(primary.rot) || 0),
            items: list.map(pl => ({
              plane: pl,
              x0: Number(pl.x) || 0,
              z0: Number(pl.z) || 0,
              rot0: Number(pl.rot) || 0,
              sx0: Number(pl.scaleX) || 6,
              sz0: Number(pl.scaleZ) || 4,
            })),
          };
          controls.enabled = false;
        }
      }
    }
  });

  window.addEventListener('pointermove', e => {
    if (!dragState || closed) return;
    toRay(e);
    const pt = new THREE.Vector3();
    if (!ray.ray.intersectPlane(groundPlane, pt)) return;
    const dx = pt.x - dragState.startPt.x;
    const dz = pt.z - dragState.startPt.z;
    const localInd = dragState.dragSpace === 'local' && dragState.dragPivot === 'individual' && dragState.items.length > 1;
    const [lx, lz] = localInd ? worldToLocalXZ(dx, dz, dragState.primaryYaw) : [0, 0];
    const deltaDeg = Math.round((e.clientX - dragState.clientX) * 0.6);
    const deltaRad = THREE.MathUtils.degToRad(deltaDeg);
    const sxRatio = Math.max(0.1, 1 + dx * 0.12);
    const szRatio = Math.max(0.1, 1 + dz * 0.12);

    for (const it of dragState.items) {
      const p = it.plane;
      if (txMode === 'move') {
        const [idx, idz] = localInd ? localToWorldXZ(lx, lz, THREE.MathUtils.degToRad(it.rot0)) : [dx, dz];
        p.x = Number((it.x0 + idx).toFixed(2));
        p.z = Number((it.z0 + idz).toFixed(2));
      } else if (txMode === 'rotate') {
        let nr = it.rot0 + deltaDeg;
        while (nr > 180) nr -= 360;
        while (nr < -180) nr += 360;
        p.rot = nr;
        if (dragState.dragPivot === 'group' && dragState.items.length > 1) {
          const [nx, nz] = rotateXZ(it.x0, it.z0, dragState.cx, dragState.cz, deltaRad);
          p.x = Number(nx.toFixed(2));
          p.z = Number(nz.toFixed(2));
        }
      } else if (txMode === 'scale') {
        p.scaleX = Number(Math.max(0.2, it.sx0 * sxRatio).toFixed(2));
        p.scaleZ = Number(Math.max(0.2, it.sz0 * szRatio).toFixed(2));
        if (dragState.dragPivot === 'group' && dragState.items.length > 1) {
          if (dragState.dragSpace === 'local') {
            const [olx, olz] = worldToLocalXZ(it.x0 - dragState.cx, it.z0 - dragState.cz, dragState.primaryYaw);
            const [wx, wz] = localToWorldXZ(olx * sxRatio, olz * szRatio, dragState.primaryYaw);
            p.x = Number((dragState.cx + wx).toFixed(2));
            p.z = Number((dragState.cz + wz).toFixed(2));
          } else {
            p.x = Number((dragState.cx + (it.x0 - dragState.cx) * sxRatio).toFixed(2));
            p.z = Number((dragState.cz + (it.z0 - dragState.cz) * szRatio).toFixed(2));
          }
        }
      }
      syncMesh(p);
    }
    renderTransformInputs();
    markDirty();
  });

  window.addEventListener('pointerup', () => {
    if (dragState) {
      dragState = null;
      controls.enabled = true;
    }
  });

  // ---------- UI Rendering
  let prevModalLocal = [0, 0];
  function renderTransformInputs() {
    const list = selectedPlanes();
    const p = currentPlane();
    $('[data-tx-box]').hidden = !p;
    if (!p) return;
    const multi = list.length > 1;
    const isLocal = transformSettings.space === 'local';
    const isInd = transformSettings.pivot === 'individual';
    $('[data-tx-label]').textContent = multi ? `${list.length} planes (${isLocal ? 'Local' : 'World'} · ${isInd ? 'Ind' : 'Whole'})` : p.name;
    $('[data-tx-xlabel]').textContent = isLocal ? 'Local ΔX (m)' : (multi ? 'Move ΔX (m)' : 'Move X (m)');
    $('[data-tx-zlabel]').textContent = isLocal ? 'Local ΔZ (m)' : (multi ? 'Move ΔZ (m)' : 'Move Z (m)');
    prevModalLocal = [0, 0];
    $('[data-tx="x"]').value = (isLocal || multi) ? 0 : p.x;
    $('[data-tx="z"]').value = (isLocal || multi) ? 0 : p.z;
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
      row.className = 'pe-layer-row' + (selectedIds.has(p.id) ? ' active' : '');
      row.innerHTML = `
        <button type="button" class="pe-icon-btn ${p.visible ? '' : 'off'}" data-eye title="${p.visible ? 'Hide plane' : 'Show plane'}">${p.visible ? '👁' : '◌'}</button>
        <span class="pe-lname" title="${p.name}">${p.name}</span>
        <span style="font-size:10px;color:var(--faint,#8a96b2)">${p.mapUrl ? 'Map' : 'Empty'}</span>
        ${planes.length > 1 ? '<button type="button" class="pe-icon-btn" data-del title="Delete plane">×</button>' : ''}
      `;
      row.onclick = e => {
        if (e.target.closest('button')) return;
        if (e.altKey) selectPlane(p.id, { deselect: true });
        else selectPlane(p.id, { multi: e.shiftKey });
        renderUI();
        syncAllMeshes();
      };
      row.querySelector('[data-eye]').onclick = () => {
        p.visible = !p.visible;
        syncMesh(p);
        renderLayerList();
        markDirty();
      };
      const del = row.querySelector('[data-del]');
      if (del) del.onclick = () => {
        planes.splice(idx, 1);
        selectedIds.delete(p.id);
        if (selectedId === p.id) {
          selectedId = selectedIds.size ? [...selectedIds][selectedIds.size - 1] : (planes[0]?.id || null);
          if (selectedId) selectedIds.add(selectedId);
        }
        renderUI();
        syncAllMeshes();
        markDirty();
      };
      list.appendChild(row);
    });
  }

  function renderProperties() {
    const host = $('[data-props-host]');
    const p = currentPlane();
    if (!p) { host.innerHTML = '<div style="font-size:12px;color:var(--faint,#8a96b2)">Select a plane to edit properties.</div>'; return; }
    const s = p.settings = { ...defaultSettings(), ...(p.settings || {}) };
    const sliders = [
      ['depth', 'Room Depth', 0.2, 3.0, 0.05, v => Number(v).toFixed(2)],
      ['glass', 'Glass Reflection', 0, 100, 1, v => `${Math.round(v)}%`],
      ['brightness', 'Brightness', -1, 1, 0.02, v => Number(v).toFixed(2)],
      ['contrast', 'Contrast', -1, 1, 0.02, v => Number(v).toFixed(2)],
      ['saturation', 'Saturation', 0, 200, 1, v => `${Math.round(v)}%`],
      ['glow', 'Interior / Night Glow', 0, 200, 1, v => `${Math.round(v)}%`],
      ['opacity', 'Opacity', 0, 100, 1, v => `${Math.round(v)}%`],
      ['repeatX', 'Rooms X', 1, 8, 1, v => `${Math.round(v)}×`],
      ['repeatZ', 'Rooms Y', 1, 8, 1, v => `${Math.round(v)}×`],
    ];
    host.innerHTML = `
      <div class="pe-sec-h"><span>OSL Interior · ${p.name}</span><button type="button" class="pe-btn" data-reset-props style="padding:2px 7px;font-size:11px">Reset</button></div>
      <div class="pe-field">
        <label>Map Layout</label>
        <select data-prop-layout>
          <option value="auto" ${s.layout === 'auto' ? 'selected' : ''}>Auto-detect</option>
          <option value="cross4x3" ${s.layout === 'cross4x3' ? 'selected' : ''}>4×3 Horizontal Cross (OSL)</option>
          <option value="grid3x3" ${s.layout === 'grid3x3' ? 'selected' : ''}>3×3 wParallax / jiWindowBox</option>
          <option value="cross3x4" ${s.layout === 'cross3x4' ? 'selected' : ''}>3×4 Vertical Cross</option>
        </select>
      </div>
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
    const layoutSel = host.querySelector('[data-prop-layout]');
    if (layoutSel) layoutSel.onchange = () => {
      s.layout = layoutSel.value;
      if (stagedImg) {
        $('[data-layout-tag]').textContent = layoutLabel(s.layout, stagedImg);
        renderLayoutPreview($('[data-height-canvas]'), stagedImg, s.layout);
      }
      syncMesh(p);
      markDirty();
    };
    sliders.forEach(([k, , , , , fmt]) => {
      const inp = host.querySelector(`[data-prop="${k}"]`);
      inp.oninput = () => {
        s[k] = Number(inp.value);
        host.querySelector(`[data-pval="${k}"]`).textContent = fmt(s[k]);
        syncMesh(p);
        markDirty();
      };
    });
    ['flipU', 'flipV'].forEach(k => {
      const cb = host.querySelector(`[data-prop-chk="${k}"]`);
      cb.onchange = () => { s[k] = cb.checked; syncMesh(p); markDirty(); };
    });
    host.querySelector('[data-reset-props]').onclick = () => {
      p.settings = defaultSettings();
      renderProperties();
      syncMesh(p);
      markDirty();
    };
  }

  function renderUI() {
    renderLayerList();
    renderTransformInputs();
    renderProperties();
  }

  // ---------- Event Wiring
  $('[data-name]').oninput = () => markDirty();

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
    next.x = Number(((planes.length % 4) * 6.5).toFixed(1));
    planes.push(next);
    selectPlane(next.id);
    renderUI();
    syncAllMeshes();
    markDirty();
  };

  $('[data-dup-plane]').onclick = () => {
    const src = currentPlane();
    if (!src) return;
    const copy = structuredClone(src);
    copy.id = 'pl_' + Math.random().toString(36).slice(2, 10);
    copy.name = src.name + ' copy';
    copy.x = Number((src.x + Math.max(1.5, src.scaleX + 0.5)).toFixed(2));
    planes.push(copy);
    selectPlane(copy.id);
    renderUI();
    syncAllMeshes();
    markDirty();
  };

  $$('[data-tx]').forEach(inp => {
    inp.oninput = () => {
      const p = currentPlane();
      const list = selectedPlanes();
      if (!p || !list.length) return;
      const k = inp.dataset.tx;
      const v = Number(inp.value);
      if (!Number.isFinite(v)) return;
      const multi = list.length > 1;
      const isLocal = transformSettings.space === 'local';
      const isInd = transformSettings.pivot === 'individual';
      let cx = 0, cz = 0;
      for (const pl of list) { cx += Number(pl.x) || 0; cz += Number(pl.z) || 0; }
      cx /= list.length; cz /= list.length;
      const primaryYaw = THREE.MathUtils.degToRad(Number(p.rot) || 0);

      if (k === 'x' || k === 'z') {
        if (!isLocal && !multi) {
          p[k] = v;
        } else {
          const idxAxis = k === 'x' ? 0 : 1;
          const step = v - prevModalLocal[idxAxis];
          prevModalLocal[idxAxis] = v;
          if (step === 0) return;
          const dx = k === 'x' ? step : 0, dz = k === 'z' ? step : 0;
          for (const pl of list) {
            const [wx, wz] = isLocal
              ? localToWorldXZ(dx, dz, isInd ? THREE.MathUtils.degToRad(Number(pl.rot) || 0) : primaryYaw)
              : [dx, dz];
            pl.x = Number(((Number(pl.x) || 0) + wx).toFixed(2));
            pl.z = Number(((Number(pl.z) || 0) + wz).toFixed(2));
          }
        }
      } else if (k === 'rot') {
        const delta = v - (Number(p.rot) || 0);
        const rad = THREE.MathUtils.degToRad(delta);
        for (const pl of list) {
          pl.rot = Math.round((Number(pl.rot) || 0) + delta);
          if (!isInd && multi) {
            const [nx, nz] = rotateXZ(Number(pl.x) || 0, Number(pl.z) || 0, cx, cz, rad);
            pl.x = Number(nx.toFixed(2));
            pl.z = Number(nz.toFixed(2));
          }
        }
        $('[data-rot-val]').textContent = `${p.rot}°`;
      } else if (k === 'scaleX' || k === 'scaleZ') {
        const nextVal = Math.max(0.1, v);
        const ratio = nextVal / Math.max(0.1, Number(p[k]) || 1);
        for (const pl of list) {
          pl[k] = Number(Math.max(0.1, (Number(pl[k]) || 1) * ratio).toFixed(2));
          if (!isInd && multi) {
            const sxF = k === 'scaleX' ? ratio : 1;
            const szF = k === 'scaleZ' ? ratio : 1;
            if (isLocal) {
              const [olx, olz] = worldToLocalXZ((Number(pl.x) || 0) - cx, (Number(pl.z) || 0) - cz, primaryYaw);
              const [wx, wz] = localToWorldXZ(olx * sxF, olz * szF, primaryYaw);
              pl.x = Number((cx + wx).toFixed(2));
              pl.z = Number((cz + wz).toFixed(2));
            } else {
              pl.x = Number((cx + ((Number(pl.x) || 0) - cx) * sxF).toFixed(2));
              pl.z = Number((cz + ((Number(pl.z) || 0) - cz) * szF).toFixed(2));
            }
          }
        }
      }
      for (const pl of list) syncMesh(pl);
      markDirty();
    };
  });

  const unsubModalXf = transformSettings.subscribe(() => {
    if (!closed) renderTransformInputs();
  });

  $('[data-reset-view]').onclick = () => {
    camera.position.set(0, 2.5, 8.6);
    controls.target.set(0, 2.0, 0);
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
      const curLayout = currentPlane()?.settings?.layout || 'auto';
      $('[data-layout-tag]').textContent = layoutLabel(curLayout, stagedImg);
      $('[data-color-prev]').innerHTML = `<img src="${stagedMapUrl}" alt="Imported parallax map">`;
      const hc = $('[data-height-canvas]');
      hc.style.display = 'block';
      $('[data-height-empty]').style.display = 'none';
      renderLayoutPreview(hc, stagedImg, curLayout);
      $('[data-apply-map]').disabled = false;
      $('[data-apply-all]').disabled = false;
      $('[data-status]').textContent = `Imported ${layoutLabel(curLayout, stagedImg)} — click Apply Map to project the 3D room.`;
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
    markDirty();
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
    markDirty();
    $('[data-status]').textContent = `Applied "${stagedMapName}" to all ${planes.length} planes.`;
  };

  // Save: direct save when editing an existing layer (no dropdown options); Preset vs Individual menu for new layers
  const saveMenu = $('[data-save-menu]');
  const doSave = (mode, { closeAfter = true } = {}) => {
    const baseName = $('[data-name]').value.trim() || 'Parallax Layer';
    const cleanPlanes = planes.map(p => structuredClone(p));
    if (saveMenu) saveMenu.hidden = true;
    onSave?.({ mode, name: baseName, planes: cleanPlanes, replaceId: initialLayer?.id || null });
    dirty = false;
    syncSaveBtn();
    $('[data-status]').textContent = `Saved "${baseName}".`;
    if (closeAfter) close();
  };

  if (isEditingLayer) {
    const editMode = initialLayer.kind === 'preset' ? 'preset' : 'individual';
    saveBtn.onclick = () => doSave(editMode, { closeAfter: false });
  } else {
    saveBtn.onclick = e => {
      e.stopPropagation();
      if (saveMenu) saveMenu.hidden = !saveMenu.hidden;
    };
    backdrop.addEventListener('click', e => {
      if (saveMenu && !saveMenu.hidden && !e.target.closest('[data-save-menu]') && !e.target.closest('[data-save-btn]')) {
        saveMenu.hidden = true;
      }
    });
    $('[data-save-preset]').onclick = () => doSave('preset', { closeAfter: true });
    $('[data-save-individual]').onclick = () => doSave('individual', { closeAfter: true });
  }

  // Unsaved-changes confirmation prompt on Close / Escape
  let confirmEl = null;
  function showUnsavedPrompt() {
    if (confirmEl) return;
    confirmEl = document.createElement('div');
    confirmEl.className = 'pe-confirm-overlay';
    confirmEl.innerHTML = `
      <div class="pe-confirm-card" role="alertdialog" aria-modal="true" aria-label="Unsaved changes">
        <div class="pe-confirm-title">Unsaved Changes</div>
        <div class="pe-confirm-msg">You have unsaved changes in this parallax layer. Do you want to save before closing?</div>
        <div class="pe-confirm-btns">
          <button type="button" class="pe-btn" data-c-cancel>Cancel</button>
          <button type="button" class="pe-btn" data-c-discard style="border-color:rgba(248,113,113,.55);color:#fca5a5">Discard</button>
          <button type="button" class="pe-btn primary" data-c-save>Save &amp; Close</button>
        </div>
      </div>
    `;
    const dismiss = () => { confirmEl?.remove(); confirmEl = null; };
    confirmEl.querySelector('[data-c-cancel]').onclick = dismiss;
    confirmEl.querySelector('[data-c-discard]').onclick = () => { dismiss(); close(); };
    confirmEl.querySelector('[data-c-save]').onclick = () => {
      dismiss();
      const mode = isEditingLayer ? (initialLayer.kind === 'preset' ? 'preset' : 'individual') : (planes.length > 1 ? 'preset' : 'individual');
      doSave(mode, { closeAfter: true });
    };
    backdrop.appendChild(confirmEl);
  }

  function requestClose() {
    if (dirty) {
      showUnsavedPrompt();
      return;
    }
    close();
  }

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

  const onKey = e => {
    if (e.key !== 'Escape') return;
    if (confirmEl) { confirmEl.remove(); confirmEl = null; return; }
    requestClose();
  };
  window.addEventListener('keydown', onKey);

  function close() {
    if (closed) return;
    closed = true;
    unsubModalXf?.();
    peXfWidget?._unsubTransformSettings?.();
    confirmEl?.remove();
    confirmEl = null;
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
  $('[data-close]').onclick = requestClose;

  renderUI();
  syncAllMeshes();
  resize();
}

// ---------- 3D Tab Parallax Section + Live Scene Layer Manager
export function createParallaxSection(THREE, { host, scene = null, camera = null, renderer = null, controls = null, sceneKey }) {
  ensureStyles();
  const group = new THREE.Group();
  group.name = 'ParallaxEditorPlanes';
  group.userData.rta_runtime = true;

  let curScene = null, curCamera = null, curRenderer = null, curControls = null;
  let transformControls = null;
  let selectedLayerId = null;
  const selectedLayerIds = new Set();
  let gizmoMode = 'translate'; // 'translate' | 'rotate' | 'scale'
  let pickBound = false;
  let focusRaf = 0;

  let layers = []; // [{ id, kind: 'preset'|'individual', name, visible, settings, planes: [...], tx, ty, tz, trot, tsx, tsy }]
  let activeSettingsPop = null;
  const sceneMeshes = new Map(); // layerId -> THREE.Group
  const sceneTexCache = new Map();
  const sharedGeo = new THREE.PlaneGeometry(1, 1, 1, 1);

  const parallaxGizmoPivot = new THREE.Object3D();
  parallaxGizmoPivot.name = '_parallaxGizmoPivot';
  parallaxGizmoPivot.userData.rta_runtime = true;
  parallaxGizmoPivot.userData.isParallaxPivot = true;
  let pxDrag = null;

  // Mount Parallax Section panel in 3D tab left sidebar
  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.id = 'parallaxSectionPanel';
  panel.innerHTML = `
    <div class="panel-h">Parallax <small data-px-count></small></div>
    <div class="panel-b">
      <div class="pxs-top-actions">
        <button type="button" class="btn" id="btnOpenParallaxEditor">Parallax Editor…</button>
        <button type="button" class="btn secondary" id="btnAddEmptyParallax" title="Add empty parallax layer (click ✎ to edit and add a map)">+ Empty</button>
      </div>
      <div class="pxs-list" data-px-list></div>
      <div class="pxs-gizmo-bar" data-px-gizmo hidden>
        <button type="button" class="pxs-gbtn active" data-gmode="translate" title="Move in 3D" aria-label="Move">
          <svg viewBox="0 0 24 24"><path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/></svg>
        </button>
        <button type="button" class="pxs-gbtn" data-gmode="rotate" title="Rotate in 3D" aria-label="Rotate">
          <svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>
        </button>
        <button type="button" class="pxs-gbtn" data-gmode="scale" title="Scale in 3D" aria-label="Scale">
          <svg viewBox="0 0 24 24"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
        </button>
        <button type="button" class="pxs-gbtn" data-gact="dup" title="Duplicate layer (independent copy)" aria-label="Duplicate">
          <svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
        </button>
        <button type="button" class="pxs-gbtn" data-gact="dup-inst" title="Duplicate as Instance (linked under main layer)" aria-label="Duplicate as Instance">
          <svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
        </button>
      </div>
      <div class="pxs-xf-slot" data-px-xf-slot hidden></div>
      <div class="pxs-xform" data-px-xform hidden></div>
      <div class="note" data-px-empty style="margin-top:6px">Open Parallax Editor or add an Empty layer to place parallax rooms (Preset or Individual).</div>
    </div>
  `;
  if (host) host.appendChild(panel);

  const listEl = panel.querySelector('[data-px-list]');
  const emptyEl = panel.querySelector('[data-px-empty]');
  const countEl = panel.querySelector('[data-px-count]');
  const gizmoBar = panel.querySelector('[data-px-gizmo]');
  const xfSlot = panel.querySelector('[data-px-xf-slot]');
  const xformEl = panel.querySelector('[data-px-xform]');
  xfSlot.append(createTransformModeWidget({ compact: true }));

  function getActiveLayerIds() {
    const ids = [...selectedLayerIds].filter(id => sceneMeshes.has(id));
    if (!ids.length && selectedLayerId && sceneMeshes.has(selectedLayerId)) ids.push(selectedLayerId);
    return ids;
  }

  function updatePlaneUniformSizes(lg) {
    if (!lg) return;
    const sxMul = Math.max(0.05, lg.scale.x);
    const syMul = Math.max(0.05, lg.scale.y);
    lg.traverse(n => {
      if (n.isMesh && n.material?.uniforms?.uPlaneSize && n.userData.planeSize) {
        n.material.uniforms.uPlaneSize.value.set(n.userData.planeSize[0] * sxMul, n.userData.planeSize[1] * syMul);
      }
    });
  }

  function syncGizmoBar() {
    const hasSel = selectedLayerIds.size > 0 || !!selectedLayerId;
    gizmoBar.hidden = !hasSel;
    xfSlot.hidden = !hasSel;
    gizmoBar.querySelectorAll('[data-gmode]').forEach(b => {
      b.classList.toggle('active', b.dataset.gmode === gizmoMode);
    });
  }

  function syncRowActiveState() {
    listEl.querySelectorAll('.pxs-row').forEach(r => {
      r.classList.toggle('active', selectedLayerIds.has(r.dataset.layerId));
    });
  }

  function updateSelectionHighlight() {
    for (const [id, lg] of sceneMeshes) {
      const sel = selectedLayerIds.has(id) ? 1.0 : 0.0;
      lg.traverse(n => {
        if (n.isMesh && n.material?.uniforms?.uSelected) n.material.uniforms.uSelected.value = sel;
      });
    }
  }

  function syncTransformInspectorValues() {
    if (xformEl.hidden) return;
    const ids = getActiveLayerIds();
    if (ids.length !== 1) return;
    const layer = layers.find(l => l.id === ids[0]);
    if (!layer) return;
    const isLocal = transformSettings.space === 'local';
    if (!isLocal) {
      const xIn = xformEl.querySelector('[data-px-in="x"]');
      const yIn = xformEl.querySelector('[data-px-in="y"]');
      const zIn = xformEl.querySelector('[data-px-in="z"]');
      if (xIn && document.activeElement !== xIn) xIn.value = Number(layer.tx || 0).toFixed(2);
      if (yIn && document.activeElement !== yIn) yIn.value = Number(layer.ty || 0).toFixed(2);
      if (zIn && document.activeElement !== zIn) zIn.value = Number(layer.tz || 0).toFixed(2);
    }
    const rotXIn = xformEl.querySelector('[data-px-in="rotx"]');
    if (rotXIn && document.activeElement !== rotXIn) rotXIn.value = Number(layer.trotx || 0).toFixed(1);
    const rotIn = xformEl.querySelector('[data-px-in="rot"]');
    if (rotIn && document.activeElement !== rotIn) rotIn.value = Number(layer.trot || 0).toFixed(1);
    const rotZIn = xformEl.querySelector('[data-px-in="rotz"]');
    if (rotZIn && document.activeElement !== rotZIn) rotZIn.value = Number(layer.trotz || 0).toFixed(1);
    const sxIn = xformEl.querySelector('[data-px-in="sx"]');
    if (sxIn && document.activeElement !== sxIn) sxIn.value = Number(layer.tsx || 1).toFixed(2);
    const syIn = xformEl.querySelector('[data-px-in="sy"]');
    if (syIn && document.activeElement !== syIn) syIn.value = Number(layer.tsy || 1).toFixed(2);
  }

  function renderTransformInspector() {
    const ids = getActiveLayerIds();
    const selLayers = ids.map(id => layers.find(l => l.id === id)).filter(Boolean);
    if (!selLayers.length) {
      xformEl.hidden = true;
      xformEl.replaceChildren();
      return;
    }
    const primary = layers.find(l => l.id === selectedLayerId) || selLayers[0];
    const primaryLg = sceneMeshes.get(primary.id);
    if (!primaryLg) { xformEl.hidden = true; return; }
    const multi = selLayers.length > 1;
    const isLocal = transformSettings.space === 'local';
    const isInd = transformSettings.pivot === 'individual';
    const useDeltaPos = isLocal || multi;

    xformEl.hidden = false;
    xformEl.innerHTML = `
      <div class="pxs-xform-hdr">
        <span>${multi ? `${selLayers.length} layers` : primary.name}</span>
        <span>${isLocal ? 'Local' : 'World'} · ${isInd ? 'Individual' : 'Whole'}</span>
      </div>
      <div class="pxs-xform-grid3">
        <label class="pxs-xform-field">${isLocal ? 'Local ΔX' : (multi ? 'Move ΔX' : 'X (m)')}<input type="number" step="0.1" data-px-in="x" value="${useDeltaPos ? 0 : Number(primary.tx || 0).toFixed(2)}"></label>
        <label class="pxs-xform-field">${isLocal ? 'Local ΔY' : (multi ? 'Move ΔY' : 'Y (m)')}<input type="number" step="0.1" data-px-in="y" value="${useDeltaPos ? 0 : Number(primary.ty || 0).toFixed(2)}"></label>
        <label class="pxs-xform-field">${isLocal ? 'Local ΔZ' : (multi ? 'Move ΔZ' : 'Z (m)')}<input type="number" step="0.1" data-px-in="z" value="${useDeltaPos ? 0 : Number(primary.tz || 0).toFixed(2)}"></label>
      </div>
      <div class="pxs-xform-grid3">
        <label class="pxs-xform-field">${multi ? 'Rot X Δ (°)' : 'Rot X (°)'}<input type="number" step="5" data-px-in="rotx" value="${multi ? 0 : Number(primary.trotx || 0).toFixed(1)}"></label>
        <label class="pxs-xform-field">${multi ? 'Rot Y Δ (°)' : 'Rot Y (°)'}<input type="number" step="5" data-px-in="rot" value="${multi ? 0 : Number(primary.trot || 0).toFixed(1)}"></label>
        <label class="pxs-xform-field">${multi ? 'Rot Z Δ (°)' : 'Rot Z (°)'}<input type="number" step="5" data-px-in="rotz" value="${multi ? 0 : Number(primary.trotz || 0).toFixed(1)}"></label>
      </div>
      <div class="pxs-xform-grid3" style="grid-template-columns:1fr 1fr">
        <label class="pxs-xform-field">Scale X<input type="number" step="0.1" min="0.05" data-px-in="sx" value="${Number(primary.tsx || 1).toFixed(2)}"></label>
        <label class="pxs-xform-field">Scale Y<input type="number" step="0.1" min="0.05" data-px-in="sy" value="${Number(primary.tsy || 1).toFixed(2)}"></label>
      </div>
    `;

    const xIn = xformEl.querySelector('[data-px-in="x"]');
    const yIn = xformEl.querySelector('[data-px-in="y"]');
    const zIn = xformEl.querySelector('[data-px-in="z"]');
    const rotXIn = xformEl.querySelector('[data-px-in="rotx"]');
    const rotIn = xformEl.querySelector('[data-px-in="rot"]');
    const rotZIn = xformEl.querySelector('[data-px-in="rotz"]');
    const sxIn = xformEl.querySelector('[data-px-in="sx"]');
    const syIn = xformEl.querySelector('[data-px-in="sy"]');

    const selItems = selLayers.map(l => ({ layer: l, lg: sceneMeshes.get(l.id) })).filter(it => !!it.lg);
    const getCentroid = () => {
      const c = new THREE.Vector3();
      for (const it of selItems) c.add(it.lg.position);
      if (selItems.length) c.divideScalar(selItems.length);
      return c;
    };
    const commitAll = () => {
      for (const it of selItems) {
        updatePlaneUniformSizes(it.lg);
        captureLayerTransform(it.layer);
      }
      syncTransformAttachment({ skipInspector: true });
      dbSaveScene(sceneKey(), layers);
    };

    let prevPos = [0, 0, 0];
    const onPosInput = () => {
      const rx = xIn.value.trim(), ry = yIn.value.trim(), rz = zIn.value.trim();
      if ([rx, ry, rz].some(v => !v.length || v === '-' || v === '.' || v === '-.')) return;
      const nx = Number(rx), ny = Number(ry), nz = Number(rz);
      if (![nx, ny, nz].every(Number.isFinite)) return;
      if (!useDeltaPos && selItems.length === 1) {
        const it = selItems[0];
        const base = it.lg.userData.baseCenter || [0, 0, 0];
        it.lg.position.set(base[0] + nx, base[1] + ny, base[2] + nz);
        commitAll();
        return;
      }
      const dx = nx - prevPos[0], dy = ny - prevPos[1], dz = nz - prevPos[2];
      if (dx === 0 && dy === 0 && dz === 0) return;
      prevPos = [nx, ny, nz];
      const stepVec = new THREE.Vector3(dx, dy, dz);
      const pQuat = primaryLg.quaternion.clone();
      for (const it of selItems) {
        if (transformSettings.space === 'local') {
          const q = transformSettings.pivot === 'individual' ? it.lg.quaternion : pQuat;
          it.lg.position.add(stepVec.clone().applyQuaternion(q));
        } else {
          it.lg.position.add(stepVec);
        }
      }
      commitAll();
    };
    xIn.oninput = onPosInput;
    yIn.oninput = onPosInput;
    zIn.oninput = onPosInput;

    const bindRotAxis = (axis, inp, initVal) => {
      if (!inp) return;
      let prevVal = initVal;
      const axisVec = axis === 'x' ? new THREE.Vector3(1, 0, 0) : axis === 'z' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
      inp.oninput = () => {
        const rv = inp.value.trim();
        if (!rv.length || rv === '-' || rv === '.' || rv === '-.') return;
        const nv = Number(rv);
        if (!Number.isFinite(nv)) return;
        const ind = transformSettings.pivot === 'individual';
        const loc = transformSettings.space === 'local';
        if (!multi && !loc && selItems.length === 1) {
          const rx = Number(rotXIn?.value);
          const ry = Number(rotIn?.value);
          const rz = Number(rotZIn?.value);
          if ([rx, ry, rz].every(Number.isFinite)) {
            prevVal = nv;
            selItems[0].lg.quaternion.setFromEuler(new THREE.Euler(
              THREE.MathUtils.degToRad(rx),
              THREE.MathUtils.degToRad(ry),
              THREE.MathUtils.degToRad(rz),
              'YXZ'
            ));
            commitAll();
            return;
          }
        }
        const deltaDeg = nv - prevVal;
        if (deltaDeg === 0) return;
        prevVal = nv;
        const dRad = THREE.MathUtils.degToRad(deltaDeg);
        const dq = new THREE.Quaternion().setFromAxisAngle(axisVec, dRad);
        const c = getCentroid();
        for (const it of selItems) {
          if (ind) {
            if (loc) it.lg.quaternion.multiply(dq).normalize();
            else it.lg.quaternion.premultiply(dq).normalize();
          } else {
            if (selItems.length > 1) {
              it.lg.position.sub(c).applyQuaternion(dq).add(c);
            }
            it.lg.quaternion.premultiply(dq).normalize();
          }
        }
        commitAll();
      };
    };
    bindRotAxis('x', rotXIn, multi ? 0 : Number(primary.trotx || 0));
    bindRotAxis('y', rotIn, multi ? 0 : Number(primary.trot || 0));
    bindRotAxis('z', rotZIn, multi ? 0 : Number(primary.trotz || 0));

    const onScaleInput = (axis, inp) => {
      const raw = inp.value.trim();
      if (!raw.length || raw === '-' || raw === '.') return;
      const nv = Number(raw);
      if (!Number.isFinite(nv) || nv < 0.05) return;
      const curBase = axis === 'x' ? primaryLg.scale.x : primaryLg.scale.y;
      const ratio = nv / Math.max(0.05, curBase);
      if (!Number.isFinite(ratio) || ratio <= 0) return;
      const sv = new THREE.Vector3(axis === 'x' ? ratio : 1, axis === 'y' ? ratio : 1, 1);
      const c = getCentroid();
      const useGroup = transformSettings.pivot === 'group' && selItems.length > 1;
      const loc = transformSettings.space === 'local';
      const pQuat = primaryLg.quaternion.clone();
      const pQuatInv = pQuat.clone().invert();
      for (const it of selItems) {
        if (axis === 'x') it.lg.scale.x = Math.max(0.05, it.lg.scale.x * ratio);
        else it.lg.scale.y = Math.max(0.05, it.lg.scale.y * ratio);
        if (useGroup) {
          const rel = it.lg.position.clone().sub(c);
          if (loc) rel.applyQuaternion(pQuatInv).multiply(sv).applyQuaternion(pQuat);
          else rel.multiply(sv);
          it.lg.position.copy(c).add(rel);
        }
      }
      commitAll();
    };
    sxIn.oninput = () => onScaleInput('x', sxIn);
    syIn.oninput = () => onScaleInput('y', syIn);
  }

  function syncTransformAttachment({ skipInspector = false } = {}) {
    if (!transformControls) {
      updateSelectionHighlight();
      syncGizmoBar();
      syncRowActiveState();
      if (!skipInspector) renderTransformInspector();
      return;
    }
    const ids = getActiveLayerIds().filter(id => {
      const lg = sceneMeshes.get(id);
      return lg && lg.visible && lg.parent === group;
    });
    if (ids.length && group.parent === curScene) {
      if (parallaxGizmoPivot.parent !== curScene) curScene.add(parallaxGizmoPivot);
      const c = new THREE.Vector3();
      for (const id of ids) c.add(sceneMeshes.get(id).position);
      c.divideScalar(ids.length);
      parallaxGizmoPivot.position.copy(c);
      const primaryId = (selectedLayerId && ids.includes(selectedLayerId)) ? selectedLayerId : ids[0];
      const primaryLg = sceneMeshes.get(primaryId);
      const useLocal = transformSettings.space === 'local';
      if (primaryLg && (useLocal || (gizmoMode === 'scale' && ids.length === 1))) {
        parallaxGizmoPivot.quaternion.copy(primaryLg.quaternion);
      } else {
        parallaxGizmoPivot.quaternion.identity();
      }
      parallaxGizmoPivot.scale.set(1, 1, 1);
      parallaxGizmoPivot.updateMatrixWorld(true);
      transformControls.setSpace(useLocal || gizmoMode === 'scale' ? 'local' : 'world');
      transformControls.setMode(gizmoMode);
      transformControls.attach(parallaxGizmoPivot);
      transformControls.getHelper().visible = true;
    } else {
      transformControls.detach();
      transformControls.getHelper().visible = false;
    }
    updateSelectionHighlight();
    syncGizmoBar();
    syncRowActiveState();
    if (!skipInspector) renderTransformInspector();
  }

  function selectLayer(layerId, { mode = null, multi = false, deselect = false } = {}) {
    if (!layerId) {
      selectedLayerIds.clear();
      selectedLayerId = null;
    } else if (deselect) {
      selectedLayerIds.delete(layerId);
      if (selectedLayerId === layerId) {
        selectedLayerId = selectedLayerIds.size ? [...selectedLayerIds][selectedLayerIds.size - 1] : null;
      }
    } else if (multi) {
      if (selectedLayerIds.has(layerId) && selectedLayerIds.size > 1) {
        selectedLayerIds.delete(layerId);
        if (selectedLayerId === layerId) selectedLayerId = [...selectedLayerIds][selectedLayerIds.size - 1];
      } else {
        selectedLayerIds.add(layerId);
        selectedLayerId = layerId;
      }
    } else {
      selectedLayerIds.clear();
      selectedLayerIds.add(layerId);
      selectedLayerId = layerId;
    }
    if (mode) gizmoMode = mode;
    syncTransformAttachment();
  }

  function focusLayer(layerId) {
    const lg = sceneMeshes.get(layerId);
    if (!lg || !curCamera || !curControls) return;
    if (!lg.visible) {
      const layer = layers.find(l => l.id === layerId);
      if (layer) { layer.visible = true; applySettingsLive(layer); dbSaveScene(sceneKey(), layers); }
    }
    selectLayer(layerId, { mode: 'translate' });
    lg.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(lg);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z, 3.0);
    // Position camera directly in front of the parallax window looking into the 3D room
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(lg.getWorldQuaternion(new THREE.Quaternion())).normalize();
    const dist = radius * 1.85;
    const endTarget = center.clone();
    const endPos = center.clone().addScaledVector(front, dist).add(new THREE.Vector3(0, radius * 0.14, 0));

    const startPos = curCamera.position.clone();
    const startTarget = curControls.target.clone();
    if (focusRaf) cancelAnimationFrame(focusRaf);
    const t0 = performance.now(), dur = 420;
    const step = now => {
      const u = Math.min(1, (now - t0) / dur);
      const ease = 1 - Math.pow(1 - u, 3);
      curCamera.position.lerpVectors(startPos, endPos, ease);
      curControls.target.lerpVectors(startTarget, endTarget, ease);
      curControls.update();
      if (u < 1) focusRaf = requestAnimationFrame(step);
      else focusRaf = 0;
    };
    focusRaf = requestAnimationFrame(step);
  }

  function captureLayerTransform(layer) {
    if (!layer) return;
    const lg = sceneMeshes.get(layer.id);
    if (!lg) return;
    const base = lg.userData.baseCenter || [0, 0, 0];
    layer.tx = Number((lg.position.x - base[0]).toFixed(3));
    layer.ty = Number((lg.position.y - base[1]).toFixed(3));
    layer.tz = Number((lg.position.z - base[2]).toFixed(3));
    layer.tquat = [
      Number(lg.quaternion.x.toFixed(6)),
      Number(lg.quaternion.y.toFixed(6)),
      Number(lg.quaternion.z.toFixed(6)),
      Number(lg.quaternion.w.toFixed(6)),
    ];
    const eYXZ = new THREE.Euler().setFromQuaternion(lg.quaternion, 'YXZ');
    layer.trotx = Number(THREE.MathUtils.radToDeg(eYXZ.x).toFixed(1));
    layer.trot = Number(THREE.MathUtils.radToDeg(getQuatYawRad(lg.quaternion)).toFixed(1));
    layer.trotz = Number(THREE.MathUtils.radToDeg(eYXZ.z).toFixed(1));
    layer.tsx = Number(Math.max(0.05, lg.scale.x).toFixed(3));
    layer.tsy = Number(Math.max(0.05, lg.scale.y).toFixed(3));
    layer.tsz = Number(Math.max(0.05, lg.scale.z).toFixed(3));
  }

  function ensureGizmo() {
    if (transformControls || !curScene || !curCamera || !curRenderer?.domElement) return;
    if (parallaxGizmoPivot.parent !== curScene) curScene.add(parallaxGizmoPivot);
    transformControls = new TransformControls(curCamera, curRenderer.domElement);
    transformControls.setSpace(transformSettings.space);
    const helper = transformControls.getHelper();
    helper.name = '_parallaxGizmo';
    helper.userData.rta_runtime = true;
    helper.visible = false;
    curScene.add(helper);

    transformControls.addEventListener('dragging-changed', e => {
      if (curControls) curControls.enabled = !e.value;
      if (e.value) {
        const ids = getActiveLayerIds().filter(id => {
          const lg = sceneMeshes.get(id);
          return lg && lg.visible && lg.parent === group;
        });
        const items = [];
        for (const id of ids) {
          const layer = layers.find(l => l.id === id);
          const lg = sceneMeshes.get(id);
          if (!layer || !lg) continue;
          items.push({
            id,
            layer,
            lg,
            origPos: lg.position.clone(),
            origQuat: lg.quaternion.clone(),
            origScale: lg.scale.clone(),
          });
        }
        if (items.length) {
          pxDrag = {
            mode: gizmoMode,
            dragSpace: transformSettings.space,
            dragPivot: transformSettings.pivot,
            pivotStart: parallaxGizmoPivot.position.clone(),
            startQuat: parallaxGizmoPivot.quaternion.clone(),
            startQuatInv: parallaxGizmoPivot.quaternion.clone().invert(),
            items,
          };
        }
      } else if (pxDrag) {
        for (const it of pxDrag.items) {
          updatePlaneUniformSizes(it.lg);
          captureLayerTransform(it.layer);
        }
        pxDrag = null;
        dbSaveScene(sceneKey(), layers);
        syncTransformAttachment();
      }
    });

    transformControls.addEventListener('objectChange', () => {
      const obj = transformControls.object;
      if (!obj || !pxDrag || !obj.userData?.isParallaxPivot) return;
      const d = pxDrag;

      if (d.mode === 'translate') {
        const delta = obj.position.clone().sub(d.pivotStart);
        const localInd = d.dragSpace === 'local' && d.dragPivot === 'individual' && d.items.length > 1;
        const localDelta = localInd ? delta.clone().applyQuaternion(d.startQuatInv) : null;
        for (const it of d.items) {
          if (localInd) {
            it.lg.position.copy(it.origPos).add(localDelta.clone().applyQuaternion(it.origQuat));
          } else {
            it.lg.position.copy(it.origPos).add(delta);
          }
          captureLayerTransform(it.layer);
        }
      } else if (d.mode === 'rotate') {
        const dqWorld = obj.quaternion.clone().multiply(d.startQuatInv);
        const dqLocal = d.startQuatInv.clone().multiply(obj.quaternion);
        for (const it of d.items) {
          if (d.dragPivot === 'individual') {
            it.lg.position.copy(it.origPos);
            if (d.dragSpace === 'local') {
              it.lg.quaternion.copy(it.origQuat).multiply(dqLocal).normalize();
            } else {
              it.lg.quaternion.copy(dqWorld).multiply(it.origQuat).normalize();
            }
          } else {
            const rel = it.origPos.clone().sub(d.pivotStart).applyQuaternion(dqWorld);
            it.lg.position.copy(d.pivotStart).add(rel);
            it.lg.quaternion.copy(dqWorld).multiply(it.origQuat).normalize();
          }
          captureLayerTransform(it.layer);
        }
      } else if (d.mode === 'scale') {
        const sx = Math.max(0.05, obj.scale.x);
        const sy = Math.max(0.05, obj.scale.y);
        const sz = Math.max(0.05, obj.scale.z);
        const sv = new THREE.Vector3(sx, sy, sz);
        for (const it of d.items) {
          it.lg.scale.set(
            Math.max(0.05, it.origScale.x * sx),
            Math.max(0.05, it.origScale.y * sy),
            Math.max(0.05, it.origScale.z * sz)
          );
          if (d.dragPivot === 'group' && d.items.length > 1) {
            const rel = it.origPos.clone().sub(d.pivotStart);
            if (d.dragSpace === 'local') rel.applyQuaternion(d.startQuatInv).multiply(sv).applyQuaternion(d.startQuat);
            else rel.multiply(sv);
            it.lg.position.copy(d.pivotStart).add(rel);
          } else {
            it.lg.position.copy(it.origPos);
          }
          updatePlaneUniformSizes(it.lg);
          captureLayerTransform(it.layer);
        }
      }
      syncTransformInspectorValues();
    });

    if (!pickBound) {
      pickBound = true;
      let downAt = null;
      curRenderer.domElement.addEventListener('pointerdown', e => {
        if (e.button === 0 && !transformControls?.dragging) downAt = [e.clientX, e.clientY];
      });
      curRenderer.domElement.addEventListener('pointerup', e => {
        if (!downAt || e.button !== 0 || transformControls?.dragging) { downAt = null; return; }
        const [x0, y0] = downAt; downAt = null;
        if (Math.hypot(e.clientX - x0, e.clientY - y0) > 5) return;
        if (!group.children.length || !curCamera) return;
        const r = curRenderer.domElement.getBoundingClientRect();
        const ray = new THREE.Raycaster();
        ray.setFromCamera({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }, curCamera);
        const hits = ray.intersectObject(group, true);
        const hit = hits.find(h => h.object?.visible && h.object?.userData?.parallaxLayerId);
        if (hit) {
          const lid = hit.object.userData.parallaxLayerId;
          if (e.altKey) selectLayer(lid, { deselect: true });
          else selectLayer(lid, { multi: e.shiftKey });
        }
      });
      window.addEventListener('keydown', e => {
        if (e.key === 'Escape' && (selectedLayerId || selectedLayerIds.size) && !document.querySelector('.pe-backdrop')) {
          selectLayer(null);
        }
      });
    }
  }

  function attachScene(ctx) {
    if (!ctx) return;
    if (ctx.isScene || ctx.isObject3D) {
      curScene = ctx;
    } else {
      if (ctx.scene) curScene = ctx.scene;
      if (ctx.camera) curCamera = ctx.camera;
      if (ctx.renderer) curRenderer = ctx.renderer;
      if (ctx.controls) curControls = ctx.controls;
    }
    if (curScene && group.parent !== curScene) curScene.add(group);
    if (curScene && parallaxGizmoPivot.parent !== curScene) curScene.add(parallaxGizmoPivot);
    ensureGizmo();
    syncTransformAttachment();
  }

  attachScene({ scene, camera, renderer, controls });

  transformSettings.subscribe(() => {
    if (!transformControls?.dragging) syncTransformAttachment();
  });

  gizmoBar.querySelectorAll('[data-gmode]').forEach(btn => {
    btn.onclick = () => {
      gizmoMode = btn.dataset.gmode;
      syncTransformAttachment();
    };
  });
  gizmoBar.querySelectorAll('[data-gact]').forEach(btn => {
    btn.onclick = () => {
      if (!selectedLayerId) return;
      duplicateLayer(selectedLayerId, btn.dataset.gact === 'dup-inst');
    };
  });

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
    if (transformControls) {
      transformControls.detach();
      transformControls.getHelper().visible = false;
    }
    for (const grp of sceneMeshes.values()) {
      group.remove(grp);
      grp.traverse(n => { if (n.isMesh) n.material?.dispose?.(); });
    }
    sceneMeshes.clear();

    for (const layer of layers) {
      const lg = new THREE.Group();
      lg.name = 'ParallaxLayer_' + layer.name;
      lg.visible = layer.visible !== false;
      const list = layer.planes || [];
      let cx = 0, cy = 0, cz = 0;
      if (list.length) {
        for (const p of list) {
          cx += Number(p.x) || 0;
          cy += Math.max(0.1, Number(p.scaleZ) || 4) * 0.5;
          cz += Number(p.z) || 0;
        }
        cx /= list.length; cy /= list.length; cz /= list.length;
      }
      lg.userData.baseCenter = [cx, cy, cz];
      lg.userData.parallaxLayerId = layer.id;

      const tsx = Math.max(0.05, Number(layer.tsx) || 1);
      const tsy = Math.max(0.05, Number(layer.tsy) || 1);
      const tsz = Math.max(0.05, Number(layer.tsz) || tsx);
      lg.position.set(cx + (Number(layer.tx) || 0), cy + (Number(layer.ty) || 0), cz + (Number(layer.tz) || 0));
      if (Array.isArray(layer.tquat) && layer.tquat.length === 4) {
        lg.quaternion.set(layer.tquat[0], layer.tquat[1], layer.tquat[2], layer.tquat[3]).normalize();
      } else {
        lg.rotation.set(0, THREE.MathUtils.degToRad(Number(layer.trot) || 0), 0);
      }
      lg.scale.set(tsx, tsy, tsz);

      for (const p of list) {
        const effSettings = layer.kind === 'preset' ? { ...defaultSettings(), ...(layer.settings || {}) } : { ...defaultSettings(), ...(p.settings || {}) };
        const sx = Math.max(0.1, Number(p.scaleX) || 6);
        const sz = Math.max(0.1, Number(p.scaleZ) || 4);
        const tex = await getSceneTex(p.mapUrl);
        const exposureUniform = { get value() { return 1.15 / Math.max(curRenderer?.toneMappingExposure || 1.0, 0.05); } };
        const mat = createParallaxMaterial(THREE, tex, effSettings, false, [sx * tsx, sz * tsy], exposureUniform);
        const mesh = new THREE.Mesh(sharedGeo, mat);
        mesh.visible = p.visible !== false;
        mesh.position.set((Number(p.x) || 0) - cx, sz * 0.5 - cy, (Number(p.z) || 0) - cz);
        mesh.rotation.set(0, THREE.MathUtils.degToRad(Number(p.rot) || 0), 0);
        mesh.scale.set(sx, sz, 1);
        mesh.userData.parallaxLayerId = layer.id;
        mesh.userData.planeSize = [sx, sz];
        lg.add(mesh);
      }
      group.add(lg);
      sceneMeshes.set(layer.id, lg);
    }
    for (const id of [...selectedLayerIds]) {
      if (!sceneMeshes.has(id)) selectedLayerIds.delete(id);
    }
    if (selectedLayerId && !sceneMeshes.has(selectedLayerId)) {
      selectedLayerId = selectedLayerIds.size ? [...selectedLayerIds][selectedLayerIds.size - 1] : null;
    }
    syncTransformAttachment();
  }

  function applySettingsLive(layer) {
    const lg = sceneMeshes.get(layer.id);
    if (!lg) return;
    lg.visible = layer.visible !== false;
    const eff = layer.kind === 'preset' ? layer.settings : (layer.planes?.[0]?.settings || layer.settings);
    const sxMul = Math.max(0.05, lg.scale.x);
    const syMul = Math.max(0.05, lg.scale.y);
    lg.traverse(n => {
      if (n.isMesh && n.material?.uniforms) {
        const ps = n.userData.planeSize ? [n.userData.planeSize[0] * sxMul, n.userData.planeSize[1] * syMul] : null;
        updateParallaxUniforms(n.material, eff, selectedLayerIds.has(layer.id), ps);
      }
    });
    if (selectedLayerIds.has(layer.id)) syncTransformAttachment();
  }

  function openLayerSettings(layer, anchorBtn) {
    closeSettingsPop();
    const pop = document.createElement('div');
    pop.className = 'pxs-settings-pop';
    const rect = anchorBtn.getBoundingClientRect();
    pop.style.left = Math.min(window.innerWidth - 310, Math.max(12, rect.right + 10)) + 'px';
    pop.style.top = Math.min(window.innerHeight - 450, Math.max(12, rect.top - 20)) + 'px';

    const raw = layer.kind === 'preset'
      ? (layer.settings = { ...defaultSettings(), ...(layer.settings || {}) })
      : (layer.planes[0].settings = { ...defaultSettings(), ...(layer.planes[0].settings || {}) });
    const targetSettings = raw;

    const sliders = [
      ['depth', 'Room Depth', 0.2, 3.0, 0.05, v => Number(v).toFixed(2)],
      ['glass', 'Glass Reflection', 0, 100, 1, v => `${Math.round(v)}%`],
      ['brightness', 'Brightness', -1, 1, 0.02, v => Number(v).toFixed(2)],
      ['contrast', 'Contrast', -1, 1, 0.02, v => Number(v).toFixed(2)],
      ['saturation', 'Saturation', 0, 200, 1, v => `${Math.round(v)}%`],
      ['glow', 'Interior / Night Glow', 0, 200, 1, v => `${Math.round(v)}%`],
      ['opacity', 'Opacity', 0, 100, 1, v => `${Math.round(v)}%`],
      ['repeatX', 'Rooms X', 1, 8, 1, v => `${Math.round(v)}×`],
      ['repeatZ', 'Rooms Y', 1, 8, 1, v => `${Math.round(v)}×`],
    ];

    pop.innerHTML = `
      <div class="pxs-settings-hdr">
        <span>${layer.name} · ${layer.kind === 'preset' ? 'Preset (All Planes)' : 'Individual'}</span>
        <button type="button" class="pe-icon-btn" data-close-pop>×</button>
      </div>
      <div class="pe-field">
        <label>Map Layout</label>
        <select data-slayout>
          <option value="auto" ${targetSettings.layout === 'auto' ? 'selected' : ''}>Auto-detect</option>
          <option value="cross4x3" ${targetSettings.layout === 'cross4x3' ? 'selected' : ''}>4×3 Horizontal Cross (OSL)</option>
          <option value="grid3x3" ${targetSettings.layout === 'grid3x3' ? 'selected' : ''}>3×3 wParallax / jiWindowBox</option>
          <option value="cross3x4" ${targetSettings.layout === 'cross3x4' ? 'selected' : ''}>3×4 Vertical Cross</option>
        </select>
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
        layer.settings = structuredClone(targetSettings);
      } else {
        layer.settings = structuredClone(targetSettings);
        if (layer.planes?.[0]) layer.planes[0].settings = structuredClone(targetSettings);
      }
      applySettingsLive(layer);
      // If editing a MAIN layer (not an instance), propagate settings to all its linked instances.
      // If editing an INSTANCE, only that instance changes.
      if (!layer.instanceOf) {
        for (const inst of layers) {
          if (inst.instanceOf !== layer.id) continue;
          inst.settings = structuredClone(targetSettings);
          for (const p of inst.planes || []) p.settings = structuredClone(targetSettings);
          applySettingsLive(inst);
        }
      }
      dbSaveScene(sceneKey(), layers);
    };

    const layoutSel = pop.querySelector('[data-slayout]');
    if (layoutSel) layoutSel.onchange = () => { targetSettings.layout = layoutSel.value; persist(); };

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

  function addEmptyLayer() {
    closeSettingsPop();
    const emptyCount = layers.filter(l => !l.instanceOf).length + 1;
    const plane = defaultPlane(1);
    const created = {
      id: 'pxe_' + Math.random().toString(36).slice(2, 10),
      kind: 'individual',
      name: `Empty Layer ${emptyCount}`,
      visible: true,
      instanceOf: null,
      expanded: true,
      tx: 0, ty: 0, tz: 0, trot: 0, tsx: 1, tsy: 1,
      settings: structuredClone(plane.settings),
      planes: [plane],
    };
    layers.push(created);
    selectedLayerIds.clear();
    selectedLayerIds.add(created.id);
    selectedLayerId = created.id;
    dbSaveScene(sceneKey(), layers);
    renderSidebar();
    rebuild3D().then(() => focusLayer(created.id));
  }

  function duplicateLayer(layerId, asInstance = false) {
    const src = layers.find(l => l.id === layerId);
    if (!src) return;
    closeSettingsPop();
    // Sync latest live 3D transform (including full quaternion rotation) before cloning
    for (const l of layers) captureLayerTransform(l);

    const masterId = asInstance ? (src.instanceOf || src.id) : (src.instanceOf || null);
    const master = masterId ? layers.find(l => l.id === masterId) : null;
    if (master) master.expanded = true;

    const clone = structuredClone(src);
    clone.id = (master ? 'pxinst_' : 'pxdup_') + Math.random().toString(36).slice(2, 10);
    clone.instanceOf = master ? master.id : null;
    clone.expanded = true;

    // Offset along the plane's own rotated right vector so duplicates line up along rotated facades
    const q = new THREE.Quaternion();
    if (Array.isArray(src.tquat) && src.tquat.length === 4) {
      q.set(src.tquat[0], src.tquat[1], src.tquat[2], src.tquat[3]).normalize();
    } else {
      q.setFromEuler(new THREE.Euler(0, THREE.MathUtils.degToRad(Number(src.trot) || 0), 0));
    }
    const baseWidth = Math.max(2, (src.planes?.[0]?.scaleX || 6) * (src.tsx || 1));
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q).multiplyScalar(baseWidth + 0.6);
    clone.tx = Number(((src.tx || 0) + right.x).toFixed(3));
    clone.ty = Number(((src.ty || 0) + right.y).toFixed(3));
    clone.tz = Number(((src.tz || 0) + right.z).toFixed(3));

    if (master) {
      const instNum = layers.filter(l => l.instanceOf === master.id).length + 1;
      clone.name = `${master.name} #${instNum}`;
    } else {
      clone.name = `${src.name} copy`;
    }

    layers.push(clone);
    selectedLayerIds.clear();
    selectedLayerIds.add(clone.id);
    selectedLayerId = clone.id;
    dbSaveScene(sceneKey(), layers);
    renderSidebar();
    rebuild3D();
  }

  // ---------- Drag-and-Drop Reorder, Instance (drop onto), & Un-instance (drag outside)
  let dragLayerId = null;

  function clearDropIndicators() {
    listEl.classList.remove('drop-root-end');
    listEl.querySelectorAll('.pxs-row').forEach(r => {
      r.classList.remove('drop-before', 'drop-after', 'drop-into', 'dragging');
    });
  }

  function moveLayerByDrop(sourceId, targetId, zone) {
    if (!sourceId || sourceId === targetId) return;
    const srcIdx = layers.findIndex(l => l.id === sourceId);
    if (srcIdx < 0) return;
    for (const l of layers) captureLayerTransform(l);

    const src = layers[srcIdx];
    if (zone === 'root-end') {
      layers.splice(srcIdx, 1);
      src.instanceOf = null;
      layers.push(src);
      dbSaveScene(sceneKey(), layers);
      renderSidebar();
      rebuild3D();
      return;
    }

    const target = layers.find(l => l.id === targetId);
    if (!target) return;

    if (zone === 'into') {
      const masterId = target.instanceOf || target.id;
      if (masterId === src.id) return;
      const master = layers.find(l => l.id === masterId);
      if (!master) return;
      // Re-parent any existing child instances of src under master so hierarchy stays clean & acyclic
      for (const l of layers) {
        if (l.instanceOf === src.id) l.instanceOf = master.id;
      }
      src.instanceOf = master.id;
      master.expanded = true;
      // Inherit master's settings (and map/planes if src was empty) while preserving src's own 3D transform
      src.settings = structuredClone(master.settings || defaultSettings());
      const srcHasMap = (src.planes || []).some(p => !!p.mapUrl);
      if (!srcHasMap && master.planes?.length) {
        src.kind = master.kind;
        src.planes = structuredClone(master.planes);
      } else {
        for (const p of src.planes || []) p.settings = structuredClone(src.settings);
      }
      layers.splice(srcIdx, 1);
      // Place right after master's last existing child (or right after master)
      let insertAt = layers.findIndex(l => l.id === master.id) + 1;
      for (let i = layers.length - 1; i >= 0; i--) {
        if (layers[i].instanceOf === master.id) { insertAt = i + 1; break; }
      }
      layers.splice(insertAt, 0, src);
    } else {
      // 'before' or 'after': reorder and match target's hierarchy level (top-level target un-instances!)
      const newParent = target.instanceOf || null;
      if (newParent === src.id) return;
      src.instanceOf = newParent;
      layers.splice(srcIdx, 1);
      const tIdx = layers.findIndex(l => l.id === target.id);
      if (tIdx < 0) { layers.push(src); }
      else { layers.splice(zone === 'before' ? tIdx : tIdx + 1, 0, src); }
    }

    dbSaveScene(sceneKey(), layers);
    renderSidebar();
    rebuild3D();
  }

  listEl.addEventListener('dragover', e => {
    if (!dragLayerId) return;
    if (e.target.closest('.pxs-row')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    listEl.querySelectorAll('.pxs-row').forEach(r => r.classList.remove('drop-before', 'drop-after', 'drop-into'));
    listEl.classList.add('drop-root-end');
  });
  listEl.addEventListener('dragleave', e => {
    if (e.target === listEl) listEl.classList.remove('drop-root-end');
  });
  listEl.addEventListener('drop', e => {
    if (!dragLayerId || e.target.closest('.pxs-row')) return;
    e.preventDefault();
    const id = dragLayerId;
    dragLayerId = null;
    clearDropIndicators();
    moveLayerByDrop(id, null, 'root-end');
  });

  function buildLayerRow(layer, { isChild = false, childCount = 0 } = {}) {
    const row = document.createElement('div');
    row.className = 'pxs-row' + (isChild ? ' is-child' : '') + (selectedLayerIds.has(layer.id) ? ' active' : '');
    row.dataset.layerId = layer.id;
    row.draggable = true;
    row.title = 'Click to select · Shift+click to multi-select · Alt+click to deselect · Double-click to focus · Drag to reorder';

    const hasMap = (layer.planes || []).some(p => !!p.mapUrl);
    let badgeText = layer.kind === 'preset' ? `Preset · ${layer.planes.length}` : (hasMap ? 'Plane' : 'Empty');
    let badgeCls = hasMap ? 'pxs-badge' : 'pxs-badge empty';
    if (isChild) { badgeText = 'Inst'; badgeCls = 'pxs-badge inst'; }

    const twistyHtml = (!isChild && childCount > 0)
      ? `<button type="button" class="pxs-twisty" data-twisty title="${layer.expanded === false ? 'Expand instances' : 'Collapse instances'}">${layer.expanded === false ? '▸' : '▾'}</button>`
      : '';

    row.innerHTML = `
      ${twistyHtml}
      <button type="button" class="pe-icon-btn ${layer.visible !== false ? '' : 'off'}" data-vis title="Show / hide">${layer.visible !== false ? '👁' : '◌'}</button>
      <span class="pxs-name" title="${layer.name} (double-click to focus)">${layer.name}</span>
      <span class="${badgeCls}">${badgeText}</span>
      <button type="button" class="pe-icon-btn" data-gear title="${isChild ? 'Instance settings (affects only this instance)' : (childCount ? 'Main layer settings (updates all instances)' : 'Parallax map settings')}">⚙</button>
      <button type="button" class="pe-icon-btn" data-edit title="Edit in Parallax Editor">✎</button>
      <button type="button" class="pe-icon-btn" data-rm title="Remove layer">×</button>
    `;

    row.addEventListener('dragstart', e => {
      if (e.target.closest('button')) { e.preventDefault(); return; }
      dragLayerId = layer.id;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', layer.id);
      requestAnimationFrame(() => row.classList.add('dragging'));
    });
    row.addEventListener('dragend', () => {
      dragLayerId = null;
      clearDropIndicators();
    });
    row.addEventListener('dragover', e => {
      if (!dragLayerId || dragLayerId === layer.id) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const rect = row.getBoundingClientRect();
      const relY = (e.clientY - rect.top) / Math.max(rect.height, 1);
      const zone = relY < 0.28 ? 'before' : (relY > 0.72 ? 'after' : 'into');
      listEl.classList.remove('drop-root-end');
      listEl.querySelectorAll('.pxs-row').forEach(r => {
        if (r !== row) r.classList.remove('drop-before', 'drop-after', 'drop-into');
      });
      row.classList.toggle('drop-before', zone === 'before');
      row.classList.toggle('drop-after', zone === 'after');
      row.classList.toggle('drop-into', zone === 'into');
      row.dataset.dropZone = zone;
    });
    row.addEventListener('dragleave', e => {
      if (!row.contains(e.relatedTarget)) {
        row.classList.remove('drop-before', 'drop-after', 'drop-into');
        delete row.dataset.dropZone;
      }
    });
    row.addEventListener('drop', e => {
      e.preventDefault();
      e.stopPropagation();
      const id = dragLayerId;
      const zone = row.dataset.dropZone || 'after';
      dragLayerId = null;
      clearDropIndicators();
      if (id && id !== layer.id) moveLayerByDrop(id, layer.id, zone);
    });

    const twisty = row.querySelector('[data-twisty]');
    if (twisty) {
      twisty.onclick = e => {
        e.stopPropagation();
        layer.expanded = layer.expanded === false;
        dbSaveScene(sceneKey(), layers);
        renderSidebar();
      };
    }

    row.onclick = e => {
      if (e.target.closest('button')) return;
      if (e.altKey) {
        selectLayer(layer.id, { deselect: true });
      } else if (e.shiftKey) {
        selectLayer(layer.id, { multi: true });
      } else {
        selectLayer(layer.id === selectedLayerId && selectedLayerIds.size <= 1 ? null : layer.id);
      }
    };
    row.ondblclick = e => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      focusLayer(layer.id);
    };
    row.querySelector('[data-vis]').onclick = e => {
      e.stopPropagation();
      layer.visible = layer.visible === false;
      applySettingsLive(layer);
      dbSaveScene(sceneKey(), layers);
      renderSidebar();
    };
    row.querySelector('[data-gear]').onclick = e => {
      e.stopPropagation();
      openLayerSettings(layer, e.currentTarget);
    };
    row.querySelector('[data-edit]').onclick = e => {
      e.stopPropagation();
      closeSettingsPop();
      openParallaxEditor(THREE, { initialLayer: layer, onSave: handleSave });
    };
    row.querySelector('[data-rm]').onclick = e => {
      e.stopPropagation();
      closeSettingsPop();
      selectedLayerIds.delete(layer.id);
      if (selectedLayerId === layer.id) {
        selectedLayerId = selectedLayerIds.size ? [...selectedLayerIds][selectedLayerIds.size - 1] : null;
      }
      // If removing a main layer that has instances, detach its instances so they remain usable at top level
      for (const l of layers) {
        if (l.instanceOf === layer.id) l.instanceOf = null;
      }
      const idx = layers.findIndex(l => l.id === layer.id);
      if (idx >= 0) layers.splice(idx, 1);
      dbSaveScene(sceneKey(), layers);
      renderSidebar();
      rebuild3D();
    };
    return row;
  }

  function renderSidebar() {
    countEl.textContent = layers.length ? `${layers.length}` : '';
    emptyEl.hidden = layers.length > 0;
    syncGizmoBar();
    listEl.innerHTML = '';

    const byId = new Map(layers.map(l => [l.id, l]));
    const roots = layers.filter(l => !l.instanceOf || !byId.has(l.instanceOf));

    roots.forEach(root => {
      const children = layers.filter(l => l.instanceOf === root.id);
      const wrap = document.createElement('div');
      wrap.className = 'pxs-tree-node';
      wrap.appendChild(buildLayerRow(root, { isChild: false, childCount: children.length }));
      if (children.length && root.expanded !== false) {
        const sub = document.createElement('div');
        sub.className = 'pxs-children';
        children.forEach(ch => sub.appendChild(buildLayerRow(ch, { isChild: true, childCount: 0 })));
        wrap.appendChild(sub);
      }
      listEl.appendChild(wrap);
    });
  }

  function handleSave({ mode, name, planes, replaceId }) {
    for (const l of layers) captureLayerTransform(l);
    let old = null, replaceIdx = -1;
    if (replaceId) {
      replaceIdx = layers.findIndex(l => l.id === replaceId);
      if (replaceIdx >= 0) old = layers[replaceIdx];
    }
    const baseTx = old
      ? {
          tx: old.tx || 0, ty: old.ty || 0, tz: old.tz || 0,
          trot: old.trot || 0,
          tquat: Array.isArray(old.tquat) ? [...old.tquat] : null,
          tsx: old.tsx || 1, tsy: old.tsy || 1, tsz: old.tsz || old.tsx || 1,
        }
      : { tx: 0, ty: 0, tz: 0, trot: 0, tquat: null, tsx: 1, tsy: 1, tsz: 1 };

    const keepId = old ? old.id : null;
    const keepParent = old ? (old.instanceOf || null) : null;
    const keepExpanded = old ? (old.expanded !== false) : true;
    if (replaceIdx >= 0) layers.splice(replaceIdx, 1);

    let savedPrimary = null;
    if (mode === 'preset') {
      const shared = structuredClone(planes[0]?.settings || defaultSettings());
      savedPrimary = {
        id: keepId || ('pxp_' + Math.random().toString(36).slice(2, 10)),
        kind: 'preset',
        name,
        visible: old ? old.visible !== false : true,
        instanceOf: keepParent,
        expanded: keepExpanded,
        ...baseTx,
        settings: shared,
        planes: planes.map(p => ({ ...p, settings: structuredClone(shared) })),
      };
      if (replaceIdx >= 0) layers.splice(replaceIdx, 0, savedPrimary);
      else layers.push(savedPrimary);
    } else {
      planes.forEach((p, idx) => {
        const label = planes.length === 1 ? name : `${name} · ${p.name || ('Plane ' + (idx + 1))}`;
        const entry = {
          id: (idx === 0 && keepId) ? keepId : ('pxi_' + Math.random().toString(36).slice(2, 10)),
          kind: 'individual',
          name: label,
          visible: p.visible !== false,
          instanceOf: idx === 0 ? keepParent : null,
          expanded: idx === 0 ? keepExpanded : true,
          ...baseTx,
          settings: structuredClone(p.settings || defaultSettings()),
          planes: [structuredClone(p)],
        };
        if (idx === 0) savedPrimary = entry;
        if (idx === 0 && replaceIdx >= 0) layers.splice(replaceIdx, 0, entry);
        else layers.push(entry);
      });
    }

    // If a main layer was edited in Parallax Editor, sync its updated planes/map/settings to all child instances
    if (savedPrimary && !savedPrimary.instanceOf) {
      for (const inst of layers) {
        if (inst.instanceOf !== savedPrimary.id) continue;
        inst.kind = savedPrimary.kind;
        inst.settings = structuredClone(savedPrimary.settings);
        inst.planes = structuredClone(savedPrimary.planes);
      }
    }

    dbSaveScene(sceneKey(), layers);
    renderSidebar();
    rebuild3D();
  }

  panel.querySelector('#btnOpenParallaxEditor').onclick = () => {
    closeSettingsPop();
    openParallaxEditor(THREE, { onSave: handleSave });
  };
  panel.querySelector('#btnAddEmptyParallax').onclick = addEmptyLayer;

  async function reload() {
    closeSettingsPop();
    selectedLayerIds.clear();
    selectedLayerId = null;
    layers = await dbLoadScene(sceneKey());
    renderSidebar();
    await rebuild3D();
  }

  reload();
  const api = {
    group,
    attachScene,
    reload,
    selectLayer,
    focusLayer,
    addEmptyLayer,
    duplicateLayer,
    isDragging: () => !!transformControls?.dragging,
    getSelectedIds: () => [...selectedLayerIds],
    getLayers: () => layers,
    getGizmoPivot: () => parallaxGizmoPivot,
    getTransformControls: () => transformControls,
    openEditor: () => openParallaxEditor(THREE, { onSave: handleSave }),
  };
  window.rtaParallaxAPI = api;
  return api;
}
