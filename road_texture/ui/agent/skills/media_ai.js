// Agent media phase 3: realistic pictures and videos from AI models (genai.js + app/agent_genai.py).
//   ai.image     a realistic picture from a sentence: “make a realistic photo of a modern villa by the sea at sunset”
//   ai.restyle   the 3D view (or the last render) made realistic, its shapes kept by the depth picture:
//                “make the view photorealistic”, “turn the render into a real photo at night”, “… as a watercolour”
//   ai.video     a realistic video: a ComfyUI video workflow when one is saved; otherwise the view's camera turns a
//                little and each frame is made realistic with the same seed (from the scene), or the AI picture
//                gets a slow camera move (from words)
//   ai.settings  the AI settings window (“set up AI”, “connect ComfyUI”, “use my OpenAI key”)
//   ai.prompt    the prompt it would send, without sending it
//   ai.status    which AI is set up, and a test of the connection
// Nothing is sent until a provider is chosen in the settings window; keys are typed only there, never in the chat.
import * as M from '../media.js';
import * as G from '../genai.js';
import { renderPasses } from '../passes.js';
import { stageDraftVideo } from './cinema_video.js';
import { timeNow } from './view.js';
import { savePictures, chatRenders, renderPicture, namedObjects, ensure3D, keepCamera, setCamera, stop, VIDEO } from './media_scene.js';
import { plural } from './registry.js';

const lower = s => String(s || '').toLowerCase();
const whole = (frame, ctx) => lower(frame.raw || frame.text || ctx?.parsed?.text || '');
const AI = /\b(ai|a\.i\.|stable ?diffusion|sdxl|sd ?1\.5|comfy ?ui|automatic ?1111|a1111|forge|dall[- ]?e|openai|stability( ai)?|flux|diffusion model|image model|video model|generative|gen ?ai|neural)\b/;
// (“photoreal” alone is the render Look of render.enhance, as before: “make it photoreal”, “the photoreal look”)
const REAL = /\b(realistic|photo ?realistic|real[- ]life|lifelike|true[- ]to[- ]life|like a (real )?photo(graph)?|real photo(graph)?s?|(a |an )?actual photo|hyper ?realistic|ultra ?realistic|real looking|looks? real)\b/;
const MAKE = /\b(make|create|generate|draw|paint|render|give|show|produce|imagine|design|turn|convert|transform|change|restyle|redo|get)\b/;
const PICTURE = /\b(pictures?|images?|photos?|photographs?|renders?|renderings?|illustrations?|art(works?)?|paintings?|wallpapers?|posters?|shots?|visuali[sz]ations?|versions?|stills?)\b/;
const VIEWISH = /\b(the|this|my|our) (3d )?(view|viewport|scene|render|rendering|last render|picture|image|screenshot|model|project)\b|\b(it|this|that)\b/;
const SECRET = /\b(sk-[a-z0-9_-]{16,}|sk-proj-[a-z0-9_-]{10,})\b/i;

const sizeOf = (t, def = 1024) => {
  const f = M.formatIn(t);
  const long = Math.max(512, Math.min(2048, M.longSideIn(t) || def));
  const { w, h } = M.sizeFor(M.standardIn(t) ? 16 / 9 : f ? f.value : 1, long);
  return { w: Math.round(w / 8) * 8, h: Math.round(h / 8) * 8 };
};
const seedIn = t => { const m = /\bseed\s*[:=]?\s*(\d{1,10})\b/.exec(t); return m ? +m[1] : undefined; };
const strengthIn = t => { const m = /\b(?:strength|change|denoise|denoising)\s*(?:of|at|to)?\s*[:=]?\s*(\d+(?:\.\d+)?)\s*(%)?/.exec(t); if (m) return Math.max(0.05, Math.min(1, m[2] || +m[1] > 1 ? +m[1] / 100 : +m[1]));
  if (/\b(a little|slightly|lightly|subtle|keep (it|the) (close|same)|just a bit)\b/.test(t)) return 0.3;
  if (/\b(completely|totally|a lot|strongly|very different|re ?imagine)\b/.test(t)) return 0.7; return undefined; };

async function ready(ctx) {
  let s;
  try { s = await G.settings(); } catch { return { ok: false, text: 'The AI settings could not be read from the server.' }; }
  if (s.ready) return { ok: true, s };
  return { ok: false, s, text: s.provider === 'none'
    ? 'No AI model is set up yet. Realistic pictures need one: a free model on your PC (Automatic1111 / Forge or ComfyUI) or an online service with your own key. Say “set up AI” (or press the button) to choose — your key is typed only in that window, never here.'
    : `${G.providerName(s.provider)} is chosen but not ready yet (${['openai', 'stability'].includes(s.provider) ? 'no key is saved' : 'no address'}): open the AI settings.` };
}
const notReady = (r, extra = null) => ({ ok: false, text: r.text, offer: { label: 'Set up AI', skill: 'ai.settings', args: {} }, ...(extra || {}) });
const canvasOfUrl = async url => M.canvasOf(await M.loadImage(url));
const pngOf = imgData => { const c = M.canvas(imgData.width, imgData.height); c.getContext('2d').putImageData(imgData, 0, 0); return c.toDataURL('image/png'); };
// keeps a progress line moving while the model works (it gives no steps back)
function ticking(ctx, label, secs = 40) {
  const t0 = performance.now(), id = setInterval(() => { const s = (performance.now() - t0) / 1000; ctx.progress?.(`${label}… ${Math.round(s)} s`, Math.min(0.92, s / (s + secs))); }, 500);
  return () => clearInterval(id);
}
// what the 3D view shows, in words, for the prompt: the named objects in view, the time of day
function sceneWords(ctx) {
  const K = ctx.K, v = window.rta3DView, names = [];
  if (K && v?.camera) {
    const THREE = K.THREE, cam = v.camera, fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const l of K.layers?.() || []) {
      if (l.visible === false) continue;
      const b = K.boxOf?.(l.id); if (!b || !fr.intersectsBox(b)) continue;
      const n = lower(l.name).replace(/[_\-.]+/g, ' ').replace(/\b(copy|layer|object|mesh|\d+)\b/g, '').replace(/\s+/g, ' ').trim();
      if (n && !/^(ground|slab|ground slab|plane|floor|terrain)$/.test(n) && !names.includes(n)) names.push(n);
    }
  }
  const time = { dawn: 'early morning light', golden: 'golden hour, warm low sunlight', night: 'night, lights on', day: 'daylight' }[timeNow()] || '';
  const what = names.length ? `${names.slice(0, 6).join(', ')}, architectural scene` : 'architectural scene';
  return { what, time, names };
}
async function viewPictures(ctx, maxSide = 1024) {
  await ensure3D();
  const r = await renderPasses(ctx.K.THREE, ['beauty', 'depth'], { maxSide });
  return { w: r.w, h: r.h, beauty: pngOf(r.passes.beauty), depth: pngOf(r.passes.depth) };
}
const fit8 = (w, h, long = 1024) => { const k = long / Math.max(w, h); return { w: Math.max(256, Math.round(w * k / 8) * 8), h: Math.max(256, Math.round(h * k / 8) * 8) }; };
const said = r => `${G.providerName(r.provider)}${r.model ? ` · ${r.model}` : ''}${r.seed != null ? ` · seed ${r.seed}` : ''} · ${(r.ms / 1000).toFixed(1)} s`;

export const mediaAiSkills = [
  {
    id: 'ai.image', name: 'Realistic picture with AI', cat: 'render', anyAct: true,
    acts: ['make', 'create', 'generate', 'draw', 'paint', 'render', 'give', 'show', 'imagine', 'design', 'produce'],
    summary: 'A realistic (photo-like) picture from a sentence, made by the AI model you set up (Automatic1111 / Forge or ComfyUI on your PC, or OpenAI / Stability AI with your own key): “make a realistic photo of a modern villa by the sea at sunset”, “generate an AI image of a cosy living room at night”, “an AI picture of a street in Tokyo in the rain, cinematic, 16:9”. Seeds, sizes and styles (photo, cinematic, drone, watercolour, oil painting, anime …) can be said.',
    how: 'The sentence becomes a prompt (the subject, a style, light and weather words) and a negative prompt (what to avoid); both are shown with the picture and the seed, so “again with seed 1234” gives it back. Without an AI set up it says how, and offers a painted picture instead.',
    params: [{ name: 'text', type: 'text', label: 'What to make' }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (!MAKE.test(t) || VIDEO.test(t) || SECRET.test(t)) return null;
      if (/\b(set ?up|settings?|connect|configure|key|status|connected|test)\b/.test(t) && !PICTURE.test(t)) return null;
      const ai = AI.test(t), real = REAL.test(t);
      if (!ai && !real) return null;
      if (!PICTURE.test(t) && !ai) return null;
      // the view / the render made realistic is ai.restyle; named objects of the scene too
      if (/\b(the|this|my|our) (3d )?(view|viewport|scene|render|rendering|last render|screenshot|model|project)\b|^\W*(make|turn|render) (it|this|that)\b/.test(t) && (ctx.K?.scene || chatRenders(ctx).length)) return null;
      if (namedObjects(frame, ctx).ids.length) return null;
      const s = sizeOf(t);
      return { score: 2.7, sure: true, args: { text: t, w: s.w, h: s.h, seed: seedIn(t) }, why: `A realistic AI picture, ${s.w} × ${s.h}.` };
    },
    async run(args, ctx) {
      const r = await ready(ctx);
      const p = G.writePrompt(args.text);
      if (!r.ok) return { ...notReady(r), text: `${r.text}\n\nThe prompt would be: “${p.prompt}”.`, offer: { label: 'Set up AI', skill: 'ai.settings', args: {} } };
      const done = ticking(ctx, `Asking ${G.providerName(r.s.provider)}`);
      let out;
      try { out = await G.generate({ prompt: p.prompt, negative: p.negative, width: args.w, height: args.h, seed: args.seed }); }
      finally { done(); }
      const pics = [];
      for (const [i, u] of out.images.entries()) pics.push([i ? `Picture ${i + 1}` : 'Picture', await canvasOfUrl(u)]);
      const label = `AI · ${p.subject.slice(0, 60) || 'picture'}`;
      const { image } = await savePictures(ctx, pics, { label, kind: 'ai', ai: { prompt: p.prompt, negative: p.negative, seed: out.seed, provider: out.provider, model: out.model } });
      ctx.memory.own.lastAi = { prompt: p.prompt, negative: p.negative, seed: out.seed, text: args.text };
      ctx.mood?.('happy');
      return { text: `Made with ${said(out)}.\nPrompt: “${p.prompt}”\nAvoided: “${p.negative}”`, image, value: image,
        changes: [{ what: 'AI picture', from: '—', to: `${out.width} × ${out.height}` }] };
    },
  },
  {
    id: 'ai.restyle', name: 'Make the view realistic with AI', cat: 'render', anyAct: true,
    acts: ['make', 'turn', 'convert', 'transform', 'render', 'change', 'restyle', 'redo', 'create', 'generate', 'give', 'show'],
    summary: 'The 3D view (or the last render) made realistic by the AI model, keeping the buildings where they are: “make the view photorealistic”, “turn the last render into a real photo”, “make it realistic at night with rain”, “restyle the view as a watercolour”, “a realistic version of the house, a little”, “… strength 0.6”.',
    how: 'The view is drawn with its depth picture; the model paints over the view (picture-to-picture) and, where it can, follows the depth (ControlNet in Automatic1111 / Forge, Structure in Stability AI) so walls and roofs stay put. How much may change: “a little” 0.3, default 0.45, “completely” 0.7, or a number. The before and after are kept for the Compare slider.',
    params: [{ name: 'text', type: 'text', label: 'How it should look' }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (SECRET.test(t) || VIDEO.test(t)) return null;
      const ai = AI.test(t), real = REAL.test(t), style = /\b(as|into|like) (a |an )?(water ?colou?r|oil painting|anime|sketch|pencil drawing|concept art|painting|real photo(graph)?|photo(graph)?|movie still|cinematic shot)\b/.test(t);
      if (!(ai || real || style) || !MAKE.test(t)) return null;
      if (/\b(set ?up|settings?|connect|configure|key|status)\b/.test(t)) return null;
      const named = namedObjects(frame, ctx);
      const onView = VIEWISH.test(t) || named.ids.length > 0;
      if (!onView) return null;
      if (!ctx.K?.scene && !chatRenders(ctx).length) return null;
      // “the last render / that picture” = the render; otherwise the live view
      const useRender = /\b(the|that|this|my) (last |latest )?(render|rendering|picture|image|screenshot)\b/.test(t) && chatRenders(ctx).length > 0;
      if (style && !ai && !real && !useRender && !/\b(view|viewport|scene)\b/.test(t)) return null;   // “paint it like a watercolour” is the picture skills'
      return { score: 2.75, sure: true, args: { text: t, useRender, ids: named.ids, label: named.label, seed: seedIn(t), strength: strengthIn(t) }, why: `Make ${useRender ? 'the last render' : named.label || 'the view'} realistic with AI.` };
    },
    async run(args, ctx) {
      const r = await ready(ctx);
      if (!r.ok) return notReady(r, { text: r.text + '\n\nFor a quick realistic grade without an AI model, say “give it the photoreal look”.' });
      let before, depth = null, w, h, scene = null;
      if (args.useRender) {
        const rs = chatRenders(ctx), rid = rs[rs.length - 1], { meta, img } = await renderPicture(rid);
        const c = M.canvasOf(img); before = c.toDataURL('image/png'); w = c.width; h = c.height;
        if ((meta.passes || []).includes('depth')) depth = (await canvasOfUrl(`/api/agent/renders/${encodeURIComponent(rid)}/depth.png`)).toDataURL('image/png');
        scene = sceneWords(ctx);
      } else {
        ctx.progress?.('Drawing the view and its depth', 0.05);
        if (args.ids?.length && window.rta3DView?.focusLayers) { await window.rta3DView.focusLayers(args.ids); await new Promise(r2 => setTimeout(r2, 1000)); }
        const v = await viewPictures(ctx, 1024);
        before = v.beauty; depth = v.depth; w = v.w; h = v.h; scene = sceneWords(ctx);
      }
      const p = G.writePrompt(args.text, { scene });
      const size = fit8(w, h, 1024);
      const done = ticking(ctx, `Asking ${G.providerName(r.s.provider)}`);
      let out;
      try { out = await G.generate({ prompt: p.prompt, negative: p.negative, mode: 'img2img', image: before, guide: depth, width: size.w, height: size.h, seed: args.seed, strength: args.strength }); }
      finally { done(); }
      const after = await canvasOfUrl(out.images[0]), beforeC = M.fitInto(await canvasOfUrl(before), after.width, after.height);
      const label = `AI · ${args.useRender ? 'the last render' : args.label || 'the view'} made ${p.photo ? 'realistic' : p.style}`;
      const pics = [['AI picture', after], ['before', beforeC], ['after', after]];
      if (depth) pics.push(['Depth guide', await canvasOfUrl(depth)]);
      const { image } = await savePictures(ctx, pics, { label, kind: 'ai', ai: { prompt: p.prompt, negative: p.negative, seed: out.seed, provider: out.provider, model: out.model, guided: out.guided } });
      ctx.memory.own.lastAi = { prompt: p.prompt, negative: p.negative, seed: out.seed, text: args.text, restyle: true };
      const keep = out.guided ? 'its shapes held by the depth picture' : 'from the view\'s own picture (no depth guide with this provider: set a ControlNet depth model in Automatic1111 / Forge, or use Stability AI, to keep the shapes better)';
      return { text: `Made ${args.useRender ? 'the last render' : args.label || 'the view'} ${p.photo ? 'realistic' : 'into ' + p.style} with ${said(out)}, ${keep}. Open it to compare before and after.\nPrompt: “${p.prompt}”`, image, value: image,
        changes: [{ what: 'AI picture', from: 'the view', to: `${out.width} × ${out.height}` }] };
    },
  },
  {
    id: 'ai.video', name: 'Realistic video with AI', cat: 'render', anyAct: true,
    acts: ['make', 'create', 'generate', 'render', 'give', 'show', 'produce', 'turn'],
    summary: 'A realistic video by the AI model: “make a realistic video of the scene”, “an AI video of waves on a beach at sunset”, “turn the view into a realistic video, 4 seconds”. With a ComfyUI video workflow saved (AnimateDiff, Stable Video Diffusion …) that model makes it; otherwise the camera turns a little round the scene and each frame is made realistic with the same seed (frames blended), or, from words only, the AI picture gets a slow camera move.',
    how: 'Frame by frame: 8 frames (or 2 a second said) a few degrees apart, each painted over with the same seed and a low change (0.35) so the frames stay alike, then joined with crossfades into a 30 fps WebM draft. A model with a video workflow is given the prompt, the seed, the size, the number of frames and the first picture.',
    params: [{ name: 'text', type: 'text', label: 'What to make' }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (!VIDEO.test(t) || !MAKE.test(t) || SECRET.test(t)) return null;
      if (!(AI.test(t) || REAL.test(t))) return null;
      if (/\b(set ?up|settings?|connect|configure|key|status)\b/.test(t)) return null;
      const named = namedObjects(frame, ctx);
      const fromScene = (VIEWISH.test(t) || named.ids.length > 0) && Boolean(ctx.K?.scene);
      const secs = (/\b(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds?)\b/.exec(t) || [])[1];
      return { score: 2.8, sure: true, args: { text: t, fromScene, ids: named.ids, label: named.label, seconds: Math.max(2, Math.min(20, +secs || 4)), seed: seedIn(t) }, why: `A realistic AI video${fromScene ? ' of the scene' : ''}.` };
    },
    async run(args, ctx) {
      const r = await ready(ctx);
      if (!r.ok) return notReady(r);
      const s = r.s, seed = args.seed ?? Math.floor(Math.random() * 2 ** 31);
      const W = 1280, H = 720, size = fit8(W, H, 1024);
      const scene = args.fromScene ? sceneWords(ctx) : null;
      const p = G.writePrompt(args.text.replace(VIDEO, 'picture'), { scene });
      // a real video model (ComfyUI workflow)
      if (s.provider === 'comfyui' && s.workflows?.comfyui_video) {
        const first = args.fromScene ? (await viewPictures(ctx, 1024)).beauty : null;
        const done = ticking(ctx, 'ComfyUI is making the video', 120);
        let out; try { out = await G.generateVideo({ prompt: p.prompt, negative: p.negative, width: size.w, height: size.h, seed, frames: Math.round(args.seconds * 8), fps: 8, image: first }); } finally { done(); }
        if (out.videos?.length) {
          const blob = await (await fetch(out.videos[0])).blob();
          return stageDraftVideo(ctx, { blob, width: out.width, height: out.height, fps: 8, duration: args.seconds, mime: blob.type || 'video/webm', label: `AI video · ${p.subject.slice(0, 50)}`, source: 'agent-ai',
            status: 'Draft Preview · Awaiting Approval', note: `Made by your ComfyUI video workflow (seed ${seed}). Prompt: “${p.prompt}”.`, changes: [{ what: 'AI video', from: '—', to: `${args.seconds} s` }] });
        }
        if (out.images?.length > 1) {
          const stills = []; for (const u of out.images) stills.push({ img: await M.loadImage(u), label: '' });
          const v = await M.stillsVideo(stills, { width: W, height: H, hold: args.seconds / stills.length, fade: args.seconds / stills.length * 0.9, motion: 'none', labels: false, stopped: stop(ctx) });
          return stageDraftVideo(ctx, { ...v, label: `AI video · ${p.subject.slice(0, 50)}`, source: 'agent-ai', status: 'Draft Preview · Awaiting Approval', note: `${out.images.length} frames from your ComfyUI workflow, joined.`, changes: [{ what: 'AI video', from: '—', to: `${args.seconds} s` }] });
        }
      }
      const stills = [];
      if (args.fromScene) {
        // frame by frame round the scene, the same seed for every frame
        const v = window.rta3DView, back = keepCamera(), n = Math.max(4, Math.min(16, Math.round(args.seconds * 2)));
        if (args.ids?.length && v.focusLayers) { await v.focusLayers(args.ids); await new Promise(r2 => setTimeout(r2, 1000)); }
        const tgt = v.controls.target.clone(), off = v.camera.position.clone().sub(tgt), turn = (/\b(360|full turn|all the way round)\b/.test(args.text) ? Math.PI * 2 : Math.PI / 6);
        try {
          for (let i = 0; i < n; i++) {
            if (stop(ctx)()) break;
            const a = (i / (n - 1) - 0.5) * turn, o = off.clone().applyAxisAngle(new ctx.K.THREE.Vector3(0, 1, 0), a);
            setCamera([tgt.x + o.x, tgt.y + o.y, tgt.z + o.z], [tgt.x, tgt.y, tgt.z]);
            await new Promise(r2 => requestAnimationFrame(() => requestAnimationFrame(r2)));
            const vp = await viewPictures(ctx, 1024);
            const done = ticking(ctx, `Frame ${i + 1} of ${n}`);
            let out; try { out = await G.generate({ prompt: p.prompt, negative: p.negative, mode: 'img2img', image: vp.beauty, guide: vp.depth, width: size.w, height: size.h, seed, strength: 0.35 }); } finally { done(); }
            stills.push({ img: await M.loadImage(out.images[0]), label: '' });
            ctx.progress?.(`Frame ${i + 1} of ${n}`, (i + 1) / n * 0.8);
          }
        } finally { back(); }
      } else {
        const done = ticking(ctx, `Asking ${G.providerName(s.provider)}`);
        let out; try { out = await G.generate({ prompt: p.prompt, negative: p.negative, width: size.w, height: size.h, seed }); } finally { done(); }
        stills.push({ img: await M.loadImage(out.images[0]), label: '' });
      }
      if (!stills.length) return { ok: false, text: 'Stopped before any frame was made.' };
      const n = stills.length, hold = args.seconds / n;
      const v = await M.stillsVideo(stills, { width: W, height: H, hold, fade: n > 1 ? hold * 0.95 : 0.5, motion: n > 1 ? 'none' : 'push', labels: false, stopped: stop(ctx),
        progress: (d, t) => ctx.progress?.(`Video… ${Math.round(100 * d / t)}%`, 0.8 + 0.2 * d / t) });
      const how = args.fromScene ? `${plural(n, 'frame')} round the scene made realistic (seed ${seed}), blended` : `the AI picture (seed ${seed}) with a slow camera move — a moving AI video needs ComfyUI with a video workflow`;
      return stageDraftVideo(ctx, { ...v, label: `AI video · ${args.fromScene ? 'the scene' : p.subject.slice(0, 50)}`, source: 'agent-ai', status: 'Draft Preview · Awaiting Approval',
        note: `${args.seconds} s: ${how}. Prompt: “${p.prompt}”.`, changes: [{ what: 'AI video', from: '—', to: `${args.seconds} s` }] });
    },
  },
  {
    id: 'ai.settings', name: 'Set up AI pictures', cat: 'system', anyAct: true,
    acts: ['set', 'setup', 'open', 'show', 'connect', 'configure', 'use', 'change', 'add', 'switch', 'turn', 'make', 'enter', 'save', 'remove', 'delete'],
    summary: 'Opens the AI settings window: choose Automatic1111 / Forge or ComfyUI on your PC (address, model, ControlNet depth, your own workflows) or OpenAI / Stability AI with your own key, and test the connection — “set up AI”, “connect ComfyUI”, “use Stability AI”, “change the AI model”, “add my OpenAI key”.',
    how: 'Keys are typed only in the window (a password field) and saved in the workspace on this computer; the page never reads them back, and each is sent only to its own service. A key pasted into the chat is not used.',
    params: [],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      const about = AI.test(t) || /\b(api key|image model|ai model)\b/.test(t);
      if (!about) return null;
      if (SECRET.test(t)) return { score: 3, sure: true, args: { secret: true }, why: 'A key was pasted in the chat.' };
      if (!/\b(set ?up|settings?|connect|configure|key|choose|switch( to)?|use|change|provider|address|url|workflow|checkpoint|model)\b/.test(t)) return null;
      if (/\b(is|are|status|connected|working)\b.*\?|\bstatus\b|\btest\b/.test(t) && !/\b(set ?up|open|change)\b/.test(t)) return null;
      if (MAKE.test(t) && PICTURE.test(t) && !/\b(set ?up|settings?|connect|configure)\b/.test(t)) return null;
      const provider = /\bcomfy ?ui\b/.test(t) ? 'comfyui' : /\b(automatic ?1111|a1111|forge|stable diffusion web ?ui)\b/.test(t) ? 'a1111' : /\b(openai|dall[- ]?e)\b/.test(t) ? 'openai' : /\bstability\b/.test(t) ? 'stability' : '';
      return { score: 2.6, sure: true, args: { provider }, why: 'Open the AI settings.' };
    },
    async run(args, ctx) {
      const warn = args.secret ? 'That looks like a key in the chat: I did not use it. Type keys only in the AI settings window (a password field). If it was a real key, it is now in this chat\'s history — delete the chat, or make a new key at the service to be safe.\n\n' : '';
      const saved = await G.openSettings({ provider: args.provider || undefined });
      if (!saved) return { text: warn + 'Closed the AI settings without changes.' };
      return { text: warn + (saved.ready ? `AI pictures now use ${G.providerName(saved.provider)}. Try “make a realistic photo of …” or “make the view photorealistic”.` : saved.provider === 'none' ? 'No AI model is chosen: realistic pictures stay off.' : `Saved, but ${G.providerName(saved.provider)} is not ready yet (a key or an address is missing).`),
        changes: [{ what: 'AI provider', from: '—', to: G.providerName(saved.provider) }] };
    },
  },
  {
    id: 'ai.prompt', name: 'Write the AI prompt', cat: 'render', anyAct: true,
    acts: ['write', 'make', 'give', 'show', 'what', 'suggest', 'create', 'tell'],
    summary: 'Writes the prompt (and negative prompt) for a picture without sending it: “write a prompt for a villa at sunset”, “what prompt would you use for the view?”, “show me the last prompt”.',
    how: 'The same prompt writer as the AI picture skills: the subject, a style, the light and weather words; with “the view” the objects in view and the time of day are added.',
    params: [{ name: 'text', type: 'text', label: 'Picture' }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (!/\b(prompts?|negative prompt)\b/.test(t) || /\b(the prompt node|prompt node|prompt nodes|template|node|nodes)\b/.test(t)) return null;
      // the Template's prompt nodes: “delete the second prompt”, “connect the prompt …”
      if (/\b(delete|remove|connect|disconnect|rename|duplicate|move|wire|first|second|third|last two|other) prompts?\b|\b(delete|remove|connect|add|rename|move)\b.*\bprompts?\b/.test(t)) return null;
      if (/\bmake the prompt say\b|\bprompt (to|that) says?\b/.test(t)) return null;
      return { score: 2.5, sure: true, args: { text: t, last: /\b(last|previous|that|the) prompt\b/.test(t) && !/\bfor\b/.test(t) }, why: 'Write the prompt, send nothing.' };
    },
    async run(args, ctx) {
      if (args.last && ctx.memory.own.lastAi) { const l = ctx.memory.own.lastAi; return { text: `The last prompt: “${l.prompt}”\nAvoided: “${l.negative}”${l.seed != null ? `\nSeed: ${l.seed}` : ''}`, value: l }; }
      const text = args.text.replace(/\b(write|make|give me|show me|suggest|create|tell me)\s+(a|an|the)?\s*(good\s+)?(ai\s+)?(negative\s+)?prompts?\s*(for|of|to make)?\s*/, '').replace(/\bwhat prompt would you use for\b/, '');
      const scene = /\b(the|this|my) (view|scene|viewport|render)\b/.test(text) && ctx.K?.scene ? sceneWords(ctx) : null;
      const p = G.writePrompt(text, { scene });
      return { text: `Prompt: “${p.prompt}”\nNegative: “${p.negative}”\n(Nothing was sent. Say “make it” or “make a realistic photo of …” to use it.)`, value: p };
    },
  },
  {
    id: 'ai.status', name: 'AI connection status', cat: 'system', anyAct: true,
    acts: ['check', 'test', 'is', 'what', 'which', 'show', 'tell'],
    summary: 'Says which AI model is set up and tests the connection: “is the AI connected?”, “test the AI connection”, “which AI do you use for pictures?”.',
    how: 'Asks the chosen service for its models (or the key\'s account) — no picture is made.',
    params: [],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (!AI.test(t) || SECRET.test(t)) return null;
      if (!/\b(status|connected|connection|working|test|which|what|is there|do you (have|use))\b/.test(t)) return null;
      if (/\b(set ?up|settings|configure)\b/.test(t) || (MAKE.test(t) && PICTURE.test(t))) return null;
      return { score: 2.55, sure: true, args: {}, why: 'Test the AI connection.' };
    },
    async run(args, ctx) {
      const s = await G.settings();
      if (s.provider === 'none') return { text: 'No AI model is set up. Say “set up AI” to choose one.', offer: { label: 'Set up AI', skill: 'ai.settings', args: {} } };
      const r = await G.test(s.provider);
      return { ok: r.ok, text: `${G.providerName(s.provider)}: ${r.text}`, value: r, offer: r.ok ? null : { label: 'Open AI settings', skill: 'ai.settings', args: {} } };
    },
  },
];
