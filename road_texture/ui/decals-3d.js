import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { scatterArray } from './asset-scatter.js';
import { openDecalEditor } from './decal-editor.js';
import {
  transformSettings,
  createTransformModeWidget,
  getQuatYawRad,
  unwrapAngleStep,
  rotateXZ,
  localToWorldXZ,
  worldToLocalXZ,
} from './transform-settings.js';

const ICONS = {
  select: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3l14 9-6 1.5L10 20z"/></svg>',
  move: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/></svg>',
  rotate: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
  scale: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>',
  eye: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.5 0-10-7-10-7a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c6.5 0 10 7 10 7a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22"/></svg>',
  dup: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>',
  folder: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
  edit: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  layer: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>',
};

function ensureDecals3DStyles() {
  if (document.getElementById('decals3d-outliner-css')) return;
  const st = document.createElement('style');
  st.id = 'decals3d-outliner-css';
  st.textContent = `
    #sceneDecals3DPanel .d3d-outliner {
      margin-top: 10px;
      border: 1px solid var(--line);
      border-radius: 7px;
      overflow: hidden;
      background: rgba(8, 12, 20, 0.55);
    }
    #sceneDecals3DPanel .d3d-hdr {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 6px 8px;
      background: rgba(255, 255, 255, 0.04);
      border-bottom: 1px solid var(--line);
      flex-wrap: wrap;
    }
    #sceneDecals3DPanel .d3d-hdr-title {
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
      color: var(--ink);
    }
    #sceneDecals3DPanel .d3d-hdr-tools {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-wrap: nowrap;
    }
    #sceneDecals3DPanel .d3d-tool-btn,
    #sceneDecals3DPanel .d3d-icon-btn {
      width: auto;
      min-width: 0;
      margin: 0;
      padding: 4px 6px;
      height: 24px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      background: var(--panel-2);
      color: var(--ink);
      border: 1px solid var(--line);
      border-radius: 5px;
      cursor: pointer;
      font-size: 11px;
      font-weight: 500;
      white-space: nowrap;
      flex-shrink: 0;
      line-height: 1;
    }
    #sceneDecals3DPanel .d3d-tool-btn:hover,
    #sceneDecals3DPanel .d3d-icon-btn:hover {
      border-color: var(--blue);
    }
    #sceneDecals3DPanel .d3d-tool-btn[aria-pressed="true"] {
      background: rgba(70, 130, 220, 0.32);
      border-color: var(--blue);
      color: #fff;
    }
    #sceneDecals3DPanel .d3d-icon-btn {
      width: 22px;
      height: 22px;
      padding: 0;
      background: transparent;
      border-color: transparent;
      color: var(--ink);
    }
    #sceneDecals3DPanel .d3d-icon-btn:hover {
      background: rgba(255, 255, 255, 0.08);
      border-color: var(--line);
    }
    #sceneDecals3DPanel .d3d-tree {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-height: 72px;
      max-height: 260px;
      overflow-y: auto;
      padding: 5px;
    }
    #sceneDecals3DPanel .d3d-tree.drop-root-end {
      padding-bottom: 12px;
      border-bottom: 2.5px solid #22d3ee;
    }
    #sceneDecals3DPanel .d3d-row {
      position: relative;
      display: flex;
      align-items: center;
      gap: 4px;
      min-height: 28px;
      padding: 2px 5px;
      border: 1px solid transparent;
      border-radius: 5px;
      font-size: 12px;
      cursor: pointer;
      user-select: none;
    }
    #sceneDecals3DPanel .d3d-row:hover {
      background: rgba(255, 255, 255, 0.05);
    }
    #sceneDecals3DPanel .d3d-row.is-selected {
      background: rgba(34, 167, 224, 0.2);
      border-color: #22a7e0;
    }
    #sceneDecals3DPanel .d3d-row.is-child {
      margin-left: 14px;
      padding-left: 6px;
      border-left: 1px solid rgba(255, 255, 255, 0.14);
    }
    #sceneDecals3DPanel .d3d-group {
      position: relative;
      display: flex;
      align-items: center;
      gap: 4px;
      min-height: 28px;
      padding: 2px 5px;
      border: 1px solid var(--line);
      background: rgba(255, 255, 255, 0.04);
      border-radius: 5px;
      font-size: 12px;
      cursor: grab;
    }
    #sceneDecals3DPanel .d3d-group.is-selected {
      background: rgba(34, 167, 224, 0.16);
      border-color: #22a7e0;
    }
    #sceneDecals3DPanel .d3d-group-sel {
      flex: 1 1 20px;
      min-width: 18px;
      min-height: 22px;
      display: flex;
      align-items: center;
      gap: 4px;
      cursor: pointer;
    }
    #sceneDecals3DPanel .d3d-row.dragging,
    #sceneDecals3DPanel .d3d-group.dragging {
      opacity: 0.42;
    }
    #sceneDecals3DPanel .d3d-group.drop-into,
    #sceneDecals3DPanel .d3d-row.drop-into {
      border-color: var(--accent, #22d3ee) !important;
      background: rgba(34, 211, 238, 0.18) !important;
      box-shadow: 0 0 0 2px rgba(34, 211, 238, 0.28);
    }
    #sceneDecals3DPanel .d3d-row.drop-before::after,
    #sceneDecals3DPanel .d3d-row.drop-after::after,
    #sceneDecals3DPanel .d3d-group.drop-before::after,
    #sceneDecals3DPanel .d3d-group.drop-after::after {
      content: "";
      position: absolute;
      left: 2px;
      right: 2px;
      height: 2.5px;
      z-index: 5;
      border-radius: 999px;
      pointer-events: none;
      background: linear-gradient(90deg, #6366f1, #22d3ee);
      box-shadow: 0 0 8px rgba(34, 211, 238, 0.75);
    }
    #sceneDecals3DPanel .d3d-row.drop-before::after,
    #sceneDecals3DPanel .d3d-group.drop-before::after { top: -3px; }
    #sceneDecals3DPanel .d3d-row.drop-after::after,
    #sceneDecals3DPanel .d3d-group.drop-after::after { bottom: -3px; }
    #sceneDecals3DPanel .d3d-name-btn {
      flex: 1 1 auto;
      min-width: 0;
      width: auto;
      margin: 0;
      padding: 2px 4px;
      background: transparent;
      border: none;
      color: inherit;
      text-align: left;
      font-size: 12px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      cursor: pointer;
    }
    #sceneDecals3DPanel .d3d-name-input {
      flex: 1 1 auto;
      min-width: 0;
      width: auto;
      margin: 0;
      padding: 2px 5px;
      background: rgba(0, 0, 0, 0.35);
      border: 1px solid #38bdf8;
      border-radius: 4px;
      color: var(--ink);
      font-size: 12px;
      outline: none;
    }
    #sceneDecals3DPanel .d3d-badge {
      font-size: 10px;
      padding: 1px 5px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.09);
      color: var(--faint);
      flex-shrink: 0;
    }
    #sceneDecals3DPanel .d3d-inspector {
      padding: 8px;
      border-top: 1px solid var(--line);
      background: rgba(255, 255, 255, 0.02);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    #sceneDecals3DPanel .d3d-insp-field {
      display: flex;
      flex-direction: column;
      gap: 3px;
      margin: 0;
      font-size: 11px;
      color: var(--faint);
      min-width: 0;
    }
    #sceneDecals3DPanel .d3d-insp-field input,
    #sceneDecals3DPanel .d3d-insp-field select {
      width: 100%;
      box-sizing: border-box;
      margin: 0;
    }
    #sceneDecals3DPanel .d3d-insp-grid2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
    }
    #sceneDecals3DPanel .d3d-insp-grid3 {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
    }
    #sceneDecals3DPanel .d3d-edit-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 8px;
      border: 1px solid var(--line);
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.03);
    }
  `;
  document.head.appendChild(st);
}

function ensureGlobalUndo() {
  if (window.__rtaUndo) return window.__rtaUndo;
  const stack = [];
  window.__rtaUndo = {
    push(fn) {
      if (typeof fn !== 'function') return;
      stack.push(fn);
      if (stack.length > 80) stack.shift();
    },
    remove(fn) {
      const i = stack.lastIndexOf(fn);
      if (i >= 0) stack.splice(i, 1);
    },
  };
  window.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    const fn = stack.pop();
    if (fn) {
      e.preventDefault();
      fn();
    }
  });
  return window.__rtaUndo;
}

// Manual individual & array placement of Generate-tab decals inside the 3D tab.
export function createSceneDecals3D(THREE, {
  host,
  scene,
  camera,
  renderer,
  controls,
  world,
  sceneKey = () => 'default',
  onChange = () => {},
  onSelect = () => {},
} = {}) {
  ensureDecals3DStyles();
  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.id = 'sceneDecals3DPanel';
  panel.innerHTML = `
    <div class="panel-h">Decals <small>3D placement</small></div>
    <div class="panel-b">
      <div class="btn-row" style="margin-bottom:6px">
        <button type="button" class="btn secondary" data-refresh>Refresh decals</button>
        <button type="button" class="btn secondary" data-import>Import decal…</button>
        <input type="file" data-file accept=".png,.webp,.jpg,.jpeg" hidden>
      </div>
      <button type="button" class="btn secondary" data-decal-editor style="margin-top:0;margin-bottom:8px">Decal Editor</button>
      <div class="field"><label>Decal</label>
        <select data-decal-choice class="select-full" aria-label="Choose decal"></select>
      </div>
      <div data-preview-row style="display:flex;align-items:center;gap:8px;margin:6px 0">
        <img data-thumb alt="" style="width:42px;height:42px;object-fit:contain;background:#101820;border:1px solid var(--line);border-radius:5px;padding:2px">
        <span class="note" data-decal-info style="margin:0">Loading decals…</span>
      </div>
      <div class="btn-row" style="margin:6px 0">
        <button type="button" class="btn secondary toggle" data-mode="single" aria-pressed="true">Individual</button>
        <button type="button" class="btn secondary toggle" data-mode="array" aria-pressed="false">Array</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
        <label class="note">Width (m)<input type="number" data-width min="0.1" max="200" step="0.2" value="3"></label>
        <label class="note">Rotation (°)<input type="number" data-rot min="-360" max="360" step="5" value="0"></label>
      </div>
      <div data-array-opts hidden style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:4px">
        <label class="note">Count<input type="number" data-count min="2" max="200" step="1" value="5"></label>
        <label class="note">Spacing (m)<input type="number" data-gap min="0" max="500" step="0.5" value="0" title="0 = evenly spaced between start and end"></label>
      </div>
      <div class="btn-row" style="margin-top:8px">
        <button type="button" class="btn" data-place>Place in 3D</button>
        <button type="button" class="btn secondary" data-clear>Clear all</button>
      </div>
      <p class="note" data-status role="status" style="margin-top:6px">Choose a decal and click Place in 3D.</p>

      <div class="d3d-outliner">
        <div class="d3d-hdr">
          <span class="d3d-hdr-title">Decal layers</span>
          <div class="d3d-hdr-tools">
            <button type="button" class="d3d-tool-btn" data-gizmo="select" aria-pressed="true" title="Select decal in 3D">${ICONS.select}</button>
            <button type="button" class="d3d-tool-btn" data-gizmo="translate" aria-pressed="false" title="Move decal in 3D (gizmo)">${ICONS.move}</button>
            <button type="button" class="d3d-tool-btn" data-gizmo="rotate" aria-pressed="false" title="Rotate decal in 3D (gizmo)">${ICONS.rotate}</button>
            <button type="button" class="d3d-tool-btn" data-gizmo="scale" aria-pressed="false" title="Scale decal in 3D (gizmo)">${ICONS.scale}</button>
            <button type="button" class="d3d-tool-btn" data-new-group title="Create decal group" aria-label="Create decal group">${ICONS.folder}</button>
          </div>
        </div>
        <div class="d3d-xf-bar" data-d3d-xf style="padding:5px 8px;border-bottom:1px solid var(--line);background:rgba(255,255,255,0.02)"></div>
        <div class="d3d-tree" data-placed-list></div>
        <div class="d3d-inspector" data-layer-inspector hidden></div>
      </div>
    </div>
  `;
  if (host) host.append(panel);

  const $ = s => panel.querySelector(s);
  $('[data-d3d-xf]')?.append(createTransformModeWidget({ compact: true }));
  const status = t => { $('[data-status]').textContent = t; };
  const group = new THREE.Group();
  group.name = '_decals3D';
  scene.add(group);

  let decals = [];
  let entries = [];
  let groups = [];
  let selectedId = null;
  let selectedIds = new Set();
  // a decal is selected like any other object: the scene's objects are let go (see view3d.js)
  function announceSelection() {
    if (selectedIds.size || selectedId) { try { onSelect(); } catch (e) { console.warn('Decals 3D:', e); } }
  }
  function selectDecal(id, multi = false) {
    if (!id) { selectedId = null; selectedIds.clear(); return; }
    if (multi) {
      if (selectedIds.has(id) && selectedIds.size > 1) {
        selectedIds.delete(id);
        if (selectedId === id) selectedId = [...selectedIds][selectedIds.size - 1];
      } else {
        selectedIds.add(id);
        selectedId = id;
      }
    } else {
      selectedIds = new Set([id]);
      selectedId = id;
    }
    announceSelection();
  }
  function deselectDecal(id) {
    if (!id || !selectedIds.has(id)) return false;
    selectedIds.delete(id);
    if (selectedId === id) selectedId = selectedIds.size ? [...selectedIds][selectedIds.size - 1] : null;
    return true;
  }
  let mode = 'single'; // 'single' | 'array'
  let gizmoMode = 'select'; // 'select' | 'translate' | 'rotate'
  let placing = false;
  let arrayStart = null;
  let pickStart = null;
  let arrayEditMode = false;
  let activeArrayHandle = 'end';
  const entryRoots = new Map();
  const arrayEditGroup = new THREE.Group();
  arrayEditGroup.name = '_decalArrayEdit';
  scene.add(arrayEditGroup);

  const globalUndo = ensureGlobalUndo();
  function pushDecalUndo(label = 'decal change') {
    const snap = {
      entries: structuredClone(entries),
      groups: structuredClone(groups),
      selectedId,
      selectedIds: [...selectedIds],
    };
    globalUndo.push(() => {
      entries = snap.entries;
      groups = snap.groups;
      selectedId = snap.selectedId;
      selectedIds = new Set(snap.selectedIds || (snap.selectedId ? [snap.selectedId] : []));
      saveState();
      rebuildMeshes();
      renderList();
      renderInspector();
      status(`Undid ${label}.`);
    });
  }

  // TransformControls gizmo for moving/rotating/scaling placed decals directly in 3D
  function getEntryYawRad(ent) {
    if (!ent) return 0;
    const pts = ent.points || [];
    if (pts.length > 1 || ent.arrayMeta) {
      const a = ent.arrayMeta?.start || pts[0];
      const b = ent.arrayMeta?.end || pts[pts.length - 1];
      if (a && b) {
        const dx = (b.x || 0) - (a.x || 0);
        const dz = (b.z || 0) - (a.z || 0);
        if (Math.hypot(dx, dz) > 1e-5) return Math.atan2(dx, dz);
      }
    }
    const deg = Number(pts[0]?.rotDeg ?? ent.rotDeg) || 0;
    return THREE.MathUtils.degToRad(deg);
  }
  const decalGizmoPivot = new THREE.Object3D();
  decalGizmoPivot.name = '_decalGizmoPivot';
  decalGizmoPivot.userData.rta_runtime = true;
  decalGizmoPivot.userData.isDecalPivot = true;
  scene.add(decalGizmoPivot);

  let transformControls = null;
  let decalDrag = null;
  function decalQuat(rxDeg, ryDeg, rzDeg) {
    return new THREE.Quaternion().setFromEuler(new THREE.Euler(
      THREE.MathUtils.degToRad(Number(rxDeg) || 0),
      THREE.MathUtils.degToRad(Number(ryDeg) || 0),
      THREE.MathUtils.degToRad(Number(rzDeg) || 0),
      'YXZ'
    ));
  }
  function syncDecalGizmoAxes(tc) {
    if (!tc) return;
    tc.showX = true;
    tc.showY = true;
    tc.showZ = true;
  }
  if (camera && renderer?.domElement) {
    transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSpace(transformSettings.space);
    const helper = transformControls.getHelper();
    helper.name = '_decalGizmo';
    helper.userData.rta_runtime = true;
    scene.add(helper);

    // Shift+drag on the gizmo leaves a copy behind, as for objects; Alt+Shift+drag a linked instance
    let gizmoMods = { shift: false, alt: false };
    renderer.domElement.addEventListener('pointerdown', ev => { gizmoMods = { shift: !!ev.shiftKey, alt: !!ev.altKey }; }, true);
    transformControls.addEventListener('dragging-changed', e => {
      if (controls) controls.enabled = !e.value;
      const obj = transformControls.object;
      if (e.value) {
        if (obj?.userData?.arrayHandle) {
          pushDecalUndo('array endpoint move');
          return;
        }
        if (obj?.userData?.isDecalPivot) {
          const ids = (selectedIds.size > 0 ? [...selectedIds] : (selectedId ? [selectedId] : []))
            .filter(id => entryRoots.has(id));
          if (!ids.length) return;
          const linked = gizmoMods.shift && gizmoMods.alt;
          pushDecalUndo(gizmoMods.shift ? (linked ? 'instance decal' : 'duplicate decal') : `decal ${gizmoMode}`);
          if (gizmoMods.shift) {
            for (const id of ids) {
              const at = entries.findIndex(x => x.id === id);
              if (at < 0) continue;
              const copy = copyEntry(entries[at], linked);
              entries.splice(at, 0, copy);   // the copy stays where it was; the selection moves on
            }
            rebuildMeshes(true);
            renderList();
            renderInspector();
            status(`${linked ? 'Made a linked instance of' : 'Duplicated'} ${ids.length} decal${ids.length === 1 ? '' : 's'}.`);
          }
          const primaryId = (selectedId && ids.includes(selectedId)) ? selectedId : ids[0];
          const primaryEnt = entries.find(x => x.id === primaryId);
          const primaryYawRad = getEntryYawRad(primaryEnt);
          const pivotQuat = decalGizmoPivot.quaternion.clone();
          const pivotQuatInv = pivotQuat.clone().invert();
          const items = [];
          for (const id of ids) {
            const ent = entries.find(x => x.id === id);
            const root = entryRoots.get(id);
            if (!ent || !root) continue;
            if ((ent.points || []).length > 1 || ent.arrayMeta) ensureArrayMeta(ent);
            items.push({
              id,
              ent,
              root,
              ownYawRad: getEntryYawRad(ent),
              origRootPos: root.position.clone(),
              origRootQuat: root.quaternion.clone(),
              origChildQuats: root.children.map(ch => ch.quaternion.clone()),
              origRotDeg: Number(ent.rotDeg) || 0,
              origRotXDeg: Number(ent.rotXDeg) || 0,
              origRotZDeg: Number(ent.rotZDeg) || 0,
              origEntQuat: decalQuat(ent.rotXDeg, ent.rotDeg, ent.rotZDeg),
              origLocalRotDeg: ent.arrayMeta
                ? (Number.isFinite(Number(ent.arrayMeta.localRotDeg)) ? Number(ent.arrayMeta.localRotDeg) : (Number(ent.rotDeg) || 0))
                : null,
              origPoints: (ent.points || []).map(p => ({
                x: p.x, y: p.y, z: p.z,
                rotDeg: p.rotDeg ?? ent.rotDeg ?? 0,
                rotXDeg: p.rotXDeg ?? ent.rotXDeg ?? 0,
                rotZDeg: p.rotZDeg ?? ent.rotZDeg ?? 0,
                quat: decalQuat(p.rotXDeg ?? ent.rotXDeg ?? 0, p.rotDeg ?? ent.rotDeg ?? 0, p.rotZDeg ?? ent.rotZDeg ?? 0),
              })),
              origArrayStart: ent.arrayMeta?.start ? { ...ent.arrayMeta.start } : null,
              origArrayEnd: ent.arrayMeta?.end ? { ...ent.arrayMeta.end } : null,
              baseScaleX: Number(ent.scaleX ?? ent.scale) || 1,
              baseScaleZ: Number(ent.scaleZ ?? ent.scale) || 1,
            });
          }
          if (items.length) {
            decalDrag = {
              mode: gizmoMode,
              dragSpace: transformSettings.space,
              dragPivot: transformSettings.pivot,
              primaryYawRad,
              pivotStart: decalGizmoPivot.position.clone(),
              pivotQuat,
              pivotQuatInv,
              items,
            };
          }
        }
        return;
      }
      if (obj?.userData?.arrayHandle) {
        const entry = entries.find(x => x.id === obj.userData.decalEntryId);
        const meta = entry ? ensureArrayMeta(entry) : null;
        if (entry && meta) {
          const ptKey = obj.userData.arrayHandle;
          const sy = snapY(obj.position.x, obj.position.z, meta[ptKey].y ?? obj.position.y);
          meta[ptKey] = { x: obj.position.x, y: sy, z: obj.position.z };
          obj.position.y = sy + 0.18;
          recomputeArrayPoints(entry, { snap: true });
          updateArrayGuideLine(meta);
          updateEntryGroupInPlace(entry);
          renderList();
          syncInspectorValues();
        }
      } else if (decalDrag) {
        decalDrag = null;
        rebuildMeshes(true);
      }
      saveState();
      onChange();
    });
    transformControls.addEventListener('objectChange', () => {
      const obj = transformControls.object;
      if (!obj) return;
      if (obj.userData?.arrayHandle) {
        const entry = entries.find(x => x.id === obj.userData.decalEntryId);
        const meta = entry ? ensureArrayMeta(entry) : null;
        if (!entry || !meta) return;
        const ptKey = obj.userData.arrayHandle; // 'start' | 'end'
        meta[ptKey] = { x: obj.position.x, y: meta[ptKey].y ?? obj.position.y - 0.18, z: obj.position.z };
        recomputeArrayPoints(entry, { snap: false });
        updateArrayGuideLine(meta);
        updateEntryGroupInPlace(entry);
        syncInspectorValues();
        return;
      }
      if (!decalDrag || !obj.userData?.isDecalPivot) return;
      const d = decalDrag;

      if (d.mode === 'scale') {
        const sxF = Math.max(0.05, obj.scale.x);
        const szF = Math.max(0.05, obj.scale.z);
        const px = d.pivotStart.x, pz = d.pivotStart.z;
        const scalePos = (ox, oz) => {
          if (d.dragSpace === 'local') {
            const [lx, lz] = worldToLocalXZ(ox - px, oz - pz, d.primaryYawRad);
            const [wx, wz] = localToWorldXZ(lx * sxF, lz * szF, d.primaryYawRad);
            return [px + wx, pz + wz];
          }
          return [px + (ox - px) * sxF, pz + (oz - pz) * szF];
        };
        for (const item of d.items) {
          const isArray = item.origPoints.length > 1 || !!item.ent.arrayMeta;
          item.ent.scaleX = Math.max(0.05, Math.min(20, Math.round(item.baseScaleX * sxF * 1000) / 1000));
          item.ent.scaleZ = Math.max(0.05, Math.min(20, Math.round(item.baseScaleZ * szF * 1000) / 1000));
          item.ent.scale = Math.round(((item.ent.scaleX + item.ent.scaleZ) * 0.5) * 1000) / 1000;
          if (d.dragPivot === 'group' && (d.items.length > 1 || isArray)) {
            for (let i = 0; i < item.origPoints.length; i++) {
              const op = item.origPoints[i], pt = item.ent.points?.[i];
              if (!pt) continue;
              const [nx, nz] = scalePos(op.x, op.z);
              pt.x = nx; pt.z = nz;
            }
            if (item.ent.arrayMeta) {
              if (item.origArrayStart && item.ent.arrayMeta.start) {
                const [nx, nz] = scalePos(item.origArrayStart.x, item.origArrayStart.z);
                item.ent.arrayMeta.start.x = nx; item.ent.arrayMeta.start.z = nz;
              }
              if (item.origArrayEnd && item.ent.arrayMeta.end) {
                const [nx, nz] = scalePos(item.origArrayEnd.x, item.origArrayEnd.z);
                item.ent.arrayMeta.end.x = nx; item.ent.arrayMeta.end.z = nz;
              }
            }
            const [nrx, nrz] = scalePos(item.origRootPos.x, item.origRootPos.z);
            item.root.position.set(nrx, item.origRootPos.y, nrz);
            item.root.scale.set(sxF, 1, szF);
          } else if (isArray) {
            // Individual pivot on an array: scale each copy in-place without stretching spacing
            item.root.position.copy(item.origRootPos);
            item.root.scale.set(1, 1, 1);
            for (const ch of item.root.children) ch.scale.set(sxF, 1, szF);
          } else {
            item.root.position.copy(item.origRootPos);
            item.root.scale.set(sxF, 1, szF);
          }
        }
        syncInspectorValues();
        return;
      }

      if (d.mode === 'translate') {
        const dx = obj.position.x - d.pivotStart.x;
        const dy = obj.position.y - d.pivotStart.y;
        const dz = obj.position.z - d.pivotStart.z;
        const localInd = d.dragSpace === 'local' && d.dragPivot === 'individual' && d.items.length > 1;
        const [lx, lz] = localInd ? worldToLocalXZ(dx, dz, d.primaryYawRad) : [0, 0];
        for (const item of d.items) {
          const [idx, idz] = localInd ? localToWorldXZ(lx, lz, item.ownYawRad) : [dx, dz];
          for (let i = 0; i < item.origPoints.length; i++) {
            const op = item.origPoints[i], pt = item.ent.points?.[i];
            if (!pt) continue;
            pt.x = op.x + idx;
            pt.y = op.y + dy;
            pt.z = op.z + idz;
          }
          if (item.ent.arrayMeta) {
            if (item.origArrayStart && item.ent.arrayMeta.start) {
              item.ent.arrayMeta.start.x = item.origArrayStart.x + idx;
              item.ent.arrayMeta.start.y = item.origArrayStart.y + dy;
              item.ent.arrayMeta.start.z = item.origArrayStart.z + idz;
            }
            if (item.origArrayEnd && item.ent.arrayMeta.end) {
              item.ent.arrayMeta.end.x = item.origArrayEnd.x + idx;
              item.ent.arrayMeta.end.y = item.origArrayEnd.y + dy;
              item.ent.arrayMeta.end.z = item.origArrayEnd.z + idz;
            }
          }
          item.root.position.set(item.origRootPos.x + idx, item.origRootPos.y + dy, item.origRootPos.z + idz);
        }
        syncInspectorValues();
        return;
      }

      if (d.mode === 'rotate') {
        const dqWorld = obj.quaternion.clone().multiply(d.pivotQuatInv).normalize();
        const dqLocal = d.pivotQuatInv.clone().multiply(obj.quaternion).normalize();
        const pv = d.pivotStart;
        const tmpV = new THREE.Vector3();
        const tmpE = new THREE.Euler(0, 0, 0, 'YXZ');

        for (const item of d.items) {
          const isArray = item.origPoints.length > 1 || !!item.ent.arrayMeta;
          if (d.dragPivot === 'individual') {
            for (let i = 0; i < item.origPoints.length; i++) {
              const op = item.origPoints[i], pt = item.ent.points?.[i];
              if (!pt) continue;
              pt.x = op.x;
              pt.y = op.y;
              pt.z = op.z;
              const qNew = (d.dragSpace === 'local'
                ? op.quat.clone().multiply(dqLocal)
                : dqWorld.clone().multiply(op.quat)).normalize();
              tmpE.setFromQuaternion(qNew, 'YXZ');
              pt.rotXDeg = Math.round(THREE.MathUtils.radToDeg(tmpE.x) * 100) / 100;
              pt.rotDeg = Math.round(THREE.MathUtils.radToDeg(tmpE.y) * 100) / 100;
              pt.rotZDeg = Math.round(THREE.MathUtils.radToDeg(tmpE.z) * 100) / 100;
            }
            const qEnt = (d.dragSpace === 'local'
              ? item.origEntQuat.clone().multiply(dqLocal)
              : dqWorld.clone().multiply(item.origEntQuat)).normalize();
            tmpE.setFromQuaternion(qEnt, 'YXZ');
            item.ent.rotXDeg = Math.round(THREE.MathUtils.radToDeg(tmpE.x) * 100) / 100;
            item.ent.rotDeg = Math.round(THREE.MathUtils.radToDeg(tmpE.y) * 100) / 100;
            item.ent.rotZDeg = Math.round(THREE.MathUtils.radToDeg(tmpE.z) * 100) / 100;
            if (isArray && item.ent.arrayMeta && item.origLocalRotDeg != null) {
              const dyDeg = THREE.MathUtils.radToDeg(getQuatYawRad(dqWorld));
              item.ent.arrayMeta.localRotDeg = item.origLocalRotDeg + dyDeg;
            }
            item.root.position.copy(item.origRootPos);
            if (isArray) {
              item.root.quaternion.copy(item.origRootQuat);
              for (let i = 0; i < item.root.children.length; i++) {
                const cq = item.origChildQuats[i] || new THREE.Quaternion();
                if (d.dragSpace === 'local') item.root.children[i].quaternion.copy(cq).multiply(dqLocal).normalize();
                else item.root.children[i].quaternion.copy(dqWorld).multiply(cq).normalize();
              }
            } else {
              if (d.dragSpace === 'local') item.root.quaternion.copy(item.origRootQuat).multiply(dqLocal).normalize();
              else item.root.quaternion.copy(dqWorld).multiply(item.origRootQuat).normalize();
            }
          } else {
            for (let i = 0; i < item.origPoints.length; i++) {
              const op = item.origPoints[i], pt = item.ent.points?.[i];
              if (!pt) continue;
              tmpV.set(op.x - pv.x, op.y - pv.y, op.z - pv.z).applyQuaternion(dqWorld).add(pv);
              pt.x = tmpV.x;
              pt.y = tmpV.y;
              pt.z = tmpV.z;
              const qNew = dqWorld.clone().multiply(op.quat).normalize();
              tmpE.setFromQuaternion(qNew, 'YXZ');
              pt.rotXDeg = Math.round(THREE.MathUtils.radToDeg(tmpE.x) * 100) / 100;
              pt.rotDeg = Math.round(THREE.MathUtils.radToDeg(tmpE.y) * 100) / 100;
              pt.rotZDeg = Math.round(THREE.MathUtils.radToDeg(tmpE.z) * 100) / 100;
            }
            if (item.ent.arrayMeta) {
              if (item.origArrayStart && item.ent.arrayMeta.start) {
                tmpV.set(item.origArrayStart.x - pv.x, (item.origArrayStart.y || 0) - pv.y, item.origArrayStart.z - pv.z).applyQuaternion(dqWorld).add(pv);
                item.ent.arrayMeta.start.x = tmpV.x;
                item.ent.arrayMeta.start.y = tmpV.y;
                item.ent.arrayMeta.start.z = tmpV.z;
              }
              if (item.origArrayEnd && item.ent.arrayMeta.end) {
                tmpV.set(item.origArrayEnd.x - pv.x, (item.origArrayEnd.y || 0) - pv.y, item.origArrayEnd.z - pv.z).applyQuaternion(dqWorld).add(pv);
                item.ent.arrayMeta.end.x = tmpV.x;
                item.ent.arrayMeta.end.y = tmpV.y;
                item.ent.arrayMeta.end.z = tmpV.z;
              }
            }
            const qEnt = dqWorld.clone().multiply(item.origEntQuat).normalize();
            tmpE.setFromQuaternion(qEnt, 'YXZ');
            item.ent.rotXDeg = Math.round(THREE.MathUtils.radToDeg(tmpE.x) * 100) / 100;
            item.ent.rotDeg = Math.round(THREE.MathUtils.radToDeg(tmpE.y) * 100) / 100;
            item.ent.rotZDeg = Math.round(THREE.MathUtils.radToDeg(tmpE.z) * 100) / 100;
            tmpV.copy(item.origRootPos).sub(pv).applyQuaternion(dqWorld).add(pv);
            item.root.position.copy(tmpV);
            item.root.quaternion.copy(dqWorld).multiply(item.origRootQuat).normalize();
          }
        }
        syncInspectorValues();
      }
    });
  }

  // Shared texture & material cache per decal ID (loaded once, reused by all placed copies)
  const matCache = new Map();
  const texLoader = new THREE.TextureLoader();

  function getDecalMaterial(decal) {
    if (matCache.has(decal.id)) return matCache.get(decal.id);
    const tex = texLoader.load(decal.url, () => { tex.needsUpdate = true; });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const maps = decal.maps || {};
    const matOpts = {
      map: tex,
      transparent: true,
      alphaTest: 0.04,
      roughness: 0.85,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
      side: THREE.DoubleSide,
    };
    if (maps.normal) {
      matOpts.normalMap = texLoader.load(maps.normal, t => { t.needsUpdate = true; });
    }
    if (maps.roughness) {
      matOpts.roughnessMap = texLoader.load(maps.roughness, t => { t.needsUpdate = true; });
      matOpts.roughness = 1.0;
    }
    if (maps.height) {
      matOpts.bumpMap = texLoader.load(maps.height, t => { t.needsUpdate = true; });
      matOpts.bumpScale = 0.03;
    }
    const mat = new THREE.MeshStandardMaterial(matOpts);
    matCache.set(decal.id, mat);
    return mat;
  }

  function storageKey() {
    return 'rta.decals3d.' + (sceneKey() || 'default');
  }

  function saveState() {
    try { localStorage.setItem(storageKey(), JSON.stringify({ entries, groups })); } catch {}
  }

  function loadEntries() {
    try {
      const raw = localStorage.getItem(storageKey());
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        entries = parsed;
        groups = [];
      } else if (parsed && typeof parsed === 'object') {
        entries = Array.isArray(parsed.entries) ? parsed.entries : [];
        groups = Array.isArray(parsed.groups) ? parsed.groups : [];
      } else {
        entries = []; groups = [];
      }
    } catch { entries = []; groups = []; }
    if (!entries.some(x => x.id === selectedId)) selectedId = null;
    rebuildMeshes();
    renderList();
    renderInspector();
  }

  const presetUrlCache = new Map();
  async function loadPresetDecalEntry(key, spec) {
    const P = spec.presets?.[key];
    if (!P) return null;
    const id = 'preset:' + key;
    if (presetUrlCache.has(id)) return presetUrlCache.get(id);
    const values = {};
    for (const f of P.fields || []) {
      values[f.key] = typeof f.guide === 'number' ? f.guide : (f.min ?? 1);
    }
    const opts = {};
    for (const o of P.opts || []) opts[o.key] = o.default;
    const layer = { preset: key, values, opts };
    try {
      const r = await fetch('/api/marks/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ layer, colours: 'guide' }),
      });
      if (!r.ok) return null;
      const url = URL.createObjectURL(await r.blob());
      const dims = await new Promise(resolve => {
        const im = new Image();
        im.onload = () => resolve({ width: im.naturalWidth || 256, height: im.naturalHeight || 256 });
        im.onerror = () => resolve({ width: 256, height: 256 });
        im.src = url;
      });
      const entry = { id, name: P.label || key, url, width: dims.width, height: dims.height, isPreset: true };
      presetUrlCache.set(id, entry);
      return entry;
    } catch {
      return null;
    }
  }

  function syncPreview() {
    const d = decals.find(x => x.id === $('[data-decal-choice]').value);
    if (!d) {
      $('[data-thumb]').hidden = true;
      $('[data-decal-info]').textContent = decals.length ? 'Select a decal.' : 'No decals yet. Import one above or in Generate tab.';
      $('[data-place]').disabled = true;
      return;
    }
    $('[data-thumb]').hidden = false;
    $('[data-thumb]').src = d.url;
    $('[data-decal-info]').textContent = `${d.name} (${d.width}×${d.height}px)`;
    $('[data-place]').disabled = false;
  }

  async function refreshDecals() {
    try {
      const [decRes, specRes] = await Promise.all([
        fetch('/api/decals').then(r => r.ok ? r.json() : { decals: [] }).catch(() => ({ decals: [] })),
        fetch('/api/marks/spec').then(r => r.ok ? r.json() : null).catch(() => null),
      ]);
      const imported = decRes.decals || [];
      let presets = [];
      if (specRes?.order?.length) {
        presets = (await Promise.all(specRes.order.map(k => loadPresetDecalEntry(k, specRes)))).filter(Boolean);
      }
      decals = [...imported, ...presets];
      const sel = $('[data-decal-choice]');
      const prev = sel.value;
      sel.replaceChildren(...decals.map(x => new Option(x.isPreset ? `${x.name} (Preset)` : x.name, x.id)));
      if (decals.some(x => x.id === prev)) sel.value = prev;
      syncPreview();
      rebuildMeshes();
      renderList();
      renderInspector();
    } catch (e) {
      status('Could not load decals: ' + e.message);
    }
  }

  function isEntryVisible(entry) {
    if (entry.visible === false) return false;
    if (entry.groupId) {
      const grp = groups.find(g => g.id === entry.groupId);
      if (grp && grp.visible === false) return false;
    }
    return true;
  }

  let startHandleMesh = null;
  let endHandleMesh = null;
  let arrayGuideLine = null;

  function clearArrayHandles() {
    startHandleMesh = null;
    endHandleMesh = null;
    arrayGuideLine = null;
    while (arrayEditGroup.children.length) {
      const ch = arrayEditGroup.children.pop();
      ch.geometry?.dispose();
      ch.material?.dispose();
    }
  }

  function updateArrayGuideLine(meta) {
    if (!arrayGuideLine || !meta?.start || !meta?.end) return;
    const pos = arrayGuideLine.geometry.attributes.position;
    pos.setXYZ(0, meta.start.x, (meta.start.y || 0) + 0.12, meta.start.z);
    pos.setXYZ(1, meta.end.x, (meta.end.y || 0) + 0.12, meta.end.z);
    pos.needsUpdate = true;
  }

  function rebuildArrayHandles() {
    clearArrayHandles();
    const entry = selectedId ? entries.find(x => x.id === selectedId) : null;
    const meta = entry ? ensureArrayMeta(entry) : null;
    if (!entry || !meta) return;

    const sGeo = new THREE.SphereGeometry(0.65, 18, 14);
    startHandleMesh = new THREE.Mesh(sGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.08, 6.0, 0.25), depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    startHandleMesh.position.set(meta.start.x, (meta.start.y || 0) + 0.18, meta.start.z);
    startHandleMesh.renderOrder = 999;
    startHandleMesh.userData = { arrayHandle: 'start', decalEntryId: entry.id };

    const eGeo = new THREE.SphereGeometry(0.65, 18, 14);
    endHandleMesh = new THREE.Mesh(eGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(6.0, 0.08, 0.08), depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    endHandleMesh.position.set(meta.end.x, (meta.end.y || 0) + 0.18, meta.end.z);
    endHandleMesh.renderOrder = 999;
    endHandleMesh.userData = { arrayHandle: 'end', decalEntryId: entry.id };

    const lGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(meta.start.x, (meta.start.y || 0) + 0.18, meta.start.z),
      new THREE.Vector3(meta.end.x, (meta.end.y || 0) + 0.18, meta.end.z),
    ]);
    arrayGuideLine = new THREE.Line(lGeo, new THREE.LineBasicMaterial({ color: new THREE.Color().setRGB(0.12, 1.2, 7.0), depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    arrayGuideLine.renderOrder = 998;

    arrayEditGroup.add(arrayGuideLine, startHandleMesh, endHandleMesh);
  }

  function clearGroup(keepGizmo = false) {
    if (!keepGizmo) transformControls?.detach();
    entryRoots.clear();
    while (group.children.length) {
      const ch = group.children.pop();
      ch.traverse?.(n => { if (n.geometry) n.geometry.dispose(); });
    }
  }

  function attachGizmoToSelected() {
    if (!transformControls) return;
    rebuildArrayHandles();
    if (arrayEditMode) {
      const target = activeArrayHandle === 'start' ? startHandleMesh : endHandleMesh;
      if (target) {
        syncDecalGizmoAxes(transformControls, 'translate');
        transformControls.setSpace('world');
        transformControls.setMode('translate');
        transformControls.attach(target);
        return;
      }
    }
    const ids = (selectedIds.size > 0 ? [...selectedIds] : (selectedId ? [selectedId] : []))
      .filter(id => entryRoots.has(id));
    if (ids.length && (gizmoMode === 'translate' || gizmoMode === 'rotate' || gizmoMode === 'scale')) {
      let cx = 0, cy = 0, cz = 0;
      for (const id of ids) {
        const r = entryRoots.get(id);
        cx += r.position.x; cy += r.position.y; cz += r.position.z;
      }
      cx /= ids.length; cy /= ids.length; cz /= ids.length;
      decalGizmoPivot.position.set(cx, cy, cz);
      const primaryId = (selectedId && ids.includes(selectedId)) ? selectedId : ids[0];
      const primaryEnt = entries.find(x => x.id === primaryId);
      const primaryYaw = getEntryYawRad(primaryEnt);
      const useLocal = transformSettings.space === 'local';
      if (useLocal || (gizmoMode === 'scale' && ids.length === 1)) {
        decalGizmoPivot.quaternion.copy(decalQuat(primaryEnt?.rotXDeg, THREE.MathUtils.radToDeg(primaryYaw), primaryEnt?.rotZDeg));
      } else {
        decalGizmoPivot.quaternion.identity();
      }
      decalGizmoPivot.scale.set(1, 1, 1);
      decalGizmoPivot.updateMatrixWorld(true);
      syncDecalGizmoAxes(transformControls, gizmoMode);
      transformControls.setSpace(useLocal || gizmoMode === 'scale' ? 'local' : 'world');
      transformControls.setMode(gizmoMode);
      transformControls.attach(decalGizmoPivot);
    } else {
      transformControls.detach();
    }
  }

  function rebuildMeshes(keepGizmo = false) {
    clearGroup(keepGizmo);
    for (const entry of entries) {
      if (!isEntryVisible(entry)) continue;
      const d = decals.find(x => x.id === entry.decalId);
      if (!d || !(entry.points || []).length) continue;
      const mat = getDecalMaterial(d);
      const sx = Math.max(0.05, Number(entry.scaleX ?? entry.scale) || 1);
      const sz = Math.max(0.05, Number(entry.scaleZ ?? entry.scale) || 1);
      const baseW = Math.max(0.1, Number(entry.width_m) || 3);
      const w = Math.max(0.05, baseW * sx);
      const h = Math.max(0.05, baseW * ((d.height || 1) / (d.width || 1)) * sz);
      const geo = new THREE.PlaneGeometry(w, h);
      geo.rotateX(-Math.PI / 2);

      // Compute centroid anchor so gizmo sits in the middle of the decal / array
      let cx = 0, cy = 0, cz = 0;
      for (const pt of entry.points) { cx += pt.x; cy += pt.y; cz += pt.z; }
      cx /= entry.points.length; cy /= entry.points.length; cz /= entry.points.length;

      const isSingle = entry.points.length === 1;
      const singleRot = isSingle ? (entry.points[0].rotDeg ?? entry.rotDeg ?? 0) : 0;
      const singleRotX = isSingle ? (entry.points[0].rotXDeg ?? entry.rotXDeg ?? 0) : 0;
      const singleRotZ = isSingle ? (entry.points[0].rotZDeg ?? entry.rotZDeg ?? 0) : 0;

      const entryGroup = new THREE.Group();
      entryGroup.position.set(cx, cy, cz);
      if (isSingle) entryGroup.quaternion.copy(decalQuat(singleRotX, singleRot, singleRotZ));
      else entryGroup.quaternion.identity();
      entryGroup.userData.decalEntryId = entry.id;
      entryGroup.userData.anchorX = cx;
      entryGroup.userData.anchorY = cy;
      entryGroup.userData.anchorZ = cz;
      entryGroup.userData.anchorRot = singleRot;

      for (const pt of entry.points) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(pt.x - cx, pt.y - cy + 0.025, pt.z - cz);
        if (isSingle) m.quaternion.identity();
        else m.quaternion.copy(decalQuat(pt.rotXDeg ?? entry.rotXDeg ?? 0, pt.rotDeg ?? entry.rotDeg ?? 0, pt.rotZDeg ?? entry.rotZDeg ?? 0));
        m.renderOrder = 3;
        m.userData.decalEntryId = entry.id;
        entryGroup.add(m);
      }
      group.add(entryGroup);
      entryRoots.set(entry.id, entryGroup);
    }
    attachGizmoToSelected();
    onChange();
  }

  function updateEntryGroupInPlace(entry) {
    const entryGroup = entryRoots.get(entry.id);
    if (!entryGroup || !entryGroup.children.length || !(entry.points || []).length) {
      rebuildMeshes(true);
      return;
    }
    const baseMesh = entryGroup.children[0];
    const geo = baseMesh.geometry;
    const mat = baseMesh.material;
    const pts = entry.points;

    let cx = 0, cy = 0, cz = 0;
    for (const pt of pts) { cx += pt.x; cy += pt.y; cz += pt.z; }
    cx /= pts.length; cy /= pts.length; cz /= pts.length;
    entryGroup.position.set(cx, cy, cz);
    entryGroup.quaternion.identity();
    entryGroup.userData.anchorX = cx;
    entryGroup.userData.anchorY = cy;
    entryGroup.userData.anchorZ = cz;

    while (entryGroup.children.length > pts.length) {
      entryGroup.remove(entryGroup.children[entryGroup.children.length - 1]);
    }
    while (entryGroup.children.length < pts.length) {
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 3;
      m.userData.decalEntryId = entry.id;
      entryGroup.add(m);
    }
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      const m = entryGroup.children[i];
      m.position.set(pt.x - cx, pt.y - cy + 0.025, pt.z - cz);
      m.quaternion.copy(decalQuat(pt.rotXDeg ?? entry.rotXDeg ?? 0, pt.rotDeg ?? entry.rotDeg ?? 0, pt.rotZDeg ?? entry.rotZDeg ?? 0));
    }
  }

  // A copy of a decal layer. A linked instance shares its data with the source (the decal picture and the
  // width: change one, all change); its place, turn and scale stay its own. A plain copy is unlinked.
  function copyEntry(src, linked = false) {
    const copy = structuredClone(src);
    copy.id = 'd3d_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    copy.name = (src.name || 'Decal') + (linked ? ' instance' : ' copy');
    if (linked) copy.linkId = src.linkId || (src.linkId = 'dlk_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    else delete copy.linkId;
    return copy;
  }
  const linkedCount = ent => (ent?.linkId ? entries.filter(x => x.linkId === ent.linkId).length : 0);
  function duplicateEntry(entry) {
    pushDecalUndo('duplicate decal');
    const idx = entries.findIndex(x => x.id === entry.id);
    const copy = copyEntry(entry);
    copy.points = (copy.points || []).map(pt => ({ ...pt, x: pt.x + 1.5, z: pt.z + 1.5 }));
    if (copy.arrayMeta) {
      if (copy.arrayMeta.start) { copy.arrayMeta.start.x += 1.5; copy.arrayMeta.start.z += 1.5; }
      if (copy.arrayMeta.end) { copy.arrayMeta.end.x += 1.5; copy.arrayMeta.end.z += 1.5; }
    }
    entries.splice(idx >= 0 ? idx + 1 : entries.length, 0, copy);
    selectDecal(copy.id, false);
    saveState();
    rebuildMeshes();
    renderList();
    renderInspector();
    status(`Duplicated “${entry.name || 'Decal'}”.`);
  }

  function uniqueName(base, usedNames) {
    const clean = (base || 'Decal').replace(/\s+\(\d+\)$/, '').trim() || 'Decal';
    let idx = 2;
    let candidate = `${clean} (${idx})`;
    while (usedNames.has(candidate)) {
      idx++;
      candidate = `${clean} (${idx})`;
    }
    usedNames.add(candidate);
    return candidate;
  }

  function duplicateGroup(grp) {
    pushDecalUndo('duplicate group');
    const usedGroupNames = new Set(groups.map(g => g.name));
    const newGrp = {
      id: 'dgrp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      name: uniqueName(grp.name || 'Decal group', usedGroupNames),
      visible: grp.visible !== false,
      collapsed: false,
    };
    const gIdx = groups.findIndex(g => g.id === grp.id);
    groups.splice(gIdx >= 0 ? gIdx + 1 : groups.length, 0, newGrp);

    const usedDecalNames = new Set(entries.map(e => e.name));
    const children = entries.filter(x => x.groupId === grp.id);
    const newIds = [];
    for (const e of children) {
      const copy = structuredClone(e);
      delete copy.linkId;
      copy.id = 'd3d_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      copy.groupId = newGrp.id;
      copy.name = uniqueName(e.name || 'Decal', usedDecalNames);
      copy.points = (copy.points || []).map(pt => ({ ...pt, x: pt.x + 1.5, z: pt.z + 1.5 }));
      if (copy.arrayMeta) {
        if (copy.arrayMeta.start) { copy.arrayMeta.start.x += 1.5; copy.arrayMeta.start.z += 1.5; }
        if (copy.arrayMeta.end) { copy.arrayMeta.end.x += 1.5; copy.arrayMeta.end.z += 1.5; }
      }
      entries.push(copy);
      newIds.push(copy.id);
    }
    if (newIds.length) {
      selectedIds = new Set(newIds);
      selectedId = newIds[0];
      announceSelection();
    }
    saveState();
    rebuildMeshes();
    renderList();
    renderInspector();
    status(`Duplicated group “${grp.name}” → “${newGrp.name}”.`);
  }

  function startInlineRename(entry, nameBtn) {
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'd3d-name-input';
    inp.value = entry.name || 'Decal';
    inp.setAttribute('aria-label', 'Rename layer');
    nameBtn.replaceWith(inp);
    inp.focus();
    inp.select();
    let done = false;
    const commit = save => {
      if (done) return;
      done = true;
      if (save) {
        const next = inp.value.trim();
        if (next) entry.name = next;
        saveState();
        renderInspector();
      }
      renderList();
    };
    inp.onkeydown = e => {
      if (e.key === 'Enter') { e.preventDefault(); commit(true); }
      else if (e.key === 'Escape') { e.preventDefault(); commit(false); }
    };
    inp.onblur = () => commit(true);
    inp.onclick = e => e.stopPropagation();
  }

  let decalTreeDrag = null;

  function clearDecalDropIndicators() {
    const box = $('[data-placed-list]');
    if (!box) return;
    box.classList.remove('drop-root-end');
    box.querySelectorAll('.d3d-row, .d3d-group').forEach(el => {
      el.classList.remove('drop-before', 'drop-after', 'drop-into', 'dragging');
      delete el.dataset.dropZone;
    });
  }

  function moveDecalEntriesByDrop(sourceIds, targetKind, targetId, zone) {
    const srcSet = new Set((sourceIds || []).filter(Boolean));
    if (!srcSet.size) return;
    const moving = entries.filter(e => srcSet.has(e.id));
    if (!moving.length) return;
    if (targetKind === 'entry' && srcSet.has(targetId)) return;

    pushDecalUndo('reorder decal layers');
    const rest = entries.filter(e => !srcSet.has(e.id));

    if (targetKind === 'root-end') {
      for (const e of moving) e.groupId = null;
      entries = [...rest, ...moving];
    } else if (targetKind === 'group') {
      const grp = groups.find(g => g.id === targetId);
      if (!grp) return;
      for (const e of moving) e.groupId = grp.id;
      grp.collapsed = false;
      let insertAt = -1;
      for (let i = rest.length - 1; i >= 0; i--) {
        if (rest[i].groupId === grp.id) { insertAt = i + 1; break; }
      }
      if (insertAt < 0) insertAt = rest.length;
      rest.splice(insertAt, 0, ...moving);
      entries = rest;
    } else if (targetKind === 'entry') {
      const tIdx = rest.findIndex(e => e.id === targetId);
      if (tIdx < 0) {
        entries = [...rest, ...moving];
      } else {
        const target = rest[tIdx];
        const newGroupId = (target.groupId && groups.some(g => g.id === target.groupId)) ? target.groupId : null;
        for (const e of moving) e.groupId = newGroupId;
        rest.splice(zone === 'before' ? tIdx : tIdx + 1, 0, ...moving);
        entries = rest;
      }
    }

    saveState();
    rebuildMeshes();
    renderList();
    renderInspector();
  }

  function moveDecalGroupByDrop(sourceGroupId, targetGroupId, zone) {
    if (!sourceGroupId || sourceGroupId === targetGroupId) return;
    const srcIdx = groups.findIndex(g => g.id === sourceGroupId);
    if (srcIdx < 0) return;
    pushDecalUndo('reorder decal groups');
    const [grp] = groups.splice(srcIdx, 1);
    if (zone === 'root-end') {
      groups.push(grp);
    } else {
      const tIdx = groups.findIndex(g => g.id === targetGroupId);
      if (tIdx < 0) groups.push(grp);
      else groups.splice(zone === 'before' ? tIdx : tIdx + 1, 0, grp);
    }
    saveState();
    renderList();
  }

  const placedListBox = $('[data-placed-list]');
  placedListBox.addEventListener('dragover', e => {
    if (!decalTreeDrag) return;
    if (e.target.closest('.d3d-row, .d3d-group')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    placedListBox.querySelectorAll('.d3d-row, .d3d-group').forEach(el => {
      el.classList.remove('drop-before', 'drop-after', 'drop-into');
      delete el.dataset.dropZone;
    });
    placedListBox.classList.add('drop-root-end');
  });
  placedListBox.addEventListener('dragleave', e => {
    if (e.target === placedListBox) placedListBox.classList.remove('drop-root-end');
  });
  placedListBox.addEventListener('drop', e => {
    if (!decalTreeDrag || e.target.closest('.d3d-row, .d3d-group')) return;
    e.preventDefault();
    const drag = decalTreeDrag;
    decalTreeDrag = null;
    clearDecalDropIndicators();
    if (drag.type === 'entry') moveDecalEntriesByDrop(drag.ids, 'root-end', null, 'root-end');
    else if (drag.type === 'group') moveDecalGroupByDrop(drag.id, null, 'root-end');
  });

  function makeLayerRow(entry, indented = false) {
    const d = decals.find(x => x.id === entry.decalId);
    const row = document.createElement('div');
    const isSel = selectedIds.has(entry.id) || entry.id === selectedId;
    row.className = `d3d-row${isSel ? ' is-selected' : ''}${indented ? ' is-child' : ''}`;
    row.dataset.entryId = entry.id;
    row.draggable = true;
    row.title = 'Click to select · Shift+click to multi-select · Double-click name to rename · Drag to reorder or drop into a group';
    row.onclick = e => {
      if (!e.shiftKey && selectedId === entry.id && selectedIds.size <= 1) {
        selectDecal(null);
      } else {
        selectDecal(entry.id, e.shiftKey);
      }
      attachGizmoToSelected();
      renderList();
      renderInspector();
      if (selectedIds.size > 1) status(`Selected ${selectedIds.size} decals (Shift+click to toggle).`);
    };

    row.addEventListener('dragstart', e => {
      if (e.target.closest('.d3d-icon-btn, input')) { e.preventDefault(); return; }
      const ids = (selectedIds.has(entry.id) && selectedIds.size > 1)
        ? entries.filter(x => selectedIds.has(x.id)).map(x => x.id)
        : [entry.id];
      decalTreeDrag = { type: 'entry', id: entry.id, ids };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', entry.id);
      requestAnimationFrame(() => row.classList.add('dragging'));
    });
    row.addEventListener('dragend', () => {
      decalTreeDrag = null;
      clearDecalDropIndicators();
    });
    row.addEventListener('dragover', e => {
      if (!decalTreeDrag || decalTreeDrag.type !== 'entry') return;
      if (decalTreeDrag.ids.includes(entry.id)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const rect = row.getBoundingClientRect();
      const zone = (e.clientY - rect.top) < rect.height * 0.5 ? 'before' : 'after';
      placedListBox.classList.remove('drop-root-end');
      placedListBox.querySelectorAll('.d3d-row, .d3d-group').forEach(el => {
        if (el !== row) {
          el.classList.remove('drop-before', 'drop-after', 'drop-into');
          delete el.dataset.dropZone;
        }
      });
      row.classList.remove('drop-into');
      row.classList.toggle('drop-before', zone === 'before');
      row.classList.toggle('drop-after', zone === 'after');
      row.dataset.dropZone = zone;
    });
    row.addEventListener('dragleave', e => {
      if (!row.contains(e.relatedTarget)) {
        row.classList.remove('drop-before', 'drop-after', 'drop-into');
        delete row.dataset.dropZone;
      }
    });
    row.addEventListener('drop', e => {
      if (!decalTreeDrag || decalTreeDrag.type !== 'entry') return;
      e.preventDefault();
      e.stopPropagation();
      const drag = decalTreeDrag;
      const zone = row.dataset.dropZone || 'after';
      decalTreeDrag = null;
      clearDecalDropIndicators();
      if (!drag.ids.includes(entry.id)) {
        moveDecalEntriesByDrop(drag.ids, 'entry', entry.id, zone);
      }
    });

    const eyeBtn = document.createElement('button');
    eyeBtn.type = 'button';
    eyeBtn.className = 'd3d-icon-btn';
    eyeBtn.innerHTML = entry.visible !== false ? ICONS.eye : ICONS.eyeOff;
    eyeBtn.title = entry.visible !== false ? 'Hide layer' : 'Show layer';
    eyeBtn.style.opacity = entry.visible !== false ? '1' : '0.4';
    eyeBtn.onclick = e => {
      e.stopPropagation();
      entry.visible = entry.visible === false;
      if (!entry.visible) { deselectDecal(entry.id); attachGizmoToSelected(); renderInspector(); }
      saveState(); rebuildMeshes(); renderList();
    };

    const typeIcon = document.createElement('span');
    typeIcon.innerHTML = ICONS.layer;
    typeIcon.style.cssText = 'display:inline-flex;align-items:center;opacity:0.65;flex-shrink:0';

    const nameBtn = document.createElement('span');
    nameBtn.className = 'd3d-name-btn';
    const cnt = (entry.points || []).length;
    const label = entry.name || `${d?.name || 'Decal'}${cnt > 1 ? ` (${cnt})` : ''}`;
    nameBtn.textContent = label;
    nameBtn.title = `${label} (double-click to rename · drag to reorder)`;
    nameBtn.ondblclick = e => { e.stopPropagation(); startInlineRename(entry, nameBtn); };

    const renameBtn = document.createElement('button');
    renameBtn.type = 'button';
    renameBtn.className = 'd3d-icon-btn';
    renameBtn.innerHTML = ICONS.edit;
    renameBtn.title = 'Rename layer';
    renameBtn.onclick = e => { e.stopPropagation(); startInlineRename(entry, nameBtn); };

    const dupBtn = document.createElement('button');
    dupBtn.type = 'button';
    dupBtn.className = 'd3d-icon-btn';
    dupBtn.innerHTML = ICONS.dup;
    dupBtn.title = 'Duplicate layer';
    dupBtn.onclick = e => { e.stopPropagation(); duplicateEntry(entry); };

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'd3d-icon-btn';
    delBtn.innerHTML = ICONS.trash;
    delBtn.title = 'Delete layer';
    delBtn.onclick = e => {
      e.stopPropagation();
      pushDecalUndo('delete decal');
      entries = entries.filter(x => x.id !== entry.id);
      if (selectedId === entry.id) selectedId = null;
      saveState(); rebuildMeshes(); renderList(); renderInspector();
    };

    row.append(eyeBtn, typeIcon, nameBtn);
    if (cnt > 1) {
      const badge = document.createElement('span');
      badge.className = 'd3d-badge';
      badge.textContent = `×${cnt}`;
      row.append(badge);
    }
    if (linkedCount(entry) > 1) {
      const link = document.createElement('span');
      link.className = 'd3d-badge';
      link.textContent = '⛓';
      link.title = `Linked instance: shares picture and width with ${linkedCount(entry) - 1} other decal${linkedCount(entry) === 2 ? '' : 's'}`;
      row.append(link);
    }
    row.append(renameBtn, dupBtn, delBtn);
    return row;
  }

  function renderList() {
    const box = $('[data-placed-list]');
    box.replaceChildren();
    if (!entries.length && !groups.length) {
      const empty = document.createElement('span');
      empty.className = 'note';
      empty.style.padding = '6px';
      empty.textContent = 'No 3D decals placed yet.';
      box.append(empty);
      return;
    }

    const selectGroupElements = (targetGrp, { additive = false } = {}) => {
      const members = entries.filter(x => x.groupId === targetGrp.id);
      const visMembers = targetGrp.visible === false ? [] : members.filter(x => isEntryVisible(x));
      if (!visMembers.length) {
        status(members.length ? `Group “${targetGrp.name}” has no visible decals to select.` : `Group “${targetGrp.name}” is empty.`);
        return;
      }
      if (additive) {
        const allAlreadySelected = visMembers.every(x => selectedIds.has(x.id));
        if (allAlreadySelected) {
          for (const x of visMembers) selectedIds.delete(x.id);
          if (selectedId && !selectedIds.has(selectedId)) selectedId = selectedIds.size ? [...selectedIds][0] : null;
        } else {
          for (const x of visMembers) selectedIds.add(x.id);
          selectedId = selectedId || visMembers[0].id;
        }
      } else {
        selectedIds = new Set(visMembers.map(x => x.id));
        selectedId = visMembers[0].id;
      }
      announceSelection();
      attachGizmoToSelected();
      renderList();
      renderInspector();
      status(selectedIds.size
        ? `Selected ${selectedIds.size} decal${selectedIds.size === 1 ? '' : 's'} from group “${targetGrp.name}”.`
        : 'Selection cleared.');
    };

    for (const grp of groups) {
      const grpChildren = entries.filter(x => x.groupId === grp.id);
      const grpVisChildren = grp.visible === false ? [] : grpChildren.filter(x => isEntryVisible(x));
      const grpAllSelected = grpVisChildren.length > 0 && grpVisChildren.every(x => selectedIds.has(x.id));

      const hdr = document.createElement('div');
      hdr.className = `d3d-group${grpAllSelected ? ' is-selected' : ''}`;
      hdr.dataset.groupId = grp.id;
      hdr.draggable = true;
      hdr.title = 'Double-click beside name to select all decals in group · Drop decal layers here to group · Drag header to reorder';

      hdr.addEventListener('dragstart', e => {
        if (e.target.closest('button, input')) { e.preventDefault(); return; }
        decalTreeDrag = { type: 'group', id: grp.id };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', grp.id);
        requestAnimationFrame(() => hdr.classList.add('dragging'));
      });
      hdr.addEventListener('dragend', () => {
        decalTreeDrag = null;
        clearDecalDropIndicators();
      });
      hdr.addEventListener('dragover', e => {
        if (!decalTreeDrag) return;
        if (decalTreeDrag.type === 'group' && decalTreeDrag.id === grp.id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        placedListBox.classList.remove('drop-root-end');
        placedListBox.querySelectorAll('.d3d-row, .d3d-group').forEach(el => {
          if (el !== hdr) {
            el.classList.remove('drop-before', 'drop-after', 'drop-into');
            delete el.dataset.dropZone;
          }
        });
        if (decalTreeDrag.type === 'entry') {
          hdr.classList.remove('drop-before', 'drop-after');
          hdr.classList.add('drop-into');
          hdr.dataset.dropZone = 'into';
        } else {
          const rect = hdr.getBoundingClientRect();
          const zone = (e.clientY - rect.top) < rect.height * 0.5 ? 'before' : 'after';
          hdr.classList.remove('drop-into');
          hdr.classList.toggle('drop-before', zone === 'before');
          hdr.classList.toggle('drop-after', zone === 'after');
          hdr.dataset.dropZone = zone;
        }
      });
      hdr.addEventListener('dragleave', e => {
        if (!hdr.contains(e.relatedTarget)) {
          hdr.classList.remove('drop-before', 'drop-after', 'drop-into');
          delete hdr.dataset.dropZone;
        }
      });
      hdr.addEventListener('drop', e => {
        if (!decalTreeDrag) return;
        e.preventDefault();
        e.stopPropagation();
        const drag = decalTreeDrag;
        const zone = hdr.dataset.dropZone || (drag.type === 'entry' ? 'into' : 'after');
        decalTreeDrag = null;
        clearDecalDropIndicators();
        if (drag.type === 'entry') {
          moveDecalEntriesByDrop(drag.ids, 'group', grp.id, 'into');
        } else if (drag.type === 'group' && drag.id !== grp.id) {
          moveDecalGroupByDrop(drag.id, grp.id, zone);
        }
      });

      const foldBtn = document.createElement('button');
      foldBtn.type = 'button';
      foldBtn.className = 'd3d-icon-btn';
      foldBtn.textContent = grp.collapsed ? '▸' : '▾';
      foldBtn.title = grp.collapsed ? 'Expand group' : 'Collapse group';
      foldBtn.onclick = () => { grp.collapsed = !grp.collapsed; saveState(); renderList(); };

      const eyeBtn = document.createElement('button');
      eyeBtn.type = 'button';
      eyeBtn.className = 'd3d-icon-btn';
      eyeBtn.innerHTML = grp.visible !== false ? ICONS.eye : ICONS.eyeOff;
      eyeBtn.title = grp.visible !== false ? 'Hide group' : 'Show group';
      eyeBtn.style.opacity = grp.visible !== false ? '1' : '0.4';
      eyeBtn.onclick = () => {
        grp.visible = grp.visible === false;
        if (!grp.visible) {
          for (const e of entries) if (e.groupId === grp.id) deselectDecal(e.id);
          attachGizmoToSelected();
          renderInspector();
        }
        saveState(); rebuildMeshes(); renderList();
      };

      const folderIcon = document.createElement('span');
      folderIcon.innerHTML = ICONS.folder;
      folderIcon.style.cssText = 'display:inline-flex;align-items:center;opacity:0.8;flex-shrink:0';

      const nameIn = document.createElement('input');
      nameIn.type = 'text';
      nameIn.className = 'd3d-name-input';
      const syncNameWidth = () => {
        const len = Math.max(4, Math.min(22, (nameIn.value || '').length + 1));
        nameIn.style.width = `${len}ch`;
      };
      nameIn.style.cssText = 'flex:0 1 auto;min-width:32px;max-width:100%;background:transparent;border-color:transparent;font-weight:600';
      nameIn.value = grp.name || 'Decal group';
      syncNameWidth();
      nameIn.ariaLabel = 'Group name';
      nameIn.onfocus = () => { nameIn.style.borderColor = '#38bdf8'; nameIn.style.background = 'rgba(0,0,0,0.35)'; };
      nameIn.onblur = () => { nameIn.style.borderColor = 'transparent'; nameIn.style.background = 'transparent'; };
      nameIn.oninput = () => { grp.name = nameIn.value.trim() || 'Decal group'; syncNameWidth(); saveState(); renderInspector(); };

      const selectZone = document.createElement('span');
      selectZone.className = 'd3d-group-sel';
      selectZone.dataset.groupSelect = grp.id;
      selectZone.title = 'Double-click to select all decals in this group (Shift+double-click to add)';
      if (grpChildren.length > 0) {
        const cntBadge = document.createElement('span');
        cntBadge.className = 'd3d-badge';
        cntBadge.textContent = `${grpChildren.length}`;
        selectZone.append(cntBadge);
      }

      const onGroupDblSelect = e => {
        if (e.target.closest('button, input')) return;
        e.preventDefault();
        e.stopPropagation();
        selectGroupElements(grp, { additive: e.shiftKey });
      };
      hdr.ondblclick = onGroupDblSelect;

      const dupBtn = document.createElement('button');
      dupBtn.type = 'button';
      dupBtn.className = 'd3d-icon-btn';
      dupBtn.innerHTML = ICONS.dup;
      dupBtn.title = 'Duplicate group';
      dupBtn.onclick = e => { e.stopPropagation(); duplicateGroup(grp); };

      function openDeleteGroupPrompt(targetGrp) {
        const childCount = entries.filter(x => x.groupId === targetGrp.id).length;
        const pop = document.createElement('div');
        pop.style.cssText = 'position:fixed;inset:0;z-index:12500;background:rgba(5,8,14,0.72);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px';
        const card = document.createElement('div');
        card.style.cssText = 'width:min(360px,92vw);background:#121822;color:#e5ecf4;border:1px solid #334155;border-radius:10px;padding:14px 16px;box-shadow:0 20px 50px rgba(0,0,0,0.65);display:flex;flex-direction:column;gap:10px';
        card.innerHTML = `
          <div style="font-size:13.5px;font-weight:600">Delete group “${targetGrp.name || 'Decal group'}”?</div>
          <p style="margin:0;font-size:12px;color:#94a3b8;line-height:1.45">${childCount ? `This group contains ${childCount} decal layer${childCount === 1 ? '' : 's'}.` : 'This group is currently empty.'} Choose how you want to delete it:</p>
          <div style="display:flex;flex-direction:column;gap:6px">
            <button type="button" class="btn secondary" data-del-group-only style="margin:0">Delete group only (keep decals)</button>
            <button type="button" class="btn red" data-del-group-all style="margin:0">Delete group &amp; contents</button>
            <button type="button" class="btn secondary" data-del-cancel style="margin:0;opacity:0.8">Cancel</button>
          </div>
        `;
        pop.appendChild(card);
        const finish = () => pop.remove();
        card.querySelector('[data-del-group-only]').onclick = () => {
          pushDecalUndo('delete group');
          for (const e of entries) if (e.groupId === targetGrp.id) e.groupId = null;
          groups = groups.filter(g => g.id !== targetGrp.id);
          saveState(); rebuildMeshes(); renderList(); renderInspector();
          status(`Deleted group “${targetGrp.name}”; layers restored individually.`);
          finish();
        };
        card.querySelector('[data-del-group-all]').onclick = () => {
          pushDecalUndo('delete group and contents');
          const removedIds = new Set(entries.filter(x => x.groupId === targetGrp.id).map(x => x.id));
          entries = entries.filter(x => x.groupId !== targetGrp.id);
          groups = groups.filter(g => g.id !== targetGrp.id);
          for (const rid of removedIds) selectedIds.delete(rid);
          if (selectedId && removedIds.has(selectedId)) selectedId = selectedIds.size ? [...selectedIds][0] : null;
          saveState(); rebuildMeshes(); renderList(); renderInspector();
          status(`Deleted group “${targetGrp.name}” and its ${removedIds.size} decal(s).`);
          finish();
        };
        card.querySelector('[data-del-cancel]').onclick = finish;
        pop.onclick = ev => { if (ev.target === pop) finish(); };
        document.body.appendChild(pop);
      }

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'd3d-icon-btn';
      delBtn.innerHTML = ICONS.trash;
      delBtn.title = 'Delete group';
      delBtn.onclick = e => {
        e.stopPropagation();
        openDeleteGroupPrompt(grp);
      };

      hdr.append(foldBtn, eyeBtn, folderIcon, nameIn, selectZone, dupBtn, delBtn);
      box.append(hdr);
      if (!grp.collapsed) {
        for (const e of grpChildren) {
          box.append(makeLayerRow(e, true));
        }
      }
    }

    for (const e of entries.filter(x => !x.groupId || !groups.some(g => g.id === x.groupId))) {
      box.append(makeLayerRow(e, false));
    }
  }

  function syncInspectorValues() {
    const insp = $('[data-layer-inspector]');
    if (insp.hidden) return;
    const entry = entries.find(x => x.id === selectedId);
    if (!entry) return;
    const rotEl = insp.querySelector('[data-l-rot]');
    const rotXEl = insp.querySelector('[data-l-rotx]');
    const rotZEl = insp.querySelector('[data-l-rotz]');
    if (rotEl && document.activeElement !== rotEl) rotEl.value = Math.round((Number(entry.rotDeg) || 0) * 100) / 100;
    if (rotXEl && document.activeElement !== rotXEl) rotXEl.value = Math.round((Number(entry.rotXDeg) || 0) * 100) / 100;
    if (rotZEl && document.activeElement !== rotZEl) rotZEl.value = Math.round((Number(entry.rotZDeg) || 0) * 100) / 100;
    const sxEl = insp.querySelector('[data-l-scalex]');
    if (sxEl && document.activeElement !== sxEl) sxEl.value = Math.round((Number(entry.scaleX ?? entry.scale) || 1) * 100) / 100;
    const szEl = insp.querySelector('[data-l-scalez]');
    if (szEl && document.activeElement !== szEl) szEl.value = Math.round((Number(entry.scaleZ ?? entry.scale) || 1) * 100) / 100;
    const cntEl = insp.querySelector('[data-l-count]');
    if (cntEl && document.activeElement !== cntEl && entry.arrayMeta) cntEl.value = entry.arrayMeta.count;
  }

  function ensureArrayMeta(entry) {
    if (entry.arrayMeta) {
      if (entry.arrayMeta.adaptive === undefined) entry.arrayMeta.adaptive = true;
      if (entry.arrayMeta.localRotDeg === undefined && entry.arrayMeta.start && entry.arrayMeta.end) {
        const dx = entry.arrayMeta.end.x - entry.arrayMeta.start.x;
        const dz = entry.arrayMeta.end.z - entry.arrayMeta.start.z;
        const baseYaw = Math.hypot(dx, dz) > 1e-5 ? Math.atan2(dx, dz) * 180 / Math.PI : 0;
        const firstRot = entry.points?.[0]?.rotDeg;
        entry.arrayMeta.localRotDeg = Number.isFinite(firstRot) ? (firstRot - baseYaw) : (Number(entry.rotDeg) || 0);
      }
      return entry.arrayMeta;
    }
    const pts = entry.points || [];
    if (pts.length <= 1) return null;
    const dx = pts[pts.length - 1].x - pts[0].x;
    const dz = pts[pts.length - 1].z - pts[0].z;
    const baseYaw = Math.hypot(dx, dz) > 1e-5 ? Math.atan2(dx, dz) * 180 / Math.PI : 0;
    entry.arrayMeta = {
      start: { x: pts[0].x, y: pts[0].y, z: pts[0].z },
      end: { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y, z: pts[pts.length - 1].z },
      count: pts.length,
      gap: 0,
      adaptive: true,
      localRotDeg: Number.isFinite(pts[0].rotDeg) ? (pts[0].rotDeg - baseYaw) : (Number(entry.rotDeg) || 0),
    };
    return entry.arrayMeta;
  }

  function recomputeArrayPoints(entry, { snap = true } = {}) {
    const meta = ensureArrayMeta(entry);
    if (!meta) return;
    const dx = meta.end.x - meta.start.x;
    const dy = (meta.end.y || 0) - (meta.start.y || 0);
    const dz = meta.end.z - meta.start.z;
    const len = Math.hypot(dx, dz);
    const localRotDeg = Number.isFinite(Number(meta.localRotDeg)) ? Number(meta.localRotDeg) : (Number(entry.rotDeg) || 0);
    const baseYaw = len > 1e-5 ? Math.atan2(dx, dz) * 180 / Math.PI : 0;
    const pts = [];

    if (meta.adaptive === false) {
      // Non-adaptive: keep step spacing fixed and crop/extend count based on start-to-end distance
      const step = Math.max(0.15, Number(meta.fixedStep) || (meta.gap > 0 ? meta.gap : (len / Math.max(1, (meta.count || 2) - 1))));
      meta.fixedStep = step;
      const newCount = Math.max(1, Math.min(200, Math.floor(len / step) + 1));
      meta.count = newCount;
      const ux = len > 1e-5 ? dx / len : 0;
      const uz = len > 1e-5 ? dz / len : 1;
      for (let i = 0; i < newCount; i++) {
        const px = meta.start.x + ux * step * i;
        const pz = meta.start.z + uz * step * i;
        const t = len > 1e-5 ? Math.min(1, (step * i) / len) : 0;
        const py = snap ? snapY(px, pz, meta.start.y) : (meta.start.y + dy * t);
        pts.push({ x: px, y: py, z: pz, rotDeg: localRotDeg + baseYaw });
      }
    } else {
      // Adaptive: fit exact count between start and end (or use gap if > 0)
      const count = Math.max(2, Math.min(200, Math.round(Number(meta.count) || 2)));
      const gap = Math.max(0, Number(meta.gap) || 0);
      meta.count = count;
      meta.gap = gap;
      if (gap > 0) {
        const placed = scatterArray([meta.start.x, meta.start.z], [dx, dz], { count, gap, y: meta.start.y });
        for (let i = 0; i < placed.length; i++) {
          const p = placed[i];
          const t = placed.length === 1 ? 0 : i / (placed.length - 1);
          const py = snap ? snapY(p.x, p.z, meta.start.y) : (meta.start.y + dy * t);
          pts.push({ x: p.x, y: py, z: p.z, rotDeg: localRotDeg + baseYaw });
        }
      } else {
        for (let i = 0; i < count; i++) {
          const t = count === 1 ? 0 : i / (count - 1);
          const px = meta.start.x + dx * t;
          const pz = meta.start.z + dz * t;
          const py = snap ? snapY(px, pz, meta.start.y) : (meta.start.y + dy * t);
          pts.push({ x: px, y: py, z: pz, rotDeg: localRotDeg + baseYaw });
        }
      }
    }
    entry.points = pts;
  }

  function getSelectionCentroidXZ(selEntries) {
    let cx = 0, cz = 0, n = 0;
    for (const ent of selEntries) {
      const pts = ent.points || [];
      if (pts.length) {
        let ex = 0, ez = 0;
        for (const p of pts) { ex += p.x; ez += p.z; }
        cx += ex / pts.length;
        cz += ez / pts.length;
        n++;
      } else if (ent.arrayMeta?.start && ent.arrayMeta?.end) {
        cx += (ent.arrayMeta.start.x + ent.arrayMeta.end.x) * 0.5;
        cz += (ent.arrayMeta.start.z + ent.arrayMeta.end.z) * 0.5;
        n++;
      }
    }
    return n ? [cx / n, cz / n] : [0, 0];
  }

  function renderInspector() {
    const insp = $('[data-layer-inspector]');
    const entry = entries.find(x => x.id === selectedId);
    if (!entry) {
      arrayEditMode = false;
      clearArrayHandles();
      insp.hidden = true; insp.replaceChildren();
      return;
    }
    const selEntries = (selectedIds.size > 0 ? [...selectedIds] : [entry.id])
      .map(id => entries.find(x => x.id === id))
      .filter(Boolean);
    if (!selEntries.includes(entry)) selEntries.unshift(entry);
    const multiCount = selEntries.length;
    // the selected decals that are linked instances (Make unique below)
    const linkedSel = selEntries.filter(x => linkedCount(x) > 1);
    const isLocal = transformSettings.space === 'local';
    const isInd = transformSettings.pivot === 'individual';

    const arrayMeta = ensureArrayMeta(entry);
    if (!arrayMeta && arrayEditMode) {
      arrayEditMode = false;
      attachGizmoToSelected();
    }
    insp.hidden = false;
    insp.style.display = 'flex';
    insp.innerHTML = `
      ${multiCount > 1 ? `<div class="note" style="margin:0;color:var(--blue-ink,#a5b4fc)">${multiCount} decals selected · ${isLocal ? 'Local' : 'World'} · ${isInd ? 'Individual' : 'Whole'}</div>` : ''}
      <label class="d3d-insp-field">Layer name<input type="text" data-l-name class="scene-field"></label>
      <div class="d3d-insp-grid2">
        <label class="d3d-insp-field">${isLocal ? 'Local ΔX (m)' : 'Move ΔX (m)'}<input type="number" data-l-dx step="0.2" value="0"></label>
        <label class="d3d-insp-field">${isLocal ? 'Local ΔZ (m)' : 'Move ΔZ (m)'}<input type="number" data-l-dz step="0.2" value="0"></label>
      </div>
      <div class="d3d-insp-grid2">
        <label class="d3d-insp-field">Width (m)<input type="number" data-l-width min="0.1" max="200" step="0.2"></label>
        <label class="d3d-insp-field">Rot Y (°)<input type="number" data-l-rot min="-360" max="360" step="5"></label>
      </div>
      <div class="d3d-insp-grid2">
        <label class="d3d-insp-field">Rot X (°)<input type="number" data-l-rotx min="-360" max="360" step="5"></label>
        <label class="d3d-insp-field">Rot Z (°)<input type="number" data-l-rotz min="-360" max="360" step="5"></label>
      </div>
      <div class="d3d-insp-grid2">
        <label class="d3d-insp-field">Scale X<input type="number" data-l-scalex min="0.05" max="20" step="0.1"></label>
        <label class="d3d-insp-field">Scale Z<input type="number" data-l-scalez min="0.05" max="20" step="0.1"></label>
      </div>
      ${arrayMeta ? `
      <div class="d3d-insp-grid2">
        <label class="d3d-insp-field">Array count<input type="number" data-l-count min="1" max="200" step="1"></label>
        <label class="d3d-insp-field">Spacing (m)<input type="number" data-l-gap min="0" max="500" step="0.5" title="0 = evenly spaced between start and end"></label>
      </div>
      <div class="d3d-edit-bar">
        <div style="display:flex;align-items:center;gap:4px">
          <button type="button" class="d3d-tool-btn" data-l-edit-pts aria-pressed="${arrayEditMode ? 'true' : 'false'}" title="Toggle Start/End endpoint gizmo">Edit</button>
          <button type="button" class="d3d-tool-btn" data-l-pick-pt="start" aria-pressed="${arrayEditMode && activeArrayHandle === 'start' ? 'true' : 'false'}" title="Move Start point (green)"><span style="width:7px;height:7px;border-radius:50%;background:#38ff74;display:inline-block"></span>Start</button>
          <button type="button" class="d3d-tool-btn" data-l-pick-pt="end" aria-pressed="${arrayEditMode && activeArrayHandle === 'end' ? 'true' : 'false'}" title="Move End point (red)"><span style="width:7px;height:7px;border-radius:50%;background:#ff5252;display:inline-block"></span>End</button>
        </div>
        <label style="display:flex;align-items:center;gap:5px;font-size:11.5px;margin:0;cursor:pointer" title="When checked, moving Start/End stretches spacing to keep count. When unchecked, moving Start/End crops or extends count.">
          <input type="checkbox" data-l-adaptive ${arrayMeta.adaptive !== false ? 'checked' : ''} style="width:auto;margin:0">
          <span>Adaptive</span>
        </label>
      </div>` : ''}
      ${linkedSel.length ? `<div class="d3d-insp-field" style="display:flex;align-items:center;justify-content:space-between;gap:6px" data-l-linked>
        <span class="note" style="margin:0">${multiCount > 1
          ? `${linkedSel.length} of the selected decals are linked instances`
          : `Linked instance · shares picture and width with ${linkedCount(entry) - 1} other${linkedCount(entry) === 2 ? '' : 's'}`}</span>
        <button type="button" class="d3d-tool-btn" data-l-unlink title="Stop sharing: ${multiCount > 1 ? 'these decals keep their' : 'this decal keeps its'} own picture and width">${multiCount > 1 ? `Make unique (${linkedSel.length})` : 'Make unique'}</button>
      </div>` : ''}
      <label class="d3d-insp-field">Group<select data-l-group class="select-full"></select></label>
    `;
    const nameIn = insp.querySelector('[data-l-name]');
    const dxIn = insp.querySelector('[data-l-dx]');
    const dzIn = insp.querySelector('[data-l-dz]');
    const widthIn = insp.querySelector('[data-l-width]');
    const scaleXIn = insp.querySelector('[data-l-scalex]');
    const scaleZIn = insp.querySelector('[data-l-scalez]');
    const rotIn = insp.querySelector('[data-l-rot]');
    const rotXIn = insp.querySelector('[data-l-rotx]');
    const rotZIn = insp.querySelector('[data-l-rotz]');
    const countIn = insp.querySelector('[data-l-count]');
    const gapIn = insp.querySelector('[data-l-gap]');
    const editPtsBtn = insp.querySelector('[data-l-edit-pts]');
    const adaptiveChk = insp.querySelector('[data-l-adaptive]');
    const grpSel = insp.querySelector('[data-l-group]');
    const unlinkBtn = insp.querySelector('[data-l-unlink]');
    if (unlinkBtn) unlinkBtn.onclick = () => {
      pushDecalUndo('make decal unique');
      for (const ent of linkedSel) delete ent.linkId;
      saveState(); renderList(); renderInspector();
      status(linkedSel.length > 1 ? `Made ${linkedSel.length} decals unique.` : `“${linkedSel[0].name || 'Decal'}” is unique now.`);
    };

    nameIn.value = entry.name || '';
    widthIn.value = Number(entry.width_m) || 3;
    scaleXIn.value = Math.round((Number(entry.scaleX ?? entry.scale) || 1) * 100) / 100;
    scaleZIn.value = Math.round((Number(entry.scaleZ ?? entry.scale) || 1) * 100) / 100;
    rotIn.value = Number(entry.rotDeg) || 0;
    rotXIn.value = Number(entry.rotXDeg) || 0;
    rotZIn.value = Number(entry.rotZDeg) || 0;
    if (arrayMeta && countIn && gapIn) {
      countIn.value = Number(arrayMeta.count) || (entry.points || []).length || 2;
      gapIn.value = Number(arrayMeta.gap) || 0;
      countIn.oninput = () => {
        const v = Math.round(Number(countIn.value));
        if (Number.isFinite(v) && v >= 1 && v <= 200) {
          pushDecalUndo('array count');
          arrayMeta.count = v;
          if (arrayMeta.adaptive === false) {
            const len = Math.hypot(arrayMeta.end.x - arrayMeta.start.x, arrayMeta.end.z - arrayMeta.start.z);
            arrayMeta.fixedStep = Math.max(0.15, len / Math.max(1, v - 1));
          }
          recomputeArrayPoints(entry);
          saveState(); rebuildMeshes(arrayEditMode); renderList();
        }
      };
      gapIn.oninput = () => {
        const v = Number(gapIn.value);
        if (Number.isFinite(v) && v >= 0) {
          pushDecalUndo('array spacing');
          arrayMeta.gap = v;
          if (v > 0) arrayMeta.fixedStep = v;
          recomputeArrayPoints(entry);
          saveState(); rebuildMeshes(arrayEditMode); renderList();
        }
      };
      if (editPtsBtn) {
        editPtsBtn.onclick = () => {
          arrayEditMode = !arrayEditMode;
          if (arrayEditMode) status('Array Edit Mode: drag Start (green) or End (red) in 3D.');
          attachGizmoToSelected();
          renderInspector();
        };
      }
      insp.querySelectorAll('[data-l-pick-pt]').forEach(btn => {
        btn.onclick = () => {
          arrayEditMode = true;
          activeArrayHandle = btn.dataset.lPickPt;
          attachGizmoToSelected();
          renderInspector();
          status(`Moving array ${activeArrayHandle} point.`);
        };
      });
      if (adaptiveChk) {
        adaptiveChk.onchange = () => {
          pushDecalUndo('adaptive mode');
          arrayMeta.adaptive = adaptiveChk.checked;
          if (!arrayMeta.adaptive) {
            const len = Math.hypot(arrayMeta.end.x - arrayMeta.start.x, arrayMeta.end.z - arrayMeta.start.z);
            arrayMeta.fixedStep = arrayMeta.gap > 0 ? arrayMeta.gap : Math.max(0.2, len / Math.max(1, (arrayMeta.count || 2) - 1));
          }
          saveState();
        };
      }
    }
    grpSel.replaceChildren(new Option('None (ungrouped)', ''), ...groups.map(g => new Option(g.name, g.id)));
    grpSel.value = entry.groupId || '';

    nameIn.oninput = () => {
      entry.name = nameIn.value;
      saveState(); renderList();
    };
    let prevDx = 0, prevDz = 0;
    const applyMoveDelta = () => {
      const rx = dxIn.value.trim(), rz = dzIn.value.trim();
      if (!rx.length || !rz.length || rx === '-' || rz === '-' || rx === '.' || rz === '.') return;
      const nx = Number(rx), nz = Number(rz);
      if (!Number.isFinite(nx) || !Number.isFinite(nz)) return;
      const stepX = nx - prevDx, stepZ = nz - prevDz;
      if (stepX === 0 && stepZ === 0) return;
      prevDx = nx; prevDz = nz;
      pushDecalUndo('decal move');
      const primaryYaw = getEntryYawRad(entry);
      const useLocal = transformSettings.space === 'local';
      const useInd = transformSettings.pivot === 'individual';
      for (const ent of selEntries) {
        let wx = stepX, wz = stepZ;
        if (useLocal) {
          const yaw = useInd ? getEntryYawRad(ent) : primaryYaw;
          [wx, wz] = localToWorldXZ(stepX, stepZ, yaw);
        }
        for (const pt of (ent.points || [])) {
          pt.x += wx;
          pt.z += wz;
        }
        if (ent.arrayMeta) {
          if (ent.arrayMeta.start) { ent.arrayMeta.start.x += wx; ent.arrayMeta.start.z += wz; }
          if (ent.arrayMeta.end) { ent.arrayMeta.end.x += wx; ent.arrayMeta.end.z += wz; }
        }
      }
      saveState(); rebuildMeshes(arrayEditMode);
    };
    dxIn.oninput = applyMoveDelta;
    dzIn.oninput = applyMoveDelta;
    widthIn.oninput = () => {
      const v = Number(widthIn.value);
      if (Number.isFinite(v) && v >= 0.1) {
        pushDecalUndo('decal width');
        for (const ent of selEntries) ent.width_m = v;
        // linked instances share the width
        const links = new Set(selEntries.map(x => x.linkId).filter(Boolean));
        if (links.size) for (const ent of entries) if (links.has(ent.linkId)) ent.width_m = v;
        saveState(); rebuildMeshes(arrayEditMode);
      }
    };
    const applyScaleAxis = (axis, nextVal) => {
      const curBase = Number(axis === 'x' ? (entry.scaleX ?? entry.scale) : (entry.scaleZ ?? entry.scale)) || 1;
      const ratio = nextVal / Math.max(0.05, curBase);
      if (!Number.isFinite(ratio) || ratio <= 0) return;
      const sxF = axis === 'x' ? ratio : 1;
      const szF = axis === 'z' ? ratio : 1;
      const useGroup = transformSettings.pivot === 'group';
      const useLocal = transformSettings.space === 'local';
      const [cx, cz] = getSelectionCentroidXZ(selEntries);
      const primaryYaw = getEntryYawRad(entry);
      const scalePos = (ox, oz) => {
        if (useLocal) {
          const [lx, lz] = worldToLocalXZ(ox - cx, oz - cz, primaryYaw);
          const [wx, wz] = localToWorldXZ(lx * sxF, lz * szF, primaryYaw);
          return [cx + wx, cz + wz];
        }
        return [cx + (ox - cx) * sxF, cz + (oz - cz) * szF];
      };
      for (const ent of selEntries) {
        const isArr = (ent.points || []).length > 1 || !!ent.arrayMeta;
        const prevSx = Number(ent.scaleX ?? ent.scale) || 1;
        const prevSz = Number(ent.scaleZ ?? ent.scale) || 1;
        ent.scaleX = axis === 'x' ? Math.max(0.05, Math.min(20, Math.round(prevSx * ratio * 1000) / 1000)) : prevSx;
        ent.scaleZ = axis === 'z' ? Math.max(0.05, Math.min(20, Math.round(prevSz * ratio * 1000) / 1000)) : prevSz;
        ent.scale = Math.round(((ent.scaleX + ent.scaleZ) * 0.5) * 1000) / 1000;
        if (useGroup && (selEntries.length > 1 || isArr)) {
          for (const pt of (ent.points || [])) {
            const [nx, nz] = scalePos(pt.x, pt.z);
            pt.x = nx; pt.z = nz;
          }
          if (ent.arrayMeta) {
            for (const endPt of [ent.arrayMeta.start, ent.arrayMeta.end]) {
              if (!endPt) continue;
              const [nx, nz] = scalePos(endPt.x, endPt.z);
              endPt.x = nx; endPt.z = nz;
            }
          }
        }
      }
      saveState(); rebuildMeshes(arrayEditMode);
    };
    scaleXIn.oninput = () => {
      const v = Number(scaleXIn.value);
      if (Number.isFinite(v) && v >= 0.05) {
        pushDecalUndo('decal scale X');
        applyScaleAxis('x', v);
      }
    };
    scaleZIn.oninput = () => {
      const v = Number(scaleZIn.value);
      if (Number.isFinite(v) && v >= 0.05) {
        pushDecalUndo('decal scale Z');
        applyScaleAxis('z', v);
      }
    };
    rotIn.oninput = () => {
      const v = Number(rotIn.value);
      if (!Number.isFinite(v)) return;
      const delta = v - (Number(entry.rotDeg) || 0);
      if (delta === 0) return;
      pushDecalUndo('decal rotation');
      const useInd = transformSettings.pivot === 'individual';
      const rad = THREE.MathUtils.degToRad(delta);
      const [cx, cz] = getSelectionCentroidXZ(selEntries);
      for (const ent of selEntries) {
        const pts = ent.points || [];
        const isArr = pts.length > 1 || !!ent.arrayMeta;
        if (isArr) ensureArrayMeta(ent);
        if (useInd) {
          for (const pt of pts) pt.rotDeg = (pt.rotDeg ?? 0) + delta;
          if (isArr && ent.arrayMeta) {
            const curLocal = Number.isFinite(Number(ent.arrayMeta.localRotDeg)) ? Number(ent.arrayMeta.localRotDeg) : (Number(ent.rotDeg) || 0);
            ent.arrayMeta.localRotDeg = curLocal + delta;
          }
        } else {
          for (const pt of pts) {
            const [nx, nz] = rotateXZ(pt.x, pt.z, cx, cz, rad);
            pt.x = nx;
            pt.z = nz;
            pt.rotDeg = (pt.rotDeg ?? 0) + delta;
          }
          if (ent.arrayMeta) {
            for (const endPt of [ent.arrayMeta.start, ent.arrayMeta.end]) {
              if (!endPt) continue;
              const [nx, nz] = rotateXZ(endPt.x, endPt.z, cx, cz, rad);
              endPt.x = nx;
              endPt.z = nz;
            }
          }
        }
        ent.rotDeg = Math.round(((Number(ent.rotDeg) || 0) + delta) * 100) / 100;
      }
      saveState(); rebuildMeshes(arrayEditMode);
    };
    const applyTiltAxis = (axisKey, inp) => {
      const v = Number(inp.value);
      if (!Number.isFinite(v)) return;
      const curVal = Number(entry[axisKey]) || 0;
      const delta = v - curVal;
      if (delta === 0) return;
      pushDecalUndo(`decal ${axisKey}`);
      const useInd = transformSettings.pivot === 'individual';
      const axisVec = axisKey === 'rotXDeg' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      const dq = new THREE.Quaternion().setFromAxisAngle(axisVec, THREE.MathUtils.degToRad(delta));
      let cx = 0, cy = 0, cz = 0, nPts = 0;
      for (const ent of selEntries) {
        for (const pt of (ent.points || [])) { cx += pt.x; cy += pt.y || 0; cz += pt.z; nPts++; }
      }
      if (nPts) { cx /= nPts; cy /= nPts; cz /= nPts; }
      const pv = new THREE.Vector3(cx, cy, cz);
      const tmpV = new THREE.Vector3();
      for (const ent of selEntries) {
        const pts = ent.points || [];
        for (const pt of pts) {
          if (!useInd && (selEntries.length > 1 || pts.length > 1)) {
            tmpV.set(pt.x - pv.x, (pt.y || 0) - pv.y, pt.z - pv.z).applyQuaternion(dq).add(pv);
            pt.x = tmpV.x; pt.y = tmpV.y; pt.z = tmpV.z;
          }
          pt[axisKey] = Math.round(((pt[axisKey] ?? ent[axisKey] ?? 0) + delta) * 100) / 100;
        }
        if (!useInd && ent.arrayMeta) {
          for (const endPt of [ent.arrayMeta.start, ent.arrayMeta.end]) {
            if (!endPt) continue;
            tmpV.set(endPt.x - pv.x, (endPt.y || 0) - pv.y, endPt.z - pv.z).applyQuaternion(dq).add(pv);
            endPt.x = tmpV.x; endPt.y = tmpV.y; endPt.z = tmpV.z;
          }
        }
        ent[axisKey] = Math.round(((Number(ent[axisKey]) || 0) + delta) * 100) / 100;
      }
      saveState(); rebuildMeshes(arrayEditMode);
    };
    if (rotXIn) rotXIn.oninput = () => applyTiltAxis('rotXDeg', rotXIn);
    if (rotZIn) rotZIn.oninput = () => applyTiltAxis('rotZDeg', rotZIn);
    grpSel.onchange = () => {
      pushDecalUndo('group change');
      for (const ent of selEntries) ent.groupId = grpSel.value || null;
      saveState(); rebuildMeshes(arrayEditMode); renderList();
    };
  }

  transformSettings.subscribe(() => {
    if (!transformControls?.dragging) attachGizmoToSelected();
    renderInspector();
  });

  function setMode(next) {
    mode = next;
    arrayStart = null;
    panel.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === next)));
    $('[data-array-opts]').hidden = next !== 'array';
    $('[data-array-opts]').style.display = next === 'array' ? 'grid' : 'none';
    if (placing) status(next === 'array' ? 'Click start point in 3D viewport…' : 'Click on any surface in 3D viewport to place decal…');
  }

  function setGizmoMode(next, fromScene = false) {
    // one transform mode for objects and decals: a decal button sets the scene's mode, which comes back here
    if (!fromScene && typeof window.setSceneTransformMode === 'function') { window.setSceneTransformMode(next); return; }
    gizmoMode = next;
    panel.querySelectorAll('[data-gizmo]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.gizmo === next)));
    attachGizmoToSelected();
  }

  function setPlacing(active) {
    placing = active;
    arrayStart = null;
    $('[data-place]').textContent = active ? 'Cancel placing' : 'Place in 3D';
    $('[data-place]').classList.toggle('attention', active);
    if (renderer?.domElement) renderer.domElement.style.cursor = active ? 'crosshair' : '';
    if (active) {
      status(mode === 'array' ? 'Click start point in 3D viewport…' : 'Click on any surface in 3D viewport to place decal…');
    } else {
      status('Choose a decal and click Place in 3D.');
    }
  }

  function raycastSurface(ndc) {
    const wRoot = typeof world === 'function' ? world() : world;
    if (!wRoot || !camera) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObject(wRoot, true);
    return hits[0] || null;
  }

  function snapY(x, z, fallbackY) {
    const wRoot = typeof world === 'function' ? world() : world;
    if (!wRoot) return fallbackY;
    const ray = new THREE.Raycaster(new THREE.Vector3(x, fallbackY + 200, z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(wRoot, true)[0];
    return hit ? hit.point.y : fallbackY;
  }

  // Listen for clicks on the 3D canvas WITHOUT stopping propagation so OrbitControls always releases pointer state cleanly.
  if (renderer?.domElement) {
    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', e => {
      if (e.button === 0 && !transformControls?.dragging) pickStart = [e.clientX, e.clientY];
    });
    dom.addEventListener('pointerup', e => {
      if (!pickStart || e.button !== 0 || transformControls?.dragging) { pickStart = null; return; }
      const [sx, sy] = pickStart;
      pickStart = null;
      if (Math.hypot(e.clientX - sx, e.clientY - sy) > 5) return;

      const r = dom.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);

      if (!placing) {
        if (arrayEditGroup.children.length && camera) {
          const ray = new THREE.Raycaster();
          ray.setFromCamera(ndc, camera);
          const hHit = ray.intersectObject(arrayEditGroup, true)[0];
          if (hHit?.object?.userData?.arrayHandle) {
            e.rtaDecalPick = { distance: -Infinity, done: false, apply() { this.done = true; } };   // the viewport click leaves it alone
            arrayEditMode = true;
            activeArrayHandle = hHit.object.userData.arrayHandle;
            attachGizmoToSelected();
            renderInspector();
            status(`Moving array ${activeArrayHandle} point.`);
            return;
          }
        }
        // Click a placed decal in 3D viewport to select (or Alt+click to deselect)
        if (group.visible && group.children.length && camera) {
          const ray = new THREE.Raycaster();
          ray.setFromCamera(ndc, camera);
          const hit = ray.intersectObject(group, true).find(h => {
            if (!h.object?.userData?.decalEntryId) return false;
            for (let cur = h.object; cur; cur = cur.parent) if (cur.visible === false) return false;
            return true;
          });
          if (hit?.object?.userData?.decalEntryId) {
            // the viewport's own click (view3d.js) runs after this one: it takes the pick when the decal is
            // the nearest object (so the surface under it is not selected too) or drops it when an object
            // stands in front; with no viewport click the pick is applied here
            const pick = { distance: hit.distance, done: false, apply: () => { if (pick.done) return; pick.done = true; applyPick(); } };
            e.rtaDecalPick = pick;
            setTimeout(pick.apply, 0);
            return;
          }
          function applyPick() {
            const did = hit.object.userData.decalEntryId;
            if (e.altKey) {
              if (deselectDecal(did)) {
                attachGizmoToSelected();
                renderList();
                renderInspector();
                const entry = entries.find(x => x.id === did);
                status(`Deselected decal “${entry?.name || 'Decal'}”.`);
              }
            } else {
              selectDecal(did, e.shiftKey);
              attachGizmoToSelected();
              renderList();
              renderInspector();
              const entry = entries.find(x => x.id === selectedId);
              if (selectedIds.size > 1) status(`Selected ${selectedIds.size} decals (Shift+click to toggle · Alt+click to deselect).`);
              else if (entry) status(`Selected decal “${entry.name || 'Decal'}”.`);
            }
          }
        }
        return;
      }

      // placing: the click belongs to the decal, the surface it lands on is not selected by the viewport
      e.rtaDecalPick = { distance: -Infinity, done: false, apply() { this.done = true; } };
      const hit = raycastSurface(ndc);
      if (!hit) { status('Click on a ground, road, or building surface.'); return; }

      const decalId = $('[data-decal-choice]').value;
      const decalObj = decals.find(x => x.id === decalId);
      const width_m = Math.max(0.1, Number($('[data-width]').value) || 3);
      const rotDeg = Number($('[data-rot]').value) || 0;

      if (mode === 'single') {
        const newEntry = {
          id: 'd3d_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          name: `${decalObj?.name || 'Decal'} ${entries.length + 1}`,
          decalId,
          width_m,
          scale: 1,
          rotDeg,
          visible: true,
          groupId: null,
          points: [{ x: hit.point.x, y: hit.point.y, z: hit.point.z, rotDeg }],
        };
        pushDecalUndo('place decal');
        entries.push(newEntry);
        selectDecal(newEntry.id, false);
        setPlacing(false);
        saveState(); rebuildMeshes(); renderList(); renderInspector();
        status(`Placed “${newEntry.name}”. Orbit normally or click Move/Rotate gizmo.`);
      } else {
        if (!arrayStart) {
          arrayStart = hit.point.clone();
          status('Start point set. Now click the end point for the decal array…');
          return;
        }
        const end = hit.point.clone();
        const count = Math.max(2, Math.min(200, Math.round(Number($('[data-count]').value) || 5)));
        const gap = Math.max(0, Number($('[data-gap]').value) || 0);
        const dx = end.x - arrayStart.x, dz = end.z - arrayStart.z;
        const pts = [];
        const baseYaw = Math.atan2(dx, dz) * 180 / Math.PI;
        if (gap > 0) {
          const placed = scatterArray([arrayStart.x, arrayStart.z], [dx, dz], { count, gap, y: arrayStart.y });
          for (const p of placed) {
            pts.push({ x: p.x, y: snapY(p.x, p.z, arrayStart.y), z: p.z, rotDeg: rotDeg + baseYaw });
          }
        } else {
          for (let i = 0; i < count; i++) {
            const t = count === 1 ? 0 : i / (count - 1);
            const px = arrayStart.x + dx * t;
            const pz = arrayStart.z + dz * t;
            pts.push({ x: px, y: snapY(px, pz, arrayStart.y), z: pz, rotDeg: rotDeg + baseYaw });
          }
        }
        const newEntry = {
          id: 'd3d_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          name: `${decalObj?.name || 'Decal'} Array ${entries.length + 1}`,
          decalId,
          width_m,
          scale: 1,
          rotDeg,
          visible: true,
          groupId: null,
          arrayMeta: {
            start: { x: arrayStart.x, y: arrayStart.y, z: arrayStart.z },
            end: { x: end.x, y: end.y, z: end.z },
            count,
            gap,
            localRotDeg: rotDeg,
          },
          points: pts,
        };
        pushDecalUndo('place decal array');
        entries.push(newEntry);
        selectDecal(newEntry.id, false);
        arrayStart = null;
        setPlacing(false);
        saveState(); rebuildMeshes(); renderList(); renderInspector();
        status(`Placed “${newEntry.name}” (${pts.length} decals).`);
      }
    });
  }

  $('[data-decal-choice]').onchange = syncPreview;
  $('[data-refresh]').onclick = refreshDecals;
  $('[data-import]').onclick = () => $('[data-file]').click();
  $('[data-decal-editor]').onclick = () => openDecalEditor(THREE, {
    onSaved: async created => {
      await refreshDecals();
      $('[data-decal-choice]').value = created.id;
      syncPreview();
      status(`Saved “${created.name}” from Decal Editor.`);
    },
  });
  $('[data-file]').onchange = async () => {
    const f = $('[data-file]').files[0];
    $('[data-file]').value = '';
    if (!f) return;
    const fd = new FormData();
    fd.append('file', f);
    try {
      status('Importing decal…');
      const r = await fetch('/api/decals/import', { method: 'POST', body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail || r.statusText);
      await refreshDecals();
      $('[data-decal-choice]').value = d.id;
      syncPreview();
      status(`Imported ${d.name}.`);
    } catch (e) { status(e.message); }
  };
  panel.querySelectorAll('[data-mode]').forEach(b => { b.onclick = () => setMode(b.dataset.mode); });
  panel.querySelectorAll('[data-gizmo]').forEach(b => { b.onclick = () => setGizmoMode(b.dataset.gizmo); });
  $('[data-new-group]').onclick = () => {
    pushDecalUndo('create group');
    const grp = {
      id: 'dgrp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      name: `Decal Group ${groups.length + 1}`,
      visible: true,
    };
    groups.push(grp);
    const targets = selectedIds.size ? selectedIds : (selectedId ? new Set([selectedId]) : new Set());
    for (const e of entries) {
      if (targets.has(e.id)) e.groupId = grp.id;
    }
    saveState(); rebuildMeshes(); renderList(); renderInspector();
    status(`Created “${grp.name}”.`);
  };
  $('[data-place]').onclick = () => setPlacing(!placing);
  $('[data-clear]').onclick = () => {
    if (entries.length || groups.length) pushDecalUndo('clear decals');
    entries = [];
    groups = [];
    selectDecal(null);
    saveState(); rebuildMeshes(); renderList(); renderInspector();
    status('Cleared all 3D decals for this scene.');
  };

  setMode('single');
  setGizmoMode('select');
  refreshDecals().then(loadEntries);

  function findDecalGroups(query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return [];
    const exact = groups.filter(g => String(g.name || '').toLowerCase() === q || g.id.toLowerCase() === q);
    if (exact.length) return exact;
    return groups.filter(g => String(g.name || '').toLowerCase().includes(q));
  }

  function setAllVisible(vis) {
    const on = !!vis;
    group.visible = on;
    for (const g of groups) g.visible = on;
    for (const e of entries) e.visible = on;
    if (!on) {
      selectDecal(null);
      attachGizmoToSelected();
    }
    saveState();
    rebuildMeshes();
    renderList();
    renderInspector();
    return entries.length;
  }

  function setGroupVisible(groupQuery, vis) {
    const on = !!vis;
    const matched = findDecalGroups(groupQuery);
    if (!matched.length) return { matchedGroups: [], count: 0 };
    if (on) group.visible = true;
    const gIds = new Set(matched.map(g => g.id));
    let count = 0;
    for (const g of matched) g.visible = on;
    for (const e of entries) {
      if (e.groupId && gIds.has(e.groupId)) {
        e.visible = on;
        if (!on) deselectDecal(e.id);
        count++;
      }
    }
    if (!on) attachGizmoToSelected();
    saveState();
    rebuildMeshes();
    renderList();
    renderInspector();
    return { matchedGroups: matched.map(g => g.name), count };
  }

  function selectAllDecals() {
    const visibleEntries = group.visible ? entries.filter(e => isEntryVisible(e)) : [];
    selectedIds = new Set(visibleEntries.map(e => e.id));
    selectedId = visibleEntries.length ? visibleEntries[visibleEntries.length - 1].id : null;
    announceSelection();
    attachGizmoToSelected();
    renderList();
    renderInspector();
    return visibleEntries.length;
  }

  function clearDecalSelection() {
    selectDecal(null);
    attachGizmoToSelected();
    renderList();
    renderInspector();
  }

  // The scene's shortcuts on selected decals (shortcuts.js): duplicate, delete, hide, unhide, invert, frame
  const selectedList = () => (selectedIds.size ? [...selectedIds] : (selectedId ? [selectedId] : [])).filter(id => entries.some(x => x.id === id));
  function duplicateSelectedDecals({ linked = false } = {}) {
    const ids = selectedList();
    if (!ids.length) return 0;
    pushDecalUndo(linked ? 'instance decal' : 'duplicate decal');
    const made = [];
    for (const id of ids) {
      const at = entries.findIndex(x => x.id === id);
      const copy = copyEntry(entries[at], linked);
      copy.points = (copy.points || []).map(pt => ({ ...pt, x: pt.x + 1.5, z: pt.z + 1.5 }));
      if (copy.arrayMeta) {
        if (copy.arrayMeta.start) { copy.arrayMeta.start.x += 1.5; copy.arrayMeta.start.z += 1.5; }
        if (copy.arrayMeta.end) { copy.arrayMeta.end.x += 1.5; copy.arrayMeta.end.z += 1.5; }
      }
      entries.splice(at + 1, 0, copy);
      made.push(copy.id);
    }
    selectedIds = new Set(made);
    selectedId = made[made.length - 1];
    announceSelection();
    saveState(); rebuildMeshes(); renderList(); renderInspector();
    status(`${linked ? 'Made linked instances of' : 'Duplicated'} ${made.length} decal${made.length === 1 ? '' : 's'}.`);
    return made.length;
  }
  function deleteSelectedDecals() {
    const ids = new Set(selectedList());
    if (!ids.size) return 0;
    pushDecalUndo('delete decal');
    entries = entries.filter(x => !ids.has(x.id));
    selectDecal(null);
    saveState(); rebuildMeshes(); renderList(); renderInspector();
    status(`Deleted ${ids.size} decal${ids.size === 1 ? '' : 's'}.`);
    onChange();
    return ids.size;
  }
  function hideSelectedDecals() {
    const ids = new Set(selectedList());
    if (!ids.size) return 0;
    for (const e of entries) if (ids.has(e.id)) e.visible = false;
    selectDecal(null);
    saveState(); rebuildMeshes(); renderList(); renderInspector();
    status(`Hidden ${ids.size} decal${ids.size === 1 ? '' : 's'}.`);
    return ids.size;
  }
  function unhideAllDecals() {
    const hidden = entries.filter(e => e.visible === false);
    if (!hidden.length) return 0;
    for (const e of hidden) e.visible = true;
    saveState(); rebuildMeshes(true); renderList(); renderInspector();
    return hidden.length;
  }
  function invertDecalSelection() {
    const visibleEntries = group.visible ? entries.filter(e => isEntryVisible(e)) : [];
    const next = visibleEntries.filter(e => !selectedIds.has(e.id)).map(e => e.id);
    selectedIds = new Set(next);
    selectedId = next.length ? next[next.length - 1] : null;
    announceSelection();
    attachGizmoToSelected(); renderList(); renderInspector();
    return next.length;
  }
  function frameSelectedDecals() {
    const ids = selectedList();
    if (!ids.length || !camera || !controls) return false;
    const box = new THREE.Box3();
    for (const id of ids) { const r = entryRoots.get(id); if (r) box.expandByObject(r); }
    if (box.isEmpty()) return false;
    const c = box.getCenter(new THREE.Vector3());
    const radius = Math.max(1.2, box.getBoundingSphere(new THREE.Sphere()).radius || 2);
    const dist = Math.max(4, (radius / Math.sin(THREE.MathUtils.degToRad(camera.fov || 45) * 0.5)) * 1.25);
    const dir = camera.position.clone().sub(controls.target);
    if (dir.lengthSq() < 1e-8) dir.set(0.55, 0.72, 0.65);
    camera.position.copy(c).add(dir.normalize().multiplyScalar(dist));
    controls.target.copy(c);
    controls.update();
    return true;
  }

  function deleteAllDecals() {
    const n = entries.length;
    if (!n && !groups.length) return 0;
    pushDecalUndo('delete all decals');
    entries = [];
    groups = [];
    selectDecal(null);
    attachGizmoToSelected();
    saveState();
    rebuildMeshes();
    renderList();
    renderInspector();
    return n;
  }

  function deleteDecalGroup(groupQuery) {
    const matched = findDecalGroups(groupQuery);
    if (!matched.length) return { matchedGroups: [], count: 0 };
    pushDecalUndo('delete decal group');
    const gIds = new Set(matched.map(g => g.id));
    const before = entries.length;
    entries = entries.filter(e => !e.groupId || !gIds.has(e.groupId));
    groups = groups.filter(g => !gIds.has(g.id));
    for (const id of [...selectedIds]) {
      if (!entries.some(e => e.id === id)) selectedIds.delete(id);
    }
    if (selectedId && !entries.some(e => e.id === selectedId)) {
      selectedId = selectedIds.size ? [...selectedIds][selectedIds.size - 1] : null;
    }
    attachGizmoToSelected();
    saveState();
    rebuildMeshes();
    renderList();
    renderInspector();
    return { matchedGroups: matched.map(g => g.name), count: before - entries.length };
  }

  function focusDecals() {
    if (!group.children.length || !camera || !controls) return false;
    const box = new THREE.Box3();
    group.traverse(n => {
      if (n.isMesh && n.visible) box.expandByObject(n);
    });
    if (box.isEmpty()) return false;
    const c = box.getCenter(new THREE.Vector3());
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const radius = Math.max(1.2, sphere.radius || 2);
    const fovRad = THREE.MathUtils.degToRad(camera.fov || 45);
    const dist = Math.max(4, (radius / Math.sin(fovRad * 0.5)) * 1.25);
    camera.position.set(c.x + dist * 0.55, c.y + dist * 0.72, c.z + dist * 0.65);
    controls.target.copy(c);
    controls.update();
    return true;
  }

  function getStats() {
    const vis = entries.filter(e => isEntryVisible(e)).length;
    return {
      total: entries.length,
      visible: group.visible ? vis : 0,
      hidden: entries.length - (group.visible ? vis : 0),
      groupCount: groups.length,
      groups: groups.map(g => ({
        id: g.id,
        name: g.name,
        visible: g.visible !== false,
        count: entries.filter(e => e.groupId === g.id).length,
      })),
    };
  }

  function captureVisibility() {
    return {
      groupVisible: group.visible,
      groups: groups.map(g => [g.id, g.visible !== false]),
      entries: entries.map(e => [e.id, e.visible !== false]),
    };
  }

  function restoreVisibility(snap) {
    if (!snap || typeof snap !== 'object') return setAllVisible(true);
    group.visible = snap.groupVisible !== false;
    const gMap = new Map(snap.groups || []);
    const eMap = new Map(snap.entries || []);
    for (const g of groups) {
      if (gMap.has(g.id)) g.visible = !!gMap.get(g.id);
    }
    for (const e of entries) {
      if (eMap.has(e.id)) e.visible = !!eMap.get(e.id);
    }
    saveState();
    rebuildMeshes();
    renderList();
    renderInspector();
    return entries.length;
  }

  const api = {
    group,
    reload: () => { loadEntries(); },
    storageKey,
    getSelectedIds: () => [...selectedIds],
    refresh: refreshDecals,
    isPlacing: () => placing,
    isDragging: () => !!transformControls?.dragging,
    cancel: () => setPlacing(false),
    setAllVisible,
    setGroupVisible,
    captureVisibility,
    restoreVisibility,
    selectAll: selectAllDecals,
    clearSelection: clearDecalSelection,
    hasSelection: () => selectedList().length > 0,
    // the camera's focus on a new selection (view3d.js focusSelectionNow): which decals, and where
    selectionKey: () => selectedList().join(','),
    selectionBounds: () => { const box = new THREE.Box3(); for (const id of selectedList()) { const r = entryRoots.get(id); if (r) box.expandByObject(r); } return box; },
    // isolate selected (console-commands.js): only these decals shown, kept selected
    isolate: ids => {
      const keep = new Set((ids || []).filter(id => entries.some(x => x.id === id)));
      if (!keep.size) return 0;
      group.visible = true;
      for (const g of groups) if (entries.some(e => e.groupId === g.id && keep.has(e.id))) g.visible = true;
      for (const e of entries) e.visible = keep.has(e.id);
      selectedIds = new Set(keep);
      selectedId = [...keep].pop();
      saveState(); rebuildMeshes(); attachGizmoToSelected(); renderList(); renderInspector();
      return keep.size;
    },
    // Box/Circle/Lasso in the viewport (view3d.js applyRegionSelection): the decals picked, as the selection
    setSelection: ids => {
      const known = (ids || []).filter(id => entries.some(x => x.id === id));
      selectedIds = new Set(known);
      selectedId = known.length ? known[known.length - 1] : null;
      announceSelection();
      attachGizmoToSelected(); renderList(); renderInspector();
      if (known.length) status(`Selected ${known.length} decal${known.length === 1 ? '' : 's'}.`);
      return known.length;
    },
    duplicateSelected: duplicateSelectedDecals,
    deleteSelected: deleteSelectedDecals,
    hideSelected: hideSelectedDecals,
    unhideAll: unhideAllDecals,
    invertSelection: invertDecalSelection,
    frameSelected: frameSelectedDecals,
    // the scene's transform mode (Select/Move/Rotate/Scale), followed by the decal gizmo
    setGizmoMode: m => { if (['select', 'translate', 'rotate', 'scale'].includes(m) && m !== gizmoMode) setGizmoMode(m, true); },
    deleteAll: deleteAllDecals,
    deleteGroup: deleteDecalGroup,
    focusDecals,
    openEditor: () => { $('[data-decal-editor]')?.click(); return true; },
    getStats,
    getGroups: () => groups.map(g => ({ id: g.id, name: g.name, visible: g.visible !== false })),
    get count() { return entries.length; },
  };
  window.rtaDecalsAPI = api;
  return api;
}
