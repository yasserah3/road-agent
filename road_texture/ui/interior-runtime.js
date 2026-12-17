// What an imported interior does while walking inside a unit: lights switched on and off (a key while
// looking at them, or at a wall switch), doors and cupboards that turn about their hinge, objects
// picked up and placed on a free surface, chairs, sofas and beds to sit on or lie back on.
// Shared by the exported HTML walk (web-floors.js) and the 3D tab walk (view3d.js), embedded in the
// HTML like the other viewer modules: no imports, THREE comes from the page.
//
// The setup (saved with the scene, app/interior.py) names objects by their scene layer ids (the
// copy_id in userData.road_object). Everything the walk changes (lamp materials, lights, door and
// object places) is put back when the walk ends.

export const KINDS = ['lights', 'doors', 'movables', 'seats'];
export const DEFAULT_KEYS = { lights: 'KeyF', doors: 'KeyE', movables: 'KeyG', seats: 'KeyE', seat_left: 'KeyA', seat_right: 'KeyD', stand: 'Space' };

// "KeyE" → "E", "Digit1" → "1", "Space" → "Space"
export function keyLabel(code) {
  const c = String(code || '');
  if (/^Key[A-Z]$/.test(c)) return c.slice(3);
  if (/^(Digit|Numpad)\d$/.test(c)) return c.slice(-1);
  return { Space: 'Space', Enter: 'Enter', Tab: 'Tab', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\' }[c] || c;
}

// A new entry of a kind, with the same defaults the server fills in
export function newEntry(kind, index, keys = DEFAULT_KEYS) {
  const base = { id: kind + '_' + Date.now().toString(36) + index, objects: [], key: keys[kind] || DEFAULT_KEYS[kind], distance: 2.5, enabled: true };
  if (kind === 'lights') return { ...base, name: 'Lights ' + (index + 1), on: false, control: 'key', source: 'each', colour: '#ffd9a8', intensity: 40, range: 8, glow: 2, shadows: false, switch: { position: null, normal: [0, 0, 1], colour: '#f4f4f2', roughness: 0.45, chamfer: 0.006 } };
  if (kind === 'doors') return { ...base, name: 'Door ' + (index + 1), open: false, hinge: 'pivot', axis: 'y', angle: 90, seconds: 0.8 };
  if (kind === 'movables') return { ...base, name: 'Movable ' + (index + 1), hold: 1.1, reach: 3, slope: 20 };
  return { ...base, name: 'Seat ' + (index + 1), type: 'chair', spots: 1, front: 'auto', eye: 0.72, seconds: 1.2, left_key: keys.seat_left || 'KeyA', right_key: keys.seat_right || 'KeyD', stand_key: keys.stand || 'Space' };
}

// The scene objects of each layer id: the node tagged with that copy id
export function nodesById(root) {
  const out = new Map();
  root?.traverse?.(n => { const id = n.userData?.road_object?.copy_id; if (id && !out.has(id)) out.set(id, n); });
  return out;
}

// An interior object: a layer by its copy id, or an object inside a layer by the layer id and the
// names of the nodes down to it ("<copy id>/<name>/<name>"; nodes without a name are passed through).
export function nodeOf(map, ref) {
  const s = String(ref ?? ''), at = s.indexOf('/');
  if (at < 0) return map.get(s) || null;
  let node = map.get(s.slice(0, at));
  for (const name of s.slice(at + 1).split('/')) {
    if (!node) return null;
    let hit = null; node.traverse(c => { if (!hit && c !== node && c.name === name) hit = c; });
    node = hit;
  }
  return node;
}

const meshesOf = nodes => { const out = []; for (const n of nodes) n.traverse(m => { if (m.isMesh && m.visible !== false) out.push(m); }); return out; };
function boxOf(THREE, nodes) {
  const box = new THREE.Box3();
  for (const n of nodes) { n.updateWorldMatrix(true, true); box.expandByObject(n); }
  return box;
}

// A wall light switch: a plate with rounded (chamfered) edges and a rocker, 8.6 cm square, facing +Z.
export function switchModel(THREE, s = {}) {
  const w = 0.086, depth = 0.009, r = Math.min(0.02, Math.max(0, Number(s.chamfer) || 0));
  const shape = new THREE.Shape(), h = w / 2 - r;
  shape.moveTo(-h, -w / 2); shape.lineTo(h, -w / 2); shape.quadraticCurveTo(w / 2, -w / 2, w / 2, -h); shape.lineTo(w / 2, h); shape.quadraticCurveTo(w / 2, w / 2, h, w / 2);
  shape.lineTo(-h, w / 2); shape.quadraticCurveTo(-w / 2, w / 2, -w / 2, h); shape.lineTo(-w / 2, -h); shape.quadraticCurveTo(-w / 2, -w / 2, -h, -w / 2);
  const bevel = Math.min(r, depth * 0.45);
  const plateGeo = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel, bevelEnabled: bevel > 0.0004, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 3, curveSegments: 6 });
  const mat = new THREE.MeshStandardMaterial({ color: s.colour || '#f4f4f2', roughness: Number.isFinite(+s.roughness) ? +s.roughness : 0.45, metalness: 0 });
  const plate = new THREE.Mesh(plateGeo, mat);
  const rockerGeo = new THREE.BoxGeometry(0.034, 0.05, 0.008, 1, 1, 1);
  const rocker = new THREE.Mesh(rockerGeo, mat);
  rocker.position.set(0, 0, depth + 0.003);
  const group = new THREE.Group(); group.name = 'Light switch'; group.add(plate, rocker);
  group.userData.rocker = rocker; group.userData.interiorSwitch = true;
  return group;
}

// Places a switch at a point on a wall, facing out along the wall's normal
export function placeSwitch(THREE, model, position, normal, metre = 1) {
  const n = (normal?.isVector3 ? normal.clone() : new THREE.Vector3().fromArray(normal || [0, 0, 1])); n.y = 0; if (n.lengthSq() < 1e-6) n.set(0, 0, 1); n.normalize();
  (position?.isVector3 ? model.position.copy(position) : model.position.fromArray(position)).addScaledVector(n, 0.001 * metre);
  model.scale.setScalar(metre);
  model.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
  model.updateMatrixWorld(true);
  return model;
}

// Where a seat is sat on: its front (the side away from the back rest or head board, which is the
// higher half), and for each spot the point on the cushion, the seated eye and the way it faces.
export function seatLayout(THREE, nodes, entry, metre = 1, towards = null) {
  const box = boxOf(THREE, nodes); if (box.isEmpty()) return null;
  const meshes = meshesOf(nodes), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  let axis = 'z', sign = 1;
  if (/^[+-][xz]$/.test(entry.front || '')) { axis = entry.front[1]; sign = entry.front[0] === '+' ? 1 : -1; }
  else {
    // the higher half along each floor axis (vertices in world space, at most ~60k looked at)
    const top = { x: [-Infinity, -Infinity], z: [-Infinity, -Infinity] }, v = new THREE.Vector3();
    for (const m of meshes) {
      const p = m.geometry?.attributes?.position; if (!p) continue;
      const stride = Math.max(1, Math.floor(p.count / 20000));
      for (let i = 0; i < p.count; i += stride) {
        v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        for (const a of ['x', 'z']) { const k = v[a] < mid[a] ? 0 : 1; if (v.y > top[a][k]) top[a][k] = v.y; }
      }
    }
    const diff = a => top[a][1] - top[a][0];
    axis = Math.abs(diff('x')) > Math.abs(diff('z')) ? 'x' : 'z';
    if (Math.abs(diff(axis)) > size.y * 0.08) sign = diff(axis) > 0 ? -1 : 1;
    else if (towards) {   // nothing to tell the back by (a stool, an ottoman): the side facing the walker
      const d = towards.clone().sub(mid); axis = Math.abs(d.x) > Math.abs(d.z) ? 'x' : 'z'; sign = Math.sign(d[axis]) || 1;
    }
  }
  const side = axis === 'x' ? 'z' : 'x', depth = size[axis], width = size[side];
  const frontEdge = sign > 0 ? box.max[axis] : box.min[axis], backEdge = sign > 0 ? box.min[axis] : box.max[axis];
  const facing = new THREE.Vector3(); facing[axis] = sign;
  const bed = entry.type === 'bed', count = entry.type === 'chair' ? 1 : Math.max(1, Math.min(8, Math.round(entry.spots) || 1));
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), spots = [];
  for (let i = 0; i < count; i++) {
    const across = box.min[side] + width * (i + 0.5) / count;
    const sitAt = bed ? backEdge + sign * Math.min(0.55 * metre, depth * 0.3) : frontEdge - sign * depth * 0.42;
    const point = new THREE.Vector3(); point[axis] = sitAt; point[side] = across; point.y = box.max.y + 0.1 * metre;
    ray.set(point, down); ray.far = size.y + 0.3 * metre;
    const hit = ray.intersectObjects(meshes, false)[0];
    const seatY = hit ? hit.point.y : box.min.y + size.y * 0.45;
    const eyeAt = bed ? backEdge + sign * Math.min(0.42 * metre, depth * 0.22) : frontEdge - sign * Math.min(depth * 0.62, 0.55 * metre);
    const eye = new THREE.Vector3(); eye[axis] = eyeAt; eye[side] = across; eye.y = seatY + (Number(entry.eye) || (bed ? 0.62 : 0.72)) * metre;
    const seat = point.clone(); seat.y = seatY;
    const approach = new THREE.Vector3(); approach[axis] = frontEdge + sign * 0.45 * metre; approach[side] = across;
    spots.push({ seat, eye, approach, across });
  }
  return { box, axis, side, sign, facing, spots, bed };
}

// The point a door turns about: the object's pivot as the file set it (the origin of its own node,
// the last one down the chain of single children under the layer; with several objects in one layer
// the layer's origin), or the middle of one edge of its box ('min-x', 'max-z', ...)
export function hingePoint(THREE, nodes, hinge = 'pivot', box = null) {
  if (!nodes?.length) return null;
  if (hinge && hinge !== 'pivot') {
    const b = box || boxOf(THREE, nodes), c = b.getCenter(new THREE.Vector3()), [edge, axis] = hinge.split('-');
    if (axis in c) { c[axis] = edge === 'min' ? b.min[axis] : b.max[axis]; return c; }
  }
  let n = nodes[0];
  while (n.children.length === 1 && !n.isMesh) n = n.children[0];
  n.updateWorldMatrix(true, false);
  return n.getWorldPosition(new THREE.Vector3());
}

// The space the setup's points are saved in: the parent of the scene's layer objects (the imported
// scene itself), so a switch put on a wall in the 3D tab is in the same place in the exported page
export function sceneFrame(root) {
  let frame = null;
  root?.traverse?.(n => { if (!frame && n.userData?.road_object?.copy_id) frame = n.parent || root; });
  return frame || root;
}
// a light's wall switch in world space: { position, normal } (null when it has no place yet)
export function switchWorld(THREE, root, sw) {
  if (!Array.isArray(sw?.position) || sw.position.length !== 3) return null;
  const frame = sceneFrame(root); frame.updateWorldMatrix(true, false);
  const position = new THREE.Vector3().fromArray(sw.position).applyMatrix4(frame.matrixWorld);
  const normal = new THREE.Vector3().fromArray(Array.isArray(sw.normal) ? sw.normal : [0, 0, 1]).transformDirection(frame.matrixWorld);
  return { position, normal };
}
// and back: a world point and wall normal as saved in the setup
export function switchLocal(THREE, root, position, normal) {
  const frame = sceneFrame(root); frame.updateWorldMatrix(true, false);
  const inv = frame.matrixWorld.clone().invert(), p = position.clone().applyMatrix4(inv), n = normal.clone().transformDirection(inv);
  const r = v => Math.round(v * 1e5) / 1e5;
  return { position: [r(p.x), r(p.y), r(p.z)], normal: [r(n.x), r(n.y), r(n.z)] };
}

// Floor view: interior objects standing above the cut floor are hidden (they would float over the
// cut building), and shown again with null. Cheap to call every frame: it acts only on a change.
const cuts = new WeakMap();
export function cutInterior(THREE, root, y) {
  if (!root) return;
  let c = cuts.get(root);
  const now = performance.now();
  if (c && c.y === y && (y === null || now - c.at < 2000)) return;
  if (!c) { c = { y: null, at: 0, hidden: new Set() }; cuts.set(root, c); }
  for (const n of c.hidden) n.visible = true;
  c.hidden.clear(); c.y = y; c.at = now;
  if (y === null || y === undefined) return;
  root.traverse(n => {
    if (n.userData?.road_object?.scene_role !== 'interior' || !n.visible) return;
    const b = boxOf(THREE, [n]);
    if (!b.isEmpty() && b.min.y > y - 0.05) { n.visible = false; c.hidden.add(n); }
  });
}

// The way a camera looking along a floor direction (and tipped down by pitch) is turned
function facingQuaternion(THREE, dir, pitch = 0) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, Math.atan2(-dir.x, -dir.z), 0, 'YXZ'));
}

const ease = t => t * t * (3 - 2 * t);

const STYLE = `.rta-int-hud{position:absolute;inset:0;pointer-events:none;z-index:25;font:500 13px/1.35 Inter,system-ui,-apple-system,sans-serif}
.rta-int-dot{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:#fff;box-shadow:0 0 0 1.5px rgba(0,0,0,.45);opacity:.75;transition:transform .18s,opacity .18s,background .18s}
.rta-int-hud.hot .rta-int-dot{transform:scale(1.7);opacity:1;background:var(--rta-int-accent,#34f5c5)}
.rta-int-prompt{position:absolute;left:50%;bottom:12%;transform:translate(-50%,8px);display:flex;gap:8px;align-items:center;opacity:0;transition:opacity .2s,transform .26s cubic-bezier(.22,1,.36,1)}
.rta-int-hud.show .rta-int-prompt{opacity:1;transform:translate(-50%,0)}
.rta-int-prompt button{pointer-events:auto;display:flex;align-items:center;gap:9px;padding:7px 13px 7px 7px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(10,16,24,.78);color:#f1f6fa;font:inherit;cursor:pointer;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);box-shadow:0 10px 28px rgba(0,0,0,.45)}
.rta-int-prompt button:hover{border-color:var(--rta-int-accent,#34f5c5)}
.rta-int-prompt button.bad{color:#fca5a5;border-color:rgba(248,113,113,.45);cursor:default}
.rta-int-prompt kbd{min-width:26px;height:26px;padding:0 7px;display:inline-grid;place-items:center;border-radius:7px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.22);border-bottom-width:2px;font:600 12px/1 Inter,system-ui,sans-serif;color:var(--rta-int-accent,#34f5c5)}`;

// bakedLamp(names, on) -> true when light baked in 3ds Max (ui/web-baked.js) has a layer for that lamp:
// then switching it shows or hides that layer, and its real light stays dark.
export function createInterior(THREE, { root, config, overlay = null, invalidate = () => {}, surfaces = () => [], accent = '#34f5c5', bakedLamp = null }) {
  let setup = config || {}, nodes = nodesById(root), active = null, hud = null, now = 0, lastLook = -1;
  const ray = new THREE.Raycaster(), tmp = new THREE.Vector3(), centre = new THREE.Vector2(0, 0);

  const ensureHud = () => {
    if (hud || !overlay) return;
    if (!document.getElementById('rta-int-style')) { const st = document.createElement('style'); st.id = 'rta-int-style'; st.textContent = STYLE; document.head.append(st); }
    hud = document.createElement('div'); hud.className = 'rta-int-hud'; hud.style.setProperty('--rta-int-accent', accent);
    hud.innerHTML = '<div class="rta-int-dot"></div><div class="rta-int-prompt" role="status" aria-live="polite"></div>';
    overlay.append(hud);
  };
  // the prompt: [key] action buttons (a click or tap does the same as the key)
  let shown = '';
  const prompt = (items = [], hot = false) => {
    if (!hud) return;
    const sig = JSON.stringify(items) + hot; if (sig === shown) return; shown = sig;
    hud.classList.toggle('hot', hot); hud.classList.toggle('show', items.length > 0);
    const box = hud.querySelector('.rta-int-prompt'); box.replaceChildren();
    for (const it of items) {
      const b = document.createElement('button'); b.type = 'button'; if (it.bad) b.className = 'bad';
      if (it.key) { const k = document.createElement('kbd'); k.textContent = keyLabel(it.key); b.append(k); }
      if (setup.prompt !== false || it.bad || !it.key) b.append(document.createTextNode(it.text)); else b.title = it.text;
      if (it.run) b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); it.run(); });
      box.append(b);
    }
  };

  // ---- the walk's items: those standing in the unit
  // the item a mesh belongs to, kept out of JSON (a copy of the mesh, toJSON) since the item holds the mesh
  const tag = (m, item) => Object.defineProperty(m.userData, 'rtaInteriorItem', { value: item, writable: true, configurable: true, enumerable: false });
  const begin = ({ camera, contains = () => true, metre = 1 }) => {
    end();
    nodes = nodesById(root);
    const state = active = { camera, contains, metre, items: [], lights: [], doors: [], movables: [], seats: [], switches: [], extra: [], unitObjects: [], target: null, seated: null, held: null, anims: [], saved: new Map(), materials: new Map() };
    root.updateMatrixWorld(true);
    // every interior object in the unit stops the walk and can carry what is put down
    root.traverse(n => { const info = n.userData?.road_object; if (info?.copy_id && info.scene_role === 'interior' && n.visible !== false) { const c = boxOf(THREE, [n]).getCenter(new THREE.Vector3()); if (contains(c)) state.unitObjects.push(n); } });
    for (const kind of KINDS) for (const entry of setup[kind] || []) {
      if (entry.enabled === false) continue;
      const own = (entry.objects || []).map(id => nodeOf(nodes, id)).filter(Boolean);
      const wall = kind === 'lights' && entry.control === 'switch' ? switchWorld(THREE, root, entry.switch) : null;
      if (!own.length && !wall) continue;
      const box = own.length ? boxOf(THREE, own) : null, where = box ? box.getCenter(new THREE.Vector3()) : wall.position;
      if (!contains(where)) continue;
      const item = { kind, entry, nodes: own, box, meshes: meshesOf(own), wall };
      for (const m of item.meshes) tag(m, item);
      for (const n of own) if (!state.unitObjects.includes(n)) state.unitObjects.push(n);
      state.items.push(item); state[kind].push(item);
      if (kind !== 'lights') for (const n of own) keep(n);
    }
    for (const item of state.lights) lightUp(item);
    for (const item of state.doors) { item.open = 0; item.goal = 0; item.pivot = hingeOf(item); if (item.entry.open) toggleDoor(item, true); }
    // the aim dot and prompts only where there is something to do
    if (state.items.length) { ensureHud(); prompt([]); if (hud) hud.style.display = ''; }
    invalidate();
    return state.items.length;
  };

  // a node that the walk may move: its place is put back when the walk ends
  const keep = n => {
    if (active.saved.has(n)) return;
    const flags = []; n.traverse(c => flags.push([c, c.matrixAutoUpdate, c.matrixWorldAutoUpdate]));
    active.saved.set(n, { position: n.position.clone(), quaternion: n.quaternion.clone(), scale: n.scale.clone(), matrix: n.matrix.clone(), flags, world: n.matrixWorld.clone() });
    n.traverse(c => { c.matrixWorldAutoUpdate = true; });
  };
  // puts a node at a world matrix (whatever its parents are)
  const setWorld = (n, world) => {
    n.parent?.updateWorldMatrix(true, false);
    const local = n.parent ? n.parent.matrixWorld.clone().invert().multiply(world) : world.clone();
    local.decompose(n.position, n.quaternion, n.scale); n.matrix.copy(local); n.matrixWorldNeedsUpdate = true;
    n.updateMatrixWorld(true);
  };

  // ---- lights: real lights (always in the scene while walking, dark when off, so switching never
  // rebuilds the shaders) and the lamps' own glow
  const MAX_LIGHTS = 12;
  const lightUp = item => {
    const e = item.entry, colour = new THREE.Color(e.colour || '#ffd9a8');
    item.on = !!e.on; item.sources = [];
    if (e.source !== 'glow') {
      const at = e.source === 'one' || !item.nodes.length ? [item.box ? item.box.getCenter(new THREE.Vector3()) : item.wall.position.clone()] : item.nodes.map(n => boxOf(THREE, [n]).getCenter(new THREE.Vector3()));
      for (const p of at) {
        if (active.lights.reduce((s, l) => s + (l.sources?.length || 0), 0) >= MAX_LIGHTS) break;
        const light = new THREE.PointLight(colour, 0, (Number(e.range) || 8) * active.metre, 2);
        light.position.copy(p); light.castShadow = !!e.shadows; if (light.castShadow) { light.shadow.mapSize.set(512, 512); light.shadow.bias = -0.002; }
        light.userData.rtaInterior = true; root.add(light); item.sources.push(light);
      }
    }
    // the lamp's glowing parts: the materials named like a bulb or shade, else all of them (copies,
    // so other objects sharing a material do not glow)
    const glowing = item.meshes.filter(m => [].concat(m.material || []).some(x => /bulb|light|lamp|shade|glow|emiss|neon|led/i.test(x?.name || '')));
    // (not those showing light baked in 3ds Max: their lamp's layer is their light)
    item.glowMeshes = (glowing.length ? glowing : item.meshes).filter(m => ![].concat(m.material || []).some(x => x?.userData?.rtaBaked));
    for (const m of item.glowMeshes) {
      if (!active.materials.has(m)) active.materials.set(m, m.material);
      m.material = Array.isArray(m.material) ? m.material.map(x => x.clone()) : m.material.clone();
    }
    if (e.control === 'switch' && item.wall) {
      const model = placeSwitch(THREE, switchModel(THREE, e.switch), item.wall.position, item.wall.normal, active.metre);
      tag(model, item); model.traverse(m => { if (m.isMesh) tag(m, item); });
      root.add(model); item.switchModel = model; active.switches.push(model);
    }
    applyLight(item);
  };
  const namesOf = nodes => { const out = []; for (const n of nodes) n.traverse(c => { for (const v of [c.name, c.userData?.name]) if (v) out.push(v); }); return out; };
  const applyLight = item => {
    const e = item.entry, colour = new THREE.Color(e.colour || '#ffd9a8');
    const baked = !!(bakedLamp && item.nodes.length && bakedLamp(namesOf(item.nodes), item.on) === true);
    for (const l of item.sources) { l.intensity = item.on && !baked ? (Number(e.intensity) || 0) * active.metre * active.metre : 0; l.color.copy(colour); }
    for (const m of item.glowMeshes) for (const x of [].concat(m.material)) {
      if (!x || !('emissive' in x)) continue;
      x.emissive.copy(item.on ? colour : new THREE.Color(0)); x.emissiveIntensity = item.on ? Number(e.glow) || 0 : 1;
    }
    const rocker = item.switchModel?.userData.rocker; if (rocker) rocker.rotation.x = item.on ? -0.16 : 0.16;
    invalidate();
  };
  const toggleLight = item => { item.on = !item.on; applyLight(item); };

  // ---- doors: turn about the hinge (the object's own pivot, or an edge of its box)
  const hingeOf = item => hingePoint(THREE, item.nodes, item.entry.hinge, item.box);
  const toggleDoor = (item, instant = false) => {
    item.goal = item.goal > 0.5 ? 0 : 1;
    if (instant) { item.open = item.goal; poseDoor(item); }
  };
  const poseDoor = item => {
    const e = item.entry, angle = THREE.MathUtils.degToRad(Number(e.angle) || 0) * ease(item.open);
    const axis = new THREE.Vector3(e.axis === 'x' ? 1 : 0, e.axis === 'y' || !e.axis ? 1 : 0, e.axis === 'z' ? 1 : 0);
    const turn = new THREE.Matrix4().makeTranslation(item.pivot.x, item.pivot.y, item.pivot.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, angle)).multiply(new THREE.Matrix4().makeTranslation(-item.pivot.x, -item.pivot.y, -item.pivot.z));
    for (const n of item.nodes) setWorld(n, turn.clone().multiply(active.saved.get(n).world));
  };

  // ---- the item looked at: the nearest hit on an item within its distance, with nothing in between
  const look = () => {
    const s = active; s.camera.updateMatrixWorld(); ray.setFromCamera(centre, s.camera);
    const meshes = s.items.flatMap(i => i.meshes).concat(s.switches.flatMap(m => m.children.filter(c => c.isMesh)));
    const far = Math.max(1, ...s.items.map(i => (Number(i.entry.distance) || 2.5) * s.metre)); ray.far = far;
    const hit = ray.intersectObjects(meshes, false)[0];
    let item = hit?.object.userData.rtaInteriorItem || null;
    if (item && hit.distance > (Number(item.entry.distance) || 2.5) * s.metre) item = null;
    if (item?.kind === 'lights' && item.entry.control === 'switch' && !s.switches.includes(hit.object.parent)) item = null;
    if (item) { ray.far = Math.max(0, hit.distance - 0.03 * s.metre); const wall = ray.intersectObjects(surfaces().filter(Boolean), true).find(h => !h.object.userData.rtaInteriorItem && h.object.visible); if (wall) item = null; }
    s.target = item ? { item, point: hit.point.clone() } : null;
  };

  const promptFor = () => {
    const s = active;
    if (s.seated) {
      const e = s.seated.item.entry, many = s.seated.layout.spots.length > 1, out = [];
      if (many) out.push({ key: e.left_key, text: 'Move left', run: () => slide(-1) }, { key: e.right_key, text: 'Move right', run: () => slide(1) });
      out.push({ key: e.stand_key, text: 'Stand up', run: stand });
      return prompt(out, false);
    }
    if (s.held) {
      const e = s.held.item.entry, p = s.held.place;
      return prompt([p?.ok ? { key: e.key, text: 'Place ' + e.name, run: place } : { key: e.key, text: p?.why || 'Look at a free surface', bad: true }], !!p?.ok);
    }
    const t = s.target?.item; if (!t) return prompt([]);
    const e = t.entry;
    const text = t.kind === 'lights' ? (t.on ? 'Turn off ' : 'Turn on ') + e.name : t.kind === 'doors' ? (t.goal > 0.5 ? 'Close ' : 'Open ') + e.name : t.kind === 'movables' ? 'Pick up ' + e.name : e.type === 'bed' ? 'Lie back' : 'Sit';
    prompt([{ key: e.key, text, run: () => act(t) }], true);
  };

  const act = item => {
    if (!active || active.seated || active.held || animating()) return;
    if (item.kind === 'lights') toggleLight(item);
    else if (item.kind === 'doors') toggleDoor(item);
    else if (item.kind === 'movables') pickUp(item);
    else sit(item);
    shown = ''; promptFor();
  };

  // ---- camera moves (sitting down, moving along a sofa, standing up)
  let cam = null;
  const animating = () => !!cam;
  const fly = (keys, seconds, done) => { const c = active.camera; cam = { keys: [{ p: c.position.clone(), q: c.quaternion.clone() }, ...keys], t: 0, seconds: Math.max(0.05, seconds), done }; };
  const stepCamera = dt => {
    if (!cam) return;
    cam.t = Math.min(1, cam.t + dt / cam.seconds);
    const n = cam.keys.length - 1, f = cam.t * n, i = Math.min(n - 1, Math.floor(f)), k = ease(f - i), a = cam.keys[i], b = cam.keys[i + 1];
    active.camera.position.lerpVectors(a.p, b.p, k); active.camera.quaternion.slerpQuaternions(a.q, b.q, k); active.camera.updateMatrixWorld();
    if (cam.t >= 1) { const done = cam.done; cam = null; done?.(); }
    invalidate();
  };
  // Seated, the head turns as far as a seated person's would: about 75° to each side of the seat's
  // front, down to the lap and up a little (lying on a bed: further up), never round. The mouse
  // look of each walker turns the camera; here that turn is added to where the head wants to be,
  // kept within reach, and the head eases there.
  const HEAD = { seat: { yaw: 1.31, down: -0.96, up: 0.61 }, bed: { yaw: 1.31, down: -0.79, up: 1.05 } };
  const head = { on: false, wy: 0, wp: 0, sy: 0, sp: 0 }, headAngles = new THREE.Euler(0, 0, 0, 'YXZ');
  const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
  const headLook = dt => {
    const s = active.seated, c = active.camera;
    if (!s || cam) { head.on = false; return; }
    const e = headAngles.setFromQuaternion(c.quaternion, 'YXZ');
    if (!head.on) { head.on = true; head.wy = head.sy = e.y; head.wp = head.sp = e.x; }
    else { head.wy += wrapAngle(e.y - head.sy); head.wp += e.x - head.sp; }
    const lim = s.layout.bed ? HEAD.bed : HEAD.seat, front = Math.atan2(-s.layout.facing.x, -s.layout.facing.z);
    head.wy = front + Math.max(-lim.yaw, Math.min(lim.yaw, wrapAngle(head.wy - front)));
    head.wp = Math.max(lim.down, Math.min(lim.up, head.wp));
    const k = 1 - Math.exp(-Math.max(0, dt) * 14);
    head.sy = wrapAngle(head.sy + wrapAngle(head.wy - head.sy) * k); head.sp += (head.wp - head.sp) * k;
    c.quaternion.setFromEuler(headAngles.set(head.sp, head.sy, 0, 'YXZ')); c.updateMatrixWorld();
  };

  const sit = item => {
    const s = active, c = s.camera, layout = seatLayout(THREE, item.nodes, item.entry, s.metre, c.position);
    if (!layout) return;
    // the spot looked at
    const at = s.target?.point?.[layout.side] ?? c.position[layout.side];
    let index = 0, best = Infinity; layout.spots.forEach((sp, i) => { const d = Math.abs(sp.across - at); if (d < best) { best = d; index = i; } });
    const spot = layout.spots[index], pitch = layout.bed ? -0.2 : -0.1, face = facingQuaternion(THREE, layout.facing, pitch), standY = c.position.y;
    s.seated = { item, layout, index, from: { p: c.position.clone(), q: c.quaternion.clone() }, standY };
    const over = spot.eye.clone(); over.y = standY;
    const before = layout.bed ? over : spot.approach.clone().setY(standY);
    fly([{ p: before, q: facingQuaternion(THREE, layout.facing, 0) }, { p: spot.eye.clone(), q: face }], Number(item.entry.seconds) || 1.2, () => { shown = ''; promptFor(); });
  };
  const slide = step => {
    const s = active.seated; if (!s || animating()) return;
    // left and right as seen sitting: the spots are ordered along the side axis
    const leftDir = new THREE.Vector3(-s.layout.facing.z, 0, s.layout.facing.x).multiplyScalar(-1);
    const sideSign = Math.sign(leftDir[s.layout.side]) || 1, next = s.index + (step < 0 ? sideSign : -sideSign);
    if (next < 0 || next >= s.layout.spots.length) return;
    s.index = next; const sp = s.layout.spots[next], q = active.camera.quaternion.clone();
    fly([{ p: sp.eye.clone(), q }], 0.45);
  };
  const stand = () => {
    const s = active.seated; if (!s || animating()) return;
    const sp = s.layout.spots[s.index], up = sp.eye.clone(); up.y = s.standY;
    const q = facingQuaternion(THREE, s.layout.facing, 0);
    fly([{ p: up, q }, { p: s.from.p.clone(), q }], (Number(s.item.entry.seconds) || 1.2) * 0.85, () => { active.seated = null; shown = ''; promptFor(); });
  };

  // ---- carrying: held in front of the eyes, put down only on a free surface facing up
  const pickUp = item => {
    const s = active, c = s.camera;
    for (const n of item.nodes) keep(n);
    const box = boxOf(THREE, item.nodes), centre0 = box.getCenter(new THREE.Vector3()), bottom0 = centre0.clone().setY(box.min.y);
    const yaw0 = new THREE.Euler().setFromQuaternion(c.quaternion, 'YXZ').y;
    s.held = { item, base: new Map(item.nodes.map(n => [n, n.matrixWorld.clone()])), centre0, bottom0, size: box.getSize(new THREE.Vector3()), yaw0, place: null, checked: 0, lastAim: null };
  };
  const heldMatrix = (to, from) => {
    const h = active.held, yaw = new THREE.Euler().setFromQuaternion(active.camera.quaternion, 'YXZ').y - h.yaw0;
    return new THREE.Matrix4().makeTranslation(to.x, to.y, to.z).multiply(new THREE.Matrix4().makeRotationY(yaw)).multiply(new THREE.Matrix4().makeTranslation(-from.x, -from.y, -from.z));
  };
  const carry = () => {
    const s = active, h = s.held, c = s.camera, fwd = c.getWorldDirection(new THREE.Vector3());
    const at = c.position.clone().addScaledVector(fwd, (Number(h.item.entry.hold) || 1.1) * s.metre); at.y -= 0.22 * s.metre;
    const m = heldMatrix(at, h.centre0);
    for (const n of h.item.nodes) setWorld(n, m.clone().multiply(h.base.get(n)));
    // where it would go: checked at most every 90 ms, or when the aim moved
    if (now - h.checked > 90) { h.checked = now; h.place = findPlace(); }
    invalidate();
  };
  const blockers = () => surfaces().filter(Boolean).concat(active.unitObjects.filter(n => !active.held?.item.nodes.includes(n)));
  const findPlace = () => {
    const s = active, h = s.held, e = h.item.entry, c = s.camera;
    ray.setFromCamera(centre, c); ray.far = (Number(e.reach) || 3) * s.metre;
    const others = blockers(), hit = ray.intersectObjects(others, true).find(x => x.object.visible && !h.item.meshes.includes(x.object));
    if (!hit) return { ok: false, why: 'Too far: look at a nearer surface' };
    const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    if (normal.y < Math.cos(THREE.MathUtils.degToRad(Number(e.slope) || 20))) return { ok: false, why: 'Needs a flat surface' };
    if (!s.contains(hit.point)) return { ok: false, why: 'Keep it inside this unit' };
    const to = hit.point.clone(); to.y += 0.002 * s.metre;
    const m = heldMatrix(to, h.bottom0);
    // the box it takes there (its corners turned with it), a little smaller so touching is allowed
    const box = new THREE.Box3(), corner = new THREE.Vector3(), b0 = new THREE.Box3().setFromCenterAndSize(h.centre0, h.size);
    for (let i = 0; i < 8; i++) box.expandByPoint(corner.set(i & 1 ? b0.max.x : b0.min.x, i & 2 ? b0.max.y : b0.min.y, i & 4 ? b0.max.z : b0.min.z).applyMatrix4(m));
    const inset = Math.min(0.015 * s.metre, box.getSize(tmp).x * 0.1, box.getSize(tmp).z * 0.1);
    box.min.x += inset; box.min.z += inset; box.max.x -= inset; box.max.z -= inset; box.min.y += 0.01 * s.metre;
    if (occupied(box, others)) return { ok: false, why: 'Not enough room here' };
    // standing on something under most of it (not hanging off an edge)
    const probe = new THREE.Raycaster(); let under = 0;
    for (const [fx, fz] of [[0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) {
      probe.set(new THREE.Vector3(box.min.x + (box.max.x - box.min.x) * fx, to.y + 0.02 * s.metre, box.min.z + (box.max.z - box.min.z) * fz), new THREE.Vector3(0, -1, 0)); probe.far = 0.08 * s.metre;
      if (probe.intersectObjects(others, true).some(x => x.object.visible && !h.item.meshes.includes(x.object))) under++;
    }
    if (under < 3) return { ok: false, why: 'Too close to the edge' };
    return { ok: true, matrix: m };
  };
  // anything inside a box: rays down through it and across it (exact on the meshes, fast with their ray index)
  const occupied = (box, others) => {
    const probe = new THREE.Raycaster(), size = box.getSize(new THREE.Vector3()), test = (from, dir, len) => { probe.set(from, dir); probe.far = len; return probe.intersectObjects(others, true).some(x => x.object.visible && !active.held.item.meshes.includes(x.object)); };
    for (const fx of [0.1, 0.5, 0.9]) for (const fz of [0.1, 0.5, 0.9]) if (test(new THREE.Vector3(box.min.x + size.x * fx, box.max.y, box.min.z + size.z * fz), new THREE.Vector3(0, -1, 0), size.y)) return true;
    for (const fy of [0.15, 0.5, 0.9]) {
      const y = box.min.y + size.y * fy;
      for (const fz of [0.2, 0.8]) if (test(new THREE.Vector3(box.min.x, y, box.min.z + size.z * fz), new THREE.Vector3(1, 0, 0), size.x)) return true;
      for (const fx of [0.2, 0.8]) if (test(new THREE.Vector3(box.min.x + size.x * fx, y, box.min.z), new THREE.Vector3(0, 0, 1), size.z)) return true;
    }
    return false;
  };
  const place = () => {
    const h = active?.held; if (!h) return;
    h.place = findPlace(); if (!h.place.ok) { shown = ''; promptFor(); return; }
    const goal = h.place.matrix, item = h.item, from = new Map(item.nodes.map(n => [n, n.matrixWorld.clone()]));
    active.held = null;
    active.anims.push({ t: 0, seconds: 0.28, step: k => { for (const n of item.nodes) { const a = from.get(n), b = goal.clone().multiply(h.base.get(n)); setWorld(n, blend(a, b, k)); } } });
    shown = ''; promptFor();
  };
  const blend = (a, b, k) => {
    const pa = new THREE.Vector3(), qa = new THREE.Quaternion(), sa = new THREE.Vector3(), pb = new THREE.Vector3(), qb = new THREE.Quaternion(), sb = new THREE.Vector3();
    a.decompose(pa, qa, sa); b.decompose(pb, qb, sb);
    return new THREE.Matrix4().compose(pa.lerp(pb, k), qa.slerp(qb, k), sa.lerp(sb, k));
  };

  // ---- each frame while walking
  const update = (dt = 0.016, time = performance.now()) => {
    const s = active; if (!s) return false;
    now = time; stepCamera(dt); headLook(dt);
    for (const d of s.doors) if (d.open !== d.goal) { d.open = d.goal > d.open ? Math.min(d.goal, d.open + dt / (Number(d.entry.seconds) || 0.8)) : Math.max(d.goal, d.open - dt / (Number(d.entry.seconds) || 0.8)); poseDoor(d); invalidate(); }
    for (const a of s.anims) { a.t = Math.min(1, a.t + dt / a.seconds); a.step(ease(a.t)); invalidate(); }
    s.anims = s.anims.filter(a => a.t < 1);
    if (s.held) carry();
    if (!s.seated && !s.held && !cam && time - lastLook > 80) { lastLook = time; look(); }
    if (!cam) promptFor();
    return true;
  };

  // the walk stops at interior objects too (furniture, closed doors): a step from a point along a direction
  const blocks = (from, dir, length) => {
    const s = active; if (!s || !s.unitObjects.length) return false;
    ray.set(from, dir); ray.far = length;
    return ray.intersectObjects(s.unitObjects.filter(n => !s.held?.item.nodes.includes(n)), true).some(h => h.object.visible && Math.abs(h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld).y : 0) < 0.7);
  };

  // keys while walking: true when the key was taken (the walk then ignores it)
  const key = e => {
    const s = active; if (!s || e.repeat && !s.seated) return false;
    if (e.target?.closest?.('input,textarea,select,[contenteditable]')) return false;
    const code = e.code;
    if (s.seated) {
      const it = s.seated.item.entry;
      if (code === it.left_key) slide(-1); else if (code === it.right_key) slide(1);
      else if (code === it.stand_key || code === it.key) stand();
      else if (!['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(code)) return false;
      e.preventDefault(); return true;
    }
    if (s.held) { if (code !== s.held.item.entry.key) return false; e.preventDefault(); place(); return true; }
    const t = s.target?.item; if (!t || code !== t.entry.key) return false;
    e.preventDefault(); act(t); return true;
  };

  const end = () => {
    const s = active; if (!s) return;
    cam = null; head.on = false;
    for (const [n, v] of s.saved) { n.position.copy(v.position); n.quaternion.copy(v.quaternion); n.scale.copy(v.scale); n.matrix.copy(v.matrix); for (const [c, a, w] of v.flags) { c.matrixAutoUpdate = a; c.matrixWorldAutoUpdate = w; } n.matrixWorldNeedsUpdate = true; n.updateMatrixWorld(true); }
    for (const [m, mat] of s.materials) { for (const x of [].concat(m.material)) if (x !== mat && !(Array.isArray(mat) && mat.includes(x))) x.dispose?.(); m.material = mat; }
    for (const item of s.lights) { for (const l of item.sources || []) { l.removeFromParent(); l.dispose?.(); } if (item.switchModel) { item.switchModel.removeFromParent(); item.switchModel.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } }); } }
    for (const item of s.items) for (const m of item.meshes) delete m.userData.rtaInteriorItem;
    active = null; prompt([]); if (hud) hud.style.display = 'none';
    invalidate();
  };

  return {
    begin, end, update, key, blocks,
    // the baked light arrived after the walk began: the lamps take their baked layers
    relight() { if (active) for (const item of active.lights) applyLight(item); },
    // floor view: hides the interior objects above the cut (null shows them again)
    cut: y => cutInterior(THREE, root, y),
    // the walk does not move the camera while it sits, stands up or sits down
    get holdsCamera() { return !!(active && (active.seated || cam)); },
    get walking() { return !!active; },
    get items() { return active?.items.length || 0; },
    setConfig(next) { const was = active; if (was) { const c = was.camera, contains = was.contains, metre = was.metre; setup = next || {}; begin({ camera: c, contains, metre }); } else setup = next || {}; },
    dispose() { end(); hud?.remove(); hud = null; },
  };
}
