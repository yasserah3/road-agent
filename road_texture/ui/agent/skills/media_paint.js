// Media drawn from a sentence, with no 3D scene needed (phase 2). Everything is painted by code in the browser
// (paint/*.js): nothing is sent anywhere and the same sentence gives the same picture (“another one” changes
// the seed).
//   paint.scene      a landscape / seascape / city / sky from words: “draw a sunset over the sea with palm trees”
//   paint.animate    the same as a video: clouds drift, waves move, rain falls; or the light changes
//                    (“an animation of the sun setting over the mountains”, “a day to night video of a city”)
//   paint.texture    a seamless texture with its normal / roughness / height maps: “make a red brick texture”
//   paint.material   that texture saved as a library material, and put on objects (“put it on the garage”)
//   paint.palette    a colour palette from words (“a sunset palette”) or from the last picture
//   paint.title      a title card (“a title card that says "Welcome"”), or animated (“an intro animation …”)
//   paint.countdown  a countdown / counter video (“count down from 10”, “a counter from 0 to 5000”)
//   paint.plan       a plan of the open scene from above, each object's footprint with its name
import * as M from '../media.js';
import { passUrl } from '../passes.js';
import { describe, SCENE_NOUNS } from '../paint/describe.js';
import { paintScene, sayScene } from '../paint/landscape.js';
import { describeTexture, makeTexture, tiledPreview, kindIn, TEXTURE_WORDS, KINDS } from '../paint/pattern.js';
import { paletteFrom, paletteOfImage, paletteCard, titleCard, titleFrame, countFrame, planCard } from '../paint/cards.js';
import { recordVideo } from '../../web-video.js';
import { stageDraftVideo } from './cinema_video.js';
import { savePictures, chatRenders, renderPicture, namedObjects, titleIn, stop, VIDEO } from './media_scene.js';
import { plural } from './registry.js';

const lower = s => String(s || '').toLowerCase();
const whole = (frame, ctx) => lower(frame.raw || frame.text || ctx?.parsed?.text || '');
const DRAW = /\b(draw|paint|sketch|illustrate|doodle)\b/;
const MAKE = /\b(make|create|generate|design|give me|show me|produce|draw|paint|sketch|illustrate|render me|imagine)\b/;
const ART = /\b(pictures?|images?|paintings?|drawings?|illustrations?|sketch(es)?|artworks?|art|wallpapers?|backgrounds?|postcards?|scenery|landscapes?|seascapes?|cityscapes?|posters?|backdrops?)\b/;
// words that point at the open 3D scene: those requests stay with the scene skills
const SCENE3D = /\b(the|this|my|our) (scene|view|viewport|3d( view)?|model|camera|project|render)\b|\b(from|of|in) the (scene|view|3d)\b|\brender(ed|ing)?\b/;
// “paint the house red” is a material; “paint a …” or “paint me …” is a picture
const PAINT_OBJECT = /\bpaint (the|it|them|this|that|these|those|all|every|its|his|her)\b/;
const AI = /\b(ai|a\.i\.|stable ?diffusion|sdxl|comfy ?ui|automatic1111|a1111|forge|dall[- ]?e|midjourney|flux|openai|stability|diffusion|neural|machine learning)\b/;

// the size of a drawn picture: a format said (not “a landscape” or “tall trees”, which are what to draw)
function sizeOf(t, def = 1920) {
  const f = M.formatIn(t.replace(/\b(a|the|of|this|that)\s+landscapes?\b|\blandscapes?\s+(of|with|painting|picture|scene|image)\b|\btall\s+[a-z]+/g, ' '));
  const long = Math.max(256, Math.min(4096, M.longSideIn(t) || (f ? Math.min(f.long, 3000) : def)));
  const { w, h } = M.sizeFor(M.standardIn(t) ? 16 / 9 : f ? f.value : 16 / 9, long);
  return { w, h, format: f?.name || (M.standardIn(t) ? 'Wide 16:9' : '16:9') };
}
// a scene to paint: a scene noun, a reason to make a picture, and not the open 3D scene's own objects
function paintable(frame, ctx, { video = false } = {}) {
  const t = whole(frame, ctx);
  if (AI.test(t) || !SCENE_NOUNS.test(t)) return null;
  if (PAINT_OBJECT.test(t) && !ART.test(t)) return null;
  if (/\b(button|switch|checkbox|slider|panel|tab)\b|\b(the|a|this) settings?\b|\bsettings\b/.test(t)) return null;
  const draw = DRAW.test(t), art = ART.test(t), make = MAKE.test(t);
  if (!(draw || (make && (art || /\b(a|an|some)\s+(\w+\s+){0,3}(\w+)\b/.test(t))))) return null;
  if (!draw && SCENE3D.test(t)) return null;
  if (!draw && namedObjects(frame, ctx).ids.length) return null;
  if (video !== VIDEO.test(t) && !(video && /\b(moving|animated|loop(ing)?)\b/.test(t))) return null;
  // “make a time-lapse of the day” (the 3D scene) has no scene noun; “a sky” alone is a sky to paint
  return { t, draw, art };
}
// another picture of the same request: a new seed
function seedFor(ctx, t) {
  const again = /\b(another|again|a different|new one|one more|other)\b/.test(t);
  const own = ctx.memory.own;
  if (again && own.lastPaint) return (own.lastPaint.seed + 7919) >>> 0;
  return undefined;
}

// ------------------------------------------------------------------ materials of the library on objects
async function apiJson(url, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) }, body: opt.body && typeof opt.body !== 'string' ? JSON.stringify(opt.body) : opt.body });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof d.detail === 'string' ? d.detail : `Server error (${r.status}).`);
  return d;
}
async function putMaterialOn(ctx, ids, mid) {
  const K = ctx.K, undo = []; let slots = 0;
  for (const lid of ids) {
    const layer = K.layers?.().find(x => x.id === lid), oid = layer?.object?.id;
    if (!oid) continue;
    const cat = await apiJson(`/api/objects/${encodeURIComponent(oid)}/materials`);
    let rev = cat.revision;
    for (const s of cat.slots || []) {
      undo.push({ oid, slot: s.id, prev: s.replacement || null });
      const up = await apiJson(`/api/objects/${encodeURIComponent(oid)}/materials/${s.id}`, { method: 'POST', body: { material_id: mid, revision: rev } });
      rev = up.revision; slots++;
      await window.applySceneMaterialFromObject?.({ objectId: oid, slot: s.id, originalKey: s.original_key, all: false }).catch(() => false);
    }
    if (!cat.slots?.length || !(await window.applySceneMaterialFromObject?.({ objectId: oid, slot: cat.slots[0]?.id, all: false }).catch(() => false))) await window.reloadSceneObject?.(oid).catch(() => {});
  }
  // a mesh with no UV map shows a texture as one colour: say so (the Object editor's UV tab has Box unwrap)
  const noUv = ids.filter(lid => { let bad = false; for (const n of K.nodesOf?.(lid) || []) n.traverse(o => { if (o.isMesh && !o.geometry?.attributes?.uv) bad = true; }); return bad; })
    .map(lid => K.layers?.().find(x => x.id === lid)?.name || 'an object');
  return { slots, noUv, undo: undo.length ? async () => {
    for (const rec of undo) {
      const cat = await apiJson(`/api/objects/${encodeURIComponent(rec.oid)}/materials`).catch(() => null);
      if (!cat) continue;
      await apiJson(`/api/objects/${encodeURIComponent(rec.oid)}/materials/${rec.slot}`, { method: 'POST', body: { material_id: rec.prev, revision: cat.revision } }).catch(() => {});
      await window.reloadSceneObject?.(rec.oid).catch(() => {});
    }
  } : null };
}
const dataUrlOf = async url => { const b = await (await fetch(url)).blob(); return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(b); }); };
// the objects a texture request puts it on: “… on the garage”, “… to the selected objects”
function targetsOf(frame, ctx) {
  const t = whole(frame, ctx);
  if (!/\b(on|onto|to|for)\s+(the|it|them|this|that|my|all|every|selected|selection)\b/.test(t) && !/\b(apply|put|use|assign)\b/.test(t)) return { ids: [], label: '' };
  const named = namedObjects(frame, ctx);
  if (named.ids.length) return named;
  if (/\b(it|them|the selection|selected( objects?)?)\b/.test(t.replace(/\b(make|draw|paint|create|generate) (it|them)\b/g, ''))) {
    const sel = [...(window.rtaSceneAPI?.selectedIds || [])];
    if (sel.length) return { ids: sel, label: plural(sel.length, 'selected object') };
  }
  return { ids: [], label: '' };
}

async function video(ctx, { width, height, fps = 30, seconds, draw, label, note, source, changes }) {
  const W = Math.round(width / 2) * 2, H = Math.round(height / 2) * 2, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), frames = Math.max(2, Math.round(seconds * fps));
  const blob = await recordVideo({ canvas: c, width: W, height: H, fps, frames, draw: k => draw(g, W, H, k / fps, k / (frames - 1)), stopped: stop(ctx),
    progress: (d, n) => ctx.progress?.(`Video… ${Math.round(100 * d / n)}%`, d / n) });
  return stageDraftVideo(ctx, { blob, width: W, height: H, fps, duration: frames / fps, mime: 'video/webm', label, source, status: 'Draft Preview · Awaiting Approval', note, changes });
}
const secondsIn = (t, def) => { const m = /\b(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds?)\b/.exec(t); const mm = /\b(\d+(?:\.\d+)?)\s*(min|mins|minutes?)\b/.exec(t); return Math.max(1, Math.min(60, m ? +m[1] : mm ? +mm[1] * 60 : def)); };

// ------------------------------------------------------------------ the skills
export const mediaPaintSkills = [
  {
    id: 'paint.scene', name: 'Draw a picture from words', cat: 'render', anyAct: true,
    acts: ['draw', 'paint', 'sketch', 'make', 'create', 'generate', 'design', 'show', 'give', 'illustrate', 'imagine'],
    summary: 'Draws a picture from a sentence — no 3D scene needed: a sunset over the sea with palm trees, snowy mountains at night with the northern lights, a rainy city skyline at dusk, a desert road at noon, a forest with a river in autumn. Formats (square, phone, A4, banner, 4k), moods (warm, pastel, moody, neon, black and white, vintage, dreamy) and styles (painted, watercolour, flat, retro synthwave). “another one” draws a different one.',
    how: 'The sentence is read into a scene: the hour (dawn … night), the weather (clear, clouds, overcast, rain, storm, snow, fog), the land (sea, beach, lake, river, mountains, hills, desert, city, forest, fields, road), trees, houses, lighthouse, windmill, boats, birds, moon, aurora, rainbow, balloons, the season, the mood and the style. It is painted in layers from the sky to the front; far things take the colour of the air and lit sides face the sun. Nothing leaves this computer.',
    params: [{ name: 'text', type: 'text', label: 'What to draw' }, { name: 'long', type: 'number', label: 'Longest side (px)', def: 1920, min: 256, max: 4096 }],
    match(frame, ctx) {
      const p = paintable(frame, ctx); if (!p) return null;
      const s = sizeOf(p.t), title = titleIn(frame.raw || frame.text);
      return { score: p.draw || p.art ? 2.4 : 2.32, sure: true, args: { text: p.t, w: s.w, h: s.h, format: s.format, title: title?.title || '', subtitle: title?.subtitle || '' }, why: `Draw ${sayScene(describe(p.t))}, ${s.w} × ${s.h}.` };
    },
    async run(args, ctx) {
      const d = describe(args.text, { seed: seedFor(ctx, lower(args.text)) });
      const w = +args.w || 1920, h = +args.h || 1080;
      ctx.progress?.('Painting', 0.3);
      const pic = paintScene(d, { width: w, height: h });
      const shown = args.title ? M.titleOn(M.canvasOf(pic), args.title, { subtitle: args.subtitle }) : pic;
      ctx.memory.own.lastPaint = { text: args.text, seed: d.seed, w, h };
      const label = `Drawn · ${sayScene(d)}`;
      const { image } = await savePictures(ctx, args.title ? [['Picture', shown], ['Without the title', pic]] : [['Picture', pic]], { label, kind: 'paint', paint: { text: args.text, seed: d.seed } });
      ctx.mood?.('happy');
      return { text: `Drew ${sayScene(d)} (${w} × ${h}${d.style !== 'painted' ? `, ${d.style === 'watercolor' ? 'watercolour' : d.style} style` : ''}${d.moods.length ? `, ${d.moods.join(', ')}` : ''}). Say “another one” for a different one, or “animate it” to make it move.`, image, value: image,
        changes: [{ what: 'Picture', from: '—', to: `${w} × ${h}` }] };
    },
  },
  {
    id: 'paint.animate', name: 'Animated picture from words', cat: 'render', anyAct: true,
    acts: ['draw', 'paint', 'animate', 'make', 'create', 'generate', 'render', 'show', 'give'],
    summary: 'A video of a drawn scene: clouds drift, waves roll in, rain and snow fall, windmills turn, birds fly, the lighthouse turns; or the light changes — “the sun setting over the mountains”, “a day to night video of a city by the sea”, “sunrise over the desert”. Also “animate it” after a drawn picture.',
    how: 'Each frame is the same painted scene a moment later (the same seed, so nothing jumps); for a change of light the hour moves from one time to another between the first and the last frame. It is encoded frame by frame (WebM) and shown as a draft with the Save buttons.',
    params: [{ name: 'text', type: 'text', label: 'What to animate' }, { name: 'seconds', type: 'number', label: 'Seconds', def: 8, min: 1, max: 60 }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      const again = /\b(animate|make (it|this) move|bring (it|this) to life|make (it|this) (an? )?(video|animation|loop))\b/.test(t) && !/\b(the|this) (scene|view|model|camera)\b/.test(t) && ctx.memory.own.lastPaint && ctx.memory.subject?.kind === 'render';
      const p = again ? { t } : paintable(frame, ctx, { video: true });
      if (!p) return null;
      if (/\b(time[- ]?lapse)\b/.test(t) && !SCENE_NOUNS.test(t)) return null;
      const s = sizeOf(t, 1280);
      return { score: 2.5, sure: true, args: { text: again ? ctx.memory.own.lastPaint.text + ' ' + t : t, again: !!again, w: s.w, h: s.h, seconds: secondsIn(t, 8) }, why: `A ${secondsIn(t, 8)} s video of a drawn scene.` };
    },
    async run(args, ctx) {
      const t = lower(args.text), d0 = describe(args.text, { seed: args.again ? ctx.memory.own.lastPaint?.seed : seedFor(ctx, t) });
      // a change of light: “sun setting / going down”, “day to night”, “sunrise”, “dawn to noon”
      let from = d0.hour, to = d0.hour;
      if (/\b(sun ?set(ting)?|sun (going|goes) down|sundown|day (to|into) night|dusk falls|nightfall|evening falls)\b/.test(t)) { from = 17; to = 20.6; }
      else if (/\b(sun ?rise|sun (coming|comes|going|goes) up|sun rising|dawn breaks|night (to|into) day|daybreak)\b/.test(t)) { from = 5.2; to = 8.2; }
      else if (/\bfrom (dawn|morning|sunrise) to (night|evening|dusk|sunset)\b|\bwhole day\b|\ball day\b/.test(t)) { from = 6; to = 21; }
      if (from !== to) d0.hour = to > 12 && from > 12 ? 18.5 : from < 9 ? 6.5 : from;
      const W = +args.w || 1280, H = +args.h || 720, seconds = Math.max(1, Math.min(60, +args.seconds || 8));
      ctx.memory.own.lastPaint = { text: args.text, seed: d0.seed, w: W, h: H };
      const moving = from !== to ? `the light from ${hh(from)} to ${hh(to)}` : 'clouds, water and weather moving';
      return video(ctx, { width: W, height: H, seconds, label: `Animated · ${sayScene(d0)}`, source: 'agent-paint',
        note: `A ${seconds} s animation of ${sayScene(d0)}: ${moving}.`, changes: [{ what: 'Video', from: '—', to: `${W} × ${H}, ${seconds} s` }],
        draw: (g, w, h, sec, u) => { const d = from === to ? d0 : { ...d0, hour: from + (to - from) * u }; g.drawImage(paintScene(d, { width: w, height: h, t: sec }), 0, 0); } });
    },
  },
  {
    id: 'paint.texture', name: 'Draw a seamless texture', cat: 'materials', anyAct: true,
    acts: ['make', 'create', 'generate', 'draw', 'paint', 'design', 'give', 'show'],
    summary: 'Draws a seamless texture with its normal, roughness and height maps: marble, wood, wooden planks, brick, tiles, cobblestones, terrazzo, asphalt, concrete, fabric, leather, grass, sand, rust, brushed metal, camouflage, water, checker, stripes, dots, gradient, clouds, noise — in the colours said (“blue tiles”, “black and gold marble”), 128 … 2048 px. “… and put it on the garage” saves it as a material and puts it on.',
    how: 'Every noise and grid in it repeats exactly at the edges, so the picture tiles with no join (the second picture shows it 2 × 2). The normal map (OpenGL, green up) comes from the height map; roughness follows the material. Nothing is changed in the scene unless you ask to put it on something.',
    params: [{ name: 'text', type: 'text', label: 'Texture' }, { name: 'size', type: 'number', label: 'Size (px)', def: 1024, min: 128, max: 2048 }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (AI.test(t) || !MAKE.test(t) || /\b(button|switch|tab|panel|compression|update|road texture|texture size|max(imum)? texture|islands texture|2d texture|3d scene)\b/.test(t)) return null;
      const kind = kindIn(t), tex = TEXTURE_WORDS.test(t);
      if (!(tex && (kind || /\bpatterns?\b/.test(t)))) return null;
      if (PAINT_OBJECT.test(t) && !tex) return null;
      const target = targetsOf(frame, ctx);
      return { score: 2.4, sure: true, args: { text: t, apply: target.ids, applyLabel: target.label }, why: `A seamless ${KINDS[kind || 'noise'].label.toLowerCase()} texture${target.label ? `, put on ${target.label}` : ''}.` };
    },
    async run(args, ctx) {
      const spec = describeTexture(args.text);
      if (args.size) spec.size = Math.max(128, Math.min(2048, +args.size));
      ctx.progress?.('Drawing the texture', 0.1);
      await new Promise(r => setTimeout(r, 0));
      const tex = makeTexture(spec, { progress: p => ctx.progress?.('Drawing the texture', 0.1 + p * 0.7) });
      const label = `Texture · ${spec.label} ${spec.size} px${spec.seamless ? ', seamless' : ''}`;
      const { saved, image } = await savePictures(ctx, [['Colour', tex.color], ['Tiled 2 × 2', tiledPreview(tex)], ['Normal', tex.normal], ['Roughness', tex.rough], ['Height', tex.height]], { label, kind: 'texture', texture: { kind: spec.kind, size: spec.size, metal: tex.metal } });
      ctx.memory.own.lastTexture = { rid: saved.id, label: spec.label, metal: tex.metal, text: args.text };
      let extra = null;
      if (args.apply?.length) extra = await mediaPaintSkills.find(s => s.id === 'paint.material').run({ ids: args.apply, label: args.applyLabel }, ctx);
      ctx.mood?.('happy');
      return { text: `Drew a ${spec.seamless ? 'seamless ' : ''}${spec.label.toLowerCase()} texture, ${spec.size} × ${spec.size}, with its normal, roughness and height maps (open it to see each one).${extra ? ' ' + extra.text : ' Say “put it on the …” to use it as a material.'}`,
        image, value: image, undo: extra?.undo || null, focus: extra?.focus,
        changes: [{ what: 'Texture', from: '—', to: `${spec.label}, ${spec.size} px` }, ...(extra?.changes || [])],
        offer: extra ? null : { label: 'Save as material', skill: 'paint.material', args: {} } };
    },
  },
  {
    id: 'paint.material', name: 'Use the drawn texture as a material', cat: 'materials', anyAct: true,
    acts: ['put', 'apply', 'use', 'save', 'assign', 'make', 'turn', 'add'],
    summary: 'Saves the texture just drawn as a material of the library (colour, normal and roughness maps) and puts it on the objects named or selected: “put it on the garage”, “use the texture on the selected objects”, “save the texture as a material”.',
    how: 'The maps are saved like a material made in the Object editor (Materials → New material), then set on every material slot of each object; Undo puts the slots back as they were.',
    params: [],
    match(frame, ctx) {
      // (“make a marble texture and put it on the house”: the texture is made by the part before)
      const t = whole(frame, ctx), last = ctx.memory.own.lastTexture || (TEXTURE_WORDS.test(lower(ctx.parsed?.text)) && kindIn(lower(ctx.parsed?.text)) ? { label: KINDS[kindIn(lower(ctx.parsed.text))].label } : null);
      if (!last) return null;
      const about = /\b(it|this|that|the texture|the pattern|this texture|that texture|the drawn texture|the new texture)\b/.test(t);
      if (!about) return null;
      const save = /\b(save|keep|store|add)\b.*\b(as )?(a )?material\b|\b(turn|make) (it|this|that) (into )?a material\b|\bto the (material )?library\b/.test(t);
      const target = targetsOf(frame, ctx);
      if (!save && !target.ids.length) return null;
      return { score: 2.45, sure: true, args: { ids: target.ids, label: target.label }, why: target.label ? `Put the drawn ${last.label.toLowerCase()} on ${target.label}.` : `Save the drawn ${last.label.toLowerCase()} as a material.` };
    },
    async run(args, ctx) {
      const last = ctx.memory.own.lastTexture;
      if (!last) return { ok: false, text: 'Draw a texture first (“make a seamless marble texture”).' };
      const meta = await (await fetch('/api/agent/renders/' + encodeURIComponent(last.rid))).json();
      const byLabel = l => Object.entries(meta.labels || {}).find(([, v]) => v === l)?.[0];
      const maps = { base_color: await dataUrlOf(passUrl(last.rid, 'beauty')) };
      const n = byLabel('Normal'), r = byLabel('Roughness');
      if (n) maps.normal = await dataUrlOf(passUrl(last.rid, n));
      if (r) maps.roughness = await dataUrlOf(passUrl(last.rid, r));
      ctx.progress?.('Saving the material', 0.5);
      if (!last.mid) {
        const made = await apiJson('/api/agent/paint/material', { method: 'POST', body: { name: `${last.label} (drawn)`, maps, normal_convention: 'opengl' } });
        last.mid = made.material.id; last.matName = made.material.name;
      }
      const ids = args.ids || [];
      if (!ids.length) return { text: `Saved “${last.matName}” as a material of the library (Object editor → Materials).`, changes: [{ what: 'Library material', from: '—', to: last.matName }] };
      const put = await putMaterialOn(ctx, ids, last.mid);
      const uvNote = put.noUv.length ? ` ${put.noUv.join(', ')} ${put.noUv.length === 1 ? 'has' : 'have'} no UV map, so the texture shows as one colour there — give ${put.noUv.length === 1 ? 'it' : 'them'} one in the Object editor (UV tab → Box unwrap).` : '';
      return { text: `Put “${last.matName}” on ${args.label || plural(ids.length, 'object')} (${plural(put.slots, 'material slot')}).${uvNote}`, focus: ids, undo: put.undo,
        changes: [{ what: 'Library material', from: '—', to: last.matName }, { what: 'Material', from: 'as it was', to: `${last.matName} on ${args.label || plural(ids.length, 'object')}` }] };
    },
  },
  {
    id: 'paint.palette', name: 'Colour palette', cat: 'render', anyAct: true,
    acts: ['make', 'create', 'generate', 'give', 'show', 'draw', 'extract', 'get', 'pick', 'find', 'suggest', 'what'],
    summary: 'A colour palette card with hex codes: from a mood or place (“a sunset palette”, “a Scandinavian colour scheme”, “pastel colours”), from colours named (“a palette from navy to coral”), or the main colours of the last picture (“the palette of the last render”, “what colours are in this picture?”).',
    how: 'Named palettes are chosen sets of five colours; colours said are blended in steps; a picture\'s colours are found by grouping its pixels (k-means) and putting the biggest groups first.',
    params: [{ name: 'text', type: 'text', label: 'Palette' }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (/\bcommand palette\b/.test(t) || AI.test(t)) return null;
      const pal = /\bpalettes?\b|\bcolou?r (schemes?|swatch(es)?|combinations?|combos?|stories)\b|\bswatches\b|\b(main|dominant|key) colou?rs\b|\bwhat colou?rs (are|is) (in|used)\b/.test(t);
      if (!pal) return null;
      const fromPic = /\b(of|from|in) (the|this|that|my|last|latest) (last |latest )?(render|picture|image|photo|drawing|one)\b|\bthis picture\b|\bit\b/.test(t) && chatRenders(ctx).length > 0;
      return { score: 2.4, sure: true, args: { text: t, fromPic }, why: fromPic ? 'The main colours of the last picture.' : 'A colour palette card.' };
    },
    async run(args, ctx) {
      let colours, title;
      if (args.fromPic) {
        const rs = chatRenders(ctx), { img } = await renderPicture(rs[rs.length - 1]);
        colours = paletteOfImage(img, 6); title = 'Colours of the last picture';
      } else {
        const p = paletteFrom(args.text);
        if (!p) return { ok: false, text: 'Which palette? Name a mood or a place (sunset, ocean, forest, pastel, neon, Scandinavian, industrial, luxury …) or colours (“from navy to coral”).', ask: true };
        colours = p.colours; title = p.name === 'blend' || p.name === 'shades' ? 'Palette' : p.name[0].toUpperCase() + p.name.slice(1) + ' palette';
      }
      const card = paletteCard(colours, { title });
      const { image } = await savePictures(ctx, [['Palette', card]], { label: title, kind: 'palette', colours: colours.map(c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')) });
      const hexes = colours.map(c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase());
      return { text: `${title}: ${hexes.join(', ')}.`, image, value: hexes, changes: [{ what: 'Palette', from: '—', to: `${colours.length} colours` }] };
    },
  },
  {
    id: 'paint.title', name: 'Title card (still or animated)', cat: 'render', anyAct: true,
    acts: ['make', 'create', 'generate', 'design', 'give', 'draw', 'add', 'show'],
    summary: 'A title card: “a title card that says "Villa Sunset"”, “an end screen with "Thank you"”, on a gradient, dark or light background, or over the last picture (“over the last render”); animated (“an intro animation with the title …”, “animated text”) the letters rise in one after another.',
    how: 'The title is fitted to the width, the line under it smaller; the colours come from words (“in navy and gold”). The animation lasts 5 s unless said, and is a draft video with the Save buttons.',
    params: [{ name: 'title', type: 'text', label: 'Title' }, { name: 'subtitle', type: 'text', label: 'Line under it' }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (AI.test(t)) return null;
      const card = /\b(title|intro|opening|end|ending|closing|outro) (cards?|screens?|slides?|pages?|frames?|sequences?)\b|\btitle animation\b|\banimated (title|text|words?|logo text)\b|\btext animation\b|\bkinetic (text|type|typography)\b|\bintro animation\b|\blower thirds?\b/.test(t);
      if (!card) return null;
      const ti = titleIn(frame.raw || frame.text);
      const anim = VIDEO.test(t) || /\b(intro animation|title animation|animated|kinetic|moving)\b/.test(t);
      const over = /\bover (the|my|this) (last |latest )?(render|picture|image|photo|drawing)\b/.test(t);
      return { score: 2.45, sure: true, args: { title: ti?.title || '', subtitle: ti?.subtitle || '', anim, over, text: t, seconds: secondsIn(t, 5) }, why: `${anim ? 'An animated' : 'A'} title card${ti?.title ? ` “${ti.title}”` : ''}.` };
    },
    async run(args, ctx) {
      if (!args.title) return { ok: false, text: 'What should the title say? (“a title card that says "Welcome"”)', ask: true };
      const t = lower(args.text);
      const named = (await import('../paint/colour.js')).coloursIn(t);
      const colours = named.length >= 2 ? named : named.length === 1 ? [named[0], (await import('../paint/colour.js')).shift(named[0], -0.3)] : null;
      const bg = /\b(light|white|bright)\b/.test(t) ? 'light' : /\b(dark|black)\b/.test(t) ? 'dark' : 'gradient';
      let image = null;
      if (args.over) { const rs = chatRenders(ctx); if (rs.length) image = (await renderPicture(rs[rs.length - 1])).img; }
      const s = sizeOf(t, 1920);
      if (args.anim) {
        const seconds = Math.max(2, Math.min(30, +args.seconds || 5));
        return video(ctx, { width: Math.min(s.w, 1920), height: Math.min(s.h, 1920), seconds, label: `Title · ${args.title}`, source: 'agent-title',
          note: `A ${seconds} s title animation: “${args.title}”${args.subtitle ? ` / “${args.subtitle}”` : ''}.`, changes: [{ what: 'Title video', from: '—', to: `${seconds} s` }],
          draw: (g, w, h, sec) => titleFrame(g, w, h, { title: args.title, subtitle: args.subtitle, t: sec, colours, bg, image }) });
      }
      const c = document.createElement('canvas'); c.width = s.w; c.height = s.h;
      titleFrame(c.getContext('2d'), s.w, s.h, { title: args.title, subtitle: args.subtitle, t: 99, colours, bg, image });
      const r = await savePictures(ctx, [['Title card', c]], { label: `Title · ${args.title}`, kind: 'title' });
      return { text: `Made a title card “${args.title}”${args.subtitle ? ` with “${args.subtitle}” under it` : ''} (${s.w} × ${s.h}). Say “animate it” for a title animation.`, image: r.image, value: r.image, changes: [{ what: 'Title card', from: '—', to: args.title }] };
    },
  },
  {
    id: 'paint.countdown', name: 'Countdown or counter video', cat: 'render', anyAct: true,
    acts: ['make', 'create', 'generate', 'count', 'give', 'show', 'render'],
    summary: 'A countdown or counter video: “count down from 10”, “a 5 second countdown”, “a counter from 0 to 5000 in 4 seconds with the label "visitors"”.',
    how: 'A whole-number countdown ticks once a second with a ring running out; a big count rolls up and slows at the end. A draft video with the Save buttons.',
    params: [{ name: 'from', type: 'number', label: 'From', def: 10 }, { name: 'to', type: 'number', label: 'To', def: 0 }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (/\b(fps|frame|frames per second)\b/.test(t) || AI.test(t)) return null;
      const m = /\bcount ?down\b|\bcounter\b|\bcount (up|down)?\s*(from|to)\b|\bcounting (up|down)\b/.test(t);
      if (!m || !(MAKE.test(t) || /\bcount\b/.test(t))) return null;
      if (/\b(how many|count the|count all|count my)\b/.test(t)) return null;
      const nums = [...t.matchAll(/\b(\d[\d,]*)\b/g)].map(x => +x[1].replace(/,/g, '')).filter(Number.isFinite);
      const secM = /\b(\d+)\s*(s|sec|secs|seconds?)\b/.exec(t), down = /\bdown\b/.test(t);
      const vals = nums.filter(n => !secM || n !== +secM[1] || nums.filter(x => x === n).length > 1);
      let from = vals[0] ?? (down ? 10 : 0), to = vals[1] ?? (down || vals.length === 1 && /\bcount ?down\b/.test(t) ? 0 : 100);
      if (/\bcount ?down\b/.test(t) && vals.length === 0 && secM) { from = +secM[1]; to = 0; }
      const seconds = secM ? +secM[1] : Math.abs(to - from) <= 60 ? Math.abs(to - from) || 5 : 5;
      const lab = titleIn(frame.raw || frame.text);
      return { score: 2.45, sure: true, args: { from, to, seconds: Math.max(1, Math.min(60, seconds)), label: lab?.title || '', text: t }, why: `A ${from > to ? 'countdown' : 'counter'} from ${from} to ${to}.` };
    },
    async run(args, ctx) {
      const from = +args.from, to = +args.to, seconds = Math.max(1, Math.min(60, +args.seconds || 5)), s = sizeOf(lower(args.text || ''), 1280);
      const named = (await import('../paint/colour.js')).coloursIn(lower(args.text || ''));
      return video(ctx, { width: s.w, height: s.h, seconds: seconds + 0.6, label: `${from > to ? 'Countdown' : 'Counter'} ${from} → ${to}`, source: 'agent-count',
        note: `A ${from > to ? 'countdown' : 'counter'} from ${from} to ${to} in ${seconds} s.`, changes: [{ what: 'Video', from: '—', to: `${from} → ${to}, ${seconds} s` }],
        draw: (g, w, h, sec) => countFrame(g, w, h, { from, to, t: sec, seconds, colours: named.length ? named : null, label: args.label }) });
    },
  },
  {
    id: 'paint.plan', name: 'Plan of the scene from above', cat: 'render', anyAct: true,
    acts: ['draw', 'make', 'create', 'generate', 'export', 'show', 'give', 'render'],
    summary: 'A plan of the open scene drawn from above: each object\'s footprint with its name and height, a grid, a north arrow and a scale bar — “draw a site plan of the scene”, “make a map of the scene”, “a plan of the house and the garage”.',
    how: 'The footprints are the objects\' boxes on the ground (x east, z south, in metres), the darker the taller. Objects named are drawn alone; otherwise every visible object.',
    params: [],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (AI.test(t) || /\b(button|switch|tab|panel|window|checkbox|menu|press|click|toggle)\b/.test(t)) return null;
      if (!/\b(site|floor|scene|layout|top[- ]down|2d|ground) (plans?|maps?)\b|\bplans? (drawing )?of (the|this|my) (scene|site|project|layout)\b|\bmaps? of (the|this|my) (scene|site|project)\b|\b(draw|make|create|export|generate) (a |the )?(plan|map)\b|\bplan of (the )?\w+ and\b/.test(t)) return null;
      if (/\bplan view\b/.test(t) && !/\b(draw|picture|image|drawing|export)\b/.test(t)) return null;
      const objs = namedObjects(frame, ctx);
      return { score: 2.4, sure: true, args: { ids: objs.ids, label: objs.label }, why: `A plan from above${objs.label ? ` of ${objs.label}` : ''}.` };
    },
    async run(args, ctx) {
      const K = ctx.K, layers = (K.layers?.() || []).filter(l => !args.ids?.length || args.ids.includes(l.id));
      const items = [];
      for (const l of layers) {
        if (l.visible === false || l.hidden) continue;
        const b = K.boxOf?.(l.id); if (!b) continue;
        items.push({ name: l.name || 'Object', minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z, height: b.max.y - Math.max(0, b.min.y) });
      }
      if (!items.length) return { ok: false, text: 'There are no objects to draw: open a 3D scene first.' };
      const title = `${K.scene?.name || 'Scene'} — plan`;
      const card = planCard(items, { title, width: 2000, height: 2000 });
      const { image } = await savePictures(ctx, [['Plan', card]], { label: title, kind: 'plan' });
      return { text: `Drew a plan of ${plural(items.length, 'object')} from above, with names, heights, a north arrow and a scale bar.`, image, value: image, changes: [{ what: 'Plan', from: '—', to: plural(items.length, 'object') }] };
    },
  },
];
const hh = h => { h = ((h % 24) + 24) % 24; const H = Math.floor(h), m = Math.round((h - H) * 60); return `${String(H + (m === 60 ? 1 : 0)).padStart(2, '0')}:${String(m === 60 ? 0 : m).padStart(2, '0')}`; };
