// Render skills: render the view with its passes (beauty, albedo, normal, depth, AO, lighting, clay,
// wireframe, object ids), enhance or grade a render (named looks such as photoreal, cinematic, golden hour,
// or plain changes such as warmer, brighter, more contrast, sharper), the built-in depth-guided enhancer of
// the server (/api/neural_render), look at a picture (brightness, contrast, colours, clipping) and download
// it. Every render is saved under the workspace (agent/renders/<id>/<pass>.png); a click on it in the chat
// shows the passes.

import { renderPasses, saveRender, passUrl, imageDataOf, pngOf, DEFAULT_PASSES, PASS_ORDER, PASS_INFO } from '../passes.js';
import * as IO from '../image-ops.js';
import * as L from '../lexicon.js';
import { plural, fmt } from './registry.js';
import { senseOf, subjectIs, strengthOf, pointsBack } from '../senses.js';
import { lookNamed } from '../domain.js';

const RENDER_WORDS = ['render', 'screenshot', 'screen shot', 'capture', 'snapshot', 'picture', 'image', 'photo', 'shot', 'pass', 'passes', 'still'];
const PASS_WORDS = {
  albedo: ['albedo', 'base color', 'base colour', 'diffuse color', 'diffuse colour', 'colour pass', 'color pass'], normal: ['normal', 'normals'],
  depth: ['depth', 'z pass', 'distance'], ao: ['ao', 'ambient occlusion', 'occlusion'], lighting: ['lighting', 'light pass', 'shading', 'reflections'],
  clay: ['clay', 'white model', 'white render', 'grey model'], wireframe: ['wireframe', 'wire frame', 'wires', 'triangles', 'mesh lines', 'topology'], ids: ['id', 'ids', 'object id', 'object ids', 'mask', 'masks', 'cryptomatte'],
  beauty: ['beauty', 'final', 'color', 'colour'],
};
const has = (text, list) => list.some(w => new RegExp(`\\b${w.replace(/ /g, '\\s+')}\\b`, 'i').test(text));
const mentionsRender = text => has(text, RENDER_WORDS);

// the passes a sentence names ("render the albedo and the depth")
function passesNamed(text) {
  const out = [];
  for (const [p, ws] of Object.entries(PASS_WORDS)) if (p !== 'beauty' && has(text, ws)) out.push(p);
  return out;
}
// the size a sentence names, or null
function sizeNamed(text) {
  const v = sizeOf(text, 0);
  return v || null;
}
function sizeOf(text, def = 1600) {
  text = String(text || '').replace(/\b(\d+)\s+(k|p|px)\b/gi, '$1$2');     // the parser writes “4k” as “4 k”
  if (/\b(8k)\b/i.test(text)) return 4096;
  if (/\b(4k|uhd|2160p?)\b/i.test(text)) return 3840;
  if (/\b(2k|1440p?|qhd)\b/i.test(text)) return 2560;
  if (/\b(1080p?|full ?hd|fhd)\b/i.test(text)) return 1920;
  if (/\b(720p?|hd)\b/i.test(text)) return 1280;
  if (/\b(small|thumbnail|quick|preview)\b/i.test(text)) return 800;
  const m = /\b(\d{3,4})\s*(?:px|pixels)\b/i.exec(text);
  return m ? Math.max(256, Math.min(4096, +m[1])) : def;
}
// the render look a part asks for: {key, specific, word} | null. A look named after “look” / “style” (“change the
// look to airy”, “use the airy look”) first, then the best one its words name (a specific word such as “airy”
// or “cinematic” beats a generic one such as “better”, “bright”).
function lookFor(frame) {
  const p = frame.params?.look;
  if (p?.text) {
    // (“black and white look”: the look param is only “white”, the whole name is in the text)
    const whole = lookNamed(frame.text), pt = String(p.text).toLowerCase().trim();
    if (whole?.specific && String(whole.word).includes(pt) && whole.word.length > pt.length) return { key: whole.key, specific: true, word: whole.word };
    const l = lookNamed(p.text) || lookNamed(p.text + ' look');
    if (l) return { key: l.key, specific: true, word: l.word };
  }
  const l = lookNamed(frame.text);
  return l ? { key: l.key, specific: !!(l.specific || l.score >= 3), word: l.word } : null;
}
const lookLabel = k => IO.LOOKS[k]?.label || k;
// a look named by a word that is also a plain change (“brighter”, “warmer”, “sharper”) is that change
// the effects a picture can be given (“add some vignette”)
const EFFECT_WORDS = new Set(['some', 'more', 'little', 'bit', 'vignette', 'vignetting', 'grain', 'film', 'noise', 'bloom', 'glow', 'haze', 'fog', 'mist', 'sharpness', 'clarity', 'blur', 'contrast']);
// the tones of a picture (“the shadows”, “the colours”)
const TONE_WORDS = new Set(['shadow', 'shadows', 'highlight', 'highlights', 'colour', 'colours', 'color', 'colors', 'contrast', 'saturation', 'exposure', 'brightness', 'tone', 'tones', 'midtones', 'blacks', 'whites']);
// a part of a look named by its effect (“remove the vignette”)
const EFFECT_OPS = { vignette: 'vignette', vignetting: 'vignette', grain: 'grain', noise: 'grain', film: 'grain', bloom: 'bloom', glow: 'bloom', haze: 'haze', fog: 'haze', mist: 'haze', sharpening: 'sharpen', sharpness: 'sharpen', blur: 'blur', toning: 'split', split: 'split', sepia: 'sepia', ao: 'ao', clarity: 'clarity' };
const PLAIN_LOOKS = new Set(['warm', 'cool', 'crisp', 'airy', 'moody', 'soft', 'dramatic', 'bw', 'foggy']);
// “also”, “on top”: a look added to the one there, not in its place
const STACK_RX = /\b(also|too|as well|on top|stack(ed)?|additionally|in addition|plus|over it|over that|keep the (look|grade))\b/i;
const WANTS_ENHANCE = /\b(enhance|enhanced|improve|grade|grading|regrade|retouch|polish|post ?process|beautify|touch up|make it (look )?(better|nicer|real|pop))\b|\blook(s|ing)? (better|nicer|prettier|good|great|real|realistic|professional|amazing|beautiful)\b/i;
// parts that only give values may join a planned render step (“render it and make it 4k”, “… and use the airy look”)
const ABSORB_ACTS = new Set(['make', 'set', 'change', 'apply', 'use', 'look', 'add', 'give', 'try', 'go', 'time', 'increase', 'decrease', 'adjust', 'enhance', 'improve', 'grade', 'show', 'include', 'render', 'capture', 'paint', 'color', 'colour', 'turn', 'brighten', 'darken', 'warm', 'cool', 'sharpen', 'soften']);
const clampStrength = v => Math.max(0, Math.min(2, +(+v).toFixed(3)));
// a time of day said with the render (“render it at sunset”): the light changes first
const AT_TIME = /\b(at|during|in the|around|by)\s+(golden hour|sunset|sunrise|dawn|dusk|night|nighttime|noon|midday|midnight|blue hour|magic hour|morning|evening|afternoon|daytime|twilight|daybreak|day)\b/i;
function lightFirst(frame) {
  if (!frame.time || !AT_TIME.test(frame.text)) return null;
  return [{ skill: 'light.time', args: { preset: frame.time.preset, elev: frame.time.elev, azim: frame.time.azim, word: frame.time.word }, why: `“${frame.time.word}” is when: the light first.` }];
}
// the plain changes a sentence asks of a picture: [[op, value], ...]
function adjustmentsOf(frame) {
  const t = frame.text.toLowerCase(), out = [];
  const amt = frame.amount != null ? frame.amount / 0.25 : (frame.values.find(v => v.unit === '%')?.num ?? 25) / 25;
  const push = (op, v) => out.push([op, v * amt]);
  // the dark or bright tones only (“make the shadows darker”, “bring back the highlights”)
  const tones = /\bshadows?\b/.test(t) ? 'shadows' : /\bhighlights?\b/.test(t) ? 'highlights' : null;
  const up = /\b(bright(er|en)?|light(er|en)|lift(ed)?|open( up)?|raise|more detail)\b/.test(t), down = /\b(dark(er|en)?|deep(er|en)|crush(ed)?|lower|dimmer|recover|bring back|tone down|less bright)\b/.test(t);
  if (tones === 'shadows' && (up || down) && !/\bcontact shadows?\b/.test(t)) out.push(['curves', { lift: (down && !up ? -0.08 : 0.12) * amt }]);
  else if (tones === 'highlights' && (up || down)) out.push(['curves', { roll: (down && !up ? 0.3 : -0.2) * amt }]);
  else {
    if (/\bbright(er|en)?\b|\blighter\b|\bmore exposure\b/.test(t)) push('exposure', 0.35);
    if (/\bdark(er|en)\b|\bless exposure\b|\bdimmer\b/.test(t)) push('exposure', -0.35);
  }
  // the colours stronger / weaker (“richer colours”, “make the colours pop”, “duller colours”)
  const colours = /\bcolou?rs?\b/.test(t);
  if (colours && /\b(strong(er)?|rich(er)?|deep(er)?|bold(er)?|vivid|vibrant|pop|punchier|more intense|intens(e|ify))\b/.test(t) && !/\b(less|weaker|not)\b/.test(t)) push('vibrance', 0.3);
  else if (colours && /\b(weak(er)?|dull(er)?|less (strong|intense|vivid)|softer|muted|paler|pale)\b/.test(t)) push('saturation', -0.3);
  if (/\bwarm(er)?\b/.test(t) && !/golden/.test(t)) push('temperature', 0.3);
  if (/\bcool(er)?\b|\bcolder\b/.test(t)) push('temperature', -0.3);
  if (/\bmore contrast\b|\bmore contrasty\b|\bpunchier\b|\bhigher contrast\b/.test(t)) out.push(['curves', { s: 0.22 * amt }]);
  if (/\bless contrast\b|\blower contrast\b|\bflatter\b/.test(t)) out.push(['curves', { s: -0.18 * amt }]);
  if (!out.some(a => a[0] === 'vibrance' || a[0] === 'saturation')) if (/\bmore (saturat|colou?r|vivid)|\bmore saturated\b|(?<!less |not |un)\bvivid\b|(?<!less |not )\bcolou?rful\b|(?<!less |not |de|un)\bsaturated\b/.test(t)) push('vibrance', 0.3);
  if (/\bless saturat|\bdesaturat|\bmuted\b|\bless colou?r/.test(t) && !out.some(a => a[0] === 'saturation')) push('saturation', -0.3);
  if (/\bsharp(er|en)\b|\bcrisper\b/.test(t)) push('sharpen', 0.5);
  if (/\bsoft(er|en)\b|\bblurr(y|ier|ed)\b|^\s*(?:please\s+)?blur\b|\b(?:a|some|more|add)\s+blur\b/.test(t)) push('blur', 1.5);
  if (/\bglow(ing|ier)?\b|\bbloom\b/.test(t)) out.push(['bloom', 0.25 * amt, 0.75]);
  if (/\bvignette\b/.test(t)) push('vignette', 0.3);
  if (/\bgrain\b|\bnoise\b/.test(t)) push('grain', 0.04);
  if (/\bhaz(e|y|ier)\b|\bmist(y)?\b|\bfogg(y|ier)\b/.test(t)) push('haze', 0.4);
  if (/\bmore detail|\bclarity\b|\bdetailed\b/.test(t)) push('clarity', 0.35);
  if (/\bcontact shadows?\b|\bdeeper shadows\b|\bmore ao\b/.test(t)) push('ao', 0.5);
  if (/\b(black and white|monochrome|gr[ae]yscale)\b/.test(t)) out.push(['gray']);
  return out;
}
const NEURAL_PRESET = { golden: 'golden_hour', night: 'twilight', foggy: 'overcast', moody: 'overcast', cool: 'overcast' };

function lastRender(ctx) {
  const own = ctx.memory.own.renders || [];
  if (own.length) return own[own.length - 1];
  for (const m of ctx.memory.inherited) if (m.renders?.length) return m.renders[m.renders.length - 1];
  return null;
}
function rememberRender(ctx, rid) {
  const list = ctx.memory.own.renders = ctx.memory.own.renders || [];
  list.push(rid); if (list.length > 30) list.splice(0, list.length - 30);
}
async function renderMeta(rid) { const r = await fetch('/api/agent/renders/' + encodeURIComponent(rid)); if (!r.ok) throw new Error('That render is gone.'); return r.json(); }
// a render's passes with where each one is (an enhanced render shows its source's passes too)
async function passList(meta) {
  const own = (meta.passes || []).map(name => ({ name, rid: meta.id }));
  if (meta.source) { try { const src = await renderMeta(meta.source); for (const p of await passList(src)) if (!own.some(o => o.name === p.name)) own.push(p); } catch (e) { /* source removed */ } }
  // (a picture made of other pictures — a sheet, a series — keeps its own order, meta.order)
  if (Array.isArray(meta.order)) return own.sort((a, b) => ((meta.order.indexOf(a.name) + 1 || 999) - (meta.order.indexOf(b.name) + 1 || 999)));
  return own.sort((a, b) => ((PASS_ORDER.indexOf(a.name) + 1 || 99) - (PASS_ORDER.indexOf(b.name) + 1 || 99)));
}
export async function renderImageResult(meta, label) {
  const passes = await passList(meta);
  return { rid: meta.id, label: label || meta.label || 'Render', w: meta.w, h: meta.h, passes, info: PASS_INFO, meta };
}

export async function makeRender(ctx, { passes = DEFAULT_PASSES, size = 1600, label = '' } = {}) {
  const THREE = ctx.THREE;
  const r = await renderPasses(THREE, passes, { maxSide: size, onProgress: (name, i, n) => ctx.progress?.(`Drawing the ${name} pass`, i / Math.max(1, n)) });
  ctx.progress?.('Saving the passes', 0.95);
  const time = document.querySelector('[data-time3d][aria-pressed="true"]')?.dataset.time3d || '';
  const meta = await saveRender(r.passes, { kind: 'render', label: label || 'Render', w: r.w, h: r.h, scene: ctx.K.scene?.name || '', sceneId: ctx.K.scene?.id || '', time, camera: r.camera, depthRange: r.depthRange, ids: r.ids, left: r.left, ms: r.ms, wireSkipped: r.wireSkipped || '' });
  rememberRender(ctx, meta.id);
  return { meta, r };
}
// the passes of a saved render as ImageData (only those asked for and there)
export async function loadPasses(rid, names) {
  const meta = await renderMeta(rid), list = await passList(meta), out = {};
  await Promise.all(list.filter(p => names.includes(p.name)).map(async p => { out[p.name] = await imageDataOf(passUrl(p.rid, p.name)); }));
  return { meta, passes: out };
}

// “turn on the render neural photoreal” (a switch named with on/off), “set the render quality to good” (a list
// named with one of its own choices), “set the render strength to 37” (a number no grade strength can be)
function controlMeant(frame, ctx) {
  const K = ctx.K;
  if (!K?.labelsSaidIn) return false;
  const onoff = frame.onoff != null || ['enable', 'disable', 'toggle'].includes(frame.act) || /^(turn|switch) (on|off)$/.test(frame.verb || '');
  if (onoff && K.labelsSaidIn(frame.text, ['checkbox', 'toggle']).some(x => x.n >= 2)) return true;
  const to = frame.toText || (frame.toWords || []).join(' ');
  if (to) for (const x of K.labelsSaidIn(frame.text, ['select'])) {
    const o = (x.ctl.options || []).find(o => String(o.label || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim().startsWith(String(to).toLowerCase().trim()));
    if (o) return true;
  }
  const v = frame.values?.find(v => v.mode === 'to' && !v.unit);
  if (v && Math.abs(v.num) > 4 && K.labelsSaidIn(frame.text, ['range', 'number']).length) return true;
  return false;
}

export const renderSkills = [
  {
    id: 'render.passes', name: 'Render with passes', cat: 'render', acts: ['capture', 'render', 'create', 'make', 'take', 'show', 'show_me', 'give', 'export', 'save'],
    summary: 'Renders the 3D view with its passes — beauty, albedo, normal, depth, ambient occlusion, lighting, clay and object ids (wireframe on request) — and saves them. Click the render in the chat to see each pass.',
    how: 'Beauty is the view’s own refined still picture. The other passes are drawn into off-screen pictures with stand-in materials made from each object’s own (its colour maps, cut-outs and normal maps kept): albedo in sRGB, normals in camera space (R = +X, G = +Y, B = +Z toward the camera), depth along the view (near = white, the nearest and farthest 0.5 % set the range), clay under the scene’s lights with the view’s tone mapping, ids one colour per object. AO is worked out from depth and normals (12 samples a pixel within about half a metre, edge-keeping blur); lighting is beauty ÷ albedo. Sizes: “4k”, “1080p”, “800 px”…',
    params: [{ name: 'passes', type: 'list', label: 'Passes', def: DEFAULT_PASSES.join(', '), options: PASS_ORDER.filter(p => p !== 'mask') }, { name: 'size', type: 'number', label: 'Longest side (px)', def: 1600, min: 256, max: 4096 }],
    match(frame, ctx) {
      const t = frame.text;
      if (/\b(video|footage|reel|timelapse|slow[- ]?mo|vertigo|dolly zoom|corkscrew|flyover|flythrough|walkthrough|multicam|timeline|video editor)\b/i.test(t)) return null;
      const named = passesNamed(t);
      const renderish = frame.act === 'capture' || frame.verb === 'render' || mentionsRender(t) || named.length && /\bpass(es)?\b/.test(t);
      if (!renderish) return null;
      if (frame.kind === 'question' && !/\b(can you|could you|please)\b/i.test(t)) return null;
      // a node of the Template (“render node”, “the image input of the look node”) is the Template's business
      if (ctx && senseOf(frame, ctx).sense === 'node') return null;
      if (/\b(enhance|improve|grade|look|warmer|cooler|brighter|darker|cinematic|photoreal|realistic|analy[sz]e|download)\b/i.test(t) && !/\b(new|fresh|again)\b/i.test(t) && !/\bwith (the )?pass/i.test(t)) return { score: 0.8, args: {} };
      const passes = named.length ? ['beauty', ...named] : DEFAULT_PASSES;
      const before = lightFirst(frame);
      return { score: frame.act === 'capture' || frame.verb === 'render' ? 1.75 : 1.4, args: { passes, size: sizeOf(t) }, sure: true, before, why: `Passes: ${passes.join(', ')}.` };
    },
    // a later part that only gives the size or more passes: “render the view and make it 4k”, “… and add the depth”
    absorb(frame, args, ctx) {
      if (frame.kind === 'question' || frame.act && !ABSORB_ACTS.has(frame.act)) return null;
      const sense = senseOf(frame, ctx).sense;
      if (sense && sense !== 'render') return null;
      if (frame.target && !pointsBack(frame) && !mentionsRender(frame.text)) return null;
      if (lookFor(frame) && lookFor(frame).specific || adjustmentsOf(frame).length) return null;   // a grade: a step of its own
      const size = sizeNamed(frame.text), named = passesNamed(frame.text);
      if (!size && !named.length) return null;
      const out = { ...args }, why = [];
      if (size) { out.size = size; why.push(`size ${size} px`); }
      if (named.length) { const now = typeof out.passes === 'string' ? out.passes.split(/[\s,]+/).filter(Boolean) : [...(out.passes || DEFAULT_PASSES)]; for (const p of named) if (!now.includes(p)) now.push(p); out.passes = now; why.push(`passes ${named.join(', ')}`); }
      return { args: out, why: why.join(', ') };
    },
    async run(args, ctx) {
      const passes = typeof args.passes === 'string' ? args.passes.split(/[\s,]+/).filter(Boolean) : args.passes || DEFAULT_PASSES;
      const { meta, r } = await makeRender(ctx, { passes, size: +args.size || 1600, label: args.label || 'Render' });
      const image = await renderImageResult(meta, args.label || 'Render');
      ctx.mood?.('happy');
      return { text: `Rendered ${r.w} × ${r.h} with ${plural(Object.keys(r.passes).length, 'pass', 'passes')} (${Object.keys(r.passes).join(', ')}) in ${(r.ms / 1000).toFixed(1)} s.${r.left ? ` ${plural(r.left, 'helper or self-shaded part')} left out of the passes.` : ''}${r.wireSkipped ? ' ' + r.wireSkipped : ''} Click it to see each pass.`, image, value: image };
    },
  },
  {
    id: 'render.enhance', name: 'Enhance a render', cat: 'color', acts: ['enhance', 'improve', 'adjust', 'make', 'change', 'set', 'apply', 'grade', 'increase', 'decrease', 'render', 'capture', 'add', 'enable', 'brighten', 'darken', 'warm', 'cool', 'sharpen', 'soften', 'blur', 'paint', 'color', 'colour', 'time', 'turn', 'give', 'use', 'try', 'look', 'delete', 'remove', 'clear', 'disable'],
    summary: 'Enhances or grades the last render (or a new one): looks such as photoreal, cinematic, golden hour, moody, airy, foggy, night, black & white, vintage, or changes such as warmer, brighter, more contrast, sharper, softer, glow, haze. Uses the passes (AO for contact shadows, depth for haze). “photoreal with the server” adds the built-in depth-guided enhancer.',
    how: 'The picture is changed in linear light step by step (levels, curves, vibrance, clarity = local contrast, AO multiply, depth haze, bloom, vignette, grain …); “a bit” / “a lot” / “50 %” set how strong. The result is saved as a new render whose passes are the enhanced picture, the one before, and the source’s passes.',
    params: [{ name: 'look', type: 'select', label: 'Look', options: Object.keys(IO.LOOKS), def: 'enhance' }, { name: 'strength', type: 'number', label: 'Strength', def: 1, min: 0, max: 2, step: 0.05 }, { name: 'neural', type: 'bool', label: 'Server enhancer', def: false }],
    match(frame, ctx) {
      const t = frame.text.toLowerCase();
      const sn = senseOf(frame, ctx);
      // a Template node's look or the live view's Look panel is not a picture to grade
      if (sn.sense === 'node' || sn.sense === 'view') return null;
      if (/\b(video|footage|reel|timelapse|slow[- ]?mo|timeline|video editor)\b/i.test(t) && !/\b(render|photo|picture|image|screenshot|still)\b/i.test(t)) return null;
      // a control said by its whole name with what to do to it is that control (“turn on the render neural
      // photoreal”, “set the render quality to good”, “set the render strength to 37”), not a grade
      if (controlMeant(frame, ctx)) return null;
      if (/\b(path[- ]?trac\w*|ray[- ]?trac\w*)\b/i.test(t)) return null;
      if (/\b(dataset|architecture\s+set)\b/i.test(t) || /\b(which category|how far|compare)\b/i.test(t)) return null;
      // “add some vignette” / “add film grain” right after a render: an effect for the picture
      const effectOnly = (frame.target?.words || []).length > 0 && frame.target.words.every(w => EFFECT_WORDS.has(w));
      // “make the shadows darker” / “increase the contrast” right after a render: the picture's tones
      const toneOnly = (frame.target?.words || []).length > 0 && frame.target.words.every(w => TONE_WORDS.has(w)) && (frame.comparatives.length || ['increase', 'decrease', 'adjust', 'brighten', 'darken'].includes(frame.act)) && !frame.values.some(v => v.mode === 'to');
      const aboutRender = sn.sense === 'render' || ((effectOnly && ['add', 'enable', 'apply', 'give', 'put'].includes(frame.act) || toneOnly) && subjectIs(ctx, 'render'));
      // “remove the vignette” / “no grain” on a graded picture: graded again without that part of its look
      if (['delete', 'remove', 'clear', 'disable'].includes(frame.act)) {
        const ws = (frame.target?.words || []).map(w => String(w).toLowerCase()).filter(w => !L.STOP.has(w));
        const ops = [...new Set(ws.map(w => EFFECT_OPS[w]).filter(Boolean))];
        if (!ops.length || ws.some(w => !EFFECT_OPS[w]) || !(aboutRender || subjectIs(ctx, 'render'))) return null;
        return { score: 1.85, args: { look: null, adjust: [], neural: false, without: ops }, sure: true, why: `${sn.why || 'The picture made before.'} Graded again without: ${ops.join(', ')}.` };
      }
      let lk = lookFor(frame);
      const adj = adjustmentsOf(frame), st = strengthOf(frame);
      // “render it at sunset”: a time of day said with “at” is when, not a look (the light changes first)
      const when = AT_TIME.exec(t);
      if (lk && when && when[0].includes(String(lk.word || '').toLowerCase()) && !frame.params?.look) lk = null;
      const wantsEnhance = WANTS_ENHANCE.test(t) || ['enhance', 'grade'].includes(frame.act);
      // only a new strength for the look there (“make it stronger”, “strength 1.5”) right after a render
      const onlyStrength = !lk && !adj.length && st && aboutRender && pointsBack(frame);
      if (!wantsEnhance && !lk && !adj.length && !onlyStrength) return null;
      // “make it warmer” right after a render is about the render; otherwise the light, the objects or a setting
      if (!aboutRender && !wantsEnhance) return null;
      if (sn.sense === 'objects' && !wantsEnhance) return null;
      // a generic look word that is also a plain change (“brighter”, “warmer”) is that change
      let look = lk ? lk.key : null;
      // (“more contrasty”, “a bit brighter” are changes too, even with a look's own word)
      const asChange = lk && new RegExp(`\\b(more|less|a bit|a little|slightly|bit)\\s+${String(lk.word || '').replace(/[^a-z ]/gi, '')}\\b`, 'i').test(t);
      if (lk && adj.length && PLAIN_LOOKS.has(lk.key) && (!lk.specific || asChange)) look = null;
      if (!look && !adj.length && !onlyStrength) look = 'enhance';
      const args = { look, adjust: adj, neural: /\b(server|neural|ai|depth.guided)\b/.test(t) };
      if (st?.value != null) args.strength = st.value; else if (st?.factor) args.strengthBy = st.factor; else args.strength = 1;
      if (STACK_RX.test(t)) args.stack = true;
      // “more cinematic” / “less moody”: the same look stronger or weaker when it is the one there
      if (look && new RegExp(`\\b(more|extra|even more)\\s+(?:\\w+\\s+)?${String(lk.word || '').replace(/[^a-z ]/gi, '')}`, 'i').test(t)) args.more = 1.4;
      else if (look && new RegExp(`\\bless\\s+(?:\\w+\\s+)?${String(lk.word || '').replace(/[^a-z ]/gi, '')}`, 'i').test(t)) args.more = 1 / 1.4;
      // a part that asks for a picture too (“take a cinematic screenshot”, “render it with a moody look”) makes a new one
      const asksRender = ['capture', 'render', 'take'].includes(frame.act) || frame.verb === 'render' || /\b(new|fresh|another)\s+(render|screenshot|picture|image|shot|capture)\b/.test(t)
        || /\b(want|need|give me|get me|make me|i'?d like)\s+(?:a\s+|an\s+|the\s+)?(?:new\s+)?(render|rendering|screenshot|picture|image|shot|capture|photo)\b/.test(t);
      if (asksRender && ctx.planSubject?.kind !== 'render') { args.fresh = true; const sz = sizeNamed(t); if (sz) args.size = sz; }
      const why = [sn.why, look ? `Look: ${lookLabel(look)}${lk && lk.word ? ` (“${lk.word}”)` : ''}.` : '', adj.length ? `Changes: ${adj.map(a => a[0]).join(', ')}.` : '',
        args.strength != null && args.strength !== 1 ? `Strength ${args.strength}${st?.how ? ` (${st.how})` : ''}.` : args.strengthBy ? `Strength × ${fmt(args.strengthBy, 2)} (${st.how}).` : ''].filter(Boolean).join(' ');
      const score = (wantsEnhance ? 1.6 : 1.35) + (mentionsRender(t) ? 0.15 : 0) + (aboutRender ? 0.45 : 0) + (aboutRender && lk?.specific ? 0.2 : 0);
      return { score, args, sure: wantsEnhance || aboutRender, before: args.fresh ? lightFirst(frame) : null, why };
    },
    // a later part that only gives the look, its strength or plain changes to this grade:
    // “enhance the render and use the airy look with strength 1.5”, “… and make it warmer”
    absorb(frame, args, ctx, opt = {}) {
      if (frame.kind === 'question' || frame.act && !ABSORB_ACTS.has(frame.act)) return null;
      const sn = senseOf(frame, ctx);
      if (sn.sense && sn.sense !== 'render') return null;
      if (frame.target && !pointsBack(frame) && !mentionsRender(frame.text)) return null;
      const lk = lookFor(frame), adj = adjustmentsOf(frame), st = strengthOf(frame);
      if (!lk && !adj.length && !st) return null;
      const out = { ...args, adjust: [...(args.adjust || [])] }, why = [];
      if (lk && (lk.specific || !adj.length || !PLAIN_LOOKS.has(lk.key))) { out.look = lk.key; why.push(`look ${lookLabel(lk.key)}`); }
      if (adj.length) { out.adjust.push(...adj); why.push(`changes ${adj.map(a => a[0]).join(', ')}`); }
      if (st?.value != null) { out.strength = st.value; delete out.strengthBy; why.push(`strength ${st.value}`); }
      else if (st?.factor) { out.strength = clampStrength((out.strength ?? 1) * st.factor); why.push(`strength ${out.strength} (${st.how})`); }
      if (out.fresh) { const sz = sizeNamed(frame.text); if (sz) { out.size = sz; why.push(`size ${sz} px`); } }
      if (STACK_RX.test(frame.text)) out.stack = true;
      if (!why.length) return null;
      return { args: out, why: why.join(', ') };
    },
    async run(args, ctx) {
      let rid = args.fresh ? null : (args.source || lastRender(ctx));
      if (!rid) { ctx.progress?.(args.fresh ? 'Rendering the view' : 'No render yet: rendering the view first', 0.05); rid = (await makeRender(ctx, { label: 'Render', size: +args.size || 1600 })).meta.id; }
      // a new look on a graded picture takes the place of the old one (graded again from the picture before it);
      // “also” / “on top” keeps it, and plain changes (“warmer”) are made on the graded picture
      // (a grade of plain changes only — “brighter” — stays, and the look goes on top of it)
      let replaced = null, look = args.look, more = 1, adjust = args.adjust || [];
      let without = args.without || [];
      if (!args.stack && (look || !args.adjust?.length)) {
        const m0 = await renderMeta(rid);
        if (m0.kind === 'enhance' && m0.source && (m0.look || !look)) {
          try { await renderMeta(m0.source); replaced = m0; rid = m0.source; } catch (e) { /* source removed: grade the graded one */ }
          // (“make it 50 % stronger” after a grade of plain changes only: those changes again, stronger)
          if (replaced && !look && !adjust.length) { look = replaced.look || null; if (!look && replaced.adjust?.length) adjust = replaced.adjust; }
          // (a part taken away before stays away while the look is the same)
          if (replaced && look && look === replaced.look && !without.length && replaced.without?.length) without = replaced.without;
          // “more cinematic” on a cinematic picture: the same look, stronger
          if (replaced && look && look === replaced.look && args.more) more = args.more;
        }
      }
      if (without.length && !replaced) return { ok: false, text: `This picture has no grade of mine, so there is no ${without.join(' or ')} to take away.` };
      if (!look && !adjust.length) look = 'enhance';
      // (the black & white look is grey already)
      if (look === 'bw') adjust = adjust.filter(a => a[0] !== 'gray');
      let strength = args.strength ?? (without.length ? replaced?.strength ?? 1 : 1);
      if (args.strengthBy) strength = clampStrength((replaced?.strength ?? 1) * args.strengthBy);
      else if (more !== 1 && args.strength == null || more !== 1 && args.strength === 1) strength = clampStrength((replaced?.strength ?? 1) * more);
      args = { ...args, look, strength, adjust };
      ctx.progress?.('Reading the passes', 0.3);
      const { meta, passes } = await loadPasses(rid, ['beauty', 'depth', 'ao', 'albedo', 'lighting']);
      if (!passes.beauty) throw new Error('That render has no beauty pass.');
      let img = passes.beauty, log = [], engine = '';
      if (args.neural) {
        ctx.progress?.('The server’s depth-guided enhancer', 0.45);
        const fd = new FormData();
        fd.append('color', await pngOf(img), 'color.png');
        if (passes.depth) fd.append('depth', await pngOf(passes.depth), 'depth.png');
        fd.append('preset', NEURAL_PRESET[args.look] || 'daylight');
        fd.append('strength', String(Math.max(0.1, Math.min(1, 0.65 * (args.strength || 1)))));
        const r = await fetch('/api/neural_render', { method: 'POST', body: fd });
        if (!r.ok) throw new Error('The server enhancer failed: ' + (await r.text()).slice(0, 160));
        engine = r.headers.get('X-Engine') || 'server enhancer';
        img = await imageDataOf(await r.blob(), img.width, img.height);
        log.push('server: depth-guided ' + (NEURAL_PRESET[args.look] || 'daylight'));
      }
      ctx.progress?.('Grading', 0.65);
      const steps = [...(args.look && IO.LOOKS[args.look] && !(args.neural && args.look === 'photoreal') ? IO.LOOKS[args.look].steps : []), ...(args.adjust || [])].filter(x => !without.includes(x[0]));
      const res = IO.applySteps(img, steps, passes, args.strength ?? 1);
      img = res.img; log = log.concat(res.log);
      ctx.progress?.('Saving', 0.9);
      const label = (args.look ? IO.LOOKS[args.look].label : 'Graded') + (args.adjust?.length && args.look ? ' + changes' : '') + (without.length ? ' without ' + without.join(', ') : '');
      const saved = await saveRender({ beauty: img, before: passes.beauty }, { kind: 'enhance', label, source: meta.id, w: img.width, h: img.height, steps: log, look: args.look || '', strength: args.strength ?? 1, engine, adjust: args.adjust || [], without });
      rememberRender(ctx, saved.id);
      const image = await renderImageResult(saved, label);
      ctx.mood?.('happy');
      const changes = [{ what: 'Render', from: replaced ? replaced.label || replaced.id : meta.label || meta.id, to: label }];
      if (args.look) changes.push({ what: 'Look', from: replaced?.look ? lookLabel(replaced.look) : '—', to: lookLabel(args.look) });
      if ((args.strength ?? 1) !== 1 || replaced && replaced.strength != null && replaced.strength !== args.strength) changes.push({ what: 'Strength', from: replaced?.strength != null ? fmt(replaced.strength, 2) : '1', to: fmt(args.strength ?? 1, 2) });
      const note = replaced ? ` In place of “${replaced.label}”, graded again from the picture before it (say “also” to add a look on top).` : '';
      // done again (“do the same but airy”), the grade reads the newest picture then
      const replayArgs = { ...args }; delete replayArgs.source; delete replayArgs.fresh; delete replayArgs.strengthBy; delete replayArgs.more;
      return { text: `${label}${(args.strength ?? 1) !== 1 ? ` at strength ${fmt(args.strength, 2)}` : ''}: ${log.join(' · ') || 'no change'}.${note} Click the picture to compare with “before” and see the passes.`, image, value: image, changes, replayArgs: args.fresh ? { ...replayArgs, fresh: true } : replayArgs, subjectLabel: label };
    },
  },
  {
    id: 'render.analyze', name: 'Look at a render', cat: 'analysis', acts: ['analyze', 'measure', 'check', 'explain', 'describe', 'tell'], kinds: ['question'],
    summary: 'Looks at the last render (or a new one): brightness, contrast, saturation, warmth, clipped shadows and highlights, its main colours, and what could improve it.',
    params: [],
    match(frame, ctx) {
      const t = frame.text.toLowerCase();
      if (senseOf(frame, ctx).sense === 'node') return null;
      if (!(mentionsRender(t) || /\b(colou?rs?|exposure|contrast|bright|dark)\b/.test(t) && subjectIs(ctx, 'render'))) return null;
      if (!(['analyze', 'measure', 'check', 'explain', 'describe', 'tell'].includes(frame.act) || frame.kind === 'question')) return null;
      return { score: 1.5, args: {} };
    },
    async run(args, ctx) {
      let rid = lastRender(ctx);
      if (!rid) rid = (await makeRender(ctx, { passes: ['beauty'], size: 1200, label: 'Render' })).meta.id;
      const { passes } = await loadPasses(rid, ['beauty']);
      const s = IO.stats(passes.beauty);
      const tips = [];
      if (s.brightness < 0.3) tips.push('it is dark: “make the render brighter” or “airy look”');
      if (s.brightness > 0.75) tips.push('it is bright: “a bit darker”');
      if (s.contrast < 0.45) tips.push('low contrast: “more contrast” or “enhance”');
      if (s.clippedBright > 0.02) tips.push(`${(s.clippedBright * 100).toFixed(1)} % of it is burnt white`);
      if (s.clippedDark > 0.05) tips.push(`${(s.clippedDark * 100).toFixed(1)} % is pure black`);
      if (s.saturation < 0.12) tips.push('colours are dull: “more vivid”');
      return { text: `The render (${s.width} × ${s.height}): brightness ${Math.round(s.brightness * 100)} %, contrast ${Math.round(s.contrast * 100)} %, saturation ${Math.round(s.saturation * 100)} %, ${s.warmth > 0.04 ? 'warm' : s.warmth < -0.04 ? 'cool' : 'neutral'} colour.\nMain colours: ${s.colors.map(c => `${c.hex} (${Math.round(c.share * 100)} %)`).join(', ')}.${tips.length ? '\nIdeas: ' + tips.join('; ') + '.' : ''}`, answer: true, value: s, swatches: s.colors.map(c => c.hex) };
    },
  },
  {
    id: 'render.download', name: 'Download a render', cat: 'render', acts: ['download', 'save', 'export'],
    summary: 'Downloads the last render’s passes as PNG files.',
    params: [{ name: 'passes', type: 'list', label: 'Passes', def: 'all' }],
    match(frame, ctx) {
      if (!/\b(download|save)\b/i.test(frame.text) || /\b(scene|template|node|graph|chat)\b/i.test(frame.text)) return null;
      // “… and download it”: it is the render when the conversation (or a part before) is about one
      if (!(mentionsRender(frame.text) || subjectIs(ctx, 'render') && pointsBack(frame))) return null;
      return { score: 1.5, args: { passes: passesNamed(frame.text) } };
    },
    async run(args, ctx) {
      const rid = lastRender(ctx);
      if (!rid) return { ok: false, text: 'There is no render yet. Say “render the view”.' };
      const meta = await renderMeta(rid), list = (await passList(meta)).filter(p => !args.passes?.length || args.passes.includes(p.name) || p.name === 'beauty');
      for (const p of list) { const a = document.createElement('a'); a.href = passUrl(p.rid, p.name); a.download = `${(meta.scene || 'render').replace(/[^\w-]+/g, '_')}_${rid}_${p.name}.png`; document.body.append(a); a.click(); a.remove(); await new Promise(r => setTimeout(r, 180)); }
      return { text: `Downloading ${plural(list.length, 'picture')}: ${list.map(p => p.name).join(', ')}.` };
    },
  },
];
