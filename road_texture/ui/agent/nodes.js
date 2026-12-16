// The Template tab: a node editor for one chat. Every skill is a node (its inputs are the skill's params),
// plus nodes of its own: prompts (a sentence run through the brain), values and variables, logic and math,
// colour and image operations, and output nodes that show what came out (what changed and its progress, a
// render with its passes, a value, a text). Wires are typed (flow, objects, image, number, text, color,
// bool, any); “Run” runs the nodes in wire order, each showing its progress. The graph is saved with the chat.

import { CATEGORIES } from './skills/registry.js';
import * as IO from './image-ops.js';
import { imageDataOf, passUrl, PASS_ORDER } from './passes.js';
import { evaluate } from './skills/system.js';
import { parse } from './parser.js';
import { resolveTargets } from './brain.js';

const TYPE_COLORS = { flow: '#e2e8f0', objects: '#38bdf8', image: '#f472b6', video: '#06b6d4', number: '#a3e635', text: '#fbbf24', color: '#fb7185', bool: '#c084fc', any: '#94a3b8' };
const compatible = (a, b) => a === b || a === 'any' || b === 'any' || (a === 'number' && b === 'text') || (a === 'bool' && b === 'number');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let uid = 0;
const newId = () => 'n' + Date.now().toString(36) + (uid++).toString(36);

export const PROCESS_GROUPS = {
  scenario:  { title: 'Scenario',     icon: '📜', color: '#a855f7', order: 0 },
  directing: { title: 'Directing',    icon: '🎬', color: '#818cf8', order: 1 },
  shooting:  { title: 'Shooting',     icon: '🎥', color: '#38bdf8', order: 2 },
  rendering: { title: 'Rendering',    icon: '✨', color: '#f472b6', order: 3 },
  editing:   { title: 'Editing',      icon: '✂',  color: '#22d3ee', order: 4 },
  colorist:  { title: 'Colorist',     icon: '🎨', color: '#fb7185', order: 5 },
  output:    { title: 'Video Output', icon: '▶',  color: '#10b981', order: 6 },
};

export function processCategoryForSkill(s) {
  if (!s) return 'scenario';
  if (s.processGroup) return s.processGroup;
  const id = String(s.id || '');
  if (id.startsWith('camera.')) return 'directing';
  if (id.startsWith('video.shoot.')) return 'shooting';
  if (id === 'video.editor.render_preview' || id.startsWith('render.')) return 'render';
  if (id === 'video.editor.grade') return 'colorist';
  if (id.startsWith('video.editor.')) return 'editing';
  if (id === 'video.approve.save' || id === 'video.bind.building') return 'output';
  return s.cat || 'prompts';
}

export function processRoleOf(t) {
  if (!t) return 'scenario';
  if (t.group && PROCESS_GROUPS[t.group]) return t.group;
  const c = String(t.cat || '');
  if (c === 'scenario' || c === 'prompts' || c === 'variables' || c === 'objects') return 'scenario';
  if (c === 'directing' || c === 'camera' || c === 'light') return 'directing';
  if (c === 'shooting') return 'shooting';
  if (c === 'render' || c === 'rendering') return 'rendering';
  if (c === 'editing' || c === 'video') return 'editing';
  if (c === 'colorist' || c === 'color') return 'colorist';
  if (c === 'output' || c === 'export') return 'output';
  return 'scenario';
}

// ------------------------------------------------------------------ the node types
// a type: {type, cat, group, name, summary, inputs: [{name, type, label, field?, def, options, min, max, step}], outputs: [{name, type, label}], run(inputs, ctx, node)}
function nativeTypes() {
  const T = [];
  const add = t => T.push(t);
  const num = (name, label, def = 0, more = {}) => ({ name, type: 'number', label, field: 'number', def, ...more });
  // scenario & prompts
  add({
    type: 'scenario', cat: 'scenario', group: 'scenario', wide: true, name: 'Scenario',
    summary: 'Structured cinema scenario brief (like Prompt shaped for directing & shooting): hero subject, story/shot direction, time of day, mood, and duration.',
    inputs: [
      { name: 'in', type: 'flow' },
      { name: 'title', type: 'text', label: 'Project / Title', field: 'text', def: 'Architectural Commercial' },
      { name: 'subject', type: 'objects', label: 'Hero Building', field: 'text', def: '' },
      { name: 'story', type: 'text', label: 'Scenario Script', field: 'textarea', def: 'Cinematic 4-cut showcase highlighting main facade, telephoto bokeh reveal, and ascending finale.' },
      { name: 'timeOfDay', type: 'text', label: 'Time of Day', field: 'choice', options: ['keep', 'golden', 'sunset', 'dawn', 'day', 'night'], def: 'golden' },
      { name: 'mood', type: 'text', label: 'Mood / Style', field: 'choice', options: ['Cinematic Showcase', 'Commercial Trailer', 'Luxury Reveal', 'Architectural Documentary'], def: 'Commercial Trailer' },
      num('duration', 'Duration (sec)', 12, { min: 3, max: 60 }),
    ],
    outputs: [
      { name: 'out', type: 'flow' },
      { name: 'objects', type: 'objects', label: 'Hero Objects' },
      { name: 'scenario', type: 'text', label: 'Scenario Brief' },
      { name: 'result', type: 'any', label: 'Spec' },
    ],
    async run(I, ctx) {
      let targetIds = Array.isArray(I.subject) ? I.subject : [];
      let heroLabel = '';
      if (!targetIds.length && typeof I.subject === 'string' && I.subject.trim()) {
        const pr = parse('select ' + I.subject.trim(), { vocab: ctx.K?.vocab, isName: w => ctx.K?.isName?.(w) });
        const f = pr.clauses[0];
        const res = resolveTargets(f?.target || null, f, ctx);
        targetIds = res.ids || [];
        heroLabel = res.label || I.subject.trim();
      } else if (!targetIds.length && typeof window !== 'undefined' && window.rtaSceneAPI?.selectedIds?.length) {
        targetIds = [...window.rtaSceneAPI.selectedIds];
      }
      if (!heroLabel && targetIds.length && ctx.K?.layers) {
        heroLabel = ctx.K.layers().find(l => targetIds.includes(l.id))?.name || '';
      }
      const timeOfDay = I.timeOfDay && I.timeOfDay !== 'keep' ? I.timeOfDay : null;
      if (timeOfDay && typeof window !== 'undefined') {
        try {
          const btn = document.querySelector(`[data-time3d="${timeOfDay}"]`);
          if (btn) btn.click(); else window.view3dControl?.setTime?.(timeOfDay);
          window.rta3DView?.invalidate?.();
        } catch {}
      }
      const spec = {
        title: String(I.title || 'Architectural Commercial').trim(),
        story: String(I.story || '').trim(),
        mood: I.mood || 'Commercial Trailer',
        timeOfDay,
        duration: Math.max(3, Math.min(60, Number(I.duration) || 12)),
        targetIds,
        heroLabel,
      };
      if (ctx?.memory?.own) ctx.memory.own.scenarioSpec = spec;
      const brief = `${spec.title}${heroLabel ? ` starring ${heroLabel}` : ''} (${spec.mood}, ${spec.duration}s${timeOfDay ? `, ${timeOfDay}` : ''}): ${spec.story}`;
      return { objects: targetIds, scenario: brief, result: spec, _note: `${heroLabel || 'Scene'} · ${spec.duration}s` };
    },
  });
  add({ type: 'prompt', cat: 'prompts', group: 'scenario', name: 'Prompt', summary: 'A sentence for the agent, run as if typed in the chat (“make the chairs 20% bigger and render it warm”). Its {names} are filled from inputs or variables.', wide: true,
    inputs: [{ name: 'in', type: 'flow' }, { name: 'text', type: 'text', label: 'Prompt', field: 'textarea', def: 'render the view' }, { name: 'a', type: 'any', label: '{a}' }, { name: 'b', type: 'any', label: '{b}' }],
    outputs: [{ name: 'out', type: 'flow' }, { name: 'result', type: 'any', label: 'Result' }, { name: 'image', type: 'image', label: 'Image' }, { name: 'video', type: 'video', label: 'Video' }, { name: 'objects', type: 'objects', label: 'Objects' }, { name: 'text', type: 'text', label: 'Reply' }],
    async run(I, ctx) {
      const vars = ctx.memory.allVariables();
      const text = String(I.text || '').replace(/\{(\w+)\}/g, (m, k) => { const v = k === 'a' ? I.a : k === 'b' ? I.b : vars[k.toLowerCase()]; return v == null ? m : typeof v === 'object' ? (v.label || JSON.stringify(v)) : String(v); });
      const r = await ctx.ask(text, { node: true });
      const img = [...(r.results || [])].reverse().find(x => x.image)?.image || null;
      const vid = [...(r.results || [])].reverse().find(x => x.video)?.video || null;
      const objs = [...(r.results || [])].reverse().find(x => x.focus?.length)?.focus || ctx.memory.focus;
      return { result: r, image: img ? { ...img, kind: 'render' } : null, video: vid, objects: objs, text: (r.results || []).map(x => x.text).join('\n'), _report: r };
    } });
  add({ type: 'text', cat: 'prompts', group: 'scenario', name: 'Text', summary: 'A piece of text.', inputs: [{ name: 'value', type: 'text', label: 'Text', field: 'textarea', def: '' }], outputs: [{ name: 'value', type: 'text', label: 'Text' }], run: I => ({ value: String(I.value ?? '') }) });
  add({ type: 'join', cat: 'prompts', group: 'scenario', name: 'Join text', summary: 'Joins texts with a separator.', inputs: [{ name: 'a', type: 'text', label: 'A', field: 'text' }, { name: 'b', type: 'text', label: 'B', field: 'text' }, { name: 'sep', type: 'text', label: 'Between', field: 'text', def: ' ' }], outputs: [{ name: 'value', type: 'text', label: 'Text' }], run: I => ({ value: [I.a, I.b].filter(x => x != null && x !== '').join(I.sep ?? ' ') }) });
  // directing native node
  add({
    type: 'cinema.sightline', cat: 'directing', group: 'directing', name: 'Sightline Occlusion Guard',
    summary: 'Ray-traced camera sightline safety guard that steers waypoints clear of blocking buildings above safe ground height.',
    inputs: [
      { name: 'in', type: 'flow' },
      { name: 'objects', type: 'objects', label: 'Hero Target', field: 'text', def: '' },
      num('clearance', 'Clearance (m)', 2.0, { min: 0.5, max: 15, step: 0.2 }),
      num('minGroundY', 'Min Height (m)', 1.2, { min: 0.5, max: 20, step: 0.2 }),
      { name: 'enabled', type: 'bool', label: 'Avoid Occlusions', field: 'bool', def: true },
    ],
    outputs: [{ name: 'out', type: 'flow' }, { name: 'objects', type: 'objects', label: 'Objects' }, { name: 'result', type: 'any', label: 'Guard' }],
    run(I, ctx) {
      const cfg = { enabled: !!I.enabled, clearance: Number(I.clearance) || 2.0, minGroundY: Number(I.minGroundY) || 1.2 };
      if (ctx?.memory?.own) ctx.memory.own.sightlineConfig = cfg;
      return { objects: Array.isArray(I.objects) ? I.objects : [], result: cfg, _note: cfg.enabled ? `Clearance ${cfg.clearance}m` : 'Disabled' };
    },
  });
  // variables
  add({ type: 'number', cat: 'variables', group: 'scenario', name: 'Number', summary: 'A number (or a sum like 2 * width).', inputs: [{ name: 'value', type: 'text', label: 'Value', field: 'text', def: '1' }], outputs: [{ name: 'value', type: 'number', label: 'Number' }], run: (I, ctx) => ({ value: +evaluate(I.value, ctx.memory.allVariables()) || 0 }) });
  add({ type: 'bool', cat: 'variables', group: 'scenario', name: 'On / off', summary: 'True or false.', inputs: [{ name: 'value', type: 'bool', label: 'On', field: 'bool', def: true }], outputs: [{ name: 'value', type: 'bool', label: 'Value' }], run: I => ({ value: !!I.value }) });
  add({ type: 'color', cat: 'variables', group: 'colorist', name: 'Colour', summary: 'A colour.', inputs: [{ name: 'value', type: 'color', label: 'Colour', field: 'color', def: '#d9a066' }], outputs: [{ name: 'value', type: 'color', label: 'Colour' }], run: I => ({ value: I.value || '#ffffff' }) });
  add({ type: 'objects', cat: 'variables', group: 'scenario', name: 'Objects', summary: 'Objects of the scene by name, type or group (“chairs”, “the biggest table”, “everything”), or the selection when empty.', inputs: [{ name: 'names', type: 'text', label: 'Which', field: 'text', def: '' }], outputs: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'count', type: 'number', label: 'Count' }],
    run(I, ctx) {
      const t = String(I.names || '').trim();
      if (!t) { const ids = [...(window.rtaSceneAPI?.selectedIds || [])]; return { ids, count: ids.length, _note: ids.length + ' selected' }; }
      const p = parse('select ' + t, { vocab: ctx.K.vocab, isName: w => ctx.K.isName(w) }), f = p.clauses[0];
      const r = resolveTargets(f?.target || null, f, ctx);
      return { ids: r.ids, count: r.ids.length, _note: r.label };
    } });
  add({ type: 'selection', cat: 'variables', group: 'scenario', name: 'Selection', summary: 'The objects selected now.', inputs: [{ name: 'in', type: 'flow' }], outputs: [{ name: 'out', type: 'flow' }, { name: 'ids', type: 'objects', label: 'Objects' }, { name: 'count', type: 'number', label: 'Count' }], run: () => { const ids = [...(window.rtaSceneAPI?.selectedIds || [])]; return { ids, count: ids.length }; } });
  add({ type: 'getvar', cat: 'variables', group: 'scenario', name: 'Get variable', summary: 'Reads a value stored in this chat (or its parents).', inputs: [{ name: 'name', type: 'text', label: 'Name', field: 'text', def: 'width' }], outputs: [{ name: 'value', type: 'any', label: 'Value' }], run: (I, ctx) => ({ value: ctx.memory.variable(I.name) }) });
  add({ type: 'setvar', cat: 'variables', group: 'scenario', name: 'Set variable', summary: 'Stores a value in this chat under a name; child chats see it.', inputs: [{ name: 'in', type: 'flow' }, { name: 'name', type: 'text', label: 'Name', field: 'text', def: 'width' }, { name: 'value', type: 'any', label: 'Value', field: 'text', def: '' }], outputs: [{ name: 'out', type: 'flow' }, { name: 'value', type: 'any', label: 'Value' }],
    run(I, ctx) { const v = typeof I.value === 'string' ? evaluate(I.value, ctx.memory.allVariables()) : I.value; ctx.memory.setVariable(I.name, v && typeof v === 'object' && v.data ? (v.label || 'image') : v); ctx.saveSoon?.(); return { value: v }; } });
  // logic & math
  add({ type: 'math', cat: 'logic', name: 'Math', summary: 'A op B: + − × ÷, power, min, max, modulo.', inputs: [{ name: 'a', type: 'number', label: 'A', field: 'number', def: 1 }, { name: 'op', type: 'text', label: 'Op', field: 'choice', options: ['+', '-', '*', '/', '^', 'min', 'max', '%'], def: '*' }, { name: 'b', type: 'number', label: 'B', field: 'number', def: 2 }], outputs: [{ name: 'value', type: 'number', label: 'Result' }],
    run(I) { const a = +I.a || 0, b = +I.b || 0; const v = { '+': a + b, '-': a - b, '*': a * b, '/': b ? a / b : 0, '^': Math.pow(a, b), min: Math.min(a, b), max: Math.max(a, b), '%': b ? a % b : 0 }[I.op]; return { value: +(+v).toFixed(10) }; } });
  add({ type: 'expr', cat: 'logic', name: 'Formula', summary: 'A formula with a, b and the chat’s variables: “a * 2 + width”.', inputs: [{ name: 'expr', type: 'text', label: 'Formula', field: 'text', def: 'a * 2' }, { name: 'a', type: 'number', label: 'a', field: 'number', def: 0 }, { name: 'b', type: 'number', label: 'b', field: 'number', def: 0 }], outputs: [{ name: 'value', type: 'number', label: 'Result' }], run: (I, ctx) => ({ value: +evaluate(I.expr, { ...ctx.memory.allVariables(), a: +I.a || 0, b: +I.b || 0 }) || 0 }) });
  add({ type: 'compare', cat: 'logic', name: 'Compare', summary: 'Is A bigger, smaller, equal…?', inputs: [{ name: 'a', type: 'any', label: 'A', field: 'number', def: 0 }, { name: 'op', type: 'text', label: '', field: 'choice', options: ['>', '<', '=', '≠', '≥', '≤'], def: '>' }, { name: 'b', type: 'any', label: 'B', field: 'number', def: 0 }], outputs: [{ name: 'value', type: 'bool', label: 'True?' }],
    run(I) { const a = isFinite(+I.a) ? +I.a : I.a, b = isFinite(+I.b) ? +I.b : I.b; return { value: { '>': a > b, '<': a < b, '=': a == b, '≠': a != b, '≥': a >= b, '≤': a <= b }[I.op] }; } });
  add({ type: 'if', cat: 'logic', name: 'If', summary: 'Goes on through “yes” or “no”.', inputs: [{ name: 'in', type: 'flow' }, { name: 'cond', type: 'bool', label: 'When', field: 'bool', def: true }], outputs: [{ name: 'yes', type: 'flow', label: 'Yes' }, { name: 'no', type: 'flow', label: 'No' }], run: I => ({ _branch: I.cond ? 'yes' : 'no' }) });
  add({ type: 'repeat', cat: 'logic', name: 'Repeat', summary: 'Runs what hangs on “each” N times (its index 0…N−1 on “index”).', inputs: [{ name: 'in', type: 'flow' }, num('times', 'Times', 3, { min: 1, max: 100 })], outputs: [{ name: 'each', type: 'flow', label: 'Each' }, { name: 'index', type: 'number', label: 'Index' }, { name: 'out', type: 'flow', label: 'Then' }], run: I => ({ _repeat: Math.max(1, Math.min(100, Math.round(+I.times || 1))) }) });
  add({ type: 'random', cat: 'logic', name: 'Random', summary: 'A random number between min and max.', inputs: [num('min', 'Min', 0), num('max', 'Max', 1), { name: 'whole', type: 'bool', label: 'Whole', field: 'bool', def: false }], outputs: [{ name: 'value', type: 'number', label: 'Number' }], run: I => { const v = (+I.min || 0) + Math.random() * ((+I.max || 0) - (+I.min || 0)); return { value: I.whole ? Math.round(v) : +v.toFixed(4) }; } });
  add({ type: 'maprange', cat: 'logic', name: 'Map range', summary: 'Maps a value from one range to another.', inputs: [num('v', 'Value', 0.5), num('a0', 'From min', 0), num('a1', 'From max', 1), num('b0', 'To min', 0), num('b1', 'To max', 100), { name: 'clamp', type: 'bool', label: 'Clamp', field: 'bool', def: true }], outputs: [{ name: 'value', type: 'number', label: 'Value' }],
    run(I) { let t = ((+I.v) - (+I.a0)) / (((+I.a1) - (+I.a0)) || 1); if (I.clamp) t = Math.max(0, Math.min(1, t)); return { value: +((+I.b0) + t * ((+I.b1) - (+I.b0))).toFixed(6) }; } });
  add({ type: 'wait', cat: 'logic', name: 'Wait', summary: 'Waits some seconds (for the view to settle).', inputs: [{ name: 'in', type: 'flow' }, num('s', 'Seconds', 1, { min: 0, max: 60, step: 0.1 })], outputs: [{ name: 'out', type: 'flow' }], run: async I => { await new Promise(r => setTimeout(r, Math.max(0, Math.min(60, +I.s || 0)) * 1000)); return {}; } });
  // colour & colorist
  const imgIn = { name: 'image', type: 'image', label: 'Image' }, imgOut = [{ name: 'image', type: 'image', label: 'Image' }];
  add({
    type: 'cinema.color.wheels', cat: 'colorist', group: 'colorist', name: 'DaVinci Color Wheels',
    summary: 'Colorist grade node: applies Lift/Gamma/Gain luminance, LUT preset, temperature tint, saturation, vignette & film grain to the timeline video.',
    inputs: [
      { name: 'in', type: 'flow' },
      { name: 'video', type: 'video', label: 'Video' },
      { name: 'lut', type: 'text', label: 'LUT Preset', field: 'choice', options: ['tealOrange', 'goldenHour', 'archviz', 'kodak2383', 'moodyNight', 'cinemaCold', 'noir', 'neutral'], def: 'tealOrange' },
      num('exposure', 'Gain EV', 0.04, { step: 0.02, min: -1, max: 1 }),
      num('contrast', 'Contrast', 1.15, { step: 0.05, min: 0.4, max: 2.0 }),
      num('saturation', 'Saturation', 1.18, { step: 0.05, min: 0, max: 2.0 }),
      num('temp', 'Temperature', 12, { step: 2, min: -50, max: 50 }),
      num('vignette', 'Vignette', 0.2, { step: 0.05, min: 0, max: 0.8 }),
      { name: 'grain', type: 'bool', label: 'Film Grain', field: 'bool', def: false },
    ],
    outputs: [{ name: 'out', type: 'flow' }, { name: 'video', type: 'video', label: 'Graded Video' }, { name: 'result', type: 'any', label: 'Grade' }],
    async run(I, ctx) {
      const ve = ctx?.mockEditor || (typeof window !== 'undefined' ? window.rtaVideoEditor : null);
      if (ve?.setClipGrade) {
        const res = await ctx.runSkill('video.editor.grade', {
          lut: I.lut,
          exposure: Number(I.exposure),
          contrast: Number(I.contrast),
          saturation: Number(I.saturation),
          temp: Number(I.temp),
          all: true,
        });
        if (I.vignette > 0.05 && ve.addClipEffect) ve.addClipEffect(null, { id: 'fx_vignette', name: 'Cinema Vignette' });
        if (I.grain && ve.addClipEffect) ve.addClipEffect(null, { id: 'fx_grain', name: 'Film Grain' });
        return { video: res.video || I.video || null, result: res, _report: res, _note: `LUT: ${I.lut}` };
      }
      return { video: I.video || null, result: { lut: I.lut }, _note: `Prepared ${I.lut} grade` };
    },
  });
  add({ type: 'adjust', cat: 'color', group: 'colorist', name: 'Adjust image', summary: 'Exposure, contrast, saturation, warmth, clarity, sharpen, bloom, vignette on a picture.', inputs: [imgIn, num('exposure', 'Exposure (EV)', 0, { step: 0.05, min: -4, max: 4 }), num('contrast', 'Contrast', 0, { step: 0.05, min: -1, max: 1 }), num('saturation', 'Saturation', 0, { step: 0.05, min: -1, max: 1 }), num('temperature', 'Warmth', 0, { step: 0.05, min: -1, max: 1 }), num('clarity', 'Clarity', 0, { step: 0.05, min: -1, max: 1 }), num('sharpen', 'Sharpen', 0, { step: 0.05, min: 0, max: 2 }), num('bloom', 'Bloom', 0, { step: 0.05, min: 0, max: 1 }), num('vignette', 'Vignette', 0, { step: 0.05, min: 0, max: 1 })], outputs: imgOut,
    async run(I) {
      const src = await imageOf(I.image); if (!src) throw new Error('No image on the input.');
      let im = src.data;
      if (+I.exposure) im = IO.exposure(im, +I.exposure); if (+I.contrast) im = IO.curves(im, { s: +I.contrast }); if (+I.saturation) im = IO.saturation(im, +I.saturation);
      if (+I.temperature) im = IO.temperature(im, +I.temperature); if (+I.clarity) im = IO.clarity(im, +I.clarity); if (+I.sharpen) im = IO.sharpen(im, +I.sharpen);
      if (+I.bloom) im = IO.bloom(im, +I.bloom); if (+I.vignette) im = IO.vignette(im, +I.vignette);
      return { image: { ...src, data: im, rid: null, label: (src.label || 'Image') + ' · adjusted', basis: src } };
    } });
  add({ type: 'look', cat: 'color', group: 'colorist', name: 'Look', summary: 'A named grade: ' + Object.values(IO.LOOKS).map(l => l.label).join(', ') + '. Uses the render’s AO and depth passes when it has them.', inputs: [imgIn, { name: 'look', type: 'text', label: 'Look', field: 'choice', options: Object.keys(IO.LOOKS), def: 'enhance' }, num('strength', 'Strength', 1, { step: 0.05, min: 0, max: 2 })], outputs: imgOut,
    async run(I) {
      const src = await imageOf(I.image); if (!src) throw new Error('No image on the input.');
      const passes = await passesOf(src, ['depth', 'ao', 'albedo', 'lighting']);
      const r = IO.applySteps(src.data, IO.LOOKS[I.look]?.steps || [], passes, +I.strength || 1);
      return { image: { ...src, data: r.img, rid: null, label: IO.LOOKS[I.look]?.label || 'Look', basis: src }, _note: r.log.join(' · ') };
    } });
  add({ type: 'blend', cat: 'color', group: 'colorist', name: 'Blend images', summary: 'Puts B over A: ' + IO.BLEND_MODES.join(', ') + ', with opacity and an optional mask.', inputs: [{ name: 'a', type: 'image', label: 'A (under)' }, { name: 'b', type: 'image', label: 'B (over)' }, { name: 'mask', type: 'image', label: 'Mask' }, { name: 'mode', type: 'text', label: 'Mode', field: 'choice', options: IO.BLEND_MODES, def: 'normal' }, num('opacity', 'Opacity', 0.5, { min: 0, max: 1, step: 0.05 })], outputs: imgOut,
    async run(I) { const a = await imageOf(I.a), b = await imageOf(I.b), m = await imageOf(I.mask); if (!a || !b) throw new Error('Blend needs two images.'); return { image: { ...a, data: IO.blend(a.data, b.data, I.mode, +I.opacity, m?.data), rid: null, label: 'Blend', basis: a } }; } });
  // rendering nodes
  add({
    type: 'cinema.render.photoreal', cat: 'render', group: 'rendering', name: 'Photoreal & DoF Render Settings',
    summary: 'Sets temporal supersampling (1–16 Halton sub-frames), real-time WebGL Depth-of-Field aperture, resolution & FPS for camera captures.',
    inputs: [
      { name: 'in', type: 'flow' },
      { name: 'quality', type: 'text', label: 'Quality Mode', field: 'choice', options: ['standard', 'high', 'photoreal'], def: 'photoreal' },
      num('samplesPerFrame', 'Samples / Frame', 4, { min: 1, max: 16 }),
      { name: 'dof', type: 'bool', label: 'Real-Time WebGL DoF', field: 'bool', def: true },
      num('fstop', 'Aperture f-stop', 1.8, { min: 1.0, max: 16, step: 0.1 }),
      { name: 'resolution', type: 'text', label: 'Resolution', field: 'choice', options: ['720p', '1080p', '1440p', '4k'], def: '1080p' },
      num('fps', 'Frame Rate (FPS)', 30, { min: 12, max: 60 }),
    ],
    outputs: [{ name: 'out', type: 'flow' }, { name: 'result', type: 'any', label: 'Render Profile' }],
    run(I, ctx) {
      const nSamples = Math.max(1, Math.min(16, Math.round(Number(I.samplesPerFrame) || (I.quality === 'photoreal' ? 4 : 1))));
      const prof = {
        quality: I.quality || 'photoreal',
        samplesPerFrame: nSamples,
        dof: !!I.dof,
        fstop: Math.max(1.0, Number(I.fstop) || 1.8),
        resolution: I.resolution || '1080p',
        fps: Math.max(12, Math.min(60, Number(I.fps) || 30)),
      };
      if (ctx?.memory?.own) ctx.memory.own.renderProfile = prof;
      return { result: prof, _note: `${prof.quality} (${prof.samplesPerFrame}× samples, f/${prof.fstop})` };
    },
  });
  add({
    type: 'cinema.render.webcodecs', cat: 'render', group: 'rendering', name: 'WebCodecs Deterministic Render',
    summary: 'Frame-exact Video Editor timeline render via WebCodecs (with Fairlight WebAudio mix when audio tracks are active). Stages result for preview without auto-saving.',
    inputs: [
      { name: 'in', type: 'flow' },
      { name: 'video', type: 'video', label: 'Timeline Video' },
      num('width', 'Width', 1280, { min: 320, max: 3840 }),
      num('height', 'Height', 720, { min: 240, max: 2160 }),
      num('fps', 'FPS', 30, { min: 12, max: 60 }),
      num('bitrateMbps', 'Bitrate (Mbps)', 14, { min: 2, max: 60 }),
      { name: 'deterministic', type: 'bool', label: 'WebCodecs Exact', field: 'bool', def: true },
    ],
    outputs: [{ name: 'out', type: 'flow' }, { name: 'video', type: 'video', label: 'Rendered Video' }, { name: 'result', type: 'any', label: 'Render' }],
    async run(I, ctx) {
      const ve = ctx?.mockEditor || (typeof window !== 'undefined' ? window.rtaVideoEditor : null);
      if (ve?.renderTimelineBlob && ve?.getActiveTimeline?.()?.clips?.length) {
        const res = await ve.renderTimelineBlob({
          width: Number(I.width) || 1280,
          height: Number(I.height) || 720,
          fps: Number(I.fps) || 30,
          bitrate: Math.max(2, Number(I.bitrateMbps) || 14) * 1_000_000,
          deterministic: I.deterministic !== false,
        });
        if (res?.blob) {
          const url = typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(res.blob) : '';
          const draftId = `vd_${Date.now().toString(36)}`;
          const vid = { draftId, url, blob: res.blob, label: res.timelineName || 'WebCodecs Master', width: res.width, height: res.height, fps: res.fps, duration: res.duration, mime: res.mime, status: 'Rendered · Awaiting Approval' };
          if (typeof window !== 'undefined') {
            window.rtaVideoDrafts = window.rtaVideoDrafts || new Map();
            window.rtaVideoDrafts.set(draftId, { ...vid, savedTargets: [], shootSpec: ctx?.memory?.own?.pendingVideo?.shootSpec || ctx?.memory?.own?.scenarioSpec || null });
          }
          if (ctx?.memory?.own) ctx.memory.own.pendingVideo = { ...vid };
          return { video: vid, result: vid, _note: `${res.width}×${res.height} @ ${res.fps}fps (${res.deterministic ? 'WebCodecs' : 'MediaRecorder'})` };
        }
      }
      return { video: I.video || ctx?.memory?.own?.pendingVideo || null, result: I.video || null, _note: 'Pass-through render' };
    },
  });
  add({ type: 'pass', cat: 'render', group: 'rendering', name: 'Pick a pass', summary: 'One pass of a render: ' + PASS_ORDER.join(', ') + '.', inputs: [{ name: 'render', type: 'image', label: 'Render' }, { name: 'pass', type: 'text', label: 'Pass', field: 'choice', options: PASS_ORDER, def: 'depth' }], outputs: imgOut,
    async run(I) { const r = I.render; if (!r?.passes) throw new Error('Connect a render.'); const p = r.passes.find(x => x.name === I.pass); if (!p) throw new Error(`That render has no ${I.pass} pass.`); return { image: { kind: 'image', data: await imageDataOf(passUrl(p.rid, p.name)), label: I.pass, rid: null, basis: r } }; } });
  add({ type: 'lastrender', cat: 'render', group: 'rendering', name: 'Last render', summary: 'The last render of this chat (or its parents).', inputs: [{ name: 'in', type: 'flow' }], outputs: [{ name: 'out', type: 'flow' }, { name: 'render', type: 'image', label: 'Render' }],
    async run(I, ctx) { const rid = [...(ctx.memory.own.renders || [])].pop() || ctx.memory.inherited.map(m => m.renders?.at?.(-1)).find(Boolean); if (!rid) throw new Error('No render yet.'); const meta = await (await fetch('/api/agent/renders/' + rid)).json(); const { renderImageResult } = await import('./skills/render.js'); return { render: { ...(await renderImageResult(meta)), kind: 'render' } }; } });
  add({ type: 'stats', cat: 'analysis', name: 'Image stats', summary: 'Brightness, contrast, saturation, warmth and the main colours of a picture.', inputs: [imgIn], outputs: [{ name: 'brightness', type: 'number', label: 'Brightness' }, { name: 'contrast', type: 'number', label: 'Contrast' }, { name: 'saturation', type: 'number', label: 'Saturation' }, { name: 'color', type: 'color', label: 'Main colour' }, { name: 'stats', type: 'any', label: 'All' }],
    async run(I) { const src = await imageOf(I.image); if (!src) throw new Error('No image.'); const s = IO.stats(src.data); return { brightness: s.brightness, contrast: s.contrast, saturation: s.saturation, color: s.colors[0]?.hex || '#000000', stats: s, _note: `brightness ${Math.round(s.brightness * 100)} %, contrast ${Math.round(s.contrast * 100)} %` }; } });
  // output
  add({
    type: 'out.video', cat: 'output', group: 'output', name: 'Video Output',
    summary: 'Single unified Video Output node at the end of the cinema workflow: plays the finished video inside the node graph with one-click approval to save to PC, System Clips, HTML Content (bound to hero building), or Loading Screen.',
    output: true, wide: true,
    inputs: [{ name: 'in', type: 'flow' }, { name: 'video', type: 'video', label: 'Final Video' }, { name: 'heroTarget', type: 'objects', label: 'Hero Building' }],
    outputs: [{ name: 'out', type: 'flow' }, { name: 'video', type: 'video', label: 'Video' }],
    run(I, ctx) {
      const pending = ctx?.memory?.own?.pendingVideo;
      const vid = I.video || (pending?.draftId && typeof window !== 'undefined' ? window.rtaVideoDrafts?.get(pending.draftId) : null) || pending || null;
      return { video: vid, _show: vid ? { ...vid, _isVideoOutput: true } : null, _note: vid ? `${vid.width || 1280}×${vid.height || 720} · ${Number(vid.duration || 0).toFixed(1)}s` : 'Awaiting video input' };
    },
  });
  add({ type: 'out.result', cat: 'output', group: 'output', name: 'Result', summary: 'Shows what changed (from → to), the progress and when it is done.', output: true, wide: true, inputs: [{ name: 'in', type: 'flow' }, { name: 'value', type: 'any', label: 'Result' }], outputs: [], run: I => ({ _show: I.value }) });
  add({ type: 'out.render', cat: 'output', group: 'output', name: 'Render view', summary: 'Shows a picture; a click opens it with every pass of its render.', output: true, wide: true, inputs: [{ name: 'in', type: 'flow' }, { name: 'image', type: 'image', label: 'Image' }], outputs: [], run: I => ({ _show: I.image }) });
  add({ type: 'out.value', cat: 'output', group: 'output', name: 'Value', summary: 'Shows a value.', output: true, inputs: [{ name: 'in', type: 'flow' }, { name: 'value', type: 'any', label: 'Value' }], outputs: [], run: I => ({ _show: I.value }) });
  add({ type: 'out.text', cat: 'output', group: 'output', name: 'Say', summary: 'Writes a text into the chat.', output: true, inputs: [{ name: 'in', type: 'flow' }, { name: 'text', type: 'text', label: 'Text', field: 'text', def: 'Done!' }], outputs: [], run: (I, ctx) => { ctx.say?.(String(I.text ?? '')); return { _show: I.text }; } });
  return T;
}

// an image value -> {data: ImageData, ...}; a render value loads its beauty
async function imageOf(v) {
  if (!v) return null;
  if (v.data instanceof ImageData) return v;
  if (v.passes?.length) { const p = v.passes.find(x => x.name === 'beauty') || v.passes[0]; return { ...v, data: await imageDataOf(passUrl(p.rid, p.name)) }; }
  return null;
}
async function passesOf(v, names) {
  const out = {}, base = v.basis || v;
  for (let b = base; b; b = b.basis) if (b.passes) { await Promise.all(b.passes.filter(p => names.includes(p.name)).map(async p => { out[p.name] = await imageDataOf(passUrl(p.rid, p.name)); })); break; }
  return out;
}

function skillType(s) {
  const ins = [{ name: 'in', type: 'flow' }];
  const isVideoSkill = String(s.id || '').startsWith('video.');
  const needsVideoIn = String(s.id || '').startsWith('video.editor.') || s.id === 'video.bind.building' || s.id === 'video.approve.save' || s.id === 'video.shoot.reshoot';
  if (needsVideoIn) ins.push({ name: 'video', type: 'video', label: 'Video' });
  for (const p of s.params || []) {
    const type = p.type === 'objects' ? 'objects' : p.type === 'number' ? 'number' : p.type === 'bool' ? 'bool' : p.type === 'color' ? 'color' : p.type === 'image' ? 'image' : p.type === 'video' ? 'video' : 'text';
    const field = p.type === 'objects' ? 'text' : p.type === 'choice' || p.type === 'select' ? 'choice' : p.type === 'list' ? 'text' : p.type === 'bool' ? 'bool' : p.type === 'number' ? 'number' : p.type === 'color' ? 'color' : 'text';
    ins.push({ name: p.name, type, label: p.label || p.name, field, def: p.def ?? (p.type === 'objects' ? '' : undefined), options: p.options, min: p.min, max: p.max, step: p.step, objects: p.type === 'objects' });
  }
  const outs = [{ name: 'out', type: 'flow' }, { name: 'result', type: 'any', label: 'Result' }];
  if (isVideoSkill) outs.push({ name: 'video', type: 'video', label: 'Video' });
  if (s.cat === 'render' || s.id.startsWith('render.') || s.id === 'dataset.enhance' || s.id === 'goal.run') outs.push({ name: 'image', type: 'image', label: 'Render' });
  if ((s.params || []).some(p => p.type === 'objects') || s.id === 'dataset.model') outs.push({ name: 'objects', type: 'objects', label: 'Objects' });
  const cat = processCategoryForSkill(s);
  const group = processRoleOf({ cat, group: s.processGroup });
  return { type: 'skill:' + s.id, skill: s.id, cat, group, name: s.name, summary: s.summary, inputs: ins, outputs: outs,
    async run(I, ctx) {
      const args = {};
      for (const p of s.params || []) {
        let v = I[p.name];
        if (p.type === 'objects') {
          if (Array.isArray(v)) { /* wired ids */ }
          else if (typeof v === 'string' && v.trim()) { const pr = parse('select ' + v, { vocab: ctx.K.vocab, isName: w => ctx.K.isName(w) }); v = resolveTargets(pr.clauses[0]?.target || null, pr.clauses[0], ctx).ids; }
          else v = (typeof window !== 'undefined' && window.rtaSceneAPI?.selectedIds?.length) ? [...window.rtaSceneAPI.selectedIds] : (ctx.memory?.own?.scenarioSpec?.targetIds || ctx.memory.focus);
        }
        if (p.type === 'number' && v !== '' && v != null) v = +evaluate(v, ctx.memory.allVariables());
        if (p.type === 'number' && (v === '' || v == null || Number.isNaN(v))) v = undefined;
        if (p.type === 'list' && typeof v === 'string') v = v.split(/[\s,]+/).filter(Boolean);
        if (v !== undefined) args[p.name] = v;
      }
      if (args.ids) args.targetLabel = args.targetLabel || `${args.ids.length} object${args.ids.length === 1 ? '' : 's'}`;
      if (I.video?.draftId && !args.draftId) args.draftId = I.video.draftId;
      const r = await ctx.runSkill(s.id, args);
      const vidOut = r.video || I.video || (ctx.memory?.own?.pendingVideo?.draftId && typeof window !== 'undefined' ? window.rtaVideoDrafts?.get(ctx.memory.own.pendingVideo.draftId) : ctx.memory?.own?.pendingVideo) || null;
      return { result: r, image: r.image ? { ...r.image, kind: 'render' } : null, video: vidOut, objects: r.focus || args.ids || args.targetIds || [], _report: r };
    } };
}

// every node type: the editor's own and one per skill (not the chat's or the Template's own skills)
export function nodeTypeMap(skills) {
  const types = new Map();
  for (const t of nativeTypes()) types.set(t.type, t);
  for (const s of skills.list()) if (s.run && s.cat !== 'chat' && s.cat !== 'template') types.set('skill:' + s.id, skillType(s));
  return types;
}

function fitGroupBounds(graph, types) {
  const alive = [];
  for (const g of (graph.groups || [])) {
    const members = (graph.nodes || []).filter(n => n.groupId === g.id);
    if (!members.length) continue;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const n of members) {
      const t = types.get(n.type);
      const w = t?.wide ? 280 : 230;
      const h = Math.max(160, 75 + ((t?.inputs?.length || 2) + (t?.outputs?.length || 1)) * 34);
      x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y);
      x1 = Math.max(x1, n.x + w); y1 = Math.max(y1, n.y + h);
    }
    g.x = Math.round(x0 - 22);
    g.y = Math.round(y0 - 46);
    g.w = Math.round((x1 - x0) + 44);
    g.h = Math.round((y1 - y0) + 70);
    alive.push(g);
  }
  graph.groups = alive;
}

function makeGraphNode(types, type, at, values = {}, groupId = null) {
  const t = types.get(type);
  if (!t) return null;
  const v = {};
  for (const p of t.inputs) if (p.field && p.def !== undefined) v[p.name] = p.def;
  return { id: newId(), type, x: at.x, y: at.y, ...(groupId ? { groupId } : {}), values: { ...v, ...values } };
}

function wireGraphPorts(graph, types, from, to) {
  const nFrom = graph.nodes.find(x => x.id === from[0]);
  const nTo = graph.nodes.find(x => x.id === to[0]);
  const a = nFrom && types.get(nFrom.type)?.outputs.find(p => p.name === from[1]);
  const b = nTo && types.get(nTo.type)?.inputs.find(p => p.name === to[1]);
  if (!a || !b || from[0] === to[0] || !compatible(a.type, b.type)) return false;
  if (b.type !== 'flow') graph.wires = graph.wires.filter(w => !(w.to[0] === to[0] && w.to[1] === to[1]));
  if (graph.wires.some(w => w.from[0] === from[0] && w.from[1] === from[1] && w.to[0] === to[0] && w.to[1] === to[1])) return false;
  graph.wires.push({ from, to });
  return true;
}

// Groups an arbitrary node graph into labeled Process Groups ending in one Video Output
export function groupGraphByProcess(graph, types, { arrange = true, singleVideoOutput = true } = {}) {
  if (!graph?.nodes?.length) return graph?.groups || [];
  graph.groups = [];
  graph.wires = graph.wires || [];
  const grpByRole = new Map();
  const byRole = new Map();
  const getGrp = role => {
    if (grpByRole.has(role)) return grpByRole.get(role);
    const meta = PROCESS_GROUPS[role] || PROCESS_GROUPS.scenario;
    const g = { id: 'grp_' + role + '_' + (uid++).toString(36), role, title: meta.title, icon: meta.icon, color: meta.color, x: 20, y: 20, w: 300, h: 240 };
    grpByRole.set(role, g);
    graph.groups.push(g);
    return g;
  };
  for (const n of graph.nodes) {
    const t = types.get(n.type);
    const role = processRoleOf(t);
    const g = getGrp(role);
    n.groupId = g.id;
    if (!byRole.has(role)) byRole.set(role, []);
    byRole.get(role).push(n);
  }
  const orderedRoles = [...byRole.keys()].sort((a, b) => (PROCESS_GROUPS[a]?.order ?? 9) - (PROCESS_GROUPS[b]?.order ?? 9));
  if (singleVideoOutput && !byRole.has('output') && orderedRoles.some(r => ['directing', 'shooting', 'editing', 'colorist', 'rendering'].includes(r))) {
    const outG = getGrp('output');
    const outNode = makeGraphNode(types, 'out.video', { x: 40 + orderedRoles.length * 360, y: 80 }, {}, outG.id);
    if (outNode) {
      graph.nodes.push(outNode);
      byRole.set('output', [outNode]);
      orderedRoles.push('output');
    }
  }
  if (arrange) {
    let colX = 40;
    let prevTail = null;
    let lastVideoOut = null;
    for (const role of orderedRoles) {
      const list = byRole.get(role) || [];
      let maxW = 240;
      let curY = 70;
      for (const n of list) {
        const t = types.get(n.type);
        const w = t?.wide ? 290 : 240;
        maxW = Math.max(maxW, w);
        n.x = colX;
        n.y = curY;
        const estH = 120 + ((t?.inputs?.length || 2) + (t?.outputs?.length || 1)) * 34;
        curY += estH + 28;
        if (prevTail && !graph.wires.some(w2 => w2.to[0] === n.id && w2.to[1] === 'in')) {
          wireGraphPorts(graph, types, [prevTail.id, 'out'], [n.id, 'in']);
        }
        if (lastVideoOut && t?.inputs?.some(p => p.name === 'video' && p.type === 'video') && !graph.wires.some(w2 => w2.to[0] === n.id && w2.to[1] === 'video')) {
          wireGraphPorts(graph, types, [lastVideoOut.id, 'video'], [n.id, 'video']);
        }
        if (t?.outputs?.some(p => p.name === 'video' && p.type === 'video')) lastVideoOut = n;
        prevTail = n;
      }
      colX += maxW + 90;
    }
  }
  fitGroupBounds(graph, types);
  return graph.groups;
}

// Builds the full 7-stage Cinema Production Pipeline grouped cleanly left-to-right ending in ONE out.video node
export function buildCinemaPipelineGraph(types, { heroName = '' } = {}) {
  const graph = { nodes: [], wires: [], groups: [], view: { x: 40, y: 40, k: 1 } };
  const makeGrp = role => {
    const meta = PROCESS_GROUPS[role] || PROCESS_GROUPS.scenario;
    const g = { id: 'grp_' + role + '_' + (uid++).toString(36), role, title: meta.title, icon: meta.icon, color: meta.color, x: 20, y: 20, w: 300, h: 240 };
    graph.groups.push(g);
    return g;
  };
  const put = (type, at, values, grp) => {
    const n = makeGraphNode(types, type, at, values, grp.id);
    if (n) graph.nodes.push(n);
    return n;
  };

  const gScen = makeGrp('scenario');
  const gDir  = makeGrp('directing');
  const gSht  = makeGrp('shooting');
  const gEdit = makeGrp('editing');
  const gCol  = makeGrp('colorist');
  const gRen  = makeGrp('rendering');
  const gOut  = makeGrp('output');

  const nScen = put('scenario', { x: 40, y: 80 }, {
    title: heroName ? `${heroName} Commercial` : 'Architectural Commercial',
    subject: heroName || '',
    story: '4-cut commercial trailer: Wide aerial -> low push-in -> telephoto bokeh rack focus -> crane reveal.',
    timeOfDay: 'golden',
    mood: 'Commercial Trailer',
    duration: 12,
  }, gScen);

  const nCam  = put('skill:camera.create', { x: 390, y: 70 }, { focal: 35, aspect: '16:9', fstop: 1.8 }, gDir);
  const nDof  = put('skill:camera.dof', { x: 390, y: 310 }, { enabled: true, fstop: 1.8 }, gDir);
  const nGrd  = put('cinema.sightline', { x: 390, y: 520 }, { clearance: 2.0, minGroundY: 1.2, enabled: true }, gDir);

  const nSht  = put('skill:video.shoot.trailer', { x: 710, y: 70 }, { duration: 12, resolution: '1080p', aspect: '16:9', fps: 30, fstop: 1.8, lut: 'tealOrange', samplesPerFrame: 4 }, gSht);
  const nRack = put('skill:video.shoot.rackfocus', { x: 710, y: 460 }, { focusDistStart: 6, focusDistEnd: 28, fstop: 1.8, focal: 85, duration: 6 }, gSht);

  const nVfx  = put('skill:video.editor.effects', { x: 1050, y: 70 }, { vignette: true, grain: false, glow: false, titleText: heroName || 'Architectural Showcase', transition: 'fx_dissolve' }, gEdit);
  const nSpd  = put('skill:video.editor.speed', { x: 1050, y: 360 }, { speed: 1, speedCurve: 'heroSlowMo' }, gEdit);
  const nAud  = put('skill:video.editor.audio', { x: 1050, y: 570 }, { volume: 100, fadeIn: 0.5, fadeOut: 0.6, muted: false, eq: true }, gEdit);

  const nCol  = put('cinema.color.wheels', { x: 1390, y: 70 }, { lut: 'tealOrange', exposure: 0.04, contrast: 1.15, saturation: 1.18, temp: 12, vignette: 0.2 }, gCol);

  const nRenP = put('cinema.render.photoreal', { x: 1730, y: 70 }, { quality: 'photoreal', samplesPerFrame: 4, dof: true, fstop: 1.8, resolution: '1080p', fps: 30 }, gRen);
  const nRenW = put('cinema.render.webcodecs', { x: 1730, y: 380 }, { width: 1920, height: 1080, fps: 30, bitrateMbps: 14, deterministic: true }, gRen);

  const nOut  = put('out.video', { x: 2070, y: 70 }, {}, gOut);
  const nBind = put('skill:video.bind.building', { x: 2070, y: 390 }, { heroLabel: heroName || '' }, gOut);

  if (nScen && nCam) { wireGraphPorts(graph, types, [nScen.id, 'out'], [nCam.id, 'in']); wireGraphPorts(graph, types, [nScen.id, 'objects'], [nGrd.id, 'objects']); }
  if (nCam && nDof) wireGraphPorts(graph, types, [nCam.id, 'out'], [nDof.id, 'in']);
  if (nDof && nGrd) wireGraphPorts(graph, types, [nDof.id, 'out'], [nGrd.id, 'in']);
  if (nGrd && nSht) { wireGraphPorts(graph, types, [nGrd.id, 'out'], [nSht.id, 'in']); if (nScen) wireGraphPorts(graph, types, [nScen.id, 'objects'], [nSht.id, 'targetIds']); }
  if (nScen && nRack) wireGraphPorts(graph, types, [nScen.id, 'objects'], [nRack.id, 'targetIds']);
  if (nSht && nVfx) { wireGraphPorts(graph, types, [nSht.id, 'out'], [nVfx.id, 'in']); wireGraphPorts(graph, types, [nSht.id, 'video'], [nVfx.id, 'video']); }
  if (nVfx && nSpd) { wireGraphPorts(graph, types, [nVfx.id, 'out'], [nSpd.id, 'in']); wireGraphPorts(graph, types, [nVfx.id, 'video'], [nSpd.id, 'video']); }
  if (nSpd && nAud) { wireGraphPorts(graph, types, [nSpd.id, 'out'], [nAud.id, 'in']); wireGraphPorts(graph, types, [nSpd.id, 'video'], [nAud.id, 'video']); }
  if (nAud && nCol) { wireGraphPorts(graph, types, [nAud.id, 'out'], [nCol.id, 'in']); wireGraphPorts(graph, types, [nAud.id, 'video'], [nCol.id, 'video']); }
  if (nCol && nRenP) wireGraphPorts(graph, types, [nCol.id, 'out'], [nRenP.id, 'in']);
  if (nRenP && nRenW) wireGraphPorts(graph, types, [nRenP.id, 'out'], [nRenW.id, 'in']);
  if (nCol && nRenW) wireGraphPorts(graph, types, [nCol.id, 'video'], [nRenW.id, 'video']);
  if (nRenW && nOut) { wireGraphPorts(graph, types, [nRenW.id, 'out'], [nOut.id, 'in']); wireGraphPorts(graph, types, [nRenW.id, 'video'], [nOut.id, 'video']); }
  if (nOut && nBind) { wireGraphPorts(graph, types, [nOut.id, 'out'], [nBind.id, 'in']); wireGraphPorts(graph, types, [nOut.id, 'video'], [nBind.id, 'video']); }
  if (nScen && nOut) wireGraphPorts(graph, types, [nScen.id, 'objects'], [nOut.id, 'heroTarget']);

  fitGroupBounds(graph, types);
  return graph;
}

// ------------------------------------------------------------------ the editor
export class NodeEditor {
  constructor(host, { skills, ctxFor, onChange, openImage }) {
    this.host = host; this.skills = skills; this.ctxFor = ctxFor; this.onChange = onChange; this.openImage = openImage;
    this.types = nodeTypeMap(skills);
    this.graph = { nodes: [], wires: [], groups: [], view: { x: 40, y: 40, k: 1 } };
    this.sel = new Set(); this.outputs = new Map(); this.state = new Map(); this.running = false;
    this.build();
  }
  build() {
    const h = this.host;
    h.innerHTML = `
      <div class="ag-ne">
        <aside class="ag-ne-lib"><input class="ag-ne-find" type="search" placeholder="Find a node…" aria-label="Find a node" data-no-undo><div class="ag-ne-cats"></div></aside>
        <div class="ag-ne-main">
          <div class="ag-ne-bar">
            <button class="ag-btn primary" data-ne="run" title="Run the nodes in wire order">▶ Run</button>
            <button class="ag-btn" data-ne="stop" disabled>■ Stop</button>
            <span class="ag-ne-sep"></span>
            <button class="ag-btn" data-ne="fit" title="Show all nodes">Fit</button>
            <button class="ag-btn" data-ne="tidy" title="Line the nodes up in wire order">Tidy</button>
            <button class="ag-btn" data-ne="starter" title="A prompt, a render and its output">+ Starter</button>
            <button class="ag-btn" data-ne="cinema" title="Build grouped Scenario → Directing → Shooting → Rendering → Editing → Colorist → Video Output pipeline">🎬 + Cinema Pipeline</button>
            <button class="ag-btn" data-ne="group" title="Group and color-code every node by its production process">🗂 Group by Process</button>
            <button class="ag-btn danger" data-ne="clear" title="Remove every node">Clear</button>
            <span class="ag-ne-status" aria-live="polite"></span>
          </div>
          <div class="ag-ne-canvas" tabindex="0" aria-label="Node canvas: drag the background to move, wheel to zoom, Delete removes the chosen nodes">
            <svg class="ag-ne-wires"></svg>
            <div class="ag-ne-layer">
              <div class="ag-ne-groups"></div>
              <div class="ag-ne-nodes"></div>
            </div>
            <div class="ag-ne-empty"><p>Drag nodes here from the left, press <b>🎬 + Cinema Pipeline</b>, or press <b>+ Starter</b>.<br>A chat answer’s <b>Open as nodes</b> lays out its process groups automatically.</p></div>
          </div>
        </div>
        <aside class="ag-ne-info"><div class="ag-ne-info-b">Choose a node to see what it does.</div></aside>
      </div>`;
    this.$ = s => h.querySelector(s);
    this.canvas = this.$('.ag-ne-canvas');
    this.layer = this.$('.ag-ne-layer');
    this.groupsLayer = this.$('.ag-ne-groups');
    this.nodesLayer = this.$('.ag-ne-nodes');
    this.svg = this.$('.ag-ne-wires');
    this.library();
    this.$('.ag-ne-find').addEventListener('input', () => this.library());
    h.querySelector('[data-ne="run"]').onclick = () => this.run();
    h.querySelector('[data-ne="stop"]').onclick = () => { this.stopRequested = true; };
    h.querySelector('[data-ne="fit"]').onclick = () => this.fit();
    h.querySelector('[data-ne="tidy"]').onclick = () => { this.tidy(); this.changed(); };
    h.querySelector('[data-ne="starter"]').onclick = () => this.starter();
    h.querySelector('[data-ne="cinema"]').onclick = () => this.cinemaPipeline();
    h.querySelector('[data-ne="group"]').onclick = () => { this.autoGroupByProcess({ arrange: true, singleVideoOutput: true }); this.changed(); this.flash('Grouped nodes by production process.'); };
    h.querySelector('[data-ne="clear"]').onclick = () => { if (!this.graph.nodes.length || confirm('Remove every node of this template?')) { this.graph.nodes = []; this.graph.wires = []; this.graph.groups = []; this.outputs.clear(); this.state.clear(); this.render(); this.changed(); } };
    this.interactions();
  }
  library() {
    const q = this.$('.ag-ne-find').value.trim().toLowerCase(), box = this.$('.ag-ne-cats');
    box.replaceChildren();
    const order = CATEGORIES.map(c => c.id);
    const byCat = new Map();
    for (const t of this.types.values()) { if (q && !(t.name + ' ' + t.summary + ' ' + t.cat).toLowerCase().includes(q)) continue; if (!byCat.has(t.cat)) byCat.set(t.cat, []); byCat.get(t.cat).push(t); }
    for (const cid of [...byCat.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b))) {
      const c = CATEGORIES.find(x => x.id === cid) || { name: cid, color: '#94a3b8', icon: '•' };
      const det = document.createElement('details'); det.className = 'ag-ne-cat'; det.open = !!q || ['scenario', 'directing', 'shooting', 'render', 'editing', 'colorist', 'prompts', 'output'].includes(cid);
      det.style.setProperty('--cat', c.color);
      det.innerHTML = `<summary><span class="ag-cat-dot">${esc(c.icon)}</span>${esc(c.name)} <small>${byCat.get(cid).length}</small></summary>`;
      for (const t of byCat.get(cid).sort((a, b) => a.name.localeCompare(b.name))) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'ag-ne-item'; b.draggable = true; b.textContent = t.name; b.title = t.summary || '';
        b.onclick = () => { const r = this.canvas.getBoundingClientRect(); this.addNode(t.type, this.toGraph(r.left + r.width / 2 - 90, r.top + r.height / 2 - 40)); };
        b.ondragstart = e => { e.dataTransfer.setData('text/x-ag-node', t.type); e.dataTransfer.effectAllowed = 'copy'; };
        b.onmouseenter = () => this.info(t);
        det.append(b);
      }
      box.append(det);
    }
    if (!box.children.length) box.innerHTML = '<p class="ag-muted">No node matches.</p>';
  }
  info(t, node = null) {
    const o = node && this.outputs.get(node.id), st = node && this.state.get(node.id);
    this.$('.ag-ne-info-b').innerHTML = `<h4>${esc(t.name)}</h4><p>${esc(t.summary || '')}</p>
      ${t.inputs.filter(p => p.type !== 'flow').length ? `<h5>Inputs</h5><ul>${t.inputs.filter(p => p.type !== 'flow').map(p => `<li><i style="background:${TYPE_COLORS[p.type]}"></i>${esc(p.label || p.name)} <small>${p.type}</small></li>`).join('')}</ul>` : ''}
      ${t.outputs.filter(p => p.type !== 'flow').length ? `<h5>Outputs</h5><ul>${t.outputs.filter(p => p.type !== 'flow').map(p => `<li><i style="background:${TYPE_COLORS[p.type]}"></i>${esc(p.label || p.name)} <small>${p.type}</small></li>`).join('')}</ul>` : ''}
      ${st ? `<h5>Last run</h5><p>${esc(st.state)}${st.ms != null ? ` · ${st.ms} ms` : ''}${st.error ? ' — ' + esc(st.error) : ''}</p>` : ''}
      ${o?._report?.text ? `<p class="ag-ne-rep">${esc(o._report.text).slice(0, 600)}</p>` : ''}`;
  }

  // ---------------------------------------------------------------- graph
  load(tpl) {
    this.graph = {
      nodes: (tpl?.nodes || []).filter(n => this.types.has(n.type)),
      wires: tpl?.wires || [],
      groups: Array.isArray(tpl?.groups) ? tpl.groups.map(g => ({ ...g })) : [],
      view: tpl?.view || { x: 40, y: 40, k: 1 },
    };
    const ids = new Set(this.graph.nodes.map(n => n.id));
    this.graph.wires = this.graph.wires.filter(w => ids.has(w.from[0]) && ids.has(w.to[0]));
    this.outputs.clear(); this.state.clear(); this.sel.clear();
    this.fitGroups();
    this.render();
  }
  toJSON() {
    return {
      nodes: this.graph.nodes.map(n => ({ id: n.id, type: n.type, x: Math.round(n.x), y: Math.round(n.y), ...(n.groupId ? { groupId: n.groupId } : {}), values: n.values })),
      wires: this.graph.wires,
      groups: (this.graph.groups || []).map(g => ({ ...g })),
      view: this.graph.view,
    };
  }
  changed() { this.onChange?.(this.toJSON()); }
  addNode(type, at, values = {}, groupId = null) {
    const t = this.types.get(type); if (!t) return null;
    const v = {}; for (const p of t.inputs) if (p.field && p.def !== undefined) v[p.name] = p.def;
    const n = { id: newId(), type, x: at.x, y: at.y, ...(groupId ? { groupId } : {}), values: { ...v, ...values } };
    this.graph.nodes.push(n); this.sel = new Set([n.id]);
    this.fitGroups();
    this.render(); this.changed(); this.info(t, n);
    return n;
  }
  ensureGroup(role) {
    const meta = PROCESS_GROUPS[role] || PROCESS_GROUPS.scenario;
    this.graph.groups = this.graph.groups || [];
    let g = this.graph.groups.find(x => x.role === role);
    if (!g) {
      g = { id: 'grp_' + role + '_' + (uid++).toString(36), role, title: meta.title, icon: meta.icon, color: meta.color, x: 20, y: 20, w: 300, h: 240 };
      this.graph.groups.push(g);
    }
    return g;
  }
  fitGroups() {
    if (!this.graph.groups?.length) return;
    const els = this.nodesLayer ? [...this.nodesLayer.children] : [];
    const alive = [];
    for (const g of this.graph.groups) {
      const members = this.graph.nodes.filter(n => n.groupId === g.id);
      if (!members.length) continue;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const n of members) {
        const t = this.types.get(n.type);
        const el = els.find(e => e.dataset.id === n.id);
        const w = el?.offsetWidth || (t?.wide ? 280 : 230);
        const h = el?.offsetHeight || Math.max(160, 75 + ((t?.inputs?.length || 2) + (t?.outputs?.length || 1)) * 34);
        x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y);
        x1 = Math.max(x1, n.x + w); y1 = Math.max(y1, n.y + h);
      }
      g.x = Math.round(x0 - 22);
      g.y = Math.round(y0 - 46);
      g.w = Math.round((x1 - x0) + 44);
      g.h = Math.round((y1 - y0) + 70);
      alive.push(g);
    }
    this.graph.groups = alive;
  }
  connect(from, to) {
    const a = this.nodeT(from[0])?.outputs.find(p => p.name === from[1]), b = this.nodeT(to[0])?.inputs.find(p => p.name === to[1]);
    if (!a || !b || from[0] === to[0] || !compatible(a.type, b.type)) return false;
    // one wire into an input (flow inputs may take several)
    if (b.type !== 'flow') this.graph.wires = this.graph.wires.filter(w => !(w.to[0] === to[0] && w.to[1] === to[1]));
    if (this.graph.wires.some(w => w.from[0] === from[0] && w.from[1] === from[1] && w.to[0] === to[0] && w.to[1] === to[1])) return false;
    // no loops
    if (this.reaches(to[0], from[0])) return false;
    this.graph.wires.push({ from, to });
    return true;
  }
  reaches(a, b) { const seen = new Set(), st = [a]; while (st.length) { const x = st.pop(); if (x === b) return true; if (seen.has(x)) continue; seen.add(x); for (const w of this.graph.wires) if (w.from[0] === x) st.push(w.to[0]); } return false; }
  nodeT(id) { const n = this.graph.nodes.find(x => x.id === id); return n && this.types.get(n.type); }
  removeNodes(ids) {
    const s = new Set(ids);
    this.graph.nodes = this.graph.nodes.filter(n => !s.has(n.id));
    this.graph.wires = this.graph.wires.filter(w => !s.has(w.from[0]) && !s.has(w.to[0]));
    for (const id of s) { this.outputs.delete(id); this.state.delete(id); }
    this.fitGroups();
    this.sel.clear(); this.render(); this.changed();
  }
  // Organizes all nodes into visual Process Groups (Scenario -> Directing -> Shooting -> Rendering -> Editing -> Colorist -> Video Output)
  autoGroupByProcess(opts = {}) {
    const res = groupGraphByProcess(this.graph, this.types, opts);
    this.fitGroups();
    this.render();
    this.fitGroups();
    this.renderGroups();
    this.drawWires();
    this.fit();
    return res;
  }
  // Complete Cinema Production Pipeline preset grouped by process with ONE unified Video Output node
  cinemaPipeline(opts = {}) {
    const g = buildCinemaPipelineGraph(this.types, opts);
    this.graph = g;
    this.outputs.clear();
    this.state.clear();
    this.sel.clear();
    this.fitGroups();
    this.render();
    this.fitGroups();
    this.renderGroups();
    this.changed();
    this.fit();
    return this.graph;
  }
  // a plan from the chat (the skills a message ran) as grouped nodes in a chain, ending in one Video Output (or Render/Result)
  fromSteps(steps) {
    const y0 = Math.max(80, ...this.graph.nodes.map(n => n.y + 280)) + (this.graph.nodes.length ? 50 : 0);
    let prev = null, x = 40, lastImg = null, lastVid = null;
    const made = [];
    for (const st of steps) {
      const t = this.types.get('skill:' + st.skill); if (!t) continue;
      const role = processRoleOf(t);
      const grp = this.ensureGroup(role);
      const vals = {};
      for (const p of t.inputs) if (p.field && st.args?.[p.name] !== undefined) vals[p.name] = Array.isArray(st.args[p.name]) && p.objects ? (st.args.targetLabel && !/^\d+ objects?$/.test(st.args.targetLabel) ? st.args.targetLabel.replace(/\s*\(.*$/, '') : '') : st.args[p.name];
      const n = this.addNode(t.type, { x, y: y0 }, vals, grp.id); made.push(n);
      if (prev) this.connect([prev.id, 'out'], [n.id, 'in']);
      if (lastVid && t.inputs.some(p => p.name === 'video' && p.type === 'video')) this.connect([lastVid.id, 'video'], [n.id, 'video']);
      if (t.outputs.some(o => o.name === 'image')) lastImg = n;
      if (t.outputs.some(o => o.name === 'video')) lastVid = n;
      prev = n; x += 310;
    }
    if (prev) {
      const outG = this.ensureGroup('output');
      const outType = lastVid ? 'out.video' : (lastImg ? 'out.render' : 'out.result');
      const out = this.addNode(outType, { x, y: y0 }, {}, outG.id);
      this.connect([prev.id, 'out'], [out.id, 'in']);
      if (lastVid) this.connect([lastVid.id, 'video'], [out.id, 'video']);
      else if (lastImg) this.connect([lastImg.id, 'image'], [out.id, 'image']);
      else this.connect([prev.id, 'result'], [out.id, 'value']);
    }
    this.fitGroups();
    this.render();
    this.fitGroups();
    this.renderGroups();
    this.changed();
    this.fit();
    return made.length;
  }
  starter() {
    const r = this.canvas.getBoundingClientRect(), c = this.toGraph(r.left + 40, r.top + 60);
    const p = this.addNode('prompt', { x: c.x, y: c.y }, { text: 'golden hour' });
    const s = this.addNode('skill:render.passes', { x: c.x + 330, y: c.y });
    const l = this.addNode('look', { x: c.x + 640, y: c.y + 40 }, { look: 'photoreal' });
    const o = this.addNode('out.render', { x: c.x + 940, y: c.y });
    this.connect([p.id, 'out'], [s.id, 'in']); this.connect([s.id, 'out'], [o.id, 'in']); this.connect([s.id, 'image'], [l.id, 'image']); this.connect([l.id, 'image'], [o.id, 'image']);
    this.render(); this.changed(); this.fit();
  }
  tidy() {
    const ns = this.graph.nodes, depth = new Map();
    const d = id => { if (depth.has(id)) return depth.get(id); depth.set(id, 0); const ins = this.graph.wires.filter(w => w.to[0] === id); const v = ins.length ? 1 + Math.max(...ins.map(w => d(w.from[0]))) : 0; depth.set(id, v); return v; };
    const cols = new Map();
    for (const n of ns) { const k = d(n.id); if (!cols.has(k)) cols.set(k, []); cols.get(k).push(n); }
    for (const [k, list] of cols) list.forEach((n, i) => { n.x = 40 + k * 320; n.y = 70 + i * 250; });
    this.fitGroups();
    this.render(); this.fit();
  }

  // ---------------------------------------------------------------- drawing
  toGraph(cx, cy) { const r = this.canvas.getBoundingClientRect(), v = this.graph.view; return { x: (cx - r.left - v.x) / v.k, y: (cy - r.top - v.y) / v.k }; }
  applyView() { const v = this.graph.view; this.layer.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`; this.drawWires(); this.canvas.style.setProperty('--grid', `${24 * v.k}px`); this.canvas.style.backgroundPosition = `${v.x}px ${v.y}px`; }
  fit() {
    const ns = this.graph.nodes; if (!ns.length) { this.graph.view = { x: 40, y: 40, k: 1 }; this.applyView(); return; }
    const els = [...this.nodesLayer.children];
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const n of ns) { const el = els.find(e => e.dataset.id === n.id); const w = el?.offsetWidth || 240, h = el?.offsetHeight || 160; x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + w); y1 = Math.max(y1, n.y + h); }
    for (const g of (this.graph.groups || [])) { x0 = Math.min(x0, g.x); y0 = Math.min(y0, g.y); x1 = Math.max(x1, g.x + g.w); y1 = Math.max(y1, g.y + g.h); }
    const r = this.canvas.getBoundingClientRect(), k = Math.max(0.18, Math.min(1.2, Math.min((r.width - 60) / (x1 - x0 || 1), (r.height - 60) / (y1 - y0 || 1))));
    this.graph.view = { k, x: (r.width - (x1 - x0) * k) / 2 - x0 * k, y: (r.height - (y1 - y0) * k) / 2 - y0 * k };
    this.applyView();
  }
  renderGroups() {
    if (!this.groupsLayer) return;
    this.groupsLayer.replaceChildren();
    for (const g of (this.graph.groups || [])) {
      const el = document.createElement('div');
      el.className = 'ag-group';
      el.dataset.gid = g.id;
      el.style.cssText = `left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px;--grp:${g.color || '#6366f1'}`;
      el.innerHTML = `<div class="ag-group-h" data-gdrag="${esc(g.id)}"><span>${esc(g.icon || '▣')}</span><b>${esc(g.title || g.role)}</b></div>`;
      this.groupsLayer.append(el);
    }
  }
  render() {
    this.renderGroups();
    this.nodesLayer.replaceChildren();
    this.$('.ag-ne-empty').hidden = this.graph.nodes.length > 0;
    for (const n of this.graph.nodes) this.nodesLayer.append(this.nodeEl(n));
    this.applyView();
  }
  nodeEl(n) {
    const t = this.types.get(n.type), c = CATEGORIES.find(x => x.id === t.cat) || { color: '#94a3b8', icon: '•' };
    const el = document.createElement('div');
    el.className = 'ag-node' + (this.sel.has(n.id) ? ' sel' : '') + (t.output ? ' out' : '') + (t.wide ? ' wide' : '');
    el.dataset.id = n.id; el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; el.style.setProperty('--cat', c.color);
    const st = this.state.get(n.id);
    if (st) el.dataset.state = st.state;
    const wired = new Set(this.graph.wires.filter(w => w.to[0] === n.id).map(w => w.to[1]));
    const flowIn = t.inputs.find(p => p.type === 'flow'), flowOuts = t.outputs.filter(p => p.type === 'flow');
    el.innerHTML = `<div class="ag-node-h" data-drag>${flowIn ? `<span class="ag-port in flow" data-port="${flowIn.name}" data-dir="in" data-type="flow" title="Run after"></span>` : ''}<span class="ag-node-ic">${esc(c.icon)}</span><b>${esc(t.name)}</b><span class="ag-node-st"></span><button type="button" class="ag-node-x" title="Remove this node" aria-label="Remove ${esc(t.name)}">×</button>${flowOuts.map(p => `<span class="ag-port out flow" data-port="${p.name}" data-dir="out" data-type="flow" title="${esc(p.label || 'Then')}"></span>`).join('')}</div>
      ${flowOuts.length > 1 ? `<div class="ag-node-flows">${flowOuts.map(p => `<span>${esc(p.label)}</span>`).join('')}</div>` : ''}
      <div class="ag-node-prog"><i></i></div>
      <div class="ag-node-b"></div>`;
    const body = el.querySelector('.ag-node-b');
    for (const p of t.inputs) {
      if (p.type === 'flow') continue;
      const row = document.createElement('div'); row.className = 'ag-row';
      row.innerHTML = `<span class="ag-port in" data-port="${p.name}" data-dir="in" data-type="${p.type}" style="--pc:${TYPE_COLORS[p.type]}" title="${esc(p.type)}"></span><label>${esc(p.label || p.name)}</label>`;
      if (p.field && !wired.has(p.name)) row.append(this.field(n, p));
      else if (wired.has(p.name)) row.insertAdjacentHTML('beforeend', '<span class="ag-wired">wired</span>');
      body.append(row);
    }
    for (const p of t.outputs) {
      if (p.type === 'flow') continue;
      const row = document.createElement('div'); row.className = 'ag-row out';
      row.innerHTML = `<label>${esc(p.label || p.name)}</label><span class="ag-port out" data-port="${p.name}" data-dir="out" data-type="${p.type}" style="--pc:${TYPE_COLORS[p.type]}" title="${esc(p.type)}"></span>`;
      body.append(row);
    }
    const view = document.createElement('div'); view.className = 'ag-node-view'; body.append(view);
    this.showOutput(n, el);
    el.querySelector('.ag-node-x').onclick = e => { e.stopPropagation(); this.removeNodes([n.id]); };
    el.addEventListener('pointerdown', e => { if (e.target.closest('input,select,textarea,button,.ag-port,video')) return; if (!e.shiftKey && !this.sel.has(n.id)) this.sel = new Set([n.id]); else if (e.shiftKey) this.sel.has(n.id) ? this.sel.delete(n.id) : this.sel.add(n.id); this.nodesLayer.querySelectorAll('.ag-node').forEach(x => x.classList.toggle('sel', this.sel.has(x.dataset.id))); this.info(t, n); });
    return el;
  }
  field(n, p) {
    let f;
    const set = v => { n.values[p.name] = v; this.changed(); };
    if (p.field === 'textarea') { f = document.createElement('textarea'); f.rows = 3; f.value = n.values[p.name] ?? ''; f.oninput = () => set(f.value); }
    else if (p.field === 'choice') { f = document.createElement('select'); for (const o of p.options || []) f.append(new Option(o === '' ? '—' : o, o)); f.value = n.values[p.name] ?? p.def ?? ''; f.onchange = () => set(f.value); }
    else if (p.field === 'bool') { f = document.createElement('input'); f.type = 'checkbox'; f.checked = !!n.values[p.name]; f.onchange = () => set(f.checked); }
    else if (p.field === 'color') { f = document.createElement('input'); f.type = 'color'; f.value = /^#[0-9a-f]{6}$/i.test(n.values[p.name] || '') ? n.values[p.name] : '#ffffff'; f.oninput = () => set(f.value); }
    else if (p.field === 'number') { f = document.createElement('input'); f.type = 'text'; f.inputMode = 'decimal'; f.value = n.values[p.name] ?? ''; f.placeholder = p.min != null ? `${p.min}…${p.max ?? ''}` : ''; f.oninput = () => set(f.value); }
    else { f = document.createElement('input'); f.type = 'text'; f.value = Array.isArray(n.values[p.name]) ? n.values[p.name].join(', ') : (n.values[p.name] ?? ''); if (p.objects) f.placeholder = 'names, or empty: selection'; f.oninput = () => set(f.value); }
    f.className = 'ag-field'; f.setAttribute('aria-label', p.label || p.name); f.dataset.noUndo = '';
    f.addEventListener('keydown', e => e.stopPropagation());
    return f;
  }
  showOutput(n, el = this.nodesLayer.querySelector(`.ag-node[data-id="${n.id}"]`)) {
    if (!el) return;
    const t = this.types.get(n.type), o = this.outputs.get(n.id), st = this.state.get(n.id), view = el.querySelector('.ag-node-view');
    el.dataset.state = st?.state || '';
    el.querySelector('.ag-node-st').textContent = st ? ({ running: '…', done: '✓', error: '✗', skipped: '–', waiting: '◷' }[st.state] || '') : '';
    el.querySelector('.ag-node-prog i').style.width = st?.state === 'running' ? `${Math.round((st.p || 0.1) * 100)}%` : st?.state === 'done' ? '100%' : '0';
    view.replaceChildren();
    if (st?.state === 'error') { view.innerHTML = `<p class="ag-err">${esc(st.error)}</p>`; return; }
    if (st?.state === 'running' && st.msg) view.innerHTML = `<p class="ag-muted">${esc(st.msg)}</p>`;
    if (!o) return;
    if (o._note) view.insertAdjacentHTML('beforeend', `<p class="ag-muted">${esc(o._note)}</p>`);
    const show = t.output ? o._show : null;
    if (t.type === 'out.video' || show?._isVideoOutput) { this.videoOutputView(view, show || o.video); return; }
    if (t.type === 'out.render' || (show && (show.data || show.passes))) { this.thumb(view, show); return; }
    if (t.type === 'out.result') { view.append(resultView(show)); return; }
    if (t.type === 'out.value' || t.type === 'out.text') { view.innerHTML = `<pre class="ag-val">${esc(valueText(show))}</pre>`; return; }
    if (o._report?.text && !t.output) view.insertAdjacentHTML('beforeend', `<p class="ag-node-rep">${esc(o._report.text).slice(0, 220)}</p>`);
    if (o.image && !t.output) this.thumb(view, o.image, true);
  }
  videoOutputView(view, vid) {
    if (!vid || (!vid.url && !vid.blob)) {
      view.innerHTML = '<p class="ag-muted">No final video rendered yet. Connect Shooting/Editing/Rendering and press ▶ Run.</p>';
      return;
    }
    let src = vid.url || '';
    if (!src && vid.blob && typeof URL !== 'undefined' && URL.createObjectURL) src = URL.createObjectURL(vid.blob);
    const card = document.createElement('div');
    card.className = 'ag-vid-node';
    card.innerHTML = `
      ${src ? `<video controls playsinline preload="metadata" src="${esc(src)}"></video>` : '<div class="ag-muted">Video blob ready</div>'}
      <div class="ag-vid-meta">${esc(vid.label || 'Final Video')} · ${vid.width || 1280}×${vid.height || 720} @ ${vid.fps || 30}fps · ${Number(vid.duration || 0).toFixed(1)}s</div>
      <div class="ag-vid-acts">
        <button type="button" class="ag-btn primary" data-vsave="pc">Save to PC</button>
        <button type="button" class="ag-btn" data-vsave="system">System</button>
        <button type="button" class="ag-btn" data-vsave="content">Content (HTML)</button>
        <button type="button" class="ag-btn" data-vsave="loading">Loading</button>
      </div>`;
    card.querySelectorAll('[data-vsave]').forEach(btn => {
      btn.onclick = async e => {
        e.stopPropagation();
        const dest = btn.dataset.vsave;
        btn.disabled = true;
        try {
          const r = await this.ctxFor().runSkill('video.approve.save', { destination: dest, draftId: vid.draftId });
          this.flash(r?.text || `Saved (${dest})`);
        } catch (err) {
          this.flash(err?.message || 'Save failed');
        } finally {
          btn.disabled = false;
        }
      };
    });
    view.append(card);
  }
  thumb(view, img, small = false) {
    if (!img) { view.innerHTML = '<p class="ag-muted">No picture yet.</p>'; return; }
    const fig = document.createElement('button'); fig.type = 'button'; fig.className = 'ag-thumb' + (small ? ' small' : ''); fig.title = 'Open with its passes';
    const im = document.createElement('img'); im.alt = img.label || 'render';
    if (img.data) { const c = document.createElement('canvas'); c.width = img.data.width; c.height = img.data.height; c.getContext('2d').putImageData(img.data, 0, 0); im.src = c.toDataURL('image/jpeg', 0.85); }
    else if (img.passes?.length) { const p = img.passes.find(x => x.name === 'beauty') || img.passes[0]; im.src = passUrl(p.rid, p.name); }
    fig.append(im);
    const passes = img.passes || img.basis?.passes || [];
    if (!small) fig.insertAdjacentHTML('beforeend', `<span class="ag-thumb-l">${esc(img.label || 'Image')}${passes.length ? ` · ${passes.length} passes` : ''}</span>`);
    fig.onclick = () => this.openImage?.(img);
    view.append(fig);
  }

  drawWires(temp = null) {
    const svg = this.svg, v = this.graph.view, cr = this.canvas.getBoundingClientRect();
    const pos = (id, port, dir) => {
      const el = this.nodesLayer.querySelector(`.ag-node[data-id="${id}"] .ag-port[data-dir="${dir}"][data-port="${port}"]`);
      if (!el) { const n = this.graph.nodes.find(x => x.id === id); return n ? { x: n.x * v.k + v.x, y: n.y * v.k + v.y } : { x: 0, y: 0 }; }
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2 - cr.left, y: r.top + r.height / 2 - cr.top };
    };
    const path = (a, b) => { const dx = Math.max(40, Math.abs(b.x - a.x) * 0.5); return `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`; };
    let html = '';
    for (const w of this.graph.wires) {
      const t = this.nodeT(w.from[0])?.outputs.find(p => p.name === w.from[1])?.type || 'any';
      const live = this.state.get(w.from[0])?.state === 'done' && this.state.get(w.to[0])?.state === 'running';
      html += `<path class="ag-wire${t === 'flow' ? ' flow' : ''}${live ? ' live' : ''}" d="${path(pos(w.from[0], w.from[1], 'out'), pos(w.to[0], w.to[1], 'in'))}" stroke="${TYPE_COLORS[t]}" data-w="${this.graph.wires.indexOf(w)}"/>`;
    }
    if (temp) html += `<path class="ag-wire temp" d="${path(temp.a, temp.b)}" stroke="${TYPE_COLORS[temp.type] || '#fff'}"/>`;
    svg.innerHTML = html;
  }

  interactions() {
    const cv = this.canvas;
    let drag = null;
    cv.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/x-ag-node')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    cv.addEventListener('drop', e => { const type = e.dataTransfer.getData('text/x-ag-node'); if (!type) return; e.preventDefault(); const p = this.toGraph(e.clientX - 20, e.clientY - 14); this.addNode(type, p); });
    cv.addEventListener('pointerdown', e => {
      const port = e.target.closest('.ag-port');
      if (port) {
        e.preventDefault(); e.stopPropagation();
        const nid = port.closest('.ag-node').dataset.id, dir = port.dataset.dir, name = port.dataset.port;
        if (dir === 'in') {
          const w = this.graph.wires.find(x => x.to[0] === nid && x.to[1] === name);
          if (!w) return;
          this.graph.wires.splice(this.graph.wires.indexOf(w), 1);
          drag = { kind: 'wire', from: w.from, type: this.nodeT(w.from[0]).outputs.find(p => p.name === w.from[1]).type };
          this.render();
        } else drag = { kind: 'wire', from: [nid, name], type: port.dataset.type };
        const r = this.nodesLayer.querySelector(`.ag-node[data-id="${drag.from[0]}"] .ag-port[data-dir="out"][data-port="${drag.from[1]}"]`).getBoundingClientRect(), cr = cv.getBoundingClientRect();
        drag.a = { x: r.left + r.width / 2 - cr.left, y: r.top + r.height / 2 - cr.top };
        cv.setPointerCapture(e.pointerId);
        cv.classList.add('wiring'); cv.dataset.wiring = drag.type;
        return;
      }
      const gHead = e.target.closest('[data-gdrag]');
      if (gHead) {
        const gid = gHead.dataset.gdrag;
        const g = (this.graph.groups || []).find(x => x.id === gid);
        if (g) {
          const members = this.graph.nodes.filter(n => n.groupId === gid);
          drag = { kind: 'moveGroup', g, gx: g.x, gy: g.y, x: e.clientX, y: e.clientY, start: members.map(n => [n, n.x, n.y]) };
          cv.setPointerCapture(e.pointerId);
          return;
        }
      }
      const head = e.target.closest('[data-drag]');
      if (head && !e.target.closest('button')) {
        const ids = [...this.sel];
        drag = { kind: 'move', x: e.clientX, y: e.clientY, start: ids.map(id => { const n = this.graph.nodes.find(x => x.id === id); return [n, n.x, n.y]; }) };
        cv.setPointerCapture(e.pointerId);
        return;
      }
      if (e.target.closest('.ag-node')) return;
      if (e.button === 0 || e.button === 1) {
        drag = { kind: 'pan', x: e.clientX, y: e.clientY, vx: this.graph.view.x, vy: this.graph.view.y, moved: false };
        cv.setPointerCapture(e.pointerId); cv.classList.add('panning');
      }
    });
    cv.addEventListener('pointermove', e => {
      if (!drag) return;
      if (drag.kind === 'pan') { drag.moved = drag.moved || Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 3; this.graph.view.x = drag.vx + e.clientX - drag.x; this.graph.view.y = drag.vy + e.clientY - drag.y; this.applyView(); }
      else if (drag.kind === 'moveGroup') {
        const k = this.graph.view.k, dx = (e.clientX - drag.x) / k, dy = (e.clientY - drag.y) / k;
        drag.g.x = drag.gx + dx; drag.g.y = drag.gy + dy;
        const gel = this.groupsLayer?.querySelector(`.ag-group[data-gid="${drag.g.id}"]`);
        if (gel) { gel.style.left = drag.g.x + 'px'; gel.style.top = drag.g.y + 'px'; }
        for (const [n, x, y] of drag.start) { n.x = x + dx; n.y = y + dy; const el = this.nodesLayer.querySelector(`.ag-node[data-id="${n.id}"]`); if (el) { el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; } }
        this.drawWires();
      }
      else if (drag.kind === 'move') { const k = this.graph.view.k; for (const [n, x, y] of drag.start) { n.x = x + (e.clientX - drag.x) / k; n.y = y + (e.clientY - drag.y) / k; const el = this.nodesLayer.querySelector(`.ag-node[data-id="${n.id}"]`); if (el) { el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; } } this.fitGroups(); this.renderGroups(); this.drawWires(); }
      else if (drag.kind === 'wire') { const cr = cv.getBoundingClientRect(); this.drawWires({ a: drag.a, b: { x: e.clientX - cr.left, y: e.clientY - cr.top }, type: drag.type }); }
    });
    const end = e => {
      if (!drag) return;
      const d = drag; drag = null;
      cv.classList.remove('wiring', 'panning'); delete cv.dataset.wiring;
      if (d.kind === 'wire') {
        const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.ag-port[data-dir="in"]');
        if (el) { const ok = this.connect(d.from, [el.closest('.ag-node').dataset.id, el.dataset.port]); if (!ok) this.flash('Those two do not fit together.'); }
        this.render(); this.changed();
      } else if (d.kind === 'move' || d.kind === 'moveGroup') { this.fitGroups(); this.renderGroups(); this.drawWires(); this.changed(); }
      else if (d.kind === 'pan') { if (!d.moved) { this.sel.clear(); this.nodesLayer.querySelectorAll('.ag-node.sel').forEach(x => x.classList.remove('sel')); } this.changed(); }
    };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', e => {
      if (e.target.closest('textarea, select') && !e.ctrlKey) return;
      e.preventDefault();
      const v = this.graph.view, r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      const k = Math.max(0.2, Math.min(2.2, v.k * Math.exp(-e.deltaY * 0.0015)));
      v.x = mx - (mx - v.x) * k / v.k; v.y = my - (my - v.y) * k / v.k; v.k = k;
      this.applyView();
      clearTimeout(this._wheelSave); this._wheelSave = setTimeout(() => this.changed(), 400);
    }, { passive: false });
    cv.addEventListener('keydown', e => {
      if (e.target.closest('input,textarea,select')) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel.size) { e.preventDefault(); this.removeNodes([...this.sel]); }
      if (e.key.toLowerCase() === 'd' && (e.ctrlKey || e.metaKey) && this.sel.size) {
        e.preventDefault();
        const made = [];
        for (const id of this.sel) { const n = this.graph.nodes.find(x => x.id === id); const c = { id: newId(), type: n.type, x: n.x + 30, y: n.y + 30, values: JSON.parse(JSON.stringify(n.values)) }; this.graph.nodes.push(c); made.push(c.id); }
        this.sel = new Set(made); this.render(); this.changed();
      }
      if (e.key.toLowerCase() === 'f') { e.preventDefault(); this.fit(); }
    });
    new ResizeObserver(() => this.drawWires()).observe(cv);
  }
  flash(t) { const s = this.$('.ag-ne-status'); s.textContent = t; clearTimeout(this._fl); this._fl = setTimeout(() => { if (!this.running) s.textContent = ''; }, 2600); }

  // ---------------------------------------------------------------- running
  async run() {
    if (this.running) return;
    const ns = this.graph.nodes; if (!ns.length) { this.flash('Add some nodes first.'); return; }
    this.running = true; this.stopRequested = false;
    this.host.querySelector('[data-ne="run"]').disabled = true; this.host.querySelector('[data-ne="stop"]').disabled = false;
    this.outputs.clear(); this.state.clear();
    for (const n of ns) this.state.set(n.id, { state: 'waiting' });
    this.render();
    const t0 = performance.now();
    const ctx = this.ctxFor();
    let ok = 0, failed = 0;
    // order: every wire (data and flow) counts
    const indeg = new Map(ns.map(n => [n.id, 0]));
    for (const w of this.graph.wires) indeg.set(w.to[0], (indeg.get(w.to[0]) || 0) + 1);
    const order = [], q = ns.filter(n => !indeg.get(n.id)).sort((a, b) => a.x - b.x || a.y - b.y).map(n => n.id);
    const deg = new Map(indeg);
    while (q.length) { const id = q.shift(); order.push(id); for (const w of this.graph.wires.filter(x => x.from[0] === id)) { deg.set(w.to[0], deg.get(w.to[0]) - 1); if (!deg.get(w.to[0])) q.push(w.to[0]); } }
    const skip = new Set(), loopsDone = new Set();
    const downstream = (id, port) => { const out = new Set(), st = this.graph.wires.filter(w => w.from[0] === id && w.from[1] === port).map(w => w.to[0]); while (st.length) { const x = st.pop(); if (out.has(x)) continue; out.add(x); for (const w of this.graph.wires) if (w.from[0] === x) st.push(w.to[0]); } return out; };
    const runOne = async (id, extra = {}) => {
      const n = ns.find(x => x.id === id), t = this.types.get(n.type);
      // a node waits for the flow before it only if that flow ran (an If's other branch skips it)
      const flowIns = this.graph.wires.filter(w => w.to[0] === id && this.nodeT(w.from[0]).outputs.find(p => p.name === w.from[1])?.type === 'flow');
      if (flowIns.length && flowIns.every(w => skip.has(w.from[0]) || this.outputs.get(w.from[0])?._branch && this.outputs.get(w.from[0])._branch !== w.from[1])) { skip.add(id); this.state.set(id, { state: 'skipped' }); this.showOutput(n); return; }
      const I = { ...n.values };
      for (const w of this.graph.wires.filter(x => x.to[0] === id)) {
        const o = this.outputs.get(w.from[0]); if (!o) continue;
        const p = t.inputs.find(x => x.name === w.to[1]); if (!p || p.type === 'flow') continue;
        let v = o[w.from[1]];
        if (w.from[1] === 'index' && extra.index != null && w.from[0] === extra.loop) v = extra.index;
        if (p.type === 'objects' && v && !Array.isArray(v)) v = v.ids || [];
        if (p.type === 'number' && typeof v === 'string') v = +v;
        I[w.to[1]] = v;
      }
      const st = { state: 'running', p: 0.1, msg: '' };
      this.state.set(id, st); this.showOutput(n); this.drawWires();
      const t1 = performance.now();
      ctx.progress = (msg, p) => { st.msg = msg; st.p = p ?? st.p; this.showOutput(n); };
      try {
        const o = await t.run(I, ctx, n) || {};
        if (o._report && o._report.ok === false) throw new Error(o._report.text || 'It did not work.');
        this.outputs.set(id, o);
        this.state.set(id, { state: 'done', ms: Math.round(performance.now() - t1) }); ok++;
        if (o._branch) for (const x of downstream(id, o._branch === 'yes' ? 'no' : 'yes')) skip.add(x);
      } catch (e) {
        failed++;
        this.state.set(id, { state: 'error', error: e.message || String(e), ms: Math.round(performance.now() - t1) });
        for (const w of this.graph.wires.filter(x => x.from[0] === id)) for (const y of [w.to[0], ...downstream(w.to[0], null)]) skip.add(y);
      }
      this.showOutput(n); this.drawWires();
    };
    // nodes hanging on a Repeat's "each" run in the loop, not on their own
    const inLoop = new Map();
    for (const n of ns) if (n.type === 'repeat') for (const x of downstream(n.id, 'each')) inLoop.set(x, n.id);
    try {
      for (const id of order) {
        if (this.stopRequested) break;
        if (skip.has(id)) { this.state.set(id, { state: 'skipped' }); this.showOutput(ns.find(x => x.id === id)); continue; }
        if (inLoop.has(id) && !loopsDone.has(id)) continue;
        await runOne(id);
        const n = ns.find(x => x.id === id);
        if (n.type === 'repeat' && this.outputs.get(id)) {
          const times = this.outputs.get(id)._repeat, body = order.filter(x => inLoop.get(x) === id);
          for (let i = 0; i < times && !this.stopRequested; i++) { this.flash(`Repeat ${i + 1} of ${times}`); for (const b of body) { this.outputs.get(id).index = i; await runOne(b, { index: i, loop: id }); } }
          body.forEach(b => loopsDone.add(b));
        }
      }
    } finally {
      for (const n of ns) if (this.state.get(n.id)?.state === 'waiting') { this.state.set(n.id, { state: 'skipped' }); this.showOutput(n); }
      this.running = false;
      this.host.querySelector('[data-ne="run"]').disabled = false; this.host.querySelector('[data-ne="stop"]').disabled = true;
      this.flash(`${this.stopRequested ? 'Stopped' : 'Done'}: ${ok} ran${failed ? `, ${failed} failed` : ''} in ${((performance.now() - t0) / 1000).toFixed(1)} s.`);
      this.drawWires();
      ctx.afterRun?.();
    }
  }
}

function valueText(v) {
  if (v == null) return '—';
  if (typeof v === 'object') { if (v.text) return v.text; try { return JSON.stringify(v, (k, x) => (x instanceof ImageData ? `[image ${x.width}×${x.height}]` : x), 2).slice(0, 1200); } catch (e) { return String(v); } }
  return String(v);
}
export function resultView(r) {
  const box = document.createElement('div'); box.className = 'ag-res';
  if (!r) { box.innerHTML = '<p class="ag-muted">Nothing yet.</p>'; return box; }
  const list = r.results || (r.text || r.changes ? [r] : []);
  if (!list.length) { box.innerHTML = `<pre class="ag-val">${esc(valueText(r))}</pre>`; return box; }
  for (const x of list) {
    const d = document.createElement('div'); d.className = 'ag-res-i' + (x.ok === false ? ' bad' : '');
    d.innerHTML = `<b>${x.ok === false ? '✗' : '✓'} ${esc(x.name || 'Step')}</b>${x.ms != null ? `<small>${x.ms} ms</small>` : ''}<p>${esc(x.text || '')}</p>${(x.changes || []).length ? `<table>${x.changes.map(c => `<tr><td>${esc(c.what)}</td><td>${esc(c.from)}</td><td>→</td><td>${esc(c.to)}</td></tr>`).join('')}</table>` : ''}`;
    box.append(d);
  }
  return box;
}
