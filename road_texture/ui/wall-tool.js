// The Walls and Room tools: draw wall runs (click, click or drag), rooms (drag a rectangle) and
// erase walls, all on one wall graph where closed loops become rooms (wall-graph.js).
//
// Walls tool                         Room tool
//   click, click / drag  wall run      drag          room (four walls and a floor)
//   Shift + drag         room          Ctrl + drag   erase every wall inside the rectangle
//   Ctrl + drag          erase walls the line crosses
//   Ctrl + click, click  erase the stretch between the clicks
//   Shift + Ctrl + drag  erase every wall inside the rectangle
//   Esc                  cancel; clicking the anchor again also cancels the run
// Modifiers re-route the gesture live, so they can be pressed part-way through a drag.
import * as THREE from 'three';
import {snapRun, snapRect, snapPoint, addRun, addRoomRect, eraseAlong, eraseSpan, eraseInside, erasePreview, wallThickness} from './wall-graph.js';
import {siteOf} from './site-model.js';
import {createStorey} from './building-model.js';

const GREEN = 0x61df9b, RED = 0xff5a5a;
export function createWallTool({state, scene, canvas, controls, onPlane, baseOf, snapStep, cancelDrawing, pushUndo, changed, renderAll, say, ensureBuilding}) {
  const group = new THREE.Group(); group.name = 'Wall tool preview'; scene.add(group);
  const readout = document.createElement('div'); readout.className = 'dc-readout'; readout.hidden = true; canvas.parentElement.append(readout);
  let tool = null, anchor = null, press = null, spanStart = null, last = null;
  const B = () => state(), storey = () => B().cur?.storeys[B().sel];
  const base = () => baseOf(B().cur.storeys, B().sel);
  const clear = () => { group.traverse(n => { n.geometry?.dispose(); n.material?.dispose(); }); group.clear(); };
  const help = text => { const el = document.getElementById('dcGestureHelp'); if (el) el.textContent = text; };
  const guide = () => tool === 'room'
    ? 'Drag a rectangle: four walls and a floor. Ctrl + drag erases the walls inside. Esc cancels.'
    : spanStart ? 'Ctrl + click the other end of the stretch to delete.' : anchor ? 'Click the far end to build the run · click the start again or Esc to cancel.'
    : 'Click, click or drag a wall run (square or 45°). A closed loop becomes a room. Shift: room · Ctrl: erase · Shift+Ctrl: erase inside a rectangle.';
  const opts = () => ({thickness: wallThickness(storey(), B().cur)});

  function show(text, e) {
    readout.hidden = !text; readout.textContent = text || '';
    if (text && e) { const r = canvas.getBoundingClientRect(), host = canvas.parentElement.getBoundingClientRect(); readout.style.left = (e.clientX - host.left + 14) + 'px'; readout.style.top = (e.clientY - host.top + 14) + 'px'; void r; }
  }
  function wallGhost(a, b, colour, h) {
    const L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 1e-3) return;
    const t = opts().thickness, m = new THREE.Mesh(new THREE.BoxGeometry(L + t, h, t), new THREE.MeshBasicMaterial({color: colour, transparent: true, opacity: .35, depthWrite: false}));
    m.position.set((a.x + b.x) / 2, base() + h / 2, (a.z + b.z) / 2); m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); m.renderOrder = 70; group.add(m);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({color: colour, depthTest: false, transparent: true, opacity: .9}));
    edges.position.copy(m.position); edges.rotation.copy(m.rotation); edges.renderOrder = 71; group.add(edges);
  }
  function outline(points, colour) {
    const y = base() + .05, line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([...points, points[0]].map(p => new THREE.Vector3(p.x, y, p.z))), new THREE.LineBasicMaterial({color: colour, depthTest: false}));
    line.renderOrder = 72; group.add(line);
  }
  function node(p, colour) { const m = new THREE.Mesh(new THREE.SphereGeometry(.12, 14, 10), new THREE.MeshBasicMaterial({color: colour, depthTest: false})); m.position.set(p.x, base() + .06, p.z); m.renderOrder = 73; group.add(m); }

  // Where the pointer is on the active storey's floor.
  const at = e => onPlane(e, base());
  const step = e => snapStep(e);
  function modeOf(e) {
    if (tool === 'room') return e.ctrlKey || e.metaKey ? 'eraseRect' : 'room';
    if ((e.ctrlKey || e.metaKey) && e.shiftKey) return 'eraseRect';
    if (e.ctrlKey || e.metaKey) return 'erase';
    if (e.shiftKey) return 'room';
    return 'run';
  }
  function inPlot(points) {
    const plot = siteOf(B().cur).plot; if (!plot) return true;
    return points.every(p => p.x >= plot.x - plot.w / 2 - 1e-6 && p.x <= plot.x + plot.w / 2 + 1e-6 && p.z >= plot.z - plot.l / 2 - 1e-6 && p.z <= plot.z + plot.l / 2 + 1e-6);
  }
  const corners = r => [{x: r.x0, z: r.z0}, {x: r.x1, z: r.z0}, {x: r.x1, z: r.z1}, {x: r.x0, z: r.z1}];

  // What the gesture would do from a to the pointer, for both the preview and the release.
  function plan(mode, a, p, e) {
    const s = {step: step(e), free: step(e) < .05}, h = storey().height_m;
    if (mode === 'run') { const r = snapRun(a, p, s); return {mode, start: r.start, end: r.end, text: r.length ? r.length.toFixed(2).replace(/\.?0+$/, '') + ' m' + (r.angle % 90 ? ' · 45°' : '') : '', points: [r.start, r.end], h}; }
    const rect = snapRect(a, p, s), w = rect.x1 - rect.x0, l = rect.z1 - rect.z0, text = `${+w.toFixed(2)} m × ${+l.toFixed(2)} m`;
    return {mode, rect, text, points: corners(rect), h};
  }
  function preview(g, e) {
    clear(); if (!g) return;
    const ok = inPlot(g.points);
    if (g.mode === 'run') { wallGhost(g.start, g.end, ok ? GREEN : RED, g.h); node(g.start, GREEN); }
    else if (g.mode === 'room') { const c = g.points; for (let i = 0; i < 4; i++) wallGhost(c[i], c[(i + 1) % 4], ok ? GREEN : RED, g.h); }
    else if (g.mode === 'eraseRect') { outline(g.points, RED); for (const p of erasePreview(storey(), 'rect', g.points[0], g.points[2])) wallGhost(p.a, p.b, RED, g.h + .05); }
    show(ok ? g.text : 'Outside the plot: walls stay inside it.', e);
  }
  function erasePath(a, p, e) {
    clear(); const h = storey().height_m, pts = [a, p], line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map(v => new THREE.Vector3(v.x, base() + .06, v.z))), new THREE.LineBasicMaterial({color: RED, depthTest: false}));
    line.renderOrder = 72; group.add(line);
    for (const s of erasePreview(storey(), 'line', a, p)) wallGhost(s.a, s.b, RED, h + .05);
    show('Erase', e);
  }

  function commit(fn, label) {
    const s = storey();
    try {
      const result = fn(s);
      pushUndo(); B().cur.storeys[B().sel] = result.storey; changed();
      const bits = [label];
      if (result.rooms) bits.push(result.rooms + (result.rooms === 1 ? ' room' : ' rooms') + ' on this floor');
      if (result.removed?.openings) bits.push(result.removed.openings + ' door/window removed with its wall (Ctrl+Z brings it back)');
      if (result.removed?.features) bits.push(result.removed.features + ' addition removed with its wall');
      say(bits.join(' · ') + (result.notes?.length ? ' · ' + result.notes.join(' ') : ''), result.notes?.length ? 'warn' : 'ok');
    } catch (error) { say(error.message, 'bad'); }
  }
  function finish(mode, a, p, e) {
    const g = mode === 'erase' ? null : plan(mode, a, p, e);
    if (g && !inPlot(g.points)) { say('Walls and rooms stay inside the plot. Redraw the plot bigger with the Plot tool.', 'bad'); return; }
    if (mode === 'run') commit(s => addRun(s, g.start, g.end, opts()), 'Wall run built');
    else if (mode === 'room') commit(s => addRoomRect(s, g.rect, opts()), 'Room built');
    else if (mode === 'eraseRect') commit(s => eraseInside(s, g.rect, opts()), 'Walls inside the rectangle deleted');
    else commit(s => eraseAlong(s, a, p, opts()), 'Walls deleted');
  }

  function begin(name) {
    cancelDrawing(); ensureBuilding();
    const b = B().cur;
    if (!b.storeys.length) { b.storeys.push(createStorey('floor', 3)); B().sel = 0; }
    if (B().sel < 0 || !b.storeys[B().sel]) B().sel = b.storeys.findIndex(s => s.kind === 'floor');
    const s = storey();
    if (!s || s.kind !== 'floor') { say('Select a floor (not the roof) to draw walls on.', 'bad'); return; }
    if (s.free_build) { say('This floor is a Free build floor: its walls are edited with the Free build tools.', 'bad'); return; }
    tool = name; anchor = null; spanStart = null; B().wallGraphTool = name;
    if (!siteOf(b).plot) say('Tip: draw a plot first (Plot tool) to set the area your building may occupy.', 'warn');
    help(guide()); renderAll();
  }
  function cancel() { tool = null; anchor = null; press = null; spanStart = null; if (B()) B().wallGraphTool = null; clear(); show(''); }
  const active = () => !!tool;

  function pointerDown(e) {
    if (!tool || B().exporting || !B().cur || e.button !== 0 || e.target !== canvas) return false;
    const p = at(e); if (!p) return true;
    e.preventDefault(); B().press = null;
    press = {p, x: e.clientX, y: e.clientY, enabled: controls.enabled}; controls.enabled = false;
    return true;
  }
  function pointerMove(e) {
    if (!tool) return false;
    const p = at(e); if (!p) return !!press;
    last = p;
    const dragging = press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6, mode = modeOf(e);
    if (dragging) { if (mode === 'erase') erasePath(snapPoint(press.p, {step: step(e)}), p, e); else preview(plan(mode, press.p, p, e), e); }
    else if (anchor && !press) preview(plan('run', anchor, p, e), e);
    else if (spanStart) { clear(); node(spanStart, RED); erasePath(spanStart, p, e); }
    else { clear(); node(snapPoint(p, {step: step(e)}), GREEN); show(''); }
    return !!press;
  }
  function pointerUp(e) {
    if (!tool || !press) return false;
    const p = at(e) || last, start = press; press = null; controls.enabled = start.enabled;
    if (!p) return true;
    const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6, mode = modeOf(e);
    if (moved) { anchor = null; spanStart = null; finish(mode, start.p, p, e); clear(); show(''); help(guide()); return true; }
    // A click.
    if (mode === 'erase') {
      if (!spanStart) { spanStart = snapPoint(p, {step: step(e)}); help(guide()); return true; }
      const first = spanStart; spanStart = null; clear(); show('');
      commit(s => eraseSpan(s, first, snapPoint(p, {step: step(e)}), opts()), 'Wall stretch deleted'); help(guide()); return true;
    }
    spanStart = null;
    if (tool === 'room' || mode !== 'run') { say('Drag to draw a rectangle.', 'warn'); return true; }
    const s = snapPoint(p, {step: step(e)});
    if (!anchor) { anchor = s; help(guide()); preview(plan('run', anchor, p, e), e); return true; }
    if (Math.hypot(s.x - anchor.x, s.z - anchor.z) < 1e-6) { anchor = null; clear(); show(''); help(guide()); say('Run cancelled.', 'ok'); return true; }
    const a = anchor; anchor = null; finish('run', a, p, e); clear(); show(''); help(guide());
    return true;
  }
  function key(e) {
    if (!tool || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return false;
    if (e.key === 'Escape' && (anchor || spanStart || press)) { e.preventDefault(); anchor = null; spanStart = null; if (press) { controls.enabled = press.enabled; press = null; } clear(); show(''); help(guide()); return true; }
    return false;
  }
  canvas.addEventListener('pointercancel', () => { if (press) controls.enabled = press.enabled; press = null; clear(); show(''); });
  return {begin, cancel, active, pointerDown, pointerMove, pointerUp, key, get tool() { return tool; }};
}
