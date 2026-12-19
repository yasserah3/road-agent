// Agent 3D models from a sentence (app/agent_model3d.py, ui/agent/model3d.js).
//   model.make    “make a modern 3-seater sofa 2.4 m wide in grey” → the model of the chosen source, textured, added to the scene
//                 as layers: the built-in Agent (Sculta recipes), a 3D API (Meshy / Tripo / Rodin / custom) or an image API
//   model.source  the model source window (“use Meshy”, “set up the 3D API”, “switch to the built-in agent”)
//   model.what    what the built-in Agent can build
// Nothing is sent to an online service unless the source is a 3D / image API with a key typed in the window.
import * as M3 from '../model3d.js';
import * as M from '../media.js';
import { namedObjects, savePictures } from './media_scene.js';
import { plural } from './registry.js';

const lower = s => String(s || '').toLowerCase();
const whole = (frame, ctx) => lower(frame.raw || frame.text || ctx?.parsed?.text || '');
const CREATE = /\b(make|build|create|generate|model|design|produce|craft|construct|give me|i need|i want)\b/;
const PICTURE = /\b(pictures?|images?|photos?|photographs?|renders?|renderings?|videos?|clips?|animations?|wallpapers?|posters?|illustrations?|paintings?|screenshots?|stills?)\b/;
const THREED = /\b(3 ?d|three[- ]?d)\s*(model|mesh|asset|object)s?\b|\b(model|mesh) of\b/;
// a sentence about something that already exists (object skills) or about other parts of the program
const CHANGE = /\b(bigger|smaller|taller|wider|longer|shorter|thicker|thinner|glossy|matte|darker|lighter|brighter|rougher|smoother|move|rotate|turn|delete|remove|hide|show|duplicate|copy|scale|resize|recolou?r|repaint|rename|select|isolate|align|undo|restore)\b/;
const OTHER = /\b(report|summary|list|plan|schedule|note|notes|chat|template|node|skill|skills|camera|light|lighting|sky|sun|scene|material|texture|road|street|project|dataset|animation|video|shot|render|look|grade|sequence|story|scenario)\b/;
const SECRET = /\b(sk-[a-z0-9_-]{16,}|sk-proj-[a-z0-9_-]{10,}|msy_[a-z0-9]{12,}|tsk_[a-z0-9]{12,})\b/i;
const FALLBACK_WORDS = ['sofa', 'couch', 'settee', 'nesting table', 'coffee table', 'pendant lamp', 'pendant light', 'hanging lamp', 'villa'];
const words = () => (M3.cache?.objects || []).flatMap(o => o.words).concat(FALLBACK_WORDS);

const offerSource = (source, label, pending) => ({ label, skill: 'model.source', args: { source, ...(pending ? { pending } : {}) } });
const canvasOfUrl = async url => M.canvasOf(await M.loadImage(url));

export const model3dSkills = [
  {
    id: 'model.make', name: '3D model from a sentence', cat: 'objects', anyAct: true,
    acts: ['make', 'create', 'build', 'generate', 'design', 'model', 'produce', 'craft', 'give', 'need', 'want'],
    summary: 'A textured 3D model from a sentence, added to the scene as layers: “make a modern 3-seater sofa 2.4 m wide in grey”, “build a modern two storey villa with a pool”, “generate a 3D model of a sci-fi crate”. The button next to the message box chooses who makes it: the built-in Agent (Sculta, free, offline), a 3D API (Meshy, Tripo, Rodin or your own) or an image API.',
    how: 'The built-in Agent reads the sentence (the object, sizes in m / cm, counts, colours, “high detail”) into a spec, writes a Sculta script from its recipe, checks the model (watertight, no overlapping parts), unwraps the UVs and puts the program’s own textures on every part. A 3D API gets the sentence (or the picture of an image model) and its textured GLB is imported the same way. Every part becomes a layer of the scene “Agent models”.',
    params: [{ name: 'text', type: 'text', label: 'What to make' }],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (!CREATE.test(t) || SECRET.test(t) || CHANGE.test(t)) return null;
      if (/\b(set ?up|settings?|connect|configure|key|status|switch|choose|which|what can)\b/.test(t)) return null;
      const threeD = THREED.test(t), recipe = words().some(w => t.includes(w));
      if (PICTURE.test(t) && !threeD) return null;
      if (OTHER.test(t) && !recipe && !threeD) return null;
      if (namedObjects(frame, ctx).ids.length) return null;
      const src = M3.cache?.source || 'agent';
      if (src === 'agent' && !recipe && !threeD) return null;
      if (src !== 'agent' && !recipe && !threeD && !/\b(a|an|some|one|two|three|four)\s+[a-z]/.test(t)) return null;
      return { score: 2.8, sure: true, args: { text: t }, why: `A 3D model from the sentence, made by ${M3.sourceLabel()}.` };
    },
    async run(args, ctx) {
      const s = await M3.refresh();
      const src = s.source;
      if (!s.ready[src]) {
        const waiting = src === 'agent' ? '' : s.waiting?.[src] || 'Not set up yet';
        const how = src === 'agent'
          ? `The built-in Agent’s tools are not installed yet (${s.tools.missing.join(', ')}). Press “Install Sculta” (About → Update, or the model button → Agent): no restart is needed.`
          : `${waiting}. Nothing was sent anywhere. Enter it in the model window and I will build “${args.text}” as soon as you say so.`;
        return { ok: false, text: how, offer: offerSource(src, src === 'agent' ? 'Install Sculta' : 'Enter it now', args.text) };
      }
      let r;
      try { r = await M3.makeModel(args.text, { progress: (m, f) => ctx.progress?.(m, f) }); }
      catch (e) {
        if (e.kind === 'no_recipe') return { ok: false, text: `${e.message}\n\nFor other objects choose a 3D API (Meshy, Tripo, Rodin or your own) with the model button.`, offer: offerSource('api3d', 'Use a 3D API') };
        if (e.kind === 'setup' || e.kind === 'tools') return { ok: false, text: e.message, offer: offerSource(src, 'Open the model settings') };
        return { ok: false, text: e.message, offer: e.kind === 'service' ? offerSource(src, 'Check the key and model') : null };
      }
      if (!r.glb_url) {      // an image model without a 3D model set up: the picture
        const c = await canvasOfUrl(r.picture_url);
        const { image } = await savePictures(ctx, [['Picture', c]], { label: `Image · ${r.name}`, kind: 'ai', ai: { prompt: args.text, provider: r.provider_name, model: r.model } });
        return { text: `Made a picture with ${r.provider_name}${r.model ? ' · ' + r.model : ''}. A 3D model needs a 3D API too: press the model button → “3D API” and say it again.`, image, value: image, offer: offerSource('api3d', 'Set up a 3D API'),
          changes: [{ what: 'AI picture', from: '—', to: r.name }] };
      }
      ctx.progress?.('Adding it to the scene', 0.96);
      let placed;
      try { placed = await M3.placeModel(r.glb_url, r.name, m => ctx.progress?.(m), r.size); }
      catch (e) { return { ok: false, text: `The model was made (${r.provider_name}) but could not be added to the scene: ${e.message}` }; }
      const bits = r.source === 'agent'
        ? [`${r.parts} parts`, r.watertight ? 'watertight' : 'not watertight', r.lint?.length ? `lint: ${r.lint.join(', ')}` : 'no overlaps', `${r.textured_parts} textured`, `${(r.ms / 1000).toFixed(1)} s`]
        : [`${r.model || 'default model'}`, `${(r.ms / 1000).toFixed(0)} s`, r.bytes ? `${(r.bytes / 1048576).toFixed(1)} MB` : ''].filter(Boolean);
      ctx.mood?.('happy');
      return { text: `Made “${r.name}” with ${r.provider_name} (${bits.join(' · ')}) and added it to the scene “Agent models”${placed.objects ? ` as ${plural(placed.objects, 'layer')}` : ''}.${r.source === 'agent' ? '' : ' Say “make the sofa bigger” or “move the sofa” to change it like any other object.'}`,
        changes: [{ what: '3D model', from: '—', to: r.name }], value: r, offer: { label: 'Show it in 3D', skill: 'model.show', args: { scene: placed.sceneId } } };
    },
  },
  {
    id: 'model.show', name: 'Show the agent models in 3D', cat: 'objects', anyAct: true,
    acts: ['show', 'open', 'go', 'view', 'see', 'display'],
    summary: 'Opens the scene “Agent models” (everything the Agent or a 3D API made) in the 3D view.',
    how: 'Switches to the 3D tab and opens the imported scene “Agent models”; every part is a layer you can select and edit.',
    params: [],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (!/\b(show|open|go to|view|see|display)\b/.test(t) || !/\b(agent models?|models? (you|i) (made|built|created)|new models?|the models)\b/.test(t)) return null;
      return { score: 2.7, sure: true, args: {}, why: 'Open the scene “Agent models” in 3D.' };
    },
    async run(args) {
      let id = args.scene;
      if (!id) {
        const r = await fetch('/api/imported-scenes'); const d = await r.json().catch(() => ({}));
        id = (d.scenes || []).filter(x => x.name === 'Agent models' && !x.attach).at(-1)?.id;
      }
      if (!id) return { ok: false, text: 'There is no “Agent models” scene yet: say “make a modern sofa” first.' };
      document.querySelector('.tabs .tab[data-tab="view3d"]')?.click();
      try { await window.rtaSceneAPI?.open(id); } catch (e) { return { ok: false, text: 'The 3D view is busy: ' + e.message }; }
      return { text: 'Opened the scene “Agent models” in the 3D view: every part is a layer you can select, move or restyle.' };
    },
  },
  {
    id: 'model.source', name: 'Choose where 3D models come from', cat: 'settings', anyAct: true,
    acts: ['set', 'setup', 'open', 'show', 'connect', 'configure', 'use', 'change', 'switch', 'choose', 'enter', 'add', 'select', 'turn'],
    summary: 'Opens the model source window: the built-in Agent, a 3D API (Meshy, Tripo, Rodin or your own address and model) or an image API — “use Meshy”, “set up the 3D API”, “switch to the built-in agent”, “use my Tripo key”.',
    how: 'Keys are typed only in the window (a password field) and saved in the workspace on this computer; the page never reads them back, and each key is sent only to its own service. A key pasted in the chat is not used.',
    params: [],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      const about = /\b(3d api|3d model api|3d ai|model source|model api|meshy|tripo|rodin|hyper3d|sculta|built[- ]in agent|agent models?|image api|text[- ]to[- ]3d|image[- ]to[- ]3d)\b/.test(t);
      if (!about) return null;
      if (SECRET.test(t)) return { score: 3, sure: true, args: { secret: true, source: 'api3d' }, why: 'A key was pasted in the chat.' };
      if (!/\b(set ?up|settings?|connect|configure|key|choose|switch( to)?|use|change|provider|model|source|select|enter|open)\b/.test(t)) return null;
      if (/\b(what|which)\b.*\b(can|could|build|make)\b/.test(t)) return null;
      const source = /\b(image api)\b/.test(t) ? 'image' : /\b(sculta|built[- ]in agent|agent models?)\b/.test(t) ? 'agent' : 'api3d';
      return { score: 2.7, sure: true, args: { source }, why: 'Open the model source window.' };
    },
    async run(args) {
      const pending = args.pending ? String(args.pending) : '';
      const warn = args.secret ? 'That looks like a key in the chat: I did not use it. Type keys only in the model window (a password field). If it was a real key, it is now in this chat’s history — delete the chat, or make a new key at the service.\n\n' : '';
      const saved = await M3.openWindow(args.source || 'api3d');
      if (!saved) return { text: warn + 'Closed the window without changes.' };
      const ready = saved.ready[saved.source];
      return { text: warn + `3D models now come from: ${M3.sourceLabel(saved)}.${ready ? (pending ? '' : ' It is wired: try “make a modern 3-seater sofa”.') : ` Still ${(M3.waitingText(saved) || 'not ready').toLowerCase()}.`}`,
        changes: [{ what: 'Model source', from: '—', to: M3.sourceLabel(saved) }],
        offer: ready && pending ? { label: `Make “${pending.slice(0, 40)}” now`, skill: 'model.make', args: { text: pending } } : null };
    },
  },
  {
    id: 'model.what', name: 'What the built-in Agent can build', cat: 'knowledge', anyAct: true,
    acts: ['what', 'which', 'list', 'show', 'tell'],
    summary: 'The objects the built-in Agent can build by itself and how to say them: “what can you build?”.',
    how: 'The list comes from the Agent’s recipes. Anything else needs a 3D API.',
    params: [],
    match(frame, ctx) {
      const t = whole(frame, ctx);
      if (!/\b(what|which)\b.*\b(can|could)\b.*\b(you|the agent|it)\b.*\b(build|make|model|create)\b|\bwhat (objects|models) (can|do)\b/.test(t)) return null;
      return { score: 2.6, sure: true, args: {}, why: 'List what the built-in Agent can build.' };
    },
    async run() {
      const s = await M3.refresh();
      return { text: `The built-in Agent builds: ${s.objects.map(o => o.name).join(', ')}. Say sizes, counts and colours — “a modern 3-seater sofa 2.4 m wide in grey”, “nesting coffee tables in walnut and black”, “a modern two storey villa with a pool”. For anything else choose a 3D API with the model button (now: ${M3.sourceLabel(s)}).`,
        offer: offerSource('api3d', 'Set up a 3D API') };
    },
  },
];
