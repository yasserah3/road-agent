// Unified 4-tab hovering Object Editor window: Edit mode, UV, Materials, Material package.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from './gltf-loader.js';
import { mountObjectMaterials, mountObjectMaterialPackage, materialRequest } from './object-materials.js';
import { packEdits, rememberEdits } from './geometry-edits.js';
import {
  defaultCollider,
  normalizeCollider,
  buildColliderPreviewGroup,
  COLLISION_LAYERS,
} from './collider-utils.js';
import {
  extractTopology,
  moveVertices,
  mergeVertices,
  snapVertices,
  smoothVertices,
  deleteVertices,
  deleteEdges,
  deleteFaces,
  flipFaceNormals,
  subdivideFaces,
  insetFaces,
  extrudeFaces,
  pokeFaces,
  duplicateFaces,
  flattenFaces,
  bridgeEdges,
  selectEdgeLoop,
  projectBoxUV,
  projectPlanarUV,
  projectCylinderUV,
  projectSphereUV,
  packUVIslands,
  weldUVs,
  alignUVs,
  snapUVs,
  relaxUVs,
  transformUVs,
  unwrapFacesToEmptyUdimTile,
  ensureUVAttribute,
} from './mesh-edit-ops.js';

const CSS_ID = 'rta-object-editor-css';
function ensureStyles() {
  if (document.getElementById(CSS_ID)) return;
  const s = document.createElement('style');
  s.id = CSS_ID;
  s.textContent = `
    .oe-dialog{--oe-bar:#121b22;--oe-body:#202c36;--oe-card:#18232c;--oe-line:#384b5c;--oe-accent:#22a7e0;width:min(1240px,96vw);height:min(860px,92vh);padding:0;background:var(--oe-body);color:#eef4f8;border:1px solid var(--oe-line);border-radius:12px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 28px 80px rgba(0,0,0,.65)}
    .oe-dialog::backdrop{background:rgba(6,10,14,.72);backdrop-filter:blur(4px)}
    .oe-header{display:flex;align-items:flex-end;gap:14px;background:var(--oe-bar);padding:10px 14px 0;border-bottom:1px solid var(--oe-line);user-select:none}
    .oe-title{display:flex;align-items:center;gap:8px;padding:0 8px 10px 4px;font-size:13px;font-weight:600;color:#cfe2f0;white-space:nowrap}
    .oe-tabs{display:flex;align-items:flex-end;gap:4px;flex:1;min-width:0}
    .oe-tab{position:relative;display:inline-flex;align-items:center;gap:7px;padding:9px 16px;font-size:12.5px;font-weight:500;color:#8aa0b2;background:transparent;border:1px solid transparent;border-bottom:none;border-radius:8px 8px 0 0;cursor:pointer;opacity:.68;transition:opacity .18s ease,color .18s ease,background .18s ease}
    .oe-tab:hover{opacity:.9;color:#d6e6f2;background:rgba(255,255,255,.04)}
    .oe-tab[aria-selected="true"]{opacity:1;color:#fff;font-weight:600;background:var(--oe-body);border-color:var(--oe-line);margin-bottom:-1px;padding-bottom:10px;z-index:2}
    .oe-close{margin-bottom:7px;background:transparent;border:1px solid transparent;color:#9eb3c4;border-radius:6px;width:30px;height:30px;font-size:18px;line-height:1;cursor:pointer}
    .oe-close:hover{background:rgba(255,255,255,.08);color:#fff}
    .oe-body{flex:1;min-height:0;position:relative;background:var(--oe-body);display:flex;flex-direction:column}
    .oe-pane{flex:1;min-height:0;display:flex;flex-direction:column}
    .oe-pane[hidden]{display:none}
    .oe-subbar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;background:var(--oe-card);border-bottom:1px solid var(--oe-line);flex-wrap:wrap}
    .oe-seg{display:inline-flex;gap:4px;background:#10181f;padding:3px;border-radius:8px;border:1px solid var(--oe-line)}
    .oe-seg button{display:inline-flex;align-items:center;gap:5px;padding:6px 11px;font-size:12px;border-radius:6px;border:none;background:transparent;color:#93a8b8;cursor:pointer;transition:background .16s ease,color .16s ease}
    .oe-seg button[aria-pressed="true"]{background:var(--oe-accent);color:#fff;font-weight:600}
    .oe-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
    .oe-btn{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;font-size:12px;border-radius:6px;border:1px solid var(--oe-line);background:#243442;color:#e6f0f7;cursor:pointer;transition:background .15s ease,opacity .15s ease}
    .oe-btn:hover:not(:disabled){background:#2e4456}
    .oe-btn.primary{background:#127ba5;border-color:#2898c7;color:#fff}
    .oe-btn:disabled{opacity:.42;cursor:not-allowed}
    .oe-btn.primary.is-dirty{background:#b42318;border-color:#e5484d}
    .oe-btn.primary.is-dirty:hover:not(:disabled){background:#c9302c}
    .oe-ask{border:1px solid var(--oe-line);border-radius:10px;background:#14202b;color:#e6f0f7;padding:18px 20px;max-width:380px}
    .oe-ask::backdrop{background:rgba(0,0,0,.45)}
    .oe-ask h3{margin:0 0 6px;font-size:15px}.oe-ask p{margin:0 0 16px;font-size:13px;color:#9eb3c4;line-height:1.45}
    .oe-ask .oe-ask-row{display:flex;gap:8px;justify-content:flex-end}
    .oe-split{flex:1;min-height:0;display:grid;grid-template-columns:230px 1fr;gap:0}
    .oe-tools{padding:10px;background:var(--oe-card);border-right:1px solid var(--oe-line);overflow-y:auto;display:flex;flex-direction:column}
    .oe-tool-group-label{font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:#7e96aa;margin:4px 2px 8px}
    .oe-tool{display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:8px 10px;margin:0 0 6px;font-size:12px;border-radius:7px;border:1px solid var(--oe-line);background:#22313f;color:#e6f0f7;cursor:pointer;max-height:42px;opacity:1;transform:translateX(0);transition:opacity .22s ease,max-height .24s ease,transform .22s ease,margin .22s ease,padding .22s ease,border-width .22s ease,background .15s ease}
    .oe-tool:hover:not(:disabled){background:#2c4052;border-color:#54748f}
    .oe-tool.is-hidden{opacity:0;max-height:0;padding-top:0;padding-bottom:0;margin-bottom:0;border-width:0;transform:translateX(-10px);pointer-events:none;overflow:hidden}
    .oe-tool svg,.oe-tab svg,.oe-btn svg,.oe-seg svg{width:14px;height:14px;flex-shrink:0;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    .oe-viewport{position:relative;min-height:0;background:#13202b;overflow:hidden}
    .oe-viewport canvas{display:block;width:100%;height:100%;touch-action:none}
    .oe-hint-pill{position:absolute;left:12px;bottom:12px;background:rgba(14,23,32,.82);border:1px solid var(--oe-line);color:#bcd0e0;font-size:11.5px;padding:6px 10px;border-radius:8px;pointer-events:none;backdrop-filter:blur(8px)}
    .oe-uv-split{flex:1;min-height:0;display:grid;grid-template-columns:1.05fr 1fr}
    .oe-uv-left{display:flex;flex-direction:column;min-height:0;border-right:1px solid var(--oe-line);background:var(--oe-card)}
    .oe-uv-toolbar{padding:10px;border-bottom:1px solid var(--oe-line);display:flex;flex-direction:column;gap:8px}
    .oe-uv-toolbar-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
    .oe-uv-toolbar select{background:#14212d;color:#eef4f8;border:1px solid var(--oe-line);border-radius:6px;padding:5px 8px;font-size:12px}
    .oe-uv-canvas-wrap{flex:1;min-height:220px;position:relative;background:#0f171f;overflow:hidden}
    .oe-uv-canvas-wrap canvas{display:block;width:100%;height:100%;touch-action:none}
    .oe-status{padding:6px 12px;font-size:12px;color:#b8cde0;background:var(--oe-bar);border-top:1px solid var(--oe-line);margin:0}
    .oe-mount{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column}
    .oe-mount .studio-body{flex:1;min-height:0}
    .oe-col-split{flex:1;min-height:0;display:grid;grid-template-columns:340px 1fr}
    .oe-col-panel{padding:14px;background:var(--oe-card);border-right:1px solid var(--oe-line);overflow-y:auto;display:flex;flex-direction:column;gap:12px}
    .oe-col-switch{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:10px;background:#101a23;border:1px solid var(--oe-line);cursor:pointer;font-weight:600;font-size:13px}
    .oe-col-switch.is-on{border-color:#22d3ee;background:rgba(34,211,238,.1)}
    .oe-col-types{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
    .oe-col-type{display:flex;flex-direction:column;align-items:center;gap:4px;padding:9px 6px;border-radius:8px;border:1px solid var(--oe-line);background:#1b2833;color:#bfd1e0;cursor:pointer;font-size:12px;font-weight:600;transition:all .15s}
    .oe-col-type:hover{border-color:#53738f;background:#223240}
    .oe-col-type[aria-pressed="true"]{background:#127ba5;border-color:#38bdf8;color:#fff}
    .oe-col-type small{font-size:10px;font-weight:400;opacity:.8}
    .oe-col-card{padding:10px 12px;border-radius:9px;background:#121b22;border:1px solid var(--oe-line);display:flex;flex-direction:column;gap:9px}
    .oe-col-row{display:flex;flex-direction:column;gap:4px;font-size:12px}
    .oe-col-row-h{display:flex;justify-content:space-between;color:#bfd1e0}
    .oe-col-row input[type="range"]{width:100%;accent-color:var(--oe-accent)}
    .oe-col-row select{background:#18242e;color:#eef4f8;border:1px solid var(--oe-line);border-radius:6px;padding:6px 8px;font-size:12px}
    .oe-col-chk{display:flex;align-items:center;gap:8px;font-size:12px;color:#d6e4f0;cursor:pointer}
    .oe-col-array-pill{padding:8px 10px;border-radius:8px;background:rgba(16,185,129,.12);border:1px solid rgba(16,185,129,.35);color:#a7f3d0;font-size:11.5px;line-height:1.4}
  `;
  document.head.appendChild(s);
}

const ICONS = {
  edit: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  uv: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 12h18M12 3v18"/></svg>',
  mat: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18c1.5 0 2-1 2-2s-.5-1.5 0-2 1.5-.5 2.5-.5c2 0 4.5-1.2 4.5-4.5A9 9 0 0 0 12 3z"/></svg>',
  pkg: '<svg viewBox="0 0 24 24"><path d="m16.5 9.4-9-5.19"/><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96 12 12.01l8.73-5.05M12 22.08V12"/></svg>',
  collider: '<svg viewBox="0 0 24 24"><path d="M12 2 4 5v6c0 5.5 3.4 10.6 8 12 4.6-1.4 8-6.5 8-12V5l-8-3z"/><path d="m9 12 2 2 4-4"/></svg>',
  vertex: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><circle cx="5" cy="5" r="2"/><circle cx="19" cy="19" r="2"/></svg>',
  edge: '<svg viewBox="0 0 24 24"><line x1="5" y1="19" x2="19" y2="5"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/></svg>',
  face: '<svg viewBox="0 0 24 24"><polygon points="4 6 20 4 18 20 6 18"/></svg>',
  move: '<svg viewBox="0 0 24 24"><path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/></svg>',
  merge: '<svg viewBox="0 0 24 24"><path d="M8 6l4 4 4-4M12 10v10M5 17h14"/></svg>',
  snap: '<svg viewBox="0 0 24 24"><path d="M3 3h6v6H3zM15 15h6v6h-6zM9 6h6v6h6"/></svg>',
  subdivide: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18"/><line x1="12" y1="3" x2="12" y2="21"/><line x1="3" y1="12" x2="21" y2="12"/></svg>',
  inset: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18"/><rect x="8" y="8" width="8" height="8"/></svg>',
  extrude: '<svg viewBox="0 0 24 24"><path d="M4 16l8 4 8-4M4 11l8 4 8-4M12 3v9m-3-3 3-3 3 3"/></svg>',
  flip: '<svg viewBox="0 0 24 24"><path d="M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3M12 2v20"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>',
  box: '<svg viewBox="0 0 24 24"><path d="M21 16V8l-9-5-9 5v8l9 5 9-5zM3.27 6.96 12 12l8.73-5.04M12 22V12"/></svg>',
  planar: '<svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" rx="1"/><path d="M12 2v4M12 18v4"/></svg>',
  rotate: '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
  scale: '<svg viewBox="0 0 24 24"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
  group: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="M11 7h6v4"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>',
  save: '<svg viewBox="0 0 24 24"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/></svg>',
};

async function loadObjectScene(object) {
  const shared = object.root || window.sceneObjectRoot?.(object.id);
  if (shared) return shared.clone(true);
  const catalog = await materialRequest('/api/objects/' + object.id + '/materials');
  const gltf = await new GLTFLoader().loadAsync(catalog.url + '?revision=' + catalog.revision);
  return gltf.scene;
}

function collectEditableMeshes(root) {
  const meshes = [];
  root.traverse(n => {
    if (n.isMesh && n.geometry?.attributes?.position) meshes.push(n);
  });
  return meshes;
}

export function openObjectEditor(object, { initialTab = 'edit', onChange = () => {}, onSaved = () => {} } = {}) {
  ensureStyles();
  const dialog = document.createElement('dialog');
  dialog.className = 'studio-dialog oe-dialog';
  dialog.setAttribute('aria-label', 'Object editor');
  dialog.dataset.rtaKeys = 'H Alt+H';   // hide / unhide faces here, not the scene's objects (shortcuts.js)
  dialog.innerHTML = `
    <div class="oe-header">
      <div class="oe-title">${ICONS.box}<span data-obj-name></span></div>
      <div class="oe-tabs" role="tablist" aria-label="Object editor sections">
        <button type="button" class="oe-tab" role="tab" data-tab="edit" aria-selected="true">${ICONS.edit}<span>Edit mode</span></button>
        <button type="button" class="oe-tab" role="tab" data-tab="uv" aria-selected="false">${ICONS.uv}<span>UV</span></button>
        <button type="button" class="oe-tab" role="tab" data-tab="materials" aria-selected="false">${ICONS.mat}<span>Materials</span></button>
        <button type="button" class="oe-tab" role="tab" data-tab="package" aria-selected="false">${ICONS.pkg}<span>Material package</span></button>
        <button type="button" class="oe-tab" role="tab" data-tab="collider" aria-selected="false">${ICONS.collider}<span>Collider</span></button>
        <button type="button" class="oe-tab" role="tab" data-tab="simulations" aria-selected="false" data-sim-tab hidden>✨<span>Simulations</span></button>
      </div>
      <button type="button" class="oe-btn" data-save-to-system title="Save this object with its textures, materials, coordinates, collider &amp; simulations to the Global System Library" style="margin-right:8px;white-space:nowrap">🏛 <span>Save to System</span></button>
      <button type="button" class="oe-close" data-close aria-label="Close object editor">×</button>
    </div>
    <div class="oe-body">
      <section class="oe-pane" data-pane="edit">
        <div class="oe-subbar">
          <div class="oe-seg" role="group" aria-label="Selection mode">
            <button type="button" data-edit-mode="vertex" aria-pressed="false">${ICONS.vertex}<span>Vertex</span></button>
            <button type="button" data-edit-mode="edge" aria-pressed="false">${ICONS.edge}<span>Edge</span></button>
            <button type="button" data-edit-mode="face" aria-pressed="true">${ICONS.face}<span>Face</span></button>
          </div>
          <div class="oe-seg" role="group" aria-label="Transform the selection">
            <button type="button" data-gizmo-mode="translate" aria-pressed="true" title="Move the selection with arrows">${ICONS.move}<span>Move</span></button>
            <button type="button" data-gizmo-mode="rotate" aria-pressed="false" title="Rotate the selection round its centre">${ICONS.rotate}<span>Rotate</span></button>
            <button type="button" data-gizmo-mode="scale" aria-pressed="false" title="Scale the selection from its centre">${ICONS.scale}<span>Scale</span></button>
          </div>
          <div class="oe-actions">
            <button type="button" class="oe-btn" data-edit-all>Select all</button>
            <button type="button" class="oe-btn" data-edit-clear>Clear</button>
            <button type="button" class="oe-btn" data-edit-hide title="Hide (H): a face hides itself; an edge hides the faces on it; a vertex hides every face around it. Hidden faces stay in the object (only out of view here)">Hide</button>
            <button type="button" class="oe-btn" data-edit-unhide disabled title="Show every hidden face again (Alt+H)">Unhide all</button>
            <button type="button" class="oe-btn" data-edit-undo disabled>${ICONS.undo}<span>Undo</span></button>
            <button type="button" class="oe-btn primary" data-edit-apply>${ICONS.save}<span>Save to scene</span></button>
          </div>
        </div>
        <div class="oe-split">
          <aside class="oe-tools" aria-label="Edit tools">
            <div class="oe-tool-group-label" data-tool-heading>Face tools</div>
            <button type="button" class="oe-tool" data-for="vertex" data-op="v-up">${ICONS.move}<span>Move +Y (0.25m)</span></button>
            <button type="button" class="oe-tool" data-for="vertex" data-op="v-down">${ICONS.move}<span>Move -Y (0.25m)</span></button>
            <button type="button" class="oe-tool" data-for="vertex" data-op="v-right">${ICONS.move}<span>Move +X (0.25m)</span></button>
            <button type="button" class="oe-tool" data-for="vertex" data-op="v-left">${ICONS.move}<span>Move -X (0.25m)</span></button>
            <button type="button" class="oe-tool" data-for="vertex" data-op="v-fwd">${ICONS.move}<span>Move +Z (0.25m)</span></button>
            <button type="button" class="oe-tool" data-for="vertex" data-op="v-back">${ICONS.move}<span>Move -Z (0.25m)</span></button>
            <button type="button" class="oe-tool" data-for="vertex" data-op="v-smooth">${ICONS.inset}<span>Smooth vertices</span></button>
            <button type="button" class="oe-tool" data-for="vertex" data-op="v-merge">${ICONS.merge}<span>Merge selected</span></button>
            <button type="button" class="oe-tool" data-for="vertex" data-op="v-snap">${ICONS.snap}<span>Snap to grid</span></button>
            <button type="button" class="oe-tool" data-for="vertex" data-op="v-del">${ICONS.trash}<span>Delete vertices</span></button>

            <button type="button" class="oe-tool" data-for="edge" data-op="e-loop">${ICONS.group}<span>Select edge loop</span></button>
            <button type="button" class="oe-tool" data-for="edge" data-op="e-subdivide">${ICONS.subdivide}<span>Subdivide edge</span></button>
            <button type="button" class="oe-tool" data-for="edge" data-op="e-bridge">${ICONS.merge}<span>Bridge edges</span></button>
            <button type="button" class="oe-tool" data-for="edge" data-op="e-bevel">${ICONS.inset}<span>Bevel / Inset</span></button>
            <button type="button" class="oe-tool" data-for="edge" data-op="e-extrude">${ICONS.extrude}<span>Extrude edge</span></button>
            <button type="button" class="oe-tool" data-for="edge" data-op="e-flip">${ICONS.flip}<span>Flip connected</span></button>
            <button type="button" class="oe-tool" data-for="edge" data-op="e-del">${ICONS.trash}<span>Delete edges</span></button>

            <button type="button" class="oe-tool" data-for="face" data-op="f-extrude">${ICONS.extrude}<span>Extrude faces</span></button>
            <button type="button" class="oe-tool" data-for="face" data-op="f-inset">${ICONS.inset}<span>Inset faces</span></button>
            <button type="button" class="oe-tool" data-for="face" data-op="f-subdivide">${ICONS.subdivide}<span>Subdivide faces</span></button>
            <button type="button" class="oe-tool" data-for="face" data-op="f-poke">${ICONS.vertex}<span>Poke faces</span></button>
            <button type="button" class="oe-tool" data-for="face" data-op="f-duplicate">${ICONS.face}<span>Duplicate faces</span></button>
            <button type="button" class="oe-tool" data-for="face" data-op="f-flatten">${ICONS.planar}<span>Flatten faces</span></button>
            <button type="button" class="oe-tool" data-for="face" data-op="f-flip">${ICONS.flip}<span>Flip normals</span></button>
            <button type="button" class="oe-tool" data-for="face" data-op="f-del">${ICONS.trash}<span>Delete faces</span></button>
          </aside>
          <div class="oe-viewport" data-edit-viewport>
            <div class="oe-hint-pill" data-edit-hint>Click to select · Shift+click to multi-select · Move / Rotate / Scale with the gizmo · Ctrl+Z undo · H hide · Alt+H unhide · Drag to orbit</div>
          </div>
        </div>
      </section>

      <section class="oe-pane" data-pane="uv" hidden>
        <div class="oe-uv-split">
          <div class="oe-uv-left">
            <div class="oe-uv-toolbar">
              <div class="oe-uv-toolbar-row">
                <div class="oe-seg" role="group" aria-label="UV selection mode">
                  <button type="button" data-uv-mode="vertex" aria-pressed="false">${ICONS.vertex}<span>Vertex</span></button>
                  <button type="button" data-uv-mode="edge" aria-pressed="false">${ICONS.edge}<span>Edge</span></button>
                  <button type="button" data-uv-mode="face" aria-pressed="true">${ICONS.face}<span>Face</span></button>
                </div>
                <label style="font-size:12px;display:inline-flex;align-items:center;gap:6px;margin-left:auto">
                  UV Space
                  <select data-uv-grid aria-label="UV tile layout">
                    <option value="1x1">1:1 (Single)</option>
                    <option value="2x1">2:1 (UDIM ×2)</option>
                    <option value="2x2">2:2 (UDIM ×4)</option>
                    <option value="3x1">3:1 (UDIM ×3)</option>
                    <option value="4x1">4:1 (UDIM ×4)</option>
                    <option value="4x2">4:2 (UDIM ×8)</option>
                  </select>
                </label>
              </div>
              <div class="oe-uv-toolbar-row">
                <button type="button" class="oe-btn" data-uv-op="box">${ICONS.box}<span>Box unwrap</span></button>
                <button type="button" class="oe-btn" data-uv-op="cylinder">${ICONS.box}<span>Cylinder unwrap</span></button>
                <button type="button" class="oe-btn" data-uv-op="sphere">${ICONS.box}<span>Sphere unwrap</span></button>
                <button type="button" class="oe-btn" data-uv-op="planar-y">${ICONS.planar}<span>Planar Top</span></button>
                <button type="button" class="oe-btn" data-uv-op="planar-z">${ICONS.planar}<span>Planar Front</span></button>
                <button type="button" class="oe-btn" data-uv-op="planar-x">${ICONS.planar}<span>Planar Side</span></button>
                <button type="button" class="oe-btn" data-uv-op="pack">${ICONS.group}<span>Pack islands</span></button>
                <button type="button" class="oe-btn" data-uv-op="weld">${ICONS.merge}<span>Weld / Stitch</span></button>
                <button type="button" class="oe-btn" data-uv-op="align-u">${ICONS.planar}<span>Align U</span></button>
                <button type="button" class="oe-btn" data-uv-op="align-v">${ICONS.planar}<span>Align V</span></button>
                <button type="button" class="oe-btn" data-uv-op="snap">${ICONS.snap}<span>Snap grid</span></button>
                <button type="button" class="oe-btn" data-uv-op="relax">${ICONS.inset}<span>Relax UVs</span></button>
                <button type="button" class="oe-btn" data-uv-op="rot90">${ICONS.rotate}<span>Rotate 90°</span></button>
                <button type="button" class="oe-btn" data-uv-op="rot-90">${ICONS.rotate}<span>Rotate -90°</span></button>
                <button type="button" class="oe-btn" data-uv-op="scale-down">${ICONS.scale}<span>Scale 0.9×</span></button>
                <button type="button" class="oe-btn" data-uv-op="scale-up">${ICONS.scale}<span>Scale 1.1×</span></button>
                <button type="button" class="oe-btn" data-uv-op="flip-u">${ICONS.flip}<span>Flip U</span></button>
                <button type="button" class="oe-btn" data-uv-op="flip-v">${ICONS.flip}<span>Flip V</span></button>
                <button type="button" class="oe-btn primary" data-uv-op="group-udim" disabled title="Switch UV Space to 2:1 or larger UDIM layout to group faces into an empty UDIM tile">${ICONS.group}<span>Group → Empty UDIM</span></button>
                <button type="button" class="oe-btn primary" data-uv-apply style="margin-left:auto">${ICONS.save}<span>Apply UV</span></button>
              </div>
            </div>
            <div class="oe-uv-canvas-wrap">
              <canvas data-uv-canvas></canvas>
              <div class="oe-hint-pill">Click/Shift-click to select · Drag selected UVs to move · Wheel to zoom · Right-drag to pan</div>
            </div>
          </div>
          <div class="oe-viewport" data-uv-viewport>
            <div class="oe-hint-pill">3D selection synced with UV editor</div>
          </div>
        </div>
      </section>

      <section class="oe-pane" data-pane="materials" hidden>
        <div class="oe-mount" data-materials-mount></div>
      </section>

      <section class="oe-pane" data-pane="package" hidden>
        <div class="oe-mount" data-package-mount></div>
      </section>

      <section class="oe-pane" data-pane="collider" hidden>
        <div class="oe-col-split">
          <aside class="oe-col-panel" aria-label="Collider settings">
            <label class="oe-col-switch" data-col-switch>
              <span>Enable Colliding</span>
              <input type="checkbox" data-col-enabled style="width:18px;height:18px;accent-color:#22d3ee">
            </label>

            <div>
              <div class="oe-tool-group-label" style="margin-bottom:6px">Collider Type</div>
              <div class="oe-col-types" role="group" aria-label="Collider type">
                <button type="button" class="oe-col-type" data-col-type="convex" aria-pressed="true">Convex<small>Fast hull</small></button>
                <button type="button" class="oe-col-type" data-col-type="concave" aria-pressed="false">Concave<small>Hollow cells</small></button>
                <button type="button" class="oe-col-type" data-col-type="mesh" aria-pressed="false">Mesh<small>Exact tris</small></button>
              </div>
            </div>

            <div class="oe-col-card">
              <div class="oe-col-row">
                <div class="oe-col-row-h"><span>Collision Margin</span><b data-col-margin-val>0.05 m</b></div>
                <input type="range" data-col-margin min="0" max="0.5" step="0.01" value="0.05">
              </div>
              <div class="oe-col-row">
                <div class="oe-col-row-h"><span>Surface Friction</span><b data-col-friction-val>0.60</b></div>
                <input type="range" data-col-friction min="0" max="1" step="0.02" value="0.6">
              </div>
              <div class="oe-col-row">
                <div class="oe-col-row-h"><span>Bounciness</span><b data-col-bounce-val>0.00</b></div>
                <input type="range" data-col-bounce min="0" max="1" step="0.02" value="0">
              </div>
              <div class="oe-col-row">
                <span>Collision Layer</span>
                <select data-col-layer>
                  ${COLLISION_LAYERS.map(l => `<option value="${l}">${l.replace(/_/g, ' ')}</option>`).join('')}
                </select>
              </div>
            </div>

            <div class="oe-col-card">
              <label class="oe-col-chk"><input type="checkbox" data-col-trigger> Trigger Only (pass-through sensor)</label>
              <label class="oe-col-chk"><input type="checkbox" data-col-doublesided> Double-Sided Faces</label>
              <label class="oe-col-chk"><input type="checkbox" data-col-stepclimb> Allow Step-Up / Walkable Top</label>
              <label class="oe-col-chk"><input type="checkbox" data-col-wireframe checked> Show Collider Wireframe</label>
            </div>

            <div class="oe-col-array-pill" data-col-array-info>Checking array &amp; instance links…</div>

            <div class="oe-actions" style="margin-top:auto">
              <button type="button" class="oe-btn" data-col-reset>Reset</button>
              <button type="button" class="oe-btn primary" data-col-save style="flex:1">${ICONS.save}<span>Save Collider</span></button>
            </div>
          </aside>
          <div class="oe-viewport" data-col-viewport>
            <div class="oe-hint-pill" data-col-hint>Collider wireframe preview · Drag to orbit · Wheel to zoom</div>
          </div>
        </div>
      </section>
      <section class="oe-pane" data-pane="simulations" hidden>
        <div style="padding:14px 16px;overflow-y:auto;height:100%;display:flex;flex-direction:column;gap:12px" data-sim-pane-body></div>
      </section>
    </div>
    <p class="oe-status" data-status role="status">Loading object…</p>
  `;

  const $ = s => dialog.querySelector(s);
  const $$ = s => [...dialog.querySelectorAll(s)];
  $('[data-obj-name]').textContent = object.name || object.id;
  document.body.append(dialog);
  dialog.showModal();

  const status = t => { $('[data-status]').textContent = t; };
  let activeTab = initialTab;
  let closed = false;
  let matInst = null, pkgInst = null;

  // Shared editable mesh state (synced between Edit mode and UV tabs)
  let objectRoot = null;
  let editableMeshes = [];
  let activeMeshIdx = 0;
  let editMode = 'face'; // 'vertex' | 'edge' | 'face'
  let uvMode = 'face';   // 'vertex' | 'edge' | 'face'
  let selectedIds = new Set();
  // Edit mode only: faces (triangle ids) hidden from view per part; they stay in the object
  const hiddenFaces = [];
  let allTopos = [];
  let topo = null;
  const undoStack = [];

  const activeMesh = () => editableMeshes[activeMeshIdx] || null;
  const rebuildTopo = () => {
    const m = activeMesh();
    if (!m) { topo = null; return; }
    ensureUVAttribute(THREE, m.geometry);
    topo = extractTopology(m.geometry);
    allTopos[activeMeshIdx] = topo;
  };
  const preparePreviewRoot = srcRoot => {
    const clone = srcRoot.clone(true);
    clone.traverse(n => {
      if (!n.isMesh) return;
      if (n.geometry) n.geometry = n.geometry.clone();
      if (!n.material) return;
      const wasArray = Array.isArray(n.material);
      const mats = wasArray ? n.material : [n.material];
      const cloned = mats.map(mat => {
        const c = mat.clone();
        c.polygonOffset = true;
        c.polygonOffsetFactor = 1.5;
        c.polygonOffsetUnits = 2;
        c.depthWrite = true;
        c.depthTest = true;
        return c;
      });
      n.material = wasArray ? cloned : cloned[0];
    });
    return clone;
  };

  // Reusable overlay materials (all depthTest: true so occluded geometry is hidden)
  const overlayMats = {
    edgeSubtle: new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.55, depthTest: true, depthWrite: false }),
    edgeMode: new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.82, depthTest: true, depthWrite: false }),
    edgeSel: new THREE.LineBasicMaterial({ color: 0xff9f1c, depthTest: true, depthWrite: false }),
    vertBase: new THREE.PointsMaterial({ color: 0xf1f5f9, size: 5.5, sizeAttenuation: false, depthTest: true, depthWrite: false }),
    vertSel: new THREE.PointsMaterial({ color: 0xff9f1c, size: 9.5, sizeAttenuation: false, depthTest: true, depthWrite: false }),
    faceSel: new THREE.MeshBasicMaterial({ color: 0xff9f1c, transparent: true, opacity: 0.4, side: THREE.FrontSide, depthTest: true, depthWrite: false }),
  };

  // --- Shared 3D viewport factory (isolated object only) ---
  function makeViewport(hostEl, onPick, onCameraChange) {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    hostEl.prepend(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#13202b');
    scene.add(new THREE.HemisphereLight(0xffffff, 0x4b5863, 1.8));
    const dir = new THREE.DirectionalLight(0xffffff, 2.4);
    dir.position.set(25, 45, 30);
    scene.add(dir);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    const overlayGroup = new THREE.Group();
    scene.add(overlayGroup);

    const ro = new ResizeObserver(() => {
      if (!hostEl.clientWidth || !hostEl.clientHeight) return;
      renderer.setSize(hostEl.clientWidth, hostEl.clientHeight);
      camera.aspect = hostEl.clientWidth / hostEl.clientHeight;
      camera.updateProjectionMatrix();
    });
    ro.observe(hostEl);

    let down = null;
    renderer.domElement.addEventListener('pointerdown', e => {
      if (e.button === 0) down = { x: e.clientX, y: e.clientY };
    });
    renderer.domElement.addEventListener('pointerup', e => {
      if (api.claimed?.()) { down = null; return; }   // a click on the move arrows is not a pick
      if (!down || e.button !== 0) return;
      const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (dist > 5) return;
      const r = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      onPick(ndc, e.shiftKey, camera, renderer.domElement);
    });

    const lastCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
    const lastCamQuat = new THREE.Quaternion();
    renderer.setAnimationLoop(() => {
      if (closed) return;
      controls.update();
      camera.updateMatrixWorld();
      if (
        camera.position.distanceToSquared(lastCamPos) > 1e-7 ||
        1 - Math.abs(camera.quaternion.dot(lastCamQuat)) > 1e-7
      ) {
        lastCamPos.copy(camera.position);
        lastCamQuat.copy(camera.quaternion);
        onCameraChange?.();
      }
      renderer.render(scene, camera);
    });

    const api = {
      renderer, scene, camera, controls, overlayGroup,
      frame(root) {
        const b = new THREE.Box3().setFromObject(root);
        if (b.isEmpty()) return;
        const c = b.getCenter(new THREE.Vector3());
        const rad = Math.max(1.5, b.getSize(new THREE.Vector3()).length());
        camera.near = Math.max(0.02, rad * 0.0015);
        camera.far = Math.max(200, rad * 25);
        camera.updateProjectionMatrix();
        camera.position.copy(c).add(new THREE.Vector3(0.75 * rad, 0.55 * rad, 0.85 * rad));
        controls.target.copy(c);
        controls.update();
        camera.updateMatrixWorld();
      },
      dispose() {
        renderer.setAnimationLoop(null);
        ro.disconnect();
        controls.dispose();
        while (overlayGroup.children.length) {
          const ch = overlayGroup.children.pop();
          ch.geometry?.dispose();
        }
        renderer.dispose();
        renderer.forceContextLoss();
      },
    };
    return api;
  }

  let editVP = null, uvVP = null, colVP = null;
  let editRoot = null, uvRoot = null, colRoot = null, colPreviewGroup = null;
  let colState = normalizeCollider(object.properties?.collider);

  function countLinkedArrayNodes() {
    const doc = window.__rtaActiveSceneDoc?.() || null;
    let instances = 0, arrays = 0;
    if (doc?.layers) {
      for (const l of doc.layers) {
        const oid = l?.object_id || l?.properties?.object_id;
        if (oid === object.id || l?.instance_of === object.id || l?.copy_id === object.id) instances++;
        if (l?.array_id && oid === object.id) arrays++;
      }
    }
    if (doc?.items) {
      for (const it of doc.items) {
        if (it?.object_id === object.id || it?.id === object.id) instances++;
      }
    }
    return { instances, arrays };
  }

  function rebuildColliderPreview() {
    if (!colVP || !colRoot) return;
    if (colPreviewGroup) {
      colPreviewGroup.traverse(ch => { ch.geometry?.dispose?.(); ch.material?.dispose?.(); });
      colVP.scene.remove(colPreviewGroup);
      colPreviewGroup = null;
    }
    if (colState.showWireframe) {
      colPreviewGroup = buildColliderPreviewGroup(THREE, colRoot, colState);
      colVP.scene.add(colPreviewGroup);
    }
    const hint = $('[data-col-hint]');
    if (hint) {
      hint.textContent = colState.enabled
        ? `${colState.type.toUpperCase()} collider (${colState.collisionLayer}${colState.isTrigger ? ', Trigger' : ''}) · Drag to orbit`
        : 'Collider OFF · Drag to orbit · Toggle Enable Colliding on left';
    }
  }

  function syncColliderUI() {
    const enEl = $('[data-col-enabled]');
    const swEl = $('[data-col-switch]');
    if (enEl) enEl.checked = !!colState.enabled;
    if (swEl) swEl.classList.toggle('is-on', !!colState.enabled);
    $$('[data-col-type]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.colType === colState.type)));
    const mEl = $('[data-col-margin]'); if (mEl) mEl.value = String(colState.margin);
    const mvEl = $('[data-col-margin-val]'); if (mvEl) mvEl.textContent = `${Number(colState.margin).toFixed(2)} m`;
    const fEl = $('[data-col-friction]'); if (fEl) fEl.value = String(colState.friction);
    const fvEl = $('[data-col-friction-val]'); if (fvEl) fvEl.textContent = Number(colState.friction).toFixed(2);
    const bEl = $('[data-col-bounce]'); if (bEl) bEl.value = String(colState.bounciness);
    const bvEl = $('[data-col-bounce-val]'); if (bvEl) bvEl.textContent = Number(colState.bounciness).toFixed(2);
    const lEl = $('[data-col-layer]'); if (lEl) lEl.value = colState.collisionLayer;
    const tEl = $('[data-col-trigger]'); if (tEl) tEl.checked = !!colState.isTrigger;
    const dEl = $('[data-col-doublesided]'); if (dEl) dEl.checked = !!colState.doubleSided;
    const sEl = $('[data-col-stepclimb]'); if (sEl) sEl.checked = !!colState.stepClimb;
    const wEl = $('[data-col-wireframe]'); if (wEl) wEl.checked = !!colState.showWireframe;
    const infoEl = $('[data-col-array-info]');
    if (infoEl) {
      const { instances } = countLinkedArrayNodes();
      infoEl.textContent = instances > 1
        ? `Propagates automatically to all ${instances} scene instances & array objects`
        : 'Saved collider propagates to all future array & instance placements';
    }
    rebuildColliderPreview();
  }

  function wireColliderEvents() {
    $('[data-col-enabled]')?.addEventListener('change', e => {
      colState = normalizeCollider({ ...colState, enabled: e.target.checked });
      syncColliderUI();
    });
    $$('[data-col-type]').forEach(btn => {
      btn.onclick = () => {
        colState = normalizeCollider({ ...colState, type: btn.dataset.colType });
        syncColliderUI();
      };
    });
    $('[data-col-margin]')?.addEventListener('input', e => {
      colState = normalizeCollider({ ...colState, margin: parseFloat(e.target.value) });
      syncColliderUI();
    });
    $('[data-col-friction]')?.addEventListener('input', e => {
      colState = normalizeCollider({ ...colState, friction: parseFloat(e.target.value) });
      syncColliderUI();
    });
    $('[data-col-bounce]')?.addEventListener('input', e => {
      colState = normalizeCollider({ ...colState, bounciness: parseFloat(e.target.value) });
      syncColliderUI();
    });
    $('[data-col-layer]')?.addEventListener('change', e => {
      colState = normalizeCollider({ ...colState, collisionLayer: e.target.value });
      syncColliderUI();
    });
    $('[data-col-trigger]')?.addEventListener('change', e => {
      colState = normalizeCollider({ ...colState, isTrigger: e.target.checked });
      syncColliderUI();
    });
    $('[data-col-doublesided]')?.addEventListener('change', e => {
      colState = normalizeCollider({ ...colState, doubleSided: e.target.checked });
      syncColliderUI();
    });
    $('[data-col-stepclimb]')?.addEventListener('change', e => {
      colState = normalizeCollider({ ...colState, stepClimb: e.target.checked });
      syncColliderUI();
    });
    $('[data-col-wireframe]')?.addEventListener('change', e => {
      colState = normalizeCollider({ ...colState, showWireframe: e.target.checked });
      syncColliderUI();
    });
    $('[data-col-reset]')?.addEventListener('click', () => {
      colState = defaultCollider();
      syncColliderUI();
      status('Reset collider settings (click Save Collider to apply).');
    });
    $('[data-col-save]')?.addEventListener('click', async () => {
      const btn = $('[data-col-save]');
      if (btn) btn.disabled = true;
      status('Saving collider and propagating to arrays…');
      try {
        const nextProps = { ...(object.properties || {}), collider: { ...colState } };
        const res = await fetch('/api/objects/' + encodeURIComponent(object.id), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ properties: nextProps }),
        });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || 'Failed to save collider.');
        const saved = await res.json().catch(() => null);
        object.properties = saved?.properties || nextProps;
        if (object.root) {
          object.root.userData = object.root.userData || {};
          object.root.userData.rta_collider = { ...colState };
        }
        const nPropagated = window.syncSceneObjectCollider?.(object.id, colState) || 0;
        await onSaved?.(object);
        await onChange?.();
        status(colState.enabled
          ? `Saved ${colState.type} collider (synced ${nPropagated} scene/array object${nPropagated === 1 ? '' : 's'}).`
          : `Saved collider OFF (synced ${nPropagated} scene/array object${nPropagated === 1 ? '' : 's'}).`);
      } catch (err) {
        status('Collider save failed: ' + err.message);
      } finally {
        if (btn) btn.disabled = false;
      }
    });
    syncColliderUI();
  }
  wireColliderEvents();

  // ---- Save to Global System Library (available for ALL objects) ----
  $('[data-save-to-system]')?.addEventListener('click', async () => {
    const btn = $('[data-save-to-system]');
    if (btn) btn.disabled = true;
    status('Saving object (mesh, textures, materials & coordinates) to System Library…');
    try {
      const liveRoot = object.root || editRoot;
      let meshBase64 = '';
      const materials = [];
      if (liveRoot) {
        const seenMat = new Set();
        liveRoot.traverse(o => {
          if (o.isMesh) {
            const list = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of list) {
              if (!m || seenMat.has(m.uuid)) continue;
              seenMat.add(m.uuid);
              materials.push({
                name: m.name || 'Material',
                color: m.color ? '#' + m.color.getHexString() : '#cccccc',
                roughness: m.roughness ?? 0.5,
                metalness: m.metalness ?? 0.0,
                hasMap: !!m.map,
                hasNormalMap: !!m.normalMap,
              });
            }
          }
        });
        const exporter = new GLTFExporter();
        const ab = await new Promise((resolve, reject) => {
          exporter.parse(liveRoot, res => resolve(res), err => reject(err), { binary: true });
        });
        const bytes = new Uint8Array(ab);
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
          bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        }
        meshBase64 = btoa(bin);
      }
      const pos = liveRoot?.position ? [liveRoot.position.x, liveRoot.position.y, liveRoot.position.z] : [0, 0, 0];
      const rot = liveRoot?.rotation ? [THREE.MathUtils.radToDeg(liveRoot.rotation.x), THREE.MathUtils.radToDeg(liveRoot.rotation.y), THREE.MathUtils.radToDeg(liveRoot.rotation.z)] : [0, 0, 0];
      const scl = liveRoot?.scale ? [liveRoot.scale.x, liveRoot.scale.y, liveRoot.scale.z] : [1, 1, 1];
      const simData = object.properties?.simulation || object.root?.userData?.rta_simulation || null;
      const thumb = (editRenderer?.domElement) ? editRenderer.domElement.toDataURL('image/jpeg', 0.78) : '';

      const res = await fetch('/api/system-objects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: object.name || 'Scene Object',
          category: simData ? 'Simulations & VFX' : (object.category || '3D Objects'),
          source: 'object_editor',
          sourceSceneId: sceneId || '',
          sourceObjectId: object.id || '',
          hasSimulation: !!simData,
          simType: simData?.kind || '',
          simSummary: simData ? (simData.emitters || simData.effects || []).map(x => x.name || x.presetId).join(', ') : '',
          meshBase64,
          meshFormat: meshBase64 ? 'glb' : '',
          coords: { position: pos, rotation: rot, scale: scl },
          materials,
          materialsCount: materials.length,
          collider: colState,
          simulation: simData,
          thumb,
        }),
      });
      const saved = await res.json();
      if (!res.ok) throw new Error(saved?.detail || 'Save failed');
      status(`Saved "${saved.name}" to Global System Library (reusable across all projects).`);
    } catch (err) {
      status('Save to System failed: ' + err.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // ---- Dynamic Creation Objects: hide Materials & Material Package tabs (managed via Dynamic Material Nodes) ----
  const isDynamicObj = !!object.properties?.dynamic_creation;
  if (isDynamicObj) {
    const matTabBtn = $('[data-tab="materials"]');
    const pkgTabBtn = $('[data-tab="package"]');
    if (matTabBtn) matTabBtn.hidden = true;
    if (pkgTabBtn) pkgTabBtn.hidden = true;
    if (initialTab === 'materials' || initialTab === 'package') initialTab = 'edit';
  }

  // ---- Conditional Simulations Tab (visible ONLY for objects that have simulation data) ----
  const simData = object.properties?.simulation || object.root?.userData?.rta_simulation || null;
  const simTabBtn = $('[data-sim-tab]');
  const simPaneBody = $('[data-sim-pane-body]');
  if (simData && simTabBtn && simPaneBody) {
    simTabBtn.hidden = false;
    const renderSimPane = () => {
      const items = simData.emitters || simData.effects || [];
      const bk = simData.bakeConfig || { durationSec: 5, fps: 30, playbackMode: 'loop' };
      simPaneBody.innerHTML = `
        <div class="oe-col-card" style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div>
            <strong style="font-size:13px">Simulation Type: ${simData.kind === 'attributes' ? 'Attributes Physics & Deform' : 'VFX Particle Simulation'}</strong>
            <div style="font-size:11.5px;color:#8aa0b2;margin-top:2px">${items.length} embedded simulation layer${items.length === 1 ? '' : 's'} · ${simData.isBaked ? 'Baked Cache Active' : 'Real-Time'}</div>
          </div>
          <button type="button" class="oe-btn primary" data-oe-sim-save>Save Simulation</button>
        </div>
        <div class="oe-col-card">
          <div style="font-weight:600;margin-bottom:8px">Playback &amp; Bake Settings</div>
          <label class="oe-col-chk" style="margin-bottom:8px">
            <input type="checkbox" data-oe-sim-enabled ${simData.enabled !== false ? 'checked' : ''}> Simulation Active in 3D Scene &amp; Exported HTML
          </label>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
            <label style="font-size:11.5px;color:#9bb0c4">Duration (s)<input type="number" data-oe-sim-dur value="${bk.durationSec || 5}" min="0.5" max="20" step="0.5" style="width:100%;margin-top:3px"></label>
            <label style="font-size:11.5px;color:#9bb0c4">FPS<input type="number" data-oe-sim-fps value="${bk.fps || 30}" min="10" max="60" step="5" style="width:100%;margin-top:3px"></label>
            <label style="font-size:11.5px;color:#9bb0c4">Mode
              <select data-oe-sim-mode style="width:100%;margin-top:3px">
                <option value="loop" ${bk.playbackMode === 'loop' ? 'selected' : ''}>Loop</option>
                <option value="once" ${bk.playbackMode === 'once' ? 'selected' : ''}>One-Shot</option>
                <option value="trigger_collision" ${bk.playbackMode === 'trigger_collision' ? 'selected' : ''}>Trigger on Collision</option>
              </select>
            </label>
          </div>
        </div>
        <div class="oe-col-card">
          <div style="font-weight:600;margin-bottom:8px">Attached Simulation Layers</div>
          ${items.map((it, idx) => `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:7px 9px;border-radius:6px;background:#131b24;border:1px solid #243242;margin-bottom:6px">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
                <input type="checkbox" data-oe-sim-item="${idx}" ${it.enabled !== false ? 'checked' : ''}>
                <span><b>${it.name || it.presetId}</b> <small style="color:#7d95ad">(${it.presetId})</small></span>
              </label>
            </div>
          `).join('')}
        </div>
      `;
      simPaneBody.querySelector('[data-oe-sim-enabled]')?.addEventListener('change', e => { simData.enabled = e.target.checked; });
      simPaneBody.querySelector('[data-oe-sim-dur]')?.addEventListener('change', e => { simData.bakeConfig = { ...bk, durationSec: Number(e.target.value) || 5 }; });
      simPaneBody.querySelector('[data-oe-sim-fps]')?.addEventListener('change', e => { simData.bakeConfig = { ...bk, fps: Number(e.target.value) || 30 }; });
      simPaneBody.querySelector('[data-oe-sim-mode]')?.addEventListener('change', e => { simData.bakeConfig = { ...bk, playbackMode: e.target.value }; });
      simPaneBody.querySelectorAll('[data-oe-sim-item]').forEach(cb => {
        cb.addEventListener('change', () => {
          const it = items[Number(cb.dataset.oeSimItem)];
          if (it) it.enabled = cb.checked;
        });
      });
      simPaneBody.querySelector('[data-oe-sim-save]')?.addEventListener('click', async () => {
        try {
          const nextProps = { ...(object.properties || {}), simulation: simData };
          if (sceneId && object.id) {
            await fetch(`/api/scenes/${encodeURIComponent(sceneId)}/objects/${encodeURIComponent(object.id)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ properties: nextProps }),
            }).catch(() => {});
          }
          object.properties = nextProps;
          if (object.root) {
            object.root.userData = object.root.userData || {};
            object.root.userData.rta_simulation = simData;
          }
          window.rtaSyncObjectSimulation?.(object.id, object.root, simData);
          await onSaved?.(object);
          status('Saved simulation settings and synced with 3D viewport.');
        } catch (err) {
          status('Simulation save failed: ' + err.message);
        }
      });
    };
    renderSimPane();
  }

  function computeCameraFacingFaces(mesh, t, camera) {
    mesh.updateWorldMatrix(true, false);
    const mw = mesh.matrixWorld;
    const detSign = mw.determinant() < 0 ? -1 : 1;
    const localCam = camera.position.clone().applyMatrix4(mw.clone().invert());
    const facing = new Uint8Array(t.faces.length);
    for (let f = 0; f < t.faces.length; f++) {
      const fc = t.faces[f];
      const [cx, cy, cz] = fc.center;
      const [nx, ny, nz] = fc.normal;
      const dot = ((localCam.x - cx) * nx + (localCam.y - cy) * ny + (localCam.z - cz) * nz) * detSign;
      if (dot > 1e-5) facing[f] = 1;
    }
    return { mw, localCam, facing };
  }

  function renderHighlight3D(vp, rootClone, mode) {
    if (!vp || !rootClone) return;
    while (vp.overlayGroup.children.length) {
      const c = vp.overlayGroup.children.pop();
      c.geometry?.dispose();
    }
    vp.camera.updateMatrixWorld();
    const meshes = collectEditableMeshes(rootClone);
    const pull = 0.00035; // tiny shift along view ray (zero screen-pixel shift, avoids self-z-fighting)

    for (let idx = 0; idx < meshes.length; idx++) {
      const mesh = meshes[idx];
      const t = allTopos[idx];
      if (!mesh || !t) continue;
      const { mw, localCam, facing } = computeCameraFacingFaces(mesh, t, vp.camera);
      if (rootClone === editRoot) for (const f of hiddenFaces[idx] || []) facing[f] = 0;   // hidden: nothing drawn on it
      const pos = mesh.geometry.attributes.position;
      const isActive = idx === activeMeshIdx;
      const pushPulled = (arr, x, y, z) => {
        arr.push(
          x + (localCam.x - x) * pull,
          y + (localCam.y - y) * pull,
          z + (localCam.z - z) * pull
        );
      };

      // Only draw real edges (!isInternal) whose faces are facing the camera
      const baseEdges = [], selEdges = [];
      for (const e of t.edges) {
        if (e.isInternal) continue;
        if (!e.faces.some(fid => facing[fid])) continue;
        const va = t.vertices[e.v0], vb = t.vertices[e.v1];
        const isSel = isActive && (
          mode === 'edge'
            ? selectedIds.has(e.id)
            : (mode === 'face' && e.faces.some(fid => selectedIds.has(fid)))
        );
        const dst = isSel ? selEdges : baseEdges;
        pushPulled(dst, va.x, va.y, va.z);
        pushPulled(dst, vb.x, vb.y, vb.z);
      }
      if (baseEdges.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(baseEdges, 3));
        const ls = new THREE.LineSegments(g, mode === 'edge' ? overlayMats.edgeMode : overlayMats.edgeSubtle);
        ls.applyMatrix4(mw); ls.renderOrder = 8;
        vp.overlayGroup.add(ls);
      }
      if (selEdges.length) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(selEdges, 3));
        const ls = new THREE.LineSegments(g, overlayMats.edgeSel);
        ls.applyMatrix4(mw); ls.renderOrder = 11;
        vp.overlayGroup.add(ls);
      }

      if (mode === 'vertex') {
        const allPts = [], selPts = [];
        for (const v of t.vertices) {
          if (!v.faces.some(fid => facing[fid])) continue;
          const dst = (isActive && selectedIds.has(v.id)) ? selPts : allPts;
          pushPulled(dst, v.x, v.y, v.z);
        }
        if (allPts.length) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(allPts, 3));
          const pts = new THREE.Points(g, overlayMats.vertBase);
          pts.applyMatrix4(mw); pts.renderOrder = 9;
          vp.overlayGroup.add(pts);
        }
        if (selPts.length) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(selPts, 3));
          const pts = new THREE.Points(g, overlayMats.vertSel);
          pts.applyMatrix4(mw); pts.renderOrder = 12;
          vp.overlayGroup.add(pts);
        }
      } else if (mode === 'face' && isActive && selectedIds.size) {
        const selTri = [];
        for (const fid of selectedIds) {
          if (!facing[fid]) continue;
          const f = t.faces[fid];
          if (!f) continue;
          for (const c of f.corners) {
            pushPulled(selTri, pos.getX(c), pos.getY(c), pos.getZ(c));
          }
        }
        if (selTri.length) {
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(selTri, 3));
          const m = new THREE.Mesh(g, overlayMats.faceSel);
          m.applyMatrix4(mw); m.renderOrder = 10;
          vp.overlayGroup.add(m);
        }
      }
    }
  }

  function pickOn3D(rootClone, mode, ndc, shift, cam, domEl) {
    const meshes = collectEditableMeshes(rootClone);
    if (!meshes.length) return;
    cam.updateMatrixWorld();
    for (const m of meshes) m.updateWorldMatrix(true, false);
    const W = domEl?.clientWidth || 800, H = domEl?.clientHeight || 600;
    const clickPx = ((ndc.x + 1) * 0.5) * W, clickPy = ((1 - ndc.y) * 0.5) * H;
    const toScreen = (wx, wy, wz) => {
      const p = new THREE.Vector3(wx, wy, wz).project(cam);
      return [((p.x + 1) * 0.5) * W, ((1 - p.y) * 0.5) * H, p.z];
    };

    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, cam);
    const isHidden = h => rootClone === editRoot && !!hiddenFaces[meshes.indexOf(h.object)]?.has(h.faceIndex);
    const facingOf = (mesh, t, mIdx) => {
      const r = computeCameraFacingFaces(mesh, t, cam);
      if (rootClone === editRoot) for (const f of hiddenFaces[mIdx] || []) r.facing[f] = 0;
      return r;
    };
    const hits = ray.intersectObjects(meshes, false).filter(h => !isHidden(h));   // clicks go through hidden faces
    let hit = null;
    if (hits.length) {
      const first = hits[0];
      const mIdx = meshes.indexOf(first.object);
      const t = allTopos[mIdx];
      if (t && t.faces[first.faceIndex]) {
        const { facing } = computeCameraFacingFaces(first.object, t, cam);
        if (facing[first.faceIndex]) hit = first;
      }
    }

    // In Vertex mode, allow clicking directly on a visible corner dot (even 1-10px outside silhouette)
    if (mode === 'vertex') {
      let bestVid = null, bestMeshIdx = -1, bestPx = 14;
      const wp = new THREE.Vector3(), dir = new THREE.Vector3();
      const candidateIndices = hit ? [meshes.indexOf(hit.object)] : meshes.map((_, i) => i);
      for (const mIdx of candidateIndices) {
        const mesh = meshes[mIdx], t = allTopos[mIdx];
        if (!mesh || !t) continue;
        const { mw, facing } = facingOf(mesh, t, mIdx);
        const vertsToCheck = hit
          ? (t.polys[t.faces[hit.faceIndex].polyId]?.verts || t.faces[hit.faceIndex].verts).map(id => t.vertices[id])
          : t.vertices;
        const maxDist = hit ? Infinity : bestPx;
        for (const v of vertsToCheck) {
          if (!v || !v.faces.some(fid => facing[fid])) continue;
          wp.set(v.x, v.y, v.z).applyMatrix4(mw);
          const [sx, sy, sz] = toScreen(wp.x, wp.y, wp.z);
          if (sz < -1 || sz > 1) continue;
          const d = Math.hypot(sx - clickPx, sy - clickPy);
          if (d >= maxDist || d >= bestPx && bestVid !== null) continue;
          // Verify vertex is not occluded behind closer geometry
          const distToCam = wp.distanceTo(cam.position);
          dir.copy(wp).sub(cam.position).normalize();
          ray.set(cam.position, dir);
          const occl = ray.intersectObjects(meshes, false).find(h => !isHidden(h));
          if (occl && occl.distance < distToCam * 0.992) continue;
          bestPx = d;
          bestVid = v.id;
          bestMeshIdx = mIdx;
        }
      }
      if (bestVid === null) { if (!shift) selectedIds.clear(); syncAllViews(); return; }
      if (bestMeshIdx !== activeMeshIdx) {
        activeMeshIdx = bestMeshIdx;
        topo = allTopos[activeMeshIdx];
        selectedIds.clear();
      }
      if (!shift) selectedIds.clear();
      if (shift && selectedIds.has(bestVid)) selectedIds.delete(bestVid);
      else selectedIds.add(bestVid);
      syncAllViews();
      const partLabel = meshes[activeMeshIdx]?.name || `part ${activeMeshIdx + 1}`;
      status(`Selected ${selectedIds.size} vertex(es) on ${partLabel}.`);
      return;
    }

    if (!hit) { if (!shift) selectedIds.clear(); syncAllViews(); return; }

    const hitIdx = meshes.indexOf(hit.object);
    if (hitIdx !== -1 && hitIdx !== activeMeshIdx) {
      activeMeshIdx = hitIdx;
      topo = allTopos[activeMeshIdx];
      selectedIds.clear();
    }
    if (!topo) return;

    const { mw, facing } = facingOf(hit.object, topo, activeMeshIdx);
    const fid = hit.faceIndex;
    const face = topo.faces[fid];
    if (!face) return;
    const poly = topo.polys[face.polyId];

    if (mode === 'edge') {
      const candidateEdges = (poly && poly.boundaryEdges.length ? poly.boundaryEdges : face.edges)
        .filter(eid => !topo.edges[eid].isInternal && topo.edges[eid].faces.some(f => facing[f]));
      if (!candidateEdges.length) return;
      let pickedEdge = candidateEdges[0], bestD = Infinity;
      const wa = new THREE.Vector3(), wb = new THREE.Vector3();
      for (const eid of candidateEdges) {
        const e = topo.edges[eid];
        const va = topo.vertices[e.v0], vb = topo.vertices[e.v1];
        wa.set(va.x, va.y, va.z).applyMatrix4(mw);
        wb.set(vb.x, vb.y, vb.z).applyMatrix4(mw);
        const [ax, ay] = toScreen(wa.x, wa.y, wa.z);
        const [bx, by] = toScreen(wb.x, wb.y, wb.z);
        const abx = bx - ax, aby = by - ay, len2 = abx * abx + aby * aby || 1;
        const tParam = Math.max(0, Math.min(1, ((clickPx - ax) * abx + (clickPy - ay) * aby) / len2));
        const d = Math.hypot(clickPx - (ax + tParam * abx), clickPy - (ay + tParam * aby));
        if (d < bestD) { bestD = d; pickedEdge = eid; }
      }
      if (!shift) selectedIds.clear();
      if (shift && selectedIds.has(pickedEdge)) selectedIds.delete(pickedEdge);
      else selectedIds.add(pickedEdge);
      syncAllViews();
      const partLabel = hit.object.name || `part ${activeMeshIdx + 1}`;
      status(`Selected ${selectedIds.size} edge(s) on ${partLabel}.`);
      return;
    }

    // Face mode: select the entire real coplanar polygon face (only camera-facing faces)
    const polyFaces = (poly ? poly.faces : [fid]).filter(pf => facing[pf]);
    if (!polyFaces.length) return;
    if (!shift) selectedIds.clear();
    const allAlreadySelected = polyFaces.every(pf => selectedIds.has(pf));
    if (shift && allAlreadySelected) {
      for (const pf of polyFaces) selectedIds.delete(pf);
    } else {
      for (const pf of polyFaces) selectedIds.add(pf);
    }
    syncAllViews();
    const selPolys = new Set([...selectedIds].map(id => topo.faces[id]?.polyId)).size;
    const partLabel = hit.object.name || `part ${activeMeshIdx + 1}`;
    status(`Selected ${selPolys} face(s) on ${partLabel}.`);
  }

  // --- 2D UV Canvas ---
  const uvCanvas = $('[data-uv-canvas]');
  const uvCtx = uvCanvas.getContext('2d');
  let uvCols = 1, uvRows = 1;
  const uvCam = { ox: 40, oy: 40, scale: 280 }; // canvas px per 1.0 UV unit

  function uvToPx(u, v, h) {
    return [uvCam.ox + u * uvCam.scale, h - (uvCam.oy + v * uvCam.scale)];
  }
  function pxToUv(px, py, h) {
    return [(px - uvCam.ox) / uvCam.scale, (h - py - uvCam.oy) / uvCam.scale];
  }

  function isUVSeamOrRealEdge(e, uv) {
    if (!e.isInternal) return true;
    if (e.corners.length < 2) return true;
    const [a0, b0] = e.corners[0];
    const [a1, b1] = e.corners[1];
    const matchDirect = Math.hypot(uv.getX(a0) - uv.getX(a1), uv.getY(a0) - uv.getY(a1)) < 1e-4 &&
      Math.hypot(uv.getX(b0) - uv.getX(b1), uv.getY(b0) - uv.getY(b1)) < 1e-4;
    const matchFlip = Math.hypot(uv.getX(a0) - uv.getX(b1), uv.getY(a0) - uv.getY(b1)) < 1e-4 &&
      Math.hypot(uv.getX(b0) - uv.getX(a1), uv.getY(b0) - uv.getY(a1)) < 1e-4;
    return !(matchDirect || matchFlip);
  }

  function drawUVCanvas() {
    const wrap = uvCanvas.parentElement;
    if (!wrap.clientWidth || !wrap.clientHeight) return;
    const dpr = devicePixelRatio || 1;
    const W = Math.round(wrap.clientWidth * dpr), H = Math.round(wrap.clientHeight * dpr);
    if (uvCanvas.width !== W || uvCanvas.height !== H) { uvCanvas.width = W; uvCanvas.height = H; }
    uvCtx.setTransform(1, 0, 0, 1, 0, 0);
    uvCtx.fillStyle = '#0f171f';
    uvCtx.fillRect(0, 0, W, H);

    // Draw UDIM tile grid
    for (let r = 0; r < uvRows; r++) {
      for (let c = 0; c < uvCols; c++) {
        const [x0, y1] = uvToPx(c, r, H);
        const [x1, y0] = uvToPx(c + 1, r + 1, H);
        uvCtx.fillStyle = (c + r) % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.055)';
        uvCtx.fillRect(x0, y0, x1 - x0, y1 - y0);
        uvCtx.strokeStyle = '#334859';
        uvCtx.lineWidth = 1.5 * dpr;
        uvCtx.strokeRect(x0, y0, x1 - x0, y1 - y0);
        uvCtx.fillStyle = '#6f8799';
        uvCtx.font = `${11 * dpr}px system-ui, sans-serif`;
        uvCtx.fillText(String(1001 + r * 10 + c), x0 + 6 * dpr, y0 + 15 * dpr);
      }
    }

    const m = activeMesh();
    const uv = m?.geometry?.attributes?.uv;
    if (!uv || !topo) return;

    // Selected faces fill
    if (uvMode === 'face') {
      uvCtx.fillStyle = 'rgba(255, 159, 28, 0.30)';
      for (const fid of selectedIds) {
        const f = topo.faces[fid]; if (!f) continue;
        uvCtx.beginPath();
        f.corners.forEach((c, idx) => {
          const [px, py] = uvToPx(uv.getX(c), uv.getY(c), H);
          if (idx === 0) uvCtx.moveTo(px, py); else uvCtx.lineTo(px, py);
        });
        uvCtx.closePath();
        uvCtx.fill();
      }
    }

    // Real & UV-seam edges (hide internal triangulation diagonals inside UV quads)
    uvCtx.strokeStyle = 'rgba(203, 213, 225, 0.52)';
    uvCtx.lineWidth = 1 * dpr;
    uvCtx.beginPath();
    for (const e of topo.edges) {
      if (!isUVSeamOrRealEdge(e, uv)) continue;
      for (const [ca, cb] of e.corners) {
        const [ax, ay] = uvToPx(uv.getX(ca), uv.getY(ca), H);
        const [bx, by] = uvToPx(uv.getX(cb), uv.getY(cb), H);
        uvCtx.moveTo(ax, ay); uvCtx.lineTo(bx, by);
      }
    }
    uvCtx.stroke();

    // Selected edges
    if (uvMode === 'edge') {
      uvCtx.strokeStyle = '#ff9f1c';
      uvCtx.lineWidth = 2.4 * dpr;
      uvCtx.beginPath();
      for (const eid of selectedIds) {
        const e = topo.edges[eid]; if (!e) continue;
        for (const [ca, cb] of e.corners) {
          const [ax, ay] = uvToPx(uv.getX(ca), uv.getY(ca), H);
          const [bx, by] = uvToPx(uv.getX(cb), uv.getY(cb), H);
          uvCtx.moveTo(ax, ay); uvCtx.lineTo(bx, by);
        }
      }
      uvCtx.stroke();
    }

    // Vertices
    for (const v of topo.vertices) {
      const sel = uvMode === 'vertex' && selectedIds.has(v.id);
      if (uvMode !== 'vertex' && !sel) continue;
      for (const c of v.indices) {
        const [px, py] = uvToPx(uv.getX(c), uv.getY(c), H);
        uvCtx.beginPath();
        uvCtx.arc(px, py, (sel ? 4.5 : 2.5) * dpr, 0, Math.PI * 2);
        uvCtx.fillStyle = sel ? '#38bdf8' : '#94a3b8';
        uvCtx.fill();
      }
    }
  }

  function selectedUVCorners() {
    const m = activeMesh();
    if (!m || !topo) return [];
    const out = [];
    const mode = activeTab === 'uv' ? uvMode : editMode;
    if (mode === 'face') {
      for (const fid of selectedIds) {
        const f = topo.faces[fid];
        if (f) out.push(...f.corners);
      }
    } else if (mode === 'edge') {
      for (const eid of selectedIds) {
        const e = topo.edges[eid];
        if (e) for (const [ca, cb] of e.corners) out.push(ca, cb);
      }
    } else {
      for (const vid of selectedIds) {
        const v = topo.vertices[vid];
        if (v) out.push(...v.indices);
      }
    }
    return [...new Set(out)];
  }

  // Interactive UV canvas picking, dragging, panning, zooming
  {
    let uvDrag = null;
    uvCanvas.addEventListener('contextmenu', e => e.preventDefault());
    uvCanvas.addEventListener('wheel', e => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      uvCam.scale = Math.max(40, Math.min(2000, uvCam.scale * factor));
      drawUVCanvas();
    }, { passive: false });
    uvCanvas.addEventListener('pointerdown', e => {
      const dpr = devicePixelRatio || 1;
      const r = uvCanvas.getBoundingClientRect();
      const px = (e.clientX - r.left) * dpr, py = (e.clientY - r.top) * dpr;
      if (e.button === 2 || e.button === 1) {
        uvDrag = { type: 'pan', x: px, y: py, ox: uvCam.ox, oy: uvCam.oy };
        uvCanvas.setPointerCapture(e.pointerId);
        return;
      }
      if (e.button !== 0 || !topo) return;
      const m = activeMesh();
      const uv = m?.geometry?.attributes?.uv;
      if (!uv) return;
      const [u, v] = pxToUv(px, py, uvCanvas.height);

      // Hit test vertex / edge / face in UV space
      let hitId = null;
      if (uvMode === 'vertex') {
        let best = 0.04;
        for (const vt of topo.vertices) {
          for (const c of vt.indices) {
            const d = Math.hypot(uv.getX(c) - u, uv.getY(c) - v);
            if (d < best) { best = d; hitId = vt.id; }
          }
        }
      } else if (uvMode === 'edge') {
        let best = 0.04;
        for (const ed of topo.edges) {
          for (const [ca, cb] of ed.corners) {
            const ax = uv.getX(ca), ay = uv.getY(ca), bx = uv.getX(cb), by = uv.getY(cb);
            const abx = bx - ax, aby = by - ay, len2 = abx * abx + aby * aby || 1;
            const t = Math.max(0, Math.min(1, ((u - ax) * abx + (v - ay) * aby) / len2));
            const d = Math.hypot(u - (ax + t * abx), v - (ay + t * aby));
            if (d < best) { best = d; hitId = ed.id; }
          }
        }
      } else {
        for (const f of topo.faces) {
          const [c0, c1, c2] = f.corners;
          const x0 = uv.getX(c0), y0 = uv.getY(c0), x1 = uv.getX(c1), y1 = uv.getY(c1), x2 = uv.getX(c2), y2 = uv.getY(c2);
          const denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
          if (Math.abs(denom) < 1e-8) continue;
          const a = ((y1 - y2) * (u - x2) + (x2 - x1) * (v - y2)) / denom;
          const b = ((y2 - y0) * (u - x2) + (x0 - x2) * (v - y2)) / denom;
          const c = 1 - a - b;
          if (a >= 0 && b >= 0 && c >= 0) { hitId = f.id; break; }
        }
      }

      if (hitId === null) {
        if (!e.shiftKey) selectedIds.clear();
        syncAllViews();
        return;
      }
      if (!e.shiftKey && !selectedIds.has(hitId)) selectedIds.clear();
      if (e.shiftKey && selectedIds.has(hitId)) selectedIds.delete(hitId);
      else selectedIds.add(hitId);
      syncAllViews();

      const corners = selectedUVCorners();
      if (corners.length) {
        const snapshot = new Float32Array(uv.array);
        uvDrag = { type: 'move', u0: u, v0: v, corners, snapshot, moved: false };
        uvCanvas.setPointerCapture(e.pointerId);
      }
    });
    uvCanvas.addEventListener('pointermove', e => {
      if (!uvDrag) return;
      const dpr = devicePixelRatio || 1;
      const r = uvCanvas.getBoundingClientRect();
      const px = (e.clientX - r.left) * dpr, py = (e.clientY - r.top) * dpr;
      if (uvDrag.type === 'pan') {
        uvCam.ox = uvDrag.ox + (px - uvDrag.x);
        uvCam.oy = uvDrag.oy - (py - uvDrag.y);
        drawUVCanvas();
      } else if (uvDrag.type === 'move') {
        const [u, v] = pxToUv(px, py, uvCanvas.height);
        const du = u - uvDrag.u0, dv = v - uvDrag.v0;
        const m = activeMesh();
        const uv = m?.geometry?.attributes?.uv;
        if (!uv) return;
        uvDrag.moved = true;
        for (const c of uvDrag.corners) {
          uv.setXY(c, uvDrag.snapshot[c * 2] + du, uvDrag.snapshot[c * 2 + 1] + dv);
        }
        uv.needsUpdate = true;
        syncMeshClones();
        drawUVCanvas();
      }
    });
    uvCanvas.addEventListener('pointerup', () => { uvDrag = null; });
    uvCanvas.addEventListener('pointercancel', () => { uvDrag = null; });
  }

  // Edit view materials leave out the faces marked hidden (attribute rtaHide, set by applyHidden).
  function hideableMaterial(c) {
    const before = c.onBeforeCompile, key = c.customProgramCacheKey;
    c.onBeforeCompile = function (sh, r) {
      before?.call(this, sh, r);
      sh.vertexShader = 'attribute float rtaHide;\nvarying float vRtaHide;\n'
        + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRtaHide = rtaHide;');
      sh.fragmentShader = 'varying float vRtaHide;\n'
        + sh.fragmentShader.replace('#include <clipping_planes_fragment>', 'if ( vRtaHide > 0.5 ) discard;\n#include <clipping_planes_fragment>');
    };
    c.customProgramCacheKey = function () { return (key ? key.call(this) : '') + '|oe-hide'; };
    c.needsUpdate = true;
  }

  // Move / rotate / scale gizmo on the selection (vertices, edges or faces): the vertices follow while dragging.
  function setupMoveGizmo() {
    gizmo = new TransformControls(editVP.camera, editVP.renderer.domElement);
    gizmo.setMode(gizmoMode);
    gizmo.setSize(0.8);
    gizmoPivot = new THREE.Object3D();
    editVP.scene.add(gizmoPivot, gizmo.getHelper());
    let claimed = false;
    editVP.claimed = () => { const c = claimed; claimed = false; return c; };
    gizmo.addEventListener('mouseDown', () => { claimed = true; });
    gizmo.addEventListener('dragging-changed', e => {
      editVP.controls.enabled = !e.value;
      if (e.value) startMove(); else endMove();
    });
    gizmo.addEventListener('objectChange', dragMove);
  }
  function setGizmoMode(mode) {
    gizmoMode = mode;
    gizmo?.setMode(mode);
    $$('[data-gizmo-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.gizmoMode === mode)));
  }
  $$('[data-gizmo-mode]').forEach(b => { b.onclick = () => setGizmoMode(b.dataset.gizmoMode); });
  function startMove() {
    const mesh = editRoot && collectEditableMeshes(editRoot)[activeMeshIdx], ids = selectedVertexIds();
    if (!mesh || !ids.length || !activeMesh()) { gizmoDrag = null; return; }
    pushUndo();
    mesh.updateWorldMatrix(true, false);
    gizmoPivot.updateMatrixWorld();
    const m = mesh.matrixWorld.clone();
    gizmoDrag = {
      mesh, ids, m, inv: m.clone().invert(), startInv: gizmoPivot.matrixWorld.clone().invert(),
      orig: ids.map(id => { const v = topo.vertices[id]; return new THREE.Vector3(v.x, v.y, v.z); }),
      startPos: gizmoPivot.position.clone(), changed: false,
    };
  }
  const _drag = new THREE.Matrix4(), _p = new THREE.Vector3();
  function dragMove() {
    const d = gizmoDrag;
    if (!d) return;
    gizmoPivot.updateMatrixWorld();
    // the gizmo's change since the drag began, applied in world space to where each vertex was then
    _drag.multiplyMatrices(gizmoPivot.matrixWorld, d.startInv);
    const src = activeMesh().geometry.attributes.position, view = d.mesh.geometry.attributes.position;
    d.ids.forEach((id, i) => {
      const v = topo.vertices[id];
      _p.copy(d.orig[i]).applyMatrix4(d.m).applyMatrix4(_drag).applyMatrix4(d.inv);
      if (Math.abs(_p.x - v.x) + Math.abs(_p.y - v.y) + Math.abs(_p.z - v.z) < 1e-9) return;
      d.changed = true;
      v.x = _p.x; v.y = _p.y; v.z = _p.z;
      for (const c of v.indices) {
        src.setXYZ(c, _p.x, _p.y, _p.z);
        if (view !== src && c < view.count) view.setXYZ(c, _p.x, _p.y, _p.z);
      }
    });
    src.needsUpdate = true; view.needsUpdate = true;
    renderHighlight3D(editVP, editRoot, editMode);
  }
  function endMove() {
    const d = gizmoDrag;
    gizmoDrag = null;
    if (!d) return;
    const mode = gizmoMode, moved = gizmoPivot.position.clone().sub(d.startPos);
    if (!d.changed) {   // a click without a change: nothing to undo
      dropLastUndo();
      placeGizmo();
      return;
    }
    const g = activeMesh().geometry;
    g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
    const kept = [...selectedIds];
    rebuildTopo();
    selectedIds = new Set(kept.filter(id => (editMode === 'vertex' ? topo.vertices : editMode === 'edge' ? topo.edges : topo.faces)[id]));
    syncMeshClones();
    syncAllViews();
    if (mode === 'translate') status(`Moved the selection by ${moved.x.toFixed(3)}, ${moved.y.toFixed(3)}, ${moved.z.toFixed(3)} m. Ctrl+Z undoes it.`);
    else status(`${mode === 'rotate' ? 'Rotated' : 'Scaled'} the selection. Ctrl+Z undoes it.`);
  }

  function syncMeshClones() {
    const src = activeMesh();
    if (!src) return;
    if (editRoot) {
      const target = collectEditableMeshes(editRoot)[activeMeshIdx];
      if (target) { target.geometry.dispose(); target.geometry = src.geometry.clone(); }
    }
    if (uvRoot) {
      const target = collectEditableMeshes(uvRoot)[activeMeshIdx];
      if (target) { target.geometry.dispose(); target.geometry = src.geometry.clone(); }
    }
  }

  // The edit view's copy draws hidden faces as nothing (its materials discard them, see preparePreviewRoot).
  function applyHidden() {
    if (!editRoot) return;
    collectEditableMeshes(editRoot).forEach((mesh, idx) => {
      const g = mesh.geometry, n = g.attributes.position.count, h = hiddenFaces[idx];
      let a = g.attributes.rtaHide;
      if (!a || a.count !== n) { a = new THREE.BufferAttribute(new Float32Array(n), 1); g.setAttribute('rtaHide', a); }
      else a.array.fill(0);
      if (h) for (const f of h) for (let k = 0; k < 3; k++) { const c = g.index ? g.index.getX(f * 3 + k) : f * 3 + k; if (c < n) a.array[c] = 1; }
      a.needsUpdate = true;
    });
    const unhide = $('[data-edit-unhide]');
    if (unhide) unhide.disabled = !hiddenFaces.some(h => h?.size);
  }

  // The vertices the selection moves: the selected vertices, the ends of the selected edges, the corners of the selected faces.
  function selectedVertexIds() {
    if (!topo) return [];
    const ids = new Set();
    for (const id of selectedIds) {
      if (editMode === 'vertex') { if (topo.vertices[id]) ids.add(id); }
      else if (editMode === 'edge') { const e = topo.edges[id]; if (e) { ids.add(e.v0); ids.add(e.v1); } }
      else { const f = topo.faces[id]; if (f) for (const v of f.verts) ids.add(v); }
    }
    return [...ids];
  }
  let gizmo = null, gizmoPivot = null, gizmoDrag = null, gizmoMode = 'translate';
  function placeGizmo() {
    if (!gizmo || gizmoDrag) return;
    const ids = selectedVertexIds(), mesh = editRoot && collectEditableMeshes(editRoot)[activeMeshIdx];
    if (!ids.length || !mesh) { gizmo.detach(); return; }
    const c = new THREE.Vector3();
    for (const id of ids) { const v = topo.vertices[id]; c.x += v.x; c.y += v.y; c.z += v.z; }
    mesh.updateWorldMatrix(true, false);
    gizmoPivot.position.copy(c.divideScalar(ids.length).applyMatrix4(mesh.matrixWorld));
    gizmoPivot.quaternion.identity(); gizmoPivot.scale.set(1, 1, 1);   // each drag starts from a plain gizmo
    gizmoPivot.updateMatrixWorld();
    if (gizmo.object !== gizmoPivot) gizmo.attach(gizmoPivot);
  }

  function syncAllViews() {
    applyHidden();
    placeGizmo();
    if (editRoot && editVP) renderHighlight3D(editVP, editRoot, editMode);
    if (uvRoot && uvVP) renderHighlight3D(uvVP, uvRoot, uvMode);
    drawUVCanvas();
  }

  // Smooth Edit Mode toolbar filtering
  function setEditMode(next) {
    editMode = next;
    selectedIds.clear();
    $$('[data-edit-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.editMode === next)));
    const labelMap = { vertex: 'Vertex tools', edge: 'Edge tools', face: 'Face tools' };
    $('[data-tool-heading]').textContent = labelMap[next] || 'Tools';
    $$('.oe-tool[data-for]').forEach(btn => btn.classList.toggle('is-hidden', btn.dataset.for !== next));
    syncAllViews();
  }

  function setUVMode(next) {
    uvMode = next;
    selectedIds.clear();
    $$('[data-uv-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.uvMode === next)));
    syncAllViews();
  }

  $$('[data-edit-mode]').forEach(b => { b.onclick = () => setEditMode(b.dataset.editMode); });
  $$('[data-uv-mode]').forEach(b => { b.onclick = () => setUVMode(b.dataset.uvMode); });

  // Each edit keeps the part's shape before it. The step also goes on the app's shared undo list
  // (window.__rtaUndo), so Ctrl+Z undoes editor changes like any other change; the Undo button
  // takes the same step off both.
  const UNDO_TAG = 'object-editor';
  const globalUndo = fn => { window.__rtaUndo?.push?.(fn, { tag: UNDO_TAG }); return fn; };
  const syncUndoButton = () => { $('[data-edit-undo]').disabled = !undoStack.length; };
  // Unapplied changes: the Apply buttons turn red with a *, and closing asks to save or discard.
  // Each undo step knows whether there were unapplied changes before it, so undoing back to
  // the applied state is clean again.
  let dirty = false;
  const applyLabels = [['[data-edit-apply]', 'Save to scene'], ['[data-uv-apply]', 'Apply UV']];
  function setDirty(v) {
    dirty = !!v;
    for (const [sel, label] of applyLabels) {
      const b = $(sel);
      if (!b) continue;
      b.classList.toggle('is-dirty', dirty);
      b.querySelector('span').textContent = label + (dirty ? ' *' : '');
      b.title = dirty ? 'Unsaved changes: save them to the scene, or they are lost when the editor closes' : '';
    }
  }
  const onLeavePage = e => { if (dirty && !closed) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', onLeavePage);
  const pushUndo = () => {
    const m = activeMesh();
    if (!m) return;
    const entry = { idx: activeMeshIdx, geo: m.geometry.clone(), wasDirty: dirty };
    setDirty(true);
    entry.global = globalUndo(() => undoEntry(entry));
    undoStack.push(entry);
    if (undoStack.length > 20) { const old = undoStack.shift(); old.geo.dispose(); window.__rtaUndo?.remove?.(old.global); }
    syncUndoButton();
  };
  function dropLastUndo() {
    const entry = undoStack.pop();
    if (!entry) return;
    entry.geo.dispose();
    window.__rtaUndo?.remove?.(entry.global);
    setDirty(entry.wasDirty);
    syncUndoButton();
  }
  function undoEntry(entry) {
    const at = undoStack.lastIndexOf(entry);
    if (closed || at < 0) return;
    undoStack.splice(at, 1);
    const m = editableMeshes[entry.idx], prev = entry.geo;
    if (!m) { prev.dispose(); syncUndoButton(); return; }
    // hiding is a view setting, not an edit: what is hidden now stays hidden (where those faces still exist)
    const h = hiddenFaces[entry.idx];
    if (h?.size) hiddenFaces[entry.idx] = carryHidden(m.geometry, prev, h, new Set([...h].map(f => triangleKey(m.geometry, f))));
    m.geometry.dispose();
    m.geometry = prev;
    activeMeshIdx = entry.idx;   // the part this step belongs to
    setDirty(entry.wasDirty);
    selectedIds.clear();
    rebuildTopo();
    syncMeshClones();
    syncAllViews();
    syncUndoButton();
    status('Undid last mesh edit.');
  }
  $('[data-edit-undo]').onclick = () => {
    const entry = undoStack[undoStack.length - 1];
    if (!entry) return;
    window.__rtaUndo?.remove?.(entry.global);
    undoEntry(entry);
  };

  $('[data-edit-all]').onclick = () => {
    if (!topo) return;
    selectedIds.clear();
    const h = hiddenFaces[activeMeshIdx] || new Set(), shown = f => !h.has(f);
    const list = editMode === 'vertex'
      ? topo.vertices.filter(v => v.faces.some(shown))
      : editMode === 'edge'
        ? topo.edges.filter(e => !e.isInternal && e.faces.some(shown))
        : topo.faces.filter(f => shown(f.id));
    for (const item of list) selectedIds.add(item.id);
    syncAllViews();
  };
  $('[data-edit-clear]').onclick = () => { selectedIds.clear(); syncAllViews(); };

  function applyMeshOp(op) {
    const m = activeMesh();
    if (!m || !topo) return;
    if (!selectedIds.size) { status('Select at least one ' + editMode + ' first.'); return; }
    const ids = [...selectedIds];
    if (op === 'e-loop') {
      for (const id of selectEdgeLoop(m.geometry, ids)) selectedIds.add(id);
      syncAllViews();
      status(`Selected edge loop (${selectedIds.size} edge(s)).`);
      return;
    }
    pushUndo();
    const hiddenBefore = hiddenFaces[activeMeshIdx]?.size ? hiddenFaces[activeMeshIdx] : null;
    const hiddenKeys = hiddenBefore ? new Set([...hiddenBefore].map(f => triangleKey(m.geometry, f))) : null;
    let nextGeo = m.geometry;
    if (op === 'v-up') nextGeo = moveVertices(m.geometry, ids, [0, 0.25, 0]);
    else if (op === 'v-down') nextGeo = moveVertices(m.geometry, ids, [0, -0.25, 0]);
    else if (op === 'v-right') nextGeo = moveVertices(m.geometry, ids, [0.25, 0, 0]);
    else if (op === 'v-left') nextGeo = moveVertices(m.geometry, ids, [-0.25, 0, 0]);
    else if (op === 'v-fwd') nextGeo = moveVertices(m.geometry, ids, [0, 0, 0.25]);
    else if (op === 'v-back') nextGeo = moveVertices(m.geometry, ids, [0, 0, -0.25]);
    else if (op === 'v-smooth') nextGeo = smoothVertices(m.geometry, ids, 0.5);
    else if (op === 'v-merge') nextGeo = mergeVertices(m.geometry, ids);
    else if (op === 'v-snap') nextGeo = snapVertices(m.geometry, ids, 0.25);
    else if (op === 'v-del') nextGeo = deleteVertices(THREE, m.geometry, ids);
    else if (op === 'e-subdivide') {
      const fids = [...new Set(ids.flatMap(eid => topo.edges[eid]?.faces || []))];
      nextGeo = subdivideFaces(THREE, m.geometry, fids);
    } else if (op === 'e-bridge') {
      nextGeo = bridgeEdges(THREE, m.geometry, ids);
    } else if (op === 'e-bevel') {
      const fids = [...new Set(ids.flatMap(eid => topo.edges[eid]?.faces || []))];
      nextGeo = insetFaces(THREE, m.geometry, fids, 0.18);
    } else if (op === 'e-extrude') {
      const fids = [...new Set(ids.flatMap(eid => topo.edges[eid]?.faces || []))];
      nextGeo = extrudeFaces(THREE, m.geometry, fids, 0.35);
    } else if (op === 'e-flip') {
      const fids = [...new Set(ids.flatMap(eid => topo.edges[eid]?.faces || []))];
      nextGeo = flipFaceNormals(THREE, m.geometry, fids);
    } else if (op === 'e-del') nextGeo = deleteEdges(THREE, m.geometry, ids);
    else if (op === 'f-extrude') nextGeo = extrudeFaces(THREE, m.geometry, ids, 0.4);
    else if (op === 'f-inset') nextGeo = insetFaces(THREE, m.geometry, ids, 0.22);
    else if (op === 'f-subdivide') nextGeo = subdivideFaces(THREE, m.geometry, ids);
    else if (op === 'f-poke') nextGeo = pokeFaces(THREE, m.geometry, ids);
    else if (op === 'f-duplicate') nextGeo = duplicateFaces(THREE, m.geometry, ids, 0.25);
    else if (op === 'f-flatten') nextGeo = flattenFaces(m.geometry, ids);
    else if (op === 'f-flip') nextGeo = flipFaceNormals(THREE, m.geometry, ids);
    else if (op === 'f-del') nextGeo = deleteFaces(THREE, m.geometry, ids);

    if (nextGeo !== m.geometry) {
      if (hiddenBefore) hiddenFaces[activeMeshIdx] = carryHidden(m.geometry, nextGeo, hiddenBefore, hiddenKeys);
      m.geometry.dispose();
      m.geometry = nextGeo;
      selectedIds.clear();
      rebuildTopo();
      syncMeshClones();
      syncAllViews();
      status('Applied edit operation.');
    }
  }
  $$('.oe-tool[data-op]').forEach(b => { b.onclick = () => applyMeshOp(b.dataset.op); });

  // Hidden faces through an edit: the same triangles when their number is unchanged (moves, flips),
  // otherwise the triangles with the same corners as before (untouched faces keep their place).
  function triangleKey(g, f) {
    const p = g.attributes.position, k = [];
    for (let i = 0; i < 3; i++) {
      const c = g.index ? g.index.getX(f * 3 + i) : f * 3 + i;
      k.push([p.getX(c), p.getY(c), p.getZ(c)].map(v => Math.round(v * 1e5)).join(','));
    }
    return k.sort().join('|');
  }
  const triCount = g => (g.index ? g.index.count : g.attributes.position.count) / 3 | 0;
  function carryHidden(before, after, hidden, keys) {
    if (triCount(before) === triCount(after)) return new Set(hidden);
    const out = new Set(), n = triCount(after);
    for (let f = 0; f < n; f++) if (keys.has(triangleKey(after, f))) out.add(f);
    return out;
  }

  // Hide: a face hides itself, an edge the faces on it, a vertex every face around it (whole polygons).
  function hideSelection() {
    if (!topo) return;
    if (!selectedIds.size) { status('Select at least one ' + editMode + ' to hide.'); return; }
    let tris = [];
    if (editMode === 'face') tris = [...selectedIds];
    else if (editMode === 'edge') tris = [...selectedIds].flatMap(id => topo.edges[id]?.faces || []);
    else tris = [...selectedIds].flatMap(id => topo.vertices[id]?.faces || []);
    const polys = new Set(tris.map(f => topo.faces[f]?.polyId).filter(p => p !== undefined));
    rememberHidden();
    const h = hiddenFaces[activeMeshIdx] || (hiddenFaces[activeMeshIdx] = new Set());
    for (const f of topo.faces) if (polys.has(f.polyId)) h.add(f.id);
    selectedIds.clear();
    syncAllViews();
    status(`Hid ${polys.size} face(s). Unhide all (Alt+H) shows them again.`);
  }
  // Ctrl+Z also brings back what was hidden before a Hide / Unhide all
  function rememberHidden() {
    const before = hiddenFaces.map(h => new Set(h || []));
    globalUndo(() => {
      if (closed) return;
      hiddenFaces.length = 0;
      before.forEach((h, i) => { hiddenFaces[i] = h; });
      selectedIds.clear();
      syncAllViews();
      status('Hidden faces are back as they were.');
    });
  }
  function unhideAll() {
    const n = hiddenFaces.reduce((s, h) => s + (h?.size ? new Set([...h].map(f => allTopos[hiddenFaces.indexOf(h)]?.faces[f]?.polyId)).size : 0), 0);
    if (n) rememberHidden();
    hiddenFaces.forEach(h => h?.clear());
    syncAllViews();
    status(n ? `Showing ${n} hidden face(s) again.` : 'Nothing is hidden.');
  }
  $('[data-edit-hide]').onclick = hideSelection;
  $('[data-edit-unhide]').onclick = unhideAll;
  const onHideKey = e => {
    if (!dialog.open || activeTab !== 'edit' || e.code !== 'KeyH' || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    e.preventDefault();
    if (e.altKey) unhideAll(); else hideSelection();
  };
  window.addEventListener('keydown', onHideKey);   // also when the click on the view left the focus outside the window

  // UV Grid / UDIM mode selector
  const gridSelect = $('[data-uv-grid]');
  const groupUdimBtn = $('[data-uv-op="group-udim"]');
  const syncGridUI = () => {
    const [c, r] = (gridSelect.value || '1x1').split('x').map(Number);
    uvCols = c || 1; uvRows = r || 1;
    const isUdim = uvCols * uvRows > 1;
    groupUdimBtn.disabled = !isUdim;
    drawUVCanvas();
  };
  gridSelect.onchange = syncGridUI;

  $$('[data-uv-op]').forEach(b => {
    b.onclick = () => {
      const m = activeMesh();
      if (!m || !topo) return;
      const op = b.dataset.uvOp;
      const fids = uvMode === 'face' ? [...selectedIds]
        : uvMode === 'edge' ? [...new Set([...selectedIds].flatMap(eid => topo.edges[eid]?.faces || []))]
        : [];
      const corners = selectedUVCorners();
      const targetCorners = corners.length ? corners : [...Array(m.geometry.attributes.uv.count).keys()];
      pushUndo();
      let nextGeo = m.geometry;
      try {
        if (op === 'box') nextGeo = projectBoxUV(THREE, m.geometry, fids.length ? fids : null);
        else if (op === 'cylinder') nextGeo = projectCylinderUV(THREE, m.geometry, fids.length ? fids : null);
        else if (op === 'sphere') nextGeo = projectSphereUV(THREE, m.geometry, fids.length ? fids : null);
        else if (op === 'planar-y') nextGeo = projectPlanarUV(THREE, m.geometry, fids.length ? fids : null, 'y');
        else if (op === 'planar-z') nextGeo = projectPlanarUV(THREE, m.geometry, fids.length ? fids : null, 'z');
        else if (op === 'planar-x') nextGeo = projectPlanarUV(THREE, m.geometry, fids.length ? fids : null, 'x');
        else if (op === 'pack') nextGeo = packUVIslands(THREE, m.geometry, 0.02);
        else if (op === 'weld') nextGeo = weldUVs(m.geometry, targetCorners);
        else if (op === 'align-u') nextGeo = alignUVs(m.geometry, targetCorners, 'u');
        else if (op === 'align-v') nextGeo = alignUVs(m.geometry, targetCorners, 'v');
        else if (op === 'snap') nextGeo = snapUVs(m.geometry, targetCorners, 16);
        else if (op === 'relax') nextGeo = relaxUVs(m.geometry, targetCorners, 0.5);
        else if (op === 'rot90') nextGeo = transformUVs(m.geometry, targetCorners, { rotDeg: 90 });
        else if (op === 'rot-90') nextGeo = transformUVs(m.geometry, targetCorners, { rotDeg: -90 });
        else if (op === 'scale-down') nextGeo = transformUVs(m.geometry, targetCorners, { scaleU: 0.9, scaleV: 0.9 });
        else if (op === 'scale-up') nextGeo = transformUVs(m.geometry, targetCorners, { scaleU: 1.1, scaleV: 1.1 });
        else if (op === 'flip-u') nextGeo = transformUVs(m.geometry, targetCorners, { scaleU: -1, scaleV: 1 });
        else if (op === 'flip-v') nextGeo = transformUVs(m.geometry, targetCorners, { scaleU: 1, scaleV: -1 });
        else if (op === 'group-udim') {
          const res = unwrapFacesToEmptyUdimTile(THREE, m.geometry, fids, { cols: uvCols, rows: uvRows });
          nextGeo = res.geometry;
          status(`Unwrapped ${fids.length} face(s) into empty UDIM tile ${res.tile.tile}.`);
        }
        if (nextGeo !== m.geometry) {
          m.geometry.dispose();
          m.geometry = nextGeo;
          rebuildTopo();
          syncMeshClones();
          syncAllViews();
        }
      } catch (err) {
        status(err.message);
      }
    };
  });

  // Apply mesh / UV edits back to live scene object
  const applyToLiveScene = async () => {
    const liveRoot = object.root || window.sceneObjectRoot?.(object.id);
    const liveMeshes = liveRoot ? collectEditableMeshes(liveRoot) : [];
    let updated = 0;
    for (let i = 0; i < editableMeshes.length; i++) {
      if (liveMeshes[i] && editableMeshes[i]) {
        liveMeshes[i].geometry.dispose();
        liveMeshes[i].geometry = editableMeshes[i].geometry.clone();
        updated++;
      }
    }
    if (!updated) {
      status('Updated local preview mesh.');
      await onChange();
      markApplied();
      return true;
    }
    // Keep the edit: saved with the object, so reloading the object or the scene shows it too
    // (a plain reload from the object's model here would put the old mesh back)
    try {
      const blob = packEdits(liveRoot, editableMeshes.map(m => m.geometry));
      const res = await fetch('/api/objects/' + encodeURIComponent(object.id) + '/geometry-edits', { method: 'PUT', body: blob });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || 'The edit could not be saved.');
      const { geometry_edits: revision } = await res.json();
      object.geometry_edits = revision;
      rememberEdits(object.id, revision, await blob.arrayBuffer());
      window.applySceneGeometryEdits?.(object.id, revision);
      status('Applied geometry & UV changes to “' + (object.name || object.id) + '” in scene.');
      markApplied();
      return true;
    } catch (err) {
      status('Shown in the scene but not saved: ' + err.message);
      return false;
    }
  };
  function markApplied() {
    setDirty(false);
    for (const e of undoStack) e.wasDirty = true;   // undoing past the applied state is a change again
  }
  $('[data-edit-apply]').onclick = applyToLiveScene;
  $('[data-uv-apply]').onclick = applyToLiveScene;

  // Tab switching
  const showTab = name => {
    activeTab = name;
    $$('.oe-tab').forEach(t => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
    $$('.oe-pane').forEach(p => { p.hidden = p.dataset.pane !== name; });
    if (name === 'materials' && !matInst) {
      matInst = mountObjectMaterials($('[data-materials-mount]'), object, { onChange });
    }
    if (name === 'package' && !pkgInst) {
      pkgInst = mountObjectMaterialPackage($('[data-package-mount]'), object, { onSaved });
    }
    if (name === 'collider') {
      syncColliderUI();
      if (colVP && colRoot) colVP.frame(colRoot);
    }
    if (name === 'uv') drawUVCanvas();
    syncAllViews();
  };
  $$('.oe-tab').forEach(t => { t.onclick = () => showTab(t.dataset.tab); });

  const close = () => {
    closed = true;
    window.removeEventListener('beforeunload', onLeavePage);
    window.__rtaUndo?.clearTag?.(UNDO_TAG);
    window.removeEventListener('keydown', onHideKey);
    gizmo?.dispose();
    editVP?.dispose();
    uvVP?.dispose();
    colVP?.dispose();
    for (const mat of Object.values(overlayMats)) mat.dispose();
    matInst?.dispose?.();
    pkgInst?.dispose?.();
    dialog.close();
    dialog.remove();
  };
  // Closing with unapplied changes asks: Save (apply, then close), Discard (close), or Cancel.
  let asking = null;
  function requestClose() {
    if (closed || asking) return;
    if (!dirty) { close(); return; }
    const ask = document.createElement('dialog');
    ask.className = 'oe-ask';
    ask.setAttribute('aria-label', 'Unapplied changes');
    ask.innerHTML = `<h3>Save your changes?</h3>
      <p>The edits to “<span data-ask-name></span>” are not in the scene yet. Closing without saving them loses them.</p>
      <div class="oe-ask-row">
        <button type="button" class="oe-btn" data-ask="cancel">Cancel</button>
        <button type="button" class="oe-btn" data-ask="discard">Discard</button>
        <button type="button" class="oe-btn primary" data-ask="save">${ICONS.save}<span>Save to scene</span></button>
      </div>`;
    ask.querySelector('[data-ask-name]').textContent = object.name || object.id;
    dialog.append(ask);
    asking = ask;
    const done = () => { asking = null; ask.close(); ask.remove(); };
    ask.addEventListener('cancel', e => { e.preventDefault(); e.stopPropagation(); done(); });
    ask.addEventListener('close', () => { if (asking === ask) { asking = null; ask.remove(); } });   // however it closes
    ask.querySelector('[data-ask="cancel"]').onclick = done;
    ask.querySelector('[data-ask="discard"]').onclick = () => { done(); close(); };
    ask.querySelector('[data-ask="save"]').onclick = async e => {
      const b = e.currentTarget;
      ask.querySelectorAll('button').forEach(x => { x.disabled = true; });
      b.querySelector('span').textContent = 'Saving…';
      const ok = await applyToLiveScene();
      if (closed) return;
      done();
      if (ok) close();   // not saved: stay open, the status line says why
    };
    ask.showModal();
    ask.querySelector('[data-ask="save"]').focus();
  }
  $('[data-close]').onclick = requestClose;
  dialog.addEventListener('cancel', e => { e.preventDefault(); if (e.target === dialog) requestClose(); });

  (async () => {
    try {
      objectRoot = await loadObjectScene(object);
      editableMeshes = collectEditableMeshes(objectRoot);
      allTopos = editableMeshes.map(m => {
        m.geometry = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        ensureUVAttribute(THREE, m.geometry);
        return extractTopology(m.geometry);
      });
      topo = allTopos[activeMeshIdx] || null;

      editRoot = preparePreviewRoot(objectRoot);
      editRoot.traverse(n => { if (n.isMesh && n.material) [].concat(n.material).forEach(hideableMaterial); });
      editVP = makeViewport(
        $('[data-edit-viewport]'),
        (ndc, shift, cam, dom) => pickOn3D(editRoot, editMode, ndc, shift, cam, dom),
        () => { if (activeTab === 'edit') renderHighlight3D(editVP, editRoot, editMode); }
      );
      editVP.scene.add(editRoot);
      editVP.frame(editRoot);
      setupMoveGizmo();

      uvRoot = preparePreviewRoot(objectRoot);
      uvVP = makeViewport(
        $('[data-uv-viewport]'),
        (ndc, shift, cam, dom) => pickOn3D(uvRoot, uvMode, ndc, shift, cam, dom),
        () => { if (activeTab === 'uv') renderHighlight3D(uvVP, uvRoot, uvMode); }
      );
      uvVP.scene.add(uvRoot);
      uvVP.frame(uvRoot);

      colRoot = preparePreviewRoot(objectRoot);
      colVP = makeViewport($('[data-col-viewport]'), () => {}, null);
      colVP.scene.add(colRoot);
      colVP.frame(colRoot);
      rebuildColliderPreview();

      setEditMode('face');
      setUVMode('face');
      syncGridUI();
      showTab(initialTab);
      const totalPolys = allTopos.reduce((s, t) => s + t.polys.length, 0);
      const totalVerts = allTopos.reduce((s, t) => s + t.vertices.length, 0);
      status(`Loaded ${object.name || object.id} (${totalPolys} faces, ${totalVerts} vertices, ${editableMeshes.length} part${editableMeshes.length === 1 ? '' : 's'}).`);
    } catch (err) {
      status('Could not load object geometry: ' + err.message);
    }
  })();

  return { close };
}
window.openObjectEditor = openObjectEditor;
