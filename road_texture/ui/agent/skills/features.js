// Feature skills: one for each big part of the program that has its own window or switch — the model export
// (GLB / FBX / OBJ / STL), the web (HTML) export, the fps counter, the frame cost view and its report, meshlets,
// the speed switches of the View panel, the fps probe, the scene's counts, decals, objects of a kind (foliage,
// buildings, layout, assets and their groups), baking the light, the path-traced photo, the Interior window, the
// walk start, the Shortcuts window and its presets, the About window (manual, system, update), Smart search and
// Clean up. Each works through the program's own functions, console commands or controls, and what it changes
// has an undo step. None deletes anything, starts an update or frees disk space on its own: Clean up is asked
// first, an update is left to its own button, an export opens its window or presses the program's Export button.

import { senseOf } from '../senses.js';
import { fmt, plural } from './registry.js';

const api = () => window.rtaSceneAPI;
const low = frame => String(frame?.text || '').toLowerCase();
function ensure3D() { if (!window.rta3DView?.renderer) document.querySelector('.tabs .tab[data-tab="view3d"]')?.click(); }
// a control said by its whole name (“turn on the skip objects hidden behind walls”, “press the bake light button”): the
// settings skill sets it the same way, so a feature skill gives way to it
function controlSaid(frame, ctx, min = 3) {
  const s = ctx?.K?.labelsSaidIn?.(frame.text)?.[0];
  return s && (s.n >= min || s.n >= 2 && /\b(button|switch|checkbox|toggle|slider|tab|setting|option|field|box)\b/.test(low(frame))) ? s : null;
}
const polite = t => /^(please |can you |could you |would you |will you )/.test(t);
const SETTING_ACTS = ['enable', 'disable', 'toggle', 'switch', 'set', 'turn', 'start', 'stop', 'press', 'change', 'apply', 'use', 'make'];
// (only when the settings skill will take it: an act it reads, or a question about the control's state)
const yieldsTo = (frame, ctx) => !!controlSaid(frame, ctx, 3) && (SETTING_ACTS.includes(frame.act) || frame.kind === 'question');
const notReady = what => ({ ok: false, text: `${what} is not ready yet: open the 3D tab once (with a scene), then ask again.` });

// a console command, with what it printed (the console's own lines, not its echo)
async function consoleRun(line) {
  if (!window.rtaRunConsoleCommand) return { ok: false, lines: ['The console is not ready yet.'] };
  const log = document.getElementById('cmdLog'), last = log?.lastElementChild || null;
  await window.rtaRunConsoleCommand(line);
  const items = [];
  if (log) for (let n = last ? last.nextElementSibling : log.firstElementChild; n; n = n.nextElementSibling) items.push(n);
  const lines = items.map(li => (li.lastChild?.textContent || '').trim()).filter(s => s && !s.startsWith('> '));
  return { ok: !items.some(li => li.classList.contains('bad')), lines };
}
const said = r => r.lines.join('\n');

// on or off, from the sentence (“turn off …”, “don't skip …”, “without …”), else on
function wantOn(frame, now) {
  if (frame.onoff != null) return !!frame.onoff;
  const t = low(frame);
  if (/\b(off|disabl(e|ed|ing)|deactivat\w*|stop|no more|don'?t|do not|never|without|remove|close)\b/.test(t)) return false;
  if (['disable', 'stop', 'close', 'remove', 'delete', 'clear'].includes(frame.act)) return false;
  if (frame.act === 'toggle' && now != null) return !now;
  return true;
}
// a control of the page by its id, set the way the person would (with its undo)
async function setControl(ctx, id, value) {
  const K = ctx.K, ctl = K.scanControls(true).find(c => c.id === id);
  if (!ctl) return { ok: false, text: `I could not find the control “${id}”.` };
  const before = K.valueOf(ctl);
  if (before === value) return { ctl, same: true, text: `${ctl.label} is already ${K.displayValue(ctl, value)}.` };
  const r = await K.setValueChecked(ctl, value);
  return { ctl, from: r.from, to: r.to, change: { what: ctl.label, from: K.displayValue(ctl, r.from), to: K.displayValue(ctl, r.to) }, undo: () => K.setValue(ctl, before, { raw: true }) };
}
const allUndo = fns => { fns = fns.filter(Boolean); return fns.length ? async () => { for (const f of fns.reverse()) await f(); } : null; };
// the step the program put on the shared undo list itself (a move of the walk start), taken over by the agent's
function takeUndo(tag) {
  const U = window.__rtaUndo; if (!U?.pop) return null;
  const fn = U.pop(); if (!fn) return null;
  if (fn._rtaUndoMeta?.tag === tag) return fn;
  U.push(fn, fn._rtaUndoMeta); return null;
}

// ---------------------------------------------------------------- export
const EXPORT_RX = /\b(export|exports|exported|exporting|save|saves|download|convert|write|output)\b/;
const FMT_RX = /\b(glb|gltf|fbx|obj|wavefront|stl|3 ?d ?print(ing|er)?)\b/;
const FMT_OF = { glb: 'glb', gltf: 'glb', fbx: 'fbx', obj: 'obj', wavefront: 'obj', stl: 'stl' };
const FMT_LABEL = { glb: 'GLB', fbx: 'FBX', obj: 'OBJ', stl: 'STL' };
const WEB_RX = /\b(web|html|website|webpage|web ?page|browser|viewer|mobile|phones?|smartphone|iphone|android|zip)\b/;
const NOT_WEB_RX = /\b(image|images|picture|pictures|render|renders|screenshot|photo|png|jpe?g|template|chat|report|video|clip)\b/;
const NOT_MODEL_RX = /\b(image|images|picture|pictures|render|renders|screenshot|photo|png|jpe?g|template|chat|report|preset|presets|settings|project|log|video|clip|texture|textures)\b/;
const EXPORT_GENERIC = new Set(['scene', 'scenes', 'model', 'models', '3d', 'file', 'files', 'glb', 'gltf', 'fbx', 'obj', 'stl', 'wavefront', 'whole', 'entire', 'everything', 'all', 'it', 'this', 'that', 'them', 'these', 'those',
  'selection', 'selected', 'object', 'objects', 'mesh', 'meshes', 'geometry', 'format', 'the', 'a', 'an', 'my', 'our', 'as', 'to', 'in', 'into', 'for', 'print', 'printing', 'printer', 'thing', 'things', '3', 'd']);
function fmtIn(t) {
  const m = FMT_RX.exec(t); if (!m) return null;
  return FMT_OF[m[1]] || (/print/.test(m[1]) ? 'stl' : null);
}
function exportTargets(frame, ctx, t) {
  const words = (frame.target?.words || []).filter(w => !EXPORT_GENERIC.has(w));
  const pron = /\b(it|them|these|those|this one)\b/.test(t) && !/\b(scene|everything|whole|entire)\b/.test(t);
  if (!words.length && !pron) return { what: /\b(selected|selection)\b/.test(t) ? 'selected' : 'scene' };
  const r = ctx.targets(frame);
  if (r.ask) return { what: 'selected', ask: r.ask };
  if (r.ids?.length) return { what: 'selected', ids: r.ids, label: r.label };
  if (words.length) return { what: 'selected', missing: frame.target.text };
  return { what: api()?.selectedIds?.length ? 'selected' : 'scene' };
}

const OPTION_LIGHT = t => /\bbaked?\b/.test(t) ? 'baked' : /\blive light\b/.test(t) ? 'live' : null;
const OPTION_MODE = t => /\b(single|one|portable)( portable)?( html)? (file|page|html)\b|\bsingle html\b|\bportable html\b/.test(t) ? 'single' : /\b(zip|folder)\b/.test(t) ? 'folder' : null;

// ---------------------------------------------------------------- objects of a kind (the console's types and groups)
const KINDS = [
  [/\b(foliage|vegetation|greenery|plants|planting)\b/, { type: 'foliage' }, 'the foliage'],
  [/\bpalms\b|\bpalm trees\b/, { group: 'palm' }, 'the palms'],
  [/\btrees\b/, { group: 'trees' }, 'the trees'],
  [/\b(bushes|shrubs|hedges)\b/, { group: 'bushes' }, 'the bushes'],
  [/\bmain building\b/, { group: 'main_building' }, 'the main building'],
  [/\bsurrounding buildings?\b|\b(other|neighbou?ring) buildings\b/, { group: 'surrounding' }, 'the surrounding buildings'],
  [/\bbuildings\b/, { type: 'building' }, 'the buildings'],
  [/\bstreet ?lamps\b|\blamp ?posts\b|\bstreet ?lights\b/, { group: 'street_lamps' }, 'the street lamps'],
  [/\b(traffic|road|street) signs\b/, { group: 'traffic_signs' }, 'the traffic signs'],
  [/\b(cars|vehicles)\b/, { group: 'cars' }, 'the cars'],
  [/\bstreets? (assets|furniture)\b/, { group: 'streets_assets' }, 'the street assets'],
  [/\benvironment (assets|objects)\b/, { group: 'environment' }, 'the environment assets'],
  [/\bassets\b/, { type: 'asset' }, 'the assets'],
  [/\b(paving|pavements?|sidewalks)\b/, { group: 'paving' }, 'the paving'],
  [/\b(streets|roads)\b/, { group: 'street' }, 'the streets'],
  [/\blayout\b/, { type: 'layout' }, 'the layout'],
];
function kindIn(t) { for (const [rx, k, label] of KINDS) if (rx.test(t)) return { ...k, label }; return null; }
// visibility as it was, put back with saving (the scene editor's own restore leaves it unsaved, for isolate mode)
function visSnap() { const a = api(); return a?.captureVisibility ? { ...a.captureVisibility(), folAny: (a.current?.foliage || []).some(g => g.visible !== false) || !(a.current?.foliage || []).length } : null; }
async function visBack(snap, foliage) {
  const a = api(); if (!snap || !a?.current || (snap.sceneId && snap.sceneId !== a.current.id)) return;
  const lw = new Map(snap.layers || []), fw = new Map(snap.foliage || []);
  const showL = [], hideL = [], showF = [], hideF = [];
  for (const l of a.current.layers || []) if (lw.has(l.id) && lw.get(l.id) !== (l.visible !== false)) (lw.get(l.id) ? showL : hideL).push(l.id);
  for (const g of a.current.foliage || []) if (fw.has(g.id) && fw.get(g.id) !== (g.visible !== false)) (fw.get(g.id) ? showF : hideF).push(g.id);
  if (showL.length || showF.length || foliage) await a.setVisibilityFast(showL, true, showF, foliage ? { allFoliage: !!snap.folAny } : {});
  if (hideL.length || hideF.length) await a.setVisibilityFast(hideL, false, hideF);
  if (snap.decals) window.rtaDecalsAPI?.restoreVisibility?.(snap.decals);
  window.rta3DView?.invalidate?.();
}

// ---------------------------------------------------------------- the View panel's speed switches
const SPEED = [
  { id: 'viewSkipSunHidden', rx: /\b(occlusion sun|sun (shadow )?(skip|occlusion|cull\w*)|shadows? (the sun|that the sun) (can'?t|cannot|can not|can ?t|does ?n'?t|does not) (reach|see|get to)|sun[- ]hidden)\b/ },
  { id: 'viewSkipHidden', rx: /\b(occlusion( cull\w*)?|skip(ping)? (the )?hidden( objects)?|skip(ping)? (the )?objects? (hidden )?behind (the )?walls|cull(ing)? (the )?hidden( objects)?|hidden surface (removal|culling))\b/ },
  { id: 'viewMergeLooks', rx: /\b(batch(ing|ed)?( draw\w*)?|draw calls? batching|merge (the )?(materials|looks)|materials? merg\w*|look-?alike materials?|draw (the )?(look-?alike|similar|same) materials together|shared[- ]material draw\w*)\b/ },
  { id: 'viewHeavyLod', rx: /\b(lods?|level of detail|simplify (the )?far detail|far detail|simplif(y|ied|ication) (of )?(far|distant)( objects| meshes| detail)?|mesh simplification|decimat(e|ion))\b/ },
  { id: 'viewDynRes', rx: /\b(dynamic resolution|dyn ?res|faster while moving|lower (the )?resolution while moving|resolution scaling|adaptive resolution|dynamic scaling)\b/ },
];
// the switches that keep the picture the same (“faster while moving” lowers the resolution while the view moves)
const SAME_PICTURE = ['viewSkipHidden', 'viewSkipSunHidden', 'viewMergeLooks', 'viewHeavyLod'];

// ---------------------------------------------------------------- shortcuts
const SC_RX = /\b(keyboard )?shortcuts?\b|\bhot ?keys?\b|\bkey ?(bindings?|binds?|map|mappings?|layout)\b|\bkeybinds?\b/;
function presetIn(t) {
  const names = window.rtaShortcuts?.listPresets?.() || ['Default', 'Blender', '3ds Max'];
  if (/\bblender\b/.test(t)) return 'Blender';
  if (/\b3 ?d ?s? ?max\b/.test(t)) return '3ds Max';
  for (const n of names) if (!['Default', 'Blender', '3ds Max'].includes(n) && new RegExp('\\b' + n.toLowerCase().replace(/[^a-z0-9 ]/g, '.') + '\\b').test(t)) return n;
  if (/\b(default|standard|original|normal|usual)\b/.test(t) || /\breset\b/.test(t)) return 'Default';
  return null;
}
const keyText = combo => String(combo || '').split('+').map(k => k.length === 1 ? k.toUpperCase() : k).join('+');

// ---------------------------------------------------------------- skills
export const featureSkills = [
  {
    id: 'export.model', name: 'Export a 3D model', cat: 'export', anyAct: true,
    summary: 'Opens the 3D model export (GLB, FBX, OBJ or STL) for the whole scene or the selected objects (“export the scene as FBX”, “save the tower as an STL”, “export the selection to glb”).',
    how: 'The right-click menu’s Export scene / Export selected, with the file type chosen. Named objects are selected first. The window shows the name, the folder and what it replaces; you press Export there. Without a type or with “web” words it asks or leaves it to the web export.',
    params: [{ name: 'fmt', type: 'text', label: 'Type (glb, fbx, obj, stl)' }, { name: 'what', type: 'text', label: 'scene or selected' }],
    match(frame, ctx) {
      const t = low(frame);
      const fmtW = fmtIn(t), verb = EXPORT_RX.test(t) || ['export', 'save', 'download'].includes(frame.act);
      if (!fmtW && !verb) return null;
      if (!verb && !['make', 'give', 'get', 'create', 'find'].includes(frame.act)) return null;
      if (!fmtW && (WEB_RX.test(t) || NOT_MODEL_RX.test(t))) return null;
      if (fmtW && WEB_RX.test(t) && !/\b(glb|fbx|obj|stl)\b/.test(t)) return null;
      if (!fmtW && !/\b(export\w*|model|models|mesh|meshes|geometry)\b/.test(t)) return null;
      if (yieldsTo(frame, ctx)) return null;
      if (!fmtW && senseOf(frame, ctx).sense === 'render') return null;
      const tg = exportTargets(frame, ctx, t);
      const args = { fmt: fmtW || null, what: tg.what, ids: tg.ids || null, targetLabel: tg.label || null, missing: tg.missing || null };
      if (tg.ask) return { score: 1.7, args, ask: { ...tg.ask, slot: 'ids' }, why: 'Which objects to export?' };
      // (“export the scene”: a model or the web page)
      if (!fmtW && !/\b(model|models|mesh|meshes|geometry)\b/.test(t)) return { score: 1.55, args, ask: { question: 'Export it as a 3D model or as a web page?', options: [{ label: '3D model (GLB, FBX, OBJ, STL)', value: 'model' }, { label: 'Web page (HTML viewer)', value: 'web' }], slot: 'kind' }, why: 'An export, no file type said.' };
      return { score: fmtW ? 1.95 : 1.8, args, sure: true, why: `A model export: ${tg.what === 'selected' ? tg.label || 'the selected objects' : 'the whole scene'}${fmtW ? ' as ' + FMT_LABEL[fmtW] : ''}.` };
    },
    async run(args, ctx) {
      if (args.kind === 'web') return ctx.skills.get('export.web').run({}, ctx);
      if (args.missing) return { ok: false, text: `No object in this scene matches “${args.missing}”.` };
      ensure3D();
      const me = window.rta3DModelExport;
      if (!me?.open) return notReady('The model export');
      let back = null;
      if (args.ids?.length && api()?.selectIds) { const was = [...(api().selectedIds || [])]; api().selectIds(args.ids); back = () => api().selectIds(was); }
      if (args.what === 'selected' && !(api()?.selectedIds?.length)) return { ok: false, text: 'Nothing is selected: select what to export, or say “export the scene as GLB”.' };
      const fmtId = args.fmt || 'glb';
      const ok = await me.open(args.what === 'selected' ? 'selected' : 'scene', fmtId);
      if (ok === false) { back?.(); return { ok: false, text: 'The export window cannot open now (the note in the 3D view says why — a capture, a web export or the walk may be running).' }; }
      return { text: `Opened Export ${args.what === 'selected' ? 'selected' : 'scene'} as ${FMT_LABEL[fmtId]}${args.targetLabel ? ` (${args.targetLabel})` : ''}. Check the name and the folder there, then press Export.`, undo: back, focus: args.ids || undefined };
    },
  },
  {
    id: 'export.web', name: 'Export the web page', cat: 'export', anyAct: true,
    summary: 'Exports the scene as a web page (HTML viewer): a folder ZIP or one portable HTML file, with live or baked light, with or without a mobile version, or only the mobile file (“export the web scene as one html file”, “export for mobile”).',
    how: 'Sets the options said (Web export format, light, “also export a mobile version”) with an undo step each, then presses Export web scene (or Export for mobile). Your browser saves the file.',
    params: [{ name: 'mode', type: 'text', label: 'folder or single' }, { name: 'light', type: 'text', label: 'live or baked' }, { name: 'mobile', type: 'text', label: 'also, only or none' }],
    match(frame, ctx) {
      const t = low(frame);
      if (!WEB_RX.test(t) || NOT_WEB_RX.test(t)) return null;
      if (frame.toWords || frame.values?.length || yieldsTo(frame, ctx)) return null;
      if (['open', 'show', 'show_me', 'go', 'find'].includes(frame.act) && !/^(please |can you |could you )*(export|save|download|publish)\b/.test(t) || /\b(panel|section|settings|options|tab)\b/.test(t)) return null;
      if (/\b(glb|fbx|obj|stl)\b/.test(t)) return null;
      const verb = EXPORT_RX.test(t) || /\b(publish|share|make|create|build|generate)\b/.test(t) || ['export', 'save', 'download'].includes(frame.act);
      if (!verb || frame.kind === 'question') return null;
      if (!/\b(web|html|website|webpage|web ?page|viewer|mobile|phones?|zip)\b/.test(t)) return null;
      if (/\b(make|create|build|generate)\b/.test(t) && !EXPORT_RX.test(t) && !/\b(web ?page|website|html|viewer)\b/.test(t)) return null;
      const phone = /\b(mobile|phones?|smartphone|iphone|android)\b/.test(t);
      const mobile = /\bwithout (the |a |any )?(mobile|phone)\b|\bno (mobile|phone)\b/.test(t) ? 'none' : phone ? (/\b(also|with|plus|too|as well|and (a )?(desktop|pc|computer))\b/.test(t) ? 'also' : 'only') : null;
      return { score: 1.9, args: { mode: OPTION_MODE(t), light: OPTION_LIGHT(t), mobile }, sure: true, why: 'A web (HTML) export.' };
    },
    async run(args, ctx) {
      const undos = [], changes = [];
      const opt = async (id, v) => { const r = await setControl(ctx, id, v); if (r.undo) undos.push(r.undo); if (r.change) changes.push(r.change); return r; };
      if (args.mobile === 'only') {
        const b = document.getElementById('btnExportMobile');
        if (!b) return { ok: false, text: 'I could not find Export for mobile.' };
        if (args.light) await opt('webExportLight', args.light);
        if (b.disabled) return { ok: false, text: 'Export for mobile is not ready: load the scene in the 3D tab first.', undo: allUndo(undos), changes };
        b.click();
        return { text: `${changes.length ? changes.map(c => `${c.what}: ${c.to}`).join(', ') + '. ' : ''}Pressed Export for mobile: it makes one HTML file for phones, and your browser saves it.`, changes, undo: allUndo(undos) };
      }
      if (args.mode) await opt('webExportMode', args.mode);
      if (args.light) await opt('webExportLight', args.light);
      if (args.mobile === 'also') await opt('webExportMobile', true);
      if (args.mobile === 'none') await opt('webExportMobile', false);
      const b = document.getElementById('btnExportWeb');
      if (!b) return { ok: false, text: 'I could not find Export web scene.' };
      if (b.disabled) return { ok: false, text: 'Export web scene is not ready: load the scene in the 3D tab first.', changes, undo: allUndo(undos) };
      b.click();
      const mode = document.getElementById('webExportMode')?.value === 'single' ? 'one portable HTML file' : 'a folder ZIP';
      return { text: `${changes.length ? changes.map(c => `${c.what}: ${c.to}`).join(', ') + '. ' : ''}Pressed Export web scene: it builds ${mode}${document.getElementById('webExportMobile')?.checked ? ' with a mobile version' : ''}, and your browser saves it.`, changes, undo: allUndo(undos) };
    },
  },

  // ---------------------------------------------------------------- speed and counters
  {
    id: 'view.fps', name: 'FPS counter', cat: 'analysis', anyAct: true,
    summary: 'Shows or hides the fps counter in the 3D view (frames a second, frame time, slowest frame) — “show the fps”, “hide the frame rate”.',
    how: 'The console’s “fps on / fps off”; the counter is in the top right of the 3D view.',
    params: [{ name: 'on', type: 'bool', label: 'On' }],
    match(frame) {
      const t = low(frame);
      if (!/\b(fps|frame ?rate|frames per second)\b/.test(t) || /\b(probe|heat|cost|report|walk|run(ning)? speed)\b/.test(t)) return null;
      if (/\b(more|higher|better|faster|increase|improve|boost|raise|get up)\b/.test(t)) return null;
      if (frame.kind === 'question') return null;
      if (!/\b(show|hide|display|turn|switch|toggle|enable|disable|open|close|remove|add|put|start|stop|see|counter|meter|overlay|on|off|want|need|give)\b/.test(t)) return null;
      const now = !!document.querySelector('#view3d .rta-fps:not([hidden])');
      const on = ['hide', 'disable'].includes(frame.act) ? false : wantOn(frame, now);
      return { score: 1.9, args: { on }, sure: true, why: `The fps counter ${on ? 'on' : 'off'}.` };
    },
    async run(args) {
      ensure3D();
      if (typeof window.rta3DFps !== 'function') return notReady('The 3D view');
      const was = !!document.querySelector('#view3d .rta-fps:not([hidden])');
      const r = await consoleRun(args.on ? 'fps on' : 'fps off');
      if (!r.ok) return { ok: false, text: said(r) };
      return { text: args.on ? 'The fps counter is on, in the top right of the 3D view.' : 'The fps counter is off.', changes: was !== args.on ? [{ what: 'FPS counter', from: was ? 'on' : 'off', to: args.on ? 'on' : 'off' }] : [], undo: was !== args.on ? () => consoleRun(was ? 'fps on' : 'fps off') : null };
    },
  },
  {
    id: 'view.heat', name: 'Frame cost view', cat: 'analysis', anyAct: true,
    summary: 'The frame cost view: every object drawn from green (cheap) to red (heavy) by what it costs a frame, per object or per part, and its report when it is turned off (“show the frame cost view”, “heat map by part”, “give me the frame cost report”).',
    how: 'rta3DHeat.set(on, {parts}) — the console’s “fps heat”. Turning it off makes the report of what was measured while it was on; the report is quoted here and has a Download button in the 3D view.',
    params: [{ name: 'on', type: 'bool', label: 'On' }, { name: 'parts', type: 'bool', label: 'Each part' }, { name: 'report', type: 'bool', label: 'Report' }],
    match(frame) {
      const t = low(frame);
      const heat = /\b(frame[- ]?cost|heat ?map|heat ?view|fps heat|cost (view|map|colou?rs?)|heat colou?rs?)\b/.test(t)
        || /\b(colou?r|paint|show) (the )?(objects|scene|everything|meshes|parts) by (their )?(cost|weight|speed|price)\b/.test(t)
        || /\b(which|what) (objects?|parts?|meshes?|things?) (are|is) (heavy|costly|expensive)\b/.test(t)
        || /\bwhat('s| is) (heavy|costly|expensive|slow) in (the|this|my) (scene|view)\b/.test(t);
      if (!heat) return null;
      // (“is the frame cost view on?”: a question about its state, which the check skill answers)
      if (frame.kind === 'question' && /^\s*(is|are)\b/.test(t) && /\b(on|off|enabled|disabled|active|running|open|shown|visible)\s*\??\s*$/.test(t)) return null;
      const report = /\breport\b/.test(t);
      const parts = /\b(parts?|meshes|per mesh|each mesh)\b/.test(t) ? true : /\b(per object|objects)\b/.test(t) && !/\bwhich objects\b/.test(t) ? false : undefined;
      const now = !!window.rta3DHeat?.on;
      const on = report ? null : frame.kind === 'question' ? true : ['hide', 'disable'].includes(frame.act) ? false : wantOn(frame, now);
      return { score: 1.9, args: { on, parts, report }, sure: true, why: report ? 'The frame cost report.' : `The frame cost view ${on ? 'on' : 'off'}${parts ? ', per part' : ''}.` };
    },
    async run(args) {
      ensure3D();
      const H = window.rta3DHeat;
      if (!H || !window.rta3DView?.renderer) return notReady('The frame cost view');
      const was = H.on, wasParts = H.parts;
      const back = () => H.set(was, { parts: wasParts });
      const quote = rep => { const lines = String(rep?.text || '').split('\n'); return lines.slice(0, 40).join('\n') + (lines.length > 40 ? `\n… (${lines.length - 40} more lines: Download in the 3D view)` : ''); };
      if (args.report) {
        if (was) { H.set(false); const rep = H.lastReport(); return { text: rep ? `Turned the frame cost view off; its report (${rep.name}):\n${quote(rep)}` : 'Turned the frame cost view off, but nothing was measured yet: move the view while it is on.', undo: back }; }
        const rep = H.lastReport();
        if (rep) return { text: `The last frame cost report (${rep.name}):\n${quote(rep)}` };
        H.set(true, { parts: args.parts });
        return { text: 'There is no report yet, so I turned the frame cost view on. Move the view (or play the walk) for a few seconds, then ask for the report again.', undo: back, changes: [{ what: 'Frame cost view', from: 'off', to: 'on' }] };
      }
      const on = args.on !== false;
      H.set(on, { parts: args.parts });
      const rep = !on && was ? H.lastReport() : null;
      return {
        text: on ? `The frame cost view is on${H.parts ? ' (each part)' : ''}: green is cheap, red is heavy. Point at an object to see its cost; the legend is at the bottom left. Turning it off makes a report.`
          : rep ? `The frame cost view is off. Its report is ready (${rep.name}) — say “the frame cost report” to read it here, or press Download in the 3D view.` : 'The frame cost view is off.',
        changes: was !== on || wasParts !== H.parts ? [{ what: 'Frame cost view', from: was ? (wasParts ? 'on, parts' : 'on') : 'off', to: on ? (H.parts ? 'on, parts' : 'on') : 'off' }] : [],
        undo: was !== on || wasParts !== H.parts ? back : null,
      };
    },
  },
  {
    id: 'view.meshlets', name: 'Meshlets (cluster LOD)', cat: 'analysis', anyAct: true,
    summary: 'Meshlets — the Nanite-style cluster level of detail: on / off, the clusters or triangles debug view, a preset (rtx2070, performance, quality, ultra), rebuild, and their status (“turn on meshlets”, “show the clusters”, “meshlet preset quality”).',
    how: 'The console’s “meshlet …” commands; the settings before are kept so undo puts them back (rtaMeshletController.setSettings).',
    params: [{ name: 'command', type: 'text', label: 'Meshlet command' }],
    match(frame, ctx) {
      const t = low(frame);
      const named = /\b(meshlets?|nanite|cluster(ed)? (lod|level of detail)|cluster dag|virtual geometry)\b/.test(t);
      if (yieldsTo(frame, ctx)) return null;
      const clusters = /\bclusters?\b/.test(t) && /\b(show|see|view|display|visuali[sz]e|colou?r|hide|debug)\b/.test(t);
      if (!named && !clusters) return null;
      let cmd;
      const t2 = t.replace(/\bcluster(ed)? (lod|level of detail|dag)\b/g, ' ');
      if (/\b(status|stats|statistics|how many)\b/.test(t) || frame.kind === 'question' && /^(are|is) (the )?meshlets? (on|off|enabled|working|built|ready)\b/.test(t)) cmd = 'meshlet status';
      else if (frame.kind === 'question') return null;
      else if (/\b(rebuild|build (them )?again)\b/.test(t)) cmd = 'meshlet rebuild';
      else if (/\breset\b/.test(t)) cmd = 'meshlet reset';
      else if (/\b(rtx ?2070|performance|quality|ultra)\b/.test(t) && /\b(preset|meshlets?|mode|for)\b/.test(t)) cmd = 'meshlet preset ' + /\b(rtx ?2070|performance|quality|ultra)\b/.exec(t)[1].replace(/\s+/g, '');
      else if (/\b(clusters?|triangles|wireframe|debug)\b/.test(t2)) {
        const off = /\b(hide|off|stop|normal|back|without|no more|remove|close|exit)\b/.test(t) || ['hide', 'disable'].includes(frame.act);
        cmd = off ? 'meshlet view off' : /\b(triangles|wireframe)\b/.test(t2) ? 'meshlet view triangles' : 'meshlet view clusters';
      } else cmd = wantOn(frame, window.rtaMeshletController?.getSettings?.()?.enabled) ? 'meshlet on' : 'meshlet off';
      return { score: named ? 1.9 : 1.7, args: { command: cmd }, sure: true, why: `Meshlets: ${cmd}.` };
    },
    async run(args) {
      ensure3D();
      const mc = window.rtaMeshletController;
      if (!mc) return notReady('Meshlets');
      const before = { ...(mc.getSettings?.() || {}) };
      const r = await consoleRun(args.command);
      if (!r.ok) return { ok: false, text: said(r) };
      const after = mc.getSettings?.() || {};
      const changed = Object.keys(before).some(k => before[k] !== after[k]);
      const show = s => !s.enabled ? 'off' : s.debugView && s.debugView !== 'off' ? `on, ${s.debugView} view` : 'on';
      return { text: said(r) || `Ran “${args.command}”.`, changes: changed ? [{ what: 'Meshlets', from: show(before), to: show(after) }] : [], undo: changed && mc.setSettings ? () => mc.setSettings(before) : null };
    },
  },
  {
    id: 'view.speed', name: 'Speed switches of the view', cat: 'analysis', anyAct: true,
    summary: 'The View panel’s speed switches by any of their names: skip objects hidden behind walls (occlusion culling), skip shadows the sun can’t reach, draw look-alike materials together (batching), simplify far detail (LOD), faster while moving (dynamic resolution); “make the view faster” turns on the ones that keep the picture the same.',
    how: 'Each switch is set as you would tick it (with an undo step). “Faster while moving” lowers the resolution while the view moves, so it is never turned on unless it is named.',
    params: [{ name: 'ids', type: 'text', label: 'Switches' }, { name: 'on', type: 'bool', label: 'On' }],
    match(frame, ctx) {
      const t = low(frame);
      const hits = SPEED.filter(s => s.rx.test(t));
      // (“the sun shadow skip” is not also the other skip)
      const ids = hits.some(h => h.id === 'viewSkipSunHidden') ? hits.filter(h => h.id !== 'viewSkipHidden').map(h => h.id) : hits.map(h => h.id);
      if (ids.includes('viewHeavyLod') && /\b(meshlets?|nanite|cluster)\b/.test(t)) ids.splice(ids.indexOf('viewHeavyLod'), 1);
      if (ids.length && ['hide', 'show', 'select', 'delete', 'isolate'].includes(frame.act) && !/\b(skip\w*|cull\w*|occlu\w*|switch|setting|option)\b/.test(t)) return null;
      if (!ids.length) {
        // “make the view faster”, “speed up the viewport”
        if (frame.kind === 'question' || !/\b(faster|quicker|speed (it |this |the \w+ )?up|more fps|higher fps|better (performance|fps|frame ?rate)|less lag(gy)?|smoother|optimi[sz]e)\b/.test(t)) return null;
        if (!/\b(view|viewport|3d|scene|program|app|rendering|frame ?rate|fps)\b/.test(t) || /\b(walk|walking|orbit|zoom|camera|run|running|move|moving|speed of)\b/.test(t)) return null;
        return { score: 1.7, args: { ids: SAME_PICTURE, on: true, faster: true }, sure: true, why: 'Faster view: the switches that keep the picture the same.' };
      }
      const isQ = frame.kind === 'question' && (/^(is|are|was|were|has|have)\b/.test(t) || /\b(on|off|enabled|disabled|active|working)\s*\??$/.test(t));
      if (frame.kind === 'question' && !isQ && !/^(do|don'?t|does)\b/.test(t)) return null;          // (“what does simplify far detail do?”: explained)
      // (its whole name said: the settings skill sets it, the state is told by “Current state”)
      // (not when its “off” is only the word “hidden” of its name: “skip objects hidden behind walls”)
      const offByName = frame.onoff === false && !/\b(off|disabl\w*|deactivat\w*|don'?t|do not|stop|no more|never|without)\b/.test(t);
      if (!offByName && yieldsTo(frame, ctx)) return null;
      if (isQ) return { score: 1.85, args: { ids, ask: true }, sure: true, why: 'Whether the switch is on.' };
      const K = ctx.K, now = K.scanControls().find(c => c.id === ids[0]);
      // (“skip hidden objects”: “hidden” is no “off”)
      const on = /\bskip\b/.test(t) && !/\b(don'?t|do not|stop|no more|never|off|disabl\w*|without)\b/.test(t) ? true : ['hide', 'disable'].includes(frame.act) && !/\bhidden\b/.test(t) ? false : wantOn(frame, now ? K.valueOf(now) : null);
      return { score: 1.85, args: { ids, on }, sure: true, why: `${ids.join(', ')} ${on ? 'on' : 'off'}.` };
    },
    async run(args, ctx) {
      ensure3D();
      const K = ctx.K;
      const ids = Array.isArray(args.ids) ? args.ids : typeof args.ids === 'string' && args.ids ? args.ids.split(',').map(s => s.trim()).filter(Boolean) : SAME_PICTURE;
      const on = args.on ?? true;
      if (args.ask) {
        const lines = ids.map(id => K.scanControls(true).find(c => c.id === id)).filter(Boolean).map(c => `“${c.label}” is ${K.valueOf(c) ? 'on' : 'off'} (${K.where(c)}).`);
        return { text: lines.join('\n') || 'I could not find that switch.' };
      }
      const undos = [], changes = [], same = [];
      for (const id of ids) {
        const ctl = K.scanControls(true).find(c => c.id === id);
        if (ctl?.el?.disabled) { same.push(`${ctl.label} is paused (${ctl.el.closest('.field')?.textContent?.includes('meshlets') ? 'meshlets are on' : 'not available now'})`); continue; }
        const r = await setControl(ctx, id, !!on);
        if (r.undo) undos.push(r.undo); if (r.change) changes.push(r.change); if (r.same && r.ctl) same.push(`${r.ctl.label} was already ${on ? 'on' : 'off'}`);
      }
      const note = args.faster ? '\n“Faster while moving” is left as it is: it lowers the resolution while the view moves.' : '';
      return { text: (changes.length ? changes.map(c => `${c.what}: ${c.from} → ${c.to}`).join('\n') : 'Nothing to change.') + (same.length ? '\n' + same.join('; ') + '.' : '') + note, changes, undo: allUndo(undos) };
    },
  },
  {
    id: 'analyze.probe', name: 'FPS probe', cat: 'analysis', anyAct: true,
    summary: 'Measures what slows the 3D view: orbits about 20 s, leaving out shadows, reflections, plants, clouds, meshlets, effects or resolution one at a time, and lists what each costs (“run the fps probe”, “what slows the view down?”).',
    how: 'The console’s “fps probe”; the camera, passes and resolution are put back after it.',
    params: [],
    match(frame) {
      const t = low(frame);
      const probe = /\b(fps|speed|performance|frame ?rate) probe\b|\bprobe (the )?(fps|speed|performance|view)\b/.test(t)
        || /\bwhat (slows|is slowing|makes|making) (the |my |this )?(view|viewport|3d( view)?|scene|it|fps|frame ?rate)( so)? (down|slow|lag\w*|heavy)\b/.test(t)
        || /\bwhat slows (it|the (view|viewport|scene)|me) down\b/.test(t)
        || /\b(find|measure|test) (out )?what (slows|costs|makes)\b/.test(t);
      if (!probe) return null;
      return { score: 1.9, args: {}, sure: true, why: 'The fps probe.' };
    },
    async run() {
      ensure3D();
      if (typeof window.rta3DProbe !== 'function') return notReady('The fps probe');
      const r = await consoleRun('fps probe');
      return { ok: r.ok, text: r.lines.length ? said(r).slice(0, 2400) : 'The fps probe is running: it orbits the view for about 20 s; its table is in the console’s Command tab.' };
    },
  },
  {
    id: 'info.stats', name: 'Scene counts', cat: 'knowledge', anyAct: true,
    summary: 'Counts the scene: objects by type and group, visible and hidden, foliage, decals, the view’s quality and the session trash (“show the scene stats”, “how many objects of each type?”).',
    how: 'The console’s “stats”.',
    params: [],
    match(frame) {
      const t = low(frame);
      if (/\b(meshlet|decal|training|code|program|app|system|git|lines?|render|fps|frame)\b/.test(t)) return null;
      const st = /\b(scene )?(stats|statistics)\b/.test(t) && !/\bstatistics? (of|about) (the )?(image|picture|colou?rs?)\b/.test(t)
        || /\bhow many (objects|things|layers)? ?(are there )?(of each|per|by) (type|kind|group)\b/.test(t)
        || /\bcount (the )?(objects|layers) by (type|kind|group)\b/.test(t);
      if (!st) return null;
      return { score: 1.8, args: {}, sure: true, why: 'The scene’s counts.' };
    },
    async run() {
      if (!api()?.current) return { ok: false, text: 'No scene is open.' };
      const r = await consoleRun('stats');
      return { ok: r.ok, text: said(r) || 'The counts are in the console’s Command tab.' };
    },
  },

  // ---------------------------------------------------------------- decals and objects of a kind
  {
    id: 'decals.do', name: 'Decals', cat: 'objects', anyAct: true,
    summary: 'The 3D decals: show, hide, show only the decals, select them all, bring the camera to them, open the Decal editor, count them (“hide the decals”, “select all decals”, “how many decals are there?”). It does not delete them.',
    how: 'The console’s “decals …” commands. Hide / show have an undo step (the decals’ visibility before); “only the decals” is isolate mode (“stop isolating” ends it).',
    params: [{ name: 'command', type: 'text', label: 'Decals command' }],
    match(frame, ctx) {
      const t = low(frame);
      if (!/\bdecals?\b/.test(t)) return null;
      if (yieldsTo(frame, ctx) || /\b(select|move|rotate|scale) decals? in 3 ?d\b/.test(t)) return null;
      if (frame.kind === 'question' && !/\b(how many|count|stats|statistics|number of)\b/.test(t)) return null;
      if (/\bdecals? (mode|size|density|scale|preset|library|texture|type|amount|count setting)\b|\bdecal mode\b/.test(t) || frame.values?.length || frame.toWords) return null;
      const grp = /\bdecal group (?:called |named )?["“]?([^"”]+?)["”]?$/.exec(t)?.[1]?.trim();
      let cmd, kind;
      if (frame.kind === 'question' || /\b(how many|count|stats|statistics)\b/.test(t)) cmd = 'decals stats', kind = 'stats';
      else if (/\b(editor|edit window|decal window)\b/.test(t) && !/\bbutton\b/.test(t) || ['edit', 'open'].includes(frame.act)) cmd = 'decals editor', kind = 'editor';
      else if (['delete', 'remove', 'clear'].includes(frame.act) || /\b(delete|remove|erase)\b/.test(t)) cmd = null, kind = 'delete';
      else if (frame.act === 'deselect' || /\b(deselect|unselect)\b/.test(t)) cmd = 'decals select none', kind = 'select';
      else if (frame.act === 'select') cmd = 'decals select all', kind = 'select';
      else if (frame.act === 'isolate' || /\bonly (the )?decals\b|\bdecals only\b/.test(t)) cmd = 'decals isolate', kind = 'isolate';
      else if (['frame', 'zoom', 'zoomin', 'focus', 'go', 'look'].includes(frame.act) || /\b(frame|focus|zoom|go to|fly to|look at)\b/.test(t)) cmd = 'decals focus', kind = 'focus';
      else if (['hide', 'disable'].includes(frame.act) || /\b(hide|invisible|hidden)\b/.test(t)) cmd = grp ? `decals hide group ${grp}` : 'decals hide', kind = 'vis';
      else if (['show', 'enable', 'restore', 'unhide'].includes(frame.act) || /\b(show|unhide|visible)\b/.test(t)) cmd = grp ? `decals show group ${grp}` : 'decals show', kind = 'vis';
      else return null;
      return { score: 1.85, args: { command: cmd, kind }, sure: true, why: cmd ? `Decals: ${cmd}.` : 'Deleting decals.' };
    },
    async run(args) {
      if (args.kind === 'delete') return { ok: false, text: 'I do not delete decals myself. In the console, “decals delete all” (or “decals delete group <name>”) deletes them, and Ctrl+Z brings them back; or delete them in the Decal editor (say “open the decal editor”).' };
      ensure3D();
      if (!window.rtaDecalsAPI) return notReady('Decals');
      const snap = args.kind === 'vis' ? window.rtaDecalsAPI.captureVisibility?.() : null;
      const r = await consoleRun(args.command);
      if (!r.ok) return { ok: false, text: said(r) };
      const undo = args.kind === 'vis' && snap ? () => window.rtaDecalsAPI.restoreVisibility?.(snap) : args.kind === 'isolate' ? () => window.rtaExitIsolateMode?.() : null;
      return { text: said(r) || `Ran “${args.command}”.`, undo };
    },
  },
  {
    id: 'objects.kind', name: 'Show / hide objects of a kind', cat: 'objects', anyAct: true,
    summary: 'Hides, shows or shows only the objects of a kind or group: the foliage (trees, palms, bushes), the buildings (main, surrounding), the layout (streets, paving), the assets (street lamps, cars, traffic signs …) — “hide the foliage”, “show only the trees”, “hide the cars”.',
    how: 'The scene editor’s type and group visibility (the console’s “hide type …” / “isolate group …”). Objects found by their own names are left to the object skills. Hide / show have an undo step (the visibility before); “show only …” is isolate mode.',
    params: [{ name: 'type', type: 'text', label: 'Type' }, { name: 'group', type: 'text', label: 'Group' }, { name: 'how', type: 'text', label: 'hide, show or isolate' }],
    match(frame, ctx) {
      const t = low(frame);
      const k = kindIn(t);
      if (!k || frame.kind === 'question') return null;
      let how = frame.act === 'isolate' ? 'isolate' : ['hide'].includes(frame.act) ? 'hide' : ['show', 'unhide', 'restore'].includes(frame.act) ? 'show' : null;
      // (“turn off the trees”: hide; the street lamps' light is the lamps' own skill)
      if (!how && ['enable', 'disable'].includes(frame.act) && /\b(foliage|vegetation|greenery|plants|trees|palms|bushes|shrubs|hedges|cars|vehicles|signs)\b/.test(t)) how = frame.act === 'enable' ? 'show' : 'hide';
      if (!how) return null;
      if (frame.target?.except || /\b(except|but not|apart from|other than)\b/.test(t)) return null;
      const r = ctx.targets(frame), plants = k.type === 'foliage' || ['trees', 'palm', 'bushes'].includes(k.group);
      // (objects found by their own names are the object skills'; the foliage's plant fields are no layers, so its kind words stay here)
      if (r.ask || r.ids?.length && (!plants || r.how === 'name' || r.how === 'alias')) return null;
      return { score: 1.75, args: { type: k.type || null, group: k.group || null, label: k.label, how }, sure: true, why: `${how} ${k.label} (${k.type ? 'type ' + k.type : 'group ' + k.group}).` };
    },
    async run(args) {
      const a = api();
      if (!a?.current) return { ok: false, text: 'No scene is open.' };
      const m = args.type ? a.matchLayersByType?.(args.type) : a.matchLayersByGroup?.(args.group);
      const n = (m?.layerIds?.length || 0) + (m?.foliageIds?.length || 0);
      if (!n && !(args.type === 'foliage' && args.how !== 'isolate')) return { ok: false, text: `There are no ${args.label.replace(/^the /, '')} in this scene.` };
      if (args.how === 'isolate') {
        const r = await consoleRun(args.type ? `isolate type ${args.type}` : `isolate group ${args.group}`);
        if (!r.ok) return { ok: false, text: said(r) };
        return { text: `Only ${args.label} ${n === 1 ? 'is' : 'are'} shown now (${plural(n, 'object')}). Say “stop isolating” to see everything again.`, undo: () => window.rtaExitIsolateMode?.() };
      }
      const vis = args.how === 'show', snap = visSnap();
      const done = args.type ? await a.setTypeVisibility(args.type, vis) : await a.setGroupVisibility(args.group, vis);
      window.rta3DView?.invalidate?.();
      const plantsToo = args.type === 'foliage';          // (all plant fields are switched with the foliage type, also those of no listed object)
      const text = done ? `${vis ? 'Showing' : 'Hid'} ${args.label} (${plural(done, 'object')}).` : !n ? `This scene has no foliage objects${vis ? '' : ' (any other plants of the view are hidden too)'}.` : `${args.label[0].toUpperCase() + args.label.slice(1)} ${vis ? 'are already shown' : 'are already hidden'}.`;
      return { text, changes: done ? [{ what: args.label, from: vis ? 'hidden' : 'visible', to: vis ? 'visible' : 'hidden' }] : [], undo: done || plantsToo ? () => visBack(snap, plantsToo || ['trees', 'palm', 'bushes'].includes(args.group)) : null };
    },
  },

  // ---------------------------------------------------------------- light and pictures
  {
    id: 'light.bake', name: 'Bake the light', cat: 'light', anyAct: true,
    summary: 'Bakes the light (Bake light: the path tracer’s soft shadows and bounced light kept for the live view), or bakes it for the web export (“bake the light”, “bake the lighting for the export”).',
    how: 'Presses Bake light (3D tab › Light) or the web export’s Bake now. The baked light can be turned off with the Baked light switch.',
    params: [{ name: 'forExport', type: 'bool', label: 'For the web export' }],
    match(frame, ctx) {
      const t = low(frame);
      if (!/\b(bake|bakes|baking|lightmaps?)\b/.test(t)) return null;
      if (frame.kind === 'question' && !polite(t) || senseOf(frame, ctx).sense === 'node') return null;
      if (frame.toWords || frame.values?.length || yieldsTo(frame, ctx)) return null;
      if (/\bbaked light\b/.test(t) && (frame.onoff != null || /\b(show|hide|use|enable|disable|switch|turn)\b/.test(t))) return null;
      const forExport = /\b(export|web|html)\b/.test(t);
      return { score: 1.9, args: { forExport }, sure: true, why: forExport ? 'Bake now (web export).' : 'Bake light.' };
    },
    async run(args) {
      ensure3D();
      const b = document.getElementById(args.forExport ? 'btnBakeNow' : 'btnBake');
      if (!b) return { ok: false, text: 'I could not find the bake button.' };
      if (b.disabled) return { ok: false, text: 'Bake light is not ready: load the scene in the 3D tab first (it waits for the scene to be built).' };
      b.click();
      return { text: `Pressed ${args.forExport ? 'Bake now (web export)' : 'Bake light'}: the light is traced and kept for the live view; the progress is in the 3D view. The Baked light switch turns it off again.` };
    },
  },
  {
    id: 'render.photo', name: 'Path-traced photo', cat: 'render', anyAct: true,
    summary: 'Opens the program’s own path-traced render (Render Photo, or Render 4K) in its render window, with the Render panel’s camera, size and samples (“path trace it”, “render it with the path tracer in 4k”).',
    how: 'Presses Render Photo (or Render 4K) in 3D tab › Render. The pictures the agent makes itself (passes, looks) are “render it”.',
    params: [{ name: 'fourK', type: 'bool', label: '4K' }],
    match(frame) {
      const t = low(frame);
      if (!/\b(path[- ]?trac\w*|ray[- ]?trac\w*|render (photo|studio) window|photo render window|render window)\b/.test(t)) return null;
      if (frame.kind === 'question' && !/\b(can|could) you\b/.test(t)) return null;
      return { score: 1.9, args: { fourK: /\b(4 ?k|uhd|3840)\b/.test(t) }, sure: true, why: 'The path tracer.' };
    },
    async run(args) {
      ensure3D();
      const b = document.getElementById(args.fourK ? 'btnStill4k' : 'btnPhoto');
      if (!b) return { ok: false, text: 'I could not find the render button.' };
      if (b.disabled) return { ok: false, text: 'Render Photo is not ready: load the scene in the 3D tab first.' };
      b.click();
      return { text: `Pressed ${args.fourK ? 'Render 4K' : 'Render Photo'}: its window path traces the view with the Render panel’s settings and shows the picture there.` };
    },
  },

  // ---------------------------------------------------------------- windows
  {
    id: 'interior.open', name: 'Interior window', cat: 'objects', anyAct: true,
    summary: 'Opens the Interior window, at the tab asked: Objects, Lights, Doors, Movables, Seats or Keys (“set up the interior”, “open the interior doors tab”).',
    how: 'The Interior… button of Scene layers (openInteriorEditor). A scene must be open.',
    params: [{ name: 'tab', type: 'text', label: 'Tab' }],
    match(frame) {
      const t = low(frame);
      if (!/\binteriors?\b/.test(t) || frame.kind === 'question') return null;
      if (/\b(walk|walking|play)\b/.test(t)) return null;
      if ((frame.onoff != null || ['enable', 'disable', 'turn', 'switch'].includes(frame.act)) && !/\b(window|editor|tab|panel)\b/.test(t)) return null;
      if (/\b(an? )?interior (object|objects|type|layer|layers|kind)\b/.test(t) && /\b(make|set|turn|change|mark|add)\b/.test(t)) return null;
      if (!/\b(open|show|set ?up|setup|edit|configure|go|window|editor|tab|panel|settings?|lights?|doors?|movables?|seats?|keys?)\b/.test(t)) return null;
      const tab = /\b(lights?|lamps?|switch(es)?)\b/.test(t) ? 'lights' : /\b(doors?|cupboards?|drawers?|hinges?)\b/.test(t) ? 'doors' : /\b(movables?|movable objects|things? to (move|carry|pick up))\b/.test(t) ? 'movables'
        : /\b(seats?|sofas?|chairs?|beds?|sit(ting)?)\b/.test(t) ? 'seats' : /\b(keys?|controls)\b/.test(t) ? 'keys' : /\bobjects\b/.test(t) ? 'objects' : null;
      return { score: 1.85, args: { tab }, sure: true, why: `The Interior window${tab ? ', ' + tab : ''}.` };
    },
    async run(args) {
      if (!api()?.current) return { ok: false, text: 'Open a scene first: the Interior window works on the open scene.' };
      try {
        const m = await import('../../interior-editor.js');
        m.openInteriorEditor(args.tab ? { tab: args.tab } : {});
      } catch (e) { return { ok: false, text: 'The Interior window could not open: ' + (e.message || e) }; }
      return { text: `Opened the Interior window${args.tab ? ` at ${args.tab[0].toUpperCase() + args.tab.slice(1)}` : ''}. Choose the objects in the 3D view, then add them to a group there.` };
    },
  },
  {
    id: 'walk.place', name: 'Place the walk start', cat: 'camera', anyAct: true,
    summary: 'Puts the walk simulation’s start point where the middle of the 3D view looks (on the ground or a floor), facing the way the view looks (“put the walk start here”, “add a walk simulation here”).',
    how: 'The right-click menu’s “Add walk simulation here” at the middle of the view; it is saved with the scene and has an undo step.',
    params: [],
    match(frame) {
      const t = low(frame);
      const start = /\b(walk(ing)?( simulation)? (start|starting point|start point|spawn( point)?|figure)|start(ing)? point|spawn point|player start)\b/.test(t)
        || /\b(add|put|place|make|create|set)\b.*\bwalk(ing)? simulation\b/.test(t) && /\b(here|there|this place|this spot|middle|centre|center|where)\b/.test(t);
      if (!start || frame.kind === 'question') return null;
      if (!/\b(put|place|add|move|set|make|create|drop|bring)\b/.test(t) && !['place', 'move', 'add', 'set'].includes(frame.act)) return null;
      if (/\b(play|start the walk|walk around|stop)\b/.test(t) && !/\b(start ?point|starting point|walk start)\b/.test(t)) return null;
      return { score: 1.85, args: {}, sure: true, why: 'The walk start at the middle of the view.' };
    },
    async run() {
      ensure3D();
      const ws = window.rta3DWalkSim, el = window.rta3DView?.renderer?.domElement;
      if (!ws?.placeAt || !el) return notReady('The walk simulation');
      if (ws.on) return { ok: false, text: 'The walk simulation is playing: stop it first (Esc).' };
      // (asked from the Agent tab the view is hidden and has no middle: it is shown for the moment of placing)
      let r = el.getBoundingClientRect(), back = null;
      if (!(r.width > 0 && r.height > 0)) {
        const here = document.querySelector('.tabs .tab[aria-selected="true"], .tabs .tab.active');
        document.querySelector('.tabs .tab[data-tab="view3d"]')?.click();
        await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
        r = el.getBoundingClientRect();
        if (here && here.dataset.tab !== 'view3d') back = () => here.click();
      }
      if (!(r.width > 0 && r.height > 0)) { back?.(); return notReady('The 3D view'); }
      const placed = ws.placeAt(r.left + r.width / 2, r.top + r.height / 2);
      back?.();
      if (!placed) return { ok: false, text: 'The middle of the view does not look at the ground or a floor: turn the view there and ask again (or right-click the place › Add walk simulation here).' };
      const undo = takeUndo('walk-start'), p = ws.start_point;
      if (!p?.position?.every(Number.isFinite)) { await undo?.(); return { ok: false, text: 'I could not work out the place in the middle of the view.' }; }
      return { text: `The walk start is at (${p.position.map(v => fmt(v, 1)).join(', ')}), facing ${fmt(p.yaw_deg, 0)}°. Say “play the walk simulation” to walk from there.`, undo, changes: [{ what: 'Walk start', from: 'before', to: `(${p.position.map(v => fmt(v, 1)).join(', ')})` }] };
    },
  },
  {
    id: 'app.shortcuts', name: 'Keyboard shortcuts', cat: 'program', anyAct: true,
    summary: 'Opens the Shortcuts window, switches the keys to a preset (Default, Blender, 3ds Max or one of yours), or says which key does something (“use the Blender shortcuts”, “what is the shortcut for frame?”).',
    how: 'rtaShortcuts: open(), applyPreset(name) (undo puts the preset before back), and the bindings of the action found by its name.',
    params: [{ name: 'preset', type: 'text', label: 'Preset' }],
    match(frame, ctx) {
      const t = low(frame);
      const keyQ = frame.kind === 'question' && /\b(which|what) (key|keys|shortcut|hotkey)\b|\b(key|shortcut|hotkey) (for|to)\b/.test(t);
      if (!SC_RX.test(t) && !keyQ) return null;
      const preset = presetIn(t);
      if (keyQ || (frame.kind === 'question' && !preset)) {
        const words = (frame.words || []).filter(w => !/^(shortcut|shortcuts|key|keys|hotkey|hotkeys|which|what|is|the|for|to|does|do|press|keyboard)$/.test(w));
        const best = ctx.K.commandsFor(words).find(x => x.kind === 'action');
        if (best) return { score: 1.85, args: { action: best.item.id, label: best.item.label }, sure: true, why: `The key of “${best.item.label}”.` };
        if (keyQ) return { score: 1.5, args: { open: true }, why: 'The Shortcuts window.' };
      }
      if (preset && /\b(use|apply|switch|change|set|make|load|reset|turn|go|like|want|preset|style|layout)\b/.test(t)) return { score: 1.9, args: { preset }, sure: true, why: `Shortcuts preset “${preset}”.` };
      if (/\b(open|show|see|list|edit|change|customi[sz]e|window|all)\b/.test(t) || ['open', 'show', 'show_me', 'list'].includes(frame.act)) return { score: 1.85, args: { open: true }, sure: true, why: 'The Shortcuts window.' };
      return null;
    },
    async run(args) {
      const S = window.rtaShortcuts;
      if (!S) return { ok: false, text: 'The shortcuts are not ready yet.' };
      if (args.action) {
        const key = S.getBindings?.()[args.action];
        return { text: key ? `“${args.label}” is ${keyText(key)} (preset ${S.getActivePreset?.() || 'Default'}).` : `“${args.label}” has no key now. Open the Shortcuts window (F1) to give it one.` };
      }
      if (args.preset) {
        const was = S.getActivePreset?.();
        if (was === args.preset) return { text: `The shortcuts already use ${args.preset}.` };
        if (!S.applyPreset(args.preset)) return { ok: false, text: `There is no shortcuts preset “${args.preset}”. Presets: ${(S.listPresets?.() || []).join(', ')}.` };
        const b = S.getBindings?.() || {};
        const some = ['tool.move', 'tool.rotate', 'tool.scale', 'view.frame'].filter(id => b[id]).map(id => `${id.split('.')[1]} ${keyText(b[id])}`).join(', ');
        return { text: `The shortcuts now use ${args.preset}${some ? ` (${some})` : ''}.`, changes: [{ what: 'Shortcuts preset', from: was || 'Default', to: args.preset }], undo: was ? () => S.applyPreset(was) : null };
      }
      S.open();
      return { text: 'Opened the Shortcuts window (F1): every action with its key; click a key to change it, and choose a preset at the top.' };
    },
  },
  {
    id: 'app.about', name: 'About, manual and update', cat: 'program', anyAct: true,
    summary: 'Opens the About window at the User manual, System (the program’s size, languages, packages) or Update tab (“open the user manual”, “show the system info”, “check for updates”). It never starts an update itself.',
    how: 'rtaAbout.open(tab). The Update tab has its own button, which closes the program, gets the new version and starts it again — that is yours to press.',
    params: [{ name: 'tab', type: 'text', label: 'manual, stats or update' }],
    match(frame) {
      const t = low(frame);
      let tab = null;
      if (frame.toWords) return null;
      if (frame.toWords || /\bto manual\b|\bmanual(ly)? (mode|exposure|focus|clip|setting|white|camera)\b/.test(t)) tab = null;
      else if (/\b(user manual|the manual|manual|help (pages?|book|docs?|guide)|documentation|user guide)\b/.test(t) && /\b(open|show|read|see|go|give|want|need|where|bring|display|look)\b|^(the )?(user )?manual$/.test(t)) tab = 'manual';
      else if (/\b(check|look|search) (for )?(an? |any |the )?(new )?updates?\b|\bany (new )?updates?\b|\bis there an? (new(er)? )?(update|version)\b|\bupdate (the )?(program|app|application|software|tool|road texture agent)\b|\b(latest|new(er)?) version\b|\bupdates? (tab|window|page)\b|\bupgrade (the )?(program|app)\b/.test(t)) tab = 'update';
      else if (/\bsystem (info|information|tab|stats|statistics|details)\b|\bprogram (info|information|stats|statistics|size|details)\b|\babout (window|tab|page|box|dialog|screen)\b|^(open |show )?(the )?about\b|\babout (the|this) (program|app|application)\b|\bwhat version\b|\bwhich version\b/.test(t)) tab = 'stats';
      if (!tab) return null;
      if (tab === 'manual' && frame.kind === 'question' && !/\b(where|open|show)\b/.test(t)) return null;
      if (tab === 'stats' && /^(tell me |talk )?about\b/.test(t) && !/^(open |show )?(the )?about( window| tab| page| box| dialog| screen)?$/.test(t.trim())) return null;
      if (/\bwhat version\b|\bwhich version\b/.test(t)) return { score: 1.8, args: { tab: 'stats', version: true }, sure: true, why: 'The program’s version.' };
      return { score: tab === 'update' ? 1.95 : 1.85, args: { tab }, sure: true, why: `About › ${tab}.` };
    },
    async run(args) {
      const A = window.rtaAbout;
      if (args.version) { const v = document.getElementById('uiVersion')?.textContent?.trim(); if (v) return { text: `This is ${v}. (About › System has more.)` }; }
      if (!A?.open) return { ok: false, text: 'The About window is not ready yet.' };
      A.open(args.tab);
      const name = { manual: 'User manual', stats: 'System', update: 'Update' }[args.tab] || args.tab;
      return { text: args.tab === 'update' ? 'Opened About › Update. It shows whether a new version is there; press its Update button when you want it (the program closes, updates and starts again). I never start it myself.' : `Opened About › ${name}.` };
    },
  },
  {
    id: 'app.search', name: 'Smart search', cat: 'program', anyAct: true,
    summary: 'Opens Smart search (Ctrl+K), with the words to look for typed in (“open smart search”, “search the program for shadows”).',
    how: 'rtaSmartSearch.open(), the words put in its box; the first results are listed here too.',
    params: [{ name: 'q', type: 'text', label: 'Words' }],
    match(frame) {
      const t = low(frame);
      const box = /\bsmart search\b|\bsearch (bar|box|window|palette)\b|\bcommand palette\b|\bctrl ?\+? ?k\b/.test(t);
      const m = /\b(?:search|look|find)(?: in| through)? (?:the |this )?(?:program|app|application|interface|ui|menus|settings|everything|whole program)(?: for)? (.+)$/.exec(t) || (box ? /\b(?:for|with) ["“]?(.+?)["”]?$/.exec(t) : null);
      if (!box && !m) return null;
      if (frame.kind === 'question') return null;
      return { score: 1.85, args: { q: m ? m[1].replace(/^(the|a|an) /, '').trim() : '' }, sure: true, why: 'Smart search.' };
    },
    async run(args) {
      const S = window.rtaSmartSearch;
      if (!S?.open) return { ok: false, text: 'Smart search is not ready yet.' };
      S.open();
      if (args.q) {
        const inp = document.activeElement;
        if (inp && inp.tagName === 'INPUT') { inp.value = args.q; inp.dispatchEvent(new Event('input', { bubbles: true })); }
        const res = (S.search?.(args.q) || []).slice(0, 5);
        return { text: `Opened Smart search for “${args.q}”.${res.length ? '\n' + res.map(r => `• ${r.label}${r.where ? ' — ' + r.where : ''}`).join('\n') : ' Nothing found for those words.'}` };
      }
      return { text: 'Opened Smart search (Ctrl+K): type what you look for.' };
    },
  },
  {
    id: 'app.cleanup', name: 'Clean up disk space', cat: 'program', anyAct: true,
    summary: 'Frees the disk space the workspace no longer needs (old scene versions, leftovers of imports, unfinished uploads, the session trash) — after asking, because deleted objects cannot be brought back afterwards.',
    how: 'Presses the top bar’s Clean up after you say yes.',
    params: [{ name: 'confirm', type: 'text', label: 'yes / no' }],
    match(frame) {
      const t = low(frame);
      if (!/\bclean ?up (tool|window|button|disk|space|the disk|the workspace)\b|\bcleanup\b|\bfree (up )?(some |the )?(disk )?space\b|\bdisk space\b|\b(empty|purge|clear) (the )?(session )?trash\b|\b(open|run|press|use|start) (the )?clean ?up\b|^clean ?up$/.test(t)) return null;
      if (frame.kind === 'question' && !/\b(can|could) you\b/.test(t)) return null;
      return { score: 1.95, args: {}, sure: true, why: 'Clean up (asked first).' };
    },
    async run(args) {
      if (args.confirm === 'no') return { text: 'Left as it is: nothing was cleaned up.' };
      if (args.confirm !== 'yes') return { text: 'Clean up removes, at once: old versions of imported scenes, leftovers of finished imports, unfinished uploads, objects of removed scenes and the session trash (deleted objects can then no longer be brought back). Saved scenes and your library stay.', ask: { question: 'Clean up now?', options: [{ label: 'Yes, clean up now', value: 'yes' }, { label: 'No', value: 'no' }], slot: 'confirm' } };
      const b = document.getElementById('cleanupBtn');
      if (!b) return { ok: false, text: 'I could not find Clean up.' };
      if (b.disabled) return { ok: false, text: 'A cleanup is already running.' };
      b.click();
      return { text: 'Pressed Clean up: the card under it in the top bar shows what was freed.' };
    },
  },
  {
    id: 'scene.layers', name: 'Scene layers window', cat: 'objects', anyAct: true,
    summary: 'Opens, closes, searches, filters, expands, or collapses the Scene layers window (“open scene layers”, “close the layers window”, “search scene layers for house”, “collapse scene layers”, “expand all layers”).',
    how: 'Uses the Scene layers window (#openSceneLayers / #sceneLayerWindow).',
    params: [{ name: 'action', type: 'choice', options: ['open', 'close', 'search', 'filter', 'collapse', 'expand', 'visible_only'], def: 'open', label: 'Action' }, { name: 'query', type: 'text', label: 'Search or type' }],
    match(frame, ctx) {
      const t = low(frame);
      if (/\b(decal|parallax|exit isolate|stop isolating)\b/.test(t)) return null;
      if (yieldsTo(frame, ctx)) return null;
      const named = /\b(scene\s+layers?|layers?\s+window|layer\s+explorer|layers?\s+list|layers?\s+panel)\b/.test(t) || /\b(expand|collapse)\s+(?:all\s+)?layers?\b/.test(t);
      const layerAct = /\blayers?\b/.test(t) && ['open', 'close', 'show', 'hide', 'search', 'find', 'filter', 'collapse', 'expand'].includes(frame.act) && !frame.target?.words?.some(w => !['layer', 'layers', 'scene', 'window', 'panel'].includes(w));
      if (!named && !layerAct) return null;
      let action = 'open', query = '';
      if (/\b(close|hide|shut|dismiss)\b/.test(t) || ['close', 'hide'].includes(frame.act)) action = 'close';
      else if (/\bcollapse\b/.test(t)) action = 'collapse';
      else if (/\bexpand\b/.test(t)) action = 'expand';
      else if (/\bvisible only|hide hidden\b/.test(t)) action = 'visible_only';
      else if (/\b(search|find|filter|lookup|look for)\b/.test(t) || ['search', 'find'].includes(frame.act)) {
        const mQ = t.match(/\b(?:for|matching|called|named|filter(?:ed)?\s+(?:by|to))\s+["']?([a-z0-9 _-]+?)["']?$/i);
        const roleHit = /\b(buildings?|layout|streets?|foliage|plants?|assets?|interior)\b/.exec(t)?.[1] || '';
        if (roleHit && /\b(filter|only|type|show)\b/.test(t) && !mQ) { action = 'filter'; query = roleHit; }
        else {
          action = 'search';
          query = mQ ? mQ[1].trim() : (frame.words || []).filter(w => !['search', 'find', 'filter', 'open', 'show', 'scene', 'layer', 'window', 'panel', 'explorer', 'list'].includes(w)).join(' ');
        }
      }
      return { score: named ? 1.88 : 1.72, args: { action, query }, sure: named, why: `Scene layers (${action}${query ? ': ' + query : ''}).` };
    },
    async run(args) {
      ensure3D();
      const win = () => document.getElementById('sceneLayerWindow');
      const openBtn = () => document.getElementById('openSceneLayers');
      if (args.action === 'close') {
        const w = win();
        if (!w || w.hidden) return { text: 'Scene layers window is already closed.' };
        w.querySelector('[data-close]')?.click();
        return { text: 'Closed the Scene layers window.', undo: () => openBtn()?.click() };
      }
      const w0 = win(), wasHidden = !w0 || w0.hidden;
      if (wasHidden) {
        if (!openBtn()) return notReady('Scene layers');
        openBtn().click();
      }
      const w = win();
      if (!w) return notReady('Scene layers');
      if (args.action === 'collapse') { w.querySelector('[data-collapse-all]')?.click(); return { text: 'Collapsed all groups in Scene layers.' }; }
      if (args.action === 'expand') { w.querySelector('[data-expand-all]')?.click(); return { text: 'Expanded all groups in Scene layers.' }; }
      if (args.action === 'visible_only') {
        const btn = w.querySelector('[data-vis-toggle]');
        if (btn && !btn.hidden) { btn.click(); return { text: `Scene layers: ${btn.classList.contains('active') ? 'showing visible only' : 'showing all objects'}.` }; }
        return { text: 'All objects are visible right now (Scene layers open).' };
      }
      if (args.action === 'filter') {
        const sel = w.querySelector('[data-role]');
        const map = { building: 'building', buildings: 'building', layout: 'layout', street: 'layout', streets: 'layout', foliage: 'foliage', plant: 'foliage', plants: 'foliage', asset: 'asset', assets: 'asset', interior: 'interior' };
        const val = map[String(args.query || '').toLowerCase()] || '';
        if (sel) { const prev = sel.value; sel.value = val; sel.dispatchEvent(new Event('change', { bubbles: true })); return { text: `Filtered Scene layers by ${val || 'all types'}.`, undo: () => { sel.value = prev; sel.dispatchEvent(new Event('change', { bubbles: true })); } }; }
      }
      if (args.action === 'search') {
        const inp = w.querySelector('[data-search]');
        if (inp) {
          const prev = inp.value; inp.value = args.query || ''; inp.dispatchEvent(new Event('input', { bubbles: true }));
          return { text: `Filtered Scene layers for “${args.query}”.`, undo: () => { inp.value = prev; inp.dispatchEvent(new Event('input', { bubbles: true })); } };
        }
      }
      return { text: 'Opened the Scene layers window.', undo: wasHidden ? () => { w.querySelector('[data-close]')?.click(); } : undefined };
    },
  },
  {
    id: 'view.saved', name: 'Saved views', cat: 'camera', anyAct: true,
    summary: 'Saves the current camera view, flies to a saved view, lists saved views, or deletes one (“save this view”, “save view as Hero”, “go to saved view 1”, “list saved views”, “delete saved view Hero”).',
    how: 'Uses the 3D tab’s Views panel (#shotsPanel).',
    params: [{ name: 'action', type: 'choice', options: ['save', 'go', 'list', 'delete'], def: 'list', label: 'Action' }, { name: 'query', type: 'text', label: 'View name or #' }],
    match(frame, ctx) {
      const t = low(frame);
      const raw = String(ctx?.parsed?.text || t);
      const rawLow = raw.toLowerCase();
      if (yieldsTo(frame, ctx)) return null;
      const isStdSide = /\b(top|bottom|left|right|front|back|side|ortho(?:graphic)?|perspective|isometric|bird'?s? eye|plan)\s+view\b/.test(t);
      const savedNamed = /\b(saved?\s+(?:this\s+|the\s+|current\s+|camera\s+|my\s+)?views?|fly[- ]?through\s+views?|bookmark(?:ed)?\s+views?|views?\s+list|this\s+view)\b/.test(rawLow) || /\bsave\s+(?:the\s+)?(?:camera\s+)?view\b/.test(rawLow);
      const rows = [...document.querySelectorAll('#shotsPanel .sh-row input')].map(i => i.value.trim()).filter(Boolean);
      const hitShot = rows.find(r => r.length >= 2 && new RegExp(`\\b${r.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(rawLow));
      const goViewNum = /\b(go to|jump to|fly to|switch to|open|load|delete|remove)\s+(?:saved\s+)?view\s*(?:#?\d+|"[^"]+"|'[^']+'|[a-z0-9_-]+)\b/i.test(rawLow);
      if (!savedNamed && !hitShot && !goViewNum) return null;
      if (isStdSide && !savedNamed) return null;
      let action = 'list', query = frame.quote || frame.name || '';
      if (['create', 'add', 'save', 'store'].includes(frame.act) || /\b(save|bookmark|remember|store|add)\b/.test(rawLow)) {
        action = 'save';
        const mN = raw.match(/\b(?:as|called|named)\s+["']?([a-z0-9 _-]+?)["']?$/i);
        if (mN) query = mN[1].trim();
      } else if (['delete', 'remove', 'clear'].includes(frame.act) || /\b(delete|remove|clear)\b/.test(rawLow)) {
        action = 'delete';
        if (!query) query = hitShot || frame.values?.[0]?.raw || (raw.match(/\bview\s*(?:#?(\d+)|([a-z0-9_-]+))$/i)?.[1] || raw.match(/\bview\s+([a-z0-9_-]+)$/i)?.[1] || '');
      } else if (frame.kind === 'question' || ['list', 'count', 'tell'].includes(frame.act) || /\b(list|what|which|how many|show)\b/.test(rawLow) && !hitShot && !goViewNum) {
        action = 'list';
      } else {
        action = 'go';
        if (!query) query = hitShot || (raw.match(/\bview\s*#?(\d+)\b/i)?.[1]) || frame.values?.[0]?.raw || (raw.match(/\bview\s+([a-z0-9 _-]+)$/i)?.[1] || '');
      }
      return { score: savedNamed || goViewNum ? 1.88 : 1.75, args: { action, query: String(query || '').trim() }, sure: true, why: `Saved views (${action}${query ? ': ' + query : ''}).` };
    },
    async run(args) {
      ensure3D();
      const panel = document.getElementById('shotsPanel');
      if (!panel) return notReady('Saved views');
      const rows = () => [...panel.querySelectorAll('.sh-row')].map((el, i) => ({
        index: i + 1,
        el,
        input: el.querySelector('input'),
        name: el.querySelector('input')?.value?.trim() || `View ${i + 1}`,
        go: el.querySelector('.sh-go'),
        del: el.querySelector('button[title*="Delete"]'),
      }));
      const findRow = q => {
        const list = rows();
        if (!list.length) return null;
        if (/^#?\d+$/.test(q)) { const idx = parseInt(q.replace('#', ''), 10) - 1; return list[idx] || null; }
        const ql = q.toLowerCase();
        return list.find(r => r.name.toLowerCase() === ql) || list.find(r => r.name.toLowerCase().includes(ql)) || list[0];
      };
      if (args.action === 'list') {
        const list = rows();
        if (!list.length) return { text: 'There are no saved views yet. Say “save this view” to save one.', answer: true };
        return { text: `${plural(list.length, 'saved view')}: ${list.map(r => `${r.index}. ${r.name}`).join(', ')}.`, answer: true };
      }
      if (args.action === 'save') {
        const btn = document.getElementById('btnShotAdd');
        if (!btn) return { ok: false, text: 'Save this view button is not available.' };
        btn.click();
        const added = rows().at(-1);
        if (added && args.query) {
          added.input.value = args.query.slice(0, 60);
          added.input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const savedName = rows().at(-1)?.name || 'View';
        return {
          text: `Saved current camera view as “${savedName}”.`,
          changes: [{ what: 'Saved views', from: `${rows().length - 1} views`, to: `${rows().length} views (${savedName})` }],
          undo: () => rows().at(-1)?.del?.click(),
        };
      }
      if (args.action === 'delete') {
        const list = rows();
        if (!list.length) return { ok: false, text: 'There are no saved views to delete.' };
        if (/^\s*(all|everything)\s*$/i.test(args.query) || !args.query && list.length === 1) {
          const n = list.length;
          while (rows().length) rows()[0].del?.click();
          return { text: `Deleted ${plural(n, 'saved view')}.` };
        }
        const hit = findRow(args.query);
        if (!hit) return { ok: false, text: `I could not find saved view “${args.query}”.` };
        hit.del?.click();
        return { text: `Deleted saved view “${hit.name}”.` };
      }
      // go
      const hit = findRow(args.query);
      if (!hit) return { ok: false, text: 'There are no saved views yet. Save one first.' };
      const c = window.view3dControl?.camera?.(), pBefore = c?.position?.toArray?.(), tBefore = window.rta3DView?.controls?.target?.toArray?.();
      hit.go?.click();
      return {
        text: `Flying to saved view “${hit.name}”.`,
        undo: pBefore && tBefore ? () => window.view3dControl?.view?.(pBefore, tBefore) : undefined,
      };
    },
  },
  {
    id: 'plants.do', name: 'Plants & foliage scatter', cat: 'objects', anyAct: true,
    summary: 'Lists or counts planted foliage and imported plant models, removes or clears foliage layers (with undo), or opens/runs plant placement and Scatter on material islands (“list plants”, “how many plants are there?”, “remove all plants”, “scatter plants”, “place plants on the scene”).',
    how: 'Reads scene foliage from Scene layers / /api/imported-scenes/{id}/plants and uses the Generate tab’s plant placement and material-island scatter tools.',
    params: [{ name: 'action', type: 'choice', options: ['list', 'remove', 'place'], def: 'list', label: 'Action' }, { name: 'query', type: 'text', label: 'Plant name or slot' }],
    match(frame, ctx) {
      const t = low(frame);
      if (!/\b(plants?|foliage|trees?|palms?|bushes?|shrubs?|vegetation|scatter)\b/.test(t)) return null;
      if (yieldsTo(frame, ctx)) return null;
      // plain visibility (“hide the foliage”, “show only the trees”) stays with objects.kind
      if (/\b(show|hide|only|isolate|unhide)\b/.test(t) && !/\b(scatter|place|add|create|remove|delete|clear|list|how many|count)\b/.test(t)) return null;
      // “what is X?” stays with help.explain unless asking what/which plants exist or how many
      let action = null;
      if (/\b(remove|delete|clear)\b/.test(t) || ['delete', 'remove', 'clear'].includes(frame.act)) action = 'remove';
      else if (/\b(scatter|place|plant|add|create|populate|open scatter)\b/.test(t) || ['add', 'create', 'place'].includes(frame.act)) action = 'place';
      else if (frame.kind === 'question' && /\b(list|what|which|how many|count)\b/.test(t) || ['list', 'count'].includes(frame.act)) action = 'list';
      if (!action) return null;
      const query = frame.quote || (frame.target?.words || []).filter(w => !['plant', 'plants', 'foliage', 'tree', 'trees', 'all', 'scene'].includes(w)).join(' ');
      return { score: 1.82, args: { action, query }, sure: true, why: `Plants (${action}).` };
    },
    async run(args) {
      const a = api();
      const fol = a?.current?.foliage || [];
      if (args.action === 'list') {
        let imported = [];
        if (a?.current?.id) {
          try { const r = await fetch(`/api/imported-scenes/${a.current.id}/plants`); if (r.ok) imported = (await r.json()).objects || []; } catch {}
        }
        const totalCopies = fol.reduce((s, g) => s + (g.count || 0), 0);
        if (!fol.length && !imported.length) return { text: 'There are no planted foliage groups or imported plant models in this scene yet.', answer: true };
        const parts = [];
        if (fol.length) parts.push(`${plural(fol.length, 'foliage group')} (${totalCopies.toLocaleString()} copies): ${fol.map(g => `${g.name} (${g.count || 0})`).join(', ')}`);
        if (imported.length) parts.push(`${plural(imported.length, 'imported plant model')}: ${imported.map(o => o.name).join(', ')}`);
        return { text: parts.join('. ') + '.', answer: true };
      }
      if (args.action === 'remove') {
        if (!a?.current) return notReady('The open scene');
        const q = String(args.query || '').toLowerCase();
        const hits = q ? fol.filter(g => String(g.name || '').toLowerCase().includes(q)) : fol;
        if (!hits.length) return { ok: false, text: fol.length ? `No foliage matches “${args.query}”.` : 'There are no foliage groups in this scene to remove.' };
        if (!a.batchDelete) return { ok: false, text: 'Foliage removal is not available right now.' };
        await a.batchDelete([], hits.map(g => g.id), q ? `plants matching “${q}”` : 'all plants');
        return {
          text: `Removed ${plural(hits.length, 'foliage group')} (${hits.map(g => g.name).join(', ')}). Moved to session trash.`,
          undo: () => a.restoreLastDeleted?.(),
        };
      }
      // place / scatter
      document.querySelector('.tabs .tab[data-tab="gen"]')?.click();
      const scatterBtn = document.querySelector('#pane-generate [data-scatter]');
      const findBtn = document.querySelector('#pane-generate [data-find]');
      const plantSel = document.querySelector('#pane-generate [data-plant]');
      const hasPlant = plantSel && [...plantSel.options].some(o => o.value);
      if (!hasPlant) {
        return { text: 'No plant models are imported yet — import a plant under Foliage / Objects first, then use Scatter on material islands in the Generate tab (I opened Generate for you).' };
      }
      if (scatterBtn && !scatterBtn.disabled) {
        scatterBtn.click();
        return { text: 'Scattered the selected plant on the chosen material islands in the Generate tab.' };
      }
      if (findBtn && !findBtn.disabled) {
        findBtn.click();
        return { text: 'Opened Generate › Scatter on material islands and searched islands for the active material slot. Pick islands on the map, then scatter.' };
      }
      return { text: 'Opened the Generate tab where you can Place objects/plants or use Scatter on material islands.' };
    },
  },
];
