// Material skills: paint objects a colour, change how they look (glossy / matte / metallic / glass /
// transparent / rough), make them glow, and tell what an object is made of. The change is made on the
// objects' own materials in the view at once (a material shared with other objects is copied first, so
// only the named ones change) and has an undo step. To keep it with the scene, the Object editor's
// Materials page saves material slots (“open the material editor”).

import { fmt, plural, thingNamed, kelvinHex } from './registry.js';
import { wordFit } from '../brain.js';
import { senseOf } from '../senses.js';

const api = () => window.rtaSceneAPI;
const FINISH = {
  glossy: { roughness: 0.08, label: 'glossy' }, shiny: { roughness: 0.1, label: 'shiny' }, polished: { roughness: 0.05, label: 'polished' }, satin: { roughness: 0.35, label: 'satin' },
  matte: { roughness: 0.95, metalness: 0, label: 'matte' }, rough: { roughness: 0.9, label: 'rough' }, smooth: { roughness: 0.2, label: 'smooth' },
  metallic: { metalness: 1, roughness: 0.25, label: 'metallic' }, metal: { metalness: 1, roughness: 0.3, label: 'metal' }, chrome: { metalness: 1, roughness: 0.03, color: '#e8eaee', label: 'chrome' },
  gold: { metalness: 1, roughness: 0.2, color: '#d4a640', label: 'gold' }, brass: { metalness: 1, roughness: 0.3, color: '#b5893a', label: 'brass' }, copper: { metalness: 1, roughness: 0.3, color: '#b8693d', label: 'copper' },
  steel: { metalness: 1, roughness: 0.35, color: '#a8acb2', label: 'steel' }, aluminium: { metalness: 1, roughness: 0.4, color: '#c8cbd0', label: 'aluminium' }, aluminum: { metalness: 1, roughness: 0.4, color: '#c8cbd0', label: 'aluminum' },
  glass: { opacity: 0.25, roughness: 0.02, metalness: 0, transparent: true, label: 'glass' }, transparent: { opacity: 0.4, transparent: true, label: 'see-through' }, translucent: { opacity: 0.6, transparent: true, label: 'translucent' },
  opaque: { opacity: 1, transparent: false, label: 'opaque' }, plastic: { roughness: 0.4, metalness: 0, label: 'plastic' }, rubber: { roughness: 0.95, metalness: 0, label: 'rubber' },
  wood: { roughness: 0.7, metalness: 0, color: '#8b5a2b', label: 'wood' }, concrete: { roughness: 0.95, metalness: 0, color: '#9a9a96', label: 'concrete' }, marble: { roughness: 0.15, metalness: 0, color: '#ece8e2', label: 'marble' },
};
const RENDERISH = /\b(render|screenshot|picture|image|photo)\b/i;
// time words that are colours when said of objects (“make the house golden”)
const TIME_COLOURS = { golden: '#d4af37', gold: '#d4af37', amber: '#ffbf00' };

// every mesh of the objects with their materials; a material used outside them is copied for them
function materialsOf(ids, ctx) {
  const set = new Set(ids.map(String)), inside = new Set(), all = [];
  for (const id of ids) for (const node of ctx.K.nodesOf(id)) node.traverse(o => { if (o.isMesh && o.material) { inside.add(o); all.push(o); } });
  return all;
}
function usedElsewhere(mat, inside) {
  let out = false;
  window.rta3DView?.scene?.traverse(o => { if (!out && o.isMesh && !inside.has(o) && [].concat(o.material).includes(mat)) out = true; });
  return out;
}
function copyMat(src) {
  const m = src.clone();
  // the program's own shader hooks (sun cascades, reflection probes, relief) go with the copy
  m.onBeforeCompile = src.rtaProbeHooks?.previous || src.onBeforeCompile;
  m.customProgramCacheKey = src.rtaProbeHooks?.key || src.customProgramCacheKey;
  m.userData = { ...src.userData, agentCopy: true };
  return m;
}
// change the materials of some objects: fn(material) changes one; returns {count, undo}
function changeMaterials(ids, ctx, fn) {
  const meshes = materialsOf(ids, ctx), inside = new Set(meshes);
  const before = meshes.map(o => [o, o.material]), copies = new Map(), saved = new Map();
  let count = 0;
  for (const o of meshes) {
    const list = [].concat(o.material).map(mat => {
      if (!mat || !(mat.isMeshStandardMaterial || mat.isMeshPhongMaterial || mat.isMeshLambertMaterial || mat.isMeshBasicMaterial)) return mat;
      let m = copies.get(mat);
      if (!m) {
        m = usedElsewhere(mat, inside) ? copyMat(mat) : mat;
        if (m === mat) saved.set(mat, snapshot(mat));
        copies.set(mat, m);
        fn(m); count++;
      }
      return m;
    });
    o.material = Array.isArray(o.material) ? list : list[0];
  }
  window.rta3DView?.invalidate?.();
  const undo = () => {
    for (const [o, m] of before) o.material = m;
    for (const [mat, snap] of saved) restore(mat, snap);
    for (const m of copies.values()) if (m.userData?.agentCopy && !before.some(([, x]) => [].concat(x).includes(m))) m.dispose();
    window.rta3DView?.invalidate?.();
  };
  return { count, undo, meshes: meshes.length };
}
const KEYS = ['roughness', 'metalness', 'opacity', 'transparent', 'emissiveIntensity', 'depthWrite', 'alphaTest'];
function snapshot(m) { const s = {}; for (const k of KEYS) if (k in m) s[k] = m[k]; if (m.color) s.color = m.color.clone(); if (m.emissive) s.emissive = m.emissive.clone(); return s; }
function restore(m, s) { for (const k of KEYS) if (k in s) m[k] = s[k]; if (s.color) m.color.copy(s.color); if (s.emissive) m.emissive.copy(s.emissive); m.needsUpdate = true; }
const hexOf = c => '#' + c.getHexString();

function needTargets(frame, ctx) {
  const t = ctx.targets(frame);
  if (t.ask) return { ask: t.ask, t };
  return { t };
}

export const materialSkills = [
  {
    id: 'material.paint', name: 'Paint objects', cat: 'materials', acts: ['paint', 'color', 'colour', 'make', 'change', 'set', 'turn'],
    summary: 'Paints objects a colour (“paint the sofa dark green”, “make the chairs #c0a080”, “the walls warm white”).',
    how: 'The colour of every material of the objects is set (a material shared with other objects is copied first). Colour names, light colours, modifiers (dark, light, pale, deep, warm, cool) and #hex are read. Undo puts the old colours back.',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'color', type: 'color', label: 'Colour', def: '#cc8844' }],
    match(frame, ctx) {
      // a picture the agent made or a Template node is not painted (“make it black and white” after a render)
      const sn = senseOf(frame, ctx).sense;
      if (sn === 'render' || sn === 'node') return null;
      // (“make the sign glow red”: the colour of a glow — the glow skill's)
      if (/\b(glow|glows|glowing|emissive|emission|emit|neon)\b/i.test(frame.text)) return null;
      // (“paint the walls warm white”: a light colour said by its name is a colour too)
      if (!frame.color && frame.kelvin && frame.target && /\b(white|warm|cool|neutral|daylight|candle\w*)\b/i.test(frame.text)) frame = { ...frame, color: kelvinHex(frame.kelvin), colorWord: (/\b(warm|cool|neutral|daylight)\s+white\b/i.exec(frame.text) || [''])[0] || `${frame.kelvin} K`, act: ['set', 'find'].includes(frame.act) ? 'paint' : frame.act };
      // “golden” of objects is their colour, not the time of day
      if (!frame.color && frame.time && TIME_COLOURS[String(frame.time.word || '').toLowerCase()] && frame.target && senseOf(frame, ctx).sense === 'objects') {
        const w = String(frame.time.word).toLowerCase();
        frame = { ...frame, color: TIME_COLOURS[w], colorWord: w, act: frame.altActs?.[0] || frame.act };
      }
      if (!frame.color || RENDERISH.test(frame.text) || /\b(light|lamp|sun|sky|fog|background)s?\b.*\b(colou?r)\b/i.test(frame.text) && !frame.target) return null;
      if (!['paint', 'color', 'colour'].includes(frame.act) && !frame.target) return null;
      const { t, ask } = needTargets(frame, ctx);
      if (ask) return { score: 1.6, args: { color: frame.color, colorWord: frame.colorWord }, ask: { ...ask, slot: 'ids' } };
      // (“set the shortest green to 20”: the colour word is part of a control's name, and no object is meant)
      // (… and with “to 20” after it the number is that control's value, whatever “the shortest” picked)
      if ((!t.ids.length || frame.values.some(v => v.mode === 'to' && !v.unit)) && frame.colorWord && ctx.K.labelsSaidIn?.(frame.text).some(x => x.n >= 2 && x.phrase.split(' ').includes(String(frame.colorWord).toLowerCase()))) return null;
      if (!t.ids.length) { const th = thingNamed(frame); return { score: th ? 1.15 : 0.45, args: { color: frame.color, ids: [], missing: th ? frame.target.text : undefined }, why: th ? `No object matches “${frame.target.text}”.` : 'No object named or selected.' }; }
      return { score: (frame.act === 'paint' ? 1.7 : 1.35) + (t.how === 'name' ? 0.15 : 0), args: { ids: t.ids, targetLabel: t.label, color: frame.color, colorWord: frame.colorWord }, why: `Paint ${t.label} ${frame.colorWord || frame.color}.` };
    },
    async run(args, ctx) {
      if (!args.ids?.length) return { ok: false, text: args.missing ? `No object in this scene matches “${args.missing}”.` : 'Which objects? Select them or name them.' };
      let from = null;
      const r = changeMaterials(args.ids, ctx, m => { if (!from && m.color) from = hexOf(m.color); m.color?.set(args.color); });
      if (!r.count) return { ok: false, text: 'Those objects have no material I can paint.' };
      return { text: `Painted ${args.targetLabel || plural(args.ids.length, 'object')} ${args.colorWord || args.color} (${plural(r.count, 'material')}). It shows now; to keep it with the scene, save it from the Object editor’s Materials.`, changes: [{ what: 'Colour', from: from || '—', to: args.color }], undo: r.undo, focus: args.ids, swatches: [args.color] };
    },
  },
  {
    id: 'material.finish', name: 'Change the finish', cat: 'materials', acts: ['make', 'change', 'set', 'turn', 'increase', 'decrease', 'adjust', 'apply'],
    summary: 'Makes objects glossy, matte, metallic, chrome, gold, glass, transparent, rough, or sets roughness / metalness / opacity (“make the table glossy”, “the lamp 50% transparent”, “roughness of the floor to 0.3”).',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'roughness', type: 'number', label: 'Roughness', min: 0, max: 1, step: 0.01 }, { name: 'metalness', type: 'number', label: 'Metalness', min: 0, max: 1, step: 0.01 }, { name: 'opacity', type: 'number', label: 'Opacity', min: 0, max: 1, step: 0.01 }],
    match(frame, ctx) {
      const t = frame.text.toLowerCase();
      if (RENDERISH.test(t)) return null;
      const words = Object.keys(FINISH).filter(k => new RegExp(`\\b${k}\\b`).test(t));
      const prop = /\brough(ness)?\b/.test(t) && frame.values.length ? 'roughness' : /\bmetal(ness|lic)?\b/.test(t) && frame.values.length ? 'metalness' : /\b(opacity|transparen(t|cy)|see.through)\b/.test(t) && frame.values.length ? 'opacity' : null;
      const more = /\b(glossier|shinier|more glossy|more shiny|less rough)\b/.test(t) ? -1 : /\b(rougher|more matte|less glossy|less shiny|duller)\b/.test(t) ? 1 : 0;
      if (!words.length && !prop && !more) return null;
      const { t: tg, ask } = needTargets(frame, ctx);
      const args = { finish: words[0] || null, prop, value: null, more, ids: tg.ids, targetLabel: tg.label };
      if (prop) { const v = frame.values[0]; args.value = v.unit === '%' || v.num > 1 ? v.num / 100 : v.num; if (prop === 'opacity' && /\btranspar/.test(t) && !/\bopacity\b/.test(t)) args.value = 1 - args.value; }
      if (ask) return { score: 1.5, args, ask: { ...ask, slot: 'ids' } };
      if (!tg.ids.length || !frame.target) { const th = frame.target && !tg.ids.length ? thingNamed(frame) : null; if (th) args.missing = String(frame.target.text).replace(new RegExp(`\\s*\\b(${Object.keys(FINISH).join('|')})\\b`, 'gi'), '').trim(); return { score: th ? 1.15 : frame.target ? 0.4 : 0.35, args, why: th ? `No object matches “${frame.target.text}”.` : 'No object named.' }; }
      return { score: 1.45 + (words.length ? 0.15 : 0), args, why: `${args.finish ? 'Finish ' + args.finish : prop ? prop + ' ' + args.value : more < 0 ? 'glossier' : 'rougher'} on ${tg.label}.` };
    },
    async run(args, ctx) {
      if (!args.ids?.length) return { ok: false, text: args.missing ? `No object in this scene matches “${args.missing}”.` : 'Which objects? Select them or name them.' };
      const f = args.finish ? FINISH[args.finish] : null;
      let from = null, to = null;
      const r = changeMaterials(args.ids, ctx, m => {
        if (from == null) from = `roughness ${fmt(m.roughness)}, metalness ${fmt(m.metalness)}, opacity ${fmt(m.opacity)}`;
        if (f) {
          if (f.roughness != null && 'roughness' in m) m.roughness = f.roughness;
          if (f.metalness != null && 'metalness' in m) m.metalness = f.metalness;
          if (f.color && m.color) m.color.set(f.color);
          if (f.opacity != null) { m.opacity = f.opacity; m.transparent = f.transparent ?? f.opacity < 1; m.depthWrite = !m.transparent; }
        }
        if (args.prop && args.value != null) {
          const v = Math.max(0, Math.min(1, args.value));
          if (args.prop === 'opacity') { m.opacity = v; m.transparent = v < 1; m.depthWrite = v >= 1; } else if (args.prop in m) m[args.prop] = v;
        }
        if (args.more && 'roughness' in m) m.roughness = Math.max(0, Math.min(1, m.roughness + args.more * 0.25));
        m.needsUpdate = true;
        to = `roughness ${fmt(m.roughness)}, metalness ${fmt(m.metalness)}, opacity ${fmt(m.opacity)}`;
      });
      if (!r.count) return { ok: false, text: 'Those objects have no material I can change.' };
      return { text: `${args.targetLabel || plural(args.ids.length, 'object')}: ${f ? f.label : args.prop ? `${args.prop} ${fmt(args.value)}` : args.more < 0 ? 'glossier' : 'rougher'} (${plural(r.count, 'material')}). Shown now; the Object editor’s Materials keeps it with the scene.`, changes: [{ what: 'Material', from, to }], undo: r.undo, focus: args.ids };
    },
  },
  {
    id: 'material.glow', name: 'Make objects glow', cat: 'materials', acts: ['make', 'set', 'turn', 'enable', 'disable', 'glow', 'light', 'add', 'remove', 'stop', 'paint', 'color', 'colour'],
    summary: 'Makes objects give off light (emission) in a colour and strength, or stop glowing (“make the sign glow red”, “the lamp shades glow warm 3×”, “stop the screen glowing”).',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'color', type: 'color', label: 'Colour', def: '#ffd9a0' }, { name: 'intensity', type: 'number', label: 'Strength', def: 2, min: 0, max: 50 }],
    match(frame, ctx) {
      const t = frame.text.toLowerCase();
      if (!/\b(glow|glowing|emissive|emission|emit|luminous|neon)\b/.test(t)) return null;
      const { t: tg, ask } = needTargets(frame, ctx);
      const off = frame.onoff === false || /\b(stop|no|without|remove|off)\b/.test(t);
      const args = { ids: tg.ids, targetLabel: tg.label, color: frame.color || (frame.kelvin ? null : '#ffd9a0'), kelvin: frame.kelvin, intensity: off ? 0 : (frame.factor || frame.values.find(v => !v.unit || v.unit === 'times')?.num || 2), off };
      if (ask) return { score: 1.6, args, ask: { ...ask, slot: 'ids' } };
      if (!tg.ids.length && thingNamed(frame)) { args.missing = String(frame.target.text).replace(/\s*\b(glow|glows|glowing|emissive|emission|neon)\b/gi, '').trim(); return { score: 1.15, args, why: `No object matches “${frame.target.text}”.` }; }
      return tg.ids.length ? { score: 1.65, args, why: `${off ? 'No glow' : 'Glow'} on ${tg.label}.` } : { score: 0.4, args };
    },
    async run(args, ctx) {
      if (!args.ids?.length) return { ok: false, text: args.missing ? `No object in this scene matches “${args.missing}”.` : 'Which objects should glow? Select them or name them.' };
      const THREE = ctx.THREE;
      const col = args.color ? new THREE.Color(args.color) : args.kelvin ? kelvinColor(THREE, args.kelvin) : new THREE.Color('#ffd9a0');
      const r = changeMaterials(args.ids, ctx, m => { if (!m.emissive) return; if (args.off) { m.emissiveIntensity = 0; } else { m.emissive.copy(col); m.emissiveIntensity = args.intensity; } });
      if (!r.count) return { ok: false, text: 'Those objects have no material that can glow.' };
      return { text: args.off ? `${args.targetLabel} no longer glow${args.ids.length === 1 ? 's' : ''}.` : `${args.targetLabel} glow${args.ids.length === 1 ? 's' : ''} ${hexOf(col)} at ${args.intensity}× (it lights only itself; a lamp needs a light — “add a point light above the table”).`, changes: [{ what: 'Glow', from: '—', to: args.off ? 'off' : `${hexOf(col)} × ${args.intensity}` }], undo: r.undo, focus: args.ids, swatches: args.off ? [] : [hexOf(col)] };
    },
  },
  {
    id: 'material.info', name: 'What is it made of', cat: 'materials', kinds: ['question'], acts: ['explain', 'describe', 'tell', 'list'],
    summary: 'Tells the materials of objects: name, colour, roughness, metalness, opacity, the maps they use.',
    params: [{ name: 'ids', type: 'objects', label: 'Objects' }],
    match(frame, ctx) {
      if (!/\b(material|materials|made of|texture|textures|colou?r is|what colou?r|finish)\b/i.test(frame.text)) return null;
      if (!(frame.kind === 'question' || ['explain', 'describe', 'tell', 'list'].includes(frame.act))) return null;
      const t = ctx.targets(frame);
      return t.ids.length ? { score: 1.55, args: { ids: t.ids.slice(0, 12), targetLabel: t.label } } : null;
    },
    async run(args, ctx) {
      const seen = new Map();
      for (const o of materialsOf(args.ids, ctx)) for (const m of [].concat(o.material)) if (m && !seen.has(m)) seen.set(m, (seen.get(m) || 0) + 1);
      if (!seen.size) return { text: 'I found no materials on those objects.', answer: true };
      const lines = [...seen.keys()].slice(0, 10).map(m => {
        const maps = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'displacementMap'].filter(k => m[k]).map(k => k.replace('Map', '') || 'colour');
        return `• ${m.name || m.type}${m.color ? ' ' + hexOf(m.color) : ''}${'roughness' in m ? `, roughness ${fmt(m.roughness)}` : ''}${'metalness' in m ? `, metal ${fmt(m.metalness)}` : ''}${m.opacity < 1 ? `, opacity ${fmt(m.opacity)}` : ''}${maps.length ? ' — maps: ' + maps.join(', ') : ''}`;
      });
      return { text: `${args.targetLabel}: ${plural(seen.size, 'material')}\n${lines.join('\n')}${seen.size > 10 ? '\n…' : ''}`, answer: true, swatches: [...seen.keys()].filter(m => m.color).slice(0, 8).map(m => hexOf(m.color)) };
    },
  },
];

function kelvinColor(THREE, k) {
  const t = k / 100; let r, g, b;
  if (t <= 66) { r = 255; g = 99.47 * Math.log(t) - 161.12; b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04; }
  else { r = 329.7 * Math.pow(t - 60, -0.1332); g = 288.12 * Math.pow(t - 60, -0.0755); b = 255; }
  const c = x => Math.max(0, Math.min(255, x)) / 255;
  return new THREE.Color(c(r), c(g), c(b));
}
