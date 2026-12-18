// Media from the 3D scene: pictures and videos the agent makes of the open scene, beyond one render.
//   image.poster     a picture at a format (square, phone 9:16, A4, banner, poster, wallpaper …) and size, sharp
//                    (drawn at that size, refined), with a title and a line under it if asked
//   image.series     the same view at several times of day or in several weathers, one sheet with each picture
//   image.sheet      a contact sheet: an object or the scene from several sides (or every saved view)
//   image.compare    two pictures side by side, one over the other, or split down the middle (the last two
//                    renders, a graded render and its source, or the view at two times)
//   image.panorama   a 360° panorama (equirectangular 2 : 1) from where the camera stands
//   video.timelapse  a time-lapse: the day from morning to night (or the weathers), the camera still or slowly
//                    pushing in, each step crossfaded into the next
//   video.slideshow  a video of the renders made in this chat (Ken Burns moves, crossfades, a title)
//   video.wipe       a before / after video: a line wipes from one picture to the other
// Every picture is saved as a render (click it in the chat: each part is a tab); every video is a draft in the
// chat with the Save buttons, as the other videos are. The time, the weather and the camera are put back after.

import * as M from '../media.js';
import { saveRender, passUrl } from '../passes.js';
import { renderImageResult } from './render.js';
import { stageDraftVideo, parseSpecifiers } from './cinema_video.js';
import { sunForHour, tuneSun, sunOf, timeNow } from './view.js';
import { extractSceneMetrics } from '../cinematography.js';
import { plural } from './registry.js';

const lower = s => String(s || '').toLowerCase();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const frames = (n = 2) => new Promise(r => { const go = k => k ? requestAnimationFrame(() => go(k - 1)) : r(); go(n); });
const ctrl = () => window.view3dControl;
const view = () => window.rta3DView;
export async function ensure3D() {
  if (view()?.renderer) return view();
  document.querySelector('.tabs .tab[data-tab="view3d"]')?.click();
  for (let i = 0; i < 100 && !view()?.renderer; i++) await sleep(50);
  if (!view()?.renderer) throw new Error('Open a 3D scene first (the 3D tab).');
  await sleep(150);
  return view();
}

// ------------------------------------------------------------------ words
export const PICTURE = /\b(pictures?|images?|photos?|photographs?|renders?|renderings?|stills?|screenshots?|snapshots?|shots?|posters?|wallpapers?|banners?|prints?|covers?|thumbnails?|sheets?|grids?|collages?|panoramas?|panoramic|postcards?|flyers?|views?)\b/;
export const VIDEO = /\b(videos?|clips?|footage|movies?|films?|reels?|animations?|animated|time[- ]?lapses?|slide ?shows?|montages?|gifs?)\b/;
// the times of day a sentence names, in order: [{label, hour?, preset}]
const TIME_WORDS = [
  [/\b(sunrise|daybreak|first light)\b/, 'Sunrise', 6.3], [/\bdawn\b/, 'Dawn', 6], [/\b(early morning)\b/, 'Early morning', 7], [/\bmorning\b/, 'Morning', 9],
  [/\b(noon|midday|mid-day|lunchtime)\b/, 'Noon', 13], [/\bafternoon\b/, 'Afternoon', 15.5], [/\b(golden hour|magic hour)\b/, 'Golden hour', 18.5],
  [/\bsunset\b/, 'Sunset', 19.4], [/\b(dusk|twilight)\b/, 'Dusk', 20.3], [/\b(evening)\b/, 'Evening', 19], [/\bblue hour\b/, 'Blue hour', 21],
  [/\b(midnight)\b/, 'Midnight', 0], [/\b(night|nighttime|night time)\b/, 'Night', 22], [/\b(daytime|day time|in the day|by day|day)\b/, 'Day', 12],
];
export function timesIn(text) {
  const t = lower(text).replace(/\btime[- ]?lapse\b/g, ' ').replace(/\btimes? of (the )?day\b/g, ' ');
  const found = [];
  for (const [rx, label, hour] of TIME_WORDS) {
    const m = rx.exec(t);
    if (!m) continue;
    // “day” as a time (“day and night”, “by day”), not “the day” / “a day” / “of the day” / “every day”
    if (label === 'Day' && ![...t.matchAll(/\b(daytime|day time|day)\b/g)].some(d => !/\b(the|a|of|every|each|whole|all|full|entire|per|one|this|that|to)\s+$/.test(t.slice(0, d.index)) || /\b(and|or|vs|versus|,)\s*$/.test(t.slice(0, d.index)) || /^\s*(and|or|vs|versus|,|to)\b/.test(t.slice(d.index + d[0].length)))) continue;
    if (found.some(f => f.label === label || Math.abs(f.at - m.index) < 2)) continue;
    found.push({ label, hour, at: m.index });
  }
  // clock times: “at 7 am, 12 and 6 pm”, “06:00”
  for (const m of t.matchAll(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|o'?clock|h)\b|\b(\d{1,2}):(\d{2})\b/g)) {
    let h = +(m[1] ?? m[4]), min = +(m[2] ?? m[5] ?? 0);
    const ap = m[3] || '';
    if (/^p/.test(ap) && h < 12) h += 12; if (/^a/.test(ap) && h === 12) h = 0;
    if (h > 24 || min > 59) continue;
    found.push({ label: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`, hour: h + min / 60, at: m.index, clock: true });
  }
  found.sort((a, b) => a.at - b.at);
  return found.map(f => ({ label: f.label, hour: f.hour, clock: !!f.clock }));
}
const DAY_ROUND = /\b(every|all|each|different|several|the) times? of (the )?day\b|\b(through|across|over|during|throughout) the (whole )?day\b|\bround the clock\b|\b(all|whole|full|entire) day\b|\bday (to|and|vs\.?|versus) night\b|\bnight (to|and) day\b|\b24 hours\b|\bfrom (morning|dawn|sunrise) (to|till|until) (night|evening|sunset|dusk|midnight)\b/;
const DEFAULT_DAY = [{ label: 'Dawn', hour: 6 }, { label: 'Morning', hour: 9 }, { label: 'Noon', hour: 13 }, { label: 'Golden hour', hour: 18.5 }, { label: 'Night', hour: 22 }];
// weathers named: clear / haze / fog / dense / dust
const WEATHER_WORDS = [[/\b(clear|sunny|clean air|no fog)\b/, 'clear', 'Clear'], [/\b(haze|hazy)\b/, 'haze', 'Haze'], [/\b(dense|thick|heavy) fog\b/, 'dense', 'Dense fog'], [/\b(fog|foggy|mist|misty)\b/, 'fog', 'Fog'], [/\b(dust|dusty|sand ?storm)\b/, 'dust', 'Dust']];
export function weathersIn(text) {
  const t = lower(text), out = [];
  for (const [rx, mode, label] of WEATHER_WORDS) {
    const m = rx.exec(t); if (!m) continue;
    if (mode === 'fog' && out.some(o => o.mode === 'dense')) continue;
    if (mode === 'clear' && /\bclear (the )?(selection|sky of)/.test(t)) continue;
    out.push({ mode, label, at: m.index });
  }
  return out.sort((a, b) => a.at - b.at).map(({ mode, label }) => ({ mode, label }));
}
const ALL_WEATHERS = /\b(every|all|each|different|several) (kinds? of )?weathers?\b|\ball (the )?weather (types|kinds|conditions)\b/;
// “with the title "Villa Sunset"”, “that says Coming soon”, “titled Spring”, “caption: …”
export function titleIn(raw) {
  const s = String(raw || '');
  const q = /["“”'‘’]([^"“”‘’]{1,120})["“”'‘’]/.exec(s);
  const sub = /\b(?:subtitle|tagline|and (?:a|the) line|underneath|below it)\s*[:,]?\s*["“”'‘’]([^"“”‘’]{1,160})["“”'‘’]/i.exec(s);
  if (q && (!sub || sub.index > q.index)) return { title: q[1].trim(), subtitle: sub && sub[1] !== q[1] ? sub[1].trim() : '' };
  const m = /\b(?:titled|entitled|with (?:the |a )?(?:title|heading|headline|caption|text|words?)|that says|which says|saying|caption)\s*[:,]?\s*(.{1,80}?)(?:\s+(?:in|at|on|as|with)\s+(?:the\s+)?(?:top|bottom|middle|centre|center|4k|1080p|8k|a4|a3)\b.*)?[.!?]?$/i.exec(s);
  return m ? { title: m[1].replace(/^(the|a)\s+/i, '').trim(), subtitle: '' } : null;
}
const titleWhere = text => /\b(at|on|in) the top\b|\btop of\b/.test(lower(text)) ? 'top' : /\b(middle|centre|center)\b/.test(lower(text)) ? 'middle' : 'bottom';
const NUM = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, sixteen: 16, a: 1, one: 1 };
const countIn = (text, rx, def) => { const m = rx.exec(lower(text)); if (!m) return def; const v = NUM[m[1]] ?? +m[1]; return Number.isFinite(v) && v > 0 ? v : def; };

// the scene objects a sentence names (whole words of their names), or “it” / “the selection” = what is selected
export function namedObjects(frame, ctx) {
  const t = ' ' + lower(frame.text).replace(/[^a-z0-9]+/g, ' ') + ' ';
  const layers = ctx?.K?.layers?.() || [];
  let best = [];
  for (const l of layers) {
    const n = lower(l.name).replace(/[^a-z0-9]+/g, ' ').trim();
    if (n.length >= 3 && t.includes(' ' + n + ' ')) best.push(l);
  }
  // a longer name wins over one inside it (“ground slab” over “ground”)
  best = best.filter(l => !best.some(o => o !== l && lower(o.name).includes(lower(l.name)) && o.name.length > l.name.length));
  if (best.length) return { ids: best.map(l => l.id), label: best.map(l => l.name).join(', ') };
  if (/\b(it|this|them|the selection|selected( objects?)?|what is selected)\b/.test(t)) {
    const sel = [...(ctx?.K?.sceneAPI?.selectedIds || window.rtaSceneAPI?.selectedIds || [])];
    if (sel.length) return { ids: sel, label: plural(sel.length, 'selected object') };
  }
  return { ids: [], label: '' };
}
function metricsOf(ctx, ids) {
  const v = view(), THREE = ctx.THREE;
  const nodes = ids?.length && ctx?.K?.nodesOf ? ids.flatMap(id => ctx.K.nodesOf(id) || []) : [];
  return extractSceneMetrics(THREE, v.world, nodes);
}

// ------------------------------------------------------------------ the light, the weather, the camera
// the camera brought to named objects for a picture of a shape (aspect = width ÷ height): the same direction
// of view (from at least a little above), near enough that the objects fill it with a margin
function frameFor(ctx, ids, aspect) {
  const v = view(), THREE = ctx.THREE; if (!ids?.length || !v?.camera) return false;
  const m = metricsOf(ctx, ids), c = new THREE.Vector3(...m.center), r = Math.max(0.3, m.radius);
  const dir = v.camera.position.clone().sub(v.controls.target); if (dir.lengthSq() < 1e-8) dir.set(0.55, 0.45, 0.85); dir.normalize();
  if (dir.y < 0.15) { const f = Math.hypot(dir.x, dir.z) || 1; dir.set(dir.x / f * 0.989, 0.15, dir.z / f * 0.989); }
  const half = THREE.MathUtils.degToRad(v.camera.fov) / 2, fit = Math.min(half, Math.atan(Math.tan(half) * (aspect || 16 / 9)));
  const dist = r / Math.sin(fit) * 1.12;
  setCamera(c.clone().addScaledVector(dir, dist).toArray(), c.toArray());
  return true;
}
// a place for the camera that sees the objects: rays from the place to the middle and the corners of the
// objects' box; when something else stands in the way, turn round them a little (up to 45° each way), then from
// higher up; the first clear place wins, else the one with the fewest rays in the way
function clearSpot(ctx, c, pos, ids) {
  const v = view(), THREE = ctx.THREE; if (!ids?.length || !v?.world || !THREE?.Raycaster) return pos;
  const own = new Set(), box = new THREE.Box3();
  for (const id of ids) { for (const n of ctx.K?.nodesOf?.(id) || []) n.traverse?.(o => own.add(o)); const b = ctx.K?.boxOf?.(id); if (b && !b.isEmpty()) box.union(b); }
  const mid = new THREE.Vector3(...c), pts = [mid];
  if (!box.isEmpty()) for (let i = 0; i < 8; i++) {
    const q = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
    pts.push(q.lerp(mid, 0.15));
  }
  const shown = o => { for (let p = o; p; p = p.parent) { if (!p.visible || p.userData?.rta_runtime || p.userData?.rtaOverlay) return false; } return true; };
  const ray = new THREE.Raycaster(), eye = new THREE.Vector3(), d = new THREE.Vector3();
  const inWay = p => {
    eye.set(...p); let n = 0;
    for (const q of pts) {
      d.copy(q).sub(eye); const len = d.length(); if (len < 1e-6) continue;
      ray.set(eye, d.normalize()); ray.far = len - 0.05;
      try { if (ray.intersectObject(v.world, true).some(h => h.object.isMesh && !own.has(h.object) && shown(h.object))) n++; } catch { /* a mesh that cannot be hit */ }
    }
    return n;
  };
  let best = pos, fewest = inWay(pos);
  if (!fewest) return pos;
  const dx = pos[0] - c[0], dz = pos[2] - c[2], flat = Math.hypot(dx, dz), up = pos[1] - c[1], dist = Math.hypot(flat, up), a0 = Math.atan2(dx, dz);
  const lifts = [Math.atan2(up, flat), Math.min(1.1, Math.atan2(up, flat) + 0.35), 1.1];
  for (const lift of lifts) for (const off of [0, 15, -15, 30, -30, 45, -45]) {
    if (lift === lifts[0] && off === 0) continue;
    const a = a0 + off * Math.PI / 180, p = [c[0] + Math.sin(a) * dist * Math.cos(lift), c[1] + dist * Math.sin(lift), c[2] + Math.cos(a) * dist * Math.cos(lift)];
    const n = inWay(p);
    if (!n) return p;
    if (n < fewest) { fewest = n; best = p; }
  }
  return best;
}
export function keepCamera() {
  const v = view(); if (!v?.camera) return () => {};
  const p = v.camera.position.clone(), t = v.controls.target.clone(), fov = v.camera.fov;
  return () => { v.camera.position.copy(p); v.controls.target.copy(t); v.camera.fov = fov; v.camera.updateProjectionMatrix(); v.controls.update(); v.invalidate?.(); };
}
export function setCamera(pos, tgt, fov) {
  const v = view();
  v.camera.position.set(...pos); v.controls.target.set(...tgt);
  if (fov) { v.camera.fov = fov; v.camera.updateProjectionMatrix(); }
  v.camera.lookAt(...tgt); v.controls.update(); v.camera.updateMatrixWorld(); v.invalidate?.();
}
// the time of day as it was, put back by the returned function
function keepTime() {
  const before = timeNow(), suns = Object.fromEntries(['dawn', 'golden', 'day', 'night'].map(p => [p, sunOf(p)])), touched = new Set();
  return {
    touch: p => touched.add(p),
    back: () => { for (const p of touched) tuneSun(p, suns[p]); const b = document.querySelector(`[data-time3d="${before}"]`); if (b) b.click(); else ctrl()?.setTime?.(before); },
  };
}
async function setHour(hour, keep) {
  const s = sunForHour(hour);
  keep?.touch(s.preset);
  tuneSun(s.preset, { elev: s.elev, azim: s.azim });
  const b = document.querySelector(`[data-time3d="${s.preset}"]`); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); else ctrl()?.setTime?.(s.preset);
  await settle();
  return s;
}
// the sky is made in a worker: wait for it and for the still picture to start again
async function settle(ms = 1100) { await frames(3); await sleep(ms); await frames(3); }
function keepWeather() {
  const before = { ...(ctrl()?.weather?.({}) || {}) };
  return () => { if (before.mode) ctrl()?.weather?.(before); };
}
async function setWeather(mode) {
  const c = ctrl(); if (!c?.weather) throw new Error('The weather is not ready yet (open the 3D tab once).');
  const dens = { clear: 0, haze: 35, fog: 70, dense: 130, dust: 60 };
  c.weather({ mode: mode === 'clear' ? 'clear' : mode, density: dens[mode] ?? 50 });
  await settle(500);
}

// one still of the view as it is now: drawn at w × h (refined when samples > 1), without the selection outline
async function still(w, h, samples = 6) {
  const v = await ensure3D(), sapi = window.rtaSceneAPI, sel = [...(sapi?.selectedIds || [])];
  if (sel.length && sapi.clearSelection) { sapi.clearSelection(); await frames(2); }
  try {
    const url = v.captureAt ? await v.captureAt({ width: w, height: h, samples }) : ctrl()?.capture?.();
    if (!url) throw new Error('The 3D view could not draw.');
    return await M.loadImage(url);
  } finally { if (sel.length && sapi.selectIds) sapi.selectIds(sel); }
}
// a picture's size for the view's own shape at a longest side
function viewSize(long, std) {
  const c = view()?.renderer?.domElement;
  // a video size said by name (720p, 1080p, full HD, 4K …) is 16 : 9 whatever the view's shape
  const r = std ? 16 / 9 : c && c.width && c.height ? c.width / c.height : 16 / 9;
  return M.sizeFor(r, long);
}

// ------------------------------------------------------------------ saving
function remember(ctx, rid) {
  const list = ctx.memory.own.renders = ctx.memory.own.renders || [];
  list.push(rid); if (list.length > 30) list.splice(0, list.length - 30);
  ctx.memory.subject = { kind: 'render', label: 'picture', rid };
}
// pictures: {name: canvas | ImageData}; the first one is the main picture (saved as beauty, the thumbnail)
export async function savePictures(ctx, pictures, meta) {
  const passes = {}, order = [], labels = {};
  let i = 0;
  for (const [label, pic] of pictures) {
    // (before / after keep their names: the viewer's Compare slider uses them)
    const name = i === 0 ? 'beauty' : label === 'before' || label === 'after' ? label : ('p' + String(i).padStart(2, '0') + '_' + lower(label).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')).slice(0, 32);
    passes[name] = pic instanceof ImageData ? pic : M.imageDataOf(pic.getContext ? pic : M.canvasOf(pic));
    order.push(name); labels[name] = label; i++;
  }
  ctx.progress?.('Saving the pictures', 0.96);
  const first = passes.beauty;
  const saved = await saveRender(passes, { kind: 'media', w: first.width, h: first.height, scene: ctx.K?.scene?.name || '', sceneId: ctx.K?.scene?.id || '', order, labels, ...meta });
  remember(ctx, saved.id);
  return { saved, image: await renderImageResult(saved, meta.label) };
}
// the renders of this chat (and its parents), newest last
export function chatRenders(ctx) {
  const own = ctx.memory.own.renders || [], inh = (ctx.memory.inherited || []).flatMap(m => m.renders || []);
  return [...new Set([...inh, ...own])];
}
export async function renderPicture(rid, pass = 'beauty') {
  const meta = await (await fetch('/api/agent/renders/' + encodeURIComponent(rid))).json();
  const name = (meta.passes || []).includes(pass) ? pass : (meta.passes || []).includes('beauty') ? 'beauty' : meta.passes?.[0];
  if (!name) throw new Error('That render has no picture.');
  return { meta, img: await M.loadImage(passUrl(rid, name)) };
}

export const videoSize = (sp, aspect) => {
  const long = sp.res === '4k' ? 3840 : sp.res === '1440p' ? 2560 : sp.res === '1080p' ? 1920 : 1280;
  const r = M.ASPECTS[aspect || sp.aspect || '16:9'] || 16 / 9;
  return M.sizeFor(r, long);
};
export const stop = ctx => () => Boolean(ctx?.signal?.aborted || (typeof ctx?.stopped === 'function' && ctx.stopped()));

// ------------------------------------------------------------------ the skills
export const mediaSceneSkills = [
  {
    id: 'image.poster', name: 'Picture at a format (poster, square, phone, A4, banner) with a title', cat: 'render', anyAct: true,
    acts: ['make', 'create', 'render', 'capture', 'take', 'give', 'export', 'save', 'design', 'generate'],
    summary: 'Draws the view as a picture of a format — square, Instagram portrait, phone 9:16 (story, wallpaper), A4 / A3 print, banner 3:1, poster 2:3, wallpaper 16:9, cinema 21:9 — at its own size (4k, 1080p, “2000 px”), refined, with a title and a line under it if asked (“with the title "Villa Sunset"”). Of named objects, the camera frames them first.',
    how: 'The view is drawn at the picture’s own width and height (not cut out of the screen), with up to 8 samples a pixel for a clean still. A title goes on a soft dark band at the bottom (or the top / middle when said) so it reads on any picture. The time of day and the camera are put back afterwards.',
    params: [{ name: 'format', type: 'select', label: 'Format', options: M.FORMATS.map(f => f.name), def: 'Poster 2:3' }, { name: 'long', type: 'number', label: 'Longest side (px)', def: 3000, min: 512, max: 8192 },
      { name: 'title', type: 'text', label: 'Title' }, { name: 'subtitle', type: 'text', label: 'Line under the title' }, { name: 'samples', type: 'number', label: 'Samples a pixel', def: 8, min: 1, max: 32 }],
    match(frame, ctx) {
      const t = lower(frame.text);
      if (VIDEO.test(t) && !/\b(poster|wallpaper|banner|cover)\b/.test(t)) return null;
      const fmt = M.formatIn(t), title = titleIn(frame.raw || frame.text);
      const pic = PICTURE.test(t);
      if (!(fmt && (pic || /\b(render|capture|take|make|create|design|export)\b/.test(t))) && !(title && pic && /\b(title|titled|text|caption|says|saying|heading|headline)\b/.test(t))) return null;
      if (/\b(panorama|panoramic|360|equirect|contact sheet|side by side|before and after|from all sides)\b/.test(t)) return null;
      const f = fmt || M.FORMATS.find(x => x.name === 'Wide 16:9');
      const long = M.longSideIn(t) || f.long;
      const objs = namedObjects(frame, ctx);
      return { score: 2.2, sure: true, args: { format: f.name, long, title: title?.title || '', subtitle: title?.subtitle || '', where: titleWhere(t), samples: /\b(quick|draft|fast)\b/.test(t) ? 1 : 8, targetIds: objs.ids, targetLabel: objs.label },
        why: `A ${f.name} picture, ${long} px on its longest side${title?.title ? `, titled “${title.title}”` : ''}${objs.label ? `, of ${objs.label}` : ''}.` };
    },
    async run(args, ctx) {
      const v = await ensure3D();
      const f = M.FORMATS.find(x => x.name === args.format) || M.FORMATS.find(x => x.name === 'Poster 2:3');
      const { w, h } = M.sizeFor(M.ASPECTS[f.ratio], Math.max(512, Math.min(8192, +args.long || f.long)));
      const back = keepCamera();
      try {
        if (args.targetIds?.length) { frameFor(ctx, args.targetIds, w / h); await settle(300); }
        ctx.progress?.(`Drawing ${w} × ${h}`, 0.2);
        const img = await still(w, h, +args.samples || 8);
        const c = M.canvasOf(img), pics = [];
        if (args.title || args.subtitle) { const plain = M.canvasOf(img); M.titleOn(c, args.title, { subtitle: args.subtitle, where: args.where || 'bottom' }); pics.push([f.name, c], ['Without the title', plain]); }
        else pics.push([f.name, c]);
        const { image } = await savePictures(ctx, pics, { label: `${f.name}${args.title ? ` · ${args.title}` : ''}`, format: f.name });
        ctx.mood?.('happy');
        return { text: `Made a ${f.name} picture, ${w} × ${h}${args.title ? `, titled “${args.title}”` : ''}${args.targetLabel ? ` of ${args.targetLabel}` : ''}. Click it to open it; Download keeps it.`, image, value: image,
          changes: [{ what: 'Picture', from: '—', to: `${f.name} ${w} × ${h}` }] };
      } finally { back(); }
    },
  },
  {
    id: 'image.series', name: 'The same view at several times of day or weathers', cat: 'render', anyAct: true,
    acts: ['make', 'create', 'render', 'capture', 'take', 'show', 'give', 'compare'],
    summary: 'Renders the same view at the times of day you name (“at dawn, noon and night”, “at 7 am, 1 pm and 6 pm”, “every time of day”, “day and night”) or in several weathers (“in clear weather, haze and fog”), and puts them on one sheet with their names; each picture is its own tab.',
    how: 'For each time the sun is put where it is at that hour (the same rule as “set the time to 5 pm”), the sky is made and the still picture refined; then the next. The sheet places them in rows. The time of day, the sun and the weather are put back as they were.',
    params: [{ name: 'times', type: 'text', label: 'Times (labels and hours)' }, { name: 'weathers', type: 'text', label: 'Weathers (clear, haze, fog, dense, dust)' }, { name: 'long', type: 'number', label: 'Each picture (px)', def: 1600 }],
    match(frame, ctx) {
      const t = lower(frame.text);
      if (VIDEO.test(t)) return null;
      const times = timesIn(t), weathers = weathersIn(t);
      const many = times.length >= 2 || DAY_ROUND.test(t), manyW = weathers.length >= 2 || ALL_WEATHERS.test(t);
      if (!many && !manyW) return null;
      if (!(PICTURE.test(t) || /\b(render|capture|series|set|sheet|compare|show (me )?(the )?(scene|view|house|it|this))\b/.test(t) || frame.verb === 'render')) return null;
      if (/\b(side by side|before and after|split)\b/.test(t) && times.length + weathers.length === 2) return null;   // two pictures side by side: image.compare
      const list = times.length >= 2 ? times : many ? DEFAULT_DAY : [];
      const wl = weathers.length >= 2 ? weathers : manyW ? WEATHER_WORDS.map(w => ({ mode: w[1], label: w[2] })).filter(w => w.mode !== 'dense') : [];
      const objs = namedObjects(frame, ctx);
      return { score: 2.3, sure: true, args: { times: wl.length && !times.length ? [] : list, weathers: wl, long: M.longSideIn(t) || 1600, targetIds: objs.ids, targetLabel: objs.label, std: M.standardIn(t) },
        why: list.length && !(wl.length && !times.length) ? `The view at ${list.map(x => x.label).join(', ')}.` : `The view in ${wl.map(x => x.label).join(', ')}.` };
    },
    async run(args, ctx) {
      const v = await ensure3D();
      const times = Array.isArray(args.times) ? args.times : [], weathers = Array.isArray(args.weathers) ? args.weathers : [];
      const steps = times.length ? times.map(x => ({ label: x.label, hour: +x.hour })) : weathers.map(x => ({ label: x.label, weather: x.mode }));
      if (steps.length < 2) return { ok: false, text: 'Name two times of day or two weathers or more (“at dawn, noon and night”).' };
      const { w, h } = viewSize(Math.max(480, Math.min(3840, +args.long || 1600)), args.std);
      const kt = keepTime(), kw = keepWeather(), back = keepCamera(), items = [];
      try {
        if (args.targetIds?.length) { frameFor(ctx, args.targetIds, w / h); await settle(300); }
        for (let i = 0; i < steps.length; i++) {
          if (stop(ctx)()) break;
          const s = steps[i];
          ctx.progress?.(`${s.label} (${i + 1} of ${steps.length})`, (i + 0.2) / steps.length);
          if (s.hour != null) await setHour(s.hour, kt); else await setWeather(s.weather);
          items.push({ label: s.label, img: await still(w, h, 6) });
        }
      } finally { kt.back(); kw(); back(); }
      if (items.length < 2) return { ok: false, text: 'Stopped before two pictures were made.' };
      const sheet = M.grid(items, { cols: items.length <= 3 ? items.length : items.length === 4 ? 2 : 3 });
      const { image } = await savePictures(ctx, [['Sheet', sheet], ...items.map(x => [x.label, M.canvasOf(x.img)])], { label: `${items.map(x => x.label).join(' · ')}`, series: items.map(x => x.label) });
      ctx.mood?.('happy');
      return { text: `Rendered the view ${times.length ? 'at' : 'in'} ${items.map(x => x.label).join(', ')} (${w} × ${h} each) and put them on one sheet. Each picture is its own tab when you open it. The ${times.length ? 'time of day' : 'weather'} is back as it was.`, image, value: image,
        changes: [{ what: 'Pictures', from: '—', to: plural(items.length, 'picture') + ' + a sheet' }] };
    },
  },
  {
    id: 'image.sheet', name: 'Contact sheet from several sides', cat: 'render', anyAct: true,
    acts: ['make', 'create', 'render', 'capture', 'take', 'show', 'give'],
    summary: 'Pictures of an object or the whole scene from several sides on one sheet: “show the house from all sides”, “a contact sheet of the tower from 8 angles”, “a turnaround of the garage”, “a grid of every saved view”; “and one from above” adds a top view.',
    how: 'The camera goes round the object’s box at the same height (a little above it), the distance that fits it in the view, one picture every 360 ÷ N degrees starting at the front (south); “from above” adds a straight-down view. With “saved views”, one picture per saved view. The camera is put back after.',
    params: [{ name: 'count', type: 'number', label: 'Sides', def: 4, min: 2, max: 16 }, { name: 'top', type: 'bool', label: 'A view from above too', def: false }, { name: 'source', type: 'select', options: ['around', 'views'], def: 'around', label: 'Pictures of' }],
    match(frame, ctx) {
      const t = lower(frame.text);
      if (VIDEO.test(t)) return null;
      const views = /\b(all|every|each|my) (the )?saved (camera )?views\b|\bsaved views\b.*\b(sheet|grid|pictures?|renders?)\b|\b(sheet|grid|pictures?|renders?) of (all |every |each |the )?(my )?saved views\b/.test(t);
      const around = /\bcontact sheet\b|\bturn ?around (sheet|of)\b|\bturnaround\b|\bfrom (all|every|each|four|4|several|different|multiple|many|eight|8|six|6|three|3|two|2|\d+) (sides|angles|directions|views|viewpoints)\b|\b(all|four|4|eight|8|six|6) sides\b|\bfront,? (back|side)\b.*\b(sides?|back)\b|\b(grid|sheet) of (views|angles)\b|\bmulti[- ]?view\b|\bevery angle\b/.test(t);
      if (!views && !around) return null;
      if (!(PICTURE.test(t) || /\b(sheet|turnaround|show|render|capture)\b/.test(t))) return null;
      const count = views ? 0 : countIn(t, /\b(\d+|two|three|four|five|six|eight|ten|twelve|sixteen) (sides|angles|directions|views|viewpoints)\b/, /\b(all|every) (sides|angles)\b/.test(t) ? 4 : 4);
      const objs = namedObjects(frame, ctx);
      return { score: 2.25, sure: true, args: { count: Math.max(2, Math.min(16, count || 4)), top: /\b(from )?(above|the top|overhead|top view|bird'?s?[- ]eye)\b/.test(t), source: views ? 'views' : 'around', targetIds: objs.ids, targetLabel: objs.label, long: M.longSideIn(t) || 1280, std: M.standardIn(t) },
        why: views ? 'One picture per saved view on a sheet.' : `${objs.label || 'The scene'} from ${count || 4} sides on a sheet.` };
    },
    async run(args, ctx) {
      const v = await ensure3D();
      const { w, h } = viewSize(Math.max(480, Math.min(2560, +args.long || 1280)), args.std);
      const back = keepCamera(), items = [];
      try {
        if (args.source === 'views') {
          const list = v.shotsPanel?.list?.() || [];
          if (!list.length) return { ok: false, text: 'There are no saved views yet (Views panel → Save view).' };
          for (let i = 0; i < list.length && i < 24; i++) {
            const s = list[i]; ctx.progress?.(`View “${s.name || i + 1}”`, i / list.length);
            const pos = s.position || s.pos, tgt = s.target || s.tgt;
            if (pos && tgt) setCamera(pos, tgt, s.fov); else v.shotsPanel?.go?.(s.id ?? i);
            await settle(350);
            items.push({ label: s.name || `View ${i + 1}`, img: await still(w, h, 4) });
          }
        } else {
          const m = metricsOf(ctx, args.targetIds), n = Math.max(2, Math.min(16, +args.count || 4));
          const cam = v.camera, half = (cam.fov || 40) * Math.PI / 360, fit = Math.min(half, Math.atan(Math.tan(half) * (w / h)));
          const r = Math.max(0.5, m.radius), dist = r / Math.sin(fit) * 1.05, c = m.center;
          const lift = Math.max(0.12, Math.min(0.45, (m.size?.[1] || r) / (2 * dist) + 0.12));
          const names = n === 4 ? ['Front', 'Right', 'Back', 'Left'] : null;
          for (let i = 0; i < n; i++) {
            const ang = i * 2 * Math.PI / n;                    // the front first: from the south (+z), then round to the right (+x)
            const pos = [c[0] + Math.sin(ang) * dist * Math.cos(lift), c[1] + dist * Math.sin(lift), c[2] + Math.cos(ang) * dist * Math.cos(lift)];
            ctx.progress?.(`Side ${i + 1} of ${n}`, i / (n + (args.top ? 1 : 0)));
            setCamera(clearSpot(ctx, c, pos, args.targetIds), c);
            await settle(350);
            items.push({ label: names ? names[i] : `${Math.round(i * 360 / n)}°`, img: await still(w, h, 4) });
          }
          if (args.top) { setCamera([c[0], c[1] + dist * 1.05, c[2] + dist * 0.02], c); await settle(350); items.push({ label: 'From above', img: await still(w, h, 4) }); }
        }
      } finally { back(); }
      const sheet = M.grid(items, { cols: items.length <= 4 ? Math.min(items.length, 2) : items.length <= 9 ? 3 : 4, title: args.targetLabel || '' });
      const { image } = await savePictures(ctx, [['Sheet', sheet], ...items.map(x => [x.label, M.canvasOf(x.img)])], { label: `${args.targetLabel || (args.source === 'views' ? 'Saved views' : 'Scene')} · ${plural(items.length, args.source === 'views' ? 'view' : 'side')}` });
      ctx.mood?.('happy');
      return { text: `Made a sheet of ${plural(items.length, 'picture')}${args.targetLabel ? ` of ${args.targetLabel}` : ''}${args.source === 'views' ? ' (one per saved view)' : ''}. Each one is its own tab when you open it; the camera is back where it was.`, image, value: image,
        changes: [{ what: 'Pictures', from: '—', to: plural(items.length, 'picture') + ' + a sheet' }] };
    },
  },
  {
    id: 'image.compare', name: 'Two pictures side by side (before / after)', cat: 'color', anyAct: true,
    acts: ['make', 'create', 'compare', 'show', 'put', 'render', 'give', 'place'],
    summary: 'Puts two pictures together: side by side, one over the other (“on top of each other”), split down the middle or across (“split”, “diagonal”) — the last two renders, a graded render with the one before (“before and after”), or the view at two times (“day and night side by side”).',
    how: 'With two times or weathers named, the view is rendered at each; otherwise the last render with its “before” picture, or the last two renders. Labels go in the corners (Before / After, or the times); the result opens with the compare slider too.',
    params: [{ name: 'mode', type: 'select', options: ['side', 'stack', 'split', 'diagonal'], def: 'side', label: 'How' }],
    match(frame, ctx) {
      const t = lower(frame.text);
      if (VIDEO.test(t)) return null;
      const said = /\bbefore (and|&|\/|vs\.?) after\b|\bside[- ]by[- ]side\b|\b(split|half and half|diagonal) (picture|image|view|screen|render|comparison)\b|\bcomparison (picture|image|render|shot)\b|\bcompare (the )?(last|these|those|my) (two )?(renders?|pictures?|images?|shots?)\b|\bnext to each other\b|\b(one )?(on top of|over|above) (each other|the other)\b/.test(t);
      if (!said) return null;
      if (/\b(objects?|copies|duplicates?|place|put the|arrange|line up|row)\b/.test(t) && !PICTURE.test(t) && !timesIn(t).length && !/before (and|&) after/.test(t)) return null;
      const times = timesIn(t), weathers = weathersIn(t);
      const mode = /\b(on top of|one over|above|stack(ed)?|top and bottom)\b/.test(t) ? 'stack' : /\bdiagonal\b/.test(t) ? 'diagonal' : /\b(split|half and half|halves)\b/.test(t) ? 'split' : 'side';
      const objs = namedObjects(frame, ctx);
      return { score: 2.25, sure: true, args: { mode, times: times.slice(0, 2), weathers: times.length >= 2 ? [] : weathers.slice(0, 2), targetIds: objs.ids, long: M.longSideIn(t) || 1600, std: M.standardIn(t) },
        why: times.length >= 2 ? `The view at ${times[0].label} and ${times[1].label}, ${mode}.` : weathers.length >= 2 ? `The view in ${weathers[0].label} and ${weathers[1].label}, ${mode}.` : `The last two pictures, ${mode}.` };
    },
    async run(args, ctx) {
      const v = await ensure3D();
      let a, b, labels = ['Before', 'After'];
      const times = args.times || [], weathers = args.weathers || [];
      if (times.length >= 2 || weathers.length >= 2) {
        const { w, h } = viewSize(Math.max(480, Math.min(3840, +args.long || 1600)), args.std);
        const kt = keepTime(), kw = keepWeather(), back = keepCamera();
        try {
          if (args.targetIds?.length) { frameFor(ctx, args.targetIds, w / h); await settle(300); }
          const two = times.length >= 2 ? times : weathers;
          const pics = [];
          for (const s of two) { ctx.progress?.(s.label, pics.length / 2); if (s.hour != null) await setHour(+s.hour, kt); else await setWeather(s.mode); pics.push(await still(w, h, 6)); }
          [a, b] = pics; labels = two.map(x => x.label);
        } finally { kt.back(); kw(); back(); }
      } else {
        const rs = chatRenders(ctx);
        if (!rs.length) return { ok: false, text: 'There is no render to compare yet: render the view first (or name two times: “day and night side by side”).' };
        const last = await (await fetch('/api/agent/renders/' + encodeURIComponent(rs[rs.length - 1]))).json();
        const lp = last.passes || [];
        if (lp.includes('before') && lp.includes('after')) {        // a comparison made before: its own two pictures
          a = (await renderPicture(last.id, 'before')).img; b = (await renderPicture(last.id, 'after')).img;
          const ls = String(last.label || last.meta?.label || '').split(' · '); if (ls.length === 2 && ls[0] && ls[1]) labels = ls;
        } else if (lp.includes('before')) { a = (await renderPicture(last.id, 'before')).img; b = (await renderPicture(last.id, lp.includes('enhanced') ? 'enhanced' : 'beauty')).img; }
        else if (rs.length >= 2) { a = (await renderPicture(rs[rs.length - 2])).img; b = (await renderPicture(last.id)).img; labels = ['Earlier', 'Latest']; }
        else return { ok: false, text: 'There is only one render: make another one (or grade it) to compare the two.' };
      }
      const mode = ['side', 'stack', 'split', 'diagonal'].includes(args.mode) ? args.mode : 'side';
      const both = M.pair(a, b, { mode, labels });
      const { image } = await savePictures(ctx, [['Compared', both], ['before', M.canvasOf(a)], ['after', M.canvasOf(b)]], { label: `${labels[0]} · ${labels[1]}` });
      // (the viewer's Compare slider uses the passes named before / after)
      ctx.mood?.('happy');
      return { text: `Put ${labels[0]} and ${labels[1]} ${mode === 'side' ? 'side by side' : mode === 'stack' ? 'one over the other' : mode === 'split' ? 'split down the middle' : 'split across'}. Open it to see each one on its own.`, image, value: image,
        changes: [{ what: 'Comparison', from: '—', to: `${labels[0]} | ${labels[1]}` }] };
    },
  },
  {
    id: 'image.panorama', name: '360° panorama', cat: 'render', anyAct: true,
    acts: ['make', 'create', 'render', 'capture', 'take', 'give', 'export', 'save', 'shoot'],
    summary: 'A 360° panorama (equirectangular, 2 : 1) from where the camera stands — for VR viewers, 360 photo sites and sky domes. “take a 360 photo”, “render a panorama in 8k”, “a spherical picture from the middle of the street”.',
    how: 'Six square views (a cube) are drawn from the camera’s point with the scene’s sky, lights and shadows, then each pixel of the 2 : 1 picture looks up its direction in the cube; the view’s tone mapping (AgX) and exposure are applied as the screen does. Post effects of the live view (bloom, the Look panel) are not in it.',
    params: [{ name: 'width', type: 'number', label: 'Width (px)', def: 4096, min: 1024, max: 8192 }],
    match(frame) {
      const t = lower(frame.text);
      const pano = /\b(panoramas?|panoramic|equirect\w*|spherical (picture|image|photo|render|view|panorama)|photo ?sphere|360 ?(°|degrees?|deg)? ?(photos?|pictures?|images?|renders?|panoramas?|stills?|views?|shots?|snapshots?|screenshots?|vr)|vr (photo|picture|image|panorama))\b/.test(t);
      if (!pano || (VIDEO.test(t) && !/\bpanoram/.test(t))) return null;
      if (/\b(video|clip|footage|movie|orbit)\b/.test(t)) return null;
      const long = M.longSideIn(t);
      return { score: 2.3, sure: true, args: { width: long ? Math.min(8192, Math.max(1024, long >= 3840 ? (long >= 7680 ? 8192 : 4096) : long)) : 4096 }, why: '360° panorama from the camera.' };
    },
    async run(args, ctx) {
      const v = await ensure3D(), THREE = ctx.THREE;
      const W = Math.max(1024, Math.min(8192, +args.width || 4096));
      const hide = [];
      v.scene.traverse(o => { if (o.isTransformControlsRoot || /^TransformControls/.test(o.type || '') || o.userData?.rtaOverlay || o.userData?.rta_runtime || o.userData?.interiorMark) hide.push(o); });
      ctx.progress?.('Drawing the six views', 0.3);
      await frames(2);
      const img = M.equirect(THREE, v.renderer, v.scene, v.camera.position.clone(), { width: W, hide });
      v.invalidate?.();
      const { image } = await savePictures(ctx, [['Panorama', img]], { label: `360° panorama ${W} × ${W / 2}`, panorama: true });
      ctx.mood?.('happy');
      return { text: `Made a 360° panorama, ${W} × ${W / 2}, from where the camera stands. It opens in any 360 viewer (Download keeps it as a PNG).`, image, value: image,
        changes: [{ what: 'Panorama', from: '—', to: `${W} × ${W / 2}` }] };
    },
  },
  {
    id: 'video.timelapse', name: 'Time-lapse of the day (or the weather)', cat: 'video', anyAct: true,
    acts: ['make', 'create', 'render', 'record', 'shoot', 'capture', 'take', 'film', 'show', 'give'],
    summary: 'A time-lapse video of the open scene: the light from morning to night (or the hours you name, “from 6 am to 10 pm”), or the weathers one after another, each step crossfaded into the next; the camera still, or slowly pushing in (“with a slow push”), around named objects too.',
    how: 'The view is rendered at each hour (the sun where it is then, every 1.5 hours by default), then the pictures are joined into a video, each held and crossfaded into the next so the light flows; a slow push-in or Ken Burns moves when asked. Length: “10 seconds”; size “1080p”; “vertical” for 9:16. The time and the weather are put back afterwards.',
    params: [{ name: 'from', type: 'number', label: 'From (hour)', def: 6 }, { name: 'to', type: 'number', label: 'To (hour)', def: 22 }, { name: 'steps', type: 'number', label: 'Pictures', def: 10, min: 3, max: 30 }, { name: 'seconds', type: 'number', label: 'Length (s)', def: 10 }, { name: 'motion', type: 'select', options: ['none', 'push', 'kenburns'], def: 'push', label: 'Camera' }],
    match(frame, ctx) {
      const t = lower(frame.text);
      const lapse = /\btime[- ]?lapses?\b/.test(t), dayVideo = VIDEO.test(t) && (DAY_ROUND.test(t) || /\b(sun (moving|moves|going|crossing|rising|setting|across)|light changing|day passing|passing of the day|from (dawn|morning|sunrise|\d{1,2} ?(am|pm)?) (to|till|until) )/.test(t));
      const weatherVideo = VIDEO.test(t) && (ALL_WEATHERS.test(t) || weathersIn(t).length >= 2) && /\b(weathers?|fog|haze|clear)\b/.test(t);
      if (!lapse && !dayVideo && !weatherVideo) return null;
      // “make it a timelapse” / “speed it up as a timelapse” of a video made: the Video Editor's speed
      if (lapse && !DAY_ROUND.test(t) && !timesIn(t).length && !weathersIn(t).length && /\b(it|this|that|the (video|clip))\b/.test(t) && !/\b(of|for) (the )?(day|sun|light|sky|scene|house|building|street|tower)\b/.test(t) && ctx?.memory?.own?.pendingVideo) return null;
      const times = timesIn(t), sp = parseSpecifiers(frame.text);
      const range = /\bfrom ([^ ]+(?: (?:am|pm))?) (?:to|till|until) ([^ ]+(?: (?:am|pm))?)/.exec(t);
      let from = 6, to = 22;
      if (times.length >= 2) { from = times[0].hour; to = times[times.length - 1].hour; if (to <= from) to += 24; }
      const weathers = weatherVideo && !times.length ? (weathersIn(t).length >= 2 ? weathersIn(t) : WEATHER_WORDS.map(w => ({ mode: w[1], label: w[2] })).filter(w => w.mode !== 'dense')) : [];
      const motion = /\b(still|static|locked|tripod|fixed|no (camera )?move)/.test(t) ? 'none' : /\bken ?burns\b|\bpan(ning)?\b/.test(t) ? 'kenburns' : 'push';
      const objs = namedObjects(frame, ctx);
      return { score: 2.45, sure: true, args: { from, to, steps: countIn(t, /\b(\d+|five|six|eight|ten|twelve|sixteen) (steps|pictures|frames|stills|hours)\b/, weathers.length ? weathers.length : 10), weathers, seconds: sp.duration || (weathers.length ? weathers.length * 2.5 : 10), resolution: sp.res || '720p', aspect: sp.aspect || '16:9', fps: sp.fps || 30, motion, targetIds: objs.ids, targetLabel: objs.label, range: range ? range[0] : '' },
        why: weathers.length ? `A time-lapse through ${weathers.map(w => w.label).join(', ')}.` : `A time-lapse from ${fmtHour(from)} to ${fmtHour(to)}.` };
    },
    async run(args, ctx) {
      const v = await ensure3D();
      const sp = { res: args.resolution || '720p' }, { w, h } = videoSize(sp, args.aspect || '16:9');
      const weathers = Array.isArray(args.weathers) ? args.weathers : [];
      let steps;
      if (weathers.length) steps = weathers.map(x => ({ label: x.label, weather: x.mode }));
      else {
        const n = Math.max(3, Math.min(30, +args.steps || 10)), a = +args.from || 6, b = (+args.to || 22) <= a ? (+args.to || 22) + 24 : +args.to || 22;
        steps = Array.from({ length: n }, (_, i) => { const hr = a + (b - a) * i / (n - 1); return { label: fmtHour(hr % 24), hour: hr % 24 }; });
      }
      const kt = keepTime(), kw = keepWeather(), back = keepCamera(), stills = [];
      try {
        if (args.targetIds?.length) { frameFor(ctx, args.targetIds, w / h); await settle(300); }
        for (let i = 0; i < steps.length; i++) {
          if (stop(ctx)()) break;
          const s = steps[i];
          ctx.progress?.(`Rendering ${s.label} (${i + 1} of ${steps.length})`, 0.75 * i / steps.length);
          if (s.hour != null) await setHour(s.hour, kt); else await setWeather(s.weather);
          stills.push({ label: s.label, img: await still(Math.round(w * 1.12), Math.round(h * 1.12), 4) });
        }
      } finally { kt.back(); kw(); back(); }
      if (stills.length < 2) return { ok: false, text: 'Stopped before the time-lapse had two pictures.' };
      const seconds = Math.max(2, Math.min(120, +args.seconds || 10)), hold = seconds / stills.length;
      ctx.progress?.('Joining the pictures into a video', 0.8);
      const out = await M.stillsVideo(stills, { width: w, height: h, fps: +args.fps || 30, hold, fade: Math.min(hold * 0.75, 1.4), motion: args.motion === 'none' ? 'none' : args.motion === 'kenburns' ? 'kenburns' : 'push', labels: true,
        progress: (d, n) => ctx.progress?.(`Video… ${Math.round(100 * d / n)}%`, 0.8 + 0.18 * d / n), stopped: stop(ctx) });
      const label = weathers.length ? `Time-lapse · ${steps.map(s => s.label).join(' → ')}` : `Time-lapse ${steps[0].label} → ${steps[steps.length - 1].label}${args.targetLabel ? ` · ${args.targetLabel}` : ''}`;
      return stageDraftVideo(ctx, { ...out, label, source: 'agent-timelapse', status: 'Draft Preview · Awaiting Approval',
        note: `A ${out.duration.toFixed(1)} s time-lapse from ${plural(stills.length, 'picture')} (${stills.map(s => s.label).join(', ')}), each crossfaded into the next. The light is back as it was.`,
        changes: [{ what: 'Time-lapse', from: '—', to: `${w} × ${h}, ${out.duration.toFixed(1)} s` }] });
    },
  },
  {
    id: 'video.slideshow', name: 'Slideshow video of the renders', cat: 'video', anyAct: true,
    acts: ['make', 'create', 'turn', 'put', 'join', 'combine', 'render', 'give', 'show'],
    summary: 'Turns the renders and pictures made in this chat into a video: each held a few seconds with a slow Ken Burns move, crossfaded into the next, a title at the start if asked (“make a slideshow of the renders with the title "Our project"”, “turn the last 4 pictures into a video”).',
    how: 'The pictures (the last N, or all of this chat and the chats above it, up to 24) are cut to the video’s size, moved slowly in turns (in, out, across) and crossfaded; their names go in a corner. Length per picture: “3 seconds each”; size and shape as for the other videos (“1080p”, “vertical”).',
    params: [{ name: 'count', type: 'number', label: 'Pictures (0 = all)', def: 0 }, { name: 'hold', type: 'number', label: 'Seconds each', def: 3 }, { name: 'title', type: 'text', label: 'Title' }],
    match(frame, ctx) {
      const t = lower(frame.text);
      const slide = /\bslide ?shows?\b|\b(video|movie|clip|reel|montage) (of|from|with) (the |my |these |those |all (the |my )?|last \w+ |\d+ )*(renders?|pictures?|images?|photos?|stills?|shots?|snapshots?)\b|\b(turn|make|put|join|combine) (the |my |these |those |all (the |my )?|last \w+ |\d+ )*(renders?|pictures?|images?|photos?|stills?) (into|in|as) (a |one )?(video|movie|clip|reel|slide ?show)\b/.test(t);
      if (!slide) return null;
      const sp = parseSpecifiers(frame.text), title = titleIn(frame.raw || frame.text);
      return { score: 2.45, sure: true, args: { count: countIn(t, /\b(?:last|first|latest) (\d+|two|three|four|five|six|eight|ten|twelve)\b/, 0), hold: (/\b(\d+(?:\.\d+)?) ?(?:s|sec|secs|seconds?) (each|per|a picture|per picture)\b/.exec(t) || [])[1] || 3, title: title?.title || '', subtitle: title?.subtitle || '', resolution: sp.res || '1080p', aspect: sp.aspect || '16:9', fps: sp.fps || 30 }, why: 'A slideshow video of this chat’s pictures.' };
    },
    async run(args, ctx) {
      let rs = chatRenders(ctx);
      if (!rs.length) return { ok: false, text: 'There are no pictures in this chat yet: render the view (or make a sheet or a poster) first.' };
      const n = +args.count || 0; if (n > 0) rs = rs.slice(-n); rs = rs.slice(-24);
      const stills = [];
      for (let i = 0; i < rs.length; i++) {
        ctx.progress?.(`Reading picture ${i + 1} of ${rs.length}`, 0.3 * i / rs.length);
        try { const { meta, img } = await renderPicture(rs[i], 'beauty'); stills.push({ img, label: meta.label || `Picture ${i + 1}` }); } catch (e) { /* a removed render */ }
      }
      if (!stills.length) return { ok: false, text: 'The pictures of this chat could not be read.' };
      const { w, h } = videoSize({ res: args.resolution || '1080p' }, args.aspect || '16:9');
      const hold = Math.max(1, Math.min(10, +args.hold || 3));
      const out = await M.stillsVideo(stills, { width: w, height: h, fps: +args.fps || 30, hold, fade: Math.min(1, hold * 0.35), motion: 'kenburns', title: args.title || '', subtitle: args.subtitle || '',
        progress: (d, k) => ctx.progress?.(`Video… ${Math.round(100 * d / k)}%`, 0.3 + 0.68 * d / k), stopped: stop(ctx) });
      return stageDraftVideo(ctx, { ...out, label: args.title ? `Slideshow · ${args.title}` : `Slideshow · ${plural(stills.length, 'picture')}`, source: 'agent-slideshow', status: 'Draft Preview · Awaiting Approval',
        note: `A ${out.duration.toFixed(1)} s slideshow of ${plural(stills.length, 'picture')}, ${hold} s each with slow moves and crossfades${args.title ? `, titled “${args.title}”` : ''}.`,
        changes: [{ what: 'Slideshow', from: '—', to: `${plural(stills.length, 'picture')}, ${out.duration.toFixed(1)} s` }] });
    },
  },
  {
    id: 'video.wipe', name: 'Before / after wipe video', cat: 'video', anyAct: true,
    acts: ['make', 'create', 'render', 'show', 'give', 'record'],
    summary: 'A short video where a line wipes from one picture to the other and back: the last render and its graded version, the last two renders, or the view at two times (“a before and after video of day and night”).',
    how: 'The two pictures are found as for “before and after side by side”; the line holds on the first, wipes across to the second, holds, wipes back half way and stays on the split. 6 seconds unless said.',
    params: [{ name: 'seconds', type: 'number', label: 'Length (s)', def: 6 }],
    match(frame) {
      const t = lower(frame.text);
      if (!VIDEO.test(t)) return null;
      if (!/\bbefore (and|&|\/|vs\.?) after\b|\bwipe\b|\breveal (video|clip)\b|\bcomparison (video|clip)\b|\bcompar\w* (video|clip)\b/.test(t)) return null;
      const sp = parseSpecifiers(frame.text);
      return { score: 2.4, sure: true, args: { seconds: sp.duration || 6, resolution: sp.res || '1080p', aspect: sp.aspect || '16:9', times: timesIn(t).slice(0, 2), weathers: weathersIn(t).slice(0, 2) }, why: 'A before / after wipe video.' };
    },
    async run(args, ctx) {
      // the two pictures as image.compare finds them (rendered at two times, or the last render(s))
      const cmp = mediaSceneSkills.find(s => s.id === 'image.compare');
      const r = await cmp.run({ mode: 'split', times: args.times || [], weathers: args.weathers || [], long: 1920 }, ctx);
      if (r.ok === false) return r;
      const rid = r.image?.rid;
      const a = (await renderPicture(rid, 'before')).img, b = (await renderPicture(rid, 'after')).img;
      const { w, h } = videoSize({ res: args.resolution || '1080p' }, args.aspect || '16:9');
      const labels = (r.image?.meta?.label || 'Before · After').split(' · ');
      const out = await M.wipeVideo(a, b, { width: w, height: h, seconds: Math.max(2, Math.min(30, +args.seconds || 6)), labels: labels.length === 2 ? labels : ['Before', 'After'],
        progress: (d, k) => ctx.progress?.(`Video… ${Math.round(100 * d / k)}%`, 0.5 + 0.48 * d / k), stopped: stop(ctx) });
      return stageDraftVideo(ctx, { ...out, label: `Wipe · ${labels.join(' → ')}`, source: 'agent-wipe', status: 'Draft Preview · Awaiting Approval',
        note: `A ${out.duration.toFixed(1)} s before / after wipe (${labels.join(' → ')}).`, changes: [{ what: 'Wipe video', from: '—', to: `${w} × ${h}, ${out.duration.toFixed(1)} s` }] });
    },
  },
];
function fmtHour(h) { h = ((h % 24) + 24) % 24; const H = Math.floor(h), m = Math.round((h - H) * 60); return `${String(H + (m === 60 ? 1 : 0)).padStart(2, '0')}:${String(m === 60 ? 0 : m).padStart(2, '0')}`; }
