// Render skills: render the view with its passes (beauty, albedo, normal, depth, AO, lighting, clay,
// wireframe, object ids), enhance or grade a render (named looks such as photoreal, cinematic, golden hour,
// or plain changes such as warmer, brighter, more contrast, sharper), the built-in depth-guided enhancer of
// the server (/api/neural_render), look at a picture (brightness, contrast, colours, clipping) and download
// it. Every render is saved under the workspace (agent/renders/<id>/<pass>.png); a click on it in the chat
// shows the passes.

import { renderPasses, saveRender, passUrl, imageDataOf, pngOf, DEFAULT_PASSES, PASS_ORDER, PASS_INFO } from '../passes.js';
import * as IO from '../image-ops.js';
import { plural } from './registry.js';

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
function sizeOf(text) {
  if (/\b(8k)\b/i.test(text)) return 4096;
  if (/\b(4k|uhd|2160p?)\b/i.test(text)) return 3840;
  if (/\b(2k|1440p?|qhd)\b/i.test(text)) return 2560;
  if (/\b(1080p?|full ?hd|fhd)\b/i.test(text)) return 1920;
  if (/\b(720p?|hd)\b/i.test(text)) return 1280;
  if (/\b(small|thumbnail|quick|preview)\b/i.test(text)) return 800;
  const m = /\b(\d{3,4})\s*(?:px|pixels)\b/i.exec(text);
  return m ? Math.max(256, Math.min(4096, +m[1])) : 1600;
}
function lookOf(text) {
  for (const [k, ws] of Object.entries(IO.LOOK_WORDS)) if (has(text, ws)) return k;
  return null;
}
// the plain changes a sentence asks of a picture: [[op, value], ...]
function adjustmentsOf(frame) {
  const t = frame.text.toLowerCase(), out = [];
  const amt = frame.amount != null ? frame.amount / 0.25 : (frame.values.find(v => v.unit === '%')?.num ?? 25) / 25;
  const push = (op, v) => out.push([op, v * amt]);
  if (/\bbright(er|en)?\b|\blighter\b|\bmore exposure\b/.test(t)) push('exposure', 0.35);
  if (/\bdark(er|en)\b|\bless exposure\b|\bdimmer\b/.test(t)) push('exposure', -0.35);
  if (/\bwarm(er)?\b/.test(t) && !/golden/.test(t)) push('temperature', 0.3);
  if (/\bcool(er)?\b|\bcolder\b/.test(t)) push('temperature', -0.3);
  if (/\bmore contrast\b|\bmore contrasty\b|\bpunchier\b|\bhigher contrast\b/.test(t)) out.push(['curves', { s: 0.22 * amt }]);
  if (/\bless contrast\b|\blower contrast\b|\bflatter\b/.test(t)) out.push(['curves', { s: -0.18 * amt }]);
  if (/\bmore (saturat|colou?r|vivid)|\bmore saturated\b|\bvivid\b|\bcolou?rful\b|\bsaturated\b/.test(t)) push('vibrance', 0.3);
  if (/\bless saturat|\bdesaturat|\bmuted\b|\bless colou?r/.test(t)) push('saturation', -0.3);
  if (/\bsharp(er|en)\b|\bcrisper\b/.test(t)) push('sharpen', 0.5);
  if (/\bsoft(er|en)\b|\bblurr(y|ier)\b/.test(t)) push('blur', 1.5);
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

export const renderSkills = [
  {
    id: 'render.passes', name: 'Render with passes', cat: 'render', acts: ['capture', 'render', 'create', 'make', 'take', 'show', 'show_me', 'give', 'export', 'save'],
    summary: 'Renders the 3D view with its passes — beauty, albedo, normal, depth, ambient occlusion, lighting, clay and object ids (wireframe on request) — and saves them. Click the render in the chat to see each pass.',
    how: 'Beauty is the view’s own refined still picture. The other passes are drawn into off-screen pictures with stand-in materials made from each object’s own (its colour maps, cut-outs and normal maps kept): albedo in sRGB, normals in camera space (R = +X, G = +Y, B = +Z toward the camera), depth along the view (near = white, the nearest and farthest 0.5 % set the range), clay under the scene’s lights with the view’s tone mapping, ids one colour per object. AO is worked out from depth and normals (12 samples a pixel within about half a metre, edge-keeping blur); lighting is beauty ÷ albedo. Sizes: “4k”, “1080p”, “800 px”…',
    params: [{ name: 'passes', type: 'list', label: 'Passes', def: DEFAULT_PASSES.join(', '), options: PASS_ORDER.filter(p => p !== 'mask') }, { name: 'size', type: 'number', label: 'Longest side (px)', def: 1600, min: 256, max: 4096 }],
    match(frame) {
      const t = frame.text;
      const named = passesNamed(t);
      const renderish = frame.act === 'capture' || frame.verb === 'render' || mentionsRender(t) || named.length && /\bpass(es)?\b/.test(t);
      if (!renderish) return null;
      if (frame.kind === 'question' && !/\b(can you|could you|please)\b/i.test(t)) return null;
      if (/\b(enhance|improve|grade|look|warmer|cooler|brighter|darker|cinematic|photoreal|realistic|analy[sz]e|download)\b/i.test(t) && !/\b(new|fresh|again)\b/i.test(t) && !/\bwith (the )?pass/i.test(t)) return { score: 0.8, args: {} };
      const passes = named.length ? ['beauty', ...named] : DEFAULT_PASSES;
      return { score: frame.act === 'capture' || frame.verb === 'render' ? 1.75 : 1.4, args: { passes, size: sizeOf(t) }, sure: true, why: `Passes: ${passes.join(', ')}.` };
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
    id: 'render.enhance', name: 'Enhance a render', cat: 'color', acts: ['enhance', 'improve', 'adjust', 'make', 'change', 'set', 'apply', 'grade', 'increase', 'decrease', 'render', 'capture', 'add', 'brighten', 'darken', 'warm', 'cool', 'sharpen', 'soften', 'blur'],
    summary: 'Enhances or grades the last render (or a new one): looks such as photoreal, cinematic, golden hour, moody, airy, foggy, night, black & white, vintage, or changes such as warmer, brighter, more contrast, sharper, softer, glow, haze. Uses the passes (AO for contact shadows, depth for haze). “photoreal with the server” adds the built-in depth-guided enhancer.',
    how: 'The picture is changed in linear light step by step (levels, curves, vibrance, clarity = local contrast, AO multiply, depth haze, bloom, vignette, grain …); “a bit” / “a lot” / “50 %” set how strong. The result is saved as a new render whose passes are the enhanced picture, the one before, and the source’s passes.',
    params: [{ name: 'look', type: 'select', label: 'Look', options: Object.keys(IO.LOOKS), def: 'enhance' }, { name: 'strength', type: 'number', label: 'Strength', def: 1, min: 0, max: 2, step: 0.05 }, { name: 'neural', type: 'bool', label: 'Server enhancer', def: false }],
    match(frame, ctx) {
      const t = frame.text.toLowerCase();
      const look = lookOf(t), adj = adjustmentsOf(frame);
      const wantsEnhance = /\b(enhance|improve|grade|grading|retouch|polish|post ?process|make it (look )?(better|nicer|real))\b/.test(t);
      const aboutRender = mentionsRender(t) || /^render\./.test(ctx.memory.last?.skill || '') || /\b(enhance)\b/.test(t);
      if (!wantsEnhance && !look && !adj.length) return null;
      if (!aboutRender && !wantsEnhance) {
        // "make it warmer" right after a render is about the render; otherwise the light or the settings
        return null;
      }
      const amount = frame.amount != null ? Math.min(2, frame.amount / 0.3) : frame.values.find(v => v.unit === '%') ? frame.values.find(v => v.unit === '%').num / 100 * 2 : 1;
      const neural = /\b(server|neural|ai|depth.guided)\b/.test(t);
      const fresh = /\b(new|fresh|again)\b/.test(t) && mentionsRender(t);
      // “make it cinematic” just after a render: “it” is that render, not a setting with the same option name
      const itIsRender = /^render\./.test(ctx.memory.last?.skill || '') && (!frame.target || frame.target.pronoun && (frame.target.words || []).every(w => lookOf(w) || adjustmentsOf({ text: w, words: [w], values: [] }).length));
      return { score: (wantsEnhance ? 1.6 : 1.35) + (mentionsRender(t) ? 0.15 : 0) + (itIsRender ? 0.45 : 0), args: { look: adj.length && ['warm', 'cool', 'crisp'].includes(look) ? null : look || (adj.length ? null : 'enhance'), adjust: adj, strength: amount, neural, fresh }, sure: wantsEnhance || mentionsRender(t) || itIsRender, why: `${look ? 'Look: ' + IO.LOOKS[look].label + '. ' : ''}${adj.length ? 'Changes: ' + adj.map(a => a[0]).join(', ') + '.' : ''}` };
    },
    async run(args, ctx) {
      let rid = args.fresh ? null : (args.source || lastRender(ctx));
      if (!rid) { ctx.progress?.('No render yet: rendering the view first', 0.05); rid = (await makeRender(ctx, { label: 'Render' })).meta.id; }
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
      const steps = [...(args.look && IO.LOOKS[args.look] && !(args.neural && args.look === 'photoreal') ? IO.LOOKS[args.look].steps : []), ...(args.adjust || [])];
      const res = IO.applySteps(img, steps, passes, args.strength ?? 1);
      img = res.img; log = log.concat(res.log);
      ctx.progress?.('Saving', 0.9);
      const label = (args.look ? IO.LOOKS[args.look].label : 'Graded') + (args.adjust?.length && args.look ? ' + changes' : '');
      const saved = await saveRender({ beauty: img, before: passes.beauty }, { kind: 'enhance', label, source: meta.id, w: img.width, h: img.height, steps: log, look: args.look || '', strength: args.strength ?? 1, engine });
      rememberRender(ctx, saved.id);
      const image = await renderImageResult(saved, label);
      ctx.mood?.('happy');
      return { text: `${label}: ${log.join(' · ') || 'no change'}. Click the picture to compare with “before” and see the passes.`, image, value: image, changes: [{ what: 'Render', from: meta.label || meta.id, to: label }] };
    },
  },
  {
    id: 'render.analyze', name: 'Look at a render', cat: 'analysis', acts: ['analyze', 'measure', 'check', 'explain', 'describe', 'tell'], kinds: ['question'],
    summary: 'Looks at the last render (or a new one): brightness, contrast, saturation, warmth, clipped shadows and highlights, its main colours, and what could improve it.',
    params: [],
    match(frame, ctx) {
      const t = frame.text.toLowerCase();
      if (!(mentionsRender(t) || /\b(colou?rs?|exposure|contrast|bright|dark)\b/.test(t) && /^render\./.test(ctx.memory.last?.skill || ''))) return null;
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
    match(frame, ctx) { return /\b(download|save)\b/i.test(frame.text) && (mentionsRender(frame.text) || /^render\./.test(ctx.memory.last?.skill || '')) && !/\bscene\b/i.test(frame.text) ? { score: 1.5, args: { passes: passesNamed(frame.text) } } : null; },
    async run(args, ctx) {
      const rid = lastRender(ctx);
      if (!rid) return { ok: false, text: 'There is no render yet. Say “render the view”.' };
      const meta = await renderMeta(rid), list = (await passList(meta)).filter(p => !args.passes?.length || args.passes.includes(p.name) || p.name === 'beauty');
      for (const p of list) { const a = document.createElement('a'); a.href = passUrl(p.rid, p.name); a.download = `${(meta.scene || 'render').replace(/[^\w-]+/g, '_')}_${rid}_${p.name}.png`; document.body.append(a); a.click(); a.remove(); await new Promise(r => setTimeout(r, 180)); }
      return { text: `Downloading ${plural(list.length, 'picture')}: ${list.map(p => p.name).join(', ')}.` };
    },
  },
];
