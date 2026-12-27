// Simulations & VFX Tab (Houdini/Blender-inspired 2-subtab studio: Simulations + Attributes)
// Features: Drag-and-drop categorized presets, 3 parent layer types (Object / Geometrical / Global Frustum),
// Attributes sub-tab with Geometry Density subdivision + green wireframe overlay, Collider detection,
// Real-time Play/Stop, Bake & Re-bake, Import to 3D, Save to Project, and Save to Global System Library.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import {
  VFX_CATEGORIES, VFX_PRESETS, VFX_PRESET_MAP,
  ATTR_CATEGORIES, ATTR_PRESETS, ATTR_PRESET_MAP,
  createPrimitiveObject, VfxEmitterInstance, AttrSimController,
} from './vfx-engine.js';

const uid = (p = 'vfx') => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function injectVfxStyles() {
  if (document.getElementById('rtaVfxTabStyles')) return;
  const st = document.createElement('style');
  st.id = 'rtaVfxTabStyles';
  st.textContent = `
    #pane-vfx{grid-column:1 / -1;grid-row:1 / -1;display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;padding:0}
    #pane-vfx[hidden]{display:none!important}
    .vfx-root{display:flex;flex-direction:column;height:100%;width:100%;background:#0e1319;color:#e6eef6;font-size:12.5px;overflow:hidden;user-select:none}
    .vfx-topbar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 12px;background:#131a22;border-bottom:1px solid #24303e;flex-shrink:0}
    .vfx-subtabs{display:flex;align-items:center;gap:6px}
    .vfx-subtab{padding:6px 14px;border-radius:7px;border:1px solid #293645;background:#18212b;color:#9db0c4;font-weight:600;font-size:12.5px;cursor:pointer;transition:all .15s}
    .vfx-subtab:hover{color:#e6eef6;border-color:#3d5168}
    .vfx-subtab.active{background:linear-gradient(135deg,#2563eb,#1d4ed8);color:#fff;border-color:#3b82f6;box-shadow:0 2px 10px rgba(37,99,235,.32)}
    .vfx-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
    .vfx-btn{display:inline-flex;align-items:center;gap:5px;padding:5px 10px;border-radius:6px;border:1px solid #2c3a4a;background:#1a2430;color:#dce7f3;font-size:12px;font-weight:500;cursor:pointer;transition:all .14s}
    .vfx-btn:hover{background:#233142;border-color:#445970}
    .vfx-btn.primary{background:#2563eb;border-color:#3b82f6;color:#fff}
    .vfx-btn.primary:hover{background:#1d4ed8}
    .vfx-btn.success{background:#15803d;border-color:#22c55e;color:#fff}
    .vfx-btn.success:hover{background:#166534}
    .vfx-btn.warn{background:#b45309;border-color:#f59e0b;color:#fff}
    .vfx-btn.danger{background:#7f1d1d;border-color:#ef4444;color:#fee2e2}
    .vfx-btn.active{background:#0284c7;border-color:#38bdf8;color:#fff}
    .vfx-btn.sm{padding:3px 7px;font-size:11px}

    .vfx-body{display:grid;grid-template-columns:268px 1fr 312px;flex:1;min-height:0;overflow:hidden}
    .vfx-col{display:flex;flex-direction:column;min-height:0;overflow:hidden;background:#11171f}
    .vfx-col-left{border-right:1px solid #23303d}
    .vfx-col-right{border-left:1px solid #23303d}
    .vfx-sec-h{display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:#161e28;border-bottom:1px solid #23303d;font-weight:650;font-size:11.5px;text-transform:uppercase;letter-spacing:.06em;color:#8fa6be;flex-shrink:0}
    .vfx-search{margin:8px;padding:6px 9px;border-radius:6px;border:1px solid #283544;background:#0d131a;color:#e6eef6;font-size:12px;outline:none}
    .vfx-search:focus{border-color:#3b82f6}
    .vfx-preset-scroll{flex:1;overflow-y:auto;padding:0 8px 12px}
    .vfx-cat{margin-top:8px}
    .vfx-cat-h{display:flex;align-items:center;gap:6px;padding:5px 4px;font-size:11.5px;font-weight:650;color:#7ec0f7;border-bottom:1px solid #1d2834;margin-bottom:5px}
    .vfx-preset-card{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:7px 8px;margin-bottom:5px;border-radius:7px;border:1px solid #222e3c;background:#161f29;cursor:grab;transition:all .14s}
    .vfx-preset-card:hover{border-color:#3b82f6;background:#1b2735;transform:translateX(2px)}
    .vfx-preset-card:active{cursor:grabbing}
    .vfx-preset-title{font-weight:600;color:#ebf3fc;font-size:12px}
    .vfx-preset-desc{font-size:10.5px;color:#8aa0b6;line-height:1.25;margin-top:2px}
    .vfx-badge{font-size:10px;padding:2px 6px;border-radius:99px;background:#1e3a5f;color:#93c5fd;font-weight:600;white-space:nowrap}
    .vfx-badge.green{background:#14532d;color:#86efac}
    .vfx-badge.amber{background:#78350f;color:#fde68a}

    .vfx-viewport-wrap{position:relative;flex:1;min-height:0;display:flex;flex-direction:column;background:#0b1016}
    .vfx-vp-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;background:#121922;border-bottom:1px solid #222e3c;flex-wrap:wrap}
    .vfx-vp-stage{position:relative;flex:1;min-height:0;overflow:hidden}
    .vfx-vp-stage canvas{display:block;width:100%;height:100%}
    .vfx-vp-hud{position:absolute;left:10px;bottom:10px;display:flex;gap:8px;flex-wrap:wrap;pointer-events:none}
    .vfx-hud-pill{padding:4px 9px;border-radius:6px;background:rgba(13,19,27,.82);border:1px solid rgba(90,120,155,.32);font-size:11px;color:#cfe2f5;backdrop-filter:blur(6px)}
    .vfx-vp-drop-hint{position:absolute;inset:12px;border:2px dashed #38bdf8;border-radius:10px;background:rgba(14,165,233,.12);display:none;align-items:center;justify-content:center;font-weight:650;font-size:14px;color:#bae6fd;pointer-events:none;z-index:10}
    .vfx-vp-stage.drag-over .vfx-vp-drop-hint{display:flex}

    .vfx-layers-wrap{flex:0 0 46%;min-height:140px;display:flex;flex-direction:column;border-bottom:1px solid #24303e;overflow:hidden}
    .vfx-layer-addbar{display:flex;gap:4px;padding:6px 8px;background:#131b24;border-bottom:1px solid #1f2b38;flex-wrap:wrap}
    .vfx-layers-list{flex:1;overflow-y:auto;padding:6px 8px}
    .vfx-parent-card{border:1px solid #253343;border-radius:8px;background:#151e28;margin-bottom:7px;overflow:hidden;transition:border-color .14s}
    .vfx-parent-card.selected{border-color:#3b82f6;box-shadow:0 0 0 1px rgba(59,130,246,.4)}
    .vfx-parent-card.drop-hover{border-color:#22c55e;background:#142820}
    .vfx-parent-row{display:flex;align-items:center;justify-content:space-between;gap:6px;padding:7px 8px;cursor:pointer;background:#182330}
    .vfx-parent-name{font-weight:650;font-size:12px;color:#edf5ff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .vfx-children{padding:4px 6px 6px 18px;border-top:1px solid #1f2b38;background:#111821}
    .vfx-child-row{display:flex;align-items:center;justify-content:space-between;gap:5px;padding:5px 7px;margin-top:4px;border-radius:6px;border:1px solid #223040;background:#17212d;cursor:pointer}
    .vfx-child-row.selected{border-color:#38bdf8;background:#192c40}
    .vfx-child-drop-empty{font-size:11px;color:#6f879e;padding:6px 4px;text-align:center;border:1px dashed #263445;border-radius:5px;margin-top:3px}

    .vfx-props-wrap{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}
    .vfx-props-scroll{flex:1;overflow-y:auto;padding:8px 10px 14px}
    .vfx-prop-grp{margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #1e2a36}
    .vfx-prop-grp-h{font-size:11px;font-weight:650;color:#7ec0f7;text-transform:uppercase;letter-spacing:.05em;margin-bottom:6px}
    .vfx-field{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
    .vfx-field label{font-size:11.5px;color:#b2c5d8;flex:0 0 112px}
    .vfx-field input[type="range"]{flex:1;min-width:0;accent-color:#38bdf8}
    .vfx-field input[type="number"],.vfx-field input[type="text"],.vfx-field select{flex:1;min-width:0;padding:4px 6px;border-radius:5px;border:1px solid #2a394a;background:#0d131a;color:#e8f1fa;font-size:11.5px}
    .vfx-field input[type="color"]{width:34px;height:24px;border:1px solid #2a394a;background:transparent;border-radius:4px;cursor:pointer}
    .vfx-val{font-size:11px;color:#93c5fd;min-width:34px;text-align:right;font-variant-numeric:tabular-nums}
    .vfx-vec3{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;flex:1}
    .vfx-vec3 input{width:100%;padding:4px 5px;border-radius:5px;border:1px solid #2a394a;background:#0d131a;color:#e8f1fa;font-size:11px}
    .vfx-collider-pill{display:flex;align-items:center;justify-content:space-between;padding:5px 7px;border-radius:6px;background:#162230;border:1px solid #263a4f;margin-bottom:4px;font-size:11px}
  `;
  document.head.appendChild(st);
}

export function initVfxTab(mountEl) {
  if (!mountEl || mountEl.dataset.vfxInit === '1') return window.rtaVfxTab || null;
  mountEl.dataset.vfxInit = '1';
  injectVfxStyles();

  // ---- Tab State ----
  const state = {
    subtab: 'simulations', // 'simulations' | 'attributes'
    playing: true,
    backdrop: 'slate', // 'slate' | 'night' | 'day'
    search: '',
    freeDrawActive: false,
    testColliderOn: false,
    bakeConfig: { durationSec: 5.0, fps: 30, playbackMode: 'loop' },

    // Simulations sub-tab layers (3 parent types: object | geometry | global)
    simLayers: [
      {
        id: 'sim_parent_burning_log',
        type: 'object',
        name: 'Burning Log Pyro',
        visible: true,
        primitive: 'burning_log',
        meshFile: null,
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        children: [
          {
            id: 'sim_fx_log_pyro',
            presetId: 'burning_log_fire',
            name: 'Burning Log Pyro (3D Volume)',
            enabled: true,
            params: { ...VFX_PRESET_MAP.burning_log_fire.defaults },
          },
        ],
      },
    ],
    selectedSimParentId: 'sim_parent_burning_log',
    selectedSimChildId: 'sim_fx_log_pyro',

    // Attributes sub-tab layers (1 parent type: object)
    attrLayers: [
      {
        id: 'attr_parent_tree',
        type: 'object',
        name: 'Courtyard Tree',
        visible: true,
        primitive: 'tree',
        meshFile: null,
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        subdivLevel: 1,
        showGreenWireframe: true,
        detectSceneColliders: true,
        isBaked: false,
        bakeSummary: '',
        children: [
          {
            id: 'attr_fx_wind',
            presetId: 'tree_wind_bend',
            name: 'Tree Wind Sway & Bend',
            enabled: true,
            params: { ...ATTR_PRESET_MAP.tree_wind_bend.defaults },
          },
        ],
      },
    ],
    selectedAttrParentId: 'attr_parent_tree',
    selectedAttrChildId: 'attr_fx_wind',
  };

  // ---- Build DOM Skeleton ----
  mountEl.innerHTML = `
    <div class="vfx-root">
      <div class="vfx-topbar">
        <div class="vfx-subtabs" role="tablist">
          <button type="button" class="vfx-subtab active" data-vfx-subtab="simulations">✨ Simulations (VFX)</button>
          <button type="button" class="vfx-subtab" data-vfx-subtab="attributes">🧱 Attributes (Physics &amp; Deform)</button>
        </div>
        <div class="vfx-actions">
          <button type="button" class="vfx-btn success" id="vfxBtnPlay">⏸ Stop Real-Time</button>
          <button type="button" class="vfx-btn primary" id="vfxBtnBake">⚡ Bake</button>
          <button type="button" class="vfx-btn" id="vfxBtnRebake">🔄 Re-bake</button>
          <button type="button" class="vfx-btn" id="vfxBtnResetPose">↺ Reset</button>
          <span style="width:1px;height:20px;background:#263445;margin:0 2px"></span>
          <button type="button" class="vfx-btn primary" id="vfxBtnImport3D" title="Send this simulated layer directly into the 3D scene">↗ Import to 3D</button>
          <button type="button" class="vfx-btn" id="vfxBtnSaveProject" title="Save simulation into the active project">💾 Save to Project</button>
          <button type="button" class="vfx-btn success" id="vfxBtnSaveSystem" title="Save object + materials + textures + simulation to Global System Library">🏛 Save to System</button>
        </div>
      </div>

      <div class="vfx-body">
        <!-- LEFT PANEL: Categorized Presets -->
        <aside class="vfx-col vfx-col-left">
          <div class="vfx-sec-h"><span id="vfxLeftTitle">VFX Presets Library</span><span class="vfx-badge" id="vfxPresetCount">29</span></div>
          <input type="search" class="vfx-search" id="vfxPresetSearch" placeholder="Search presets (fire, pyro, fountain, rain, wind)…">
          <div class="vfx-preset-scroll" id="vfxPresetList"></div>
        </aside>

        <!-- CENTER: Interactive 3D Viewport -->
        <main class="vfx-viewport-wrap">
          <div class="vfx-vp-toolbar">
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap" id="vfxVpLeftTools"></div>
            <div style="display:flex;align-items:center;gap:6px;font-size:11.5px;color:#93adc7">
              <select id="vfxBackdropSel" title="Studio Viewport Backdrop" style="background:#0d131a;color:#dce7f3;border:1px solid #2b3a4c;border-radius:4px;padding:2px 5px;font-size:11px">
                <option value="slate" selected>Studio Slate</option>
                <option value="night">Night / Dusk</option>
                <option value="day">Daylight</option>
              </select>
              <label>Bake (s): <input type="number" id="vfxBakeDur" value="5" min="1" max="20" step="0.5" style="width:44px;background:#0d131a;color:#fff;border:1px solid #2b3a4c;border-radius:4px;padding:2px 4px"></label>
              <label>FPS: <input type="number" id="vfxBakeFps" value="30" min="12" max="60" step="6" style="width:42px;background:#0d131a;color:#fff;border:1px solid #2b3a4c;border-radius:4px;padding:2px 4px"></label>
              <select id="vfxBakeMode" style="background:#0d131a;color:#fff;border:1px solid #2b3a4c;border-radius:4px;padding:2px 5px;font-size:11px">
                <option value="loop">Loop</option>
                <option value="once">One-Shot</option>
                <option value="trigger_collision">Trigger on Collision</option>
              </select>
            </div>
          </div>
          <div class="vfx-vp-stage" id="vfxVpStage">
            <div class="vfx-vp-drop-hint">Drop preset here to embed into selected parent layer</div>
            <div class="vfx-vp-hud">
              <span class="vfx-hud-pill" id="vfxHudMode">Simulations · Real-Time</span>
              <span class="vfx-hud-pill" id="vfxHudStats">Particles: 0</span>
              <span class="vfx-hud-pill" id="vfxHudStatus">Ready</span>
            </div>
          </div>
        </main>

        <!-- RIGHT PANEL: Hierarchy (Top) + Properties (Bottom) -->
        <aside class="vfx-col vfx-col-right">
          <div class="vfx-layers-wrap">
            <div class="vfx-sec-h"><span>Layer Hierarchy</span><span class="vfx-badge" id="vfxLayerCount">1</span></div>
            <div class="vfx-layer-addbar" id="vfxLayerAddBar"></div>
            <div class="vfx-layers-list" id="vfxLayersList"></div>
          </div>
          <div class="vfx-props-wrap">
            <div class="vfx-sec-h"><span id="vfxPropsTitle">Properties</span></div>
            <div class="vfx-props-scroll" id="vfxPropsBody"></div>
          </div>
        </aside>
      </div>
      <input type="file" id="vfxObjFileInput" accept=".glb,.gltf,.obj,.fbx" hidden>
    </div>
  `;

  const $ = sel => mountEl.querySelector(sel);
  const stageEl = $('#vfxVpStage');
  const fileInput = $('#vfxObjFileInput');
  let pendingUploadLayerId = null;

  // ---- Three.js Dedicated Houdini Look-Dev Studio Viewport ----
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x3a404a);
  scene.fog = new THREE.FogExp2(0x3a404a, 0.008);

  const camera = new THREE.PerspectiveCamera(44, 1.6, 0.1, 400);
  camera.position.set(1.2, 2.35, 6.2);

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  stageEl.prepend(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, 1.45, 0);
  controls.update();

  const hemi = new THREE.HemisphereLight(0xdce6f2, 0x3b4048, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff5e4, 2.15);
  sun.position.set(10, 16, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);
  const rimLight = new THREE.DirectionalLight(0x9ac4ec, 0.8);
  rimLight.position.set(-10, 8, -9);
  scene.add(rimLight);

  // Look-Dev Sky Dome (uniforms updated by applyBackdrop; outputs with tonemapping + sRGB colorspace!)
  const skyDomeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uHor: { value: new THREE.Color(0x5a616d) },
      uZen: { value: new THREE.Color(0x414852) },
    },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uHor; uniform vec3 uZen;
      varying vec3 vP;
      void main(){
        float h = clamp(normalize(vP).y, 0.0, 1.0);
        gl_FragColor = vec4(mix(uHor, uZen, pow(h, 0.65)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(140, 24, 16), skyDomeMat);
  scene.add(skyDome);

  const floorGeo = new THREE.PlaneGeometry(80, 80);
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x454c56, roughness: 0.88, metalness: 0.03 });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  let grid = new THREE.GridHelper(32, 64, 0x7a8594, 0x525a66);
  grid.position.y = 0.004;
  scene.add(grid);

  function applyBackdrop(mode = 'slate') {
    state.backdrop = mode;
    if (grid) { scene.remove(grid); grid.geometry?.dispose?.(); grid.material?.dispose?.(); }
    if (mode === 'night') {
      scene.background.setHex(0x0c131c);
      scene.fog.color.setHex(0x0c131c);
      skyDomeMat.uniforms.uHor.value.setHex(0x1f2d3f);
      skyDomeMat.uniforms.uZen.value.setHex(0x080f1a);
      floorMat.color.setHex(0x171f29);
      hemi.intensity = 0.72; sun.intensity = 1.25; rimLight.intensity = 0.65;
      grid = new THREE.GridHelper(32, 32, 0x344a63, 0x1b2633);
    } else if (mode === 'day') {
      scene.background.setHex(0x88b4dc);
      scene.fog.color.setHex(0x9fc4e5);
      skyDomeMat.uniforms.uHor.value.setHex(0xcbe0f2);
      skyDomeMat.uniforms.uZen.value.setHex(0x5a91cb);
      floorMat.color.setHex(0x8d959e);
      hemi.intensity = 1.45; sun.intensity = 2.6; rimLight.intensity = 0.9;
      grid = new THREE.GridHelper(32, 32, 0x6a7685, 0x808b96);
    } else {
      // Houdini neutral look-dev slate (high contrast for BOTH dark smoke & golden flames)
      scene.background.setHex(0x4b525c);
      scene.fog.color.setHex(0x4b525c);
      skyDomeMat.uniforms.uHor.value.setHex(0x5a616d);
      skyDomeMat.uniforms.uZen.value.setHex(0x414852);
      floorMat.color.setHex(0x454c56);
      hemi.intensity = 1.25; sun.intensity = 2.25; rimLight.intensity = 0.85;
      grid = new THREE.GridHelper(32, 64, 0x7a8594, 0x525a66);
    }
    grid.position.y = 0.004;
    scene.add(grid);
    const sel = $('#vfxBackdropSel');
    if (sel && sel.value !== mode) sel.value = mode;
  }

  // Test Collider Ball (Attributes sub-tab)
  const testColliderMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.65, 20, 16),
    new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x7c2d12, roughness: 0.35, metalness: 0.4, transparent: true, opacity: 0.88 })
  );
  testColliderMesh.visible = false;
  testColliderMesh.position.set(-4.5, 1.4, 0);
  scene.add(testColliderMesh);

  // Scene Roots per sub-tab
  const simGroup = new THREE.Group();
  const attrGroup = new THREE.Group();
  scene.add(simGroup, attrGroup);

  // Runtime caches
  const simParentObjects = new Map(); // parentId -> { root, helper, loadedMesh }
  const simEmitters = new Map();      // childId -> VfxEmitterInstance
  const attrParentObjects = new Map();// parentId -> { root, loadedMesh, controller }

  const setStatus = txt => { const el = $('#vfxHudStatus'); if (el) el.textContent = txt; };

  // ---- Build / Sync 3D Scene Objects ----
  function makeGeoHelper(layer) {
    const grp = new THREE.Group();
    const wireMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.45 });
    const fillMat = new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false });
    if (layer.shape === 'sphere') {
      const g = new THREE.SphereGeometry(Math.max(0.3, Number(layer.radius) || 2.5), 20, 14);
      grp.add(new THREE.Mesh(g, fillMat), new THREE.Mesh(g, wireMat));
      grp.position.y = Math.max(0.3, Number(layer.radius) || 2.5) * 0.4;
    } else if (layer.shape === 'rectangle') {
      const w = Math.max(0.5, Number(layer.width) || 6.0);
      const d = Math.max(0.5, Number(layer.depth) || 6.0);
      const h = Math.max(0.15, Number(layer.height) || 0.8);
      const g = new THREE.BoxGeometry(w, h, d);
      grp.add(new THREE.Mesh(g, fillMat), new THREE.Mesh(g, wireMat));
      grp.position.y = h * 0.5;
    } else if (layer.shape === 'freedraw' && Array.isArray(layer.polygon) && layer.polygon.length >= 3) {
      const pts3 = layer.polygon.map(p => new THREE.Vector3(p[0], 0.08, p[1]));
      pts3.push(pts3[0].clone());
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts3);
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x22d3ee }));
      grp.add(line);
      const shape = new THREE.Shape(layer.polygon.map(p => new THREE.Vector2(p[0], -p[1])));
      const polyGeo = new THREE.ShapeGeometry(shape);
      const polyMesh = new THREE.Mesh(polyGeo, fillMat);
      polyMesh.rotation.x = -Math.PI / 2;
      polyMesh.position.y = 0.05;
      grp.add(polyMesh);
    }
    return grp;
  }

  function updateHudStats() {
    const el = $('#vfxHudStats');
    if (!el) return;
    if (state.subtab === 'simulations') {
      let totalP = 0;
      let volCount = 0;
      let volLbl = '';
      for (const em of simEmitters.values()) {
        totalP += em.count || 0;
        if (em.hasVolume) { volCount++; volLbl = em.volumeLabel || '3D Volume'; }
      }
      const parts = [`Emitters: ${simEmitters.size}`];
      if (volCount) parts.push(`${volLbl}`);
      if (totalP > 0) parts.push(`${totalP.toLocaleString()} GPU pts`);
      el.textContent = parts.join(' · ');
    } else {
      const parent = state.attrLayers.find(l => l.id === state.selectedAttrParentId);
      const rec = parent && attrParentObjects.get(parent.id);
      const tris = rec?.controller?.getTotalTriangles?.() || 0;
      el.textContent = `Subdiv: L${parent?.subdivLevel ?? 0} · Mesh: ${tris.toLocaleString()} tris`;
    }
  }

  function syncSimScene() {
    // Clean old emitters
    for (const em of simEmitters.values()) {
      simGroup.remove(em.group);
      em.dispose();
    }
    simEmitters.clear();

    // Remove deleted parents
    const liveIds = new Set(state.simLayers.map(l => l.id));
    for (const [pid, rec] of simParentObjects.entries()) {
      if (!liveIds.has(pid)) {
        simGroup.remove(rec.root);
        simParentObjects.delete(pid);
      }
    }

    for (const layer of state.simLayers) {
      let rec = simParentObjects.get(layer.id);
      if (!rec) {
        const root = new THREE.Group();
        root.name = `sim_layer_${layer.id}`;
        simGroup.add(root);
        rec = { root, visual: null, customMesh: null, primKey: '' };
        simParentObjects.set(layer.id, rec);
      }
      rec.root.visible = !!layer.visible;
      rec.root.position.set(...(layer.position || [0, 0, 0]));
      rec.root.rotation.set(
        THREE.MathUtils.degToRad(layer.rotation?.[0] || 0),
        THREE.MathUtils.degToRad(layer.rotation?.[1] || 0),
        THREE.MathUtils.degToRad(layer.rotation?.[2] || 0)
      );
      rec.root.scale.set(...(layer.scale || [1, 1, 1]));

      // Rebuild visual representation (object primitive OR geometric shape helper)
      const visKey = layer.type === 'object'
        ? (rec.customMesh ? 'custom' : `prim:${layer.primitive || 'fountain'}`)
        : layer.type === 'geometry'
          ? `geo:${layer.shape}:${layer.radius}:${layer.width}:${layer.depth}:${layer.height}:${JSON.stringify(layer.polygon || [])}`
          : 'global';

      if (rec.primKey !== visKey) {
        if (rec.visual) { rec.root.remove(rec.visual); rec.visual = null; }
        if (layer.type === 'object') {
          rec.visual = rec.customMesh ? rec.customMesh : createPrimitiveObject(THREE, layer.primitive || 'fountain');
          rec.root.add(rec.visual);
        } else if (layer.type === 'geometry') {
          rec.visual = makeGeoHelper(layer);
          rec.root.add(rec.visual);
        }
        rec.primKey = visKey;
      }

      // Build child emitters
      for (const child of layer.children) {
        if (!layer.visible || !child.enabled) continue;
        const em = new VfxEmitterInstance(THREE, child.presetId, child.params, {
          type: layer.type,
          shape: layer.shape,
          position: layer.position,
          rotation: layer.rotation,
          scale: layer.scale,
          radius: layer.radius,
          width: layer.width,
          depth: layer.depth,
          height: layer.height,
          polygon: layer.polygon,
        });
        simGroup.add(em.group);
        simEmitters.set(child.id, em);
      }
    }
    updateHudStats();
  }

  function syncAttrScene() {
    const liveIds = new Set(state.attrLayers.map(l => l.id));
    for (const [pid, rec] of attrParentObjects.entries()) {
      if (!liveIds.has(pid)) {
        rec.controller?.dispose();
        attrGroup.remove(rec.root);
        attrParentObjects.delete(pid);
      }
    }

    for (const layer of state.attrLayers) {
      let rec = attrParentObjects.get(layer.id);
      if (!rec) {
        const root = new THREE.Group();
        root.name = `attr_layer_${layer.id}`;
        attrGroup.add(root);
        rec = { root, visual: null, customMesh: null, primKey: '', controller: null };
        attrParentObjects.set(layer.id, rec);
      }
      rec.root.visible = !!layer.visible;
      rec.root.position.set(...(layer.position || [0, 0, 0]));
      rec.root.rotation.set(
        THREE.MathUtils.degToRad(layer.rotation?.[0] || 0),
        THREE.MathUtils.degToRad(layer.rotation?.[1] || 0),
        THREE.MathUtils.degToRad(layer.rotation?.[2] || 0)
      );
      rec.root.scale.set(...(layer.scale || [1, 1, 1]));

      const visKey = rec.customMesh ? 'custom' : `prim:${layer.primitive || 'tree'}`;
      if (rec.primKey !== visKey) {
        rec.controller?.dispose();
        rec.controller = null;
        if (rec.visual) { rec.root.remove(rec.visual); rec.visual = null; }
        rec.visual = rec.customMesh ? rec.customMesh : createPrimitiveObject(THREE, layer.primitive || 'tree');
        rec.root.add(rec.visual);
        rec.primKey = visKey;
      }

      if (!rec.controller) {
        rec.controller = new AttrSimController(THREE, rec.visual, {
          subdivLevel: layer.subdivLevel,
          showGreenWireframe: layer.showGreenWireframe,
          effects: layer.children,
          bakeConfig: state.bakeConfig,
        });
      } else {
        rec.controller.effects = layer.children;
        rec.controller.bakeConfig = { ...state.bakeConfig };
        if (rec.controller.subdivLevel !== layer.subdivLevel) {
          rec.controller.setSubdivision(layer.subdivLevel, layer.showGreenWireframe);
          layer.isBaked = false;
          layer.bakeSummary = '';
        } else {
          rec.controller.setWireframeVisible(layer.showGreenWireframe);
        }
        rec.controller._buildFractureClusters();
      }
    }
    updateHudStats();
  }

  function syncActiveSubtabVisibility() {
    simGroup.visible = state.subtab === 'simulations';
    attrGroup.visible = state.subtab === 'attributes';
    testColliderMesh.visible = state.subtab === 'attributes' && state.testColliderOn;
    updateHudStats();
  }

  // ---- Load Uploaded 3D Mesh (GLB / OBJ / FBX) into a Parent Layer ----
  async function loadMeshIntoLayer(layerId, file) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const url = URL.createObjectURL(file);
    try {
      let obj = null;
      if (ext === 'glb' || ext === 'gltf') {
        const gltf = await new Promise((res, rej) => new GLTFLoader().load(url, res, undefined, rej));
        obj = gltf.scene;
      } else if (ext === 'obj') {
        const txt = await file.text();
        const verts = [], pos = [];
        for (const line of txt.split(/\r?\n/)) {
          const p = line.trim().split(/\s+/);
          if (p[0] === 'v' && p.length >= 4) verts.push([+p[1], +p[2], +p[3]]);
          else if (p[0] === 'f' && p.length >= 4) {
            const idxs = p.slice(1).map(tok => { const i = parseInt(tok.split('/')[0], 10); return i < 0 ? verts.length + i : i - 1; });
            for (let k = 1; k + 1 < idxs.length; k++) {
              for (const idx of [idxs[0], idxs[k], idxs[k + 1]]) {
                const v = verts[idx];
                if (v) pos.push(v[0], v[1], v[2]);
              }
            }
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.computeVertexNormals();
        obj = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xaab4bf, roughness: 0.7 }));
      } else {
        throw new Error('Supported formats: GLB, GLTF, OBJ');
      }
      // Normalize scale to ~3.2m max dimension & seat on ground y=0
      const box = new THREE.Box3().setFromObject(obj);
      const sz = box.getSize(new THREE.Vector3());
      const maxD = Math.max(sz.x, sz.y, sz.z, 0.01);
      const sc = 3.2 / maxD;
      obj.scale.multiplyScalar(sc);
      const box2 = new THREE.Box3().setFromObject(obj);
      const ctr = box2.getCenter(new THREE.Vector3());
      obj.position.set(-ctr.x, -box2.min.y, -ctr.z);
      const wrapper = new THREE.Group();
      wrapper.add(obj);

      if (state.subtab === 'simulations') {
        const layer = state.simLayers.find(l => l.id === layerId);
        if (layer) {
          layer.name = file.name.replace(/\.[^.]+$/, '');
          layer.meshFile = file;
          let rec = simParentObjects.get(layer.id);
          if (!rec) { syncSimScene(); rec = simParentObjects.get(layer.id); }
          rec.customMesh = wrapper;
          rec.primKey = '';
          syncSimScene();
        }
      } else {
        const layer = state.attrLayers.find(l => l.id === layerId);
        if (layer) {
          layer.name = file.name.replace(/\.[^.]+$/, '');
          layer.meshFile = file;
          let rec = attrParentObjects.get(layer.id);
          if (!rec) { syncAttrScene(); rec = attrParentObjects.get(layer.id); }
          rec.customMesh = wrapper;
          rec.primKey = '';
          syncAttrScene();
        }
      }
      renderAllUI();
      setStatus(`Loaded ${file.name}`);
    } catch (err) {
      setStatus(`Load failed: ${err.message}`);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  fileInput.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (f && pendingUploadLayerId) loadMeshIntoLayer(pendingUploadLayerId, f);
  });

  // ---- Free-Draw Polygon Click on Viewport Ground Plane ----
  const raycaster = new THREE.Raycaster();
  const mouseNdc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  renderer.domElement.addEventListener('pointerdown', e => {
    if (!state.freeDrawActive || state.subtab !== 'simulations' || e.button !== 0) return;
    const parent = state.simLayers.find(l => l.id === state.selectedSimParentId);
    if (!parent || parent.type !== 'geometry' || parent.shape !== 'freedraw') return;
    const rect = renderer.domElement.getBoundingClientRect();
    mouseNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouseNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(mouseNdc, camera);
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, hit)) {
      if (!Array.isArray(parent.polygon)) parent.polygon = [];
      parent.polygon.push([Number(hit.x.toFixed(2)), Number(hit.z.toFixed(2))]);
      syncSimScene();
      renderProps();
      setStatus(`Free-Draw point #${parent.polygon.length} added (${hit.x.toFixed(1)}, ${hit.z.toFixed(1)})`);
    }
  });

  // ---- Add Child Preset to a Parent Layer (via Drag & Drop or + button) ----
  function addPresetToParent(presetId, targetParentId = null) {
    if (state.subtab === 'simulations') {
      const preset = VFX_PRESET_MAP[presetId];
      if (!preset) return;
      let parent = state.simLayers.find(l => l.id === (targetParentId || state.selectedSimParentId));
      if (!parent) {
        // Auto-create appropriate parent layer type if none exists
        parent = createSimParentLayer(preset.recommendedParent || 'object', preset.name + ' Layer');
        if (parent.type === 'object' && preset.defaultPrimitive) {
          parent.primitive = preset.defaultPrimitive;
        }
      } else if (parent.type === 'object' && !parent.children.length && !parent.meshFile && preset.defaultPrimitive) {
        parent.primitive = preset.defaultPrimitive;
      }
      const child = {
        id: uid('simfx'),
        presetId: preset.id,
        name: preset.name,
        enabled: true,
        params: { ...preset.defaults },
      };
      parent.children.push(child);
      state.selectedSimParentId = parent.id;
      state.selectedSimChildId = child.id;
      syncSimScene();
      renderAllUI();
      setStatus(`Added "${preset.name}" → ${parent.name}`);
    } else {
      const preset = ATTR_PRESET_MAP[presetId];
      if (!preset) return;
      let parent = state.attrLayers.find(l => l.id === (targetParentId || state.selectedAttrParentId));
      if (!parent) {
        parent = createAttrParentLayer('Simulated Object');
      }
      const child = {
        id: uid('attrfx'),
        presetId: preset.id,
        name: preset.name,
        enabled: true,
        params: { ...preset.defaults },
      };
      parent.children.push(child);
      parent.isBaked = false;
      parent.bakeSummary = '';
      state.selectedAttrParentId = parent.id;
      state.selectedAttrChildId = child.id;
      syncAttrScene();
      renderAllUI();
      setStatus(`Added "${preset.name}" → ${parent.name}`);
    }
  }

  function createSimParentLayer(type = 'object', customName = '') {
    const id = uid('simpar');
    const layer = type === 'global'
      ? { id, type: 'global', name: customName || 'Global Camera-Frustum', visible: true, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], children: [] }
      : type === 'geometry'
        ? { id, type: 'geometry', name: customName || 'Geometrical Area', visible: true, shape: 'rectangle', radius: 2.8, width: 6.0, depth: 6.0, height: 0.6, polygon: [[-2.5, -2.0], [2.5, -2.0], [3.0, 2.2], [-2.0, 2.5]], position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], children: [] }
        : { id, type: 'object', name: customName || 'Object Layer', visible: true, primitive: 'torch', meshFile: null, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], children: [] };
    state.simLayers.push(layer);
    state.selectedSimParentId = id;
    state.selectedSimChildId = null;
    syncSimScene();
    renderAllUI();
    return layer;
  }

  function createAttrParentLayer(customName = '') {
    const id = uid('attrpar');
    const layer = {
      id, type: 'object', name: customName || 'Object Layer', visible: true,
      primitive: 'wall', meshFile: null, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
      subdivLevel: 1, showGreenWireframe: true, detectSceneColliders: true,
      isBaked: false, bakeSummary: '', children: [],
    };
    state.attrLayers.push(layer);
    state.selectedAttrParentId = id;
    state.selectedAttrChildId = null;
    syncAttrScene();
    renderAllUI();
    return layer;
  }

  // ---- Drag & Drop onto Viewport ----
  stageEl.addEventListener('dragover', e => { e.preventDefault(); stageEl.classList.add('drag-over'); });
  stageEl.addEventListener('dragleave', () => stageEl.classList.remove('drag-over'));
  stageEl.addEventListener('drop', e => {
    e.preventDefault();
    stageEl.classList.remove('drag-over');
    const pid = e.dataTransfer?.getData('text/rta-vfx-preset');
    if (pid) addPresetToParent(pid);
  });

  // ---- Render Left Preset Library ----
  function renderPresetLibrary() {
    const listEl = $('#vfxPresetList');
    const isSim = state.subtab === 'simulations';
    const cats = isSim ? VFX_CATEGORIES : ATTR_CATEGORIES;
    const presets = isSim ? VFX_PRESETS : ATTR_PRESETS;
    const q = state.search.trim().toLowerCase();
    $('#vfxLeftTitle').textContent = isSim ? 'VFX Presets Library' : 'Attributes Physics Library';
    const filtered = q ? presets.filter(p => (p.name + ' ' + p.desc + ' ' + p.category).toLowerCase().includes(q)) : presets;
    $('#vfxPresetCount').textContent = String(filtered.length);

    let html = '';
    for (const cat of cats) {
      const items = filtered.filter(p => p.category === cat.id);
      if (!items.length) continue;
      html += `<div class="vfx-cat"><div class="vfx-cat-h"><span>${cat.icon}</span><span>${esc(cat.label)}</span></div>`;
      for (const p of items) {
        html += `
          <div class="vfx-preset-card" draggable="true" data-preset-id="${esc(p.id)}" title="Drag onto a layer or click + to apply">
            <div style="min-width:0">
              <div class="vfx-preset-title">${esc(p.name)}</div>
              <div class="vfx-preset-desc">${esc(p.desc)}</div>
            </div>
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex-shrink:0">
              <span class="vfx-badge">${esc(p.badge)}</span>
              <button type="button" class="vfx-btn sm primary" data-quick-add="${esc(p.id)}">+ Add</button>
            </div>
          </div>`;
      }
      html += `</div>`;
    }
    listEl.innerHTML = html || '<div style="padding:14px;color:#748ba3;text-align:center">No matching presets</div>';

    listEl.querySelectorAll('.vfx-preset-card').forEach(card => {
      card.addEventListener('dragstart', e => {
        e.dataTransfer.setData('text/rta-vfx-preset', card.dataset.presetId);
        e.dataTransfer.effectAllowed = 'copy';
      });
    });
    listEl.querySelectorAll('[data-quick-add]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        addPresetToParent(btn.dataset.quickAdd);
      });
    });
  }

  // ---- Render Right Top: Layer Hierarchy ----
  function renderLayers() {
    const isSim = state.subtab === 'simulations';
    const addBar = $('#vfxLayerAddBar');
    const listEl = $('#vfxLayersList');
    const layers = isSim ? state.simLayers : state.attrLayers;
    const selPid = isSim ? state.selectedSimParentId : state.selectedAttrParentId;
    const selCid = isSim ? state.selectedSimChildId : state.selectedAttrChildId;
    $('#vfxLayerCount').textContent = String(layers.length);

    if (isSim) {
      addBar.innerHTML = `
        <button type="button" class="vfx-btn sm primary" id="vfxAddObjLayer">+ Object Layer</button>
        <button type="button" class="vfx-btn sm" id="vfxAddGeoLayer">+ Geometrical</button>
        <button type="button" class="vfx-btn sm" id="vfxAddGlobalLayer">+ Global (Camera)</button>
      `;
      $('#vfxAddObjLayer').onclick = () => createSimParentLayer('object');
      $('#vfxAddGeoLayer').onclick = () => createSimParentLayer('geometry');
      $('#vfxAddGlobalLayer').onclick = () => createSimParentLayer('global');
    } else {
      addBar.innerHTML = `
        <button type="button" class="vfx-btn sm primary" id="vfxAddAttrObjLayer">+ Object Layer</button>
      `;
      $('#vfxAddAttrObjLayer').onclick = () => createAttrParentLayer();
    }

    const typeIcon = t => t === 'object' ? '📦' : t === 'geometry' ? '📐' : '🌐';
    const typeLabel = t => t === 'object' ? 'Object' : t === 'geometry' ? 'Area' : 'Global';

    listEl.innerHTML = layers.map(l => {
      const pSel = l.id === selPid && !selCid;
      const childrenHtml = l.children.length
        ? l.children.map(c => `
            <div class="vfx-child-row ${c.id === selCid ? 'selected' : ''}" data-parent-id="${esc(l.id)}" data-child-id="${esc(c.id)}">
              <div style="display:flex;align-items:center;gap:6px;min-width:0">
                <input type="checkbox" ${c.enabled ? 'checked' : ''} data-toggle-child="${esc(c.id)}" data-pid="${esc(l.id)}" title="Enable/Disable">
                <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.name)}</span>
              </div>
              <button type="button" class="vfx-btn sm danger" data-del-child="${esc(c.id)}" data-pid="${esc(l.id)}" title="Remove">×</button>
            </div>`).join('')
        : `<div class="vfx-child-drop-empty">Drag &amp; drop a preset here</div>`;

      return `
        <div class="vfx-parent-card ${pSel ? 'selected' : ''}" data-drop-parent="${esc(l.id)}">
          <div class="vfx-parent-row" data-select-parent="${esc(l.id)}">
            <div style="display:flex;align-items:center;gap:6px;min-width:0">
              <input type="checkbox" ${l.visible ? 'checked' : ''} data-toggle-parent="${esc(l.id)}" title="Show/Hide Layer">
              <span>${typeIcon(l.type)}</span>
              <span class="vfx-parent-name">${esc(l.name)}</span>
              <span class="vfx-badge ${l.isBaked ? 'green' : ''}">${l.isBaked ? 'Baked' : typeLabel(l.type)}</span>
            </div>
            <button type="button" class="vfx-btn sm danger" data-del-parent="${esc(l.id)}" title="Delete Layer">×</button>
          </div>
          <div class="vfx-children">${childrenHtml}</div>
        </div>`;
    }).join('');

    // Wire events
    listEl.querySelectorAll('[data-drop-parent]').forEach(card => {
      const pid = card.dataset.dropParent;
      card.addEventListener('dragover', e => { e.preventDefault(); card.classList.add('drop-hover'); });
      card.addEventListener('dragleave', () => card.classList.remove('drop-hover'));
      card.addEventListener('drop', e => {
        e.preventDefault();
        card.classList.remove('drop-hover');
        const presetId = e.dataTransfer?.getData('text/rta-vfx-preset');
        if (presetId) addPresetToParent(presetId, pid);
      });
    });

    listEl.querySelectorAll('[data-select-parent]').forEach(row => {
      row.addEventListener('click', e => {
        if (e.target.closest('input,button')) return;
        if (isSim) { state.selectedSimParentId = row.dataset.selectParent; state.selectedSimChildId = null; }
        else { state.selectedAttrParentId = row.dataset.selectParent; state.selectedAttrChildId = null; }
        renderLayers(); renderProps(); renderViewportTools();
      });
    });

    listEl.querySelectorAll('[data-child-id]').forEach(row => {
      row.addEventListener('click', e => {
        if (e.target.closest('input,button')) return;
        if (isSim) { state.selectedSimParentId = row.dataset.parentId; state.selectedSimChildId = row.dataset.childId; }
        else { state.selectedAttrParentId = row.dataset.parentId; state.selectedAttrChildId = row.dataset.childId; }
        renderLayers(); renderProps(); renderViewportTools();
      });
    });

    listEl.querySelectorAll('[data-toggle-parent]').forEach(cb => {
      cb.addEventListener('change', () => {
        const l = layers.find(x => x.id === cb.dataset.toggleParent);
        if (l) { l.visible = cb.checked; isSim ? syncSimScene() : syncAttrScene(); }
      });
    });
    listEl.querySelectorAll('[data-toggle-child]').forEach(cb => {
      cb.addEventListener('change', () => {
        const l = layers.find(x => x.id === cb.dataset.pid);
        const c = l?.children.find(x => x.id === cb.dataset.toggleChild);
        if (c) { c.enabled = cb.checked; isSim ? syncSimScene() : syncAttrScene(); }
      });
    });
    listEl.querySelectorAll('[data-del-parent]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = layers.findIndex(x => x.id === btn.dataset.delParent);
        if (idx >= 0) layers.splice(idx, 1);
        isSim ? syncSimScene() : syncAttrScene();
        renderAllUI();
      });
    });
    listEl.querySelectorAll('[data-del-child]').forEach(btn => {
      btn.addEventListener('click', () => {
        const l = layers.find(x => x.id === btn.dataset.pid);
        if (l) l.children = l.children.filter(c => c.id !== btn.dataset.delChild);
        isSim ? syncSimScene() : syncAttrScene();
        renderAllUI();
      });
    });
  }

  // ---- Render Right Bottom: Properties Panel ----
  function renderProps() {
    const body = $('#vfxPropsBody');
    const titleEl = $('#vfxPropsTitle');
    const isSim = state.subtab === 'simulations';
    const layers = isSim ? state.simLayers : state.attrLayers;
    const pid = isSim ? state.selectedSimParentId : state.selectedAttrParentId;
    const cid = isSim ? state.selectedSimChildId : state.selectedAttrChildId;
    const parent = layers.find(l => l.id === pid);
    const child = parent?.children.find(c => c.id === cid);

    if (!parent) {
      titleEl.textContent = 'Properties';
      body.innerHTML = '<div style="color:#6d839a;padding:12px 4px">Select a parent layer or embedded simulation to edit its properties.</div>';
      return;
    }

    const slider = (key, label, val, min, max, step) => `
      <div class="vfx-field">
        <label>${label}</label>
        <input type="range" data-prop="${key}" min="${min}" max="${max}" step="${step}" value="${Number(val) || 0}">
        <span class="vfx-val" data-val-for="${key}">${Number(val).toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0)}</span>
      </div>`;

    if (child) {
      titleEl.textContent = `Preset · ${child.name}`;
      const p = child.params;
      if (isSim) {
        const presetMeta = VFX_PRESET_MAP[child.presetId] || {};
        const solver = presetMeta.solver || (presetMeta.gpuFlip ? 'gpu_flip' : 'gpu_field_particles');
        const isPyro = solver === 'gpu_pyro';
        const isFlip = solver === 'gpu_flip';
        const isInst = solver === 'gpu_instanced_3d';
        const solverTitle = isPyro ? '3D Volumetric Ray-Marched Pyro Solver'
          : isFlip ? 'GPU FLIP + POP Replicator Fluid Solver'
          : solver === 'gpu_puddles' ? 'Wave-Packet Wet Puddle Solver'
          : solver === 'gpu_streaks' ? 'Velocity-Aligned Streak Ribbon Solver'
          : isInst ? '3D Instanced Geometry Solver'
          : 'GPU Field &amp; Shader Solver';

        body.innerHTML = isPyro ? `
          <div class="vfx-prop-grp">
            <div class="vfx-prop-grp-h">${solverTitle}</div>
            ${slider('opacity', 'Flame / Density', p.opacity ?? 1.15, 0.1, 2.5, 0.05)}
            ${slider('speed', 'Rise / Buoyancy', p.speed ?? 1.5, 0.1, 4.0, 0.05)}
            ${slider('turbulence', 'Turbulence / Curl', p.turbulence ?? 1.25, 0.1, 3.0, 0.05)}
            ${slider('smokeDensity', 'Smoke Amount', p.smokeDensity ?? 0.9, 0.0, 2.2, 0.05)}
            ${slider('temperature', 'Flame Temperature', p.temperature ?? 1.15, 0.0, 2.0, 0.05)}
            ${slider('size', 'Volume Scale', p.size ?? 1.0, 0.4, 2.5, 0.05)}
            ${slider('life', 'Burst Cycle (s)', p.life ?? 2.0, 0.8, 8.0, 0.1)}
            ${slider('particleCount', 'Micro-Embers / Grit', p.particleCount ?? 0, 0, 28000, 500)}
          </div>
          <div class="vfx-prop-grp">
            <div class="vfx-prop-grp-h">Wind &amp; Tint</div>
            ${slider('windX', 'Wind X', p.windX ?? -0.4, -10, 10, 0.1)}
            ${slider('windZ', 'Wind Z', p.windZ ?? 0.1, -10, 10, 0.1)}
            <div class="vfx-field"><label>Highlight Tint</label><input type="color" data-prop="colorStart" value="${esc(p.colorStart || '#fff7cf')}"></div>
            <div class="vfx-field"><label>Smoke / Shadow</label><input type="color" data-prop="colorEnd" value="${esc(p.colorEnd || '#2a2420')}"></div>
          </div>
        ` : `
          <div class="vfx-prop-grp">
            <div class="vfx-prop-grp-h">${solverTitle}</div>
            ${isFlip ? `
              <div class="vfx-field">
                <label>Render Style</label>
                <select data-prop="renderStyle">
                  <option value="realistic" ${p.renderStyle !== 'velocity' ? 'selected' : ''}>Realistic Whitewater</option>
                  <option value="velocity" ${p.renderStyle === 'velocity' ? 'selected' : ''}>Houdini FLIP Velocity (Blue/Cyan)</option>
                </select>
              </div>` : ''}
            ${isFlip
              ? slider('particleCount', 'Particle Count', p.particleCount ?? 48000, 8000, 65000, 1000)
              : isInst
                ? slider('particleCount', '3D Instances', p.particleCount ?? 4000, 200, 8000, 200)
                : slider('particleCount', 'GPU Count', p.particleCount ?? 10000, 500, 35000, 500)}
            ${slider('speed', 'Velocity', p.speed ?? 2.5, 0, 22, 0.1)}
            ${slider('gravity', 'Gravity', p.gravity ?? 0, -5, 16, 0.2)}
            ${isFlip ? slider('drag', 'Air Drag', p.drag ?? 0.52, 0.05, 1.5, 0.02) : ''}
            ${slider('spread', 'Spread / Cone', p.spread ?? 0.4, 0.02, 3.0, 0.02)}
            ${slider('life', 'Lifetime (s)', p.life ?? 1.5, 0.3, 6.0, 0.1)}
            ${slider('turbulence', 'Curl Turbulence', p.turbulence ?? 0.8, 0, 4.0, 0.05)}
            ${slider('offsetY', 'Nozzle Height', p.offsetY ?? 0.5, -2, 6, 0.05)}
            ${slider('spawnRadius', 'Spawn Radius', p.spawnRadius ?? 0.5, 0.05, 8.0, 0.05)}
          </div>
          <div class="vfx-prop-grp">
            <div class="vfx-prop-grp-h">Appearance &amp; Wind</div>
            ${slider('size', 'Scale / Size', p.size ?? 1.0, 0.1, 3.0, 0.05)}
            ${slider('opacity', 'Opacity', p.opacity ?? 0.88, 0.05, 1.0, 0.02)}
            ${slider('windX', 'Wind X', p.windX ?? 0, -12, 12, 0.2)}
            ${slider('windZ', 'Wind Z', p.windZ ?? 0, -12, 12, 0.2)}
            ${!isFlip ? `
              <div class="vfx-field"><label>Start Color</label><input type="color" data-prop="colorStart" value="${esc(p.colorStart || '#ffffff')}"></div>
              <div class="vfx-field"><label>End Color</label><input type="color" data-prop="colorEnd" value="${esc(p.colorEnd || '#88ccff')}"></div>
            ` : ''}
          </div>
          ${parent.type === 'global' ? `
            <div class="vfx-prop-grp">
              <div class="vfx-prop-grp-h">Camera-Frustum Volume</div>
              ${slider('frustumWidth', 'Frustum Width', p.frustumWidth ?? 28, 10, 80, 2)}
              ${slider('frustumHeight', 'Frustum Height', p.frustumHeight ?? 16, 8, 50, 2)}
              ${slider('frustumDepth', 'Frustum Depth', p.frustumDepth ?? 26, 10, 80, 2)}
            </div>` : ''}
        `;
      } else {
        const preset = ATTR_PRESET_MAP[child.presetId];
        const mode = preset?.mode || 'deform';
        body.innerHTML = mode === 'fracture' ? `
          <div class="vfx-prop-grp">
            <div class="vfx-prop-grp-h">Destruction &amp; Fracture (Solid 3D BSP)</div>
            ${slider('chunkCount', 'Solid Chunks', p.chunkCount ?? 28, 6, 52, 2)}
            ${slider('impactForce', 'Impact Force', p.impactForce ?? 6.2, 1, 20, 0.5)}
            ${slider('gravity', 'Gravity', p.gravity ?? 11.8, 1, 22, 0.5)}
            ${slider('angularSpin', 'Shard Spin', p.angularSpin ?? 3.2, 0, 10, 0.2)}
            ${slider('bounciness', 'Bounciness', p.bounciness ?? 0.28, 0, 0.9, 0.02)}
            ${slider('triggerTime', 'Auto Trigger (s)', p.triggerTime ?? 0.35, 0, 4.0, 0.05)}
            <div class="vfx-field"><label>React to Colliders</label><input type="checkbox" data-prop="reactToColliders" ${p.reactToColliders !== false ? 'checked' : ''}></div>
            ${slider('colliderRadius', 'Impact Radius', p.colliderRadius ?? 1.4, 0.3, 4.0, 0.1)}
          </div>
        ` : mode === 'rigid' ? `
          <div class="vfx-prop-grp">
            <div class="vfx-prop-grp-h">Rigid Body Dynamics</div>
            ${slider('dropHeight', 'Drop Height (m)', p.dropHeight ?? 3.2, 0.2, 12, 0.2)}
            ${slider('gravity', 'Gravity', p.gravity ?? 11.0, 1, 22, 0.5)}
            ${slider('bounciness', 'Bounciness', p.bounciness ?? 0.58, 0, 0.95, 0.02)}
            <div class="vfx-field"><label>React to Colliders</label><input type="checkbox" data-prop="reactToColliders" ${p.reactToColliders !== false ? 'checked' : ''}></div>
          </div>
        ` : `
          <div class="vfx-prop-grp">
            <div class="vfx-prop-grp-h">Wind &amp; Deformation</div>
            ${slider('windStrength', 'Wind Strength', p.windStrength ?? 1.15, 0, 3.5, 0.05)}
            ${slider('windFreq', 'Frequency', p.windFreq ?? 1.8, 0.2, 8.0, 0.1)}
            ${slider('gustiness', 'Gustiness', p.gustiness ?? 0.55, 0, 1.5, 0.05)}
            ${slider('windDirDeg', 'Wind Angle (°)', p.windDirDeg ?? 30, 0, 360, 5)}
            ${slider('stiffness', 'Stiffness', p.stiffness ?? 0.35, 0.05, 0.95, 0.05)}
            ${slider('flutterAmp', 'Flutter / Detail', p.flutterAmp ?? 0.08, 0, 0.4, 0.01)}
            <div class="vfx-field"><label>React to Colliders</label><input type="checkbox" data-prop="reactToColliders" ${p.reactToColliders !== false ? 'checked' : ''}></div>
          </div>
        `;
      }

      body.querySelectorAll('[data-prop]').forEach(inp => {
        const key = inp.dataset.prop;
        const handler = () => {
          const val = inp.type === 'checkbox' ? inp.checked : (inp.type === 'color' || inp.tagName === 'SELECT' ? inp.value : Number(inp.value));
          child.params[key] = val;
          const vEl = body.querySelector(`[data-val-for="${key}"]`);
          if (vEl && typeof val === 'number') vEl.textContent = val.toFixed(Number(inp.step) < 0.1 ? 2 : Number(inp.step) < 1 ? 1 : 0);
          if (isSim) {
            const em = simEmitters.get(child.id);
            if (em) em.updateConfig({ [key]: val });
          } else {
            parent.isBaked = false;
            const rec = attrParentObjects.get(parent.id);
            rec?.controller?._buildFractureClusters();
          }
        };
        inp.addEventListener(inp.type === 'range' ? 'input' : 'change', handler);
      });
      return;
    }

    // ---- Parent Layer Properties ----
    titleEl.textContent = `Layer · ${parent.name}`;
    const pos = parent.position || [0, 0, 0];
    const rot = parent.rotation || [0, 0, 0];
    const scl = parent.scale || [1, 1, 1];

    const transformBlock = `
      <div class="vfx-prop-grp">
        <div class="vfx-prop-grp-h">Layer Info &amp; Transform</div>
        <div class="vfx-field"><label>Layer Name</label><input type="text" id="vfxLayerNameInp" value="${esc(parent.name)}"></div>
        <div class="vfx-field"><label>Position XYZ</label><div class="vfx-vec3">
          <input type="number" step="0.2" data-vec="position:0" value="${pos[0]}">
          <input type="number" step="0.2" data-vec="position:1" value="${pos[1]}">
          <input type="number" step="0.2" data-vec="position:2" value="${pos[2]}">
        </div></div>
        <div class="vfx-field"><label>Rotation (°)</label><div class="vfx-vec3">
          <input type="number" step="5" data-vec="rotation:0" value="${rot[0]}">
          <input type="number" step="5" data-vec="rotation:1" value="${rot[1]}">
          <input type="number" step="5" data-vec="rotation:2" value="${rot[2]}">
        </div></div>
        <div class="vfx-field"><label>Scale XYZ</label><div class="vfx-vec3">
          <input type="number" step="0.1" data-vec="scale:0" value="${scl[0]}">
          <input type="number" step="0.1" data-vec="scale:1" value="${scl[1]}">
          <input type="number" step="0.1" data-vec="scale:2" value="${scl[2]}">
        </div></div>
      </div>`;

    let extraBlock = '';
    if (parent.type === 'object') {
      extraBlock += `
        <div class="vfx-prop-grp">
          <div class="vfx-prop-grp-h">3D Object Source</div>
          <div class="vfx-field">
            <label>Built-in Mesh</label>
            <select id="vfxPrimSel">
              <option value="burning_log" ${parent.primitive === 'burning_log' ? 'selected' : ''}>Charred Burning Log</option>
              <option value="fountain" ${parent.primitive === 'fountain' ? 'selected' : ''}>Tiered Fountain</option>
              <option value="waterfall_cliff" ${parent.primitive === 'waterfall_cliff' ? 'selected' : ''}>Waterfall Cliff &amp; Basin</option>
              <option value="tree" ${parent.primitive === 'tree' ? 'selected' : ''}>Courtyard Tree</option>
              <option value="wall" ${parent.primitive === 'wall' ? 'selected' : ''}>Masonry Wall</option>
              <option value="glass_pane" ${parent.primitive === 'glass_pane' ? 'selected' : ''}>Architectural Glass Panel</option>
              <option value="flag" ${parent.primitive === 'flag' ? 'selected' : ''}>Cloth Flag &amp; Pole</option>
              <option value="torch" ${parent.primitive === 'torch' ? 'selected' : ''}>Architectural Torch</option>
              <option value="box" ${parent.primitive === 'box' ? 'selected' : ''}>Test Cube</option>
            </select>
          </div>
          <div style="display:flex;gap:6px;margin-top:4px">
            <button type="button" class="vfx-btn sm primary" id="vfxUploadMeshBtn" style="flex:1">📂 Upload Object (GLB/OBJ/FBX)</button>
          </div>
        </div>`;
    } else if (parent.type === 'geometry') {
      extraBlock += `
        <div class="vfx-prop-grp">
          <div class="vfx-prop-grp-h">Geometrical Emission Area</div>
          <div class="vfx-field">
            <label>Shape Type</label>
            <select id="vfxGeoShapeSel">
              <option value="sphere" ${parent.shape === 'sphere' ? 'selected' : ''}>Sphere Volume</option>
              <option value="rectangle" ${parent.shape === 'rectangle' ? 'selected' : ''}>Rectangle / Box</option>
              <option value="freedraw" ${parent.shape === 'freedraw' ? 'selected' : ''}>Free-Draw Polygon</option>
            </select>
          </div>
          ${parent.shape === 'sphere' ? slider('radius', 'Sphere Radius', parent.radius ?? 2.8, 0.5, 16, 0.2) : ''}
          ${parent.shape === 'rectangle' ? slider('width', 'Width (X)', parent.width ?? 6, 0.5, 24, 0.2) + slider('depth', 'Depth (Z)', parent.depth ?? 6, 0.5, 24, 0.2) + slider('height', 'Height (Y)', parent.height ?? 0.6, 0.1, 8, 0.1) : ''}
          ${parent.shape === 'freedraw' ? `
            <div style="display:flex;gap:6px;margin-top:4px">
              <button type="button" class="vfx-btn sm ${state.freeDrawActive ? 'active' : 'primary'}" id="vfxToggleFreeDraw" style="flex:1">${state.freeDrawActive ? '✓ Drawing (Click Viewport)' : '✏️ Draw Area on Floor'}</button>
              <button type="button" class="vfx-btn sm danger" id="vfxClearFreeDraw">Clear</button>
            </div>
            <div style="font-size:11px;color:#8aa2b8;margin-top:4px">Polygon points: ${(parent.polygon || []).length}</div>` : ''}
        </div>`;
    } else if (parent.type === 'global') {
      extraBlock += `
        <div class="vfx-prop-grp">
          <div class="vfx-prop-grp-h">Camera-Frustum Global Mode</div>
          <div style="font-size:11.5px;color:#9bc0dc;line-height:1.4">
            Global VFX layers simulate <b>strictly inside the active camera's view frustum</b> (zero wasted particles behind the camera), keeping browser performance smooth even in large scenes.
          </div>
        </div>`;
    }

    if (!isSim) {
      const rec = attrParentObjects.get(parent.id);
      const triCount = rec?.controller?.getTotalTriangles?.() || 0;
      const sceneCols = get3DSceneColliderList();
      extraBlock += `
        <div class="vfx-prop-grp">
          <div class="vfx-prop-grp-h">Geometry Density &amp; Wireframe</div>
          ${slider('subdivLevel', 'Subdivision Density', parent.subdivLevel ?? 1, 0, 3, 1)}
          <div class="vfx-field"><label>Green Wireframe</label><input type="checkbox" id="vfxGreenWireChk" ${parent.showGreenWireframe ? 'checked' : ''}></div>
          <div style="font-size:11px;color:#86efac;margin-top:2px">Active Mesh Triangles: <b>${triCount.toLocaleString()}</b> tris</div>
        </div>
        <div class="vfx-prop-grp">
          <div class="vfx-prop-grp-h">Scene Collider Detection</div>
          <div class="vfx-field"><label>Detect 3D Colliders</label><input type="checkbox" id="vfxDetectColChk" ${parent.detectSceneColliders !== false ? 'checked' : ''}></div>
          <div style="font-size:11px;color:#8aa2b8;margin-bottom:5px">Detected collider objects in 3D Layer Scene (${sceneCols.length}):</div>
          ${sceneCols.length
            ? sceneCols.map(c => `<div class="vfx-collider-pill"><span>🛡️ ${esc(c.name)}</span><span class="vfx-badge green">${esc(c.type)}</span></div>`).join('')
            : '<div style="font-size:11px;color:#6e849c">No active colliders in 3D Scene yet. Enable Collider in Object Editor or toggle Test Collider Ball above.</div>'}
        </div>`;
    }

    body.innerHTML = transformBlock + extraBlock;

    $('#vfxLayerNameInp')?.addEventListener('change', e => {
      parent.name = e.target.value.trim() || parent.name;
      renderLayers();
    });
    body.querySelectorAll('[data-vec]').forEach(inp => {
      inp.addEventListener('change', () => {
        const [prop, idx] = inp.dataset.vec.split(':');
        if (!parent[prop]) parent[prop] = prop === 'scale' ? [1, 1, 1] : [0, 0, 0];
        parent[prop][Number(idx)] = Number(inp.value) || 0;
        isSim ? syncSimScene() : syncAttrScene();
      });
    });
    $('#vfxPrimSel')?.addEventListener('change', e => {
      parent.primitive = e.target.value;
      const rec = isSim ? simParentObjects.get(parent.id) : attrParentObjects.get(parent.id);
      if (rec) { rec.customMesh = null; rec.primKey = ''; }
      isSim ? syncSimScene() : syncAttrScene();
      renderProps();
    });
    $('#vfxUploadMeshBtn')?.addEventListener('click', () => {
      pendingUploadLayerId = parent.id;
      fileInput.click();
    });
    $('#vfxGeoShapeSel')?.addEventListener('change', e => {
      parent.shape = e.target.value;
      state.freeDrawActive = false;
      syncSimScene();
      renderProps();
      renderViewportTools();
    });
    $('#vfxToggleFreeDraw')?.addEventListener('click', () => {
      state.freeDrawActive = !state.freeDrawActive;
      renderProps();
      renderViewportTools();
    });
    $('#vfxClearFreeDraw')?.addEventListener('click', () => {
      parent.polygon = [];
      syncSimScene();
      renderProps();
    });
    body.querySelectorAll('[data-prop]').forEach(inp => {
      const k = inp.dataset.prop;
      inp.addEventListener('input', () => {
        const v = Number(inp.value);
        parent[k] = v;
        const vEl = body.querySelector(`[data-val-for="${k}"]`);
        if (vEl) vEl.textContent = v.toFixed(Number(inp.step) < 1 ? 1 : 0);
        if (isSim) syncSimScene();
        else { syncAttrScene(); renderProps(); }
      });
    });
    $('#vfxGreenWireChk')?.addEventListener('change', e => {
      parent.showGreenWireframe = e.target.checked;
      syncAttrScene();
      renderViewportTools();
    });
    $('#vfxDetectColChk')?.addEventListener('change', e => {
      parent.detectSceneColliders = e.target.checked;
    });
  }

  function get3DSceneColliderList() {
    const out = [];
    const sc = window.view3dControl?.world?.()?.parent || null;
    if (sc && sc.traverse) {
      sc.traverse(o => {
        if (o.userData?.rta_collider?.enabled) {
          out.push({ name: o.name || 'Scene Object', type: o.userData.rta_collider.type || 'convex' });
        }
      });
    }
    return out;
  }

  function renderViewportTools() {
    const el = $('#vfxVpLeftTools');
    if (state.subtab === 'simulations') {
      el.innerHTML = `
        <button type="button" class="vfx-btn sm primary" id="vfxQuickFire">🔥 Burning Log Pyro</button>
        <button type="button" class="vfx-btn sm" id="vfxQuickFireball">💥 Fireball Explosion</button>
        <button type="button" class="vfx-btn sm" id="vfxQuickFountain">⛲ Fountain (FLIP)</button>
        <button type="button" class="vfx-btn sm" id="vfxQuickWaterExp">🌊 Water Explosion</button>
        <button type="button" class="vfx-btn sm" id="vfxQuickRain">🌧️ Storm &amp; Puddles</button>
        <button type="button" class="vfx-btn sm" id="vfxQuickLightning">⚡ Lightning</button>
      `;
      $('#vfxQuickFire').onclick = () => window.rtaVfxTab?.showBurningLogDemo?.();
      $('#vfxQuickFireball').onclick = () => window.rtaVfxTab?.showFireballDemo?.();
      $('#vfxQuickFountain').onclick = () => window.rtaVfxTab?.showFountainDemo?.();
      $('#vfxQuickWaterExp').onclick = () => window.rtaVfxTab?.showWaterExplosionDemo?.('realistic');
      $('#vfxQuickRain').onclick = () => window.rtaVfxTab?.showStormPuddlesDemo?.();
      $('#vfxQuickLightning').onclick = () => window.rtaVfxTab?.showLightningDemo?.();
    } else {
      const parent = state.attrLayers.find(l => l.id === state.selectedAttrParentId);
      const wireOn = parent ? !!parent.showGreenWireframe : true;
      el.innerHTML = `
        <button type="button" class="vfx-btn sm ${wireOn ? 'success' : ''}" id="vfxVpWireBtn">🟩 Wireframe: ${wireOn ? 'ON' : 'OFF'}</button>
        <button type="button" class="vfx-btn sm ${state.testColliderOn ? 'warn' : ''}" id="vfxVpColBallBtn">🟠 Collider: ${state.testColliderOn ? 'ON' : 'OFF'}</button>
        <button type="button" class="vfx-btn sm" id="vfxQuickWallDemo">🧱 Wall Fracture</button>
        <button type="button" class="vfx-btn sm" id="vfxQuickGlassDemo">🪟 Glass Shatter</button>
        <button type="button" class="vfx-btn sm" id="vfxQuickTreeDemo">🌳 Tree Wind</button>
      `;
      $('#vfxVpWireBtn').onclick = () => {
        if (parent) {
          parent.showGreenWireframe = !parent.showGreenWireframe;
          syncAttrScene();
          renderViewportTools();
          renderProps();
        }
      };
      $('#vfxVpColBallBtn').onclick = () => {
        state.testColliderOn = !state.testColliderOn;
        testColliderMesh.visible = state.testColliderOn;
        testColliderMesh.position.set(-4.5, 1.4, 0);
        renderViewportTools();
      };
      $('#vfxQuickWallDemo').onclick = () => window.rtaVfxTab?.showWallFractureDemo?.();
      $('#vfxQuickGlassDemo').onclick = () => window.rtaVfxTab?.showGlassShatterDemo?.();
      $('#vfxQuickTreeDemo').onclick = () => window.rtaVfxTab?.showTreeWindDemo?.();
    }
  }

  function renderAllUI() {
    renderPresetLibrary();
    renderLayers();
    renderProps();
    renderViewportTools();
    syncActiveSubtabVisibility();
  }

  // ---- Export Active Layer Mesh as GLB Blob (for Save to System / Import to 3D) ----
  async function exportLayerToGlbBase64(meshRoot) {
    if (!meshRoot) return '';
    // Clone without green wireframe overlays
    const clone = meshRoot.clone(true);
    const toRemove = [];
    clone.traverse(o => { if (o.userData?.__rtaWireOverlay) toRemove.push(o); });
    toRemove.forEach(o => o.parent?.remove(o));
    const exporter = new GLTFExporter();
    const ab = await new Promise((resolve, reject) => {
      exporter.parse(clone, res => resolve(res), err => reject(err), { binary: true });
    });
    const bytes = new Uint8Array(ab);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  function captureThumbDataUrl() {
    renderer.render(scene, camera);
    const src = renderer.domElement;
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 160;
    cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.82);
  }

  function buildActiveLayerPayload() {
    const isSim = state.subtab === 'simulations';
    const layer = isSim
      ? state.simLayers.find(l => l.id === state.selectedSimParentId) || state.simLayers[0]
      : state.attrLayers.find(l => l.id === state.selectedAttrParentId) || state.attrLayers[0];
    if (!layer) return null;
    const rec = isSim ? simParentObjects.get(layer.id) : attrParentObjects.get(layer.id);
    const simSummary = layer.children.map(c => c.name).join(', ') || (isSim ? 'VFX Layer' : 'Attributes Layer');
    return {
      isSim,
      layer,
      meshRoot: layer.type === 'object' ? (rec?.visual || null) : null,
      payload: {
        name: layer.name,
        category: isSim ? 'Simulations & VFX' : 'Attributes Physics',
        source: isSim ? 'vfx_simulations' : 'vfx_attributes',
        hasSimulation: true,
        simType: isSim ? layer.type : 'attributes',
        simSummary,
        primitive: layer.primitive || '',
        coords: {
          position: [...(layer.position || [0, 0, 0])],
          rotation: [...(layer.rotation || [0, 0, 0])],
          scale: [...(layer.scale || [1, 1, 1])],
        },
        simulation: isSim ? {
          kind: 'vfx',
          parentType: layer.type,
          shape: layer.shape,
          radius: layer.radius,
          width: layer.width,
          depth: layer.depth,
          height: layer.height,
          polygon: layer.polygon,
          bakeConfig: { ...state.bakeConfig },
          emitters: layer.children.map(c => ({ id: c.id, presetId: c.presetId, name: c.name, enabled: c.enabled, params: { ...c.params } })),
        } : {
          kind: 'attributes',
          subdivLevel: layer.subdivLevel,
          detectSceneColliders: layer.detectSceneColliders !== false,
          bakeConfig: { ...state.bakeConfig },
          isBaked: !!layer.isBaked,
          effects: layer.children.map(c => ({ id: c.id, presetId: c.presetId, name: c.name, enabled: c.enabled, params: { ...c.params } })),
        },
      },
    };
  }

  // ---- Topbar Buttons ----
  mountEl.querySelectorAll('[data-vfx-subtab]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.subtab = btn.dataset.vfxSubtab;
      mountEl.querySelectorAll('[data-vfx-subtab]').forEach(b => b.classList.toggle('active', b === btn));
      state.freeDrawActive = false;
      renderAllUI();
      $('#vfxHudMode').textContent = `${state.subtab === 'simulations' ? 'Simulations' : 'Attributes'} · ${state.playing ? 'Real-Time' : 'Paused'}`;
    });
  });

  $('#vfxPresetSearch').addEventListener('input', e => {
    state.search = e.target.value;
    renderPresetLibrary();
  });

  $('#vfxBtnPlay').addEventListener('click', () => {
    state.playing = !state.playing;
    const btn = $('#vfxBtnPlay');
    btn.textContent = state.playing ? '⏸ Stop Real-Time' : '▶ Run Real-Time';
    btn.classList.toggle('success', state.playing);
    $('#vfxHudMode').textContent = `${state.subtab === 'simulations' ? 'Simulations' : 'Attributes'} · ${state.playing ? 'Real-Time' : 'Paused'}`;
  });

  function runBake(isRebake = false) {
    state.bakeConfig.durationSec = Math.max(0.5, Number($('#vfxBakeDur').value) || 5);
    state.bakeConfig.fps = Math.max(10, Number($('#vfxBakeFps').value) || 30);
    state.bakeConfig.playbackMode = $('#vfxBakeMode').value || 'loop';

    if (state.subtab === 'attributes') {
      const layer = state.attrLayers.find(l => l.id === state.selectedAttrParentId);
      const rec = layer && attrParentObjects.get(layer.id);
      if (layer && rec?.controller) {
        rec.controller.bakeConfig = { ...state.bakeConfig };
        const cols = state.testColliderOn ? [{ x: 0, y: 1.4, z: 0, radius: 1.1 }] : [];
        const info = rec.controller.bake(cols);
        layer.isBaked = true;
        layer.bakeSummary = `${info.totalFrames}f @ ${info.fps}fps (${info.durationSec}s)`;
        renderLayers();
        setStatus(`${isRebake ? 'Re-baked' : 'Baked'} ${layer.name}: ${layer.bakeSummary}`);
        $('#vfxHudMode').textContent = `Attributes · Baked (${info.totalFrames}f)`;
      }
    } else {
      const layer = state.simLayers.find(l => l.id === state.selectedSimParentId);
      if (layer) {
        layer.isBaked = true;
        layer.bakeSummary = `${Math.round(state.bakeConfig.durationSec * state.bakeConfig.fps)}f @ ${state.bakeConfig.fps}fps`;
        renderLayers();
        setStatus(`${isRebake ? 'Re-baked' : 'Baked'} VFX layer "${layer.name}" (${layer.bakeSummary})`);
      }
    }
  }
  $('#vfxBtnBake').addEventListener('click', () => runBake(false));
  $('#vfxBtnRebake').addEventListener('click', () => runBake(true));

  $('#vfxBtnResetPose').addEventListener('click', () => {
    if (state.subtab === 'attributes') {
      for (const rec of attrParentObjects.values()) rec.controller?.resetPose();
      testColliderMesh.position.set(-4.5, 1.4, 0);
    } else {
      syncSimScene();
    }
    setStatus('Simulation reset to frame 0');
  });

  $('#vfxBtnSaveSystem').addEventListener('click', async () => {
    const built = buildActiveLayerPayload();
    if (!built) { setStatus('No active layer to save'); return; }
    setStatus('Saving to Global System Library…');
    try {
      const meshBase64 = built.meshRoot ? await exportLayerToGlbBase64(built.meshRoot) : '';
      const thumb = captureThumbDataUrl();
      const res = await fetch('/api/system-objects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...built.payload,
          meshBase64,
          meshFormat: meshBase64 ? 'glb' : '',
          thumb,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Save failed');
      setStatus(`Saved "${data.name}" to Global System Library`);
    } catch (err) {
      setStatus(`Save error: ${err.message}`);
    }
  });

  $('#vfxBtnSaveProject').addEventListener('click', () => {
    try {
      localStorage.setItem('rta.vfx.projectState', JSON.stringify(getSerializableState()));
      setStatus('Saved Simulations & VFX state to active project');
    } catch (e) {
      setStatus('Saved to memory (project state updated)');
    }
  });

  $('#vfxBtnImport3D').addEventListener('click', async () => {
    const built = buildActiveLayerPayload();
    if (!built) { setStatus('No active layer to import'); return; }
    setStatus('Importing into 3D Scene…');
    try {
      const meshBase64 = built.meshRoot ? await exportLayerToGlbBase64(built.meshRoot) : '';
      if (typeof window.rtaImportSimulatedObjectTo3D === 'function') {
        await window.rtaImportSimulatedObjectTo3D({
          ...built.payload,
          meshBase64,
        });
        setStatus(`Imported "${built.payload.name}" into 3D Viewport`);
      } else {
        setStatus('Open 3D tab first to attach live simulation');
      }
    } catch (err) {
      setStatus(`Import error: ${err.message}`);
    }
  });

  // ---- Serializable Project State ----
  function getSerializableState() {
    return {
      subtab: state.subtab,
      bakeConfig: { ...state.bakeConfig },
      simLayers: state.simLayers.map(({ meshFile, ...rest }) => rest),
      attrLayers: state.attrLayers.map(({ meshFile, ...rest }) => rest),
    };
  }

  function loadSerializableState(saved) {
    if (!saved || typeof saved !== 'object') return;
    if (saved.bakeConfig) Object.assign(state.bakeConfig, saved.bakeConfig);
    if (Array.isArray(saved.simLayers) && saved.simLayers.length) {
      state.simLayers = saved.simLayers;
      state.selectedSimParentId = state.simLayers[0].id;
      state.selectedSimChildId = state.simLayers[0].children?.[0]?.id || null;
    }
    if (Array.isArray(saved.attrLayers) && saved.attrLayers.length) {
      state.attrLayers = saved.attrLayers;
      state.selectedAttrParentId = state.attrLayers[0].id;
      state.selectedAttrChildId = state.attrLayers[0].children?.[0]?.id || null;
    }
    syncSimScene();
    syncAttrScene();
    renderAllUI();
  }

  // ---- Animation & Resize Loop ----
  function resizeViewport() {
    const w = stageEl.clientWidth || 640;
    const h = stageEl.clientHeight || 420;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  const ro = new ResizeObserver(resizeViewport);
  ro.observe(stageEl);

  let lastTs = performance.now();
  let hudTick = 0;
  function stepSimulation(dt) {
    if (state.subtab === 'simulations') {
      for (const em of simEmitters.values()) em.step(dt, camera);
      simGroup.traverse(o => {
        const wm = o.userData?.__rtaWaterShaderMat;
        if (wm?.uniforms?.uTime) wm.uniforms.uTime.value += dt;
      });
    } else {
      const cols = [];
      if (state.testColliderOn) {
        testColliderMesh.position.x += dt * 3.8;
        if (testColliderMesh.position.x > 4.5) testColliderMesh.position.x = -4.5;
        cols.push({ x: testColliderMesh.position.x, y: testColliderMesh.position.y, z: testColliderMesh.position.z, radius: 1.0 });
      }
      for (const rec of attrParentObjects.values()) {
        rec.controller?.step(dt, cols);
      }
    }
  }

  function animate(now) {
    requestAnimationFrame(animate);
    if (mountEl.hidden || mountEl.offsetParent === null) { lastTs = now; return; }
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;

    if (state.playing) stepSimulation(dt);

    if ((hudTick++ & 15) === 0) {
      updateHudStats();
    }

    controls.update();
    renderer.render(scene, camera);
  }

  $('#vfxBackdropSel')?.addEventListener('change', e => applyBackdrop(e.target.value));

  // Initial sync
  applyBackdrop(state.backdrop);
  syncSimScene();
  syncAttrScene();
  renderAllUI();
  resizeViewport();
  requestAnimationFrame(animate);

  const api = {
    resize: resizeViewport,
    setBackdrop: mode => applyBackdrop(mode),
    setSubtab: name => {
      const btn = mountEl.querySelector(`[data-vfx-subtab="${name}"]`);
      if (btn) btn.click();
    },
    setCamera: (pos, tgt, doRender = true) => {
      if (Array.isArray(pos)) camera.position.set(pos[0], pos[1], pos[2]);
      if (Array.isArray(tgt)) controls.target.set(tgt[0], tgt[1], tgt[2]);
      controls.update();
      if (doRender) renderer.render(scene, camera);
    },
    advance: (dtSec = 0.05, steps = 1, doRender = true) => {
      controls.update();
      const n = Math.max(0, steps | 0);
      for (let i = 0; i < n; i++) stepSimulation(dtSec);
      updateHudStats();
      if (doRender) {
        renderer.render(scene, camera);
        renderer.getContext()?.finish?.();
      }
    },
    setPixelRatio: pr => {
      renderer.setPixelRatio(Math.max(0.5, Math.min(2, Number(pr) || 1)));
      resizeViewport();
    },
    showBurningLogDemo: (doRender = true) => {
      state.simLayers = [{
        id: uid('simpar'), type: 'object', name: 'Burning Log Pyro', visible: true,
        primitive: 'burning_log', meshFile: null, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        children: [
          {
            id: uid('simfx'), presetId: 'burning_log_fire',
            name: 'Burning Log Pyro (3D Volume)', enabled: true,
            params: { ...VFX_PRESET_MAP.burning_log_fire.defaults },
          },
        ],
      }];
      state.selectedSimParentId = state.simLayers[0].id;
      state.selectedSimChildId = state.simLayers[0].children[0].id;
      applyBackdrop('slate');
      syncSimScene();
      renderAllUI();
      api.setCamera([0.85, 1.95, 5.4], [0.0, 1.45, 0], doRender);
    },
    showFireballDemo: (doRender = true) => {
      state.simLayers = [{
        id: uid('simpar'), type: 'geometry', name: 'Pyroclastic Fireball', visible: true,
        shape: 'sphere', radius: 0.05, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        children: [
          { id: uid('simfx'), presetId: 'fireball_burst', name: 'Explosive Fireball Burst (3D Pyro)', enabled: true, params: { ...VFX_PRESET_MAP.fireball_burst.defaults } },
          { id: uid('simfx'), presetId: 'welding_sparks', name: 'Welding / Impact Sparks', enabled: true, params: { ...VFX_PRESET_MAP.welding_sparks.defaults, offsetY: 0.85, particleCount: 1800, opacity: 0.72 } },
        ],
      }];
      state.selectedSimParentId = state.simLayers[0].id;
      state.selectedSimChildId = state.simLayers[0].children[0].id;
      applyBackdrop('slate');
      syncSimScene();
      renderAllUI();
      api.setCamera([0.6, 3.1, 8.8], [0, 2.2, 0], doRender);
    },
    showFountainDemo: (doRender = true) => {
      state.simLayers = [{
        id: uid('simpar'), type: 'object', name: 'Plaza Fountain', visible: true,
        primitive: 'fountain', meshFile: null, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        children: [
          { id: uid('simfx'), presetId: 'fountain_jets', name: 'Fountain Jets (GPU FLIP)', enabled: true, params: { ...VFX_PRESET_MAP.fountain_jets.defaults } },
        ],
      }];
      state.selectedSimParentId = state.simLayers[0].id;
      state.selectedSimChildId = state.simLayers[0].children[0].id;
      applyBackdrop('day');
      syncSimScene();
      renderAllUI();
      api.setCamera([5.8, 3.9, 6.8], [0, 1.8, 0], doRender);
    },
    showWaterExplosionDemo: (renderStyle = 'realistic', doRender = true) => {
      state.simLayers = [{
        id: uid('simpar'), type: 'geometry', name: 'Houdini FLIP Water Explosion', visible: true,
        shape: 'sphere', radius: 0.01, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        children: [
          {
            id: uid('simfx'), presetId: 'water_explosion',
            name: 'Water Explosion / Geyser (FLIP)', enabled: true,
            params: { ...VFX_PRESET_MAP.water_explosion.defaults, renderStyle },
          },
        ],
      }];
      state.selectedSimParentId = state.simLayers[0].id;
      state.selectedSimChildId = state.simLayers[0].children[0].id;
      applyBackdrop('slate');
      syncSimScene();
      renderAllUI();
      api.setCamera([0.8, 3.6, 10.6], [0, 2.8, 0], doRender);
    },
    showWaterfallDemo: (doRender = true) => {
      state.simLayers = [{
        id: uid('simpar'), type: 'object', name: 'Basalt Cliff Waterfall', visible: true,
        primitive: 'waterfall_cliff', meshFile: null, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        children: [
          { id: uid('simfx'), presetId: 'waterfall', name: 'Waterfall Cascade (GPU FLIP)', enabled: true, params: { ...VFX_PRESET_MAP.waterfall.defaults, offsetY: 3.52 } },
          { id: uid('simfx'), presetId: 'water_splash', name: 'Plunge Basin Spray', enabled: true, params: { ...VFX_PRESET_MAP.water_splash.defaults, offsetY: 0.25, spawnRadius: 2.0, particleCount: 24000 } },
        ],
      }];
      state.selectedSimParentId = state.simLayers[0].id;
      state.selectedSimChildId = state.simLayers[0].children[0].id;
      applyBackdrop('slate');
      syncSimScene();
      renderAllUI();
      api.setCamera([5.2, 3.2, 8.6], [0, 1.8, 0.4], doRender);
    },
    showStormPuddlesDemo: (doRender = true) => {
      state.simLayers = [
        {
          id: uid('simpar'), type: 'global', name: 'Heavy Storm Rain', visible: true,
          position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
          children: [
            { id: uid('simfx'), presetId: 'heavy_rain', name: 'Heavy Rain (Frustum Streaks)', enabled: true, params: { ...VFX_PRESET_MAP.heavy_rain.defaults } },
          ],
        },
        {
          id: uid('simpar'), type: 'geometry', name: 'Wet Puddles Surface', visible: true,
          shape: 'rectangle', width: 10.0, depth: 10.0, height: 0.1, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
          children: [
            { id: uid('simfx'), presetId: 'rain_puddles', name: 'Rain Puddles & Ripples', enabled: true, params: { ...VFX_PRESET_MAP.rain_puddles.defaults } },
          ],
        },
      ];
      state.selectedSimParentId = state.simLayers[1].id;
      state.selectedSimChildId = state.simLayers[1].children[0].id;
      applyBackdrop('night');
      syncSimScene();
      renderAllUI();
      api.setCamera([5.6, 3.4, 7.2], [0, 0.4, 0], doRender);
    },
    showLightningDemo: (doRender = true) => {
      state.simLayers = [{
        id: uid('simpar'), type: 'object', name: 'Tesla Brazier Lightning', visible: true,
        primitive: 'torch', meshFile: null, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        children: [
          { id: uid('simfx'), presetId: 'electric_arcs', name: 'Plasma Lightning & Arcs (3D)', enabled: true, params: { ...VFX_PRESET_MAP.electric_arcs.defaults, offsetY: 1.65 } },
        ],
      }];
      state.selectedSimParentId = state.simLayers[0].id;
      state.selectedSimChildId = state.simLayers[0].children[0].id;
      applyBackdrop('night');
      syncSimScene();
      renderAllUI();
      api.setCamera([4.6, 2.8, 6.2], [0, 1.5, 0], doRender);
    },
    showFogLeavesDemo: (doRender = true) => {
      state.simLayers = [
        {
          id: uid('simpar'), type: 'geometry', name: 'Volumetric Ground Fog', visible: true,
          shape: 'rectangle', width: 11.5, depth: 11.5, height: 0.4, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
          children: [
            { id: uid('simfx'), presetId: 'ground_fog', name: 'Rolling Ground Fog (3D Volume)', enabled: true, params: { ...VFX_PRESET_MAP.ground_fog.defaults } },
            { id: uid('simfx'), presetId: 'autumn_leaves', name: 'Falling Autumn Leaves (3D)', enabled: true, params: { ...VFX_PRESET_MAP.autumn_leaves.defaults } },
          ],
        },
      ];
      state.selectedSimParentId = state.simLayers[0].id;
      state.selectedSimChildId = state.simLayers[0].children[1].id;
      applyBackdrop('slate');
      syncSimScene();
      renderAllUI();
      api.setCamera([6.5, 3.6, 8.2], [0, 1.4, 0], doRender);
    },
    showWallFractureDemo: (doRender = true) => {
      state.attrLayers = [{
        id: uid('attrpar'), type: 'object', name: 'Destructible Masonry Wall', visible: true,
        primitive: 'wall', meshFile: null, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        subdivLevel: 1, showGreenWireframe: true, detectSceneColliders: true,
        isBaked: false, bakeSummary: '',
        children: [
          { id: uid('attrfx'), presetId: 'wall_fracture_collapse', name: 'Wall Fracture & Collapse', enabled: true, params: { ...ATTR_PRESET_MAP.wall_fracture_collapse.defaults } },
        ],
      }];
      state.selectedAttrParentId = state.attrLayers[0].id;
      state.selectedAttrChildId = state.attrLayers[0].children[0].id;
      state.testColliderOn = true;
      testColliderMesh.visible = true;
      testColliderMesh.position.set(-4.5, 1.4, 0);
      applyBackdrop('slate');
      syncAttrScene();
      renderAllUI();
      api.setCamera([5.6, 3.0, 7.6], [0, 1.1, 0], doRender);
    },
    showGlassShatterDemo: (doRender = true) => {
      state.attrLayers = [{
        id: uid('attrpar'), type: 'object', name: 'Tempered Glass Panel', visible: true,
        primitive: 'glass_pane', meshFile: null, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        subdivLevel: 1, showGreenWireframe: true, detectSceneColliders: true,
        isBaked: false, bakeSummary: '',
        children: [
          { id: uid('attrfx'), presetId: 'glass_shatter', name: 'Glass Shatter Burst', enabled: true, params: { ...ATTR_PRESET_MAP.glass_shatter.defaults } },
        ],
      }];
      state.selectedAttrParentId = state.attrLayers[0].id;
      state.selectedAttrChildId = state.attrLayers[0].children[0].id;
      state.testColliderOn = true;
      testColliderMesh.visible = true;
      testColliderMesh.position.set(-4.5, 1.4, 0);
      applyBackdrop('slate');
      syncAttrScene();
      renderAllUI();
      api.setCamera([4.8, 2.8, 6.8], [0, 1.2, 0], doRender);
    },
    showTreeWindDemo: (doRender = true) => {
      state.attrLayers = [{
        id: uid('attrpar'), type: 'object', name: 'Courtyard Tree', visible: true,
        primitive: 'tree', meshFile: null, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
        subdivLevel: 1, showGreenWireframe: true, detectSceneColliders: true,
        isBaked: false, bakeSummary: '',
        children: [
          { id: uid('attrfx'), presetId: 'tree_wind_bend', name: 'Tree Wind Sway & Bend', enabled: true, params: { ...ATTR_PRESET_MAP.tree_wind_bend.defaults } },
        ],
      }];
      state.selectedAttrParentId = state.attrLayers[0].id;
      state.selectedAttrChildId = state.attrLayers[0].children[0].id;
      state.testColliderOn = false;
      testColliderMesh.visible = false;
      applyBackdrop('slate');
      syncAttrScene();
      renderAllUI();
      api.setCamera([5.6, 3.2, 7.2], [0, 1.8, 0], doRender);
    },
    getState: getSerializableState,
    loadState: loadSerializableState,
    bake: () => runBake(false),
    addPreset: addPresetToParent,
  };
  window.rtaVfxTab = api;
  return api;
}

window.addEventListener('vfx-tab', e => {
  if (!e.detail) return;
  const host = document.getElementById('pane-vfx');
  if (!host) return;
  if (host.dataset.vfxInit !== '1') initVfxTab(host);
  else window.rtaVfxTab?.resize?.();
});
{
  const host = document.getElementById('pane-vfx');
  if (host && !host.hidden && host.dataset.vfxInit !== '1') initVfxTab(host);
}
