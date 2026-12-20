// Object skills: the open scene's objects (Scene layers) — select, frame, hide/show, isolate, delete and
// restore, move (by a distance in a direction, to a position, or next to / on / under another object),
// rotate, scale, duplicate / instance (several copies in a row), mirror, rename, give a group or a type,
// replace one object by another, cast shadow on/off, line up / arrange, drop to the ground, open the
// object editor. Every change goes through the scene editor's own functions (rtaSceneAPI), so it is
// saved with the scene and drawn at once; each has an undo step.

import * as L from '../lexicon.js';
import { wordFit, changeOf } from '../brain.js';
import { fmt, plural, thingNamed } from './registry.js';

const api = () => window.rtaSceneAPI;
const layerOf = id => api()?.layers?.find(l => l.id === id) || null;
const nameOf = id => layerOf(id)?.name || id;
const namesOf = (ids, max = 4) => ids.slice(0, max).map(nameOf).join(', ') + (ids.length > max ? ` and ${ids.length - max} more` : '');
const pose = l => ({ position: [...(l.position || [0, 0, 0])], rotation_deg: +l.rotation_deg || 0, rotation_x_deg: +l.rotation_x_deg || 0, rotation_z_deg: +l.rotation_z_deg || 0, scale: +l.scale || 1 });
const needScene = () => { if (!api()?.current) throw new Error('No scene is open. Open a project first (say “open project …” or use the 3D tab).'); };

// match helper: an object skill fits when the act is right and the sentence names objects
function objMatch(frame, ctx, { base = 1, words = [], concepts = [], needTarget = true } = {}) {
  const t = ctx.targets(frame);
  const fit = wordFit(frame, words, concepts);
  if (t.ask) return { score: base + 0.55 + fit, args: { ids: t.ids, targetLabel: t.label }, ask: { ...t.ask, slot: 'ids' }, why: `“${frame.target?.text}” fits several objects.` };
  // nothing to act on: still the right skill for the act (it then says why), but any other reading wins
  // (“everything except the bnch”: the left-out part is what matches nothing)
  const miss = frame.target?.words?.length ? frame.target.text : frame.target?.except && t.how === 'nomatch' ? frame.target.except.text || null : null;
  if (!t.ids.length) return needTarget ? { score: (frame.target ? base * (miss && thingNamed(frame) ? 0.95 : 0.35) : base * 0.45) + fit * 0.2, args: { ids: [], missing: miss }, why: miss ? `No object matches “${miss}”.` : 'Nothing is selected or talked about yet.' } : { score: base + fit, args: { ids: [] } };
  return { score: base + 0.5 + (t.how === 'name' || t.how === 'superlative' || t.how === 'alias' ? 0.25 : 0.1) + fit, args: { ids: t.ids, targetLabel: t.label }, why: `Acting on ${t.label} (found by ${t.how}).` };
}
const noTargets = args => {
  if (args.ids?.length) return null;
  if (args.missing) {
    const some = (api()?.layers || []).slice(0, 6).map(l => l.name).join(', ');
    return { ok: false, text: `No object in this scene matches “${args.missing}”.${some ? ` Some of its objects: ${some}.` : ''}` };
  }
  return { ok: false, text: 'I could not tell which objects you mean: select them, or name them (for example “the chairs”).' };
};

// the view's right / forward on the ground, and up
function viewAxes(ctx) {
  const THREE = ctx.THREE, cam = window.rta3DView?.camera;
  const right = new THREE.Vector3(1, 0, 0), fwd = new THREE.Vector3(0, 0, -1);
  if (cam) {
    cam.updateMatrixWorld();
    right.setFromMatrixColumn(cam.matrixWorld, 0); right.y = 0;
    cam.getWorldDirection(fwd); fwd.y = 0;
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    if (fwd.lengthSq() < 1e-6) fwd.crossVectors(new THREE.Vector3(0, 1, 0), right);
    right.normalize(); fwd.normalize();
  }
  return { right, fwd, up: new THREE.Vector3(0, 1, 0) };
}
function dirVector(dir, ctx) {
  const THREE = ctx.THREE, v = new THREE.Vector3(...dir.v);
  if (dir.frame !== 'view') return v.normalize();
  const { right, fwd, up } = viewAxes(ctx);
  return new THREE.Vector3().addScaledVector(right, dir.v[0]).addScaledVector(up, dir.v[1]).addScaledVector(fwd, -dir.v[2]).normalize();
}
// a world-space move turned into the layer's own position change (its parent may be moved or turned)
function localDelta(id, worldDelta, ctx) {
  const node = ctx.K.nodesOf(id)[0];
  if (!node?.parent) return worldDelta.clone();
  node.parent.updateWorldMatrix(true, false);
  const p0 = node.getWorldPosition(new ctx.THREE.Vector3());
  const a = node.parent.worldToLocal(p0.clone()), b = node.parent.worldToLocal(p0.clone().add(worldDelta));
  return b.sub(a);
}
function unionBox(ids, ctx) {
  const box = new ctx.THREE.Box3();
  for (const id of ids) { const b = ctx.K.boxOf(id); if (b) box.union(b); }
  return box.isEmpty() ? null : box;
}
// change poses with one undo step; patches: [{id, patch}]
function applyPoses(patches, label) {
  const before = patches.map(({ id }) => ({ id, patch: pose(layerOf(id)) }));
  for (const { id, patch } of patches) api().applyLayerEdit(id, patch, { immediate: true });
  window.rta3DView?.invalidate?.();
  return () => { for (const { id, patch } of before) api().applyLayerEdit(id, patch, { immediate: true }); window.rta3DView?.invalidate?.(); };
}

export const objectSkills = [
  {
    id: 'object.select', name: 'Select objects', cat: 'objects', acts: ['select', 'find', 'show_me', 'look'],
    summary: 'Selects the objects a sentence names (by name, type, group, colour, size, place) and can frame them.',
    how: 'Names are matched word by word (lemmas, synonyms such as couch = sofa, the object type and group), then narrowed by colour, “in the kitchen”, “the biggest”, “the second”, “the 3 nearest”. One object named when several fit: it asks which.',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'frame', type: 'bool', label: 'Frame them', def: false }],
    match(frame, ctx) {
      if (frame.kind === 'question') return null;
      if (frame.act === 'find' && !frame.target) return null;
      const m = objMatch(frame, ctx, { base: frame.act === 'select' ? 1 : 0.6 });
      m.args.frame = ['show_me', 'look', 'find'].includes(frame.act);
      return m;
    },
    async run(args, ctx) {
      needScene(); const e = noTargets(args); if (e) return e;
      const before = [...(api().selectedIds || [])];
      api().selectIds(args.ids);
      if (args.frame) window.rta3DView?.focusLayers?.(args.ids);
      return { text: `Selected ${plural(args.ids.length, 'object')}: ${namesOf(args.ids)}.`, focus: args.ids, focusLabel: args.targetLabel, changes: [{ what: 'Selection', from: plural(before.length, 'object'), to: plural(args.ids.length, 'object') }], undo: () => api().selectIds(before) };
    },
  },
  {
    id: 'object.deselect', name: 'Clear the selection', cat: 'objects', acts: ['deselect', 'clear'],
    summary: 'Deselects everything, or only the objects named (“deselect the chairs”, “clear the selection”).',
    params: [{ name: 'ids', type: 'objects', label: 'Objects (empty: all)' }],
    match(frame, ctx) {
      if (frame.act === 'clear') return frame.target?.selected || /\bselect(ion|ed)?\b/.test(frame.text) ? { score: 1.6, args: { ids: [] }, sure: true } : null;
      const t = frame.target ? ctx.targets(frame) : { ids: [] }; return { score: 1.4, args: { ids: t.ids } };
    },
    async run(args) {
      const before = [...(api()?.selectedIds || [])];
      if (args.ids?.length) api().selectIds(before.filter(id => !args.ids.includes(id))); else api()?.clearSelection?.();
      return { text: args.ids?.length ? `Deselected ${namesOf(args.ids)}.` : 'Nothing is selected now.', undo: () => api().selectIds(before) };
    },
  },
  {
    id: 'object.frame', name: 'Frame objects', cat: 'objects', acts: ['frame', 'zoomin', 'zoom', 'look', 'go'],
    summary: 'Flies the camera to the objects named (or the selection), like pressing F.',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }],
    match(frame, ctx) {
      // (“zoom in” / “zoom out” move the camera; “zoom to the tower” flies to it)
      if (frame.act === 'zoom' && !frame.target) return null;
      if (!frame.target) return { score: 0.9, args: { ids: [] } };
      return objMatch(frame, ctx, { base: frame.act === 'zoom' ? 1.1 : 0.95 });
    },
    async run(args) {
      if (args.ids?.length) { window.rta3DView?.focusLayers?.(args.ids); return { text: `Camera on ${namesOf(args.ids)}.`, focus: args.ids }; }
      window.rta3DView?.frameSelection?.();
      return { text: 'Framed the selection (or the whole scene).' };
    },
  },
  {
    id: 'object.hide', name: 'Hide objects', cat: 'objects', acts: ['hide', 'disable'],
    summary: 'Hides objects (they stay in the scene; “show” brings them back).',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }],
    match(frame, ctx) { if (frame.act === 'disable' && !frame.target) return null; const m = objMatch(frame, ctx, { base: frame.act === 'hide' ? 1 : 0.55 }); if (frame.act === 'disable' && frame.concepts.length) m.score -= 0.5; return m; },
    async run(args) {
      needScene(); const e = noTargets(args); if (e) return e;
      const ids = args.ids.filter(id => layerOf(id)?.visible !== false);
      await api().setVisibilityFast(ids, false);
      return { text: ids.length ? `Hid ${namesOf(ids)}.` : 'They were already hidden.', focus: args.ids, changes: ids.length ? [{ what: plural(ids.length, 'object'), from: 'visible', to: 'hidden' }] : [], undo: ids.length ? () => api().setVisibilityFast(ids, true) : null };
    },
  },
  {
    id: 'object.show', name: 'Show objects', cat: 'objects', acts: ['show', 'enable', 'restore'],
    summary: 'Shows hidden objects again (“show all” shows everything).',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }],
    match(frame, ctx) {
      if (frame.act === 'restore' && /delet|trash|remov/.test(frame.text)) return null;
      if (frame.act === 'enable' && !frame.target) return null;
      const m = objMatch(frame, ctx, { base: frame.act === 'show' ? 1 : 0.5 });
      if (frame.act === 'enable' && frame.concepts.length) m.score -= 0.5;
      return m;
    },
    async run(args) {
      needScene(); const e = noTargets(args); if (e) return e;
      const ids = args.ids.filter(id => layerOf(id)?.visible === false);
      if (ids.length) await api().setVisibilityFast(ids, true);
      return { text: ids.length ? `Showing ${namesOf(ids)} again.` : 'They are already visible.', focus: args.ids, changes: ids.length ? [{ what: plural(ids.length, 'object'), from: 'hidden', to: 'visible' }] : [], undo: ids.length ? () => api().setVisibilityFast(ids, false) : null };
    },
  },
  {
    id: 'object.isolate', name: 'Isolate objects', cat: 'objects', acts: ['isolate', 'stop', 'exit', 'end', 'leave', 'quit', 'disable', 'cancel'],
    summary: 'Shows only the objects named (the console’s “isolate”); “stop isolating” shows all again.',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }],
    match(frame, ctx) {
      // “stop isolating”, “exit isolate mode”: everything as it was before
      if (frame.act !== 'isolate') return /\bisolat(e|es|ed|ing|ion)\b/.test(frame.text) ? { score: 1.75, args: { ids: [], exit: true }, sure: true, why: 'Isolate mode off.' } : null;
      return objMatch(frame, ctx, { base: 1.1 });
    },
    async run(args) {
      if (args.exit) {
        if (!window.rtaExitIsolateMode) return { ok: false, text: 'Isolate mode is not ready yet (open the 3D tab once).' };
        await window.rtaExitIsolateMode();
        return { text: 'Isolate mode is off: everything is shown as before.' };
      }
      needScene(); const e = noTargets(args); if (e) return e;
      api().selectIds(args.ids);
      await window.rtaRunConsoleCommand?.('isolate');
      return { text: `Only ${namesOf(args.ids)} ${args.ids.length === 1 ? 'is' : 'are'} shown now.`, focus: args.ids, undo: () => window.rtaExitIsolateMode?.() };
    },
  },
  {
    id: 'object.delete', name: 'Delete objects', cat: 'objects', acts: ['delete', 'clear'],
    summary: 'Deletes objects from the scene (kept in the session trash: Undo brings them back).',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }],
    match(frame, ctx) {
      // "clear" deletes only named objects ("clear the chairs"); never the selection, the console, the chat or everything at once
      if (frame.act === 'clear') {
        const tg = frame.target;
        if (!tg || !tg.words?.length || tg.selected || tg.pronoun || tg.all || tg.scene || /\b(select(ion|ed)?|console|log|chat|history|messages?)\b/.test(frame.text)) return null;
      }
      return objMatch(frame, ctx, { base: 1.05 });
    },
    async run(args) {
      needScene(); const e = noTargets(args); if (e) return e;
      const names = namesOf(args.ids, 6);
      let trash = null;
      const n = await api().batchDelete(args.ids, [], 'object(s) (by the agent)', { skipUndo: true, onTrash: t => { trash = t; } });
      return { text: `Deleted ${plural(n, 'object')}: ${names}.`, changes: [{ what: plural(n, 'object'), from: 'in the scene', to: 'in the session trash' }], undo: trash ? () => api().restoreDeleted(trash) : null };
    },
  },
  {
    id: 'object.restore', name: 'Restore deleted objects', cat: 'objects', acts: ['restore', 'undo'],
    summary: 'Brings back the objects deleted last (from the session trash).',
    match(frame) { return /delet|trash|remov|bring back|restore/.test(frame.text) ? { score: 1.5, args: {} } : null; },
    async run() { needScene(); const n0 = api().layers.length; await api().restoreLastDeleted(); return { text: `Restored ${plural(Math.max(0, api().layers.length - n0), 'object')}.` }; },
  },
  {
    id: 'object.move', name: 'Move objects', cat: 'objects', acts: ['move', 'place', 'raise', 'lower'],
    summary: 'Moves objects by a distance in a direction (left/right/forward/back as seen from the camera, up/down, north/east…), to a position (x, y, z) or along an axis.',
    how: 'Directions like “left” are taken from the camera’s view on the ground; north is −z, east +x. Without a distance it moves by half the object’s size (“a bit”: a quarter). The move is turned into each object’s own space, so a turned scene still moves the right way.',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'dx', type: 'number', label: 'x (m)', def: 0 }, { name: 'dy', type: 'number', label: 'y (m)', def: 0 }, { name: 'dz', type: 'number', label: 'z (m)', def: 0 }, { name: 'to', type: 'vector', label: 'Or to position' }],
    match(frame, ctx) {
      if (frame.object2 && frame.relation && frame.relation !== 'with') return null;   // "move X next to Y": place
      if (!frame.dir && !frame.coords && !frame.values.length && !frame.axis && !frame.comparatives.some(c => c.act === 'move')) return frame.act === 'move' ? { score: 0.4, args: {}, why: 'No direction or distance given.' } : null;
      const m = objMatch(frame, ctx, { base: 1 });
      if (!m.args.ids?.length) return m;
      const len = frame.values.find(v => v.unit === 'length' || !v.unit);
      if (frame.coords) { m.args.to = frame.coords.slice(0, 3); m.args.relative = frame.mode === 'by'; return m; }
      let dir = frame.dir;
      if (!dir && frame.axis) dir = { frame: 'world', v: frame.axis === 'x' ? [1, 0, 0] : frame.axis === 'y' ? [0, 1, 0] : [0, 0, 1], word: frame.axis };
      if (!dir) { const c = frame.comparatives.find(x => x.act === 'move'); if (c) dir = { frame: 'view', v: [0, 0, c.dir > 0 ? 1 : -1], word: c.word }; }
      if (!dir) return { ...m, score: 0.45, why: 'A distance but no direction.' };
      const v = dirVector(dir, ctx);
      let dist = len ? len.num * (len.mode === 'to' && frame.axis ? 1 : 1) : null;
      if (dist == null) {
        const b = unionBox(m.args.ids, ctx), s = b ? b.getSize(new ctx.THREE.Vector3()) : null;
        const size = s ? Math.max(0.2, Math.abs(v.x) * s.x + Math.abs(v.y) * s.y + Math.abs(v.z) * s.z) : 1;
        dist = size * (frame.amount != null ? Math.min(1, frame.amount * 2) : 0.5);
        m.why = (m.why || '') + ` No distance given: ${fmt(dist)} m (${frame.amount != null ? 'from “how much”' : 'half its size'}).`;
      }
      if (len?.mode === 'to' && frame.axis) { m.args.toAxis = { axis: frame.axis, value: len.num }; return m; }
      m.args.d = [v.x * dist, v.y * dist, v.z * dist]; m.args.dirWord = dir.word; m.args.dist = dist;
      return m;
    },
    async run(args, ctx) {
      needScene(); const e = noTargets(args); if (e) return e;
      const THREE = ctx.THREE, patches = [], changes = [];
      const box = unionBox(args.ids, ctx), c0 = box ? box.getCenter(new THREE.Vector3()) : null;
      for (const id of args.ids) {
        const l = layerOf(id); if (!l) continue;
        const p = [...(l.position || [0, 0, 0])];
        let next;
        if (args.toAxis) { next = [...p]; next['xyz'.indexOf(args.toAxis.axis)] = args.toAxis.value; }
        else if (args.to && !args.relative) {
          // the group keeps its shape: its middle goes to the point
          const wd = c0 ? new THREE.Vector3(...args.to).sub(new THREE.Vector3(c0.x, box.min.y, c0.z)) : new THREE.Vector3(...args.to).sub(new THREE.Vector3(...p));
          const d = localDelta(id, wd, ctx); next = [p[0] + d.x, p[1] + d.y, p[2] + d.z];
        } else {
          const wd = new THREE.Vector3(...(args.to && args.relative ? args.to : args.d || [args.dx || 0, args.dy || 0, args.dz || 0]));
          const d = localDelta(id, wd, ctx); next = [p[0] + d.x, p[1] + d.y, p[2] + d.z];
        }
        next = next.map(n => +n.toFixed(4));
        patches.push({ id, patch: { position: next } });
        changes.push({ what: `${l.name} position`, from: fmt(p), to: fmt(next) });
      }
      const undo = applyPoses(patches);
      const how = args.toAxis ? `${args.toAxis.axis} = ${fmt(args.toAxis.value)} m` : args.to && !args.relative ? `to ${fmt(args.to)}` : args.dirWord ? `${fmt(args.dist)} m ${args.dirWord}` : 'by ' + fmt(args.d || args.to);
      return { text: `Moved ${namesOf(args.ids)} ${how}.`, changes, focus: args.ids, undo, verify: () => patches.every(({ id, patch }) => layerOf(id)?.position?.every((v, k) => Math.abs(v - patch.position[k]) < 1e-3)) || 'a position did not take' };
    },
  },
  {
    id: 'object.place', name: 'Place objects next to / on another', cat: 'objects', acts: ['place', 'move', 'put', 'bring', 'align'],
    summary: 'Puts objects on, under, next to, in front of, behind, left or right of another object (“put the lamp on the table”).',
    how: 'Uses both objects’ boxes: “on” puts the bottom on the other’s top at its middle; “next to / left / right” sets them beside it as seen from the camera with a 10 cm gap; “in front / behind” towards or away from the camera; several objects are spread in a row.',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'ref', type: 'objects', label: 'Next to / on' }, { name: 'relation', type: 'choice', label: 'Where', options: ['on', 'beside', 'left', 'right', 'front', 'behind', 'under', 'center', 'near'], def: 'beside' }],
    match(frame, ctx) {
      if (!frame.object2 || !frame.relation || frame.relation === 'with') return null;
      const m = objMatch(frame, ctx, { base: 1.15 });
      const r = ctx.resolve(frame.object2, frame);
      if (!r.ids.length) return { score: 0.5, args: m.args, why: `Nothing matches “${frame.object2.text}”.` };
      m.args.ref = r.ids.filter(id => !m.args.ids?.includes(id)).slice(0, 1);
      if (!m.args.ref.length) return { score: 0.3, args: m.args };
      m.args.relation = frame.relation; m.args.refLabel = r.label;
      return m;
    },
    async run(args, ctx) {
      needScene(); const e = noTargets(args); if (e) return e;
      const THREE = ctx.THREE, ref = ctx.K.boxOf(args.ref?.[0]);
      if (!ref) return { ok: false, text: 'I cannot see the object to place them by.' };
      const { right, fwd } = viewAxes(ctx), rc = ref.getCenter(new THREE.Vector3()), rs = ref.getSize(new THREE.Vector3());
      const patches = [], changes = [], gap = 0.1, rel = args.relation === 'near' ? 'beside' : args.relation;
      let cursor = 0;
      for (const id of args.ids) {
        const l = layerOf(id), b = ctx.K.boxOf(id); if (!l || !b) continue;
        const bc = b.getCenter(new THREE.Vector3()), bs = b.getSize(new THREE.Vector3());
        const halfAlong = (v, s) => Math.abs(v.x) * s.x / 2 + Math.abs(v.z) * s.z / 2;
        const target = new THREE.Vector3(rc.x, 0, rc.z);
        let bottom = ref.min.y;
        if (rel === 'on' || rel === 'above') bottom = ref.max.y + (rel === 'above' ? 0.3 : 0);
        else if (rel === 'under') bottom = ref.min.y;
        const side = rel === 'left' ? right.clone().negate() : rel === 'front' ? fwd.clone().negate() : rel === 'behind' ? fwd.clone() : right.clone();
        if (['beside', 'left', 'right', 'front', 'behind'].includes(rel)) target.addScaledVector(side, halfAlong(side, rs) + halfAlong(side, bs) + gap + cursor);
        if (rel === 'on' && args.ids.length > 1) target.addScaledVector(right, (cursor - (args.ids.length - 1) * (halfAlong(right, bs) + gap / 2)));
        cursor += 2 * halfAlong(['front', 'behind'].includes(rel) ? fwd : right, bs) + gap;
        const wd = new THREE.Vector3(target.x - bc.x, bottom - b.min.y, target.z - bc.z);
        const d = localDelta(id, wd, ctx), p = l.position || [0, 0, 0];
        const next = [p[0] + d.x, p[1] + d.y, p[2] + d.z].map(n => +n.toFixed(4));
        patches.push({ id, patch: { position: next } });
        changes.push({ what: `${l.name} position`, from: fmt(p), to: fmt(next) });
      }
      const undo = applyPoses(patches);
      const word = { on: 'on', above: 'above', under: 'under', beside: 'next to', left: 'left of', right: 'right of', front: 'in front of', behind: 'behind', center: 'in the middle of', inside: 'inside', at: 'at' }[rel] || rel;
      return { text: `Put ${namesOf(args.ids)} ${word} ${nameOf(args.ref[0])}.`, changes, focus: args.ids, undo };
    },
  },
  {
    id: 'object.rotate', name: 'Rotate objects', cat: 'objects', acts: ['rotate', 'turn', 'face'],
    summary: 'Turns objects by an angle (about the vertical unless an axis is named; clockwise as seen from above), to an angle, or to face the camera.',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'deg', type: 'number', label: 'Angle (°)', def: 90 }, { name: 'axis', type: 'choice', options: ['y', 'x', 'z'], def: 'y', label: 'Axis' }, { name: 'absolute', type: 'bool', label: 'To this angle', def: false }],
    match(frame, ctx) {
      const m = objMatch(frame, ctx, { base: 1 });
      if (frame.act === 'face' || /\bface\b.*\bcamera\b|\btoward(s)? (me|the camera)\b/.test(frame.text)) { m.args.faceCamera = true; return m; }
      const ang = frame.values.find(v => v.unit === 'angle') || frame.values.find(v => !v.unit);
      let deg = ang ? ang.num : (frame.dir && ['left', 'right'].includes(frame.dir.word) ? 90 : frame.amount != null ? Math.round(frame.amount * 90) : 90);
      if (frame.factor && !ang && frame.factor < 1) deg = 180 * frame.factor;
      let sign = frame.spin ?? (frame.dir?.word === 'right' ? -1 : 1);
      m.args.deg = deg * sign; m.args.axis = frame.axis || 'y'; m.args.absolute = ang?.mode === 'to';
      if (!ang && !frame.dir && !frame.spin) m.why = (m.why || '') + ' No angle given: 90°.';
      return m;
    },
    async run(args, ctx) {
      needScene(); const e = noTargets(args); if (e) return e;
      const key = args.axis === 'x' ? 'rotation_x_deg' : args.axis === 'z' ? 'rotation_z_deg' : 'rotation_deg';
      const patches = [], changes = [], cam = window.rta3DView?.camera;
      for (const id of args.ids) {
        const l = layerOf(id); if (!l) continue;
        const now = +l[key] || 0;
        let next;
        if (args.faceCamera && cam) { const b = ctx.K.boxOf(id), c = b ? b.getCenter(new ctx.THREE.Vector3()) : new ctx.THREE.Vector3(...l.position); next = Math.atan2(cam.position.x - c.x, cam.position.z - c.z) * 180 / Math.PI; }
        else next = args.absolute ? +args.deg : now + (+args.deg || 0);
        next = +(((next % 360) + 540) % 360 - 180).toFixed(3);
        patches.push({ id, patch: { [key]: next } });
        changes.push({ what: `${l.name} ${args.axis || 'y'} rotation`, from: fmt(now, 1) + '°', to: fmt(next, 1) + '°' });
      }
      const undo = applyPoses(patches);
      return { text: args.faceCamera ? `Turned ${namesOf(args.ids)} to face the camera.` : `Rotated ${namesOf(args.ids)} ${args.absolute ? 'to' : 'by'} ${fmt(Math.abs(args.deg), 1)}°${args.absolute ? '' : args.deg < 0 ? ' clockwise' : ' anticlockwise'}${args.axis && args.axis !== 'y' ? ' about ' + args.axis : ''}.`, changes, focus: args.ids, undo };
    },
  },
  {
    id: 'object.scale', name: 'Scale objects', cat: 'objects', acts: ['scale', 'grow', 'shrink', 'adjust', 'make', 'increase', 'decrease'],
    summary: 'Makes objects bigger or smaller: by a factor (“twice”, “20% smaller”, “a bit bigger”), or to a size (“2 m tall”).',
    how: 'Layers scale evenly on all axes (the program keeps one scale per object), so “taller” also widens it; “to 2 m tall” uses the object’s box to work out the factor. “a bit” = 15 %, “much” = 60 %, no amount = 25 %.',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'factor', type: 'number', label: 'Factor', def: 1.25, min: 0.001, max: 1000 }],
    match(frame, ctx) {
      const isScale = frame.act === 'scale' || frame.comparatives.some(c => c.act === 'scale');
      if (!isScale) return null;
      const m = objMatch(frame, ctx, { base: 1 });
      const len = frame.values.find(v => v.unit === 'length');
      if (len && (frame.mode === 'to' || frame.dimension || /\b(tall|high|wide|long|deep)\b/.test(frame.text))) { m.args.toSize = { metres: len.num, axis: frame.axis || (/(wide|width)/.test(frame.text) ? 'x' : /(long|deep|length|depth)/.test(frame.text) ? 'z' : 'y') }; return m; }
      const plain = frame.values.find(v => !v.unit);
      if (plain && !frame.factor && frame.act === 'scale') { m.args.factor = frame.mode === 'to' ? null : plain.num; if (frame.mode === 'to') m.args.toScale = plain.num; return m; }
      const ch = changeOf(frame, { dir: frame.comparatives.find(c => c.act === 'scale')?.dir });
      if (ch.absolutePct != null) { m.args.toScale = ch.absolutePct / 100; return m; }
      m.args.factor = +ch.factor.toFixed(4); m.why = (m.why || '') + ` Scale ${ch.how}.`;
      return m;
    },
    async run(args, ctx) {
      needScene(); const e = noTargets(args); if (e) return e;
      const patches = [], changes = [];
      for (const id of args.ids) {
        const l = layerOf(id); if (!l) continue;
        const now = +l.scale || 1;
        let next;
        if (args.toSize) { const b = ctx.K.boxOf(id); const s = b ? b.getSize(new ctx.THREE.Vector3())['xyz'.includes(args.toSize.axis) ? args.toSize.axis : 'y'] : 0; next = s > 1e-6 ? now * args.toSize.metres / s : now; }
        else if (args.toScale != null) next = +args.toScale;
        else next = now * (+args.factor || 1);
        next = Math.min(10000, Math.max(0.0001, +next.toFixed(5)));
        patches.push({ id, patch: { scale: next } });
        changes.push({ what: `${l.name} scale`, from: fmt(now, 3), to: fmt(next, 3) });
      }
      const undo = applyPoses(patches);
      const how = args.toSize ? `to ${fmt(args.toSize.metres)} m ${args.toSize.axis === 'y' ? 'tall' : args.toSize.axis === 'x' ? 'wide' : 'long'}` : args.toScale != null ? `to scale ${fmt(args.toScale, 3)}` : `×${fmt(args.factor, 3)}`;
      return { text: `Scaled ${namesOf(args.ids)} ${how}.`, changes, focus: args.ids, undo };
    },
  },
  {
    id: 'object.duplicate', name: 'Duplicate objects', cat: 'objects', acts: ['duplicate', 'instance', 'repeat'],
    summary: 'Makes copies (or linked instances that share geometry and materials) in a row beside the originals.',
    how: 'N copies are set side by side to the right as seen from the camera, each one the object’s width plus 20 % further (or the distance and direction you give, “2 m apart to the north”).',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'count', type: 'number', label: 'Copies', def: 1, min: 1, max: 200 }, { name: 'instance', type: 'bool', label: 'Linked instances', def: false }, { name: 'spacing', type: 'number', label: 'Spacing (m, 0 = auto)', def: 0 }],
    match(frame, ctx) {
      const m = objMatch(frame, ctx, { base: 1 });
      m.args.count = Math.max(1, Math.min(200, Math.round(frame.count || (frame.act === 'repeat' ? 1 : 1))));
      m.args.instance = frame.act === 'instance' || /\b(instance|linked)\b/.test(frame.text);
      const len = frame.values.find(v => v.unit === 'length');
      if (len) m.args.spacing = len.num;
      if (frame.dir) m.args.dir = frame.dir;
      return m;
    },
    async run(args, ctx) {
      needScene(); const e = noTargets(args); if (e) return e;
      const THREE = ctx.THREE, before = [...(api().selectedIds || [])];
      const dir = args.dir ? dirVector(args.dir, ctx) : viewAxes(ctx).right;
      const box = unionBox(args.ids, ctx), s = box ? box.getSize(new THREE.Vector3()) : new THREE.Vector3(1, 1, 1);
      const step = +args.spacing > 0 ? +args.spacing : Math.max(0.3, (Math.abs(dir.x) * s.x + Math.abs(dir.z) * s.z + Math.abs(dir.y) * s.y) * 1.2);
      const created = [];
      for (let k = 1; k <= (args.count || 1); k++) {
        api().selectIds(args.ids);
        const wd = dir.clone().multiplyScalar(step * k), d = localDelta(args.ids[0], wd, ctx);
        const made = await api().duplicateSelectedItems([+d.x.toFixed(4), +d.y.toFixed(4), +d.z.toFixed(4)], { instance: !!args.instance, select: false });
        created.push(...(made || []).map(c => c.id));
        ctx.progress?.(k / args.count, `copy ${k} of ${args.count}`);
      }
      api().selectIds(created.length ? created : before);
      let trash = null;
      return { text: `Made ${plural(created.length, args.instance ? 'instance' : 'copy', args.instance ? 'instances' : 'copies')} of ${namesOf(args.ids)}, ${fmt(step)} m apart.`, focus: created, focusLabel: 'the new copies', changes: [{ what: 'Objects in the scene', from: String(api().layers.length - created.length), to: String(api().layers.length) }],
        undo: created.length ? async () => { await api().batchDelete(created, [], 'copies', { skipUndo: true, onTrash: t => { trash = t; } }); } : null };
    },
  },
  {
    id: 'object.mirror', name: 'Mirror objects', cat: 'objects', acts: ['mirror'],
    summary: 'Mirrors (flips) objects along x or z.',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'axis', type: 'choice', options: ['x', 'z'], def: 'x', label: 'Axis' }],
    match(frame, ctx) { const m = objMatch(frame, ctx, { base: 1.05 }); m.args.axis = frame.axis === 'z' || /\b(front|back|depth)\b/.test(frame.text) ? 'z' : 'x'; return m; },
    async run(args) {
      needScene(); const e = noTargets(args); if (e) return e;
      const before = [...(api().selectedIds || [])];
      api().selectIds(args.ids); await api().mirrorSelected(args.axis || 'x');
      return { text: `Mirrored ${namesOf(args.ids)} along ${args.axis || 'x'}.`, focus: args.ids, undo: async () => { api().selectIds(args.ids); await api().mirrorSelected(args.axis || 'x'); api().selectIds(before); } };
    },
  },
  {
    id: 'object.rename', name: 'Rename objects', cat: 'objects', acts: ['rename'],
    summary: 'Gives objects a new name (several get “name 1”, “name 2” …).',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'name', type: 'text', label: 'New name' }],
    match(frame, ctx) {
      if (!frame.name) return { score: 0.5, args: {}, why: 'No new name given (put it in quotes).' };
      const m = objMatch(frame, ctx, { base: 1.1 }); m.args.name = frame.name; return m;
    },
    async run(args) {
      needScene(); const e = noTargets(args); if (e) return e;
      if (!args.name) return { ok: false, text: 'What should the new name be? Put it in quotes: rename it "Lobby chair".' };
      const old = args.ids.map(id => ({ id, name: nameOf(id) }));
      const entries = args.ids.map((id, k) => ({ id, name: args.ids.length > 1 ? `${args.name} ${k + 1}` : args.name }));
      await api().batchRename(entries);
      return { text: `Renamed ${old.map(o => o.name).slice(0, 3).join(', ')}${old.length > 3 ? '…' : ''} to “${args.name}”${args.ids.length > 1 ? ' 1…' + args.ids.length : ''}.`, focus: args.ids, changes: old.slice(0, 8).map((o, k) => ({ what: 'Name', from: o.name, to: entries[k].name })), undo: () => api().batchRename(old) };
    },
  },
  {
    id: 'object.group', name: 'Put objects in a group', cat: 'objects', acts: ['group', 'assign', 'add', 'move', 'place', 'put'],
    summary: 'Puts objects in an object group (“put the chairs in the furniture group”), or changes their type (building, layout, assets, interior).',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'group', type: 'text', label: 'Group' }, { name: 'type', type: 'choice', options: ['', 'building', 'layout', 'asset', 'foliage', 'interior'], label: 'Type' }],
    match(frame, ctx) {
      const g = /\b(?:group|category)\s+(?:called\s+|named\s+)?["']?([\w -]+?)["']?$/.exec(frame.text) || /\bin(?:to)?\s+(?:the\s+)?["']?([\w -]+?)["']?\s+group\b/.exec(frame.text);
      const typeWord = Object.entries(L.TYPE_WORDS).find(([, ws]) => frame.object2?.words.some(w => ws.includes(w)));
      if (!g && !(typeWord && /\btype\b|\bas\b|\binto\b/.test(frame.text))) return null;
      const m = objMatch(frame, ctx, { base: 1.2 });
      if (g) m.args.group = g[1].trim(); else m.args.type = typeWord[0];
      return m;
    },
    async run(args) {
      needScene(); const e = noTargets(args); if (e) return e;
      const before = [...(api().selectedIds || [])], old = args.ids.map(id => ({ id, g: layerOf(id)?.object_group || '', t: layerOf(id)?.role }));
      api().selectIds(args.ids);
      if (args.type) await api().changeSelectedType(args.type);
      if (args.group) await api().moveSelectedToGroup(args.group);
      api().selectIds(before);
      return { text: args.type ? `${namesOf(args.ids)} ${args.ids.length === 1 ? 'is' : 'are'} now ${api().roleNames?.[args.type] || args.type}.` : `Put ${namesOf(args.ids)} in the group “${args.group}”.`, focus: args.ids, changes: old.slice(0, 6).map(o => ({ what: nameOf(o.id) + (args.type ? ' type' : ' group'), from: args.type ? o.t : o.g || '—', to: args.type || args.group })) };
    },
  },
  {
    id: 'object.replace', name: 'Replace objects', cat: 'objects', acts: ['replace'],
    summary: 'Replaces objects by copies of another object (“replace the chairs with the sofa”): each copy takes the place and turn of the one it replaces.',
    params: [{ name: 'ids', type: 'objects', label: 'Replace these' }, { name: 'with', type: 'objects', label: 'With' }],
    match(frame, ctx) {
      if (!frame.object2) return { score: 0.4, args: {}, why: 'Replace with what?' };
      const m = objMatch(frame, ctx, { base: 1.2 });
      const r = ctx.resolve(frame.object2, frame);
      if (!r.ids.length) return { score: 0.5, args: m.args, why: `Nothing matches “${frame.object2.text}”.` };
      m.args.with = [r.ids[0]]; m.args.withLabel = r.label;
      return m;
    },
    async run(args, ctx) {
      needScene(); const e = noTargets(args); if (e) return e;
      const src = args.with?.[0], sl = layerOf(src);
      if (!sl) return { ok: false, text: 'I could not find the object to replace them with.' };
      const THREE = ctx.THREE, sb = ctx.K.boxOf(src), sc = sb ? sb.getCenter(new THREE.Vector3()) : new THREE.Vector3(...sl.position);
      const created = [], targets = args.ids.filter(id => id !== src);
      for (const [k, id] of targets.entries()) {
        const tb = ctx.K.boxOf(id), tl = layerOf(id); if (!tl) continue;
        const tc = tb ? tb.getCenter(new THREE.Vector3()) : new THREE.Vector3(...tl.position);
        const wd = new THREE.Vector3(tc.x - sc.x, (tb && sb ? tb.min.y - sb.min.y : 0), tc.z - sc.z), d = localDelta(src, wd, ctx);
        api().selectIds([src]);
        const made = await api().duplicateSelectedItems([+d.x.toFixed(4), +d.y.toFixed(4), +d.z.toFixed(4)], { select: false });
        for (const c of made || []) { created.push(c.id); api().applyLayerEdit(c.id, { rotation_deg: +tl.rotation_deg || 0 }, { immediate: true }); }
        ctx.progress?.((k + 1) / targets.length);
      }
      let trash = null;
      await api().batchDelete(targets, [], 'replaced object(s)', { skipUndo: true, onTrash: t => { trash = t; } });
      api().selectIds(created);
      return { text: `Replaced ${plural(targets.length, 'object')} with copies of ${sl.name}.`, focus: created, focusLabel: 'the new ' + sl.name, changes: [{ what: 'Replaced', from: namesOf(targets, 3), to: `${created.length} × ${sl.name}` }],
        undo: async () => { await api().batchDelete(created, [], 'copies', { skipUndo: true }); if (trash) await api().restoreDeleted(trash); } };
    },
  },
  {
    id: 'object.shadow', name: 'Cast shadow on / off', cat: 'objects', acts: ['enable', 'disable', 'toggle', 'set', 'remove', 'delete', 'hide', 'show', 'add'],
    summary: 'Lets objects cast a shadow or not (rugs and other flat things often look and run better without).',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'on', type: 'bool', label: 'Cast a shadow', def: false }],
    match(frame, ctx) {
      if (!frame.concepts.includes('shadow')) return null;
      const t = frame.target ? { ...frame.target, words: frame.target.words.filter(w => !['shadow', 'cast'].includes(w)) } : null;
      // "turn off shadows" is the scene's shadows (a setting); only named objects, "its", "the selected" are objects
      if (!t || (!t.words.length && !t.pronoun && !t.selected && !t.all && !/\b(its|their)\b/.test(frame.text))) return null;
      const r = t.words.length || t.pronoun || t.selected || t.all ? ctx.resolve(t, frame) : { ids: api()?.selectedIds || [], how: 'selection', label: 'the selection' };
      if (!r.ids.length) return null;
      const on = ['enable', 'show', 'add'].includes(frame.act) || frame.onoff === true;
      return { score: 1.65, args: { ids: r.ids, on }, why: `Shadow ${on ? 'on' : 'off'} for ${r.label}.`, sure: true };
    },
    async run(args) {
      needScene(); const e = noTargets(args); if (e) return e;
      const changed = args.ids.filter(id => (layerOf(id)?.cast_shadow !== false) !== !!args.on);
      if (!changed.length) return { text: `They already ${args.on ? 'cast' : 'do not cast'} a shadow.` };
      await api().setSelectedCastShadow(!!args.on, changed);
      return { text: `${namesOf(changed)} ${args.on ? 'cast a shadow again' : 'no longer cast a shadow'}.`, focus: args.ids, changes: [{ what: plural(changed.length, 'object') + ' cast shadow', from: args.on ? 'off' : 'on', to: args.on ? 'on' : 'off' }], undo: () => api().setSelectedCastShadow(!args.on, changed) };
    },
  },
  {
    id: 'object.arrange', name: 'Line up / arrange objects', cat: 'objects', acts: ['arrange', 'align'],
    summary: 'Lines objects up in a row, a grid or a circle, or aligns them (same height, same x or z).',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'shape', type: 'choice', options: ['row', 'grid', 'circle', 'align-floor', 'align-x', 'align-z'], def: 'row', label: 'Shape' }, { name: 'spacing', type: 'number', label: 'Spacing (m, 0 = auto)', def: 0 }],
    match(frame, ctx) {
      const m = objMatch(frame, ctx, { base: 1.05 });
      const t = frame.text;
      m.args.shape = /circle|round|ring/.test(t) ? 'circle' : /grid|square/.test(t) ? 'grid' : frame.act === 'align' ? (frame.axis === 'x' ? 'align-x' : frame.axis === 'z' ? 'align-z' : 'align-floor') : 'row';
      const len = frame.values.find(v => v.unit === 'length'); if (len) m.args.spacing = len.num;
      return m;
    },
    async run(args, ctx) {
      needScene(); const e = noTargets(args); if (e) return e;
      const THREE = ctx.THREE, items = args.ids.map(id => ({ id, l: layerOf(id), b: ctx.K.boxOf(id) })).filter(x => x.l && x.b);
      if (!items.length) return { ok: false, text: 'I cannot see those objects.' };
      const all = unionBox(items.map(x => x.id), ctx), c = all.getCenter(new THREE.Vector3()), { right, fwd } = viewAxes(ctx);
      const sizes = items.map(x => x.b.getSize(new THREE.Vector3())), w = Math.max(...sizes.map(s => Math.max(s.x, s.z)));
      const step = +args.spacing > 0 ? +args.spacing : w * 1.25, n = items.length, patches = [];
      items.forEach((x, k) => {
        const bc = x.b.getCenter(new THREE.Vector3());
        let t = bc.clone(), floorY = x.b.min.y;
        if (args.shape === 'row') t = c.clone().addScaledVector(right, (k - (n - 1) / 2) * step);
        else if (args.shape === 'grid') { const cols = Math.ceil(Math.sqrt(n)), r = Math.floor(k / cols), q = k % cols; t = c.clone().addScaledVector(right, (q - (cols - 1) / 2) * step).addScaledVector(fwd, (r - (Math.ceil(n / cols) - 1) / 2) * step); }
        else if (args.shape === 'circle') { const R = Math.max(step, n * step / (2 * Math.PI)), a = k / n * Math.PI * 2; t = c.clone().add(new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R)); }
        else if (args.shape === 'align-floor') { floorY = all.min.y; }
        else if (args.shape === 'align-x') t.x = c.x; else if (args.shape === 'align-z') t.z = c.z;
        const wd = new THREE.Vector3(t.x - bc.x, (args.shape === 'align-floor' ? floorY - x.b.min.y : 0), t.z - bc.z);
        const d = localDelta(x.id, wd, ctx), p = x.l.position || [0, 0, 0];
        patches.push({ id: x.id, patch: { position: [p[0] + d.x, p[1] + d.y, p[2] + d.z].map(v => +v.toFixed(4)) } });
      });
      const undo = applyPoses(patches);
      return { text: `Arranged ${plural(n, 'object')} in a ${args.shape.replace('align-', 'line on ')}${args.shape.startsWith('align') ? '' : ', ' + fmt(step) + ' m apart'}.`, focus: args.ids, undo };
    },
  },
  {
    id: 'object.drop', name: 'Drop objects to the ground', cat: 'objects', acts: ['drop', 'place', 'lower', 'move', 'snap', 'align'],
    summary: 'Lets objects fall straight down onto what is under them (a floor, a table, the ground).',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }],
    match(frame, ctx) {
      if (/\b(drop|fall|land|snap)\b/.test(frame.text)) return objMatch(frame, ctx, { base: 1.2 });
      const hasGroundObj2 = frame.object2 && /^(the\s+|a\s+|an\s+|this\s+|that\s+)?(ground|floor)(\s+level)?$/i.test(frame.object2.text.trim());
      if (hasGroundObj2) return objMatch(frame, ctx, { base: 1.2 });
      const hasGroundWord = !frame.object2 && /\b(ground|floor)\b/.test(frame.text) && !frame.dir && !frame.coords && !(frame.target?.words || []).some(w => /^(ground|floor)$/.test(w));
      return hasGroundWord ? objMatch(frame, ctx, { base: 1.2 }) : null;
    },
    async run(args, ctx) {
      needScene(); const e = noTargets(args); if (e) return e;
      const THREE = ctx.THREE, world = window.rta3DView?.world, ray = new THREE.Raycaster(), patches = [], changes = [];
      const own = new Set(args.ids.flatMap(id => { const s = []; ctx.K.nodesOf(id).forEach(n => n.traverse(o => s.push(o))); return s; }));
      const meshes = []; world?.traverseVisible(o => { if (o.isMesh && !own.has(o) && !o.userData?.rta_runtime) meshes.push(o); });
      for (const id of args.ids) {
        const l = layerOf(id), b = ctx.K.boxOf(id); if (!l || !b) continue;
        const c = b.getCenter(new THREE.Vector3());
        ray.set(new THREE.Vector3(c.x, b.min.y + 0.01, c.z), new THREE.Vector3(0, -1, 0));
        const hit = ray.intersectObjects(meshes, false)[0];
        const floor = hit ? hit.point.y : 0, dy = floor - b.min.y;
        if (Math.abs(dy) < 1e-4) continue;
        const d = localDelta(id, new THREE.Vector3(0, dy, 0), ctx), p = l.position || [0, 0, 0];
        const next = [p[0] + d.x, p[1] + d.y, p[2] + d.z].map(v => +v.toFixed(4));
        patches.push({ id, patch: { position: next } }); changes.push({ what: `${l.name} height`, from: fmt(b.min.y), to: fmt(floor) });
      }
      if (!patches.length) return { text: 'They are already standing on something.' };
      return { text: `Dropped ${namesOf(patches.map(p => p.id))} onto what is under ${patches.length === 1 ? 'it' : 'them'}.`, changes, focus: args.ids, undo: applyPoses(patches) };
    },
  },
  {
    id: 'object.edit', name: 'Open the object editor', cat: 'objects', anyAct: true, acts: ['edit', 'open', 'switch', 'show'],
    summary: 'Opens the object editor (Edit mode, UV, Materials, Material package) for an object or switches its tab (“edit the house”, “open the uv editor for the house”, “open materials in the object editor”, “open material package for the tower”).',
    params: [{ name: 'ids', type: 'objects', label: 'Object' }, { name: 'tab', type: 'choice', options: ['edit', 'uv', 'materials', 'package'], def: 'edit', label: 'Tab' }],
    match(frame, ctx) {
      if (frame.kind === 'question') return null;
      const t = String(frame.text || '').toLowerCase();
      const raw = String(ctx?.parsed?.text || t).toLowerCase();
      const s = t + ' ' + raw;
      const tab = /\b(uvs?|unwrap|udim)\b/.test(s) ? 'uv'
        : /\b(?:material\s+)?packages?\b|\bpkg\b/.test(s) ? 'package'
        : /\bmaterials?\b/.test(s) ? 'materials'
        : 'edit';
      const namedEditor = /\b(object\s+editor|uv\s+editor|edit\s+mode|material\s+package)\b/.test(s);
      const oeOpen = !!document.querySelector('dialog.oe-dialog[open] .oe-tab');
      if (['create', 'make', 'build', 'generate', 'design', 'model', 'produce', 'craft'].includes(frame.act) && !namedEditor) return null;
      const openVerb = /\b(edit|open|switch|show|view|inspect)\b/.test(s);
      if (!['edit'].includes(frame.act) && !namedEditor && !(oeOpen && (tab !== 'edit' || /\bedit\b/.test(s))) && !/\b(edit|editor|mesh|uvs?|udim|vertices|edges|faces)\b/.test(s) && !(tab === 'materials' && openVerb && frame.target && /\b(for|of|in)\b/.test(s))) return null;
      if (oeOpen && (namedEditor || !frame.target?.words?.filter(w => !['object', 'editor', 'uv', 'mode', 'tab', 'material', 'package'].includes(w)).length)) {
        return { score: 1.92, args: { ids: [], tab }, sure: true, why: `Object editor → ${tab} tab.` };
      }
      // Try target first; if target was "uv editor"/"object editor", resolve object2 or current selection/focus
      let m = objMatch(frame, ctx, { base: namedEditor || tab === 'uv' || tab === 'package' ? 1.92 : 1.05 });
      if (frame.object2) {
        const r2 = ctx.resolve(frame.object2, frame);
        if (r2.ids.length && (!m?.args?.ids?.length || /^(object|editor|uv|material|package|tab|mode)+$/.test((frame.target?.words || []).join('')))) {
          m = { score: 1.92, args: { ids: r2.ids, targetLabel: r2.label, tab }, sure: true, why: `Object editor (${tab}) for ${r2.label}.` };
        }
      }
      if ((!m || !m.args?.ids?.length) && namedEditor) {
        const sel = ctx.K?.sceneAPI?.selectedIds || [], foc = ctx.memory?.focus || [];
        const fallback = sel.length ? sel : foc;
        if (fallback.length) return { score: 1.92, args: { ids: [fallback[0]], tab }, sure: true, why: `Object editor → ${tab}.` };
      }
      if (!m) return null;
      return { ...m, score: namedEditor ? Math.max(m.score, 1.92) : m.score, args: { ...m.args, tab }, sure: m.sure || namedEditor };
    },
    async run(args) {
      const tabLabels = { edit: 'Edit mode', uv: 'UV', materials: 'Materials', package: 'Material package' };
      const tab = tabLabels[args.tab] ? args.tab : 'edit';
      const existing = document.querySelector('dialog.oe-dialog[open]');
      if (existing && !args.ids?.length) {
        const btn = existing.querySelector(`.oe-tab[data-tab="${tab}"]`);
        if (btn) { btn.click(); return { text: `Switched Object editor to ${tabLabels[tab]}.` }; }
      }
      needScene(); const e = noTargets(args); if (e) return e;
      api().selectIds([args.ids[0]]);
      const tabBtn = document.querySelector('.tabs .tab[data-tab="view3d"]'); tabBtn?.click();
      const ok = api().openEditorForSelected(tab);
      return ok ? { text: `Opened the object editor (${tabLabels[tab]}) for ${nameOf(args.ids[0])}.`, focus: [args.ids[0]] } : { ok: false, text: 'That object cannot be opened in the editor.' };
    },
  },
];
