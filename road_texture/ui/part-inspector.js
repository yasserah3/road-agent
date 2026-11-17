// "Selected": click any part of the building (Rooms & floors, Select tool) to see only that
// part's settings in plain words, change it, swap it for a modular kit part, or remove it.
//   wall          finishes of its two faces, kit wall, add a door or window here, remove a
//                 partition between two rooms
//   door/window   type, width, height, sill, position along the wall, kit door, remove
//   room          name, floor finish, remove
//   addition      (balcony, column, counter, shelves, sign, awning) size, height, material, remove
import {updateOpening, createOpening, addOpening, openingOffsetAtPoint} from './opening-model.js';
import {roomPlan, mergeRoomsAtWall, deleteRoom} from './plan-model.js';
import {editFeatures} from './feature-model.js';
import {geometryError} from './room-geometry.js';

const KIND_NAMES = {wall: 'Wall', door: 'Door', window: 'Window', room: 'Room', feature: 'Addition'};

export function createPartInspector({state, pushUndo, changed, say, host}) {
 const card = document.createElement('section'); card.className = 'panel'; card.id = 'partInspector';
 card.innerHTML = '<div class="panel-h"><span data-title>Selected</span><small data-sub></small></div><div class="panel-b" data-body></div>';
 const heading = host.querySelector('.dc-pane-heading'); if (heading) heading.after(card); else host.prepend(card);
 const $ = s => card.querySelector(s);
 let selection = null, materials = [], kits = {walls: [], doors: []};
 fetch('building-catalog.json').then(r => r.json()).then(d => { materials = d.materials || []; render(); }).catch(() => {});
 fetch('/modular/catalog.json').then(r => r.json()).then(d => { kits.walls = d.parts.filter(p => p.category === 'building' && p.kind === 'wall'); kits.doors = d.parts.filter(p => p.category === 'building' && p.kind === 'door'); render(); }).catch(() => {});

 const storey = () => selection && state().cur?.storeys[selection.level];
 // Edit a copy, check the whole building, then keep it (one undo step) or explain why not.
 function apply(action, done) {
  const B = state(), copy = structuredClone(B.cur), s = copy.storeys[selection.level];
  try { action(s, copy); const error = geometryError(copy); if (error) throw new Error(error); }
  catch (error) { say(error.message, 'bad'); render(); return false; }
  pushUndo(); B.cur.storeys = copy.storeys; changed(); if (done) say(done, 'ok'); render(); return true;
 }
 const field = (label, input) => { const w = document.createElement('div'); w.className = 'field'; const l = document.createElement('label'); l.textContent = label; w.append(l, input); return w; };
 const number = (value, step, min, onSet) => { const i = document.createElement('input'); i.type = 'number'; i.step = step; i.min = min; i.value = Math.round(value * 100) / 100; i.onchange = () => { const v = Number(i.value); if (Number.isFinite(v)) onSet(v); }; return i; };
 const select = (options, value, onSet) => { const s = document.createElement('select'); s.append(...options.map(([v, t]) => new Option(t, v))); s.value = value ?? ''; s.onchange = () => onSet(s.value); return s; };
 const button = (text, onClick, kind = 'secondary') => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ' + kind; b.textContent = text; b.onclick = onClick; return b; };
 const note = text => { const n = document.createElement('div'); n.className = 'note'; n.textContent = text; return n; };
 const finishOptions = () => [['', 'Default'], ...materials.map(m => [m.id, m.name || m.id])];

 function wallPanel(s, wall, body) {
  const plan = roomPlan(s), refs = plan.uses.get(wall.id) || [], names = refs.map(r => r.room.name);
  const outside = refs.length === 1, faceOf = r => r.reversed ? 'right' : 'left';
  $('[data-sub]').textContent = outside ? 'outside wall of ' + names[0] : 'between ' + names.join(' and ');
  // Each face named by what it faces.
  const faces = outside ? [[faceOf(refs[0]), 'Inside finish'], [faceOf(refs[0]) === 'left' ? 'right' : 'left', 'Outside finish']] : refs.map(r => [faceOf(r), 'Finish facing ' + r.room.name]);
  for (const [side, label] of faces) body.append(field(label, select(finishOptions(), wall.materials?.[side] || '', v => apply(st => { const w = st.walls.find(x => x.id === wall.id); w.materials = {...w.materials, [side]: v || null}; }, label + ' changed.'))));
  body.append(field('Replace with kit wall', select([['', 'Plain wall'], ...kits.walls.map(k => [k.id, k.preset + ' · ' + k.name])], wall.kit_asset_id || '', v => apply(st => { st.walls.find(x => x.id === wall.id).kit_asset_id = v || null; }, v ? 'Wall replaced with a kit wall.' : 'Back to a plain wall.'))));
  const add = kind => apply(st => { try { const w = st.walls.find(x => x.id === wall.id), o = createOpening(kind, wall.id, 0); o.offset_m = Math.max(w.thickness_m / 2 + .15, openingOffsetAtPoint(w, selection.point, o.width_m)); if (kind === 'window' && !outside) o.sill_m = .9; addOpening(st, o); } catch (error) { throw new Error(/between them|clear of each inside corner/.test(error.message) ? 'No room for a ' + kind + ' there: the doors and windows already on this wall leave no space. Click a freer part of the wall, or make an opening narrower.' : error.message); } }, (kind === 'door' ? 'Door' : 'Window') + ' added where you clicked.');
  const row = document.createElement('div'); row.className = 'btn-row'; row.append(button('Add door here', () => add('door')), button('Add window here', () => add('window'))); body.append(row);
  if (!outside) body.append(button('Remove this wall (join the two rooms)', () => { if (apply(st => mergeRoomsAtWall(st, wall.id, refs[0].room.id), 'Wall removed: the rooms are joined.')) selection = null; render(); }));
  body.append(note('Wall thickness is the same for the whole floor: change it under Rooms on this floor.'));
 }
 function openingPanel(s, o, body) {
  const wall = s.walls.find(w => w.id === o.wall_id), length = Math.hypot(wall.end.x - wall.start.x, wall.end.z - wall.start.z);
  $('[data-sub]').textContent = `on a ${length.toFixed(1)} m wall`;
  const set = (patch, message) => apply(st => updateOpening(st, o.id, patch), message);
  body.append(field('Type', select([['door', 'Door'], ['window', 'Window']], o.kind, v => set(v === 'door' ? {kind: 'door', sill_m: 0, height_m: Math.min(o.height_m + o.sill_m, s.height_m - .2)} : {kind: 'window', sill_m: .9, height_m: Math.min(1.4, s.height_m - 1.1)}, 'Changed to a ' + v + '.'))));
  body.append(field('Width (m)', number(o.width_m, .1, .5, v => set({width_m: v}))));
  body.append(field('Height (m)', number(o.height_m, .1, .1, v => set({height_m: v}))));
  if (o.kind === 'window') body.append(field('Height above floor (m)', number(o.sill_m, .1, .1, v => set({sill_m: v}))));
  body.append(field('Position along the wall (m)', number(o.offset_m, .1, 0, v => set({offset_m: v}))));
  if (o.kind === 'door' && kits.doors.length) body.append(field('Replace with kit door', select([['', 'Plain door'], ...kits.doors.map(k => [k.id, k.name])], kitDoor(s, o)?.asset_id || '', v => setKitDoor(o, v))));
  body.append(button('Remove this ' + o.kind, () => { if (apply(st => { st.openings = st.openings.filter(x => x.id !== o.id); st.workshop = st.workshop?.filter(it => it.host_id !== o.id) ?? st.workshop; }, (o.kind === 'door' ? 'Door' : 'Window') + ' removed.')) selection = null; render(); }));
 }
 // A kit door is a modular part standing in the door opening (hosted by it).
 const kitDoor = (s, o) => (s.workshop || []).find(it => it.host_id === o.id && it.kind === 'part');
 function setKitDoor(o, assetId) {
  apply(st => {
   st.workshop = (st.workshop || []).filter(it => !(it.host_id === o.id && it.kind === 'part'));
   if (!assetId) return;
   const w = st.walls.find(x => x.id === o.wall_id), n = Math.hypot(w.end.x - w.start.x, w.end.z - w.start.z), dx = (w.end.x - w.start.x) / n, dz = (w.end.z - w.start.z) / n, mid = o.offset_m + o.width_m / 2;
   const kit = kits.doors.find(k => k.id === assetId), size = kit?.size || [o.width_m, o.height_m, w.thickness_m];
   st.workshop.push({id: 'mod_' + crypto.randomUUID().replaceAll('-', ''), name: 'Kit door · ' + (kit?.name || assetId), kind: 'part', operation: 'add', points: [], asset_id: assetId, host_id: o.id, parent_id: null,
    x: Math.round((w.start.x + dx * mid) * 1e4) / 1e4, y: 0, z: Math.round((w.start.z + dz * mid) * 1e4) / 1e4, rotation_deg: Math.round(Math.atan2(dz, dx) * 180 / Math.PI * 100) / 100,
    scale: [o.width_m / (size[0] || 1), o.height_m / (size[1] || 1), 1], height_m: null, thickness_m: w.thickness_m, width_m: o.width_m, depth_m: w.thickness_m, sport: 'basketball'});
  }, assetId ? 'Kit door placed in the opening.' : 'Kit door removed.');
 }
 function roomPanel(s, room, body) {
  $('[data-sub]').textContent = s.rooms.length + ' room' + (s.rooms.length === 1 ? '' : 's') + ' on this floor';
  const name = document.createElement('input'); name.type = 'text'; name.maxLength = 80; name.value = room.name;
  name.onchange = () => apply(st => { st.rooms.find(r => r.id === room.id).name = name.value.trim() || 'Room'; }, 'Room renamed.');
  body.append(field('Name', name));
  body.append(field('Floor finish', select(finishOptions(), room.materials?.floor || '', v => apply(st => { const r = st.rooms.find(x => x.id === room.id); r.materials = {...r.materials, floor: v || null}; }, 'Floor finish changed.'))));
  if (s.rooms.length > 1) body.append(button('Remove this room', () => { if (apply(st => deleteRoom(st, room.id), 'Room removed.')) selection = null; render(); }));
 }
 function featurePanel(s, f, body) {
  $('[data-sub]').textContent = {column: 'standing inside a room', 'wall-column': 'on an outside wall', cladding: 'on an outside wall', balcony: 'on an outside wall'}[f.kind] || '';
  const set = (patch, message) => apply(st => editFeatures(st, fs => { Object.assign(fs.find(x => x.id === f.id), patch); }), message);
  const name = document.createElement('input'); name.type = 'text'; name.maxLength = 80; name.value = f.name; name.onchange = () => set({name: name.value.trim() || 'Addition'}, 'Renamed.');
  body.append(field('Name', name));
  body.append(field('Width (m)', number(f.width_m, .1, .1, v => set({width_m: v}))));
  if (f.kind !== 'cladding') body.append(field(f.kind === 'balcony' ? 'Depth out from the wall (m)' : 'Depth (m)', number(f.depth_m, .1, .1, v => set({depth_m: v}))));
  if (f.kind === 'cladding') body.append(field('Sticks out (m)', number(f.thickness_m, .01, .01, v => set({thickness_m: v}))));
  // A column follows its floor's height until it is given its own (then it keeps it).
  if (f.kind === 'column') body.append(field('Height (m)', number(f.own_height && f.height_m != null ? f.height_m : s.height_m, .1, .1, v => set(v >= s.height_m - 1e-6 ? {height_m: null, own_height: false} : {height_m: v, own_height: true}))));
  if (f.kind === 'cladding') body.append(field('Height (m)', number(f.height_m ?? s.height_m, .1, .1, v => set({height_m: v}))));
  if (f.kind === 'cladding') body.append(field('Starts above floor (m)', number(f.base_m || 0, .1, 0, v => set({base_m: v}))));
  body.append(field('Material', select(materials.map(m => [m.id, m.name || m.id]), f.material_id, v => set({material_id: v}, 'Material changed.'))));
  if (f.kind === 'balcony') { const rail = document.createElement('input'); rail.type = 'checkbox'; rail.checked = !!f.railing; rail.onchange = () => set({railing: rail.checked}); body.append(field('Railing', rail)); }
  body.append(button('Remove this ' + (f.name || 'addition').toLowerCase(), () => { if (apply(st => editFeatures(st, fs => { const i = fs.findIndex(x => x.id === f.id); fs.splice(i, 1); }), f.name + ' removed.')) selection = null; render(); }));
 }
 function render() {
  const body = $('[data-body]'); body.replaceChildren(); $('[data-sub]').textContent = '';
  const s = storey();
  let target = null;
  if (s && selection) {
   if (selection.kind === 'door' || selection.kind === 'window') target = s.openings.find(o => o.id === selection.id);
   else if (selection.kind === 'wall') target = s.walls.find(w => w.id === selection.id);
   else if (selection.kind === 'room') target = s.rooms.find(r => r.id === selection.id);
   else if (selection.kind === 'feature') target = (s.features || []).find(f => f.id === selection.id);
  }
  if (!target) { selection = null; $('[data-title]').textContent = 'Selected'; body.append(note('Click a wall, door, window, room, balcony or other part of the building to change it here.')); return; }
  const kind = selection.kind === 'feature' ? target.name || 'Addition' : selection.kind === 'room' ? target.name : KIND_NAMES[target.kind || selection.kind];
  $('[data-title]').textContent = kind;
  try {
   if (selection.kind === 'wall') wallPanel(s, target, body);
   else if (selection.kind === 'door' || selection.kind === 'window') openingPanel(s, target, body);
   else if (selection.kind === 'room') roomPanel(s, target, body);
   else featurePanel(s, target, body);
  } catch (error) { body.append(note(error.message)); }
 }
 return {
  // From a click: the mesh's records say what was hit.
  select(hit) {
   const d = hit?.object?.userData || {}, s = state().cur?.storeys[d.level];
   if (!s || d.level === undefined) { selection = null; render(); return; }
   const point = hit.point ? {x: hit.point.x, z: hit.point.z} : null;
   if (d.feature_id) selection = {kind: 'feature', id: d.feature_id, level: d.level, point};
   else if (d.opening_id) { const o = s.openings.find(x => x.id === d.opening_id); selection = o ? {kind: o.kind, id: o.id, level: d.level, point} : null; }
   else if (d.wall_id) selection = {kind: 'wall', id: d.wall_id, level: d.level, point};
   else if (d.room_id) selection = {kind: 'room', id: d.room_id, level: d.level, point};
   else selection = null;
   render();
  },
  render, clear() { selection = null; render(); }, get selection() { return selection; },
  // By id, after an edit replaces the meshes (a moved or copied room stays selected).
  selectRoom(level, id) { selection = id ? {kind: 'room', id, level, point: null} : null; render(); },
 };
}
