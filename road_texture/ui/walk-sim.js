// Walk simulation in the 3D tab, as Unreal's Play: every scene has a start point (a figure with an
// arrow on the ground, drawn over the view, never in captures or exports), moved and turned with its
// own gizmo (never under height 0) and saved on the scene (walk_start, POST /walk-start). Play walks
// from there at eye height: W A S D (or the arrows) walk, the mouse looks (pointer lock; a drag when
// the browser does not lock), Shift runs, the steps bob the camera. The walker keeps to the ground
// (steps up to 45 cm, falls further, never under 0), walls stop it, and the scene's interior
// (interior-runtime.js: lights, doors, objects to carry, seats) works as in the HTML. Esc stops and
// the camera goes back where it was. The exported HTML runs the same walk (o.viewer: no figure, no
// Play pill, nothing saved; started from the Client Editor's Walk section or Alt+P).
import { checkColliderWall, resolveNodeCollider } from './collider-utils.js';
import { decodeInstances, STRIDE } from './foliage-field.js';
import { normalizeCharacterConfig, buildParametricCharacter, CharacterRuntimeController } from './character-anim-engine.js';

const EYE = 1.65, RADIUS = 0.28, STEP = 0.45, WALK = 1.6, RUN = 4.0, LOOK = 0.0022;
const MOVE = { fwd: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'] };
const GREEN = 0x34d399, GREEN_ON = 0xa7f3d0;

export function createWalkSim(THREE, o) {
  const V = THREE.Vector3;
  // ---- the start point: its own little scene, drawn after the view
  const over = new THREE.Scene(), mark = new THREE.Group();
  mark.name = '_walkStart'; mark.userData.rta_runtime = true; over.add(mark);
  over.add(new THREE.HemisphereLight(0xdbeafe, 0x334155, 1.3));
  const charSun = new THREE.DirectionalLight(0xffffff, 1.4);
  charSun.position.set(2, 4, 3);
  over.add(charSun);
  const mats = [];
  const mat = (opacity, order) => { const m = new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }); m.userData.order = order; mats.push(m); return m; };
  const flat = g => { g.rotateX(-Math.PI / 2); return g; };
  const arrow = new THREE.Shape([[-0.05, 0.4], [0.05, 0.4], [0.05, 0.74], [0.17, 0.74], [0, 1.02], [-0.17, 0.74], [-0.05, 0.74]].map(([x, y]) => new THREE.Vector2(x, y)));
  const parts = [
    new THREE.Mesh(flat(new THREE.CircleGeometry(0.34, 40)), mat(0.2, 1)),
    new THREE.Mesh(flat(new THREE.RingGeometry(0.31, 0.38, 48)), mat(0.95, 2)),
    new THREE.Mesh(flat(new THREE.ShapeGeometry(arrow)), mat(0.95, 2)),
    new THREE.Mesh(new THREE.CapsuleGeometry(0.24, EYE - 0.38, 6, 16), mat(0.16, 0)),
    new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 16).rotateX(-Math.PI / 2), mat(0.9, 3))
  ];
  parts[0].position.y = parts[1].position.y = parts[2].position.y = 0.012;
  parts[3].position.y = (EYE + 0.1) / 2;
  parts[4].position.set(0, EYE, -0.36);
  for (const p of parts) { p.renderOrder = p.material.userData.order; p.userData.rta_runtime = true; mark.add(p); }
  const picks = [parts[0], parts[3]];

  let charCfg = normalizeCharacterConfig();
  let charRig = buildParametricCharacter(THREE, charCfg);
  let charCtrl = new CharacterRuntimeController(charRig, charCfg);
  const attachCharRig = () => {
    if (charRig) {
      charRig.traverse(n => { n.geometry?.dispose?.(); n.material?.dispose?.(); });
      mark.remove(charRig);
    }
    picks.length = 2;
    charRig = buildParametricCharacter(THREE, charCfg);
    charRig.rotation.y = Math.PI; // face forward (-Z) along arrow direction
    charRig.visible = charCfg.visibleInScene !== false;
    charRig.traverse(n => { n.userData.rta_runtime = true; if (n.isMesh) picks.push(n); });
    mark.add(charRig);
    charCtrl = new CharacterRuntimeController(charRig, charCfg);
  };
  attachCharRig();
  // its gizmo: made once the view has its renderer (the 3D tab opened)
  let markTC = null;
  const tc = () => {
    if (markTC || !o.renderer()) return markTC;
    markTC = new o.TransformControls(o.camera(), o.renderer().domElement); markTC.setSize(0.9);
    const gizmo = markTC.getHelper(); gizmo.userData.rta_runtime = true; over.add(gizmo);
    markTC.addEventListener('dragging-changed', e => {
      const c = o.controls(); if (c) c.enabled = !e.value;
      if (e.value) st.dragFrom = value(); else if (st.dragFrom) { const b = st.dragFrom; st.dragFrom = null; moved(b, 'Move walk start'); }
    });
    markTC.addEventListener('objectChange', () => {
      if (mark.position.y < 0) mark.position.y = 0;                  // never under the ground level
      mark.rotation.set(0, yawOf(mark.quaternion), 0);                // turned about the vertical only
      o.invalidate();
    });
    return markTC;
  };

  const st = { key: '', start: null, selected: false, on: false, starting: false, saving: Promise.resolve(), dragFrom: null, down: null,
    keys: new Set(), base: new V(), vy: 0, phase: 0, amp: 0, held: false, rt: null, saved: null, locked: false, dragLook: null,
    near: [], nearAt: new V(Infinity, 0, 0), nearTime: 0, skip: new Set(), bar: null, play: null };
  const ray = new THREE.Raycaster();
  const yawOf = q => new THREE.Euler().setFromQuaternion(q, 'YXZ').y;
  const shown = n => { for (let c = n; c; c = c.parent) if (c.visible === false) return false; return true; };
  const runtime = n => { for (let c = n; c; c = c.parent) if (c.userData?.rta_runtime || c.userData?.rta_foliage) return true; return false; };
  const r4 = v => Math.round(v * 1e4) / 1e4;
  const value = () => ({ position: [r4(mark.position.x), r4(Math.max(0, mark.position.y)), r4(mark.position.z)], yaw_deg: r4(((THREE.MathUtils.radToDeg(mark.rotation.y) % 360) + 360) % 360) });
  const put = v => { mark.position.set(v.position[0], Math.max(0, v.position[1]), v.position[2]); mark.rotation.set(0, THREE.MathUtils.degToRad(v.yaw_deg || 0), 0); mark.updateMatrixWorld(true); o.invalidate(); };

  // a start for a scene that has none: in front of the scene (its south side), facing it
  const fallback = world => {
    const box = new THREE.Box3();
    world?.traverse(n => { if (n.isMesh && !runtime(n) && shown(n)) { n.geometry.boundingBox || n.geometry.computeBoundingBox(); if (n.geometry.boundingBox) box.union(n.geometry.boundingBox.clone().applyMatrix4(n.matrixWorld)); } });
    if (box.isEmpty()) return { position: [0, 0, 0], yaw_deg: 0 };
    const c = box.getCenter(new V());
    return { position: [c.x, Math.max(0, box.min.y), box.max.z + 3], yaw_deg: 0 };
  };
  // a new scene (or the same scene loaded again): its saved start, else the fallback
  const sync = () => {
    const doc = o.doc(), world = o.world(), key = (doc?.id || '-') + '|' + (world?.uuid || '-');
    if (key !== st.key) {
      st.key = key; deselect();
      if (doc?.character) { charCfg = normalizeCharacterConfig(doc.character); attachCharRig(); }
      if (world) put(doc?.walk_start?.position ? doc.walk_start : (st.start = fallback(world)));
    }
    mark.visible = !o.viewer && !!world && !st.on && !o.hidden();
    if (!mark.visible && st.selected) deselect();
    if (!o.viewer) playButton(!!world && !st.on && !o.hidden() && !o.floorView());
  };

  // ---- drawn over the view (view3d.js calls it after the picture and the selection outline)
  const draw = () => {
    const r = o.renderer(), c = o.camera(); if (!r || !c) return;
    sync(); if (!mark.visible || st.quiet) return;
    // never smaller than about 34 px high, so it is found from far away
    const d = c.position.distanceTo(mark.position), h = r.domElement.clientHeight || 600;
    const px = c.isPerspectiveCamera ? (EYE + 0.1) / (2 * d * Math.tan(THREE.MathUtils.degToRad(c.fov) / 2)) * h : 999;
    const s = Math.max(1, 34 / Math.max(1e-3, px)); mark.scale.setScalar(s);
    if (markTC && markTC.camera !== c) markTC.camera = c;
    for (const m of mats) m.color.setHex(st.selected ? GREEN_ON : GREEN);
    const auto = r.autoClear, rt = r.getRenderTarget();
    try { r.setRenderTarget(null); r.autoClear = false; r.clearDepth(); r.render(over, c); }
    finally { r.autoClear = auto; r.setRenderTarget(rt); }
  };

  // ---- picking, its gizmo, saving
  const hitMark = e => {
    if (!mark.visible) return false;
    const c = o.camera(), rect = o.renderer().domElement.getBoundingClientRect();
    ray.near = 0; ray.far = Infinity; ray.setFromCamera({ x: (e.clientX - rect.left) / rect.width * 2 - 1, y: -(e.clientY - rect.top) / rect.height * 2 + 1 }, c);
    mark.updateMatrixWorld(true);
    return ray.intersectObjects(picks, false).length > 0;
  };
  const syncGizmo = () => {
    const t = tc(); if (!t) return;
    if (!st.selected) { t.detach(); return; }
    t.camera = o.camera();
    const turn = o.transformMode() === 'rotate';
    t.setMode(turn ? 'rotate' : 'translate'); t.setSpace(turn ? 'local' : 'world');
    t.showX = !turn; t.showZ = !turn; t.showY = true;
    t.attach(mark); o.invalidate();
  };
  function select() {
    if (st.selected) return;
    o.clearSelection(); st.selected = true; syncGizmo(); o.onSelect?.(mark);
    o.note('Walk start selected: drag its arrows to move it (it never goes under the ground level 0); Rotate (2) turns it. Play: Alt+P or right-click → Play walk simulation.');
  }
  function deselect() { if (!st.selected) return; st.selected = false; markTC?.detach(); o.invalidate(); }
  const same = (a, b) => !!a && !!b && a.yaw_deg === b.yaw_deg && a.position.every((v, i) => v === b.position[i]);
  const save = () => {
    const v = value(), doc = o.doc();
    if (!doc?.id) { st.start = v; return Promise.resolve(true); }
    st.saving = st.saving.then(async () => {
      if (o.doc() !== doc || same(doc.walk_start, v)) return true;
      try {
        const res = await fetch('/api/imported-scenes/' + encodeURIComponent(doc.id) + '/walk-start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: doc.revision, walk_start: v }) });
        const out = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(out.detail || 'the server refused it');
        doc.revision = out.revision; doc.walk_start = out.walk_start; return true;
      } catch (e) { o.note('The walk start was not saved: ' + e.message, true); return false; }
    });
    return st.saving;
  };
  // one undo step per move (Ctrl+Z puts it back where it was and saves that)
  const moved = (before, label) => {
    const after = value(); if (same(before, after)) return;
    save();
    window.__rtaUndo?.push?.(() => { put(before); save(); }, { tag: 'walk-start', label });
  };
  // a click on the figure selects it (before the view's own picking and orbiting); a click elsewhere lets it go
  addEventListener('pointerdown', e => {
    const r = o.renderer(); if (o.viewer || !r || e.target !== r.domElement || e.button !== 0 || st.on) return;
    if (markTC?.dragging || (markTC && markTC.axis !== null) || o.otherGizmo()) return;
    if (hitMark(e)) { e.stopPropagation(); e.preventDefault(); select(); return; }
    if (st.selected) st.down = [e.clientX, e.clientY];
  }, true);
  addEventListener('pointerup', e => {
    const d = st.down; st.down = null;
    if (d && Math.hypot(e.clientX - d[0], e.clientY - d[1]) <= 5 && !markTC?.dragging) deselect();
  }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && st.selected && !st.on && !e.target?.closest?.('input,textarea,select,dialog')) deselect(); });

  // the right-click menu (viewport-context-menu.js): a start where the menu was opened, or play
  const pointAt = (x, y) => {
    const r = o.renderer(), c = o.camera(); if (!r || !c) return null;
    const rect = r.domElement.getBoundingClientRect();
    ray.near = 0; ray.far = Infinity; ray.setFromCamera({ x: (x - rect.left) / rect.width * 2 - 1, y: -(y - rect.top) / rect.height * 2 + 1 }, c);
    const hit = ray.intersectObjects(o.colliders(), true).find(h => h.object.isMesh && shown(h.object) && !runtime(h.object));
    if (hit) return hit.point.clone();
    const ground = ray.ray.intersectPlane(new THREE.Plane(new V(0, 1, 0), 0), new V());
    return ground && ground.distanceTo(c.position) < 5000 ? ground : null;
  };
  const placeAt = (x, y) => {
    const p = pointAt(x, y); if (!p) { o.note('Point at the ground or a floor to put the walk start there.', true); return false; }
    const before = value();
    mark.position.set(p.x, Math.max(0, p.y), p.z);
    mark.rotation.set(0, yawOf(o.camera().quaternion), 0);           // facing the way the view looks
    mark.updateMatrixWorld(true); sync(); select(); moved(before, 'Place walk start');
    return true;
  };
  const menuItems = (x, y) => {
    if (!o.world() || o.hidden() || st.on) return [];
    return [
      { icon: '🚶', label: 'Add walk simulation here', meta: 'Start point', disabled: !!o.floorView(), action: () => placeAt(x, y) },
      { icon: '▶', label: 'Play walk simulation', meta: 'Alt+P', disabled: !!o.floorView(), action: () => start() },
      { icon: '🧬', label: 'Character & Animation Editor…', meta: 'Rig & Curves', disabled: !!o.floorView(), action: () => { placeAt(x, y); window.rtaSceneAPI?.openCharacterStudio?.('character'); } }
    ];
  };

  // ---- the Play button over the view, and the bar while playing
  const css = () => {
    if (document.getElementById('rtaWalkSimStyle')) return;
    const s = document.createElement('style'); s.id = 'rtaWalkSimStyle';
    s.textContent = `.rta-walksim-play{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);z-index:21;display:inline-flex;align-items:center;gap:7px;height:32px;padding:0 14px 0 11px;border-radius:999px;border:1px solid var(--line);background:rgba(17,26,46,.88);color:var(--ink);box-shadow:var(--shadow);font:600 12.5px/1 "IBM Plex Sans",system-ui,sans-serif;cursor:pointer}
.rta-walksim-play:hover{border-color:#34d399}.rta-walksim-play:focus-visible{outline:2px solid #34d399;outline-offset:2px}.rta-walksim-play svg{color:#34d399}.rta-walksim-play[hidden],.rta-walksim-bar[hidden]{display:none}
.rta-walksim-bar{position:absolute;bottom:14px;left:50%;transform:translateX(-50%);z-index:21;display:flex;align-items:center;gap:12px;max-width:calc(100% - 28px);padding:6px 6px 6px 14px;border-radius:999px;border:1px solid rgba(52,211,153,.45);background:rgba(17,26,46,.92);color:var(--ink);box-shadow:var(--shadow);font:13px/1.4 "IBM Plex Sans",system-ui,sans-serif}
.rta-walksim-bar b{color:#34d399;font-weight:600;white-space:nowrap}.rta-walksim-bar span{color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rta-walksim-bar button{height:30px;padding:0 14px;border-radius:999px;border:1px solid var(--line);background:var(--panel-2);color:var(--ink);font:inherit;font-weight:550;cursor:pointer}.rta-walksim-bar button:hover{border-color:#34d399}`;
    document.head.append(s);
  };
  function playButton(show) {
    if (!st.play) {
      if (!show) return;
      css(); const b = st.play = document.createElement('button'); b.type = 'button'; b.className = 'rta-walksim-play'; b.id = 'walkSimPlay';
      b.title = 'Walk simulation: walk the scene from its start point as in the HTML (W A S D, mouse, Shift to run, Esc to stop). Alt+P';
      b.innerHTML = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 2.5v11l9-5.5z" fill="currentColor"/></svg>Play';
      b.onclick = () => start(); (o.host.parentElement || document.body).append(b);
    }
    if (st.play.hidden === show) st.play.hidden = !show;
  }
  const bar = text => {
    if (!st.bar) {
      css(); const b = st.bar = document.createElement('div'); b.className = 'rta-walksim-bar';
      b.innerHTML = '<b>Walk simulation</b><span></span><button type="button">Stop</button>';
      b.querySelector('button').onclick = () => stop(); (o.host.parentElement || document.body).append(b);
    }
    st.bar.hidden = text === null; if (text !== null) st.bar.querySelector('span').textContent = text;
  };
  const hint = () => bar(st.locked ? 'W A S D walk · Shift run · mouse to look · Esc to stop' : 'W A S D walk · Shift run · click the view, then the mouse looks (or drag) · Esc to stop');

  // ---- what stops the walker: the meshes near it (looked up again every second or 2 m)
  const nearby = () => {
    const now = performance.now(), p = st.base;
    if (now - st.nearTime < 1000 && st.nearAt.distanceTo(p) < 2) return st.near;
    st.nearTime = now; st.nearAt.copy(p);
    const reach = new THREE.Box3(new V(p.x - 8, p.y - 30, p.z - 8), new V(p.x + 8, p.y + 6, p.z + 8)), box = new THREE.Box3(), list = [];
    for (const root of o.colliders()) root.traverse(n => {
      if (n.userData?.rta_foliage && !n.userData.rta_runtime) { plantCopies(n, reach, list); return; }
      if (!n.isMesh || !n.geometry || runtime(n) || !shown(n)) return;
      if (n.isInstancedMesh) { n.boundingBox || n.computeBoundingBox?.(); if (n.boundingBox) box.copy(n.boundingBox).applyMatrix4(n.matrixWorld); else return; }
      else { n.geometry.boundingBox || n.geometry.computeBoundingBox(); box.copy(n.geometry.boundingBox).applyMatrix4(n.matrixWorld); }
      if (box.intersectsBox(reach)) list.push(n);
    });
    return st.near = list;
  };
  // A plant / array field is drawn instanced (its meshes are never hit by a ray): when its object's
  // collider is on, each copy near the walker gets stand-in meshes of its first level, in its place.
  const plants = new WeakMap(), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s4 = new V(), p4 = new V(), UP = new V(0, 1, 0);
  const plantCopies = (tpl, reach, list) => {
    const col = resolveNodeCollider(tpl), meta = tpl.userData.rta_foliage;
    if (!col || !col.enabled || col.isTrigger || !meta.instances || !shown(tpl)) return;
    tpl.updateWorldMatrix(true, true);
    let c = plants.get(tpl);
    const at = tpl.matrixWorld.elements.join(',');
    if (!c || c.src !== meta.instances || c.at !== at) {
      const level = tpl.children.find(ch => /^LOD0$/.test(ch.name)) || tpl.children.find(ch => /^LOD\d+$/.test(ch.name));
      const inv = tpl.matrixWorld.clone().invert(), parts = [];
      level?.traverse(n => { if (n.isMesh && n.geometry?.attributes?.position) parts.push({ geometry: n.geometry, material: n.material, rel: inv.clone().multiply(n.matrixWorld) }); });
      parts.forEach(pt => { pt.geometry.boundingBox || pt.geometry.computeBoundingBox(); });
      c = { src: meta.instances, at, inst: decodeInstances(meta.instances), parts, made: new Map() };
      plants.set(tpl, c);
    }
    if (!c.parts.length) return;
    const n = Math.floor(c.inst.length / STRIDE);
    for (let i = 0; i < n; i++) {
      const k = i * STRIDE;
      let made = c.made.get(i);
      if (!made) {
        // only copies within reach are made (a field can hold thousands)
        const r = (meta.radius || meta.height || 2) * Math.abs(c.inst[k + 4] || 1) + 1;
        p4.set(c.inst[k], c.inst[k + 1], c.inst[k + 2]).applyMatrix4(tpl.matrixWorld);
        if (p4.x < reach.min.x - r || p4.x > reach.max.x + r || p4.z < reach.min.z - r || p4.z > reach.max.z + r) continue;
        p4.set(c.inst[k], c.inst[k + 1], c.inst[k + 2]); q4.setFromAxisAngle(UP, c.inst[k + 3]); s4.setScalar(c.inst[k + 4] || 1);
        m4.multiplyMatrices(tpl.matrixWorld, m4.compose(p4, q4, s4));
        made = c.parts.map(pt => {
          const mesh = new THREE.Mesh(pt.geometry, pt.material);
          mesh.name = (meta.name || 'Plant') + ' (copy ' + (i + 1) + ')';
          mesh.matrixAutoUpdate = false; mesh.matrixWorld.multiplyMatrices(m4, pt.rel); mesh.matrix.copy(mesh.matrixWorld);
          mesh.userData.walkBox = pt.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
          return mesh;
        });
        c.made.set(i, made);
      }
      for (const mesh of made) {
        if (!mesh.userData.walkBox.intersectsBox(reach)) continue;
        mesh.userData.rta_collider = col;          // the field's collider as it is now
        list.push(mesh);
      }
    }
  };
  // the interior's own objects are left to its blocks() (it knows which one is carried)
  const skipped = n => { for (let c = n; c; c = c.parent) if (st.skip.has(c)) return true; return false; };
  const ground = (x, z, feet) => {
    const top = feet + STEP + 0.05;
    ray.set(new V(x, top, z), new V(0, -1, 0)); ray.near = 0; ray.far = top + 60;
    for (const h of ray.intersectObjects(nearby(), false)) {
      if (!shown(h.object)) continue;
      const col = resolveNodeCollider(h.object);
      if (col && (!col.enabled || col.isTrigger)) continue;
      const n = h.face ? Math.abs(h.face.normal.clone().transformDirection(h.object.matrixWorld).y) : 1;
      if (n > 0.45) return Math.max(0, h.point.y);
    }
    return 0;                                                          // nothing under: the ground level
  };
  const wall = (from, dir, len) => {
    const candidates = nearby().filter(m => shown(m) && !skipped(m));
    if (checkColliderWall(THREE, ray, from, dir, len, candidates, { radius: RADIUS })) return true;
    return !!(st.rt?.walking && st.rt.blocks(from, dir, len));
  };
  const tryStep = d => {
    const len = d.length(); if (!len) return false;
    const dir = d.clone().divideScalar(len), b = st.base;
    for (const h of [0.3, 0.75, 1.15, EYE - 0.1]) if (wall(new V(b.x, b.y + h, b.z), dir, len + RADIUS)) return false;
    const g = ground(b.x + d.x, b.z + d.z, b.y);
    if (g - b.y > STEP) return false;
    b.x += d.x; b.z += d.z; return true;
  };

  // ---- play
  let activeEyeOffset = 0;
  const down = list => list.some(k => st.keys.has(k));
  const place = () => {
    const c = o.camera(), yaw = yawOf(c.quaternion), right = new V(Math.cos(yaw), 0, -Math.sin(yaw));
    const k = st.amp, run = st.keys.has('ShiftLeft') || st.keys.has('ShiftRight');
    const baseEye = Math.max(0.6, (charCfg?.height || 1.75) - 0.1 + activeEyeOffset);
    c.position.copy(st.base).add(new V(0, baseEye + k * (run ? 0.05 : 0.028) * Math.sin(2 * st.phase), 0)).addScaledVector(right, k * (run ? 0.03 : 0.018) * Math.sin(st.phase));
    c.updateMatrixWorld();
    o.controls()?.target.copy(c.position).add(c.getWorldDirection(new V()));   // for the depth range and focus
  };
  const step = dt => {
    if (!st.on || st.paused) return;
    const c = o.camera();
    if (st.rt?.walking) { st.rt.update(dt); if (st.rt.holdsCamera) { st.held = true; o.controls()?.target.copy(c.position).add(c.getWorldDirection(new V())); return; } }
    if (st.held) { st.held = false; st.base.copy(c.position).y -= EYE; st.base.y = Math.max(0, st.base.y); st.amp = 0; }
    const yaw = yawOf(c.quaternion), fwd = new V(-Math.sin(yaw), 0, -Math.cos(yaw)), right = new V(Math.cos(yaw), 0, -Math.sin(yaw)), m = new V();
    if (down(MOVE.fwd)) m.add(fwd); if (down(MOVE.back)) m.sub(fwd); if (down(MOVE.right)) m.add(right); if (down(MOVE.left)) m.sub(right);
    const charRes = charCtrl?.update(dt, { isMoving: m.lengthSq() > 0 });
    const actType = charRes?.activeType;
    const targetEyeOff = actType?.eyeOffset || 0;
    const prevEyeOff = activeEyeOffset;
    activeEyeOffset += (targetEyeOff - activeEyeOffset) * Math.min(1, dt * 10);
    const eyeChanged = Math.abs(activeEyeOffset - prevEyeOff) > 1e-4;
    const actId = actType?.id || 'walk';
    const spd = actId === 'run'
      ? (charCfg.runSpeed || RUN)
      : actId === 'crouch'
        ? (charCfg.crouchSpeed || 0.95)
        : actId === 'slow_walk'
          ? (charCfg.slowWalkSpeed || 0.75)
          : (charCfg.walkSpeed || WALK) * (actType?.speedMul > 0 ? actType.speedMul : 1);
    const run = actId === 'run';
    let went = 0;
    if (m.lengthSq()) {
      m.normalize().multiplyScalar(spd * dt);
      const n = Math.max(1, Math.ceil(m.length() / 0.1)); m.divideScalar(n);
      for (let i = 0; i < n; i++) for (const axis of ['x', 'z']) { const d = new V(); d[axis] = m[axis]; if (d[axis] && tryStep(d)) went += Math.abs(d[axis]); }
    }
    // the feet: up a step or down one eased, a longer drop falls
    const g = ground(st.base.x, st.base.z, st.base.y), b = st.base;
    if (g >= b.y - STEP && st.vy === 0) b.y += (g - b.y) * Math.min(1, dt * 14);
    else { st.vy -= 9.81 * dt; b.y += st.vy * dt; if (b.y <= g) { b.y = g; st.vy = 0; } }
    if (b.y < 0) { b.y = 0; st.vy = 0; }
    // the steps: one up and down a step, one side to side every two (longer strides running)
    st.phase += went / (run ? 1.1 : 0.75) * Math.PI;
    st.amp += ((went > 0 ? 1 : 0) - st.amp) * Math.min(1, dt * 6);
    if (went > 0 || st.amp > 0.002 || st.vy || eyeChanged) place();
  };
  const look = (dx, dy) => {
    const c = o.camera(), e = new THREE.Euler().setFromQuaternion(c.quaternion, 'YXZ');
    e.y -= dx * LOOK; e.x = THREE.MathUtils.clamp(e.x - dy * LOOK, -1.45, 1.45); e.z = 0;
    c.quaternion.setFromEuler(e); o.controls()?.target.copy(c.position).add(c.getWorldDirection(new V())); o.invalidate();
  };
  const lock = () => {
    const el = o.renderer()?.domElement; if (!el?.requestPointerLock || document.pointerLockElement === el) return;
    try { const p = el.requestPointerLock(); p?.catch?.(() => {}); } catch (e) {}
  };
  async function start() {
    if (st.on || st.starting) return;
    const world = o.world(), c = o.camera();
    if (!world || !c) { o.note('Open a scene first: the walk simulation walks it from its start point.', true); return; }
    if (o.floorView()) { o.note('Choose "Whole building" in the floor list first, then play the walk simulation.', true); return; }
    if (!c.isPerspectiveCamera) { o.note('Switch the view back to perspective first (Numpad 5), then play the walk simulation.', true); return; }
    if (!o.viewer && o.hidden()) return;
    st.starting = true; sync();
    try {
      o.beforePlay(); deselect(); lock();
      try { await o.index?.(); } catch (e) {}                         // the scene's ray index, for quick collisions
      if (!o.world()) return;
      const ctl = o.controls();
      st.saved = { position: c.position.clone(), quaternion: c.quaternion.clone(), target: ctl?.target.clone(), near: c.near, enabled: ctl?.enabled };
      if (ctl) ctl.enabled = false;
      st.on = true; st.keys.clear(); charCtrl?.pressedKeys?.clear(); charCtrl?.toggledTypes?.clear(); activeEyeOffset = 0; st.vy = 0; st.amp = 0; st.phase = 0; st.held = false; st.nearTime = 0;
      document.body.setAttribute('data-rta-play', '');
      document.activeElement?.blur?.();
      mark.updateMatrixWorld(true);
      st.base.copy(mark.position); st.base.y = ground(st.base.x, st.base.z, Math.max(0, mark.position.y));
      c.quaternion.setFromEuler(new THREE.Euler(0, mark.rotation.y, 0, 'YXZ'));
      c.near = Math.min(c.near, 0.05); c.updateProjectionMatrix();
      place();
      // the interior of the whole scene takes part (the same as the HTML walk)
      st.rt = o.interior.start(c) || null;
      st.skip = new Set();
      if (st.rt?.walking) for (const root of o.colliders()) root.traverse(n => { if (n.userData?.road_object?.scene_role === 'interior' && n.userData.road_object.copy_id) st.skip.add(n); });
      st.locked = document.pointerLockElement === o.renderer().domElement; hint();
      o.note('Walk simulation: W A S D walk · Shift run · Ctrl crouch · Alt slow walk · Esc stop.');
      o.invalidate();
    } finally { st.starting = false; }
  }
  // paused (the HTML's material changer, o.onKey): the walker stands still, the mouse and keys are
  // left to the page and the camera to whoever paused; resume() locks the mouse again
  function pause() {
    if (!st.on || st.paused) return;
    st.paused = true; st.keys.clear(); charCtrl?.pressedKeys?.clear(); st.dragLook = null; st.amp = 0;
    if (document.pointerLockElement === o.renderer()?.domElement) { st.unlocking = true; document.exitPointerLock?.(); }
    st.locked = false; bar(null);
  }
  function resume() {
    if (!st.on || !st.paused) return;
    st.paused = false; st.keys.clear(); lock(); hint(); o.invalidate();
  }
  function stop() {
    if (!st.on) return;
    st.paused = false;
    st.on = false; st.keys.clear(); charCtrl?.pressedKeys?.clear(); charCtrl?.toggledTypes?.clear(); activeEyeOffset = 0; st.dragLook = null;
    try { o.interior.stop(); } catch (e) {}
    st.rt = null; st.skip = new Set(); st.near = [];
    document.body.removeAttribute('data-rta-play');
    if (document.pointerLockElement === o.renderer()?.domElement) { st.unlocking = true; document.exitPointerLock?.(); }
    const c = o.camera(), s = st.saved, ctl = o.controls();
    if (s && c) { c.position.copy(s.position); c.quaternion.copy(s.quaternion); c.near = s.near; c.updateProjectionMatrix(); if (ctl) { ctl.target.copy(s.target); ctl.enabled = s.enabled; ctl.update?.(); } }
    st.saved = null; bar(null); sync(); o.invalidate();
    o.note('Walk simulation stopped.');
    o.afterStop?.();
  }

  // ---- keys and mouse while playing: the walk owns them (shortcuts.js leaves keys to body[data-rta-play])
  addEventListener('keydown', e => {
    if (!st.on || st.paused || e.target?.closest?.('input,textarea,select,[contenteditable]')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); stop(); return; }
    e.stopImmediatePropagation();
    if (e.metaKey) return;
    if (st.rt?.walking && st.rt.key(e)) return;
    if (o.onKey?.(e)) { e.preventDefault(); return; }
    st.keys.add(e.code);
    charCtrl?.onKeyDown?.(e.code);
    if (Object.values(MOVE).flat().includes(e.code) || e.code === 'Space' || e.code.startsWith('Control') || e.code.startsWith('Alt')) e.preventDefault();
  }, true);
  addEventListener('keyup', e => {
    if (st.on) {
      st.keys.delete(e.code);
      charCtrl?.onKeyUp?.(e.code);
      if (e.key === 'Shift') { st.keys.delete('ShiftLeft'); st.keys.delete('ShiftRight'); charCtrl?.onKeyUp?.('ShiftLeft'); charCtrl?.onKeyUp?.('ShiftRight'); }
    }
  }, true);
  addEventListener('blur', () => { st.keys.clear(); charCtrl?.pressedKeys?.clear(); });
  document.addEventListener('mousemove', e => { if (st.on && st.locked && !st.paused) look(e.movementX || 0, e.movementY || 0); });
  addEventListener('pointerdown', e => {
    if (!st.on || st.paused || e.target !== o.renderer()?.domElement) return;
    e.stopPropagation(); e.preventDefault();
    if (e.button !== 0) return;
    if (!st.locked) { lock(); st.dragLook = { x: e.clientX, y: e.clientY }; }
  }, true);
  addEventListener('pointermove', e => { if (st.on && st.dragLook && !st.locked) { look(e.clientX - st.dragLook.x, e.clientY - st.dragLook.y); st.dragLook = { x: e.clientX, y: e.clientY }; } }, true);
  addEventListener('pointerup', () => { st.dragLook = null; }, true);
  addEventListener('wheel', e => { if (st.on && !st.paused && e.target === o.renderer()?.domElement) { e.stopImmediatePropagation(); e.preventDefault(); } }, { capture: true, passive: false });
  addEventListener('dblclick', e => { if (st.on && !st.paused && e.target === o.renderer()?.domElement) e.stopImmediatePropagation(); }, true);
  document.addEventListener('pointerlockchange', () => {
    const el = o.renderer()?.domElement, locked = document.pointerLockElement === el && !!el;
    if (locked) { st.locked = true; st.dragLook = null; if (st.on && !st.paused) hint(); return; }
    const ours = st.unlocking; st.unlocking = false; st.locked = false;
    if (!st.on || ours || st.paused) return;
    // Esc while the mouse was held by the view: the browser lets it go first; that stops the walk too,
    // unless the window lost the focus (another window came in front), then it waits for a click
    setTimeout(() => { if (st.on && !st.locked && !st.paused) { if (document.hasFocus()) stop(); else hint(); } }, 80);
  });

  return {
    draw, step, start, stop, pause, resume, syncGizmo, deselect, menuItems, placeAt,
    // a picture saved from the view (Save image) is drawn without the start point
    quiet(on) { st.quiet = !!on; },
    toggle: () => (st.on ? stop() : start()),
    setCharacterConfig(nextCfg) { charCfg = normalizeCharacterConfig(nextCfg); attachCharRig(); o.invalidate(); },
    getCharacterConfig() { return charCfg; },
    focus() { const c = o.camera(), ctl = o.controls(); if (c && ctl) { ctl.target.copy(mark.position).add(new V(0, 1.1, 0)); c.position.copy(mark.position).add(new V(2.4, 2.2, 3.2)); ctl.update?.(); o.invalidate(); } },
    get on() { return st.on; },
    get paused() { return !!st.paused; },
    get selected() { return st.selected; },
    get start_point() { return value(); },
    get dragging() { return !!markTC?.dragging; }
  };
}
