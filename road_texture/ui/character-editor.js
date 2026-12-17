// Character & Animation Studio Modal — Maya / Blender-inspired dark slate/cyan UI
// Shared live 3D Character Viewport across both Character Tab & Animation Tab.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from './gltf-loader.js';
import {
  BONE_CHANNEL_PRESETS,
  normalizeCharacterConfig,
  evaluateCurveKeyframes,
  evaluateClipPose,
  applyPoseToRig,
  buildParametricCharacter,
  extractClipsFromGLTF,
  scaleClipSpeed,
  scaleClipAmplitude,
  trimClip,
  mirrorClipLR,
  smoothClipTracks,
  formatKeyLabel,
} from './character-anim-engine.js';

let stylesInjected = false;
function ensureStyles() {
  if (stylesInjected || typeof document === 'undefined') return;
  stylesInjected = true;
  const s = document.createElement('style');
  s.id = 'rta-char-editor-styles';
  s.textContent = `
    dialog.ce-dlg{padding:0;border:1px solid #334859;border-radius:14px;background:#0e1720;color:#e6eef4;width:min(1320px,96vw);height:min(860px,92vh);max-width:96vw;max-height:92vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 28px 80px rgba(0,0,0,.7);font:12.5px/1.4 system-ui,sans-serif}
    dialog.ce-dlg::backdrop{background:rgba(4,9,14,.72);backdrop-filter:blur(4px)}
    .ce-dlg *{box-sizing:border-box}
    .ce-dlg[hidden]{display:none}
    .ce-hdr{display:flex;align-items:center;gap:12px;padding:10px 14px;background:#131f2b;border-bottom:1px solid #243746}
    .ce-title{font-size:14px;font-weight:700;letter-spacing:.03em;color:#f1f5f9}
    .ce-tabs{display:flex;gap:6px;margin-left:10px}
    .ce-tab{padding:6px 14px;border-radius:8px;border:1px solid #2c4152;background:#182634;color:#9eb3c4;font-weight:600;cursor:pointer;transition:.15s}
    .ce-tab[aria-selected="true"]{background:#0d4942;border-color:#14b8a6;color:#d1fae5}
    .ce-hdr-act{margin-left:auto;display:flex;gap:8px;align-items:center}
    .ce-btn{padding:6px 11px;border-radius:8px;border:1px solid #2c4152;background:#182634;color:#e6eef4;font:600 12px/1.2 system-ui,sans-serif;cursor:pointer;display:inline-flex;align-items:center;gap:5px}
    .ce-btn:hover{border-color:#496a84;background:#203142}
    .ce-btn.prim{background:#0f766e;border-color:#14b8a6;color:#ecfeff}
    .ce-btn.prim:hover{background:#0d9488}
    .ce-btn.warn{background:rgba(239,68,68,.15);border-color:rgba(248,113,113,.45);color:#fecaca}
    .ce-btn.sm{padding:4px 8px;font-size:11px;border-radius:6px}
    .ce-main{flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden}
    .ce-top{flex:1;min-height:0;display:flex;overflow:hidden}
    .ce-side-left{width:270px;flex-shrink:0;background:#121e29;border-right:1px solid #243746;padding:12px;overflow-y:auto;display:flex;flex-direction:column;gap:10px}
    .ce-side-char{width:340px;flex-shrink:0;background:#121e29;border-right:1px solid #243746;padding:12px;overflow-y:auto;display:flex;flex-direction:column;gap:10px}
    .ce-vp-wrap{flex:1;min-width:0;min-height:240px;position:relative;background:radial-gradient(circle at 50% 35%,#1a2c3c,#0b131b)}
    .ce-vp-pill{position:absolute;left:12px;bottom:10px;padding:5px 11px;border-radius:999px;background:rgba(8,14,22,.8);border:1px solid rgba(56,189,248,.32);color:#bae6fd;font-size:11px;pointer-events:none}
    .ce-vp-badge{position:absolute;right:12px;top:10px;padding:5px 10px;border-radius:8px;background:rgba(8,14,22,.82);border:1px solid rgba(52,245,197,.35);color:#34f5c5;font-size:11px;font-weight:700}
    .ce-side-right{width:320px;flex-shrink:0;background:#121e29;border-left:1px solid #243746;padding:12px;overflow-y:auto;display:flex;flex-direction:column;gap:10px}
    .ce-sec{padding:10px;border-radius:10px;background:#162432;border:1px solid #253848;display:flex;flex-direction:column;gap:8px}
    .ce-sec-t{font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;color:#34f5c5}
    .ce-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
    .ce-row label{font-size:11.5px;color:#cbd5e1}
    .ce-inp,.ce-sel{width:100%;background:#0e1720;color:#f1f5f9;border:1px solid #2e4354;border-radius:6px;padding:5px 8px;font:12px/1.3 system-ui,sans-serif}
    .ce-range-row{display:flex;flex-direction:column;gap:3px}
    .ce-range-row .h{display:flex;justify-content:space-between;font-size:11.5px;color:#cbd5e1}
    .ce-range-row input[type="range"]{width:100%;accent-color:#22d3ee}
    .ce-col-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
    .ce-col-item{display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border-radius:7px;background:#0f1923;border:1px solid #253848;font-size:11.5px}
    .ce-col-item input[type="color"]{width:26px;height:22px;border:none;background:none;cursor:pointer;padding:0}
    .ce-clip-list{display:flex;flex-direction:column;gap:5px}
    .ce-clip-item{display:flex;align-items:center;gap:7px;padding:7px 9px;border-radius:8px;border:1px solid #26394a;background:#172534;color:#dce7f0;cursor:pointer;text-align:left;width:100%}
    .ce-clip-item.active{border-color:#22d3ee;background:#123446;color:#ecfeff}
    .ce-clip-type-pill{margin-left:auto;font-size:10px;padding:2px 6px;border-radius:999px;background:rgba(52,245,197,.15);color:#5eead4;border:1px solid rgba(52,245,197,.35)}
    .ce-key-pills{display:flex;flex-wrap:wrap;gap:5px}
    .ce-key-pill{display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border-radius:6px;background:#0e1720;border:1px solid #38bdf8;color:#e0f2fe;font:700 11px/1.2 monospace}
    .ce-key-pill button{background:none;border:none;color:#94a3b8;cursor:pointer;padding:0 2px;font-size:12px}
    .ce-timeline{height:230px;flex-shrink:0;background:#0b121a;border-top:1px solid #243746;display:flex;flex-direction:column}
    .ce-tl-bar{display:flex;align-items:center;gap:6px;padding:6px 10px;background:#121d28;border-bottom:1px solid #223444;flex-wrap:wrap}
    .ce-tl-canvas-wrap{flex:1;min-height:0;position:relative;display:flex}
    .ce-tl-tracks{width:190px;flex-shrink:0;background:#0f1923;border-right:1px solid #223444;overflow-y:auto;padding:4px}
    .ce-tl-trk{display:flex;align-items:center;gap:6px;padding:4px 6px;border-radius:5px;cursor:pointer;font-size:11px;color:#cbd5e1}
    .ce-tl-trk.active{background:#1b3244;color:#fff;font-weight:600}
    .ce-tl-dot{width:8px;height:8px;border-radius:50%;flex-shrink:0}
    .ce-tl-canvas{flex:1;min-width:0;display:block;cursor:crosshair}
    .ce-status{margin:0;padding:6px 14px;background:#131f2b;border-top:1px solid #243746;font-size:11.5px;color:#9eb3c4}
  `;
  document.head.append(s);
}

export function openCharacterEditor({ initialConfig, initialTab = 'character', onSave, onChange } = {}) {
  ensureStyles();
  let cfg = normalizeCharacterConfig(initialConfig);
  let activeTab = initialTab === 'animation' ? 'animation' : 'character';
  let activeClipId = cfg.animations[0]?.id || 'clip_walk';
  let activeTrackId = cfg.animations[0]?.tracks?.[0]?.id || 'thighL.rx';
  let selectedKfIdx = 0;
  let playing = true;
  let playhead = 0;
  let capturingKeyMode = null; // null | 'replace' | 'add'
  let closed = false;

  const dlg = document.createElement('dialog');
  dlg.className = 'ce-dlg';
  dlg.innerHTML = `
    <div class="ce-hdr">
      <div class="ce-title">Character &amp; Animation Studio</div>
      <div class="ce-tabs" role="tablist">
        <button type="button" class="ce-tab" data-ce-tab="character" aria-selected="true">Character</button>
        <button type="button" class="ce-tab" data-ce-tab="animation" aria-selected="false">Animation &amp; Curves</button>
      </div>
      <div class="ce-hdr-act">
        <button type="button" class="ce-btn prim" data-ce-save>Save Character &amp; Animations</button>
        <button type="button" class="ce-btn" data-ce-close>Close</button>
      </div>
    </div>
    <div class="ce-main">
      <div class="ce-top">
        <!-- Character Properties Sidebar (shown on Character tab) -->
        <aside class="ce-side-char" data-char-pane>
          <div class="ce-sec">
            <div class="ce-sec-t">Identity &amp; Custom Mesh</div>
            <div class="ce-row"><label>Name</label><input type="text" class="ce-inp" data-ch-name style="width:170px"></div>
            <div class="ce-row" style="gap:6px">
              <label class="ce-btn" style="flex:1;justify-content:center;cursor:pointer">Upload .GLB / .GLTF<input type="file" accept=".glb,.gltf" data-ch-upload hidden></label>
              <button type="button" class="ce-btn sm" data-ch-reset-mesh>Built-in Rig</button>
            </div>
            <div style="font-size:11px;color:#94a3b8" data-ch-mesh-lbl>Parametric 12-bone character rig</div>
          </div>

          <div class="ce-sec">
            <div class="ce-sec-t">Proportions &amp; Body</div>
            <div class="ce-range-row"><div class="h"><span>Height</span><b data-lbl="height">1.75 m</b></div><input type="range" data-ch-range="height" min="0.8" max="3.2" step="0.02"></div>
            <div class="ce-range-row"><div class="h"><span>Overall Scale</span><b data-lbl="scale">1.00×</b></div><input type="range" data-ch-range="scale" min="0.3" max="3.0" step="0.05"></div>
            <div class="ce-range-row"><div class="h"><span>Body Build</span><b data-lbl="build">1.00×</b></div><input type="range" data-ch-range="build" min="0.6" max="1.6" step="0.05"></div>
            <div class="ce-range-row"><div class="h"><span>Shoulder Width</span><b data-lbl="shoulderWidth">1.00×</b></div><input type="range" data-ch-range="shoulderWidth" min="0.6" max="1.6" step="0.05"></div>
            <div class="ce-range-row"><div class="h"><span>Head Scale</span><b data-lbl="headScale">1.00×</b></div><input type="range" data-ch-range="headScale" min="0.6" max="1.6" step="0.05"></div>
          </div>

          <div class="ce-sec">
            <div class="ce-sec-t">Character Colors</div>
            <div class="ce-col-grid">
              <label class="ce-col-item"><span>Suit</span><input type="color" data-ch-color="primaryColor"></label>
              <label class="ce-col-item"><span>Legs</span><input type="color" data-ch-color="secondaryColor"></label>
              <label class="ce-col-item"><span>Accent</span><input type="color" data-ch-color="accentColor"></label>
              <label class="ce-col-item"><span>Skin</span><input type="color" data-ch-color="skinColor"></label>
            </div>
          </div>

          <div class="ce-sec">
            <div class="ce-sec-t">Locomotion Speeds &amp; Collider</div>
            <div class="ce-range-row"><div class="h"><span>Walk Speed</span><b data-lbl="walkSpeed">1.80 m/s</b></div><input type="range" data-ch-range="walkSpeed" min="0.3" max="12" step="0.1"></div>
            <div class="ce-range-row"><div class="h"><span>Run Speed</span><b data-lbl="runSpeed">4.40 m/s</b></div><input type="range" data-ch-range="runSpeed" min="0.5" max="25" step="0.2"></div>
            <div class="ce-range-row"><div class="h"><span>Crouch Speed</span><b data-lbl="crouchSpeed">0.95 m/s</b></div><input type="range" data-ch-range="crouchSpeed" min="0.2" max="8" step="0.1"></div>
            <div class="ce-range-row"><div class="h"><span>Slow Walk Speed</span><b data-lbl="slowWalkSpeed">0.75 m/s</b></div><input type="range" data-ch-range="slowWalkSpeed" min="0.2" max="6" step="0.05"></div>
            <label class="ce-row" style="cursor:pointer"><span style="font-size:11.5px">Enable Character Capsule Collider</span><input type="checkbox" data-ch-collider></label>
            <label class="ce-row" style="cursor:pointer"><span style="font-size:11.5px">Show Character Figure in 3D Scene</span><input type="checkbox" data-ch-visible></label>
          </div>
        </aside>

        <!-- Animation Library Left Panel (shown on Animation tab) -->
        <aside class="ce-side-left" data-anim-pane hidden>
          <div class="ce-row">
            <span class="ce-sec-t">Imported &amp; Preset Clips</span>
            <label class="ce-btn sm prim" style="cursor:pointer">+ Import<input type="file" accept=".glb,.gltf,.json" data-anim-import hidden></label>
          </div>
          <div class="ce-clip-list" data-clip-list></div>
          <div class="ce-row" style="margin-top:auto">
            <button type="button" class="ce-btn sm" data-clip-dup style="flex:1">Duplicate</button>
            <button type="button" class="ce-btn sm warn" data-clip-del>Delete</button>
          </div>
        </aside>

        <!-- Persistent Shared 3D Character Viewport -->
        <div class="ce-vp-wrap" data-ce-vp>
          <div class="ce-vp-badge" data-vp-badge>IDLE · 0.00s</div>
          <div class="ce-vp-pill">Drag to orbit · Scroll to zoom · Test assigned keys live here</div>
        </div>

        <!-- Animation Type & Key-Map Right Panel (shown on Animation tab) -->
        <aside class="ce-side-right" data-anim-right hidden>
          <div class="ce-sec">
            <div class="ce-sec-t">Animation Type &amp; Key Map</div>
            <div class="ce-row" style="gap:6px">
              <select class="ce-sel" data-type-sel></select>
              <button type="button" class="ce-btn sm prim" data-type-new>+ New Type</button>
            </div>
            <div class="ce-row" data-type-new-box hidden style="gap:5px">
              <input type="text" class="ce-inp" data-type-new-name placeholder="Type name (e.g. Sprint, Wave)">
              <button type="button" class="ce-btn sm prim" data-type-new-ok>Add</button>
            </div>
            <div class="ce-row"><label>Input Mode</label><select class="ce-sel" data-type-mode style="width:155px"><option value="hold">Hold Key</option><option value="click">Click / Toggle Key</option><option value="auto">Auto (Default)</option></select></div>
            <div>
              <div style="font-size:11px;color:#94a3b8;margin-bottom:4px">Assigned Key(s)</div>
              <div class="ce-key-pills" data-type-keys></div>
            </div>
            <div class="ce-row" style="gap:6px">
              <button type="button" class="ce-btn sm" data-key-replace style="flex:1">Change Key</button>
              <button type="button" class="ce-btn sm prim" data-key-add style="flex:1">+ Add Key</button>
            </div>
            <div class="ce-row"><label>Linked Clip</label><select class="ce-sel" data-type-clip style="width:155px"></select></div>
            <div class="ce-range-row"><div class="h"><span>Movement Speed Multiplier</span><b data-type-speed-lbl>1.00×</b></div><input type="range" data-type-speed min="0" max="5" step="0.05"></div>
          </div>

          <div class="ce-sec">
            <div class="ce-sec-t">Clip Properties</div>
            <div class="ce-row"><label>Clip Name</label><input type="text" class="ce-inp" data-clip-name style="width:165px"></div>
            <div class="ce-range-row"><div class="h"><span>Playback Speed</span><b data-clip-spd-lbl>1.00×</b></div><input type="range" data-clip-spd min="0.1" max="4" step="0.05"></div>
            <div class="ce-range-row"><div class="h"><span>Pose Amplitude</span><b data-clip-amp-lbl>1.00×</b></div><input type="range" data-clip-amp min="0" max="2.5" step="0.05"></div>
            <label class="ce-row" style="cursor:pointer"><span style="font-size:11.5px">Loop Animation</span><input type="checkbox" data-clip-loop></label>
          </div>
        </aside>
      </div>

      <!-- Maya / Blender Curve & Timeline Editor (bottom of Animation tab) -->
      <section class="ce-timeline" data-anim-tl hidden>
        <div class="ce-tl-bar">
          <button type="button" class="ce-btn sm prim" data-tl-play>Pause</button>
          <button type="button" class="ce-btn sm" data-tl-reset>Reset</button>
          <span style="font-size:11.5px;color:#34f5c5;font-family:monospace;min-width:85px" data-tl-time>0.00s / 1.00s</span>
          <span style="width:1px;height:18px;background:#26394a"></span>
          <button type="button" class="ce-btn sm" data-tool="slow" title="Slow down clip timing (0.8x)">Speed 0.8×</button>
          <button type="button" class="ce-btn sm" data-tool="fast" title="Speed up clip timing (1.25x)">Speed 1.25×</button>
          <button type="button" class="ce-btn sm" data-tool="less" title="Reduce motion amplitude (0.75x)">Amp −</button>
          <button type="button" class="ce-btn sm" data-tool="more" title="Boost motion amplitude (1.25x)">Amp +</button>
          <button type="button" class="ce-btn sm" data-tool="trim" title="Trim clip end to playhead">Trim End</button>
          <button type="button" class="ce-btn sm" data-tool="mirror" title="Mirror Left <-> Right bones">Mirror L↔R</button>
          <button type="button" class="ce-btn sm" data-tool="smooth" title="Smooth keyframes">Smooth</button>
          <span style="width:1px;height:18px;background:#26394a"></span>
          <select class="ce-sel" data-kf-tangent style="width:86px;padding:3px 6px;font-size:11px"><option value="bezier">Bezier</option><option value="linear">Linear</option><option value="step">Step</option></select>
          <button type="button" class="ce-btn sm" data-kf-add>+ Key</button>
          <button type="button" class="ce-btn sm warn" data-kf-del>Del Key</button>
        </div>
        <div class="ce-tl-canvas-wrap">
          <div class="ce-tl-tracks" data-tl-tracks></div>
          <canvas class="ce-tl-canvas" data-tl-canvas></canvas>
        </div>
      </section>
    </div>
    <p class="ce-status" data-ce-status>Edit character properties or switch to Animation &amp; Curves to edit timelines and key maps.</p>
  `;
  document.body.append(dlg);
  dlg.showModal();

  const $ = s => dlg.querySelector(s);
  const $$ = s => [...dlg.querySelectorAll(s)];
  const setStatus = txt => { $('[data-ce-status]').textContent = txt; };
  const currentClip = () => cfg.animations.find(c => c.id === activeClipId) || cfg.animations[0];

  // --- Shared 3D Viewport ---
  const vpEl = $('[data-ce-vp]');
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  vpEl.append(renderer.domElement);

  const scene3 = new THREE.Scene();
  scene3.background = new THREE.Color(0x0d151e);
  const cam = new THREE.PerspectiveCamera(42, 1.4, 0.05, 80);
  cam.position.set(1.9, 1.55, 2.9);
  const ctrls = new OrbitControls(cam, renderer.domElement);
  ctrls.target.set(0, 0.95, 0);
  ctrls.enableDamping = true;
  scene3.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.9);
  sun.position.set(2.8, 4.5, 3.2);
  sun.castShadow = true;
  scene3.add(sun);
  const grid = new THREE.GridHelper(6, 12, 0x334155, 0x1e293b);
  scene3.add(grid);

  let charRig = null;
  let customModelRoot = null;
  let customMixer = null;

  async function rebuildCharacterRig() {
    if (charRig) {
      scene3.remove(charRig);
      charRig.traverse(n => { n.geometry?.dispose?.(); n.material?.dispose?.(); });
      charRig = null;
    }
    customMixer = null;
    if (cfg.customModelDataUrl) {
      try {
        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync(cfg.customModelDataUrl);
        customModelRoot = gltf.scene;
        const box = new THREE.Box3().setFromObject(customModelRoot);
        const h = Math.max(0.2, box.max.y - box.min.y);
        const k = (cfg.height / h) * cfg.scale;
        customModelRoot.scale.setScalar(k);
        const b2 = new THREE.Box3().setFromObject(customModelRoot);
        customModelRoot.position.y = -b2.min.y;
        charRig = customModelRoot;
        scene3.add(charRig);
        $('[data-ch-mesh-lbl]').textContent = `Custom mesh: ${cfg.customModelName || 'uploaded model'}`;
        return;
      } catch (e) {
        setStatus('Custom GLB could not load, using built-in rig: ' + e.message);
      }
    }
    charRig = buildParametricCharacter(THREE, cfg);
    scene3.add(charRig);
    $('[data-ch-mesh-lbl]').textContent = 'Parametric 12-bone character rig';
  }
  rebuildCharacterRig();

  const ro = new ResizeObserver(() => {
    const w = Math.max(1, vpEl.clientWidth), h = Math.max(1, vpEl.clientHeight);
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    if (activeTab === 'animation') drawCurveCanvas();
  });
  ro.observe(vpEl);

  // --- Tabs ---
  function setTab(name) {
    activeTab = name;
    $$('[data-ce-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.ceTab === name)));
    $('[data-char-pane]').hidden = name !== 'character';
    $('[data-anim-pane]').hidden = name !== 'animation';
    $('[data-anim-right]').hidden = name !== 'animation';
    $('[data-anim-tl]').hidden = name !== 'animation';
    requestAnimationFrame(() => { if (name === 'animation') drawCurveCanvas(); });
  }
  $$('[data-ce-tab]').forEach(b => { b.onclick = () => setTab(b.dataset.ceTab); });

  // --- Character Controls Sync ---
  function syncCharUI() {
    $('[data-ch-name]').value = cfg.name;
    $$('[data-ch-range]').forEach(inp => {
      const k = inp.dataset.chRange;
      inp.value = String(cfg[k]);
      const lbl = dlg.querySelector(`[data-lbl="${k}"]`);
      if (lbl) lbl.textContent = k.includes('Speed') ? `${cfg[k].toFixed(2)} m/s` : k === 'height' ? `${cfg[k].toFixed(2)} m` : `${cfg[k].toFixed(2)}×`;
    });
    $$('[data-ch-color]').forEach(inp => { inp.value = cfg[inp.dataset.chColor]; });
    $('[data-ch-collider]').checked = !!cfg.colliderEnabled;
    $('[data-ch-visible]').checked = !!cfg.visibleInScene;
  }

  $('[data-ch-name]').oninput = e => { cfg.name = e.target.value; onChange?.(cfg); };
  $$('[data-ch-range]').forEach(inp => {
    inp.oninput = () => {
      cfg[inp.dataset.chRange] = parseFloat(inp.value);
      syncCharUI();
      if (['height', 'scale', 'build', 'shoulderWidth', 'headScale'].includes(inp.dataset.chRange)) rebuildCharacterRig();
      onChange?.(cfg);
    };
  });
  $$('[data-ch-color]').forEach(inp => {
    inp.oninput = () => {
      cfg[inp.dataset.chColor] = inp.value;
      rebuildCharacterRig();
      onChange?.(cfg);
    };
  });
  $('[data-ch-collider]').onchange = e => { cfg.colliderEnabled = e.target.checked; onChange?.(cfg); };
  $('[data-ch-visible]').onchange = e => { cfg.visibleInScene = e.target.checked; onChange?.(cfg); };
  $('[data-ch-reset-mesh]').onclick = () => {
    cfg.customModelDataUrl = '';
    cfg.customModelName = '';
    rebuildCharacterRig();
    onChange?.(cfg);
  };
  $('[data-ch-upload]').onchange = e => {
    const f = e.target.files?.[0];
    if (!f) return;
    const fr = new FileReader();
    fr.onload = () => {
      cfg.customModelDataUrl = String(fr.result || '');
      cfg.customModelName = f.name;
      rebuildCharacterRig();
      setStatus(`Loaded custom character "${f.name}".`);
      onChange?.(cfg);
    };
    fr.readAsDataURL(f);
  };

  // --- Animation Library & Types ---
  let activeTypeId = 'walk';
  const currentType = () => cfg.animationTypes.find(t => t.id === activeTypeId) || cfg.animationTypes[0];

  function syncAnimUI() {
    const clipList = $('[data-clip-list]');
    clipList.replaceChildren();
    for (const c of cfg.animations) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ce-clip-item' + (c.id === activeClipId ? ' active' : '');
      btn.innerHTML = `<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${c.name.replace(/</g, '&lt;')}</span><span class="ce-clip-type-pill">${c.type}</span>`;
      btn.onclick = () => {
        activeClipId = c.id;
        activeTrackId = c.tracks[0]?.id || activeTrackId;
        playhead = 0;
        syncAnimUI();
        drawCurveCanvas();
      };
      clipList.append(btn);
    }

    const typeSel = $('[data-type-sel]');
    typeSel.innerHTML = cfg.animationTypes.map(t => `<option value="${t.id}" ${t.id === activeTypeId ? 'selected' : ''}>${t.label.replace(/</g, '&lt;')}</option>`).join('');
    const t = currentType();
    if (t) {
      $('[data-type-mode]').value = t.mode;
      $('[data-type-speed]').value = String(t.speedMul);
      $('[data-type-speed-lbl]').textContent = `${Number(t.speedMul).toFixed(2)}×`;
      const keysEl = $('[data-type-keys]');
      keysEl.replaceChildren();
      (t.keys || []).forEach((k, idx) => {
        const pill = document.createElement('span');
        pill.className = 'ce-key-pill';
        pill.innerHTML = `${formatKeyLabel(k).replace(/</g, '&lt;')}<button type="button" title="Remove key">×</button>`;
        pill.querySelector('button').onclick = () => {
          t.keys.splice(idx, 1);
          syncAnimUI();
          onChange?.(cfg);
        };
        keysEl.append(pill);
      });
      if (!t.keys?.length) keysEl.innerHTML = `<span style="font-size:11px;color:#64748b">No keys bound (Auto / Triggered)</span>`;
      const clipSel = $('[data-type-clip]');
      clipSel.innerHTML = cfg.animations.map(c => `<option value="${c.id}" ${c.id === t.clipId ? 'selected' : ''}>${c.name.replace(/</g, '&lt;')}</option>`).join('');
    }

    const clip = currentClip();
    if (clip) {
      $('[data-clip-name]').value = clip.name;
      $('[data-clip-spd]').value = String(clip.speed);
      $('[data-clip-spd-lbl]').textContent = `${clip.speed.toFixed(2)}×`;
      $('[data-clip-amp]').value = String(clip.amplitude);
      $('[data-clip-amp-lbl]').textContent = `${clip.amplitude.toFixed(2)}×`;
      $('[data-clip-loop]').checked = !!clip.loop;
      $('[data-tl-time]').textContent = `${playhead.toFixed(2)}s / ${clip.duration.toFixed(2)}s`;
    }

    // Track selector list in Timeline
    const trList = $('[data-tl-tracks]');
    trList.replaceChildren();
    for (const ch of BONE_CHANNEL_PRESETS) {
      const hasTrack = clip?.tracks?.some(tr => tr.id === ch.key);
      const row = document.createElement('div');
      row.className = 'ce-tl-trk' + (activeTrackId === ch.key ? ' active' : '');
      row.style.opacity = hasTrack ? '1' : '0.45';
      row.innerHTML = `<span class="ce-tl-dot" style="background:${ch.color}"></span><span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${ch.label}</span>`;
      row.onclick = () => {
        activeTrackId = ch.key;
        if (clip && !clip.tracks.some(tr => tr.id === ch.key)) {
          const [bone, prop] = ch.key.split('.');
          clip.tracks.push({ id: ch.key, bone, prop, keyframes: [{ t: 0, v: 0, tangent: 'bezier' }, { t: clip.duration, v: 0, tangent: 'bezier' }] });
        }
        syncAnimUI();
        drawCurveCanvas();
      };
      trList.append(row);
    }
  }

  $('[data-type-sel]').onchange = e => {
    activeTypeId = e.target.value;
    const t = currentType();
    if (t?.clipId && cfg.animations.some(c => c.id === t.clipId)) {
      activeClipId = t.clipId;
      playhead = 0;
    }
    syncAnimUI();
    drawCurveCanvas();
  };
  $('[data-type-new]').onclick = () => {
    const box = $('[data-type-new-box]');
    box.hidden = !box.hidden;
    if (!box.hidden) $('[data-type-new-name]').focus();
  };
  $('[data-type-new-ok]').onclick = () => {
    const label = ($('[data-type-new-name]').value || '').trim();
    if (!label) return;
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_' + Date.now().toString(36).slice(-3);
    cfg.animationTypes.push({ id, label, mode: 'hold', keys: [], clipId: activeClipId, speedMul: 1.0, eyeOffset: 0, builtin: false });
    activeTypeId = id;
    $('[data-type-new-name]').value = '';
    $('[data-type-new-box]').hidden = true;
    syncAnimUI();
    onChange?.(cfg);
    setStatus(`Created custom animation type "${label}". Click "+ Add Key" to bind a key.`);
  };
  $('[data-type-mode]').onchange = e => { currentType().mode = e.target.value; syncAnimUI(); onChange?.(cfg); };
  $('[data-type-clip]').onchange = e => { currentType().clipId = e.target.value; activeClipId = e.target.value; syncAnimUI(); drawCurveCanvas(); onChange?.(cfg); };
  $('[data-type-speed]').oninput = e => { currentType().speedMul = parseFloat(e.target.value); syncAnimUI(); onChange?.(cfg); };

  $('[data-key-replace]').onclick = () => {
    capturingKeyMode = 'replace';
    setStatus('Press any keyboard key to replace primary binding… (Esc cancels)');
  };
  $('[data-key-add]').onclick = () => {
    capturingKeyMode = 'add';
    setStatus('Press any keyboard key to add to this animation type… (Esc cancels)');
  };

  window.addEventListener('keydown', e => {
    if (closed || !capturingKeyMode) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      capturingKeyMode = null;
      setStatus('Key binding cancelled.');
      return;
    }
    const t = currentType();
    if (t) {
      if (capturingKeyMode === 'replace') t.keys = [e.code];
      else if (!t.keys.includes(e.code)) t.keys.push(e.code);
      onChange?.(cfg);
    }
    capturingKeyMode = null;
    syncAnimUI();
    setStatus(`Bound ${formatKeyLabel(e.code)} to "${t?.label}" (${t?.mode} mode).`);
  }, true);

  $('[data-clip-name]').oninput = e => { const c = currentClip(); if (c) { c.name = e.target.value; syncAnimUI(); } };
  $('[data-clip-spd]').oninput = e => { const c = currentClip(); if (c) { c.speed = parseFloat(e.target.value); syncAnimUI(); } };
  $('[data-clip-amp]').oninput = e => { const c = currentClip(); if (c) { c.amplitude = parseFloat(e.target.value); syncAnimUI(); } };
  $('[data-clip-loop]').onchange = e => { const c = currentClip(); if (c) { c.loop = e.target.checked; } };

  $('[data-clip-dup]').onclick = () => {
    const c = currentClip();
    if (!c) return;
    const copy = structuredClone(c);
    copy.id = `clip_${Date.now().toString(36)}`;
    copy.name = `${c.name} Copy`;
    copy.source = 'custom';
    cfg.animations.push(copy);
    activeClipId = copy.id;
    syncAnimUI();
    drawCurveCanvas();
  };
  $('[data-clip-del]').onclick = () => {
    if (cfg.animations.length <= 1) { setStatus('Keep at least one animation clip.'); return; }
    cfg.animations = cfg.animations.filter(c => c.id !== activeClipId);
    activeClipId = cfg.animations[0].id;
    syncAnimUI();
    drawCurveCanvas();
  };

  $('[data-anim-import]').onchange = async e => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      if (f.name.toLowerCase().endsWith('.json')) {
        const raw = JSON.parse(await f.text());
        const arr = Array.isArray(raw) ? raw : [raw];
        for (const item of arr) {
          const id = `imp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          cfg.animations.push({ ...item, id, source: 'imported' });
          activeClipId = id;
        }
      } else {
        const url = URL.createObjectURL(f);
        try {
          const gltf = await new GLTFLoader().loadAsync(url);
          const imported = extractClipsFromGLTF(gltf, activeTypeId || 'walk');
          if (!imported.length) throw new Error('No animation tracks found inside GLB/GLTF.');
          cfg.animations.push(...imported);
          activeClipId = imported[0].id;
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      syncAnimUI();
      drawCurveCanvas();
      setStatus(`Imported animation(s) from ${f.name}.`);
      onChange?.(cfg);
    } catch (err) {
      setStatus('Import failed: ' + err.message);
    }
  };

  // --- Timeline & Maya/Blender Curve Canvas ---
  const tlCanvas = $('[data-tl-canvas]');
  const tlCtx = tlCanvas.getContext('2d');
  let draggingKf = null;

  function mutateClip(nextClip) {
    const idx = cfg.animations.findIndex(c => c.id === nextClip.id);
    if (idx >= 0) cfg.animations[idx] = nextClip;
    syncAnimUI();
    drawCurveCanvas();
    onChange?.(cfg);
  }

  $$('[data-tool]').forEach(b => {
    b.onclick = () => {
      const c = currentClip();
      if (!c) return;
      const op = b.dataset.tool;
      if (op === 'slow') mutateClip(scaleClipSpeed(c, 0.8));
      else if (op === 'fast') mutateClip(scaleClipSpeed(c, 1.25));
      else if (op === 'less') mutateClip(scaleClipAmplitude(c, 0.75));
      else if (op === 'more') mutateClip(scaleClipAmplitude(c, 1.25));
      else if (op === 'trim') mutateClip(trimClip(c, 0, Math.max(0.15, playhead || c.duration * 0.75)));
      else if (op === 'mirror') mutateClip(mirrorClipLR(c));
      else if (op === 'smooth') mutateClip(smoothClipTracks(c, 0.45));
      setStatus(`Applied "${b.textContent}" to "${c.name}".`);
    };
  });

  $('[data-kf-tangent]').onchange = e => {
    const c = currentClip();
    const tr = c?.tracks?.find(x => x.id === activeTrackId);
    if (tr && tr.keyframes[selectedKfIdx]) {
      tr.keyframes[selectedKfIdx].tangent = e.target.value;
      drawCurveCanvas();
      onChange?.(cfg);
    }
  };

  $('[data-kf-add]').onclick = () => {
    const c = currentClip();
    const tr = c?.tracks?.find(x => x.id === activeTrackId);
    if (!tr) return;
    const v = evaluateCurveKeyframes(tr.keyframes, playhead, c.duration, c.loop !== false);
    tr.keyframes.push({ t: Math.round(playhead * 1000) / 1000, v: Math.round(v * 1000) / 1000, tangent: $('[data-kf-tangent]').value || 'bezier' });
    tr.keyframes.sort((a, b) => a.t - b.t);
    drawCurveCanvas();
    onChange?.(cfg);
  };

  $('[data-kf-del]').onclick = () => {
    const c = currentClip();
    const tr = c?.tracks?.find(x => x.id === activeTrackId);
    if (tr && tr.keyframes.length > 1 && tr.keyframes[selectedKfIdx]) {
      tr.keyframes.splice(selectedKfIdx, 1);
      selectedKfIdx = Math.max(0, selectedKfIdx - 1);
      drawCurveCanvas();
      onChange?.(cfg);
    }
  };

  $('[data-tl-play]').onclick = () => {
    playing = !playing;
    $('[data-tl-play]').textContent = playing ? 'Pause' : 'Play';
  };
  $('[data-tl-reset]').onclick = () => {
    playhead = 0;
    syncAnimUI();
    drawCurveCanvas();
  };

  const VALUE_MIN = -1.6, VALUE_MAX = 1.6;
  function drawCurveCanvas() {
    if (!tlCanvas) return;
    const wrap = tlCanvas.parentElement;
    const w = Math.max(200, wrap.clientWidth - 190);
    const h = Math.max(120, wrap.clientHeight);
    if (tlCanvas.width !== w || tlCanvas.height !== h) { tlCanvas.width = w; tlCanvas.height = h; }

    tlCtx.fillStyle = '#091018';
    tlCtx.fillRect(0, 0, w, h);

    const clip = currentClip();
    if (!clip) return;
    const dur = Math.max(0.1, clip.duration || 1);
    const padX = 18, padY = 18;
    const plotW = w - padX * 2, plotH = h - padY * 2;
    const toX = t => padX + (t / dur) * plotW;
    const toY = v => padY + (1 - (v - VALUE_MIN) / (VALUE_MAX - VALUE_MIN)) * plotH;

    // Grid
    tlCtx.strokeStyle = '#182534';
    tlCtx.lineWidth = 1;
    for (let i = 0; i <= 10; i++) {
      const gx = padX + (plotW * i) / 10;
      tlCtx.beginPath(); tlCtx.moveTo(gx, padY); tlCtx.lineTo(gx, h - padY); tlCtx.stroke();
    }
    const zeroY = toY(0);
    tlCtx.strokeStyle = '#263b4e';
    tlCtx.beginPath(); tlCtx.moveTo(padX, zeroY); tlCtx.lineTo(w - padX, zeroY); tlCtx.stroke();

    // Draw background curves and active F-Curve
    for (const tr of clip.tracks || []) {
      const isAct = tr.id === activeTrackId;
      const meta = BONE_CHANNEL_PRESETS.find(p => p.key === tr.id);
      tlCtx.strokeStyle = meta?.color || '#38bdf8';
      tlCtx.globalAlpha = isAct ? 1 : 0.25;
      tlCtx.lineWidth = isAct ? 2.4 : 1.2;
      tlCtx.beginPath();
      const samples = 80;
      for (let i = 0; i <= samples; i++) {
        const t = (i / samples) * dur;
        const v = evaluateCurveKeyframes(tr.keyframes, t, dur, false);
        const px = toX(t), py = toY(v);
        if (i === 0) tlCtx.moveTo(px, py); else tlCtx.lineTo(px, py);
      }
      tlCtx.stroke();
      tlCtx.globalAlpha = 1;

      if (isAct) {
        tr.keyframes.forEach((kf, ki) => {
          const px = toX(kf.t), py = toY(kf.v);
          tlCtx.fillStyle = ki === selectedKfIdx ? '#facc15' : (meta?.color || '#34f5c5');
          tlCtx.beginPath();
          tlCtx.arc(px, py, ki === selectedKfIdx ? 5.5 : 4, 0, Math.PI * 2);
          tlCtx.fill();
          tlCtx.strokeStyle = '#091018';
          tlCtx.lineWidth = 1.5;
          tlCtx.stroke();
        });
      }
    }

    // Playhead needle
    const phX = toX(((playhead % dur) + dur) % dur);
    tlCtx.strokeStyle = '#f43f5e';
    tlCtx.lineWidth = 2;
    tlCtx.beginPath(); tlCtx.moveTo(phX, 0); tlCtx.lineTo(phX, h); tlCtx.stroke();
  }

  tlCanvas.addEventListener('pointerdown', e => {
    const clip = currentClip();
    const tr = clip?.tracks?.find(x => x.id === activeTrackId);
    if (!clip) return;
    const rect = tlCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const padX = 18, padY = 18;
    const plotW = tlCanvas.width - padX * 2, plotH = tlCanvas.height - padY * 2;
    const dur = Math.max(0.1, clip.duration || 1);
    const toX = t => padX + (t / dur) * plotW;
    const toY = v => padY + (1 - (v - VALUE_MIN) / (VALUE_MAX - VALUE_MIN)) * plotH;

    if (tr) {
      let best = -1, bestD = 12;
      tr.keyframes.forEach((kf, idx) => {
        const d = Math.hypot(x - toX(kf.t), y - toY(kf.v));
        if (d < bestD) { bestD = d; best = idx; }
      });
      if (best >= 0) {
        selectedKfIdx = best;
        $('[data-kf-tangent]').value = tr.keyframes[best].tangent || 'bezier';
        draggingKf = { tr, idx: best, dur, padX, padY, plotW, plotH };
        tlCanvas.setPointerCapture(e.pointerId);
        drawCurveCanvas();
        return;
      }
    }
    // Scrub playhead
    playhead = Math.max(0, Math.min(dur, ((x - padX) / plotW) * dur));
    syncAnimUI();
    drawCurveCanvas();
  });

  tlCanvas.addEventListener('pointermove', e => {
    if (!draggingKf) return;
    const rect = tlCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const { tr, idx, dur, padX, padY, plotW, plotH } = draggingKf;
    const t = Math.max(0, Math.min(dur, ((x - padX) / plotW) * dur));
    const v = Math.max(VALUE_MIN, Math.min(VALUE_MAX, VALUE_MIN + (1 - (y - padY) / plotH) * (VALUE_MAX - VALUE_MIN)));
    tr.keyframes[idx].t = Math.round(t * 1000) / 1000;
    tr.keyframes[idx].v = Math.round(v * 1000) / 1000;
    tr.keyframes.sort((a, b) => a.t - b.t);
    selectedKfIdx = tr.keyframes.findIndex(k => k.t === tr.keyframes[idx]?.t);
    drawCurveCanvas();
  });
  tlCanvas.addEventListener('pointerup', () => { draggingKf = null; });

  // Live animation loop inside the shared 3D viewport
  let lastT = performance.now();
  renderer.setAnimationLoop(now => {
    if (closed) return;
    const dt = Math.min((now - lastT) / 1000, 0.05);
    lastT = now;
    const clip = currentClip();
    if (playing && clip) {
      playhead += dt;
      if (clip.loop !== false) playhead %= Math.max(0.1, clip.duration);
      else if (playhead > clip.duration) playhead = 0;
    }
    if (charRig && clip) {
      const pose = evaluateClipPose(clip, playhead);
      applyPoseToRig(charRig, pose);
      if (activeTab === 'animation') {
        $('[data-tl-time]').textContent = `${playhead.toFixed(2)}s / ${clip.duration.toFixed(2)}s`;
        drawCurveCanvas();
      }
      $('[data-vp-badge]').textContent = `${String(clip.type || 'clip').toUpperCase()} · ${playhead.toFixed(2)}s`;
    }
    ctrls.update();
    renderer.render(scene3, cam);
  });

  function close() {
    if (closed) return;
    closed = true;
    renderer.setAnimationLoop(null);
    ro.disconnect();
    ctrls.dispose();
    renderer.dispose();
    renderer.forceContextLoss?.();
    dlg.close();
    dlg.remove();
  }

  $('[data-ce-save]').onclick = async () => {
    cfg = normalizeCharacterConfig(cfg);
    await onSave?.(cfg);
    setStatus('Saved character & animation setup.');
  };
  $('[data-ce-close]').onclick = close;
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });

  syncCharUI();
  syncAnimUI();
  setTab(activeTab);
  return { close, setTab, getConfig: () => normalizeCharacterConfig(cfg) };
}
window.openCharacterEditor = openCharacterEditor;
