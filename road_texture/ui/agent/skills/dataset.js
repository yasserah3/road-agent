// Phase 3 skills — using what Phase 2 learned from the Texture Agent dataset:
//   1. dataset.material : Build a real PBR material (BaseColor, DirectX→OpenGL Normal, Roughness, Height, AO, Metallic, Specular)
//                         with optional variations ("like this but rougher", "a darker brick") and assign it in the Object editor.
//   2. dataset.relight  : Relight the 3D scene to match a learned light study ("light it like the golden hour study").
//   3. dataset.enhance  : Enhance/relight a render using its passes (Albedo, Lighting, AO, Depth) toward the dataset's Architecture look.
//   4. dataset.model    : Carve a rough 3D placeholder massing model from a six-view dataset sheet and import it into the scene.
//   5. dataset.export   : Export a render's passes as NN_<Channel>.png + .txt and 00_Prompt.txt in the dataset layout.
//   6. dataset.compare  : Compare a render or material with learned dataset categories ("which category does this render look like?").

import { renderImageResult, makeRender, loadPasses } from './render.js';
import { saveRender, passUrl, imageDataOf, pngOf, DEFAULT_PASSES } from '../passes.js';
import * as IO from '../image-ops.js';
import { fmt, plural } from './registry.js';
import { senseOf } from '../senses.js';

const apiJson = async (url, opt = {}) => {
  const r = await fetch(url, {
    ...opt,
    headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) },
    body: opt.body && typeof opt.body !== 'string' ? JSON.stringify(opt.body) : opt.body,
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d.detail === 'string' ? d.detail : `Server error (${r.status}).`);
  return d;
};

const sapi = () => window.rtaSceneAPI;
const whole = (frame, ctx) => String(ctx?.parsed?.text || frame.text || '').toLowerCase();
const openTraining = { label: 'Open Training', skill: 'training.open', args: {} };

function lastRenderId(ctx) {
  const own = ctx?.memory?.own?.renders || [];
  if (own.length) return own[own.length - 1];
  for (const m of ctx?.memory?.inherited || []) if (m.renders?.length) return m.renders[m.renders.length - 1];
  return null;
}
function rememberRender(ctx, rid) {
  const list = (ctx.memory.own.renders = ctx.memory.own.renders || []);
  list.push(rid);
  if (list.length > 30) list.splice(0, list.length - 30);
}

// Extract variation sliders from plain English ("darker brick", "like this but rougher", "more metallic")
function parseVariations(text) {
  const t = String(text || '').toLowerCase();
  const out = {};
  if (/\b(rougher|more rough|less glossy|more matte)\b/.test(t)) out.roughness_delta = 0.22;
  else if (/\b(glossier|shinier|smoother|less rough|more glossy)\b/.test(t)) out.roughness_delta = -0.22;
  if (/\b(more metallic|more metal|metallic)\b/.test(t) && !/\bnon[- ]?metallic\b/.test(t)) out.metallic_delta = 0.35;
  else if (/\b(less metallic|non[- ]?metallic)\b/.test(t)) out.metallic_delta = -0.35;
  if (/\b(darker|deep(er)?)\b/.test(t)) out.lightness = -0.28;
  else if (/\b(lighter|brighter|paler)\b/.test(t)) out.lightness = 0.28;
  if (/\b(warmer)\b/.test(t)) out.warmth = 0.25;
  else if (/\b(cooler|colder)\b/.test(t)) out.warmth = -0.25;
  if (/\b(more saturated|richer|more vivid)\b/.test(t)) out.saturation = 0.25;
  else if (/\b(less saturated|desaturated|more muted|washed out)\b/.test(t)) out.saturation = -0.25;
  return out;
}

// Extract dataset material search query and optional day number ("a Terrazzo from day 12" -> { query: "terrazzo", day: 12 })
function parseMaterialQuery(frame, ctx, matchedIds = []) {
  const raw = whole(frame, ctx);
  const dayM = raw.match(/\bday\s*0*(\d{1,4})\b/i);
  const day = dayM ? +dayM[1] : null;
  const variation = parseVariations(raw);
  const isFollowUp = !!(ctx?.memory?.own?.lastDatasetMaterial && /\b(like this|same material|that material|make it)\b/.test(raw) && Object.keys(variation).length);
  const k = ctx?.K?.training;
  const drop = new Set(['make', 'use', 'apply', 'put', 'set', 'give', 'paint', 'change', 'like', 'the', 'a', 'an', 'on', 'to', 'for', 'of', 'from', 'in', 'with', 'but', 'and', 'dataset', 'data', 'learned', 'training', 'material', 'materials', 'texture', 'textures', 'surface', 'this', 'that', 'it', 'rougher', 'glossier', 'shinier', 'smoother', 'darker', 'lighter', 'brighter', 'paler', 'warmer', 'cooler', 'colder', 'more', 'less', 'metallic', 'matte', 'glossy', 'day', 'object', 'objects']);
  // Drop only words belonging to the matched target scene objects (never material words like concrete/terrazzo)
  for (const id of matchedIds) {
    const l = ctx?.K?.layer?.(id) || ctx?.K?.layers?.().find(x => x.id === id);
    for (const w of l?._agWords || String(l?.name || '').toLowerCase().split(/\W+/)) {
      if (w) drop.add(w.toLowerCase());
    }
  }
  const words = raw.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !/^\d+$/.test(w) && !drop.has(w));
  let query = words.join(' ');
  if (!query && k?.trainCats) {
    for (const w of raw.split(/\W+/)) {
      const cat = ctx.K.trainingCategory?.(w);
      if (cat?.c?.kind === 'material') { query = cat.name; break; }
    }
  }
  if (!query && isFollowUp) {
    query = ctx.memory.own.lastDatasetMaterial.query || '';
  }
  return { query, day, variation, isFollowUp };
}

function bestLightPreset(K, text) {
  const presets = K?.training?.light_presets || {};
  const t = String(text || '').toLowerCase();
  const direct = K?.trainingPreset?.(t);
  if (direct) return direct;
  const ws = new Set(t.split(/[^a-z0-9]+/).filter(w => w.length > 1));
  let best = null, bestScore = 0;
  for (const [key, p] of Object.entries(presets)) {
    const pWords = String(p.name || key).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const hits = pWords.filter(w => ws.has(w)).length;
    if (!hits) continue;
    const sc = hits + hits / Math.max(1, pWords.length);
    if (sc > bestScore) { bestScore = sc; best = { key, ...p }; }
  }
  return best;
}

function liveTime() { return document.querySelector('[data-time3d][aria-pressed="true"]')?.dataset.time3d || 'day'; }
function ensure3DTab() { if (!window.rta3DView?.renderer) document.querySelector('.tabs .tab[data-tab="view3d"]')?.click(); }
function setControlRaw(K, id, val) {
  const ctl = K.scanControls().find(c => c.id === id);
  if (!ctl) return null;
  const prev = K.valueOf(ctl);
  const res = K.setValue(ctl, val);
  return { ctl, prev, next: res?.to ?? val };
}

export const datasetSkills = [
  // ================================================================== 1. PBR materials from dataset
  {
    id: 'dataset.material',
    name: 'Material from the dataset',
    cat: 'materials',
    anyAct: true,
    acts: ['make', 'apply', 'use', 'paint', 'change', 'set', 'create', 'texture', 'place', 'put', 'look', 'want', 'adjust', 'darken', 'brighten', 'warm', 'cool', 'give', 'replace'],
    summary: 'Builds a real PBR material (BaseColor, Normal DirectX→OpenGL, Roughness, Height, AO, Metallic) from a dataset set and puts it on objects through the Object editor (“make the wall concrete like the dataset”, “use a Terrazzo from day 12 on the floor”, “like this but rougher”).',
    params: [
      { name: 'ids', type: 'objects', label: 'Objects' },
      { name: 'query', type: 'text', label: 'Material / words' },
      { name: 'day', type: 'number', label: 'Day (optional)' },
    ],
    match(frame, ctx) {
      if (frame.kind === 'question') return null;
      const t = whole(frame, ctx);
      if (/\b(export|render|model|sheet|six[- ]view|wireframe|light study|relight)\b/.test(t) && !/\bmaterial\b/.test(t)) return null;

      let tg = ctx.targets(frame);
      if (!tg.ids?.length && frame.object2) {
        const tg2 = ctx.resolve(frame.object2, frame);
        if (tg2?.ids?.length) tg = tg2;
      }
      const ids = tg.ids?.length ? tg.ids : (ctx.memory?.own?.lastDatasetMaterial?.ids || []);
      const targetLabel = tg.ids?.length ? tg.label : (ids.length ? 'the last objects' : tg.label);
      const { query, day, variation, isFollowUp } = parseMaterialQuery(frame, ctx, ids);
      const likeThisVar = /\blike\s+this\b/i.test(t) && Object.keys(variation || {}).length > 0;
      const explicitDs = /\b(dataset|data set|from day\s*\d+)\b/.test(t) || (day != null && /\b(from|day)\b/.test(t));
      const catHit = query && ctx?.K?.trainingCategory?.(query.split(/\s+/)[0])?.c?.kind === 'material';
      if (!explicitDs && !isFollowUp && !likeThisVar && !(catHit && /\b(like the|from|dataset)\b/.test(t))) return null;

      if (tg.ask && !tg.ids?.length) return { score: 1.75, args: { query, day, variation }, ask: { ...tg.ask, slot: 'ids' } };
      return {
        score: explicitDs || isFollowUp || likeThisVar ? 1.92 : 1.55,
        args: { ids, targetLabel, query, day, variation },
        sure: !!(ids.length && (query || isFollowUp)),
        why: `Dataset PBR material “${query || 'best match'}”${day != null ? ` (day ${day})` : ''} on ${targetLabel || 'selection'}.`,
      };
    },
    async run(args, ctx) {
      const K = ctx.K;
      await K.loadTraining?.();
      if (!K.training?.sets) {
        return { ok: false, text: 'I have not trained on any dataset yet. Open Training and run training first.', offer: openTraining };
      }
      const ids = args.ids?.length ? args.ids : [...(sapi()?.selectedIds || [])];
      if (!ids.length) return { ok: false, text: 'Which objects should get this material? Select or name them first.' };

      const prevVar = (ctx.memory.own.lastDatasetMaterial && ctx.memory.own.lastDatasetMaterial.query === args.query)
        ? (ctx.memory.own.lastDatasetMaterial.variation || {})
        : {};
      const mergedVar = {};
      for (const k of ['roughness_delta', 'metallic_delta', 'lightness', 'saturation', 'warmth', 'hue_deg']) {
        const val = (prevVar[k] || 0) + (args.variation?.[k] || 0);
        if (Math.abs(val) > 1e-4) mergedVar[k] = Math.max(-0.9, Math.min(0.9, val));
      }

      const built = await apiJson('/api/agent/phase3/material', {
        method: 'POST',
        body: { query: args.query || '', day: args.day, ...mergedVar },
      });
      const mat = built.material;
      const undoRecords = [];
      let assignedSlots = 0;

      for (const lid of ids) {
        const layer = K.layer?.(lid) || K.layers?.().find(x => x.id === lid);
        const oid = layer?.object?.id;
        if (!oid) continue;
        const catalog = await apiJson(`/api/objects/${encodeURIComponent(oid)}/materials`);
        let rev = catalog.revision;
        for (const s of catalog.slots || []) {
          undoRecords.push({ oid, slot: s.id, prev: s.replacement || null });
          const updated = await apiJson(`/api/objects/${encodeURIComponent(oid)}/materials/${s.id}`, {
            method: 'POST',
            body: { material_id: mat.id, revision: rev },
          });
          rev = updated.revision;
          assignedSlots++;
          await window.applySceneMaterialFromObject?.({ objectId: oid, slot: s.id, originalKey: s.original_key, all: false }).catch(() => false);
        }
        if (!catalog.slots?.length || !(await window.applySceneMaterialFromObject?.({ objectId: oid, slot: catalog.slots[0]?.id, all: false }).catch(() => false))) {
          await window.reloadSceneObject?.(oid).catch(() => {});
        }
      }

      ctx.memory.own.lastDatasetMaterial = { query: args.query || built.set.category, variation: mergedVar, ids, materialId: mat.id };
      const chList = built.channels.map(c => c.replace('_', ' ')).join(', ');
      const convNote = built.normal_converted_from === 'directx' ? ' (DirectX normal inverted to OpenGL)' : '';
      return {
        text: `Applied dataset material “${mat.name}” (${chList}${convNote}) from ${built.set.domain} › ${built.set.category.replace(/_/g, ' ')} to ${args.targetLabel || plural(ids.length, 'object')} (${plural(assignedSlots, 'slot')}). Saved via Object editor Materials.`,
        focus: ids,
        changes: [
          { what: 'Dataset set', from: '—', to: built.set.name },
          { what: 'Library material', from: 'original', to: mat.name },
          { what: 'Channels', from: '—', to: chList },
        ],
        undo: undoRecords.length ? async () => {
          for (const rec of undoRecords) {
            const cat = await apiJson(`/api/objects/${encodeURIComponent(rec.oid)}/materials`).catch(() => null);
            if (!cat) continue;
            await apiJson(`/api/objects/${encodeURIComponent(rec.oid)}/materials/${rec.slot}`, {
              method: 'POST',
              body: { material_id: rec.prev, revision: cat.revision },
            }).catch(() => {});
            await window.reloadSceneObject?.(rec.oid).catch(() => {});
          }
        } : null,
      };
    },
  },

  // ================================================================== 2. Relight from light study
  {
    id: 'dataset.relight',
    name: 'Relight with light study',
    cat: 'light',
    acts: ['relight', 'light', 'illuminate', 'set', 'apply', 'use', 'make', 'change', 'time', 'look'],
    summary: 'Relights the 3D view using a learned light study from the dataset (“light it like the golden hour study”, “relight with night study and warm lamps”).',
    params: [{ name: 'study', type: 'text', label: 'Light study' }],
    match(frame, ctx) {
      if (frame.kind === 'question') return null;
      const t = whole(frame, ctx);
      const hasStudy = /\b(light\s+stud(?:y|ies)|stud(?:y|ies))\b/.test(t);
      const hasRelight = frame.act === 'relight' || /\brelight\b/.test(t) || (/\bdataset\b/.test(t) && /\b(light|lighting|sun|lamps?|golden|night|dawn|noon)\b/.test(t));
      if (!hasStudy && !hasRelight) return null;
      if (/\b(render|enhance|grade|passes)\b/.test(t)) return null;
      const study = bestLightPreset(ctx?.K, t);
      return {
        score: hasStudy ? 1.92 : 1.75,
        args: { study: study?.key || '', warmLamps: /\bwarm\s+lamps?\b|\blamps?\b/.test(t), raw: t },
        sure: true,
        why: `Relight using learned light study${study ? ` “${study.name}”` : ''}.`,
      };
    },
    async run(args, ctx) {
      const K = ctx.K;
      await K.loadTraining?.();
      const presets = K.training?.light_presets || {};
      const keys = Object.keys(presets);
      if (!keys.length) {
        return { ok: false, text: 'No light studies have been learned from the dataset yet. Open Training to learn light studies first.', offer: openTraining };
      }
      const p = presets[args.study] || bestLightPreset(K, args.raw || args.study) || presets[keys[0]];
      ensure3DTab();
      const beforeTime = liveTime();
      const low = String(p.name || p.key || '').toLowerCase();
      const baseTime = /\b(night|midnight|blue)\b/.test(low) || (p.brightness ?? 0.3) < 0.08 ? 'night'
        : /\b(dawn|sunrise|morning)\b/.test(low) ? 'dawn'
        : /\b(golden|sunset|dusk|evening|2700k|3000k)\b/.test(low) || (p.cct && p.cct < 4200) ? 'golden'
        : 'day';

      document.querySelector(`[data-time3d="${baseTime}"]`)?.click();
      const undos = [() => document.querySelector(`[data-time3d="${beforeTime}"]`)?.click()];
      const changes = [{ what: 'Time preset', from: beforeTime, to: baseTime }];

      // Tune Sun strength, Exposure, and Warmth from the learned study statistics
      const targetSun = Math.round(Math.max(0, Math.min(180, (p.brightness ?? 0.25) * 320)));
      const sunRes = setControlRaw(K, 'sunStrength', targetSun);
      if (sunRes) {
        changes.push({ what: 'Sun strength', from: `${sunRes.prev} %`, to: `${sunRes.next} %` });
        undos.push(() => K.setValue(sunRes.ctl, sunRes.prev, { raw: true }));
      }
      const targetWarmth = Math.round(Math.max(-60, Math.min(80, (p.warmth ?? 0) * 140)));
      const warmRes = setControlRaw(K, 'lk_warmth', targetWarmth);
      if (warmRes) {
        changes.push({ what: 'Warmth', from: String(warmRes.prev), to: String(warmRes.next) });
        undos.push(() => K.setValue(warmRes.ctl, warmRes.prev, { raw: true }));
      }
      if (args.warmLamps || baseTime === 'night' || baseTime === 'golden') {
        const lampOn = K.scanControls().find(c => /street.?lamp/i.test(c.label) && c.kind === 'checkbox');
        if (lampOn && !K.valueOf(lampOn)) {
          K.setValue(lampOn, true);
          changes.push({ what: 'Street lamps', from: 'off', to: 'on' });
          undos.push(() => K.setValue(lampOn, false));
        }
      }
      return {
        text: `Relit the view using the “${(p.name || args.study).replace(/_/g, ' ')}” light study (${p.cct ? Math.round(p.cct) + ' K, ' : ''}brightness ${fmt(p.brightness, 2)}, warmth ${fmt(p.warmth, 2)}).`,
        changes,
        swatches: p.colour ? [p.colour] : [],
        undo: () => { for (const fn of undos.reverse()) fn(); },
      };
    },
  },

  // ================================================================== 3. Enhance render using passes & dataset Architecture stats
  {
    id: 'dataset.enhance',
    name: 'Enhance render with dataset passes',
    cat: 'color',
    acts: ['enhance', 'grade', 'improve', 'adjust', 'make', 'apply', 'match', 'render'],
    summary: 'Relights and grades a render using its passes (Albedo, Lighting, AO, Depth) toward the learned Architecture dataset look (“enhance the render like the dataset”, “match render to the architecture dataset”).',
    params: [{ name: 'category', type: 'text', label: 'Category (optional)' }, { name: 'strength', type: 'number', label: 'Strength', def: 1, min: 0, max: 2, step: 0.1 }],
    match(frame, ctx) {
      if (frame.kind === 'question') return null;
      const t = whole(frame, ctx);
      if (!/\b(dataset|architecture\s+set|architecture\s+dataset|using.*passes)\b/.test(t)) return null;
      if (/\b(export|save|folder|model|sheet|material|brick|concrete|terrazzo)\b/.test(t) && !/\b(render|enhance|grade)\b/.test(t)) return null;
      return {
        score: 1.92,
        args: { strength: frame.factor || 1 },
        sure: true,
        why: 'Dataset pass-based render enhancement.',
      };
    },
    async run(args, ctx) {
      const K = ctx.K;
      await K.loadTraining?.();
      if (!K.training?.sets) return { ok: false, text: 'I have not trained on the dataset yet. Open Training and train first.', offer: openTraining };

      let rid = lastRenderId(ctx);
      if (!rid) {
        ctx.progress?.('Rendering passes first', 0.1);
        rid = (await makeRender(ctx, { passes: DEFAULT_PASSES, size: 1600, label: 'Render' })).meta.id;
      }
      const { meta, passes } = await loadPasses(rid, ['beauty', 'albedo', 'lighting', 'ao', 'depth']);
      if (!passes.beauty) return { ok: false, text: 'No beauty pass found on that render.' };

      const doms = K.training.domains || {};
      const archCats = Object.values((doms.Architecture || Object.values(doms)[0] || {}).categories || {});
      const ref = archCats.find(c => c.kind === 'architecture' && c.measures) || archCats.find(c => c.measures) || {};
      const ms = ref.measures || {};
      const st = IO.stats(passes.beauty);

      const targetB = ms['beauty.brightness']?.mean ?? 0.34;
      const targetC = ms['beauty.contrast']?.mean ?? 0.58;
      const targetS = ms['beauty.saturation']?.mean ?? 0.32;
      const targetW = ms['beauty.warmth']?.mean ?? 0.04;

      const steps = [];
      if (passes.albedo && passes.lighting) {
        const gain = Math.max(0.65, Math.min(1.45, targetB / Math.max(st.brightness, 0.08)));
        steps.push(['relight', { gain: +gain.toFixed(2), amount: 0.4 }]);
      }
      const ev = Math.max(-0.8, Math.min(0.8, Math.log2(Math.max(0.25, targetB / Math.max(st.brightness, 0.05))) * 0.5));
      if (Math.abs(ev) >= 0.05) steps.push(['exposure', +ev.toFixed(2)]);
      const dWarm = Math.max(-0.6, Math.min(0.6, (targetW - st.warmth) * 2.0));
      if (Math.abs(dWarm) >= 0.04) steps.push(['temperature', +dWarm.toFixed(2), 0]);
      const dCont = Math.max(-0.25, Math.min(0.35, (targetC - st.contrast) * 0.8));
      steps.push(['curves', { s: +(dCont || 0.15).toFixed(2), roll: 0.12 }]);
      const dSat = Math.max(-0.3, Math.min(0.35, (targetS - st.saturation) * 1.1));
      if (Math.abs(dSat) >= 0.03) steps.push(['saturation', +dSat.toFixed(2)]);
      if (passes.ao) steps.push(['ao', 0.35]);
      if (passes.depth) steps.push(['haze', 0.12]);
      steps.push(['clarity', 0.18]);

      const { img, log } = IO.applySteps(passes.beauty, steps, passes, +(args.strength || 1));
      const saved = await saveRender({ beauty: img, before: passes.beauty }, {
        kind: 'enhance',
        look: 'dataset',
        source: meta.id,
        label: 'Dataset Enhanced',
        w: img.width,
        h: img.height,
        scene: meta.scene,
      });
      rememberRender(ctx, saved.id);
      const image = await renderImageResult(saved, 'Dataset Enhanced');
      return {
        text: `Enhanced the render toward the dataset using its passes (${log.join(', ')}). All passes remain available in the viewer.`,
        image,
        value: image,
      };
    },
  },

  // ================================================================== 4. Rough 3D model from six-view sheet
  {
    id: 'dataset.model',
    name: 'Rough 3D model from six-view sheet',
    cat: 'objects',
    acts: ['create', 'generate', 'make', 'import', 'build', 'load', 'add'],
    summary: 'Carves a rough 3D massing model from a six-view sheet of the dataset (using clay + object sheets), colours it from the object sheet, and imports it into the scene (“make a rough 3d model from the tower sheet”).',
    params: [
      { name: 'query', type: 'text', label: 'Model / sheet words' },
      { name: 'height_m', type: 'number', label: 'Height (m)', def: 3, min: 0.2, max: 120 },
    ],
    match(frame, ctx) {
      if (frame.kind === 'question') return null;
      const t = whole(frame, ctx);
      if (!/\b(sheet|six[- ]view|massing|placeholder|carve)\b/.test(t) && !(/\brough\b.*\bmodel\b/.test(t))) return null;
      const skip = new Set(['make', 'create', 'build', 'generate', 'import', 'load', 'add', 'carve', 'a', 'an', 'the', 'rough', '3d', 'model', 'placeholder', 'massing', 'from', 'of', 'in', 'dataset', 'sheet', 'six', 'view', 'views', 'into', 'scene']);
      const words = t.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !skip.has(w));
      const len = frame.values?.find(v => v.unit === 'length');
      return {
        score: 1.9,
        args: { query: words.join(' '), height_m: len ? len.num : 3 },
        sure: true,
        why: `Carve rough 3D massing model${words.length ? ` (“${words.join(' ')}”)` : ''} from dataset sheet.`,
      };
    },
    async run(args, ctx) {
      const K = ctx.K;
      await K.loadTraining?.();
      if (!K.training?.sets) return { ok: false, text: 'I have not trained on any dataset yet. Open Training first.', offer: openTraining };

      const built = await apiJson('/api/agent/phase3/model-from-sheet', {
        method: 'POST',
        body: { query: args.query || '', height_m: args.height_m || 3 },
      });
      const m = built.model;
      ensure3DTab();
      let sid = sapi()?.current?.id;
      if (!sid) {
        const created = await apiJson('/api/imported-scenes', { method: 'POST', body: { name: m.name || 'Dataset Scene' } });
        sid = created.id;
        await sapi()?.open?.(sid);
      }

      const glbBlob = await (await fetch(m.url)).blob();
      const form = new FormData();
      form.append('role', 'asset');
      form.append('scale', '1');
      form.append('front', '+y');
      form.append('file', glbBlob, m.filename);
      const impRes = await fetch(`/api/imported-scenes/${encodeURIComponent(sid)}/imports`, { method: 'POST', body: form });
      const staged = await impRes.json().catch(() => ({}));
      if (!impRes.ok) throw new Error(staged.detail || 'Could not stage carved model.');
      const iid = staged.id || staged.import?.id;
      const rev = staged.revision ?? staged.sceneRevision ?? sapi()?.current?.revision;
      const groups = (staged.groups || []).map(g => ({ ...g, name: m.name || g.name, role: 'asset' }));
      const beforeIds = new Set((sapi()?.layers || []).map(l => l.id));
      await apiJson(`/api/imported-scenes/${encodeURIComponent(sid)}/imports/${encodeURIComponent(iid)}/apply`, {
        method: 'POST',
        body: { revision: rev, groups },
      });
      await sapi()?.refresh?.();
      const added = (sapi()?.layers || []).filter(l => !beforeIds.has(l.id)).map(l => l.id);
      if (added.length) {
        sapi()?.selectIds?.(added);
        window.rta3DView?.focusLayers?.(added);
      }
      return {
        text: `Carved rough 3D massing placeholder “${m.name}” from ${m.views_used.join('/')} views of “${built.set.name}” (${m.triangles.toLocaleString('en-US')} tris, ${m.size_m.join(' × ')} m) and imported it into the scene.`,
        focus: added,
        swatches: [m.mean_colour],
        changes: [
          { what: 'Dataset sheet', from: '—', to: built.set.name },
          { what: 'Placeholder mesh', from: '—', to: `${m.triangles} tris (${m.size_m.join(' × ')} m)` },
        ],
        undo: added.length ? () => sapi()?.batchDelete?.(added, [], 'rough model') : null,
      };
    },
  },

  // ================================================================== 5. Export render as dataset set
  {
    id: 'dataset.export',
    name: 'Export render as dataset set',
    cat: 'render',
    acts: ['export', 'save', 'create', 'turn', 'make'],
    summary: 'Saves the last render and all its passes as NN_<Channel>.png + .txt and 00_Prompt.txt in the dataset folder layout so the program can train on it (“export this render as a dataset set”).',
    params: [{ name: 'category', type: 'text', label: 'Category', def: 'Agent_Renders' }, { name: 'prompt', type: 'text', label: 'Prompt note' }],
    match(frame, ctx) {
      if (frame.kind === 'question') return null;
      const t = whole(frame, ctx);
      if (!/\b(dataset|training)\b/.test(t) || !/\b(render|screenshot|pass|passes|set|folder|layout|export|save)\b/.test(t)) return null;
      if (/\b(enhance|grade|model|sheet|material|compare|like)\b/.test(t) && !/\b(export|save|turn.*into)\b/.test(t)) return null;
      return {
        score: 1.9,
        args: { category: 'Agent_Renders' },
        sure: true,
        why: 'Export render passes as NN_<Channel>.png + .txt + 00_Prompt.txt.',
      };
    },
    async run(args, ctx) {
      let rid = lastRenderId(ctx);
      if (!rid) {
        ctx.progress?.('Rendering passes first', 0.1);
        rid = (await makeRender(ctx, { passes: DEFAULT_PASSES, size: 1200, label: 'Dataset Export' })).meta.id;
      }
      const res = await apiJson('/api/agent/phase3/export-render-set', {
        method: 'POST',
        body: { rid, category: args.category || 'Agent_Renders', prompt: args.prompt || '', learn: true },
      });
      await ctx.K.loadTraining?.(true);
      return {
        text: `Saved render as dataset set “${res.key}” (${res.files.length} files: 00_Prompt.txt + ${res.files.filter(f => f.endsWith('.png')).length} channel PNG/TXT pairs). Added to Training knowledge.`,
        changes: [
          { what: 'Dataset folder', from: 'render ' + rid, to: res.key },
          { what: 'Files written', from: '0', to: String(res.files.length) },
        ],
        offer: { label: 'Show in Training', skill: 'training.open', args: { pane: 'sets', q: res.folder } },
      };
    },
  },

  // ================================================================== 6. Compare render / material with dataset
  {
    id: 'dataset.compare',
    name: 'Compare with the dataset',
    cat: 'analysis',
    kinds: ['question'],
    acts: ['compare', 'check', 'analyze', 'tell', 'which', 'how'],
    summary: 'Compares the current render or an object/material against the learned dataset categories (“which category does this render look like?”, “how far is this concrete from the dataset?”).',
    params: [{ name: 'category', type: 'text', label: 'Category (optional)' }, { name: 'ids', type: 'objects', label: 'Object (optional)' }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (!/\bdataset\b/.test(t) && !(/\b(how far is|which category|compare)\b/.test(t) && /\b(render|look like|concrete|brick|material|category)\b/.test(t))) return null;
      if (!/\b(which category|look like|how far|compare|similar|close|distance|match)\b/.test(t)) return null;
      const skip = new Set(['how', 'far', 'is', 'this', 'that', 'the', 'from', 'dataset', 'which', 'category', 'does', 'render', 'look', 'like', 'compare', 'with', 'to', 'it', 'our', 'my']);
      const words = t.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !skip.has(w));
      const tg = ctx.targets(frame);
      const isMat = /\b(concrete|brick|wood|stone|terrazzo|marble|metal|material)\b/.test(t) || (tg.ids?.length && !/\brender\b/.test(t));
      return {
        score: 1.9,
        args: { mode: isMat ? 'material' : 'render', category: words.join(' '), ids: tg.ids || [] },
        sure: true,
        why: 'Compare against learned dataset categories.',
      };
    },
    async run(args, ctx) {
      const K = ctx.K;
      await K.loadTraining?.();
      if (!K.training?.sets) return { text: 'I have not trained on any dataset yet, so there is nothing to compare against.', answer: true, offer: openTraining };

      let measures = {};
      let subject = 'the last render';
      if (args.mode === 'material') {
        const ids = args.ids?.length ? args.ids : [...(sapi()?.selectedIds || [])];
        let mat = null;
        for (const id of ids) {
          for (const node of K.nodesOf(id)) {
            node.traverse(o => { if (!mat && o.isMesh && o.material) mat = [].concat(o.material)[0]; });
          }
        }
        measures['roughness.mean'] = mat && 'roughness' in mat ? +mat.roughness : 0.7;
        measures['metallic.mean'] = mat && 'metalness' in mat ? +mat.metalness : 0.0;
        subject = mat ? `${mat.name || 'material'} (roughness ${fmt(measures['roughness.mean'], 2)}, metal ${fmt(measures['metallic.mean'], 2)})` : 'this material';
      } else {
        const rid = lastRenderId(ctx);
        if (rid) {
          const { passes } = await loadPasses(rid, ['beauty', 'enhanced']);
          const im = passes.enhanced || passes.beauty;
          if (im) {
            const st = IO.stats(im);
            measures = {
              'beauty.brightness': st.brightness,
              'beauty.contrast': st.contrast,
              'beauty.saturation': st.saturation,
              'beauty.warmth': st.warmth,
            };
          }
        }
        if (!Object.keys(measures).length) {
          const k = K.training;
          const anyPreset = Object.values(k.light_presets || {})[0];
          measures = { 'beauty.brightness': anyPreset?.brightness ?? 0.35, 'beauty.contrast': anyPreset?.contrast ?? 0.55 };
          subject = 'the active scene profile';
        }
      }

      const res = await apiJson('/api/agent/phase3/compare', {
        method: 'POST',
        body: { measures, category: args.category, kind: args.mode === 'material' ? 'material' : undefined },
      });
      if (!res.matches?.length) return { text: 'No comparable category measures are in the trained dataset yet.', answer: true };
      const best = res.target_match || res.matches[0];
      const topList = res.matches.slice(0, 4).map(m => `• ${m.label}: ${m.similarity_pct} % match (${m.sets} sets)`).join('\n');
      const deltaText = (best.deltas || []).slice(0, 3).map(d => `${d.measure} ${d.yours} vs dataset ${d.dataset}`).join('; ');
      return {
        text: `${subject} is closest to **${best.label}** (**${best.similarity_pct} %** similarity, distance ${best.distance}${deltaText ? ` — ${deltaText}` : ''}).\n${topList}`,
        answer: true,
        swatches: best.palette || [],
      };
    },
  },
];
