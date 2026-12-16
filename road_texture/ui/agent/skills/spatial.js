// Spatial geometry & goal-planning skills:
//   - spatial.placeClear : place object(s) cleanly without overlapping others, with clearance & sun/shade preference
//   - spatial.sightline  : check or fix camera sightline so nothing blocks the target object
//   - spatial.overlaps   : audit scene for overlapping/colliding or floating objects
//   - goal.run           : execute high-level multi-step goals ("optimize scene for 60 fps", "stage a golden hour hero shot", "audit the scene")

import * as SP from '../spatial.js';
import { matchGoal, planGoal } from '../goals.js';
import { fmt, plural } from './registry.js';

const api = () => window.rtaSceneAPI;
const whole = (frame, ctx) => String(ctx?.parsed?.text || frame.text || '').toLowerCase();

function boxToPlain(b) {
  return b ? { min: { x: b.min.x, y: b.min.y, z: b.min.z }, max: { x: b.max.x, y: b.max.y, z: b.max.z } } : null;
}

function sceneBoxes(ctx, excludeIds = []) {
  const skip = new Set(excludeIds.map(String));
  const out = [];
  for (const l of api()?.layers || []) {
    if (!l || l.visible === false || skip.has(String(l.id))) continue;
    const b = ctx.K.boxOf(l.id);
    if (b) out.push({ id: l.id, name: l.name || l.id, role: l.role, layer: l, box: boxToPlain(b) });
  }
  return out;
}

function currentSunDir() {
  const preset = document.querySelector('[data-time3d][aria-pressed="true"]')?.dataset.time3d || 'day';
  return SP.sunDirection(preset);
}

export const spatialSkills = [
  // ================================================================== spatial.placeClear
  {
    id: 'spatial.placeClear',
    name: 'Place without collisions / in shade',
    cat: 'objects',
    acts: ['place', 'put', 'move', 'relocate', 'position', 'find'],
    summary: 'Places an object in a collision-free clear spot near another object or in sunlight/shade (“put the bench in a clear spot with 1.5 m clearance”, “place the bench in the shade of the tower”, “put the bench near the house without hitting the garage”).',
    params: [
      { name: 'ids', type: 'objects', label: 'Objects' },
      { name: 'ref', type: 'objects', label: 'Anchor (optional)' },
      { name: 'clearance', type: 'number', label: 'Clearance (m)', def: 0.8 },
    ],
    match(frame, ctx) {
      if (frame.kind === 'question') return null;
      const t = whole(frame, ctx);
      const wantsClear = /\b(clear\s+spot|without\s+(?:hitting|touching|overlapping|colliding|blocking)|clearance|no\s+overlap|non[- ]?overlap|free\s+space)\b/.test(t);
      const wantsShade = /\b(in\s+(?:the\s+)?shade|shaded|in\s+(?:the\s+)?sun(?:light)?|sunny\s+spot)\b/.test(t);
      if (!wantsClear && !wantsShade) return null;

      const tg = ctx.targets(frame);
      if (tg.ask) return { score: 1.85, args: {}, ask: { ...tg.ask, slot: 'ids' } };
      if (!tg.ids?.length) return null;
      const ref = frame.object2 ? ctx.resolve(frame.object2, frame) : { ids: [] };
      const len = frame.values?.find(v => v.unit === 'length');
      const preferSun = /\bin\s+(?:the\s+)?shade|shaded\b/.test(t) ? false : /\bin\s+(?:the\s+)?sun(?:light)?|sunny\b/.test(t) ? true : null;
      return {
        score: 1.9,
        args: {
          ids: tg.ids,
          targetLabel: tg.label,
          refIds: ref.ids || [],
          clearance: len ? Math.max(0.1, len.num) : 0.8,
          targetGap: len ? len.num : null,
          preferSun,
        },
        sure: true,
        why: `Find collision-free spot${preferSun === false ? ' in shade' : preferSun === true ? ' in sunlight' : ''} (${len ? len.num + ' m' : '0.8 m'} clearance).`,
      };
    },
    async run(args, ctx) {
      if (!api()?.current) return { ok: false, text: 'Open a scene first.' };
      if (!args.ids?.length) return { ok: false, text: 'Which object should I place?' };

      const id = args.ids[0];
      const l = api().layers.find(x => x.id === id);
      const subBox = boxToPlain(ctx.K.boxOf(id));
      if (!l || !subBox) return { ok: false, text: 'I cannot measure that object right now.' };

      const ancId = args.refIds?.[0];
      const ancBox = ancId ? boxToPlain(ctx.K.boxOf(ancId)) : null;
      const obstacles = sceneBoxes(ctx, [id]);
      const sol = SP.findClearSpot(subBox, ancBox, obstacles, {
        clearance: args.clearance ?? 0.8,
        targetGap: args.targetGap,
        preferSun: args.preferSun,
        sunDir: currentSunDir(),
      });
      if (!sol.found) return { ok: false, text: sol.reason || 'No collision-free space found nearby.' };

      const prevPose = { position: [...(l.position || [0, 0, 0])] };
      const nextPos = [
        +(prevPose.position[0] + sol.delta[0]).toFixed(4),
        +(prevPose.position[1] + sol.delta[1]).toFixed(4),
        +(prevPose.position[2] + sol.delta[2]).toFixed(4),
      ];
      api().applyLayerEdit(id, { position: nextPos }, { immediate: true });
      window.rta3DView?.invalidate?.();
      const shadeNote = args.preferSun === false ? (sol.shaded ? `, shaded by ${sol.caster || 'an obstacle'}` : ' (no shade available nearby, picked clearest spot)')
        : args.preferSun === true ? (!sol.shaded ? ', in direct sun' : ' (closest sunlit-preferring spot)') : '';
      return {
        text: `Placed ${l.name} at ${fmt(nextPos)} with at least ${fmt(sol.minClearance, 2)} m clearance${shadeNote}.`,
        focus: [id],
        changes: [{ what: `${l.name} position`, from: fmt(prevPose.position), to: fmt(nextPos) }],
        undo: () => { api().applyLayerEdit(id, { position: prevPose.position }, { immediate: true }); window.rta3DView?.invalidate?.(); },
      };
    },
  },

  // ================================================================== spatial.sightline
  {
    id: 'spatial.sightline',
    name: 'Unobstructed camera sightline',
    cat: 'camera',
    acts: ['frame', 'focus', 'look', 'view', 'find', 'check', 'show'],
    kinds: ['command', 'question'],
    summary: 'Checks whether obstacles block the camera’s view of an object, or moves the camera to an unobstructed vantage (“frame the tower without anything blocking the view”, “is anything blocking the view of the house?”).',
    params: [{ name: 'ids', type: 'objects', label: 'Target object' }, { name: 'move', type: 'bool', label: 'Move camera', def: true }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      const isSight = /\b(sightline|unobstructed|unblocked|blocking\s+(?:the\s+)?view|nothing\s+blocking|clear\s+(?:angle|vantage|shot|view)|obstruct(?:ed|ing)?)\b/.test(t);
      if (!isSight) return null;
      let tg = ctx.targets(frame);
      if ((!tg.ids?.length || tg.ask) && frame.object2) {
        const tg2 = ctx.resolve(frame.object2, frame);
        if (tg2.ids?.length) tg = tg2;
      }
      const isCheckOnly = frame.kind === 'question' || /\b(is anything|check if|check whether)\b/.test(t);
      return {
        score: 1.92,
        args: { ids: tg.ids || [], targetLabel: tg.ids?.length ? tg.label : '', move: !isCheckOnly },
        sure: true,
        why: isCheckOnly ? 'Check camera sightline blockers.' : 'Find & move to unobstructed camera vantage.',
      };
    },
    async run(args, ctx) {
      const view = window.rta3DView, ctrl = window.view3dControl;
      const cam = view?.camera, controls = view?.controls;
      if (!cam || !controls) return { ok: false, text: 'Open the 3D tab once first.' };

      const targetIds = args.ids?.length ? args.ids
        : (api()?.selectedIds?.length ? api().selectedIds : (api()?.layers?.slice(0, 1).map(l => l.id) || []));
      if (!targetIds.length) return { ok: false, text: 'No scene objects to frame.' };

      const box = new ctx.THREE.Box3();
      for (const id of targetIds) { const b = ctx.K.boxOf(id); if (b) box.union(b); }
      if (box.isEmpty()) return { ok: false, text: 'Those objects have no visible 3D bounds.' };
      const plainBox = boxToPlain(box);
      const obstacles = sceneBoxes(ctx, targetIds);
      const curCenter = box.getCenter(new ctx.THREE.Vector3());
      const curCheck = SP.checkSightline(cam.position.toArray(), curCenter.toArray(), obstacles);

      if (!args.move) {
        return {
          text: curCheck.clear
            ? `Sightline to ${args.targetLabel || 'target'} is clear (${curCheck.distance} m).`
            : `Sightline is blocked by ${curCheck.blockers.map(b => `${b.name} (${b.dist} m)`).join(', ')}.`,
          answer: true,
        };
      }

      const best = SP.bestCameraVantage(plainBox, obstacles, { fovDeg: cam.fov || 50, preferredPos: cam.position.toArray() });
      if (!best) return { ok: false, text: 'Could not find a camera vantage.' };
      const p0 = cam.position.toArray(), t0 = controls.target.toArray();
      ctrl?.view?.(best.pos, best.target);
      view.invalidate?.();
      return {
        text: best.clear
          ? `Moved camera to a clear sightline (${best.azimDeg}° azimuth, ${best.elevDeg}° elevation).`
          : `Moved camera to the clearest angle (${best.blockers.length} minor blocker(s)).`,
        focus: targetIds,
        changes: [{ what: 'Camera vantage', from: curCheck.clear ? 'clear' : `blocked (${curCheck.blockers.length})`, to: best.clear ? `clear (${best.azimDeg}°)` : 'best available' }],
        undo: () => { ctrl?.view?.(p0, t0); view.invalidate?.(); },
      };
    },
  },

  // ================================================================== spatial.overlaps
  {
    id: 'spatial.overlaps',
    name: 'Check overlapping & floating objects',
    cat: 'analysis',
    acts: ['check', 'analyze', 'find', 'detect', 'inspect', 'audit', 'list'],
    kinds: ['command', 'question'],
    summary: 'Audits the scene for colliding/overlapping objects and objects floating above the ground (“check for overlapping objects”, “which objects are floating?”).',
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (!/\b(overlap(?:ping)?|collid(?:e|ing)|collision|intersect(?:ing)?|floating|above\s+the\s+ground|spatial\s+audit)\b/.test(t)) return null;
      return { score: 1.9, args: {}, sure: true, why: 'Run 3D spatial overlap & grounding check.' };
    },
    async run(args, ctx) {
      if (!api()?.current) return { ok: false, text: 'No scene is open.' };
      const items = sceneBoxes(ctx);
      const diag = SP.sceneDiagnostics(items, { groundY: 0 });
      if (diag.healthy) {
        return { text: `Spatial check clean: ${diag.total} visible objects inspected — 0 overlaps, 0 floating objects.`, answer: true };
      }
      const lines = [];
      if (diag.overlaps.length) {
        lines.push(`Overlaps (${diag.overlaps.length}): ` + diag.overlaps.slice(0, 5).map(o => `${o.a.name} ↔ ${o.b.name} (${o.penetration} m)`).join('; ') + '.');
      }
      if (diag.floating.length) {
        lines.push(`Floating (${diag.floating.length}): ` + diag.floating.slice(0, 5).map(f => `${f.name} (+${f.heightAboveGround} m)`).join('; ') + '.');
      }
      const focusIds = [...new Set([...diag.overlaps.map(o => o.a.id), ...diag.floating.map(f => f.id)])].slice(0, 6);
      return { text: lines.join('\n'), answer: true, focus: focusIds };
    },
  },

  // ================================================================== goal.run
  {
    id: 'goal.run',
    name: 'Multi-step goal playbook',
    cat: 'program',
    anyAct: true,
    acts: ['optimize', 'stage', 'prepare', 'setup', 'audit', 'make', 'run', 'create', 'check'],
    summary: 'Plans and runs multi-step goals based on live scene state (“optimize the scene for 60 fps”, “stage a golden hour hero shot”, “audit the scene”).',
    params: [{ name: 'goal', type: 'text', label: 'Goal', def: 'optimize_fps', options: ['optimize_fps', 'stage_hero_shot', 'audit_scene'] }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      const g = matchGoal(t);
      if (!g) return null;
      return { score: 1.95, args: { goal: g.id, text: t }, sure: true, why: `Goal playbook: ${g.name}.` };
    },
    async run(args, ctx) {
      const K = ctx.K;
      const triText = document.getElementById('statTriangles')?.textContent || '0';
      const triCount = parseInt(triText.replace(/[^\d]/g, ''), 10) || 0;
      const ctls = K.scanControls();
      const meshCtl = ctls.find(c => /meshlet/i.test(c.label) && c.kind === 'checkbox');
      const heroIds = [...(api()?.selectedIds || [])];
      if (!heroIds.length) {
        const bldg = (api()?.layers || []).find(l => l.visible !== false && l.role === 'building') || (api()?.layers || [])[0];
        if (bldg) heroIds.push(bldg.id);
      }
      const state = {
        timeNow: document.querySelector('[data-time3d][aria-pressed="true"]')?.dataset.time3d || 'day',
        triCount,
        speedFlags: { meshlets: meshCtl ? !!K.valueOf(meshCtl) : false },
        heroIds,
      };
      const plan = planGoal(args.goal || 'optimize_fps', args.text || '', state);
      if (!plan) return { ok: false, text: `Unknown goal “${args.goal}”.` };

      const logs = [];
      const undos = [];
      const allChanges = [];
      let lastImage = null;

      for (const step of plan.steps) {
        const sk = ctx.skills.get(step.skill);
        if (!sk) continue;
        ctx.progress?.(step.why, logs.length / Math.max(1, plan.steps.length));
        const r = await sk.run(step.args || {}, ctx);
        logs.push(`• **${sk.name}**: ${r?.text || 'done'}`);
        if (Array.isArray(r?.changes)) allChanges.push(...r.changes);
        if (r?.image) lastImage = r.image;
        if (typeof r?.undo === 'function') undos.push(r.undo);
      }

      return {
        text: `Goal complete — **${plan.goal.name}** (${logs.length} step${logs.length === 1 ? '' : 's'}):\n${logs.join('\n')}`,
        changes: allChanges.slice(0, 10),
        image: lastImage,
        value: lastImage,
        undo: undos.length ? async () => { for (const u of undos.reverse()) await u(); } : null,
      };
    },
  },
];
