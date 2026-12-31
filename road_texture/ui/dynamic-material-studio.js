// Dynamic Creation Material Node Studio (Pop-up Node Graph inside the Dynamic Creation tab)
// Converts any 3D object's N materials & textures into 1 Modular Texture Node -> N UV Nodes -> 1 Master Material Node.
// Double-clicking any UV Node opens its internal RGB -> 6 PBR Maps extraction node sub-graph.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from './gltf-loader.js';
import {
  ATTRIBUTE_CHANNELS,
  ATTRIBUTE_CHANNEL_MAP,
  BLEND_MODES,
  bakeModularAtlas,
  compositeCustomMapsOntoAtlas,
  remapObjectUVsToAtlas,
  createDynamicModularMaterial,
  updateDynamicMaterialLut,
  applySingleMaterialToRoot,
  renderRgbExtractionPreviews,
  createSampleArchitecturalObject,
} from './dynamic-material-engine.js';

const CSS_ID = 'rta-dynamic-material-studio-css';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function injectStyles() {
  if (document.getElementById(CSS_ID)) return;
  const st = document.createElement('style');
  st.id = CSS_ID;
  st.textContent = `
    #dynamicMaterialStudio{position:fixed;inset:20px;z-index:260;background:#111720;color:#e5edf5;border:1px solid #35506b;border-radius:12px;box-shadow:0 24px 80px rgba(0,0,0,.78);display:flex;flex-direction:column;overflow:hidden;font-family:Inter,system-ui,-apple-system,sans-serif;font-size:12px}
    #dynamicMaterialStudio[hidden]{display:none!important}
    .dms-hdr{display:flex;align-items:center;gap:10px;padding:10px 14px;background:linear-gradient(180deg,#192330,#131b25);border-bottom:1px solid #283b4f;flex-shrink:0;flex-wrap:wrap}
    .dms-title{display:flex;align-items:center;gap:8px;font-weight:700;font-size:13.5px;color:#fff}
    .dms-badge{font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(56,189,248,.16);color:#7dd3fc;border:1px solid rgba(56,189,248,.35)}
    .dms-stats{font-size:11px;color:#9bb2c9;background:#0c1219;border:1px solid #24364a;border-radius:6px;padding:4px 9px}
    .dms-hdr-right{margin-left:auto;display:flex;align-items:center;gap:7px;flex-wrap:wrap}
    .dms-btn{cursor:pointer;background:#1f3042;color:#e5edf5;border:1px solid #3c5875;border-radius:6px;padding:5px 10px;font-size:11.5px;font-weight:600;display:inline-flex;align-items:center;gap:5px;transition:background .15s,border-color .15s}
    .dms-btn:hover{background:#294159;border-color:#5b82ab}
    .dms-btn.primary{background:linear-gradient(180deg,#2563eb,#1d4ed8);border-color:#60a5fa;color:#fff}
    .dms-btn.primary:hover{background:linear-gradient(180deg,#3b82f6,#2563eb)}
    .dms-btn.apply{background:linear-gradient(180deg,#059669,#047857);border-color:#34d399;color:#fff}
    .dms-btn.apply:hover{background:linear-gradient(180deg,#10b981,#059669)}
    .dms-btn.danger{background:#451a1a;border-color:#991b1b;color:#fecaca}
    .dms-sel{background:#0e151e;color:#e5edf5;border:1px solid #334a62;border-radius:6px;padding:4px 8px;font-size:11.5px}

    .dms-crumb{display:flex;align-items:center;gap:8px;padding:6px 14px;background:#0d131b;border-bottom:1px solid #223244;font-size:11.5px;color:#8fa6bd;flex-shrink:0}
    .dms-crumb button{background:none;border:none;color:#7dd3fc;cursor:pointer;font:inherit;font-weight:600;padding:2px 6px;border-radius:4px}
    .dms-crumb button:hover{background:rgba(125,211,252,.12)}
    .dms-crumb-active{color:#fff;font-weight:700}

    .dms-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 390px;overflow:hidden}
    .dms-graph-wrap{position:relative;overflow:auto;background-color:#0b1017;background-image:radial-gradient(rgba(120,155,190,.16) 1px,transparent 1px);background-size:20px 20px}
    .dms-graph-stage{position:relative;min-width:1080px;min-height:680px;padding:24px}
    .dms-wires{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;z-index:1}

    .dms-node{position:absolute;z-index:2;background:#16202c;border:1px solid #344b63;border-radius:9px;box-shadow:0 10px 30px rgba(0,0,0,.45);display:flex;flex-direction:column;user-select:none;transition:border-color .15s,box-shadow .15s}
    .dms-node:hover{border-color:#5a85b0}
    .dms-node.selected{border-color:#38bdf8;box-shadow:0 0 0 2px rgba(56,189,248,.32),0 12px 32px rgba(0,0,0,.55)}
    .dms-node-hdr{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:7px 10px;border-radius:8px 8px 0 0;font-weight:700;font-size:11.5px;cursor:grab;border-bottom:1px solid rgba(255,255,255,.08)}
    .dms-node-hdr.tex{background:linear-gradient(90deg,#1d4ed8,#1e3a8a);color:#fff}
    .dms-node-hdr.uv{background:linear-gradient(90deg,#0f766e,#115e59);color:#ecfeff}
    .dms-node-hdr.mat{background:linear-gradient(90deg,#7c3aed,#5b21b6);color:#f5f3ff}
    .dms-node-hdr.ext{background:linear-gradient(90deg,#b45309,#92400e);color:#fffbeb}
    .dms-node-body{padding:9px 10px;display:flex;flex-direction:column;gap:7px}

    .dms-port{width:11px;height:11px;border-radius:50%;border:2px solid #0b1017;position:absolute;top:50%;transform:translateY(-50%);z-index:4}
    .dms-port.in{left:-6px;background:#38bdf8}
    .dms-port.out{right:-6px;background:#f59e0b}
    .dms-port.out.tex{background:#34d399;width:13px;height:13px;right:-7px;box-shadow:0 0 0 3px rgba(52,211,153,.28)}

    .dms-tex-thumb{width:100%;aspect-ratio:1/1;border-radius:6px;border:1px solid #2b4158;background:#0a0f15;object-fit:contain;display:block}
    .dms-uv-top{display:flex;gap:8px;align-items:center}
    .dms-uv-thumb{width:46px;height:46px;border-radius:5px;border:1px solid #35506b;object-fit:cover;flex-shrink:0;background:#0a0f15}
    .dms-uv-name{width:100%;background:#0e151e;color:#fff;border:1px solid #30475f;border-radius:5px;padding:4px 7px;font-size:11.5px;font-weight:600;box-sizing:border-box}
    .dms-uv-meta{font-size:10px;color:#8fa6bd;margin-top:2px;display:flex;justify-content:space-between;gap:6px}

    .dms-attr-hdr{display:flex;align-items:center;justify-content:space-between;padding-top:4px;border-top:1px solid #24364a;font-size:10.5px;color:#9eb5cc;font-weight:600}
    .dms-plus-wrap{position:relative}
    .dms-plus-btn{cursor:pointer;width:22px;height:22px;border-radius:5px;background:#1e3a52;border:1px solid #3b82f6;color:#93c5fd;font-weight:800;font-size:14px;line-height:1;display:inline-flex;align-items:center;justify-content:center}
    .dms-plus-btn:hover{background:#2563eb;color:#fff}
    .dms-plus-menu{position:absolute;right:0;top:25px;z-index:30;min-width:165px;background:#0f1722;border:1px solid #446588;border-radius:7px;box-shadow:0 12px 30px rgba(0,0,0,.65);padding:4px;display:flex;flex-direction:column;gap:2px}
    .dms-plus-menu button{text-align:left;background:transparent;border:none;color:#dce8f5;padding:5px 8px;border-radius:5px;cursor:pointer;font-size:11px;display:flex;justify-content:space-between;align-items:center}
    .dms-plus-menu button:hover{background:#1f3b58;color:#fff}
    .dms-plus-menu button:disabled{opacity:.4;cursor:default}

    .dms-attr-row{background:#0e151e;border:1px solid #243649;border-radius:6px;padding:6px 7px;display:flex;flex-direction:column;gap:5px}
    .dms-attr-row-top{display:flex;align-items:center;justify-content:space-between;gap:5px}
    .dms-attr-tag{font-size:10.5px;font-weight:700;color:#7dd3fc}
    .dms-attr-grid{display:grid;grid-template-columns:1fr auto;gap:5px;align-items:center}
    .dms-mini-sel{background:#15202e;color:#e5edf5;border:1px solid #2e455d;border-radius:4px;padding:2px 5px;font-size:10.5px}
    .dms-mini-btn{cursor:pointer;background:#1b2c3d;color:#cfe2f5;border:1px solid #334e69;border-radius:4px;padding:2px 6px;font-size:10px}
    .dms-mini-btn:hover{background:#29415a}
    .dms-range-row{display:flex;align-items:center;gap:6px;font-size:10.5px;color:#9bb2c9}
    .dms-range-row input[type=range]{flex:1;accent-color:#38bdf8;min-width:0}

    .dms-right{display:flex;flex-direction:column;border-left:1px solid #26394d;background:#0e141c;min-height:0;overflow:hidden}
    .dms-vp-wrap{position:relative;flex:1.15;min-height:240px;background:#1a222d;border-bottom:1px solid #26394d;overflow:hidden}
    .dms-vp-wrap canvas{width:100%!important;height:100%!important;display:block}
    .dms-vp-hud{position:absolute;left:10px;top:10px;display:flex;gap:6px;align-items:center;z-index:5}
    .dms-vp-pill{background:rgba(12,18,27,.84);border:1px solid rgba(90,130,170,.35);border-radius:6px;padding:3px 8px;font-size:10.5px;color:#cbd5e1;backdrop-filter:blur(6px)}
    .dms-atlas-box{flex:0.85;min-height:190px;display:flex;flex-direction:column;padding:10px;gap:7px;overflow:auto}
    .dms-atlas-hdr{display:flex;align-items:center;justify-content:space-between;font-weight:700;font-size:11.5px;color:#dbe7f3}
    .dms-atlas-canvas{width:100%;max-height:270px;aspect-ratio:1/1;object-fit:contain;border-radius:7px;border:1px solid #2b4158;background:#090d13;margin:0 auto;display:block}
    .dms-ext-thumb{width:100%;height:86px;object-fit:cover;border-radius:5px;border:1px solid #2c4157;background:#090d13}
    .dms-hint{font-size:10.5px;color:#7f96ad;font-style:italic}
  `;
  document.head.append(st);
}

let activeStudio = null;

async function loadTargetObjectRoot(target) {
  // 1) Try live 3D scene root first (instant, works for imported scenes, road objects, or procedural objects)
  if (target?.objectId && window.getSceneObjectLiveRoot) {
    const live = window.getSceneObjectLiveRoot(target.objectId, target.layerId);
    if (live) return live.clone(true);
  }
  // 2) Try fetching object GLB from backend
  if (target?.objectId) {
    try {
      const gltf = await new GLTFLoader().loadAsync(`/api/objects/${encodeURIComponent(target.objectId)}/materials/model?revision=${Date.now()}`);
      if (gltf?.scene) return gltf.scene;
    } catch { /* fallback below */ }
  }
  // 3) Explicit provided root or rich sample architectural storefront
  if (target?.root) return target.root.clone(true);
  return createSampleArchitecturalObject(THREE);
}

export async function openDynamicMaterialStudio(target = {}, { onApplied = () => {} } = {}) {
  injectStyles();
  if (activeStudio) activeStudio.close();

  // Redirect into the Dynamic Creation tab as requested
  const createTabBtn = document.querySelector('button[data-tab="create"]');
  if (createTabBtn && createTabBtn.getAttribute('aria-selected') !== 'true') {
    createTabBtn.click();
  }

  const host = document.createElement('section');
  host.id = 'dynamicMaterialStudio';
  host.setAttribute('role', 'dialog');
  host.setAttribute('aria-label', 'Dynamic Creation Material Node Studio');
  host.innerHTML = `
    <header class="dms-hdr">
      <div class="dms-title">
        <span>🧩 Dynamic Creation Material Nodes</span>
        <span class="dms-badge" data-obj-badge>Loading…</span>
      </div>
      <span class="dms-stats" data-stats>Preparing modular texture…</span>
      <div class="dms-hdr-right">
        <label style="display:flex;align-items:center;gap:5px;font-size:11px;color:#9bb2c9">Atlas
          <select class="dms-sel" data-res-sel>
            <option value="1024">1024 × 1024</option>
            <option value="2048" selected>2048 × 2048</option>
            <option value="4096">4096 × 4096</option>
          </select>
        </label>
        <button type="button" class="dms-btn" data-rebake>↻ Re-bake Atlas</button>
        <button type="button" class="dms-btn apply" data-apply>✓ Apply Changes to 3D Scene</button>
        <button type="button" class="dms-btn" data-close title="Close">✕</button>
      </div>
    </header>
    <div class="dms-crumb" data-crumb></div>
    <div class="dms-body">
      <div class="dms-graph-wrap" data-graph-wrap>
        <div class="dms-graph-stage" data-graph-stage>
          <svg class="dms-wires" data-wires></svg>
        </div>
      </div>
      <aside class="dms-right">
        <div class="dms-vp-wrap" data-vp-wrap>
          <div class="dms-vp-hud">
            <span class="dms-vp-pill">Live 3D · 1 Material · 1 Texture</span>
            <select class="dms-sel" data-preview-mode style="padding:2px 6px;font-size:10.5px">
              <option value="0">Lit PBR (All 7 Maps)</option>
              <option value="1">Base Color</option>
              <option value="2">Extracted Normal</option>
              <option value="3">Extracted Roughness</option>
              <option value="4">Extracted Specular</option>
              <option value="5">Extracted AO</option>
              <option value="6">Extracted Alpha</option>
              <option value="7">Extracted Metalness</option>
              <option value="8">UV Atlas Layout</option>
            </select>
          </div>
        </div>
        <div class="dms-atlas-box">
          <div class="dms-atlas-hdr">
            <span>Baked Modular Atlas + UV Layout</span>
            <label style="font-size:10.5px;color:#9bb2c9;display:flex;align-items:center;gap:4px;cursor:pointer">
              <input type="checkbox" data-uv-overlay checked> Show UV tiles
            </label>
          </div>
          <canvas class="dms-atlas-canvas" data-atlas-preview width="512" height="512"></canvas>
          <div class="dms-hint" data-status>Double-click any UV Node to open its RGB → 6 Maps extraction sub-graph.</div>
        </div>
      </aside>
    </div>
  `;
  document.body.append(host);

  const $ = sel => host.querySelector(sel);
  const objName = target.name || target.object?.name || 'Modular_Storefront_Building';
  $('[data-obj-badge]').textContent = objName;

  // Existing saved dynamic creation config (if reopening an already-converted Dynamic Creation Object)
  const existingDyn = target.dynamicConfig || target.object?.properties?.dynamic_creation || null;
  let resolution = existingDyn?.resolution || 2048;
  $('[data-res-sel]').value = String(resolution);

  // Studio state
  let closed = false;
  let viewMode = 'root'; // 'root' | 'sub'
  let subUvNodeId = null;
  let selectedUvNodeId = null;
  let openPlusMenuNodeId = null;
  let sourceRootOriginal = null;
  let workingRoot = null;
  let baked = null;
  let masterMat = null;
  let nodePositions = new Map(); // id -> {x, y}
  let subPositions = new Map();

  // ---- Live 3D Preview Viewport ----
  const vpWrap = $('[data-vp-wrap]');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x28323e);
  const camera = new THREE.PerspectiveCamera(42, 1.3, 0.05, 500);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  vpWrap.prepend(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;

  scene.add(new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.85));
  const keyLight = new THREE.DirectionalLight(0xfff6e5, 2.2);
  keyLight.position.set(8, 12, 9);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.75);
  rimLight.position.set(-7, 5, -8);
  scene.add(rimLight);
  const grid = new THREE.GridHelper(16, 16, 0x475569, 0x334155);
  scene.add(grid);

  let previewGroup = new THREE.Group();
  scene.add(previewGroup);

  let rafId = 0;
  let idleFrames = 0;
  const requestRender = (frames = 20) => {
    if (closed) return;
    idleFrames = Math.max(idleFrames, frames);
    if (!rafId) rafId = requestAnimationFrame(tick);
  };
  const tick = () => {
    rafId = 0;
    if (closed) return;
    const moved = controls.update();
    renderer.render(scene, camera);
    if (moved || idleFrames > 1) {
      idleFrames = Math.max(0, idleFrames - 1);
      rafId = requestAnimationFrame(tick);
    }
  };
  controls.addEventListener('change', () => requestRender(12));

  const resizeVp = () => {
    const w = Math.max(120, vpWrap.clientWidth || 360);
    const h = Math.max(120, vpWrap.clientHeight || 260);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    requestRender(4);
  };
  const ro = new ResizeObserver(resizeVp);
  ro.observe(vpWrap);

  function framePreview(obj) {
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 1);
    grid.position.y = box.min.y - 0.01;
    controls.target.copy(center);
    camera.position.set(center.x + maxDim * 1.15, center.y + maxDim * 0.72, center.z + maxDim * 1.35);
    controls.update();
    requestRender(6);
  }

  function updateStatsPill() {
    if (!baked) return;
    const nUv = baked.uvNodes.length;
    const savedTex = Math.max(0, baked.originalMaterialCount * 4 - 1);
    const totalAttrs = baked.uvNodes.reduce((s, n) => s + (n.attributes?.length || 0), 0);
    $('[data-stats]').textContent = `1 Material · 1 Modular Texture (${baked.resolution}px) · ${nUv} UV Nodes · ${totalAttrs} Attrs · −${savedTex} textures`;
  }

  function drawAtlasPreview() {
    if (!baked) return;
    const cvs = $('[data-atlas-preview]');
    const ctx = cvs.getContext('2d');
    const W = cvs.width, H = cvs.height;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(baked.canvas, 0, 0, W, H);

    if ($('[data-uv-overlay]').checked) {
      const palette = ['#38bdf8', '#34d399', '#f59e0b', '#f472b6', '#a78bfa', '#fb7185', '#22d3ee', '#facc15'];
      // Draw actual remapped UV wireframe edges lightly
      if (workingRoot) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        let edgeBudget = 6000;
        workingRoot.traverse(n => {
          if (!n.isMesh || edgeBudget <= 0) return;
          const uv = n.geometry?.getAttribute('uv');
          if (!uv) return;
          for (let i = 0; i + 2 < uv.count && edgeBudget > 0; i += 3) {
            const x0 = uv.getX(i) * W, y0 = (1 - uv.getY(i)) * H;
            const x1 = uv.getX(i + 1) * W, y1 = (1 - uv.getY(i + 1)) * H;
            const x2 = uv.getX(i + 2) * W, y2 = (1 - uv.getY(i + 2)) * H;
            ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x0, y0);
            edgeBudget--;
          }
        });
        ctx.stroke();
        ctx.restore();
      }
      // Draw UV Node tile borders + names
      baked.uvNodes.forEach((node, idx) => {
        const col = palette[idx % palette.length];
        const rx = (node.rect.px / baked.resolution) * W;
        const ry = (node.rect.py / baked.resolution) * H;
        const rw = (node.rect.pw / baked.resolution) * W;
        const rh = (node.rect.ph / baked.resolution) * H;
        const isSel = node.id === selectedUvNodeId;
        ctx.strokeStyle = isSel ? '#ffffff' : col;
        ctx.lineWidth = isSel ? 2.5 : 1.5;
        ctx.strokeRect(rx + 1, ry + 1, Math.max(2, rw - 2), Math.max(2, rh - 2));
        ctx.fillStyle = 'rgba(10,16,24,0.75)';
        ctx.fillRect(rx + 3, ry + 3, Math.min(rw - 6, 130), 16);
        ctx.fillStyle = isSel ? '#7dd3fc' : '#fff';
        ctx.font = 'bold 10px Inter, system-ui, sans-serif';
        ctx.fillText(node.name.slice(0, 18), rx + 6, ry + 14);
      });
    }
  }

  async function syncShaderAndPreviews() {
    if (!baked || !masterMat) return;
    await compositeCustomMapsOntoAtlas(baked.baseCanvas, baked.canvas, baked.atlasTexture, baked.uvNodes);
    updateDynamicMaterialLut(THREE, masterMat, baked.uvNodes);
    updateStatsPill();
    drawAtlasPreview();
    requestRender(4);
    // Update modular texture node thumbnail if visible (scaled down to 256px to avoid 2048px PNG stall)
    const modThumb = host.querySelector('[data-mod-tex-thumb]');
    if (modThumb) {
      const tc = document.createElement('canvas');
      tc.width = 256; tc.height = 256;
      tc.getContext('2d').drawImage(baked.canvas, 0, 0, 256, 256);
      modThumb.src = tc.toDataURL('image/jpeg', 0.82);
    }
  }

  async function rebuildBake(res) {
    resolution = Number(res) || 2048;
    $('[data-status]').textContent = `Baking ${resolution}×${resolution} modular atlas & unwrapping UVs…`;
    if (masterMat) {
      masterMat.userData?.__rtaDynamicLut?.dispose?.();
      masterMat.dispose();
      masterMat = null;
    }
    if (baked?.atlasTexture) baked.atlasTexture.dispose();

    workingRoot = sourceRootOriginal.clone(true);
    baked = bakeModularAtlas(THREE, workingRoot, { resolution });

    // Restore saved UV Node names, extraction params, and attributes if reopening
    if (existingDyn?.uvNodes?.length) {
      for (let i = 0; i < baked.uvNodes.length; i++) {
        const prev = existingDyn.uvNodes[i];
        if (!prev) continue;
        if (prev.name) baked.uvNodes[i].name = prev.name;
        if (prev.tileScale != null) baked.uvNodes[i].tileScale = Number(prev.tileScale);
        if (prev.tileScaleX != null) baked.uvNodes[i].tileScaleX = Number(prev.tileScaleX);
        if (prev.tileScaleY != null) baked.uvNodes[i].tileScaleY = Number(prev.tileScaleY);
        if (prev.extraction) baked.uvNodes[i].extraction = { ...baked.uvNodes[i].extraction, ...prev.extraction };
        if (Array.isArray(prev.attributes)) baked.uvNodes[i].attributes = prev.attributes.map(a => ({ ...a }));
      }
    }

    remapObjectUVsToAtlas(THREE, workingRoot, baked.uvNodes, baked.meshEntries);
    masterMat = createDynamicModularMaterial(THREE, baked.atlasTexture, baked.uvNodes, { resolution });
    applySingleMaterialToRoot(workingRoot, masterMat);

    previewGroup.clear();
    previewGroup.add(workingRoot);
    framePreview(workingRoot);

    await compositeCustomMapsOntoAtlas(baked.baseCanvas, baked.canvas, baked.atlasTexture, baked.uvNodes);
    updateDynamicMaterialLut(THREE, masterMat, baked.uvNodes);
    requestRender(6);

    // Initialize default clean 3-column node positions
    nodePositions.clear();
    nodePositions.set('modular_tex', { x: 26, y: 80 });
    const uvSpacing = 178;
    baked.uvNodes.forEach((n, idx) => {
      nodePositions.set(n.id, { x: 350, y: 24 + idx * uvSpacing });
    });
    const midY = Math.max(80, 24 + ((baked.uvNodes.length - 1) * uvSpacing) * 0.5 - 40);
    nodePositions.set('master_mat', { x: 750, y: midY });

    selectedUvNodeId = baked.uvNodes[0]?.id || null;
    updateStatsPill();
    drawAtlasPreview();
    renderGraph();
    $('[data-status]').textContent = `Baked ${baked.originalMaterialCount} Material IDs → 1 Modular Texture (${resolution}px) + ${baked.uvNodes.length} UV Nodes. Double-click any UV Node to inspect RGB → 6 Maps extraction.`;
  }

  function makeTileThumbUrl(uvNode) {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const { px, py, pw, ph } = uvNode.rect;
    c.getContext('2d').drawImage(baked.canvas, px, py, pw, ph, 0, 0, 64, 64);
    return c.toDataURL('image/png');
  }

  function makeDraggable(nodeEl, posMap, key) {
    const hdr = nodeEl.querySelector('.dms-node-hdr');
    if (!hdr) return;
    hdr.addEventListener('pointerdown', e => {
      if (e.target.closest('button,input,select')) return;
      e.preventDefault();
      const startX = e.clientX, startY = e.clientY;
      const orig = posMap.get(key) || { x: parseFloat(nodeEl.style.left) || 0, y: parseFloat(nodeEl.style.top) || 0 };
      const onMove = ev => {
        const nx = Math.max(8, orig.x + (ev.clientX - startX));
        const ny = Math.max(8, orig.y + (ev.clientY - startY));
        posMap.set(key, { x: nx, y: ny, manual: true });
        nodeEl.style.left = nx + 'px';
        nodeEl.style.top = ny + 'px';
        drawWires();
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  let wireSpecs = [];
  function drawWires() {
    const svg = $('[data-wires]');
    const stage = $('[data-graph-stage]');
    if (!svg || !stage) return;
    const sRect = stage.getBoundingClientRect();
    let maxX = 1080, maxY = 660;
    stage.querySelectorAll('.dms-node').forEach(el => {
      maxX = Math.max(maxX, el.offsetLeft + el.offsetWidth + 60);
      maxY = Math.max(maxY, el.offsetTop + el.offsetHeight + 60);
    });
    stage.style.minWidth = maxX + 'px';
    stage.style.minHeight = maxY + 'px';
    svg.setAttribute('width', String(maxX));
    svg.setAttribute('height', String(maxY));

    const paths = [];
    for (const w of wireSpecs) {
      const a = stage.querySelector(`[data-port="${w.from}"]`);
      const b = stage.querySelector(`[data-port="${w.to}"]`);
      if (!a || !b) continue;
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const x1 = ra.left + ra.width / 2 - sRect.left;
      const y1 = ra.top + ra.height / 2 - sRect.top;
      const x2 = rb.left + rb.width / 2 - sRect.left;
      const y2 = rb.top + rb.height / 2 - sRect.top;
      const dx = Math.max(48, Math.abs(x2 - x1) * 0.48);
      paths.push(`<path d="M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}" fill="none" stroke="${w.color}" stroke-width="${w.width || 2.2}" stroke-opacity="0.88" />`);
    }
    svg.innerHTML = paths.join('');
  }

  function renderBreadcrumb() {
    const crumb = $('[data-crumb]');
    if (viewMode === 'root') {
      crumb.innerHTML = `<span class="dms-crumb-active">🌐 Root Material Node Graph</span><span style="opacity:.5">·</span><span>1 Modular Texture → ${baked?.uvNodes?.length || 0} UV Nodes → 1 Master Material (Double-click any UV Node to inspect RGB → 6 Maps extraction)</span>`;
    } else {
      const node = baked?.uvNodes?.find(n => n.id === subUvNodeId);
      crumb.innerHTML = `<button type="button" data-back-root>← Back to Root Graph</button><span style="opacity:.5">›</span><span class="dms-crumb-active">🔬 UV Node Sub-Graph: ${esc(node?.name || '')} (RGB → 6 Maps Extraction)</span>`;
      crumb.querySelector('[data-back-root]').onclick = () => {
        viewMode = 'root';
        subUvNodeId = null;
        renderGraph();
      };
    }
  }

  function renderGraph() {
    if (!baked) return;
    renderBreadcrumb();
    const stage = $('[data-graph-stage]');
    stage.querySelectorAll('.dms-node').forEach(n => n.remove());
    wireSpecs = [];

    if (viewMode === 'sub') {
      renderSubGraph(stage);
      requestAnimationFrame(drawWires);
      return;
    }

    // ---- 1) Modular Texture Node (1 texture, 1 unified output carrying all 7 channels) ----
    const texPos = nodePositions.get('modular_tex') || { x: 26, y: 80 };
    const texEl = document.createElement('div');
    texEl.className = 'dms-node';
    texEl.style.cssText = `left:${texPos.x}px;top:${texPos.y}px;width:248px`;
    texEl.innerHTML = `
      <div class="dms-node-hdr tex"><span>🖼 Modular Texture</span><span style="font-size:10px;opacity:.85">${baked.resolution}px</span></div>
      <div class="dms-node-body">
        <img class="dms-tex-thumb" data-mod-tex-thumb src="${baked.canvas.toDataURL('image/png')}" alt="Modular Texture">
        <div style="font-size:10.5px;color:#9eb5cc;line-height:1.4">
          <strong style="color:#fff">1 Single Baked Atlas</strong><br>
          All 7 PBR channels (Base Color + Normal, Roughness, Specular, AO, Alpha, Metalness) flow out of 1 unified connection to UV Nodes.
        </div>
        <div style="text-align:right;font-size:10.5px;font-weight:700;color:#34d399;padding-right:4px">All 7 Maps (RGB) ●</div>
      </div>
      <span class="dms-port out tex" data-port="tex_out" title="Unified 7-Channel RGB Atlas Output"></span>
    `;
    makeDraggable(texEl, nodePositions, 'modular_tex');
    stage.append(texEl);

    // ---- 2) N UV Nodes (replacing Material IDs) ----
    baked.uvNodes.forEach((uvNode, idx) => {
      const pos = nodePositions.get(uvNode.id) || { x: 350, y: 24 + idx * 178 };
      const el = document.createElement('div');
      el.className = 'dms-node' + (selectedUvNodeId === uvNode.id ? ' selected' : '');
      el.dataset.uvNode = uvNode.id;
      const menuOpen = openPlusMenuNodeId === uvNode.id;
      el.style.cssText = `left:${pos.x}px;top:${pos.y}px;width:320px;${menuOpen ? 'z-index:40' : ''}`;

      const maxAttrs = ATTRIBUTE_CHANNELS.length;
      const addedSet = new Set((uvNode.attributes || []).map(a => a.channel));
      const canAddMore = addedSet.size < maxAttrs;
      const curTile = Number(uvNode.tileScale ?? 1.0) || 1.0;

      const attrsHtml = (uvNode.attributes || []).length
        ? uvNode.attributes.map((attr, aIdx) => {
            const ch = ATTRIBUTE_CHANNEL_MAP[attr.channel];
            if (!ch) return '';
            if (ch.kind === 'tile') {
              const tv = Number(attr.value ?? curTile) || 1.0;
              return `
                <div class="dms-attr-row" data-attr-idx="${aIdx}">
                  <div class="dms-attr-row-top">
                    <span class="dms-attr-tag">📐 ${esc(ch.label)} (Texel Density)</span>
                    <button type="button" class="dms-mini-btn" data-attr-del="${aIdx}" title="Remove attribute">×</button>
                  </div>
                  <div class="dms-range-row">
                    <span style="min-width:34px">Scale</span>
                    <input type="range" data-attr-val="${aIdx}" min="${ch.min}" max="${ch.max}" step="${ch.step}" value="${tv}">
                    <input type="number" data-attr-num="${aIdx}" min="${ch.min}" max="${ch.max}" step="${ch.step}" value="${tv.toFixed(1)}" style="width:48px;background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:4px;padding:1px 4px;font-size:10.5px;text-align:right">
                  </div>
                </div>
              `;
            }
            const modeOpts = BLEND_MODES.map(m => `<option value="${m.id}" ${attr.blendMode === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('');
            const valCtrl = ch.kind === 'color'
              ? `<input type="color" data-attr-val="${aIdx}" value="${esc(attr.value || ch.defaultValue)}" style="width:42px;height:22px;border:none;background:none;cursor:pointer">`
              : `<input type="range" data-attr-val="${aIdx}" min="${ch.min}" max="${ch.max}" step="${ch.step}" value="${attr.value ?? ch.defaultValue}"><span style="width:32px;text-align:right">${Number(attr.value ?? ch.defaultValue).toFixed(2)}</span>`;
            return `
              <div class="dms-attr-row" data-attr-idx="${aIdx}">
                <div class="dms-attr-row-top">
                  <span class="dms-attr-tag">${esc(ch.label)}${attr.mapDataUrl ? ' · 🖼 Map' : ''}</span>
                  <div style="display:flex;gap:4px;align-items:center">
                    <select class="dms-mini-sel" data-attr-mode="${aIdx}" title="Layer blend mode">${modeOpts}</select>
                    <button type="button" class="dms-mini-btn" data-attr-map="${aIdx}" title="Import custom texture map">Map…</button>
                    <button type="button" class="dms-mini-btn" data-attr-del="${aIdx}" title="Remove attribute">×</button>
                  </div>
                </div>
                <div class="dms-range-row">
                  <span style="min-width:34px">${ch.kind === 'color' ? 'Tint' : 'Value'}</span>
                  ${valCtrl}
                </div>
                <div class="dms-range-row">
                  <span style="min-width:34px">Blend</span>
                  <input type="range" data-attr-op="${aIdx}" min="0" max="1" step="0.05" value="${attr.opacity ?? 1}">
                  <span style="width:32px;text-align:right">${Math.round((attr.opacity ?? 1) * 100)}%</span>
                </div>
              </div>
            `;
          }).join('')
        : `<div class="dms-hint">No attributes yet — click + to add up to ${maxAttrs} attributes (including Tile Size).</div>`;

      el.innerHTML = `
        <div class="dms-node-hdr uv" title="Double-click to inspect RGB → 6 Maps extraction">
          <span>📐 UV Node #${idx + 1}</span>
          <button type="button" class="dms-mini-btn" data-open-sub title="Inspect internal RGB → 6 Maps extraction">🔬 Extract</button>
        </div>
        <div class="dms-node-body">
          <div class="dms-uv-top">
            <img class="dms-uv-thumb" src="${makeTileThumbUrl(uvNode)}" alt="${esc(uvNode.name)}">
            <div style="flex:1;min-width:0">
              <input class="dms-uv-name" data-uv-name value="${esc(uvNode.name)}" placeholder="UV Node name">
              <div class="dms-uv-meta">
                <span data-uv-density>${uvNode.areaM2} m² · ${Math.round((uvNode.texelDensityPxPerM || 1) * curTile)} px/m</span>
                <span>${uvNode.rect.pw}×${uvNode.rect.ph}px</span>
              </div>
            </div>
          </div>
          <div class="dms-range-row" style="margin:6px 0 4px;padding:4px 6px;background:rgba(15,23,42,.55);border:1px solid rgba(148,163,184,.16);border-radius:6px">
            <span style="min-width:54px;font-weight:600;color:#93c5fd">Tile Size</span>
            <input type="range" data-uv-tile min="0.1" max="32" step="0.1" value="${curTile}" title="Adjust UV tiling / texel density scale for this UV Node">
            <input type="number" data-uv-tile-num min="0.1" max="32" step="0.1" value="${curTile.toFixed(1)}" style="width:48px;background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:4px;padding:1px 4px;font-size:10.5px;text-align:right" title="Tile repeat multiplier">
          </div>
          <div class="dms-attr-hdr">
            <span>Attributes (${uvNode.attributes.length} / ${maxAttrs})</span>
            <div class="dms-plus-wrap">
              <button type="button" class="dms-plus-btn" data-plus-btn ${canAddMore ? '' : 'disabled'} title="Add attribute (up to ${maxAttrs})">+</button>
              ${menuOpen ? `
                <div class="dms-plus-menu" data-plus-menu>
                  ${ATTRIBUTE_CHANNELS.map(c => `<button type="button" data-add-ch="${c.id}" ${addedSet.has(c.id) ? 'disabled' : ''}><span>${esc(c.label)}</span><span style="font-size:10px;opacity:.6">${addedSet.has(c.id) ? 'Added' : '+'}</span></button>`).join('')}
                </div>
              ` : ''}
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:5px">${attrsHtml}</div>
        </div>
        <span class="dms-port in" data-port="uv_in_${uvNode.id}" title="Modular Texture Input"></span>
        <span class="dms-port out" data-port="uv_out_${uvNode.id}" title="UV Region PBR Output"></span>
      `;

      // Selection + highlight in 3D preview
      el.addEventListener('pointerdown', () => {
        selectedUvNodeId = uvNode.id;
        if (masterMat?.userData?.__rtaDynamicUniforms) {
          masterMat.userData.__rtaDynamicUniforms.uDynHighlightNode.value = idx;
        }
        stage.querySelectorAll('.dms-node.selected').forEach(n => n.classList.remove('selected'));
        el.classList.add('selected');
        drawAtlasPreview();
      });
      el.addEventListener('dblclick', e => {
        if (e.target.closest('input,select,button')) return;
        viewMode = 'sub';
        subUvNodeId = uvNode.id;
        selectedUvNodeId = uvNode.id;
        renderGraph();
      });
      el.querySelector('[data-open-sub]').onclick = e => {
        e.stopPropagation();
        viewMode = 'sub';
        subUvNodeId = uvNode.id;
        selectedUvNodeId = uvNode.id;
        renderGraph();
      };
      el.querySelector('[data-uv-name]').addEventListener('input', e => {
        uvNode.name = e.target.value.trim() || `UV Region ${idx + 1}`;
        drawAtlasPreview();
      });
      const applyNodeTileScale = val => {
        const v = Math.max(0.1, Math.min(32, Number(val) || 1.0));
        uvNode.tileScale = v;
        uvNode.tileScaleX = v;
        uvNode.tileScaleY = v;
        const tsAttr = (uvNode.attributes || []).find(a => a.channel === 'tileSize');
        if (tsAttr) tsAttr.value = v;
        const rng = el.querySelector('[data-uv-tile]');
        const num = el.querySelector('[data-uv-tile-num]');
        const dens = el.querySelector('[data-uv-density]');
        if (rng && Math.abs(Number(rng.value) - v) > 1e-3) rng.value = v;
        if (num && document.activeElement !== num) num.value = v.toFixed(1);
        if (dens) dens.textContent = `${uvNode.areaM2} m² · ${Math.round((uvNode.texelDensityPxPerM || 1) * v)} px/m`;
        if (tsAttr) {
          const aIdx = uvNode.attributes.indexOf(tsAttr);
          const aRng = el.querySelector(`[data-attr-val="${aIdx}"]`);
          const aNum = el.querySelector(`[data-attr-num="${aIdx}"]`);
          if (aRng && Math.abs(Number(aRng.value) - v) > 1e-3) aRng.value = v;
          if (aNum && document.activeElement !== aNum) aNum.value = v.toFixed(1);
        }
        syncShaderAndPreviews();
      };
      el.querySelector('[data-uv-tile]')?.addEventListener('input', e => applyNodeTileScale(e.target.value));
      el.querySelector('[data-uv-tile-num]')?.addEventListener('input', e => applyNodeTileScale(e.target.value));
      el.querySelector('[data-plus-btn]').onclick = e => {
        e.stopPropagation();
        openPlusMenuNodeId = (openPlusMenuNodeId === uvNode.id) ? null : uvNode.id;
        renderGraph();
      };
      el.querySelectorAll('[data-add-ch]').forEach(btn => {
        btn.onclick = e => {
          e.stopPropagation();
          const chId = btn.dataset.addCh;
          const ch = ATTRIBUTE_CHANNEL_MAP[chId];
          if (!ch || uvNode.attributes.some(a => a.channel === chId) || uvNode.attributes.length >= maxAttrs) return;
          uvNode.attributes.push({
            channel: chId,
            blendMode: ch.kind === 'color' ? 'multiply' : 'normal',
            opacity: 0.85,
            value: ch.kind === 'tile' ? (Number(uvNode.tileScale ?? 1.0) || 1.0) : ch.defaultValue,
            mapDataUrl: null,
          });
          openPlusMenuNodeId = null;
          renderGraph();
          syncShaderAndPreviews();
        };
      });
      el.querySelectorAll('[data-attr-mode]').forEach(sel => {
        sel.onchange = () => {
          const a = uvNode.attributes[Number(sel.dataset.attrMode)];
          if (a) { a.blendMode = sel.value; syncShaderAndPreviews(); }
        };
      });
      el.querySelectorAll('[data-attr-val]').forEach(inp => {
        inp.addEventListener('input', () => {
          const a = uvNode.attributes[Number(inp.dataset.attrVal)];
          if (!a) return;
          a.value = inp.type === 'color' ? inp.value : Number(inp.value);
          if (a.channel === 'tileSize') {
            applyNodeTileScale(a.value);
            return;
          }
          if (inp.nextElementSibling) inp.nextElementSibling.textContent = Number(a.value).toFixed(2);
          syncShaderAndPreviews();
        });
      });
      el.querySelectorAll('[data-attr-num]').forEach(inp => {
        inp.addEventListener('input', () => {
          const a = uvNode.attributes[Number(inp.dataset.attrNum)];
          if (!a) return;
          a.value = Number(inp.value);
          if (a.channel === 'tileSize') applyNodeTileScale(a.value);
        });
      });
      el.querySelectorAll('[data-attr-op]').forEach(inp => {
        inp.addEventListener('input', () => {
          const a = uvNode.attributes[Number(inp.dataset.attrOp)];
          if (!a) return;
          a.opacity = Number(inp.value);
          if (inp.nextElementSibling) inp.nextElementSibling.textContent = Math.round(a.opacity * 100) + '%';
          syncShaderAndPreviews();
        });
      });
      el.querySelectorAll('[data-attr-map]').forEach(btn => {
        btn.onclick = () => {
          const a = uvNode.attributes[Number(btn.dataset.attrMap)];
          if (!a) return;
          const fi = document.createElement('input');
          fi.type = 'file';
          fi.accept = 'image/*';
          fi.onchange = () => {
            const f = fi.files?.[0];
            if (!f) return;
            const rd = new FileReader();
            rd.onload = () => {
              a.mapDataUrl = rd.result;
              renderGraph();
              syncShaderAndPreviews();
            };
            rd.readAsDataURL(f);
          };
          fi.click();
        };
      });
      el.querySelectorAll('[data-attr-del]').forEach(btn => {
        btn.onclick = () => {
          uvNode.attributes.splice(Number(btn.dataset.attrDel), 1);
          renderGraph();
          syncShaderAndPreviews();
        };
      });

      makeDraggable(el, nodePositions, uvNode.id);
      stage.append(el);

      wireSpecs.push({ from: 'tex_out', to: `uv_in_${uvNode.id}`, color: '#34d399', width: 2.2 });
      wireSpecs.push({ from: `uv_out_${uvNode.id}`, to: 'mat_in', color: '#f59e0b', width: 2.2 });
    });

    // ---- 3) Single Master Material Node ----
    const matPos = nodePositions.get('master_mat') || { x: 750, y: 140 };
    const matEl = document.createElement('div');
    matEl.className = 'dms-node';
    matEl.style.cssText = `left:${matPos.x}px;top:${matPos.y}px;width:252px`;
    matEl.innerHTML = `
      <div class="dms-node-hdr mat"><span>🎨 Master Material (1)</span><span style="font-size:10px;opacity:.85">GPU PBR</span></div>
      <div class="dms-node-body">
        <div style="font-size:11px;color:#e2e8f0;font-weight:600">${esc(objName)} · Dynamic</div>
        <div style="font-size:10.5px;color:#a5b4fc;line-height:1.45">
          • <strong>1 Unified Material</strong> (${baked.originalMaterialCount} Material IDs merged)<br>
          • <strong>1 Modular Texture</strong> (${baked.resolution}×${baked.resolution})<br>
          • Live GPU extraction of Normal, Roughness, Specular, AO, Alpha &amp; Metalness from RGB
        </div>
        <div style="font-size:10.5px;color:#7dd3fc;padding-top:4px;border-top:1px solid #2b3e56">
          ● ${baked.uvNodes.length} UV Node inputs connected
        </div>
      </div>
      <span class="dms-port in" data-port="mat_in" title="UV Nodes Input"></span>
    `;
    makeDraggable(matEl, nodePositions, 'master_mat');
    stage.append(matEl);

    // Auto-reflow UV node column vertically based on actual rendered height so expanded attributes never overlap
    let curY = 24;
    baked.uvNodes.forEach(n => {
      const nodeEl = stage.querySelector(`.dms-node[data-uv-node="${n.id}"]`);
      if (!nodeEl) return;
      const p = nodePositions.get(n.id) || { x: 350, y: curY };
      if (!p.manual) {
        p.y = curY;
        nodePositions.set(n.id, p);
        nodeEl.style.top = curY + 'px';
      }
      curY = Math.max(curY, p.y) + (nodeEl.offsetHeight || 168) + 18;
    });

    requestAnimationFrame(drawWires);
  }

  // ---- Internal UV Node Sub-Graph: 1 Cropped RGB Region Node -> 6 Extraction Process Nodes -> UV Region Output ----
  function renderSubGraph(stage) {
    const uvNode = baked.uvNodes.find(n => n.id === subUvNodeId) || baked.uvNodes[0];
    if (!uvNode) return;
    const ex = uvNode.extraction;
    const previews = renderRgbExtractionPreviews(baked.canvas, uvNode, 112);

    const rgbPos = subPositions.get('sub_rgb') || { x: 26, y: 210 };
    const rgbEl = document.createElement('div');
    rgbEl.className = 'dms-node';
    rgbEl.style.cssText = `left:${rgbPos.x}px;top:${rgbPos.y}px;width:230px`;
    rgbEl.innerHTML = `
      <div class="dms-node-hdr tex"><span>🖼 RGB Region Slice</span><span style="font-size:10px">${uvNode.rect.pw}×${uvNode.rect.ph}</span></div>
      <div class="dms-node-body">
        <img class="dms-tex-thumb" src="${previews.rgb}" alt="Cropped RGB Region">
        <div style="font-size:10.5px;color:#9eb5cc">Cropped tile for <strong style="color:#fff">${esc(uvNode.name)}</strong> inside the modular texture. Feeds all 6 procedural extractors below.</div>
      </div>
      <span class="dms-port out tex" data-port="sub_rgb_out"></span>
    `;
    makeDraggable(rgbEl, subPositions, 'sub_rgb');
    stage.append(rgbEl);

    const extractors = [
      {
        id: 'ext_normal', title: 'RGB → Normal (Sobel)', img: previews.normal, x: 315, y: 18,
        controls: [
          { key: 'normalStrength', label: 'Strength', min: 0, max: 3.5, step: 0.05 },
          { key: 'normalRadius', label: 'Radius', min: 0.5, max: 3.5, step: 0.25 },
        ],
      },
      {
        id: 'ext_roughness', title: 'RGB → Roughness', img: previews.roughness, x: 315, y: 232,
        controls: [
          { key: 'roughnessContrast', label: 'Contrast', min: 0.2, max: 2.8, step: 0.05 },
          { key: 'roughnessBias', label: 'Bias', min: 0, max: 1, step: 0.02 },
          { key: 'roughnessInvert', label: 'Invert', type: 'bool' },
        ],
      },
      {
        id: 'ext_specular', title: 'RGB → Specular', img: previews.specular, x: 315, y: 470,
        controls: [
          { key: 'specularLevel', label: 'Level', min: 0, max: 1, step: 0.02 },
        ],
      },
      {
        id: 'ext_ao', title: 'RGB → Ambient Occlusion', img: previews.ao, x: 575, y: 18,
        controls: [
          { key: 'aoStrength', label: 'Strength', min: 0, max: 1.8, step: 0.05 },
          { key: 'aoRadius', label: 'Radius', min: 0.5, max: 3.5, step: 0.25 },
        ],
      },
      {
        id: 'ext_alpha', title: 'RGB → Alpha Map', img: previews.alpha, x: 575, y: 232,
        controls: [
          { key: 'alphaThreshold', label: 'Cutout', min: 0, max: 0.95, step: 0.02 },
          { key: 'alphaInvert', label: 'Invert', type: 'bool' },
        ],
      },
      {
        id: 'ext_metalness', title: 'RGB → Metalness', img: previews.metalness, x: 575, y: 470,
        controls: [
          { key: 'metalnessThreshold', label: 'Threshold (1.0 = Off)', min: 0.05, max: 1.0, step: 0.01 },
          { key: 'metalnessSmooth', label: 'Smooth', min: 0.04, max: 0.5, step: 0.02 },
        ],
      },
    ];

    for (const ext of extractors) {
      const pos = subPositions.get(ext.id) || { x: ext.x, y: ext.y };
      const el = document.createElement('div');
      el.className = 'dms-node';
      el.style.cssText = `left:${pos.x}px;top:${pos.y}px;width:225px`;
      const ctrlHtml = ext.controls.map(c => {
        if (c.type === 'bool') {
          return `<label style="display:flex;align-items:center;gap:6px;font-size:10.5px;color:#cbd5e1"><input type="checkbox" data-ex-key="${c.key}" ${ex[c.key] ? 'checked' : ''}>${c.label}</label>`;
        }
        return `<div class="dms-range-row"><span style="min-width:48px">${c.label}</span><input type="range" data-ex-key="${c.key}" min="${c.min}" max="${c.max}" step="${c.step}" value="${ex[c.key]}"><span style="width:30px;text-align:right">${Number(ex[c.key]).toFixed(2)}</span></div>`;
      }).join('');
      el.innerHTML = `
        <div class="dms-node-hdr ext"><span>⚙ ${esc(ext.title)}</span></div>
        <div class="dms-node-body">
          <img class="dms-ext-thumb" data-ext-img="${ext.id}" src="${ext.img}" alt="${esc(ext.title)}">
          ${ctrlHtml}
        </div>
        <span class="dms-port in" data-port="${ext.id}_in"></span>
        <span class="dms-port out" data-port="${ext.id}_out"></span>
      `;
      el.querySelectorAll('[data-ex-key]').forEach(inp => {
        const update = () => {
          const k = inp.dataset.exKey;
          ex[k] = inp.type === 'checkbox' ? inp.checked : Number(inp.value);
          if (inp.type === 'range' && inp.nextElementSibling) inp.nextElementSibling.textContent = Number(ex[k]).toFixed(2);
          updateDynamicMaterialLut(THREE, masterMat, baked.uvNodes);
          requestRender(4);
          const fresh = renderRgbExtractionPreviews(baked.canvas, uvNode, 112);
          const mapKey = ext.id.replace('ext_', '');
          const imgEl = el.querySelector(`[data-ext-img="${ext.id}"]`);
          if (imgEl && fresh[mapKey]) imgEl.src = fresh[mapKey];
        };
        inp.addEventListener(inp.type === 'checkbox' ? 'change' : 'input', update);
      });
      makeDraggable(el, subPositions, ext.id);
      stage.append(el);
      wireSpecs.push({ from: 'sub_rgb_out', to: `${ext.id}_in`, color: '#38bdf8', width: 1.8 });
      wireSpecs.push({ from: `${ext.id}_out`, to: 'sub_out_in', color: '#f59e0b', width: 1.8 });
    }

    const outPos = subPositions.get('sub_out') || { x: 855, y: 190 };
    const outEl = document.createElement('div');
    outEl.className = 'dms-node';
    outEl.style.cssText = `left:${outPos.x}px;top:${outPos.y}px;width:210px`;
    outEl.innerHTML = `
      <div class="dms-node-hdr uv"><span>📤 UV Region Output</span></div>
      <div class="dms-node-body">
        <div style="font-weight:700;color:#fff">${esc(uvNode.name)}</div>
        <div style="font-size:10.5px;color:#9eb5cc;line-height:1.45">
          All 6 extracted maps + Base Color + ${uvNode.attributes.length} custom attribute override(s) merged on GPU into Master Material.
        </div>
      </div>
      <span class="dms-port in" data-port="sub_out_in"></span>
    `;
    makeDraggable(outEl, subPositions, 'sub_out');
    stage.append(outEl);
  }

  // ---- Header & Controls Wiring ----
  $('[data-res-sel]').onchange = e => rebuildBake(Number(e.target.value));
  $('[data-rebake]').onclick = () => rebuildBake(Number($('[data-res-sel]').value));
  $('[data-uv-overlay]').onchange = () => drawAtlasPreview();
  $('[data-preview-mode]').onchange = e => {
    if (masterMat?.userData?.__rtaDynamicUniforms) {
      masterMat.userData.__rtaDynamicUniforms.uDynPreviewMode.value = Number(e.target.value) || 0;
      requestRender(4);
    }
  };

  // Close dropdown menu when clicking empty canvas
  $('[data-graph-wrap]').addEventListener('pointerdown', e => {
    if (openPlusMenuNodeId && !e.target.closest('.dms-plus-wrap')) {
      openPlusMenuNodeId = null;
      renderGraph();
    }
  });

  // ---- Apply Changes -> Convert Object in 3D Scene to Dynamic Creation Object ----
  $('[data-apply]').onclick = async () => {
    if (!baked) return;
    const btn = $('[data-apply]');
    btn.disabled = true;
    btn.textContent = 'Applying…';
    try {
      await compositeCustomMapsOntoAtlas(baked.baseCanvas, baked.canvas, baked.atlasTexture, baked.uvNodes);
      const atlasDataUrl = baked.canvas.toDataURL('image/jpeg', 0.92);
      const dynamicConfig = {
        version: 1,
        isDynamicCreation: true,
        resolution: baked.resolution,
        originalMaterialCount: baked.originalMaterialCount,
        atlasDataUrl,
        uvNodes: baked.uvNodes.map(n => ({
          id: n.id,
          index: n.index,
          name: n.name,
          colorHint: n.colorHint,
          areaM2: n.areaM2,
          faceCount: n.faceCount,
          texelDensityPxPerM: n.texelDensityPxPerM,
          tileScale: Number(n.tileScale ?? 1.0) || 1.0,
          tileScaleX: Number(n.tileScaleX ?? n.tileScale ?? 1.0) || 1.0,
          tileScaleY: Number(n.tileScaleY ?? n.tileScale ?? 1.0) || 1.0,
          rect: { ...n.rect },
          extraction: { ...n.extraction },
          attributes: (n.attributes || []).map(a => ({ ...a })),
        })),
      };

      // Convert live 3D object in the 3D Scene tab
      if (target.objectId && window.applyDynamicCreationToSceneObject) {
        await window.applyDynamicCreationToSceneObject(target.objectId, dynamicConfig, target.layerId);
      }

      // Persist onto object properties in backend if backed by an object record
      if (target.object) {
        target.object.properties = { ...(target.object.properties || {}), dynamic_creation: dynamicConfig };
      }
      if (target.objectId && !String(target.objectId).startsWith('demo_')) {
        try {
          await fetch(`/api/objects/${encodeURIComponent(target.objectId)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ properties: target.object?.properties || { dynamic_creation: dynamicConfig } }),
          });
        } catch { /* non-fatal for unsaved/local objects */ }
      }

      // Store in runtime registry for project save/load
      window.__rtaDynamicObjects = window.__rtaDynamicObjects || {};
      if (target.objectId) window.__rtaDynamicObjects[target.objectId] = dynamicConfig;

      await onApplied(dynamicConfig);
      close();
      // Return user smoothly to 3D tab to see their converted Dynamic Creation Object
      const view3dBtn = document.querySelector('button[data-tab="view3d"]');
      if (view3dBtn) view3dBtn.click();
    } finally {
      if (!closed) {
        btn.disabled = false;
        btn.textContent = '✓ Apply Changes to 3D Scene';
      }
    }
  };

  function disposeTree(obj) {
    if (!obj) return;
    obj.traverse?.(n => {
      if (n.geometry) n.geometry.dispose?.();
      const mats = Array.isArray(n.material) ? n.material : (n.material ? [n.material] : []);
      for (const m of mats) {
        if (!m || m === masterMat) continue;
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) {
          m[k]?.dispose?.();
        }
        m.dispose?.();
      }
    });
  }

  function close() {
    if (closed) return;
    closed = true;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    ro.disconnect();
    try { controls.dispose(); } catch {}
    try { disposeTree(previewGroup); } catch {}
    try { disposeTree(sourceRootOriginal); } catch {}
    previewGroup.clear();
    if (masterMat) {
      masterMat.userData?.__rtaDynamicLut?.dispose?.();
      masterMat.dispose();
      masterMat = null;
    }
    if (baked?.atlasTexture) baked.atlasTexture.dispose();
    if (baked?.canvas) { baked.canvas.width = 1; baked.canvas.height = 1; }
    if (baked?.baseCanvas) { baked.baseCanvas.width = 1; baked.baseCanvas.height = 1; }
    try { renderer.renderLists?.dispose?.(); } catch {}
    try { renderer.dispose(); } catch {}
    try { renderer.forceContextLoss(); } catch {}
    try { renderer.domElement.remove(); } catch {}
    host.remove();
    if (activeStudio?.host === host) activeStudio = null;
  }

  $('[data-close]').onclick = close;

  const api = {
    host,
    close,
    getState: () => ({
      viewMode,
      subUvNodeId,
      selectedUvNodeId,
      resolution,
      uvNodes: baked?.uvNodes || [],
    }),
    openSubGraph: uvNodeId => {
      viewMode = 'sub';
      subUvNodeId = uvNodeId || baked?.uvNodes?.[0]?.id || null;
      renderGraph();
    },
    backToRoot: () => {
      viewMode = 'root';
      subUvNodeId = null;
      renderGraph();
    },
    setPreviewMode: mode => {
      const sel = $('[data-preview-mode]');
      if (sel) sel.value = String(mode);
      if (masterMat?.userData?.__rtaDynamicUniforms) {
        masterMat.userData.__rtaDynamicUniforms.uDynPreviewMode.value = Number(mode) || 0;
      }
    },
    addAttributeToNode: (uvIdx, channel, patch = {}) => {
      const n = baked?.uvNodes?.[uvIdx];
      const ch = ATTRIBUTE_CHANNEL_MAP[channel];
      if (!n || !ch || n.attributes.some(a => a.channel === channel) || n.attributes.length >= 7) return false;
      n.attributes.push({
        channel,
        blendMode: patch.blendMode || (ch.kind === 'color' ? 'multiply' : 'normal'),
        opacity: patch.opacity ?? 0.85,
        value: patch.value !== undefined ? patch.value : ch.defaultValue,
        mapDataUrl: patch.mapDataUrl || null,
      });
      renderGraph();
      syncShaderAndPreviews();
      return true;
    },
    applyChanges: () => $('[data-apply]').click(),
  };

  activeStudio = api;
  window.rtaDynamicMaterialStudio = api;

  // Load object root & bake
  sourceRootOriginal = await loadTargetObjectRoot(target);
  resizeVp();
  await rebuildBake(resolution);
  tick();

  return api;
}

window.openDynamicMaterialStudio = openDynamicMaterialStudio;

// Also add a convenient launcher button inside the Dynamic Creation tab header (#pane-create)
function wireCreateTabLauncher() {
  const actions = document.querySelector('#pane-create .dc-header-actions, #pane-create header');
  if (!actions || document.getElementById('btnOpenDynamicMatNodes')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'btnOpenDynamicMatNodes';
  btn.className = 'dc-button';
  btn.textContent = '🧩 Material Nodes';
  btn.title = 'Open Dynamic Creation Modular Material Node Studio';
  btn.onclick = () => openDynamicMaterialStudio({ name: 'Modular_Storefront_Building' });
  actions.append(btn);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', wireCreateTabLauncher);
} else {
  wireCreateTabLauncher();
}
