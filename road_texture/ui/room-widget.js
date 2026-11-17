// The Edit widget for a selected room: it sits beside the room in the viewport.
//   ⟲ rotate left · Move · ⟳ rotate right · Copy · Add floor · Delete
// Move and Copy: the room follows the cursor as a ghost; , / . turn it; click to drop; Esc cancels.
// Del deletes the selected room. Each action is one undo step.
import * as THREE from 'three';
import {roomParts, transformRoom, copyRoom, deleteRoomWalls, wallThickness} from './wall-graph.js';
import {siteOf} from './site-model.js';

const GREEN = 0x61df9b;
export function createRoomWidget({state, scene, camera, canvas, controls, onPlane, baseOf, snapStep, pushUndo, changed, renderAll, say, selection, select, addFloor}) {
  const host = canvas.parentElement, bar = document.createElement('div');
  bar.className = 'dc-edit-widget'; bar.hidden = true; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Room');
  const actions = [
    ['rotL', '⟲', 'Rotate left (a quarter turn anticlockwise)'], ['move', 'Move', 'Move: the room follows the cursor; , / . turn it; click to drop'],
    ['rotR', '⟳', 'Rotate right (a quarter turn clockwise)'], ['copy', 'Copy', 'Copy: place a copy with the cursor; , / . turn it'],
    ['floor', 'Add floor', 'Add a storey to this building'], ['delete', 'Delete', 'Remove the room (Del). Walls shared with a neighbour stay'],
  ];
  const buttons = {};
  for (const [id, label, title] of actions) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.title = title; b.dataset.action = id; b.onclick = () => act(id); bar.append(b); buttons[id] = b; }
  host.append(bar);
  const ghost = new THREE.Group(); ghost.name = 'Room move ghost'; scene.add(ghost);
  let carrying = null;   // {kind: 'move'|'copy', roomId, turn, dx, dz, enabled}
  const B = () => state(), storey = () => B().cur?.storeys[B().sel];
  const opts = () => ({thickness: wallThickness(storey(), B().cur), inPlot: points => { const plot = siteOf(B().cur).plot; return !plot || points.every(p => p.x >= plot.x - plot.w / 2 - 1e-6 && p.x <= plot.x + plot.w / 2 + 1e-6 && p.z >= plot.z - plot.l / 2 - 1e-6 && p.z <= plot.z + plot.l / 2 + 1e-6); }});
  const chosen = () => { const s = selection(); return s?.kind === 'room' && s.level === B().sel && storey()?.rooms.some(r => r.id === s.id) ? s.id : null; };
  const editing = () => { const tool = document.getElementById('pane-create')?.dataset.buildingTool; return !tool || tool === 'edit'; };
  const clearGhost = () => { ghost.traverse(n => { n.geometry?.dispose(); n.material?.dispose(); }); ghost.clear(); };

  function commit(fn, label, keep) {
    try {
      const result = fn(storey());
      pushUndo(); B().cur.storeys[B().sel] = result.storey; changed();
      if (keep) select(keep(result));
      say(label + (result.removed?.openings ? ' · ' + result.removed.openings + ' door/window could not follow' : ''), 'ok');
    } catch (error) { say(error.message, 'bad'); }
  }
  function act(id) {
    const roomId = chosen(); if (!roomId || B().exporting) return;
    if (id === 'rotL' || id === 'rotR') commit(s => transformRoom(s, roomId, {turn: id === 'rotR' ? 1 : 3}, opts()), 'Room turned', () => roomId);
    else if (id === 'delete') commit(s => deleteRoomWalls(s, roomId, opts()), 'Room removed', () => null);
    else if (id === 'floor') addFloor();
    else if (id === 'move' || id === 'copy') { carrying = {kind: id, roomId, turn: 0, dx: 0, dz: 0, enabled: controls.enabled}; say((id === 'move' ? 'Moving' : 'Copying') + ' the room: click to drop it · , / . turn it · Esc cancels.', 'ok'); position(); }
  }
  function drawGhost() {
    clearGhost(); if (!carrying) return;
    try {
      const {region} = roomParts(storey(), carrying.roomId), xs = region.points.map(p => p[0]), zs = region.points.map(p => p[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, c = Math.round(Math.cos(carrying.turn * Math.PI / 2)), s = Math.round(Math.sin(carrying.turn * Math.PI / 2));
      const y = baseOf(B().cur.storeys, B().sel), h = storey().height_m;
      const pts = region.points.map(([x, z]) => { const u = x - cx, v = z - cz; return new THREE.Vector3(cx + carrying.dx + c * u - s * v, y, cz + carrying.dz + s * u + c * v); });
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], L = a.distanceTo(b);
        const m = new THREE.Mesh(new THREE.BoxGeometry(L, h, .2), new THREE.MeshBasicMaterial({color: GREEN, transparent: true, opacity: .3, depthWrite: false}));
        m.position.set((a.x + b.x) / 2, y + h / 2, (a.z + b.z) / 2); m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); m.renderOrder = 70; ghost.add(m);
      }
    } catch { /* the room changed under the ghost */ }
  }
  function pointerDown(e) {
    if (!carrying || e.button !== 0 || e.target !== canvas) return false;
    e.preventDefault(); B().press = null; return true;
  }
  function pointerMove(e) {
    if (!carrying) return false;
    const p = onPlane(e, baseOf(B().cur.storeys, B().sel)); if (!p) return false;
    try {
      const {region} = roomParts(storey(), carrying.roomId), xs = region.points.map(q => q[0]), zs = region.points.map(q => q[1]);
      const step = snapStep(e), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
      carrying.dx = Math.round((p.x - cx) / step) * step; carrying.dz = Math.round((p.z - cz) / step) * step; drawGhost();
    } catch { cancel(); }
    return false;
  }
  function pointerUp(e) {
    if (!carrying || e.button !== 0 || e.target !== canvas) return false;
    const c = carrying; carrying = null; clearGhost();
    const move = {dx: c.dx, dz: c.dz, turn: c.turn};
    if (c.kind === 'move') commit(s => transformRoom(s, c.roomId, move, opts()), 'Room moved', () => c.roomId);
    else commit(s => copyRoom(s, c.roomId, move, opts()), 'Room copied', r => r.room_id);
    return true;
  }
  function key(e) {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return false;
    if (carrying && (e.key === ',' || e.key === '.')) { e.preventDefault(); carrying.turn = (carrying.turn + (e.key === '.' ? 1 : 3)) % 4; drawGhost(); return true; }
    if (carrying && e.key === 'Escape') { e.preventDefault(); cancel(); say('Cancelled.', 'ok'); return true; }
    const roomId = chosen();
    if (!carrying && roomId && editing() && (e.key === ',' || e.key === '.')) { e.preventDefault(); act(e.key === '.' ? 'rotR' : 'rotL'); return true; }
    if (!carrying && roomId && editing() && e.key === 'Delete') { e.preventDefault(); act('delete'); return true; }
    return false;
  }
  function cancel() { carrying = null; clearGhost(); }
  // Beside the room: above its far corner, projected to the screen.
  function position() {
    const roomId = chosen(); bar.hidden = !roomId || !editing() || B().exporting;
    if (bar.hidden) return;
    try {
      const {region} = roomParts(storey(), roomId), xs = region.points.map(p => p[0]), zs = region.points.map(p => p[1]);
      const v = new THREE.Vector3((Math.min(...xs) + Math.max(...xs)) / 2, baseOf(B().cur.storeys, B().sel) + storey().height_m + .4, Math.min(...zs)).project(camera);
      const r = canvas.getBoundingClientRect(), hr = host.getBoundingClientRect();
      if (v.z > 1) { bar.hidden = true; return; }
      const x = (v.x + 1) / 2 * r.width + r.left - hr.left, y = (1 - v.y) / 2 * r.height + r.top - hr.top;
      bar.style.left = Math.max(8, Math.min(hr.width - bar.offsetWidth - 8, x - bar.offsetWidth / 2)) + 'px';
      bar.style.top = Math.max(8, Math.min(hr.height - bar.offsetHeight - 8, y - bar.offsetHeight - 10)) + 'px';
      for (const b of Object.values(buttons)) b.setAttribute('aria-pressed', String(carrying?.kind === b.dataset.action));
    } catch { bar.hidden = true; }
  }
  controls.addEventListener('change', position);
  return {pointerDown, pointerMove, pointerUp, key, cancel, render: position, get carrying() { return !!carrying; }};
}
