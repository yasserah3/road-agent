// Building import: two windows after a building file is read (GLB / FBX / Datasmith).
// 1 · Structure: the file's top objects on the left, the model on the right. Each top object is
//     either Buildings (every object inside it is a building of its own) or Floors (it is one
//     building whose floors are set next).
// 2 · Floors: for a Floors building, Auto (each floor is one object or group of the file) or
//     Manual (even slices drawn in the view, with an optional roof slice), and Parallax maps
//     with or without. Buildings without floors only get the Parallax maps choice.
// Returns {buildings:[{name, part_ids, floors, parallax}]} for apply-buildings, or null.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from './gltf-loader.js';
import {openUnitDrawing, nextUnitColour} from './unit-drawing.js';
import {openBuildingSurvey} from './building-survey.js';

const PALETTE = ['#60a5fa', '#f59e0b', '#34d399', '#f472b6', '#a78bfa', '#22d3ee', '#fb7185', '#a3e635', '#fbbf24', '#38bdf8'];
const ROOF = '#f97316';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const round = (v, step = .05) => Math.round(v / step) * step;
const fixed = v => Number(v.toFixed(2));

// Walls and slabs are part of their floor, never a unit: an object whose name has the word wall or
// slab (Wall_North, level2_slab, Slabs, InnerWall…) is left out of the units.
export const isWallOrSlab = name => String(name || '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).some(w => /^(?:\w*wall|slab)s?$/.test(w));
// objects (mesh pieces) and groups (children holding several objects) inside a top object
// Rule: when a group holds multiple inner groups, the outer group is a floor and the inner groups are its units.
export function detectFloorSources(entry, partInfo) {
  const isGroup = n => (n.parts?.length > 1) || (!n.mesh && n.parts?.length >= 1);
  const innerUnitGroups = g => {
    const kids = (g.children || []).filter(ch => ch.parts?.length >= 1 && !isWallOrSlab(ch.name));
    const sub = kids.filter(isGroup);
    return sub.length >= 1 ? sub.map(sg => ({id: 'grp_' + (sg.node ?? sg.name), name: sg.name, parts: sg.parts})) : [];
  };
  const objects = [], walkObj = n => { if (n.mesh) objects.push({id: n.parts[0], name: n.name, parts: [n.parts[0]]}); (n.children || []).forEach(walkObj); };
  (entry.children || []).forEach(walkObj); if (entry.mesh) objects.unshift({id: entry.parts[0], name: entry.name, parts: [entry.parts[0]]});
  const directGroups = (entry.children || []).filter(isGroup).map(c => ({id: 'node_' + (c.node ?? c.name), name: c.name, parts: c.parts, unitGroups: innerUnitGroups(c)}));
  const nestedFloors = [];
  const walkFloors = n => {
    const ug = innerUnitGroups(n);
    if (ug.length >= 2) { nestedFloors.push({id: 'node_' + (n.node ?? n.name), name: n.name, parts: n.parts, unitGroups: ug}); return; }
    (n.children || []).forEach(walkFloors);
  };
  if (!directGroups.some(g => g.unitGroups.length >= 1)) (entry.children || []).forEach(walkFloors);
  const groups = directGroups.some(g => g.unitGroups.length >= 1)
    ? directGroups
    : (nestedFloors.length ? nestedFloors : directGroups);
  const base = s => Math.min(...s.parts.map(p => partInfo[p]?.base ?? 0));
  const names = new Map(); for (const o of objects) { const n = (names.get(o.name) || 0) + 1; names.set(o.name, n); if (n > 1) o.name += ' (' + n + ')'; }
  objects.sort((a, b) => base(a) - base(b)); groups.sort((a, b) => base(a) - base(b));
  return {objects, groups};
}

// the floors of a Manual building, as the server will cut them (heights from the building's ground)
// The building runs from start to end (m over its lowest point; end defaults to its top): below the
// first slice is the ground floor, between two slices a floor, and with Roof the band from the roof
// slice up to the end is the roof (its own floor in the 3D view and the HTML).
export function manualBands({count, height, roof, roofHeight, start = 0, end = null}, total) {
  if (count <= 0) return {bands: [], error: ''};
  const top0 = Math.min(total, end ?? total), last = start + (count - 1) * height, top = roof ? last + roofHeight : top0, bands = [];
  for (let k = 1; k <= count; k++) bands.push({number: k, from: start + (k - 1) * height, to: k < count ? start + k * height : top});
  const error = !(top0 - start >= .5) ? 'The building must end at least 0.5 m above where it starts.'
    : top - last < .5 || (roof && top > top0 + .05) ? `${count} floors of ${fixed(height)} m${roof ? ` and a ${fixed(roofHeight)} m top floor` : ''} do not fit between ${fixed(start)} m and ${fixed(top0)} m.` : '';
  return {bands, roofAt: roof ? top : null, roofTo: roof && top0 - top >= .05 ? top0 : null, error};
}
// the floor levels of a model: heights (over its lowest point) of the large surfaces facing up
export function floorLevels(meshes, base, minArea = 4) {
  const area = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const mesh of meshes) {
    const g = mesh.geometry, pos = g?.attributes?.position; if (!pos) continue; mesh.updateWorldMatrix(true, false);
    const idx = g.index, count = idx ? idx.count : pos.count;
    for (let i = 0; i < count; i += 3) {
      const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(mesh.matrixWorld); b.fromBufferAttribute(pos, i1).applyMatrix4(mesh.matrixWorld); c.fromBufferAttribute(pos, i2).applyMatrix4(mesh.matrixWorld);
      n.subVectors(b, a).cross(c.clone().sub(a)); const s = n.length() / 2; if (s < 1e-6 || n.y / (2 * s) < .95) continue;
      const key = Math.round(((a.y + b.y + c.y) / 3 - base) / .05); area.set(key, (area.get(key) || 0) + s);
    }
  }
  return [...area].filter(([, s]) => s >= minArea).map(([k]) => k * .05).sort((x, y) => x - y);
}

const CSS = `
#buildingImport{box-sizing:border-box;width:min(1280px,96vw);height:min(860px,94vh);padding:0;display:flex;flex-direction:column;overflow:hidden;
  background:linear-gradient(180deg,var(--panel-2),var(--panel));color:var(--ink);border:1px solid var(--line);border-radius:var(--r-lg);
  box-shadow:0 30px 80px -24px rgba(2,6,23,1),var(--glow);font:13.5px/1.45 "IBM Plex Sans",Inter,system-ui,sans-serif}
#buildingImport[open]{display:flex}
#buildingImport::backdrop{background:rgba(2,6,23,.72);backdrop-filter:blur(3px)}
#buildingImport :focus-visible{outline:2px solid #818cf8;outline-offset:2px}
#buildingImport .bi-head{display:flex;align-items:center;gap:16px;padding:18px 22px;border-bottom:1px solid var(--line)}
#buildingImport .bi-head h2{margin:0;font-size:17px;font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#buildingImport .bi-steps{display:flex;gap:6px;list-style:none;margin:0;padding:0}
#buildingImport .bi-steps li{display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:999px;border:1px solid var(--line);color:var(--muted);font-size:12.5px}
#buildingImport .bi-steps li b{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--field);font:600 11px "IBM Plex Mono",monospace}
#buildingImport .bi-steps li[aria-current=step]{border-color:var(--sel-line);background:var(--sel-bg);color:var(--ink)}
#buildingImport .bi-steps li[aria-current=step] b{background:var(--blue);color:#fff}
#buildingImport .bi-close{width:36px;height:36px;display:grid;place-items:center;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--panel-2);color:var(--ink);cursor:pointer}
#buildingImport .bi-close:hover{border-color:var(--blue);background:var(--sel-bg)}
#buildingImport .bi-body{flex:1;min-height:0;display:grid;grid-template-columns:420px minmax(0,1fr)}
#buildingImport .bi-side{min-height:0;overflow:auto;padding:18px 20px;border-right:1px solid var(--line);scrollbar-width:thin;scrollbar-color:var(--line) transparent}
#buildingImport .bi-view{position:relative;min-width:0;min-height:0;background:radial-gradient(120% 90% at 60% 30%,#16233d,#0b1120)}
#buildingImport .bi-view canvas{display:block;width:100%;height:100%;touch-action:none}
#buildingImport .bi-hint{position:absolute;left:16px;bottom:14px;margin:0;font-size:12px;color:var(--muted);background:rgba(11,17,32,.7);padding:6px 10px;border-radius:8px;pointer-events:none}
#buildingImport .bi-foot{display:flex;align-items:center;gap:10px;padding:14px 22px;border-top:1px solid var(--line)}
#buildingImport .bi-foot p{margin:0;flex:1;min-width:0;font-size:12.5px;color:var(--muted)}
#buildingImport .bi-foot p.bad{color:#fca5a5}
#buildingImport .bi-btn{height:38px;padding:0 18px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--panel-2);color:var(--ink);font:550 13.5px inherit;font-family:inherit;cursor:pointer}
#buildingImport .bi-btn:hover{border-color:var(--blue)}
#buildingImport .bi-btn.main{border-color:transparent;background:var(--grad-btn);color:#fff;box-shadow:var(--glow)}
#buildingImport .bi-btn:disabled{opacity:.5;cursor:not-allowed;border-style:dashed;box-shadow:none}
#buildingImport h3{margin:0 0 10px;font-size:13px;font-weight:600;color:var(--muted);text-transform:uppercase;letter-spacing:.1em;font-size:11px}
#buildingImport .bi-entry{border:1px solid var(--line);border-radius:var(--r-md);background:var(--field);padding:14px;margin-bottom:12px}
#buildingImport .bi-entry-top{display:flex;align-items:center;gap:10px}
#buildingImport .bi-entry-top b{flex:1;min-width:0;font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#buildingImport .bi-seg{display:inline-flex;padding:3px;gap:2px;border-radius:10px;background:var(--app);border:1px solid var(--line)}
#buildingImport .bi-seg button{height:30px;padding:0 14px;border-radius:7px;border:1px solid transparent;background:none;color:var(--muted);font:550 13px inherit;font-family:inherit;cursor:pointer}
#buildingImport .bi-seg button[aria-pressed=true]{background:var(--sel-bg);border-color:var(--sel-line);color:var(--ink)}
#buildingImport .bi-seg button:disabled{opacity:.4;cursor:not-allowed}
#buildingImport .bi-names{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:4px}
#buildingImport .bi-names li{display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:8px;font-size:13px;cursor:default}
#buildingImport .bi-names li:hover{background:rgba(255,255,255,.04)}
#buildingImport .bi-names i{width:10px;height:10px;border-radius:3px;flex:none}
#buildingImport .bi-names span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#buildingImport .bi-names small{color:var(--faint);font:11px "IBM Plex Mono",monospace}
#buildingImport .bi-pick{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px}
#buildingImport .bi-pick button{height:32px;padding:0 12px;border-radius:8px;border:1px solid var(--line);background:var(--field);color:var(--muted);font:500 13px inherit;font-family:inherit;cursor:pointer;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#buildingImport .bi-pick button[aria-pressed=true]{border-color:var(--sel-line);background:var(--sel-bg);color:var(--ink)}
#buildingImport .bi-tabs{display:grid;grid-template-columns:1fr 1fr;gap:2px;padding:3px;border-radius:10px;background:var(--app);border:1px solid var(--line);margin-bottom:16px}
#buildingImport .bi-tabs button{height:34px;border-radius:7px;border:1px solid transparent;background:none;color:var(--muted);font:600 13.5px inherit;font-family:inherit;cursor:pointer}
#buildingImport .bi-tabs button[aria-selected=true]{background:var(--sel-bg);border-color:var(--sel-line);color:var(--ink)}
#buildingImport .bi-tabs button:disabled{opacity:.4;cursor:not-allowed}
#buildingImport .bi-field{display:grid;grid-template-columns:1fr 196px;align-items:center;gap:12px;margin:0 0 12px}
#buildingImport .bi-field>span{font-size:13.5px}
#buildingImport input[type=number],#buildingImport input[type=text],#buildingImport select{box-sizing:border-box;width:100%;height:36px;padding:0 10px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--field);color:var(--ink);font:13.5px inherit;font-family:inherit;color-scheme:dark}
#buildingImport input:focus,#buildingImport select:focus{outline:none;border-color:#818cf8;box-shadow:0 0 0 3px rgba(129,140,248,.25)}
#buildingImport .bi-check{display:flex;align-items:center;gap:10px;margin:4px 0 12px;font-size:13.5px;cursor:pointer}
#buildingImport .bi-check input{width:18px;height:18px;accent-color:var(--blue)}
#buildingImport table{width:100%;border-collapse:separate;border-spacing:0 6px;margin:6px 0 14px}
#buildingImport th{text-align:left;font:600 11px "IBM Plex Sans",sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--faint);padding:0 6px}
#buildingImport td{padding:0 3px;vertical-align:middle}
#buildingImport td.bi-n{font:600 13px "IBM Plex Mono",monospace;color:var(--muted);white-space:nowrap;padding-left:6px}
#buildingImport tr.on td.bi-n{color:var(--ink)}
#buildingImport input[type=color]{width:40px;height:34px;padding:2px;border-radius:8px;border:1px solid var(--line);background:var(--field);cursor:pointer}
#buildingImport .bi-sep{height:1px;background:var(--line);margin:18px 0}
#buildingImport .bi-rows{display:grid;gap:8px}
#buildingImport .bi-row{display:grid;grid-template-columns:1fr 190px;align-items:center;gap:12px;padding:10px 12px;border:1px solid var(--line);border-radius:var(--r-md);background:var(--field)}
#buildingImport .bi-row b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#buildingImport .bi-note{margin:0 0 12px;font-size:12.5px;color:var(--muted)}
#buildingImport .bi-note.bad{color:#fca5a5}
#buildingImport .bi-note.warn{color:#fcd34d}
#buildingImport tr.bi-unit td{padding-top:0}
#buildingImport tr.bi-unit .bi-n{color:var(--faint);font-weight:400;padding-left:18px}
#buildingImport tr.bi-unit .bi-none{font-size:12.5px;color:var(--faint);padding:4px 6px}
#buildingImport .bi-units{display:flex;align-items:center;gap:12px;margin:6px 0 10px}
#buildingImport .bi-units .bi-check{margin:0;flex:1}
#buildingImport .bi-units .bi-btn{height:34px}
@media (prefers-reduced-motion:reduce){#buildingImport *{transition:none!important}}
@media (max-width:820px){#buildingImport .bi-body{grid-template-columns:1fr;grid-template-rows:minmax(0,1fr) 320px}#buildingImport .bi-side{border-right:0;border-bottom:1px solid var(--line)}}
`;

export function reviewBuildingImport(staged, {reopen = null} = {}) {
  const partInfo = Object.fromEntries(staged.parts.map(p => [p.id, p]));
  const entries = staged.tree.map((t, i) => {
    const sources = detectFloorSources(t, partInfo), base = Math.min(...t.parts.map(p => partInfo[p].base)), top = Math.max(...t.parts.map(p => partInfo[p].top));
    const height = Math.max(.5, top - base), guess = Math.max(1, Math.min(60, Math.round(height / 3.2)));
    const hasGroupedUnits = sources.groups.some(g => g.unitGroups?.length >= 2);
    const autoOK = sources.groups.length >= 1 || sources.objects.length >= 2;
    const auto = (sources.groups.length >= 2 || hasGroupedUnits) ? {type: 'group', list: sources.groups} : {type: 'object', list: sources.objects};
    return {i, tree: t, name: t.name, base, height, sources, choice: 'floors', parallax: true, buildingsParallax: {},
      tab: autoOK ? 'auto' : 'manual',
      auto: {count: autoOK ? auto.list.length : 0, rows: auto.list.map(s => ({type: auto.type, id: s.id}))},
      manual: {count: guess, height: Math.max(.5, round(height / guess)), roof: false, roofHeight: 3, roofName: 'Roof', roofColor: ROOF, start: 0, end: fixed(height), snap: true, rows: []},
      // units: Auto (inner groups or objects inside floor groups: key -> {name, color}) and Manual (drawn outlines)
      units: {on: hasGroupedUnits, auto: {}, manual: []},
      // the Building info survey: this building's (Floors), and each separate building's (Buildings)
      info: null, childInfo: {}};
  });
  if (reopen) restore(entries[0], reopen);
  // the building's saved setup back into the window (reopened after import)
  function restore(entry, setup) {
    const props = setup.properties || {}, partOf = setup.part_of_node || {}, allFloors = (props.floors || []).slice().sort((a, b) => a.number - b.number), roofFloor = allFloors.find(f => f.kind === 'roof'), floors = allFloors.filter(f => f.kind !== 'roof');
    entry.parallax = !!props.parallax;
    entry.info = {name: setup.name, ...Object.fromEntries(['location', 'location_url', 'floors_count', 'area_m2', 'currency', 'units_count'].filter(k => props[k] != null).map(k => [k, props[k]]))};
    if (props.floors_mode === 'auto' && floors.length) {
      entry.tab = 'auto'; entry.auto.count = floors.length;
      entry.auto.rows = floors.map(f => {
        const parts = (f.nodes || []).map(n => partOf[n]).filter(Boolean), key = [...parts].sort().join('|');
        const group = f.source === 'group' && entry.sources.groups.find(g => [...g.parts].sort().join('|') === key || g.name === f.source_name);
        return group ? {type: 'group', id: group.id} : {type: 'object', id: parts[0]};
      });
    } else if (props.floors_mode === 'manual' && props.floor_slices) {
      const s = props.floor_slices; entry.tab = 'manual';
      entry.manual = {count: s.count, height: s.height_m, roof: !!s.roof, roofHeight: s.roof_height_m, roofName: roofFloor?.name || 'Roof', roofColor: roofFloor?.color || ROOF, start: s.start_m || 0, end: s.end_m ?? entry.height, snap: true, rows: floors.map(f => ({name: f.name, color: f.color || PALETTE[(f.number - 1) % PALETTE.length]}))};
    } else { if (entry.tab === 'auto') entry.auto.count = 0; else entry.manual.count = 0; }
    const units = props.units || [];
    entry.units.on = !!props.units_on || units.length > 0;
    const allUnitGroups = entry.sources.groups.flatMap(g => g.unitGroups || []);
    for (const u of units) {
      const details = {status: u.status, price: u.price, area_m2: u.area_m2, room_count: u.room_count, gallery: u.gallery || [], pins: u.pins || [], pano_enabled: !!u.pano_enabled, pano_image: u.pano_image || '', pano_depth: u.pano_depth || '', pano_seg: u.pano_seg || '', pano_elements: Array.isArray(u.pano_elements) ? u.pano_elements : []};
      if (u.nodes?.length) {
        const uParts = u.nodes.map(n => partOf[n]).filter(Boolean);
        const uKey = [...uParts].sort().join('|');
        const matchedGrp = allUnitGroups.find(ug => [...ug.parts].sort().join('|') === uKey || (uParts.length && ug.parts.includes(uParts[0])));
        const key = matchedGrp ? matchedGrp.id : uParts[0];
        if (key) entry.units.auto[key] = {name: u.name || u.number, color: u.color || PALETTE[0], ...details};
      }
      else if (u.polygon) entry.units.manual.push({id: u.id, floor: u.floor, name: u.name || ('Unit ' + u.number), color: u.color || PALETTE[0], polygon: u.polygon, ...details});
    }
  }
  let step = reopen ? 2 : 1, current = 0, focusRow = -1, closed = false, root = null;
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const dialog = document.createElement('dialog'); dialog.id = 'buildingImport'; dialog.setAttribute('aria-labelledby', 'buildingImportTitle');
  dialog.innerHTML = `<header class="bi-head"><h2 id="buildingImportTitle"></h2>
      <ol class="bi-steps"><li data-step="1"><b>1</b>Structure</li><li data-step="2"><b>2</b>Floors</li></ol>
      <button type="button" class="bi-close" data-id="close" aria-label="Cancel import"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
    <div class="bi-body"><section class="bi-side" data-id="side"></section><section class="bi-view" data-id="view"><p class="bi-hint" data-id="hint"></p></section></div>
    <footer class="bi-foot"><p data-id="note" role="status"></p><button type="button" class="bi-btn" data-id="info" hidden title="The building's details and each unit's: shown when the building or a unit is clicked">Building info</button><button type="button" class="bi-btn" data-id="back">Back</button><button type="button" class="bi-btn main" data-id="next">Next</button></footer>`;
  document.body.append(dialog); dialog.showModal();
  const $ = id => dialog.querySelector(`[data-id="${id}"]`);

  // ---------------------------------------------------------------- the 3D view
  const view = $('view'), renderer = new THREE.WebGLRenderer({antialias: true, alpha: true}); renderer.setClearColor(0x000000, 0); renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  view.prepend(renderer.domElement); renderer.domElement.setAttribute('aria-label', 'Model preview');
  const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight(0xe6efff, 0x404858, 2.2)); const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(30, 60, 40); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(42, 1, .05, 1e6), controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true;
  const overlay = new THREE.Group(); scene.add(overlay);
  const meshesOf = new Map();   // part id -> meshes
  const resize = () => { const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  const observer = new ResizeObserver(resize); observer.observe(view);
  renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
  function frame(parts) {
    const box = new THREE.Box3(); for (const p of parts) for (const m of meshesOf.get(p) || []) box.expandByObject(m);
    if (box.isEmpty()) return;
    // the whole building in view with room around it (and around the slice arrows)
    const c = box.getCenter(new THREE.Vector3()), radius = Math.max(1, box.getSize(new THREE.Vector3()).length() / 2) * 1.25;
    const fov = THREE.MathUtils.degToRad(camera.fov) / 2, dist = radius / Math.sin(Math.min(fov, Math.atan(Math.tan(fov) * camera.aspect))) * 1.05;
    controls.target.copy(c); camera.position.copy(c).add(new THREE.Vector3(.62, .42, .66).normalize().multiplyScalar(dist)); camera.near = dist / 500; camera.far = dist * 200; camera.updateProjectionMatrix();
  }
  function tint(colourOf) {
    for (const [part, meshes] of meshesOf) {
      const c = colourOf(part);
      for (const m of meshes) for (const mat of [].concat(m.material)) {
        mat.userData.base ??= mat.color?.clone(); mat.transparent = c === null; mat.opacity = c === null ? .12 : 1; mat.depthWrite = c !== null;
        if (mat.color && mat.userData.base) mat.color.copy(c ? new THREE.Color(c) : mat.userData.base);
        if (mat.emissive) mat.emissive.setHex(0);
      }
    }
  }
  const glowParts = parts => { for (const p of parts) for (const m of meshesOf.get(p) || []) for (const mat of [].concat(m.material)) mat.emissive?.setHex(0x1d4ed8); };
  const clearOverlay = () => { for (const o of [...overlay.children]) { o.traverse(n => { n.geometry?.dispose(); [].concat(n.material || []).forEach(m => m.dispose()); }); overlay.remove(o); } };

  // Manual: the slices, the floors between them in their colours, the roof slice, and the arrows to drag
  let handles = [];
  function drawSlices(entry) {
    clearOverlay(); handles = [];
    const box = new THREE.Box3(); for (const p of entry.tree.parts) for (const m of meshesOf.get(p) || []) box.expandByObject(m);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()), w = size.x * 1.12 + .6, d = size.z * 1.12 + .6, m = entry.manual;
    const {bands, roofAt} = manualBands(m, entry.height);
    bands.forEach((b, i) => {
      const colour = new THREE.Color(m.rows[i]?.color || PALETTE[i % PALETTE.length]), h = Math.max(.02, b.to - b.from - .04);
      const band = new THREE.Mesh(new THREE.BoxGeometry(w * .995, h, d * .995), new THREE.MeshBasicMaterial({color: colour, transparent: true, opacity: .16, depthWrite: false}));
      band.position.set(c.x, entry.base + b.from + .02 + h / 2, c.z); band.renderOrder = 5; overlay.add(band);
    });
    const slice = (y, colour, opacity = .32) => {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({color: colour, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false}));
      plane.rotation.x = -Math.PI / 2; plane.position.set(c.x, y, c.z); plane.renderOrder = 6; overlay.add(plane);
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, d)), new THREE.LineBasicMaterial({color: colour}));
      edge.rotation.x = -Math.PI / 2; edge.position.copy(plane.position); edge.renderOrder = 7; overlay.add(edge);
    };
    const arrow = (y, colour, kind) => {
      const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({color: colour, depthTest: false}), s = Math.max(.35, Math.min(w, d) * .045);
      const up = new THREE.Mesh(new THREE.ConeGeometry(s * .55, s * 1.1, 20), mat); up.position.y = s * 1.05;
      const down = new THREE.Mesh(new THREE.ConeGeometry(s * .55, s * 1.1, 20), mat); down.rotation.x = Math.PI; down.position.y = -s * 1.05;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(s * .14, s * .14, s * 1.2, 12), mat), knob = new THREE.Mesh(new THREE.SphereGeometry(s * .32, 16, 12), mat);
      g.add(up, down, stem, knob); g.position.set(c.x + w / 2 + s * 1.2, y, c.z + d / 2); g.renderOrder = 20; g.traverse(n => { n.renderOrder = 20; n.userData.handle = kind; });
      overlay.add(g); handles.push(g);
    };
    for (let k = 1; k < bands.length; k++) slice(entry.base + bands[k].from, '#e2e8f0');
    if (bands.length > 1) arrow(entry.base + bands[1].from, '#93c5fd', 'height');
    const roofColour = m.roofColor || ROOF;
    if (roofAt !== null && roofAt !== undefined) { slice(entry.base + roofAt, roofColour, .4); arrow(entry.base + roofAt, roofColour, 'roof'); }
    const {roofTo} = manualBands(m, entry.height);
    if (roofTo) { const h = Math.max(.02, roofTo - roofAt - .04), band = new THREE.Mesh(new THREE.BoxGeometry(w * .995, h, d * .995), new THREE.MeshBasicMaterial({color: roofColour, transparent: true, opacity: .2, depthWrite: false})); band.position.set(c.x, entry.base + roofAt + .02 + h / 2, c.z); band.renderOrder = 5; overlay.add(band); }
    if (bands.length && m.start > .01) slice(entry.base + m.start, '#94a3b8', .25);
    if (bands.length && (m.end ?? entry.height) < entry.height - .01) slice(entry.base + m.end, '#94a3b8', .25);
    // the units drawn on each floor, in their colours
    if (entry.units.on) for (const u of entry.units.manual) {
      const b = bands[u.floor - 1]; if (!b) continue; const y = entry.base + b.from + .06, colour = new THREE.Color(u.color);
      const shape = new THREE.Shape(u.polygon.map(p => new THREE.Vector2(p[0], p[1]))), g = new THREE.ShapeGeometry(shape); g.rotateX(Math.PI / 2); g.translate(0, y, 0);
      const fill = new THREE.Mesh(g, new THREE.MeshBasicMaterial({color: colour, transparent: true, opacity: .5, side: THREE.DoubleSide, depthWrite: false, depthTest: false})); fill.renderOrder = 18; overlay.add(fill);
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(u.polygon.map(p => new THREE.Vector3(p[0], y + .01, p[1]))), new THREE.LineBasicMaterial({color: colour, depthTest: false})); line.renderOrder = 19; overlay.add(line);
    }
  }
  // dragging an arrow: the slice height (all slices move together) or the roof slice
  let drag = null; const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const pointer = e => { const r = renderer.domElement.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, camera); };
  renderer.domElement.addEventListener('pointerdown', e => {
    if (step !== 2 || entries[current]?.tab !== 'manual' || e.button !== 0) return; pointer(e);
    const hit = ray.intersectObjects(handles, true)[0]; if (!hit) return;
    const normal = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize().negate();
    drag = {kind: hit.object.userData.handle, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(normal, hit.point)};
    controls.enabled = false; renderer.domElement.setPointerCapture(e.pointerId); e.preventDefault();
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if (step !== 2) return; pointer(e);
    if (!drag) { renderer.domElement.style.cursor = entries[current]?.tab === 'manual' && ray.intersectObjects(handles, true).length ? 'ns-resize' : ''; return; }
    const p = ray.ray.intersectPlane(drag.plane, new THREE.Vector3()); if (!p) return;
    const entry = entries[current], m = entry.manual;let y = p.y - entry.base;
    // Snap to floors: the slice jumps to the nearest floor surface of the model within 40 cm
    if (m.snap) { entry.levels ||= floorLevels(entry.tree.parts.flatMap(q => meshesOf.get(q) || []), entry.base); const near = entry.levels.reduce((best, l) => Math.abs(l - y) < Math.abs(best - y) ? l : best, Infinity); if (Math.abs(near - y) < .4) y = near; }
    const s0 = m.start || 0;
    if (drag.kind === 'height') m.height = Math.max(.5, Math.min(100, m.snap ? fixed(y - s0) : round(y - s0)));
    else m.roofHeight = Math.max(.5, Math.min(100, m.snap ? fixed(y - s0 - (m.count - 1) * m.height) : round(y - s0 - (m.count - 1) * m.height)));
    renderSide(true); drawSlices(entry);
  });
  const endDrag = () => { if (!drag) return; drag = null; controls.enabled = true; renderSide(); };
  renderer.domElement.addEventListener('pointerup', endDrag); renderer.domElement.addEventListener('pointercancel', endDrag);

  // ---------------------------------------------------------------- the left side
  const floorsEntries = () => entries.filter(e => e.choice === 'floors');
  const sourceOf = (entry, row) => (row.type === 'group' ? entry.sources.groups : entry.sources.objects).find(s => s.id === row.id);
  function autoError(entry) {
    const used = new Set();
    for (let k = 0; k < entry.auto.count; k++) {
      const s = sourceOf(entry, entry.auto.rows[k] || {}); if (!s) return `Pick what floor ${k + 1} is.`;
      if (s.parts.some(p => used.has(p))) return `Floor ${k + 1} uses an object already picked for another floor.`; s.parts.forEach(p => used.add(p));
    }
    return '';
  }
  const entryError = e => e.choice !== 'floors' ? '' : e.tab === 'auto' ? autoError(e) : manualBands(e.manual, e.height).error;
  function syncRows(entry) {
    const a = entry.auto, m = entry.manual;
    while (a.rows.length < a.count) {   // the next object or group not used yet, lowest first
      const type = a.rows.at(-1)?.type || (entry.sources.groups.length ? 'group' : 'object'), list = type === 'group' ? entry.sources.groups : entry.sources.objects;
      const used = new Set(a.rows.map(r => r.id)); a.rows.push({type, id: (list.find(s => !used.has(s.id)) || list[0])?.id});
    }
    a.rows.length = a.count;
    while (m.rows.length < m.count) { const k = m.rows.length; m.rows.push({name: k === 0 ? 'Ground floor' : 'Floor ' + (k + 1), color: PALETTE[k % PALETTE.length]}); }
    m.rows.length = Math.max(0, m.count);
  }
  // ---------------------------------------------------------------- units
  const objectName = (entry, part) => entry.sources.objects.find(o => o.id === part)?.name || part;
  // Auto: only inner groups inside a floor group are its units; loose objects inside a floor group are never units
  function autoUnits(entry) {
    const out = [], used = Object.values(entry.units.auto).map(u => u.color);
    entry.auto.rows.slice(0, entry.auto.count).forEach((row, k) => {
      if (row.type !== 'group') return;
      const src = sourceOf(entry, row);
      for (const ug of src?.unitGroups || []) {
        const u = entry.units.auto[ug.id] ||= {name: ug.name, color: nextUnitColour(used)}; used.push(u.color);
        out.push({floor: k + 1, id: ug.id, part: ug.id, parts: ug.parts, isGroup: true, label: ug.name, ...u, ref: u});
      }
    });
    return out;
  }
  const unitRow = (label, u, onChange) => {
    const tr = document.createElement('tr'); tr.className = 'bi-unit';
    tr.innerHTML = `<td class="bi-n">↳</td><td colspan="1"><input type="text" maxlength="100" aria-label="Unit name"></td><td><input type="color" aria-label="Unit colour"></td>`;
    const [name, colour] = tr.querySelectorAll('input'); name.value = u.name; colour.value = u.color; name.title = label;
    name.oninput = () => { u.name = name.value; onChange?.(); }; colour.oninput = () => { u.color = colour.value; onChange?.(); };
    return tr;
  };
  function autoUnitRows(entry, row, k) {
    if (row.type !== 'group') { const tr = document.createElement('tr'); tr.className = 'bi-unit'; tr.innerHTML = '<td class="bi-n">↳</td><td colspan="2" class="bi-none">An object: no units (units are inner groups inside a floor group)</td>'; return [tr]; }
    const own = autoUnits(entry).filter(u => u.floor === k + 1);
    if (!own.length) { const tr = document.createElement('tr'); tr.className = 'bi-unit'; tr.innerHTML = '<td class="bi-n">↳</td><td colspan="2" class="bi-none">No unit groups inside this floor group</td>'; return [tr]; }
    return own.map(u => unitRow(u.label || objectName(entry, u.part), u.ref, () => paint()));
  }
  function manualUnitRows(entry, k) {
    const own = entry.units.manual.filter(u => u.floor === k + 1);
    if (!own.length) { const tr = document.createElement('tr'); tr.className = 'bi-unit'; tr.innerHTML = '<td class="bi-n">↳</td><td colspan="2" class="bi-none">No units drawn yet</td>'; return [tr]; }
    return own.map(u => unitRow(u.name, u, () => paint()));
  }
  function unitsWarning(entry) {
    if (!entry.units.on) return '';
    if (entry.tab === 'auto') {
      const objects = entry.auto.rows.slice(0, entry.auto.count).map((r, k) => r.type !== 'group' ? k + 1 : 0).filter(Boolean);
      return objects.length ? `Units are found only when the floors are groups and the units are groups or objects inside them. Floor${objects.length > 1 ? 's' : ''} ${objects.join(', ')} ${objects.length > 1 ? 'are objects' : 'is an object'}: no units there.` : '';
    }
    return entry.units.manual.some(u => u.floor > entry.manual.count) ? 'Units drawn on floors that no longer exist are left out.' : '';
  }
  function unitsBar(entry) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `<div class="bi-units"><label class="bi-check"><input type="checkbox" data-units ${entry.units.on ? 'checked' : ''}> Units</label>${entry.units.on ? '<button type="button" class="bi-btn" data-draw-units>Units setup…</button>' : ''}</div>`;
    const warning = unitsWarning(entry); if (warning) wrap.insertAdjacentHTML('beforeend', `<p class="bi-note warn" role="note">${esc(warning)}</p>`);
    wrap.querySelector('[data-units]').onchange = e => { entry.units.on = e.target.checked; renderSide(); paint(); };
    const draw = wrap.querySelector('[data-draw-units]'); if (draw) draw.onclick = () => drawUnits(entry);
    return wrap;
  }
  async function drawUnits(entry) {
    if (entry.tab === 'auto') return autoUnitsSetup(entry);
    const {bands} = manualBands(entry.manual, entry.height);
    const floors = bands.map((b, i) => ({number: b.number, name: entry.manual.rows[i]?.name || 'Floor ' + b.number, elevation_m: entry.base + b.from, height_m: b.to - b.from}));
    const part = new THREE.Group(); for (const p of entry.tree.parts) for (const m of meshesOf.get(p) || []) { const c = m.clone(false); m.updateWorldMatrix(true, false); c.matrixAutoUpdate = false; c.matrix.copy(m.matrixWorld); part.add(c); }
    const result = await openUnitDrawing({root: part, floors, units: entry.units.manual.filter(u => u.floor <= floors.length), title: 'Units setup · ' + entry.name, start: Math.max(0, focusRow)});
    if (result) { entry.units.manual = result; renderSide(); paint(); }
  }
  // Auto: the units are the inner groups or objects inside the floor groups, shown by their outline from above; here
  // they get their walkthrough pins (and can be renamed and recoloured)
  const buildingModel = entry => { const part = new THREE.Group(); for (const p of entry.tree.parts) for (const m of meshesOf.get(p) || []) { const c = m.clone(false); m.updateWorldMatrix(true, false); c.matrixAutoUpdate = false; c.matrix.copy(m.matrixWorld); part.add(c); } return part; };
  async function autoUnitsSetup(entry) {
    const floors = entry.auto.rows.slice(0, entry.auto.count).map((row, k) => {
      const parts = sourceOf(entry, row)?.parts || [], lo = Math.min(...parts.map(p => partInfo[p]?.base ?? entry.base)), hi = Math.max(...parts.map(p => partInfo[p]?.top ?? entry.base + entry.height));
      return {number: k + 1, name: sourceOf(entry, row)?.name || 'Floor ' + (k + 1), elevation_m: lo, height_m: Math.max(.05, hi - lo)};
    });
    const units = autoUnits(entry).map(u => ({id: 'a:' + u.id, floor: u.floor, name: u.ref.name, color: u.ref.color, polygon: partOutline(u.parts, u.isGroup), pins: structuredClone(u.ref.pins || [])}));   // every unit found, even one with no outline from above (it takes no pins)
    const result = await openUnitDrawing({root: buildingModel(entry), floors, units, title: 'Units setup · ' + entry.name, start: Math.max(0, focusRow), drawable: false});
    if (!result) return;
    for (const r of result) { const u = entry.units.auto[r.id.slice(2)]; if (u) Object.assign(u, {name: r.name, color: r.color, pins: r.pins || []}); }
    renderSide(); paint();
  }
  // ---------------------------------------------------------------- Building info survey
  // a unit's area from above: the outline of its object/group (Auto) or as drawn (Manual)
  const hull = points => {
    if (points.length < 3) return [];
    points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = list => { const h = []; for (const p of list) { while (h.length > 1 && cross(h.at(-2), h.at(-1), p) <= 0) h.pop(); h.push(p); } return h; };
    const lo = half(points), hi = half(points.slice().reverse());
    return [...lo.slice(0, -1), ...hi.slice(0, -1)];
  };
  const hullArea = points => { const h = hull(points); return h.length < 3 ? 0 : Math.abs(h.reduce((s, p, i) => { const q = h[(i + 1) % h.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2); };
  const UNIT_BOX_OFFSET = 0.05; // 5 cm outward offset so the unit box sits inside shared walls
  const boxOutline = pts => {
    if (!pts.length) return [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, z] of pts) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (z < minZ) minZ = z; if (z > maxZ) maxZ = z; }
    minX -= UNIT_BOX_OFFSET; maxX += UNIT_BOX_OFFSET; minZ -= UNIT_BOX_OFFSET; maxZ += UNIT_BOX_OFFSET;
    const r = v => Math.round(v * 1000) / 1000;
    return [[r(minX), r(minZ)], [r(maxX), r(minZ)], [r(maxX), r(maxZ)], [r(minX), r(maxZ)]];
  };
  const partPoints = partOrParts => {
    const pts = [], v = new THREE.Vector3();
    for (const part of [].concat(partOrParts || []))
      for (const m of meshesOf.get(part) || []) { m.updateWorldMatrix(true, false); const a = m.geometry.attributes.position, step = Math.max(1, Math.floor(a.count / 4000)); for (let i = 0; i < a.count; i += step) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); pts.push([v.x, v.z]); } }
    return pts;
  };
  const partOutline = (partOrParts, isGroup = false) => {
    const list = [].concat(partOrParts || []), pts = partPoints(list);
    if (isGroup || list.length > 1) return boxOutline(pts);
    return hull(pts).map(p => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);
  };
  const partArea = (partOrParts, isGroup = false) => {
    const poly = partOutline(partOrParts, isGroup);
    return poly.length >= 3 ? polygonArea(poly) : 0;
  };
  const polygonArea = poly => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  const round2 = v => Math.round(v * 100) / 100;
  const floorCount = e => e.tab === 'auto' ? e.auto.count : e.manual.count;
  function surveyUnits(entry) {
    if (!entry.units.on) return [];
    if (entry.tab === 'auto') return autoUnits(entry).map(u => ({key: 'a:' + u.id, ref: u.ref, floor: u.floor, floor_name: sourceOf(entry, entry.auto.rows[u.floor - 1])?.name || 'Floor ' + u.floor, auto_area: round2(partArea(u.parts, u.isGroup))}));
    return entry.units.manual.filter(u => u.floor <= entry.manual.count).map(u => ({key: 'm:' + u.id, ref: u, floor: u.floor, floor_name: entry.manual.rows[u.floor - 1]?.name || 'Floor ' + u.floor, auto_area: round2(polygonArea(u.polygon))}));
  }
  async function surveyBuilding(entry) {
    const units = surveyUnits(entry);
    const info = {name: entry.name, units_count: units.length, ...(entry.info || {}), floors_count: entry.info?.floors_count ?? floorCount(entry)};
    if (!entry.info) info.units_count = units.length;
    const result = await openBuildingSurvey({title: 'Building info · ' + (info.name || entry.name), info,
      units: units.map(u => ({key: u.key, floor: u.floor, floor_name: u.floor_name, name: u.ref.name, color: u.ref.color, status: u.ref.status || 'available', price: u.ref.price ?? null, area_m2: u.ref.area_m2 ?? u.auto_area, room_count: u.ref.room_count ?? null, gallery: u.ref.gallery || [], pano_enabled: !!u.ref.pano_enabled, pano_image: u.ref.pano_image || '', pano_depth: u.ref.pano_depth || '', pano_seg: u.ref.pano_seg || '', pano_elements: Array.isArray(u.ref.pano_elements) ? u.ref.pano_elements : []}))});
    if (!result) return;
    entry.info = result.info;
    for (const r of result.units) { const u = units.find(x => x.key === r.key); if (u) Object.assign(u.ref, {name: r.name, status: r.status, price: r.price, area_m2: r.area_m2, room_count: r.room_count, gallery: r.gallery, pano_enabled: !!r.pano_enabled, pano_image: r.pano_image || '', pano_depth: r.pano_depth || '', pano_seg: r.pano_seg || '', pano_elements: Array.isArray(r.pano_elements) ? r.pano_elements : []}); }
    renderSide(); paint(); note(); $('note').textContent = 'Building info saved for ' + (entry.info.name || entry.name) + '.';
  }
  async function surveySeparate(entry, t) {
    const key = t.node ?? t.name, info = {name: t.name, floors_count: 0, units_count: 0, ...(entry.childInfo[key] || {})};
    const result = await openBuildingSurvey({title: 'Building info · ' + (info.name || t.name), info, units: []});
    if (result) { entry.childInfo[key] = result.info; renderSide(); }
  }
  $('info').onclick = () => { const fl = floorsEntries(); if (fl.length) surveyBuilding(fl.includes(entries[current]) ? entries[current] : fl[0]); };
  function renderSide(quiet = false) {
    const side = $('side'); dialog.querySelectorAll('.bi-steps li').forEach(li => li.setAttribute('aria-current', +li.dataset.step === step ? 'step' : 'false'));
    $('back').hidden = step === 1 || !!reopen; $('next').textContent = step === 1 ? 'Next' : reopen ? 'Save' : 'Import';
    $('info').hidden = step !== 2 || !floorsEntries().length;
    if (quiet && step === 2) { const entry = entries[current], f = side.querySelector('[data-f="height"]'), r = side.querySelector('[data-f="roofHeight"]'); if (f && document.activeElement !== f) f.value = fixed(entry.manual.height); if (r && document.activeElement !== r) r.value = fixed(entry.manual.roofHeight); note(); return; }
    side.replaceChildren();
    if (step === 1) {
      side.insertAdjacentHTML('beforeend', '<h3>Objects in the file</h3>');
      entries.forEach(entry => {
        const box = document.createElement('div'); box.className = 'bi-entry';
        const many = entry.tree.children.length >= 1;
        box.innerHTML = `<div class="bi-entry-top"><b title="${esc(entry.name)}">${esc(entry.name)}</b><div class="bi-seg" role="group" aria-label="${esc(entry.name)} is">
          <button type="button" data-c="buildings" aria-pressed="${entry.choice === 'buildings'}" ${many ? '' : 'disabled'} title="Every object inside it is a building of its own">Buildings</button>
          <button type="button" data-c="floors" aria-pressed="${entry.choice === 'floors'}" title="One building: its floors are set next">Floors</button></div></div><ul class="bi-names"></ul>`;
        const names = box.querySelector('.bi-names');
        const items = entry.choice === 'buildings' ? entry.tree.children : [entry.tree];
        items.forEach((t, i) => {
          const li = document.createElement('li'), colour = entry.choice === 'buildings' ? PALETTE[i % PALETTE.length] : PALETTE[entry.i % PALETTE.length];
          li.innerHTML = `<i style="background:${colour}"></i><span title="${esc(t.name)}">${esc(t.name)}</span><small>${t.parts.length} object${t.parts.length === 1 ? '' : 's'}</small>`;
          li.onmouseenter = () => { paint(); glowParts(t.parts); }; li.onmouseleave = paint; names.append(li);
        });
        box.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { entry.choice = b.dataset.c; renderSide(); paint(); });
        side.append(box);
      });
    } else {
      const fl = floorsEntries(), sep = entries.filter(e => e.choice === 'buildings');
      if (fl.length) {
        if (!fl.includes(entries[current])) current = fl[0].i;
        const entry = entries[current]; syncRows(entry);
        if (fl.length > 1) { const pick = document.createElement('div'); pick.className = 'bi-pick'; pick.setAttribute('role', 'group'); pick.setAttribute('aria-label', 'Building');
          fl.forEach(e => { const b = document.createElement('button'); b.type = 'button'; b.textContent = e.name; b.title = e.name; b.setAttribute('aria-pressed', String(e === entry)); b.onclick = () => { current = e.i; focusRow = -1; renderSide(); paint(); frame(e.tree.parts); }; pick.append(b); });
          side.append(pick); }
        const autoOK = entry.sources.groups.length >= 1 || entry.sources.objects.length >= 2;
        side.insertAdjacentHTML('beforeend', `<h3>${esc(entry.name)}</h3><div class="bi-tabs" role="tablist" aria-label="How the floors are found">
          <button type="button" role="tab" data-t="auto" aria-selected="${entry.tab === 'auto'}" ${autoOK ? '' : 'disabled title="The building is one object: draw the slices in Manual"'}>Auto</button>
          <button type="button" role="tab" data-t="manual" aria-selected="${entry.tab === 'manual'}">Manual</button></div><div data-panel role="tabpanel"></div>`);
        side.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { entry.tab = b.dataset.t; focusRow = -1; renderSide(); paint(); });
        const panel = side.querySelector('[data-panel]'), field = (label, key, attrs) => `<label class="bi-field"><span>${label}</span><input type="number" data-f="${key}" ${attrs}></label>`;
        if (entry.tab === 'auto') {
          const a = entry.auto, max = Math.max(entry.sources.objects.length, entry.sources.groups.length);
          panel.innerHTML = field('Floors', 'count', `min="0" max="${max}" step="1" value="${a.count}"`) + (a.count ? `<table><thead><tr><th>Floor</th><th>Type</th><th>Detected floor</th></tr></thead><tbody></tbody></table>` : '<p class="bi-note">0 floors: the building is selected as a whole, with no floors.</p>');
          const body = panel.querySelector('tbody');
          a.rows.forEach((row, k) => {
            const tr = document.createElement('tr'); tr.classList.toggle('on', k === focusRow);
            const list = row.type === 'group' ? entry.sources.groups : entry.sources.objects;
            tr.innerHTML = `<td class="bi-n">${k + 1}</td><td><select data-type aria-label="Floor ${k + 1} type"><option value="object">Object</option><option value="group" ${entry.sources.groups.length ? '' : 'disabled'}>Group</option></select></td><td><select data-src aria-label="Floor ${k + 1} detected floor">${list.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></td>`;
            const type = tr.querySelector('[data-type]'), src = tr.querySelector('[data-src]'); type.value = row.type; src.value = row.id;
            type.onchange = () => { row.type = type.value; const l = row.type === 'group' ? entry.sources.groups : entry.sources.objects, used = new Set(a.rows.map(r => r.id)); row.id = (l.find(s => !used.has(s.id)) || l[0])?.id; focusRow = k; renderSide(); paint(); };
            src.onchange = () => { row.id = src.value; focusRow = k; note(); paint(); };
            tr.onfocusin = tr.onmouseenter = () => { focusRow = k; body.querySelectorAll('tr[data-floor]').forEach(r => r.classList.toggle('on', +r.dataset.floor === k)); paint(); };
            tr.dataset.floor = k; body.append(tr);
            if (entry.units.on) autoUnitRows(entry, row, k).forEach(r => body.append(r));
          });
          if (a.count) panel.append(unitsBar(entry));
        } else {
          const m = entry.manual;
          panel.innerHTML = field('Floors', 'count', `min="0" max="200" step="1" value="${m.count}"`)
            + field('Building starts at (m)', 'start', `min="0" max="${fixed(entry.height)}" step="0.05" value="${fixed(m.start || 0)}"`)
            + field('Building ends at (m)', 'end', `min="0.5" max="${fixed(entry.height)}" step="0.05" value="${fixed(m.end ?? entry.height)}"`)
            + field('Slice height (m)', 'height', `min="0.5" max="100" step="0.05" value="${fixed(m.height)}"`)
            + `<label class="bi-check"><input type="checkbox" data-f="snap" ${m.snap !== false ? 'checked' : ''}> Snap slices to floors</label>`
            + `<label class="bi-check"><input type="checkbox" data-f="roof" ${m.roof ? 'checked' : ''}> Roof included</label>`
            + (m.roof ? field('Roof slice height (m)', 'roofHeight', `min="0.5" max="100" step="0.05" value="${fixed(m.roofHeight)}"`) : '')
            + (m.count ? `<table><thead><tr><th>Floor</th><th>Group name</th><th>Colour</th></tr></thead><tbody></tbody></table>` : '<p class="bi-note">0 floors: the building is selected as a whole, with no floors.</p>');
          const body = panel.querySelector('tbody');
          m.rows.forEach((row, k) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `<td class="bi-n">${k + 1}</td><td><input type="text" maxlength="100" data-name aria-label="Floor ${k + 1} group name"></td><td><input type="color" data-colour aria-label="Floor ${k + 1} colour in this view"></td>`;
            tr.querySelector('[data-name]').value = row.name; tr.querySelector('[data-colour]').value = row.color;
            tr.querySelector('[data-name]').oninput = e => { row.name = e.target.value; };
            tr.querySelector('[data-colour]').oninput = e => { row.color = e.target.value; drawSlices(entry); };
            body.append(tr);
            if (entry.units.on) manualUnitRows(entry, k).forEach(r => body.append(r));
          });
          if (m.count && m.roof) {
            const tr = document.createElement('tr');
            tr.innerHTML = `<td class="bi-n" title="Roof">R</td><td><input type="text" maxlength="100" data-roof-name aria-label="Roof group name"></td><td><input type="color" data-roof-colour aria-label="Roof colour in this view"></td>`;
            tr.querySelector('[data-roof-name]').value = m.roofName || 'Roof'; tr.querySelector('[data-roof-colour]').value = m.roofColor || ROOF;
            tr.querySelector('[data-roof-name]').oninput = e => { m.roofName = e.target.value; };
            tr.querySelector('[data-roof-colour]').oninput = e => { m.roofColor = e.target.value; drawSlices(entry); };
            body.append(tr);
          }
          if (m.count) panel.append(unitsBar(entry));
        }
        panel.querySelectorAll('[data-f]').forEach(input => {
          const key = input.dataset.f, t = entry.tab === 'auto' ? entry.auto : entry.manual;
          const read = () => { const v = Number(input.value); if (input.value === '' || !Number.isFinite(v)) return false; t[key] = key === 'count' ? Math.max(0, Math.min(Number(input.max) || 200, Math.round(v))) : key === 'start' || key === 'end' ? Math.max(0, Math.min(entry.height, v)) : Math.max(.5, Math.min(100, v)); return true; };
          // typing a height moves the slices at once; the rows follow when the field is left or stepped
          if (key === 'height' || key === 'roofHeight') input.oninput = () => { if (read()) { drawSlices(entry); note(); } };
          input.onchange = () => {
            if (key === 'roof' || key === 'snap') t[key] = input.checked; else if (!read()) return;
            syncRows(entry); renderSide(); paint();
            const again = $('side').querySelector(`[data-f="${key}"]`); again?.focus();
          };
        });
        panel.insertAdjacentHTML('beforeend', `<div class="bi-sep"></div><label class="bi-field"><span>Parallax map</span><select data-px aria-label="Parallax map"><option value="1">With parallax maps</option><option value="0">Without</option></select></label>`);
        const px = panel.querySelector('[data-px]'); px.value = entry.parallax ? '1' : '0'; px.onchange = () => { entry.parallax = px.value === '1'; };
      }
      if (sep.length) {
        if (fl.length) side.insertAdjacentHTML('beforeend', '<div class="bi-sep"></div>');
        side.insertAdjacentHTML('beforeend', '<h3>Buildings without floors</h3>');
        const rows = document.createElement('div'); rows.className = 'bi-rows';
        sep.forEach(entry => entry.tree.children.forEach((t, i) => {
          const key = t.node ?? t.name, row = document.createElement('div'); row.className = 'bi-row';
          row.innerHTML = `<b title="${esc(t.name)}">${esc(t.name)}</b><div style="display:flex;gap:8px"><button type="button" class="bi-btn" data-info style="height:36px;padding:0 12px">Info</button><select aria-label="Parallax map of ${esc(t.name)}"><option value="1">With parallax maps</option><option value="0">Without</option></select></div>`;
          row.querySelector('[data-info]').onclick = () => surveySeparate(entry, t);
          const s = row.querySelector('select'); s.value = entry.buildingsParallax[key] === false ? '0' : '1'; s.onchange = () => { entry.buildingsParallax[key] = s.value === '1'; };
          row.onmouseenter = () => { paint(); glowParts(t.parts); }; row.onmouseleave = paint; rows.append(row);
        }));
        side.append(rows);
      }
    }
    note();
  }
  function paint() {
    if (!root) return;
    if (step === 1) {
      const colour = {}; entries.forEach(e => { if (e.choice === 'buildings') e.tree.children.forEach((t, i) => t.parts.forEach(p => colour[p] = PALETTE[i % PALETTE.length])); else e.tree.parts.forEach(p => colour[p] = PALETTE[e.i % PALETTE.length]); });
      tint(p => colour[p] || '#94a3b8'); clearOverlay(); $('hint').textContent = 'Drag to orbit · Scroll to zoom · Point at a name to find it';
      return;
    }
    const fl = floorsEntries(), entry = entries[current];
    if (!fl.length || !entry) { const all = new Set(entries.flatMap(e => e.tree.parts)); tint(p => all.has(p) ? '#94a3b8' : null); clearOverlay(); $('hint').textContent = 'Point at a building to find it'; return; }
    const mine = new Set(entry.tree.parts);
    if (entry.tab === 'auto') {
      // the picked floors in their order of colours; the shell (not picked) stays plain
      const colour = {}; entry.auto.rows.slice(0, entry.auto.count).forEach((row, k) => sourceOf(entry, row)?.parts.forEach(p => colour[p] ??= PALETTE[k % PALETTE.length]));
      if (entry.units.on) for (const u of autoUnits(entry)) for (const p of u.parts) colour[p] = u.color;   // each unit (group or object) in its own colour
      tint(p => !mine.has(p) ? null : colour[p] || '#94a3b8'); clearOverlay();
      if (focusRow >= 0) { const s = sourceOf(entry, entry.auto.rows[focusRow] || {}); if (s) glowParts(s.parts); }
      $('hint').textContent = 'Each floor in its colour · Grey: building shell (always shown)';
    } else {
      tint(p => mine.has(p) ? '#cbd5e1' : null); drawSlices(entry);
      $('hint').textContent = 'Drag the arrows up or down to set the slice height' + (entry.manual.roof ? ' · orange: roof slice' : '');
    }
  }
  function note() {
    const p = $('note'); let text = '', bad = false;
    if (step === 1) { const n = entries.reduce((s, e) => s + (e.choice === 'buildings' ? e.tree.children.length : 1), 0); text = `${n} building${n === 1 ? '' : 's'} will be imported.`; }
    else { const err = entries.map(entryError).find(Boolean); if (err) { text = err; bad = true; } else text = 'Floors are selectable in the 3D view and the HTML export.'; }
    p.textContent = text; p.classList.toggle('bad', bad); $('next').disabled = bad;
  }

  // ---------------------------------------------------------------- result
  function unitsSpec(e) {
    if (!e.units.on) return {on: false};
    const details = u => ({status: u.status, price: u.price, area_m2: u.area_m2, room_count: u.room_count, gallery: u.gallery, pins: u.pins || [], pano_enabled: !!u.pano_enabled, pano_image: u.pano_image || '', pano_depth: u.pano_depth || '', pano_seg: u.pano_seg || '', pano_elements: Array.isArray(u.pano_elements) ? u.pano_elements : []});
    if (e.tab === 'auto') return {on: true, rows: autoUnits(e).map(u => ({floor: u.floor, part_ids: u.parts, grouped: !!u.isGroup, name: u.ref.name, color: u.ref.color, ...details(u.ref)}))};
    return {on: true, rows: e.units.manual.filter(u => u.floor <= e.manual.count).map(u => ({id: u.id, floor: u.floor, name: u.name, color: u.color, polygon: u.polygon, ...details(u)}))};
  }
  function result() {
    const buildings = [];
    for (const e of entries) {
      if (e.choice === 'buildings') { for (const t of e.tree.children) buildings.push({name: t.name, part_ids: t.parts, floors: {mode: 'none'}, parallax: e.buildingsParallax[t.node ?? t.name] !== false, info: e.childInfo[t.node ?? t.name] || null}); continue; }
      let floors;
      if (e.tab === 'auto') floors = e.auto.count ? {mode: 'auto', rows: e.auto.rows.slice(0, e.auto.count).map(r => { const s = sourceOf(e, r); return {type: r.type, label: s.name, part_ids: s.parts}; })} : {mode: 'none'};
      else floors = {mode: 'manual', count: e.manual.count, height_m: e.manual.height, roof: e.manual.roof, roof_height_m: e.manual.roofHeight, roof_name: e.manual.roofName || 'Roof', roof_color: e.manual.roofColor || ROOF, start_m: e.manual.start || 0, end_m: e.manual.end ?? e.height, rows: e.manual.rows.slice(0, e.manual.count)};
      buildings.push({name: e.name, part_ids: e.tree.parts, floors, parallax: e.parallax, units: unitsSpec(e), info: e.info});
    }
    return {buildings};
  }
  let finish; const done = new Promise(r => finish = r);
  const cleanup = value => {
    if (closed) return; closed = true; renderer.setAnimationLoop(null); observer.disconnect(); controls.dispose(); clearOverlay();
    root?.traverse(n => { n.geometry?.dispose(); [].concat(n.material || []).forEach(m => { Object.values(m).forEach(v => v?.isTexture && v.dispose()); m.dispose(); }); });
    renderer.dispose(); renderer.forceContextLoss(); dialog.close(); dialog.remove(); style.remove(); finish(value);
  };
  $('close').onclick = () => cleanup(null); dialog.addEventListener('cancel', e => { e.preventDefault(); cleanup(null); });
  $('back').onclick = () => { step = 1; renderSide(); paint(); frame(entries.flatMap(e => e.tree.parts)); };
  $('next').onclick = () => {
    if (step === 1) { step = 2; const fl = floorsEntries(); if (fl.length) current = fl[0].i; renderSide(); paint(); frame(fl.length ? entries[current].tree.parts : entries.flatMap(e => e.tree.parts)); return; }
    if (entries.some(entryError)) return;
    if (reopen) { const b = result().buildings[0]; cleanup({floors: b.floors, units: b.units, parallax: b.parallax, info: b.info}); return; }
    cleanup(result());
  };
  dialog.querySelector('#buildingImportTitle').textContent = reopen ? 'Floors & units · ' + staged.name : 'Import buildings · ' + staged.filename;
  if (reopen) { dialog.querySelector('.bi-steps').hidden = true; $('close').setAttribute('aria-label', 'Close without saving'); }
  $('next').disabled = true; $('note').textContent = 'Loading the model…';
  new GLTFLoader().loadAsync(staged.model_url).then(gltf => {
    if (closed) return; root = gltf.scene; scene.add(root);
    root.traverse(n => {
      if (!n.isMesh) return; n.material = [].concat(n.material).map(m => { const c = m.clone(); c.side = THREE.DoubleSide; return c; }); if (n.material.length === 1) n.material = n.material[0];
      let p = n; while (p && !/^part_\d+$/.test(p.name)) p = p.parent; if (!p) return;
      (meshesOf.get(p.name) || meshesOf.set(p.name, []).get(p.name)).push(n);
    });
    resize(); renderSide(); paint(); frame(reopen ? entries[0].tree.parts : entries.flatMap(e => e.tree.parts));
  }).catch(e => { if (!closed) { $('note').textContent = 'The preview could not load: ' + e.message; $('note').classList.add('bad'); } });
  renderSide();
  return done;
}

// The floors window again for a building already imported (Scene layers, UI Toolkit, unit editor):
// its saved floors, units and parallax choice; Save writes them back. Returns the object, or null.
export async function openBuildingFloors(objectId) {
  const response = await fetch('/api/objects/' + encodeURIComponent(objectId) + '/floors-setup'), setup = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(setup.detail || 'This building cannot be opened.');
  const chosen = await reviewBuildingImport(setup, {reopen: setup});
  if (!chosen) return null;
  const saved = await fetch('/api/objects/' + encodeURIComponent(objectId) + '/floors-setup', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(chosen)});
  const out = await saved.json().catch(() => ({}));
  if (!saved.ok) throw new Error(out.detail || 'The floors could not be saved.');
  return out;
}
