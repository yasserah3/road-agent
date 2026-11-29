// Units setup page: the building's floors as layers on the left with their units under them, the
// selected floor from above on the right (cut 20 cm under its top), the walls filled dark where a
// plan cuts them (1.2 m above the floor).
// Manual floors: Draw unit - click its corners, click the first corner again, confirm, and it is added
// under its floor with a colour of its own. Right-click a corner (or Backspace) deletes it.
// Auto floors (drawable false): the units are the file's objects, shown by their outline.
// Both: Drop pin - click inside a unit to mark where a walkthrough of it starts (right-click a pin
// to delete it). Esc stops a tool. Save and exit returns every unit with its pins; Cancel returns null.
import * as THREE from 'three';

const PLAN_SHADES = [0xb9c8de, 0xdcc39c, 0xaecba9, 0xc8b5dc, 0xdcaeae, 0xa5c6d8, 0xd6cf9f];
let lightAt = null;   // where the plan's light stands, kept while the page is open
const BASE = ['#60a5fa', '#f59e0b', '#34d399', '#f472b6', '#a78bfa', '#22d3ee', '#fb7185', '#a3e635', '#fbbf24', '#38bdf8', '#c084fc', '#4ade80'];
// a colour no other unit of the building has (the base set, then golden-angle hues)
export function nextUnitColour(used) {
  const taken = new Set([...used].map(c => String(c).toLowerCase()));
  for (const c of BASE) if (!taken.has(c)) return c;
  for (let n = 0; n < 720; n++) { const c = '#' + new THREE.Color().setHSL(((n * 137.508) % 360) / 360, .68, .6).getHexString(); if (!taken.has(c)) return c; }
  return BASE[taken.size % BASE.length];
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const segmentsCross = (a, b, c, d) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
const inside = (p, poly) => { let r = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) r = !r; } return r; };
export const pointInUnit = inside;
export const PINS_MAX = 10;
const area = poly => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
// why an outline cannot be a unit: crossing itself, too small, or overlapping another unit of the floor
export function unitOutlineProblem(points, others = []) {
  if (points.length < 3) return 'A unit needs at least three corners.';
  const n = points.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { if (Math.abs(i - j) <= 1 || (i === 0 && j === n - 1)) continue; if (segmentsCross(points[i], points[(i + 1) % n], points[j], points[(j + 1) % n])) return 'The outline crosses itself.'; }
  if (area(points) < .01) return 'The unit is too small.';
  for (const o of others) {
    const p = o.polygon, m = p.length;
    if (points.some(q => inside(q, p)) || p.some(q => inside(q, points))) return `It overlaps ${o.name}.`;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) if (segmentsCross(points[i], points[(i + 1) % n], p[j], p[(j + 1) % m])) return `It overlaps ${o.name}.`;
  }
  return '';
}

const CSS = `
#unitDrawing{box-sizing:border-box;width:100vw;height:100vh;max-width:100vw;max-height:100vh;margin:0;padding:0;border:0;display:flex;flex-direction:column;overflow:hidden;
  background:var(--app);color:var(--ink);font:13.5px/1.45 "IBM Plex Sans",Inter,system-ui,sans-serif}
#unitDrawing[open]{display:flex}#unitDrawing::backdrop{background:var(--app)}
#unitDrawing :focus-visible{outline:2px solid #818cf8;outline-offset:2px}
#unitDrawing .ud-head{display:flex;align-items:center;gap:14px;padding:16px 22px;border-bottom:1px solid var(--line);background:linear-gradient(180deg,var(--panel-2),var(--panel))}
#unitDrawing .ud-head h2{margin:0;font-size:17px;font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#unitDrawing .ud-body{flex:1;min-height:0;display:grid;grid-template-columns:340px minmax(0,1fr)}
#unitDrawing .ud-side{min-height:0;overflow:auto;padding:16px;border-right:1px solid var(--line);background:var(--panel);scrollbar-width:thin;scrollbar-color:var(--line) transparent}
#unitDrawing .ud-side h3{margin:0 0 10px;font:600 11px "IBM Plex Sans",sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--faint)}
#unitDrawing .ud-floor{margin-bottom:6px;border-radius:var(--r-md);border:1px solid transparent}
#unitDrawing .ud-floor>button{width:100%;display:flex;align-items:center;gap:10px;height:40px;padding:0 12px;border-radius:var(--r-md);border:1px solid var(--line);background:var(--field);color:var(--ink);font:600 13.5px inherit;font-family:inherit;cursor:pointer;text-align:left}
#unitDrawing .ud-floor>button:hover{border-color:#3b4a6b}
#unitDrawing .ud-floor>button[aria-current=true]{border-color:var(--sel-line);background:var(--sel-bg)}
#unitDrawing .ud-floor>button span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#unitDrawing .ud-floor>button small{font:500 11px "IBM Plex Mono",monospace;color:var(--faint)}
#unitDrawing .ud-units{list-style:none;margin:6px 0 10px;padding:0 0 0 18px;display:grid;gap:5px;border-left:1px solid var(--line);margin-left:14px}
#unitDrawing .ud-unit{display:grid;grid-template-columns:34px 1fr auto 30px;align-items:center;gap:6px}
#unitDrawing .ud-unit input[type=text]{box-sizing:border-box;width:100%;height:32px;padding:0 9px;border-radius:8px;border:1px solid var(--line);background:var(--field);color:var(--ink);font:13px inherit;font-family:inherit}
#unitDrawing .ud-unit input[type=text]:focus{outline:none;border-color:#818cf8;box-shadow:0 0 0 3px rgba(129,140,248,.25)}
#unitDrawing .ud-unit input[type=color]{width:34px;height:30px;padding:2px;border-radius:8px;border:1px solid var(--line);background:var(--field);cursor:pointer}
#unitDrawing .ud-unit button{width:30px;height:30px;display:grid;place-items:center;border-radius:8px;border:1px solid var(--line);background:none;color:var(--muted);cursor:pointer}
#unitDrawing .ud-unit button:hover{border-color:#f87171;color:#fca5a5}
#unitDrawing .ud-unit small{font:500 11px "IBM Plex Mono",monospace;color:var(--faint);white-space:nowrap}
#unitDrawing .ud-unit.fixed{grid-template-columns:34px 1fr auto}
#unitDrawing .ud-empty{margin:4px 0 8px 32px;font-size:12.5px;color:var(--faint)}
#unitDrawing .ud-view{position:relative;min-width:0;min-height:0;background:radial-gradient(120% 90% at 60% 30%,#16233d,#0b1120)}
#unitDrawing .ud-view canvas{display:block;width:100%;height:100%;touch-action:none}
#unitDrawing .ud-tools{position:absolute;top:14px;left:14px;display:flex;gap:8px;align-items:center}
#unitDrawing .ud-tool{height:38px;padding:0 14px;display:inline-flex;align-items:center;gap:8px;border-radius:var(--r-sm);border:1px solid var(--line);background:rgba(17,26,46,.92);color:var(--ink);font:550 13.5px inherit;font-family:inherit;cursor:pointer}
#unitDrawing .ud-tool:hover{border-color:var(--blue)}
#unitDrawing .ud-tool[aria-pressed=true]{border-color:var(--sel-line);background:#312e81}
#unitDrawing .ud-tool:disabled{opacity:.45;cursor:not-allowed}
#unitDrawing .ud-hint{position:absolute;left:14px;bottom:14px;margin:0;font-size:12.5px;color:var(--muted);background:rgba(11,17,32,.8);padding:7px 11px;border-radius:8px;pointer-events:none}
#unitDrawing .ud-ask{position:absolute;left:50%;top:22px;transform:translateX(-50%);display:flex;align-items:center;gap:12px;padding:12px 14px 12px 18px;border-radius:var(--r-md);border:1px solid var(--sel-line);
  background:rgba(17,26,46,.97);box-shadow:0 18px 50px -12px rgba(2,6,23,1);animation:udIn var(--t) var(--ease)}
#unitDrawing .ud-ask[hidden]{display:none}
@keyframes udIn{from{opacity:0;transform:translate(-50%,-6px)}}
#unitDrawing .ud-ask b{font-weight:600}
#unitDrawing .ud-btn{height:38px;padding:0 18px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--panel-2);color:var(--ink);font:550 13.5px inherit;font-family:inherit;cursor:pointer}
#unitDrawing .ud-btn:hover{border-color:var(--blue)}
#unitDrawing .ud-btn.main{border-color:transparent;background:var(--grad-btn);color:#fff;box-shadow:var(--glow)}
#unitDrawing .ud-foot{display:flex;align-items:center;gap:10px;padding:14px 22px;border-top:1px solid var(--line);background:var(--panel)}
#unitDrawing .ud-foot p{margin:0;flex:1;min-width:0;font-size:12.5px;color:var(--muted)}
#unitDrawing .ud-foot p.bad{color:#fca5a5}
@media (prefers-reduced-motion:reduce){#unitDrawing *{animation:none!important;transition:none!important}}
`;

const icon = d => `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export function openUnitDrawing({root, floors, units = [], title = 'Units setup', start = 0, drawable = true}) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const list = structuredClone(units);
  let current = Math.min(Math.max(0, start), floors.length - 1), drawing = false, pinning = false, points = [], hoverPoint = -1, hoverUnit = null, closed = false;
  const dialog = document.createElement('dialog'); dialog.id = 'unitDrawing'; dialog.setAttribute('aria-labelledby', 'unitDrawingTitle');
  dialog.innerHTML = `<header class="ud-head"><h2 id="unitDrawingTitle"></h2></header>
    <div class="ud-body"><nav class="ud-side" aria-label="Floors and units"><h3>Floors</h3><div data-id="layers"></div></nav>
      <section class="ud-view" data-id="view">
        <div class="ud-tools">${drawable ? `<button type="button" class="ud-tool" data-id="draw" aria-pressed="false">${icon('<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>')}Draw unit</button>
          <button type="button" class="ud-tool" data-id="undo" disabled>${icon('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>')}Delete last point</button>` : ''}
          <button type="button" class="ud-tool" data-id="pin" aria-pressed="false">${icon('<path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>')}Drop pin</button></div>
        <div class="ud-ask" data-id="ask" hidden role="alertdialog" aria-labelledby="udAskText"><b id="udAskText">Close the unit selection?</b><button type="button" class="ud-btn" data-id="no">No</button><button type="button" class="ud-btn main" data-id="yes">Yes</button></div>
        <p class="ud-hint" data-id="hint"></p></section></div>
    <footer class="ud-foot"><p data-id="note" role="status"></p><button type="button" class="ud-btn" data-id="cancel">Cancel</button><button type="button" class="ud-btn main" data-id="save">Save and exit</button></footer>`;
  document.body.append(dialog); dialog.showModal();
  const $ = id => dialog.querySelector(`[data-id="${id}"]`) || {set disabled(v) {}, setAttribute() {}, set onclick(v) {}};
  dialog.querySelector('#unitDrawingTitle').textContent = title;
  const note = (text, bad = false) => { $('note').textContent = text; $('note').classList.toggle('bad', bad); };

  // ---------------------------------------------------------------- the floor from above
  const view = $('view'), renderer = new THREE.WebGLRenderer({antialias: true, alpha: true, stencil: true}); renderer.setClearColor(0, 0); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.localClippingEnabled = true;
  view.prepend(renderer.domElement); renderer.domElement.setAttribute('aria-label', 'Floor seen from above');
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight(0xf1f5ff, 0x4b5563, 1.25));
  // the floor in soft colours: floors and slabs (flat, wide) in one, every other object in one of a
  // few shades, so walls, furniture and fittings tell apart. Only faces turned up are drawn: the
  // underside of the slab above (a ceiling, often just under the cut) would cover the whole floor.
  const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0), shade = c => new THREE.MeshStandardMaterial({color: c, roughness: .9, side: THREE.FrontSide, clippingPlanes: [clip], clipShadows: true, shadowSide: THREE.FrontSide});
  const floorMat = shade(0xe6eaf0), shades = PLAN_SHADES.map(shade);
  const model = root.clone(true); model.updateMatrixWorld(true); let k = 0; const part = new THREE.Box3(), extent = new THREE.Vector3();
  model.traverse(n => { if (!n.isMesh) return; part.setFromObject(n).getSize(extent); n.material = extent.y < .35 && extent.x * extent.z > 4 ? floorMat : shades[k++ % shades.length]; n.castShadow = n.receiveShadow = true; });
  model.renderOrder = 3; scene.add(model);
  const box = new THREE.Box3().setFromObject(model), centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  // a small light outside the floor, dragged anywhere round it: it shines towards the middle, lower
  // (longer shadows) the further it is
  const reach = Math.max(2, Math.hypot(size.x, size.z) / 2), sun = new THREE.DirectionalLight(0xfff4e0, 2.6); sun.castShadow = true; scene.add(sun, sun.target);
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0005; sun.shadow.normalBias = .04;
  Object.assign(sun.shadow.camera, {left: -reach - 2, right: reach + 2, top: reach + 2, bottom: -reach - 2, near: .1}); sun.shadow.camera.updateProjectionMatrix();
  lightAt ||= [box.min.x - reach * .15, box.min.z - reach * .15];
  const bulb = new THREE.Group(); bulb.renderOrder = 20;
  const glow = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({color: 0xfde68a, transparent: true, opacity: .35, depthTest: false})), core = new THREE.Mesh(new THREE.CircleGeometry(.55, 40), new THREE.MeshBasicMaterial({color: 0xfbbf24, depthTest: false}));
  for (const m of [glow, core]) { m.rotation.x = -Math.PI / 2; m.renderOrder = 20; bulb.add(m); } core.renderOrder = 21; scene.add(bulb);
  // outside the floor: a point inside its outline is pushed out past the nearest side
  const outside = ([x, z]) => {
    const m = reach * .08; if (x < box.min.x - m || x > box.max.x + m || z < box.min.z - m || z > box.max.z + m) return [x, z];
    const d = [x - box.min.x + m, box.max.x + m - x, z - box.min.z + m, box.max.z + m - z], i = d.indexOf(Math.min(...d));
    return [i === 0 ? box.min.x - m : i === 1 ? box.max.x + m : x, i === 2 ? box.min.z - m : i === 3 ? box.max.z + m : z];
  };
  const placeLight = () => {
    const f = floors[current], y0 = f.elevation_m; lightAt = outside(lightAt);
    sun.target.position.set(centre.x, y0, centre.z); sun.position.set(lightAt[0], y0 + reach * 2, lightAt[1]);
    sun.shadow.camera.far = sun.position.distanceTo(sun.target.position) + reach * 3 + size.y; sun.shadow.camera.updateProjectionMatrix();
    const r = Math.max(.3, span / (view.clientHeight || 600) * 11); bulb.scale.setScalar(r); bulb.position.set(lightAt[0], clip.constant + .2, lightAt[1]);
  };
  // the walls filled dark as on a plan, found at the plan's cut (1.2 m up, under slabs and ceilings):
  // the model counted into the stencil
  // (all back faces up first, then front faces down, never below 0), then a cap at the cut drawn wherever the count says "inside"
  const planCut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  const counter = side => new THREE.MeshBasicMaterial({side, clippingPlanes: [planCut], depthWrite: false, depthTest: false, colorWrite: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc,
    stencilFail: side === THREE.BackSide ? THREE.IncrementStencilOp : THREE.DecrementStencilOp, stencilZFail: side === THREE.BackSide ? THREE.IncrementStencilOp : THREE.DecrementStencilOp, stencilZPass: side === THREE.BackSide ? THREE.IncrementStencilOp : THREE.DecrementStencilOp});
  const backCount = counter(THREE.BackSide), frontCount = counter(THREE.FrontSide), counted = [];
  for (const mat of [backCount, frontCount]) { const c = root.clone(true); c.traverse(n => { if (n.isMesh) { n.material = mat; n.castShadow = n.receiveShadow = false; n.renderOrder = mat === backCount ? 1 : 1.5; } }); scene.add(c); counted.push(c); }
  const capMat = new THREE.MeshBasicMaterial({color: 0x3d4a5e, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp});
  const cap = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), capMat); cap.rotation.x = -Math.PI / 2; cap.scale.set(Math.max(size.x, 1) * 3, Math.max(size.z, 1) * 3, 1); cap.position.set(centre.x, 0, centre.z); cap.renderOrder = 2;
  cap.onAfterRender = r => r.clearStencil(); scene.add(cap);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 1e5); camera.up.set(0, 0, -1);
  const marks = new THREE.Group(); marks.renderOrder = 10; scene.add(marks);   // drawn after the building (its group draws at 3): units, outlines and pins stay on top
  let span = Math.max(size.x, size.z) * 1.15 + 2, pan = new THREE.Vector2(centre.x, centre.z);
  const resize = () => { const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return; renderer.setSize(w, h); const a = w / h; camera.left = -span * a / 2; camera.right = span * a / 2; camera.top = span / 2; camera.bottom = -span / 2; camera.updateProjectionMatrix(); };
  const place = () => { const f = floors[current]; camera.position.set(pan.x, f.elevation_m + Math.max(50, size.y * 3), pan.y); camera.lookAt(pan.x, f.elevation_m, pan.y); resize(); };
  const observer = new ResizeObserver(resize); observer.observe(view);
  renderer.setAnimationLoop(() => renderer.render(scene, camera));
  const disposeMarks = () => { for (const o of [...marks.children]) { o.geometry?.dispose(); o.material?.dispose(); marks.remove(o); } };
  const flat = (pts, y) => pts.map(p => new THREE.Vector3(p[0], y, p[1]));
  function drawMarks(pointer = null) {
    disposeMarks(); const f = floors[current], y = f.elevation_m + .05, px = span / (view.clientHeight || 600);
    for (const u of list.filter(u => u.floor === f.number && u.polygon?.length >= 3)) {
      const colour = new THREE.Color(u.color), shape = new THREE.Shape(u.polygon.map(p => new THREE.Vector2(p[0], p[1]))), g = new THREE.ShapeGeometry(shape); g.rotateX(Math.PI / 2); g.translate(0, y, 0);
      const fill = new THREE.Mesh(g, new THREE.MeshBasicMaterial({color: colour, transparent: true, opacity: u === hoverUnit ? .6 : .38, depthTest: false, side: THREE.DoubleSide})); fill.renderOrder = 10; marks.add(fill);
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(flat(u.polygon, y + .01)), new THREE.LineBasicMaterial({color: colour, depthTest: false})); line.renderOrder = 11; marks.add(line);
    }
    for (const u of list.filter(u => u.floor === f.number)) for (const q of u.pins || []) {
      const r = Math.max(.25, px * 9), ring = new THREE.Mesh(new THREE.CircleGeometry(r * 1.3, 32), new THREE.MeshBasicMaterial({color: 0xffffff, depthTest: false}));
      ring.rotation.x = -Math.PI / 2; ring.position.set(q[0], y + .04, q[1]); ring.renderOrder = 14; marks.add(ring);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshBasicMaterial({color: new THREE.Color(u.color), depthTest: false}));
      dot.rotation.x = -Math.PI / 2; dot.position.set(q[0], y + .05, q[1]); dot.renderOrder = 15; marks.add(dot);
    }
    if (drawing && points.length) {
      const path = pointer && hoverPoint < 0 ? [...points, pointer] : points;
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(flat(path, y + .02)), new THREE.LineBasicMaterial({color: 0xfde68a, depthTest: false})); line.renderOrder = 12; marks.add(line);
      points.forEach((p, i) => {
        const r = px * (i === hoverPoint ? 9 : i === 0 ? 7 : 5.5), dot = new THREE.Mesh(new THREE.CircleGeometry(r, 24), new THREE.MeshBasicMaterial({color: i === 0 ? 0xfbbf24 : 0xffffff, depthTest: false}));
        dot.rotation.x = -Math.PI / 2; dot.position.set(p[0], y + .03, p[1]); dot.renderOrder = 13; marks.add(dot);
      });
    }
  }
  function showFloor() {
    const f = floors[current]; clip.constant = f.elevation_m + f.height_m - .2;   // cut 20 cm under the floor's top
    cap.position.y = clip.constant; placeLight(); planCut.constant = f.elevation_m + Math.min(1.2, Math.max(.05, f.height_m - .2));
    place(); drawMarks(); layers();
    $('hint').textContent = drawing ? 'Click to add corners · click the first corner to close · right-click a corner to delete it · Esc stops'
      : pinning ? 'Click inside a unit to drop a pin where its walkthrough starts · right-click a pin to delete it · Esc stops'
      : (drawable ? 'Draw unit, then click its corners on the floor · ' : '') + 'Drop pin, then click inside a unit · Drag the light to move the shadows · Scroll to zoom · Shift or middle drag to pan';
  }

  // ---------------------------------------------------------------- the floors and their units
  function layers() {
    const host = $('layers'); host.replaceChildren();
    floors.forEach((f, i) => {
      const own = list.filter(u => u.floor === f.number), wrap = document.createElement('div'); wrap.className = 'ud-floor';
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-current', String(i === current));
      b.innerHTML = `<span>${esc(f.name)}</span><small>${own.length} unit${own.length === 1 ? '' : 's'}</small>`;
      b.onclick = () => { if (drawing && points.length) { note('Finish or stop the unit you are drawing first.', true); return; } current = i; stopDrawing(); showFloor(); };
      wrap.append(b);
      if (own.length) {
        const ul = document.createElement('ul'); ul.className = 'ud-units';
        for (const u of own) {
          const li = document.createElement('li'); li.className = 'ud-unit' + (drawable ? '' : ' fixed'); const pins = (u.pins || []).length;
          li.innerHTML = `<input type="color" aria-label="Colour of ${esc(u.name)}"><input type="text" maxlength="100" aria-label="Name of unit"><small title="Walkthrough start pins">${pins} pin${pins === 1 ? '' : 's'}</small>${drawable ? `<button type="button" aria-label="Delete ${esc(u.name)}" title="Delete unit">${icon('<path d="M6 6l12 12M18 6 6 18"/>')}</button>` : ''}`;
          const [colour, name] = li.querySelectorAll('input'); colour.value = u.color; name.value = u.name;
          colour.oninput = () => { u.color = colour.value; drawMarks(); }; name.oninput = () => { u.name = name.value; };
          name.onblur = () => { if (!u.name.trim()) { u.name = defaultName(f.number); name.value = u.name; } };
          if (drawable) li.querySelector('button').onclick = () => { list.splice(list.indexOf(u), 1); hoverUnit = null; layers(); drawMarks(); note(`${u.name} deleted.`); };
          li.onmouseenter = () => { if (i === current) { hoverUnit = u; drawMarks(); } }; li.onmouseleave = () => { hoverUnit = null; drawMarks(); };
          ul.append(li);
        }
        wrap.append(ul);
      } else if (i === current) { const p = document.createElement('p'); p.className = 'ud-empty'; p.textContent = drawable ? 'No units yet: Draw unit.' : 'No units on this floor.'; wrap.append(p); }
      host.append(wrap);
    });
  }
  const defaultName = number => { const own = list.filter(u => u.floor === number).map(u => u.name); for (let n = 1; ; n++) { const name = `Unit ${number}${String(n).padStart(2, '0')}`; if (!own.includes(name)) return name; } };

  // ---------------------------------------------------------------- drawing
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const floorPoint = e => { const r = renderer.domElement.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, camera); const p = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -floors[current].elevation_m), new THREE.Vector3()); return p && [Math.round(p.x * 1000) / 1000, Math.round(p.z * 1000) / 1000]; };
  const near = q => { const px = span / (view.clientHeight || 600) * 11; return points.findIndex(p => Math.hypot(p[0] - q[0], p[1] - q[1]) < px); };
  function startDrawing() { stopPinning(); drawing = true; points = []; $('draw').setAttribute('aria-pressed', 'true'); $('undo').disabled = true; showFloor(); note(`Drawing a unit on ${floors[current].name}.`); }
  function stopDrawing() { drawing = false; points = []; hoverPoint = -1; $('ask').hidden = true; $('draw').setAttribute('aria-pressed', 'false'); $('undo').disabled = true; drawMarks(); }
  function askClose() {
    const problem = unitOutlineProblem(points, list.filter(u => u.floor === floors[current].number));
    if (problem) { note(problem + ' Move or delete corners.', true); return; }
    $('ask').hidden = false; $('yes').focus();
  }
  $('yes').onclick = () => {
    const f = floors[current], unit = {id: 'unit_' + crypto.randomUUID().replaceAll('-', '').slice(0, 12), floor: f.number, name: defaultName(f.number), color: nextUnitColour(list.map(u => u.color)), polygon: points.map(p => [...p])};
    list.push(unit); stopDrawing(); layers(); note(`${unit.name} added to ${f.name}.`);
    dialog.querySelectorAll('.ud-unit input[type=text]').forEach(n => { if (n.value === unit.name) n.focus(); });
  };
  $('no').onclick = () => { $('ask').hidden = true; note('Keep drawing: add, move away from or delete corners.'); };
  $('draw').onclick = () => drawing ? stopDrawing() : startDrawing();
  // ---------------------------------------------------------------- walkthrough pins
  function startPinning() { if (drawing) stopDrawing(); pinning = true; $('pin').setAttribute('aria-pressed', 'true'); showFloor(); note(`Click inside a unit on ${floors[current].name} to drop a pin.`); }
  function stopPinning() { if (!pinning) return; pinning = false; $('pin').setAttribute('aria-pressed', 'false'); renderer.domElement.style.cursor = ''; showFloor(); }
  $('pin').onclick = () => pinning ? stopPinning() : startPinning();
  const nearPin = q => { const px = span / (view.clientHeight || 600) * 12, f = floors[current]; for (const u of list) if (u.floor === f.number) { const k = (u.pins || []).findIndex(p => Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.max(.3, px)); if (k >= 0) return {u, k}; } return null; };
  function dropPin(p) {
    const u = list.find(u => u.floor === floors[current].number && u.polygon?.length >= 3 && inside(p, u.polygon));
    if (!u) { note('Drop the pin inside a unit.', true); return; }
    u.pins ||= []; if (u.pins.length >= PINS_MAX) { note(`A unit has at most ${PINS_MAX} pins.`, true); return; }
    u.pins.push(p); layers(); drawMarks(); note(`Pin ${u.pins.length} dropped in ${u.name}: a walkthrough of it starts here.`);
  }
  $('undo').onclick = () => { points.pop(); $('undo').disabled = !points.length; drawMarks(); };
  let press = null, panStart = null, dragLight = false;
  const onLight = e => { const p = floorPoint(e); return p && Math.hypot(p[0] - lightAt[0], p[1] - lightAt[1]) < bulb.scale.x * 1.3; };
  renderer.domElement.addEventListener('pointerdown', e => {
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) { panStart = {x: e.clientX, y: e.clientY, pan: pan.clone()}; renderer.domElement.setPointerCapture(e.pointerId); e.preventDefault(); return; }
    if (e.button === 0 && onLight(e)) { dragLight = true; renderer.domElement.setPointerCapture(e.pointerId); renderer.domElement.style.cursor = 'grabbing'; e.preventDefault(); return; }
    if (e.button === 0) press = [e.clientX, e.clientY];
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if (dragLight) { const p = floorPoint(e); if (p) { lightAt = p; placeLight(); } return; }
    if (!drawing && !pinning) renderer.domElement.style.cursor = onLight(e) ? 'grab' : '';
    if (panStart) { const k = span / (view.clientHeight || 600); pan.set(panStart.pan.x - (e.clientX - panStart.x) * k, panStart.pan.y - (e.clientY - panStart.y) * k); place(); drawMarks(); return; }
    if (pinning) { const p = floorPoint(e); renderer.domElement.style.cursor = p && (nearPin(p) || list.some(u => u.floor === floors[current].number && u.polygon?.length >= 3 && inside(p, u.polygon))) ? 'copy' : 'not-allowed'; return; }
    if (!drawing) return;
    const p = floorPoint(e); if (!p) return; hoverPoint = near(p); renderer.domElement.style.cursor = hoverPoint === 0 && points.length >= 3 ? 'pointer' : 'crosshair'; drawMarks(p);
  });
  renderer.domElement.addEventListener('pointerup', e => {
    if (dragLight) { dragLight = false; renderer.domElement.style.cursor = 'grab'; note('Light moved.'); return; }
    if (panStart) { panStart = null; return; }
    if (!press || e.button !== 0 || Math.hypot(e.clientX - press[0], e.clientY - press[1]) > 5) { press = null; return; } press = null;
    if (pinning) { const p = floorPoint(e); if (p && !nearPin(p)) dropPin(p); return; }
    if (!drawing || !$('ask').hidden) return;
    const p = floorPoint(e); if (!p) return; const i = near(p);
    if (i === 0 && points.length >= 3) { askClose(); return; }
    if (i >= 0) return;
    if (points.length >= 128) { note('A unit has at most 128 corners.', true); return; }
    points.push(p); $('undo').disabled = false; note(`${points.length} corner${points.length === 1 ? '' : 's'}.`); drawMarks(p);
  });
  renderer.domElement.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (!drawing) { const p = floorPoint(e), hit = p && nearPin(p); if (hit) { hit.u.pins.splice(hit.k, 1); layers(); drawMarks(); note(`Pin deleted from ${hit.u.name}.`); } return; }
    const p = floorPoint(e), i = p ? near(p) : -1;
    if (i >= 0) { points.splice(i, 1); hoverPoint = -1; $('undo').disabled = !points.length; drawMarks(); note('Corner deleted.'); }
  });
  renderer.domElement.addEventListener('wheel', e => { e.preventDefault(); span = Math.min(Math.max(size.x, size.z) * 6 + 20, Math.max(1, span * Math.exp(e.deltaY * .0012))); resize(); placeLight(); drawMarks(); }, {passive: false});
  dialog.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'Escape') { e.preventDefault(); if (!$('ask').hidden) $('ask').hidden = true; else if (drawing) stopDrawing(); else if (pinning) stopPinning(); }
    if (e.key === 'Backspace' && drawing && points.length) { e.preventDefault(); points.pop(); $('undo').disabled = !points.length; drawMarks(); }
  });

  // ---------------------------------------------------------------- the end
  let finish; const done = new Promise(r => finish = r);
  const cleanup = value => {
    if (closed) return; closed = true; renderer.setAnimationLoop(null); observer.disconnect(); disposeMarks(); floorMat.dispose(); shades.forEach(m => m.dispose()); for (const m of [glow, core]) { m.geometry.dispose(); m.material.dispose(); } sun.shadow.map?.dispose(); backCount.dispose(); frontCount.dispose(); capMat.dispose(); cap.geometry.dispose();
    renderer.dispose(); renderer.forceContextLoss(); dialog.close(); dialog.remove(); style.remove(); finish(value);
  };
  dialog.addEventListener('cancel', e => { e.preventDefault(); if (drawing) { stopDrawing(); return; } if (pinning) { stopPinning(); return; } cleanup(null); });
  $('cancel').onclick = () => cleanup(null);
  $('save').onclick = () => { if (drawing && points.length) { note('Close or stop the unit you are drawing first.', true); return; } list.forEach(u => { if (!String(u.name).trim()) u.name = defaultName(u.floor); }); cleanup(list); };
  showFloor(); note(list.length ? `${list.length} unit${list.length === 1 ? '' : 's'} in this building. Drop pin marks where a unit's walkthrough starts.` : drawable ? 'Pick a floor on the left, then Draw unit.' : 'No units: units are the objects inside the floor groups.');
  return done;
}
