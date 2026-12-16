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

const TYPE_COLORS = { flow: '#e2e8f0', objects: '#38bdf8', image: '#f472b6', number: '#a3e635', text: '#fbbf24', color: '#fb7185', bool: '#c084fc', any: '#94a3b8' };
const compatible = (a, b) => a === b || a === 'any' || b === 'any' || (a === 'number' && b === 'text') || (a === 'bool' && b === 'number');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let uid = 0;
const newId = () => 'n' + Date.now().toString(36) + (uid++).toString(36);

// ------------------------------------------------------------------ the node types
// a type: {type, cat, name, summary, inputs: [{name, type, label, field?, def, options, min, max, step}], outputs: [{name, type, label}], run(inputs, ctx, node)}
function nativeTypes() {
  const T = [];
  const add = t => T.push(t);
  const num = (name, label, def = 0, more = {}) => ({ name, type: 'number', label, field: 'number', def, ...more });
  // prompts
  add({ type: 'prompt', cat: 'prompts', name: 'Prompt', summary: 'A sentence for the agent, run as if typed in the chat (“make the chairs 20% bigger and render it warm”). Its {names} are filled from inputs or variables.', wide: true,
    inputs: [{ name: 'in', type: 'flow' }, { name: 'text', type: 'text', label: 'Prompt', field: 'textarea', def: 'render the view' }, { name: 'a', type: 'any', label: '{a}' }, { name: 'b', type: 'any', label: '{b}' }],
    outputs: [{ name: 'out', type: 'flow' }, { name: 'result', type: 'any', label: 'Result' }, { name: 'image', type: 'image', label: 'Image' }, { name: 'objects', type: 'objects', label: 'Objects' }, { name: 'text', type: 'text', label: 'Reply' }],
    async run(I, ctx) {
      const vars = ctx.memory.allVariables();
      const text = String(I.text || '').replace(/\{(\w+)\}/g, (m, k) => { const v = k === 'a' ? I.a : k === 'b' ? I.b : vars[k.toLowerCase()]; return v == null ? m : typeof v === 'object' ? (v.label || JSON.stringify(v)) : String(v); });
      const r = await ctx.ask(text, { node: true });
      const img = [...(r.results || [])].reverse().find(x => x.image)?.image || null;
      const objs = [...(r.results || [])].reverse().find(x => x.focus?.length)?.focus || ctx.memory.focus;
      return { result: r, image: img ? { ...img, kind: 'render' } : null, objects: objs, text: (r.results || []).map(x => x.text).join('\n'), _report: r };
    } });
  add({ type: 'text', cat: 'prompts', name: 'Text', summary: 'A piece of text.', inputs: [{ name: 'value', type: 'text', label: 'Text', field: 'textarea', def: '' }], outputs: [{ name: 'value', type: 'text', label: 'Text' }], run: I => ({ value: String(I.value ?? '') }) });
  add({ type: 'join', cat: 'prompts', name: 'Join text', summary: 'Joins texts with a separator.', inputs: [{ name: 'a', type: 'text', label: 'A', field: 'text' }, { name: 'b', type: 'text', label: 'B', field: 'text' }, { name: 'sep', type: 'text', label: 'Between', field: 'text', def: ' ' }], outputs: [{ name: 'value', type: 'text', label: 'Text' }], run: I => ({ value: [I.a, I.b].filter(x => x != null && x !== '').join(I.sep ?? ' ') }) });
  // variables
  add({ type: 'number', cat: 'variables', name: 'Number', summary: 'A number (or a sum like 2 * width).', inputs: [{ name: 'value', type: 'text', label: 'Value', field: 'text', def: '1' }], outputs: [{ name: 'value', type: 'number', label: 'Number' }], run: (I, ctx) => ({ value: +evaluate(I.value, ctx.memory.allVariables()) || 0 }) });
  add({ type: 'bool', cat: 'variables', name: 'On / off', summary: 'True or false.', inputs: [{ name: 'value', type: 'bool', label: 'On', field: 'bool', def: true }], outputs: [{ name: 'value', type: 'bool', label: 'Value' }], run: I => ({ value: !!I.value }) });
  add({ type: 'color', cat: 'variables', name: 'Colour', summary: 'A colour.', inputs: [{ name: 'value', type: 'color', label: 'Colour', field: 'color', def: '#d9a066' }], outputs: [{ name: 'value', type: 'color', label: 'Colour' }], run: I => ({ value: I.value || '#ffffff' }) });
  add({ type: 'objects', cat: 'variables', name: 'Objects', summary: 'Objects of the scene by name, type or group (“chairs”, “the biggest table”, “everything”), or the selection when empty.', inputs: [{ name: 'names', type: 'text', label: 'Which', field: 'text', def: '' }], outputs: [{ name: 'ids', type: 'objects', label: 'Objects' }, { name: 'count', type: 'number', label: 'Count' }],
    run(I, ctx) {
      const t = String(I.names || '').trim();
      if (!t) { const ids = [...(window.rtaSceneAPI?.selectedIds || [])]; return { ids, count: ids.length, _note: ids.length + ' selected' }; }
      const p = parse('select ' + t, { vocab: ctx.K.vocab, isName: w => ctx.K.isName(w) }), f = p.clauses[0];
      const r = resolveTargets(f?.target || null, f, ctx);
      return { ids: r.ids, count: r.ids.length, _note: r.label };
    } });
  add({ type: 'selection', cat: 'variables', name: 'Selection', summary: 'The objects selected now.', inputs: [{ name: 'in', type: 'flow' }], outputs: [{ name: 'out', type: 'flow' }, { name: 'ids', type: 'objects', label: 'Objects' }, { name: 'count', type: 'number', label: 'Count' }], run: () => { const ids = [...(window.rtaSceneAPI?.selectedIds || [])]; return { ids, count: ids.length }; } });
  add({ type: 'getvar', cat: 'variables', name: 'Get variable', summary: 'Reads a value stored in this chat (or its parents).', inputs: [{ name: 'name', type: 'text', label: 'Name', field: 'text', def: 'width' }], outputs: [{ name: 'value', type: 'any', label: 'Value' }], run: (I, ctx) => ({ value: ctx.memory.variable(I.name) }) });
  add({ type: 'setvar', cat: 'variables', name: 'Set variable', summary: 'Stores a value in this chat under a name; child chats see it.', inputs: [{ name: 'in', type: 'flow' }, { name: 'name', type: 'text', label: 'Name', field: 'text', def: 'width' }, { name: 'value', type: 'any', label: 'Value', field: 'text', def: '' }], outputs: [{ name: 'out', type: 'flow' }, { name: 'value', type: 'any', label: 'Value' }],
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
  // colour & image
  const imgIn = { name: 'image', type: 'image', label: 'Image' }, imgOut = [{ name: 'image', type: 'image', label: 'Image' }];
  add({ type: 'adjust', cat: 'color', name: 'Adjust image', summary: 'Exposure, contrast, saturation, warmth, clarity, sharpen, bloom, vignette on a picture.', inputs: [imgIn, num('exposure', 'Exposure (EV)', 0, { step: 0.05, min: -4, max: 4 }), num('contrast', 'Contrast', 0, { step: 0.05, min: -1, max: 1 }), num('saturation', 'Saturation', 0, { step: 0.05, min: -1, max: 1 }), num('temperature', 'Warmth', 0, { step: 0.05, min: -1, max: 1 }), num('clarity', 'Clarity', 0, { step: 0.05, min: -1, max: 1 }), num('sharpen', 'Sharpen', 0, { step: 0.05, min: 0, max: 2 }), num('bloom', 'Bloom', 0, { step: 0.05, min: 0, max: 1 }), num('vignette', 'Vignette', 0, { step: 0.05, min: 0, max: 1 })], outputs: imgOut,
    async run(I) {
      const src = await imageOf(I.image); if (!src) throw new Error('No image on the input.');
      let im = src.data;
      if (+I.exposure) im = IO.exposure(im, +I.exposure); if (+I.contrast) im = IO.curves(im, { s: +I.contrast }); if (+I.saturation) im = IO.saturation(im, +I.saturation);
      if (+I.temperature) im = IO.temperature(im, +I.temperature); if (+I.clarity) im = IO.clarity(im, +I.clarity); if (+I.sharpen) im = IO.sharpen(im, +I.sharpen);
      if (+I.bloom) im = IO.bloom(im, +I.bloom); if (+I.vignette) im = IO.vignette(im, +I.vignette);
      return { image: { ...src, data: im, rid: null, label: (src.label || 'Image') + ' · adjusted', basis: src } };
    } });
  add({ type: 'look', cat: 'color', name: 'Look', summary: 'A named grade: ' + Object.values(IO.LOOKS).map(l => l.label).join(', ') + '. Uses the render’s AO and depth passes when it has them.', inputs: [imgIn, { name: 'look', type: 'text', label: 'Look', field: 'choice', options: Object.keys(IO.LOOKS), def: 'enhance' }, num('strength', 'Strength', 1, { step: 0.05, min: 0, max: 2 })], outputs: imgOut,
    async run(I) {
      const src = await imageOf(I.image); if (!src) throw new Error('No image on the input.');
      const passes = await passesOf(src, ['depth', 'ao', 'albedo', 'lighting']);
      const r = IO.applySteps(src.data, IO.LOOKS[I.look]?.steps || [], passes, +I.strength || 1);
      return { image: { ...src, data: r.img, rid: null, label: IO.LOOKS[I.look]?.label || 'Look', basis: src }, _note: r.log.join(' · ') };
    } });
  add({ type: 'blend', cat: 'color', name: 'Blend images', summary: 'Puts B over A: ' + IO.BLEND_MODES.join(', ') + ', with opacity and an optional mask.', inputs: [{ name: 'a', type: 'image', label: 'A (under)' }, { name: 'b', type: 'image', label: 'B (over)' }, { name: 'mask', type: 'image', label: 'Mask' }, { name: 'mode', type: 'text', label: 'Mode', field: 'choice', options: IO.BLEND_MODES, def: 'normal' }, num('opacity', 'Opacity', 0.5, { min: 0, max: 1, step: 0.05 })], outputs: imgOut,
    async run(I) { const a = await imageOf(I.a), b = await imageOf(I.b), m = await imageOf(I.mask); if (!a || !b) throw new Error('Blend needs two images.'); return { image: { ...a, data: IO.blend(a.data, b.data, I.mode, +I.opacity, m?.data), rid: null, label: 'Blend', basis: a } }; } });
  add({ type: 'pass', cat: 'render', name: 'Pick a pass', summary: 'One pass of a render: ' + PASS_ORDER.join(', ') + '.', inputs: [{ name: 'render', type: 'image', label: 'Render' }, { name: 'pass', type: 'text', label: 'Pass', field: 'choice', options: PASS_ORDER, def: 'depth' }], outputs: imgOut,
    async run(I) { const r = I.render; if (!r?.passes) throw new Error('Connect a render.'); const p = r.passes.find(x => x.name === I.pass); if (!p) throw new Error(`That render has no ${I.pass} pass.`); return { image: { kind: 'image', data: await imageDataOf(passUrl(p.rid, p.name)), label: I.pass, rid: null, basis: r } }; } });
  add({ type: 'lastrender', cat: 'render', name: 'Last render', summary: 'The last render of this chat (or its parents).', inputs: [{ name: 'in', type: 'flow' }], outputs: [{ name: 'out', type: 'flow' }, { name: 'render', type: 'image', label: 'Render' }],
    async run(I, ctx) { const rid = [...(ctx.memory.own.renders || [])].pop() || ctx.memory.inherited.map(m => m.renders?.at?.(-1)).find(Boolean); if (!rid) throw new Error('No render yet.'); const meta = await (await fetch('/api/agent/renders/' + rid)).json(); const { renderImageResult } = await import('./skills/render.js'); return { render: { ...(await renderImageResult(meta)), kind: 'render' } }; } });
  add({ type: 'stats', cat: 'analysis', name: 'Image stats', summary: 'Brightness, contrast, saturation, warmth and the main colours of a picture.', inputs: [imgIn], outputs: [{ name: 'brightness', type: 'number', label: 'Brightness' }, { name: 'contrast', type: 'number', label: 'Contrast' }, { name: 'saturation', type: 'number', label: 'Saturation' }, { name: 'color', type: 'color', label: 'Main colour' }, { name: 'stats', type: 'any', label: 'All' }],
    async run(I) { const src = await imageOf(I.image); if (!src) throw new Error('No image.'); const s = IO.stats(src.data); return { brightness: s.brightness, contrast: s.contrast, saturation: s.saturation, color: s.colors[0]?.hex || '#000000', stats: s, _note: `brightness ${Math.round(s.brightness * 100)} %, contrast ${Math.round(s.contrast * 100)} %` }; } });
  // output
  add({ type: 'out.result', cat: 'output', name: 'Result', summary: 'Shows what changed (from → to), the progress and when it is done.', output: true, wide: true, inputs: [{ name: 'in', type: 'flow' }, { name: 'value', type: 'any', label: 'Result' }], outputs: [], run: I => ({ _show: I.value }) });
  add({ type: 'out.render', cat: 'output', name: 'Render view', summary: 'Shows a picture; a click opens it with every pass of its render.', output: true, wide: true, inputs: [{ name: 'in', type: 'flow' }, { name: 'image', type: 'image', label: 'Image' }], outputs: [], run: I => ({ _show: I.image }) });
  add({ type: 'out.value', cat: 'output', name: 'Value', summary: 'Shows a value.', output: true, inputs: [{ name: 'in', type: 'flow' }, { name: 'value', type: 'any', label: 'Value' }], outputs: [], run: I => ({ _show: I.value }) });
  add({ type: 'out.text', cat: 'output', name: 'Say', summary: 'Writes a text into the chat.', output: true, inputs: [{ name: 'in', type: 'flow' }, { name: 'text', type: 'text', label: 'Text', field: 'text', def: 'Done!' }], outputs: [], run: (I, ctx) => { ctx.say?.(String(I.text ?? '')); return { _show: I.text }; } });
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
  for (const p of s.params || []) {
    const type = p.type === 'objects' ? 'objects' : p.type === 'number' ? 'number' : p.type === 'bool' ? 'bool' : p.type === 'color' ? 'color' : p.type === 'image' ? 'image' : 'text';
    const field = p.type === 'objects' ? 'text' : p.type === 'choice' || p.type === 'select' ? 'choice' : p.type === 'list' ? 'text' : p.type === 'bool' ? 'bool' : p.type === 'number' ? 'number' : p.type === 'color' ? 'color' : 'text';
    ins.push({ name: p.name, type, label: p.label || p.name, field, def: p.def ?? (p.type === 'objects' ? '' : undefined), options: p.options, min: p.min, max: p.max, step: p.step, objects: p.type === 'objects' });
  }
  const outs = [{ name: 'out', type: 'flow' }, { name: 'result', type: 'any', label: 'Result' }];
  if (s.cat === 'render' || s.id.startsWith('render.') || s.id === 'dataset.enhance' || s.id === 'goal.run') outs.push({ name: 'image', type: 'image', label: 'Render' });
  if ((s.params || []).some(p => p.type === 'objects') || s.id === 'dataset.model') outs.push({ name: 'objects', type: 'objects', label: 'Objects' });
  return { type: 'skill:' + s.id, skill: s.id, cat: s.cat, name: s.name, summary: s.summary, inputs: ins, outputs: outs,
    async run(I, ctx) {
      const args = {};
      for (const p of s.params || []) {
        let v = I[p.name];
        if (p.type === 'objects') {
          if (Array.isArray(v)) { /* wired ids */ }
          else if (typeof v === 'string' && v.trim()) { const pr = parse('select ' + v, { vocab: ctx.K.vocab, isName: w => ctx.K.isName(w) }); v = resolveTargets(pr.clauses[0]?.target || null, pr.clauses[0], ctx).ids; }
          else v = [...(window.rtaSceneAPI?.selectedIds || [])].length ? [...window.rtaSceneAPI.selectedIds] : ctx.memory.focus;
        }
        if (p.type === 'number' && v !== '' && v != null) v = +evaluate(v, ctx.memory.allVariables());
        if (p.type === 'number' && (v === '' || v == null || Number.isNaN(v))) v = undefined;
        if (p.type === 'list' && typeof v === 'string') v = v.split(/[\s,]+/).filter(Boolean);
        if (v !== undefined) args[p.name] = v;
      }
      if (args.ids) args.targetLabel = args.targetLabel || `${args.ids.length} object${args.ids.length === 1 ? '' : 's'}`;
      const r = await ctx.runSkill(s.id, args);
      return { result: r, image: r.image ? { ...r.image, kind: 'render' } : null, objects: r.focus || args.ids || [], _report: r };
    } };
}

// every node type: the editor's own and one per skill (not the chat's or the Template's own skills)
export function nodeTypeMap(skills) {
  const types = new Map();
  for (const t of nativeTypes()) types.set(t.type, t);
  for (const s of skills.list()) if (s.run && s.cat !== 'chat' && s.cat !== 'template') types.set('skill:' + s.id, skillType(s));
  return types;
}

// ------------------------------------------------------------------ the editor
export class NodeEditor {
  constructor(host, { skills, ctxFor, onChange, openImage }) {
    this.host = host; this.skills = skills; this.ctxFor = ctxFor; this.onChange = onChange; this.openImage = openImage;
    this.types = nodeTypeMap(skills);
    this.graph = { nodes: [], wires: [], view: { x: 40, y: 40, k: 1 } };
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
            <button class="ag-btn danger" data-ne="clear" title="Remove every node">Clear</button>
            <span class="ag-ne-status" aria-live="polite"></span>
          </div>
          <div class="ag-ne-canvas" tabindex="0" aria-label="Node canvas: drag the background to move, wheel to zoom, Delete removes the chosen nodes">
            <svg class="ag-ne-wires"></svg>
            <div class="ag-ne-layer"></div>
            <div class="ag-ne-empty"><p>Drag nodes here from the left, or press <b>+ Starter</b>.<br>A chat answer’s <b>Open as nodes</b> lays out what it did.</p></div>
          </div>
        </div>
        <aside class="ag-ne-info"><div class="ag-ne-info-b">Choose a node to see what it does.</div></aside>
      </div>`;
    this.$ = s => h.querySelector(s);
    this.canvas = this.$('.ag-ne-canvas'); this.layer = this.$('.ag-ne-layer'); this.svg = this.$('.ag-ne-wires');
    this.library();
    this.$('.ag-ne-find').addEventListener('input', () => this.library());
    h.querySelector('[data-ne="run"]').onclick = () => this.run();
    h.querySelector('[data-ne="stop"]').onclick = () => { this.stopRequested = true; };
    h.querySelector('[data-ne="fit"]').onclick = () => this.fit();
    h.querySelector('[data-ne="tidy"]').onclick = () => { this.tidy(); this.changed(); };
    h.querySelector('[data-ne="starter"]').onclick = () => this.starter();
    h.querySelector('[data-ne="clear"]').onclick = () => { if (!this.graph.nodes.length || confirm('Remove every node of this template?')) { this.graph.nodes = []; this.graph.wires = []; this.outputs.clear(); this.state.clear(); this.render(); this.changed(); } };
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
      const det = document.createElement('details'); det.className = 'ag-ne-cat'; det.open = !!q || ['prompts', 'output'].includes(cid);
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
    this.graph = { nodes: (tpl?.nodes || []).filter(n => this.types.has(n.type)), wires: tpl?.wires || [], view: tpl?.view || { x: 40, y: 40, k: 1 } };
    const ids = new Set(this.graph.nodes.map(n => n.id));
    this.graph.wires = this.graph.wires.filter(w => ids.has(w.from[0]) && ids.has(w.to[0]));
    this.outputs.clear(); this.state.clear(); this.sel.clear();
    this.render();
  }
  toJSON() { return { nodes: this.graph.nodes.map(n => ({ id: n.id, type: n.type, x: Math.round(n.x), y: Math.round(n.y), values: n.values })), wires: this.graph.wires, view: this.graph.view }; }
  changed() { this.onChange?.(this.toJSON()); }
  addNode(type, at, values = {}) {
    const t = this.types.get(type); if (!t) return null;
    const v = {}; for (const p of t.inputs) if (p.field && p.def !== undefined) v[p.name] = p.def;
    const n = { id: newId(), type, x: at.x, y: at.y, values: { ...v, ...values } };
    this.graph.nodes.push(n); this.sel = new Set([n.id]);
    this.render(); this.changed(); this.info(t, n);
    return n;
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
    this.sel.clear(); this.render(); this.changed();
  }
  // a plan from the chat (the skills a message ran) as nodes in a chain, ending in its output
  fromSteps(steps) {
    const y0 = Math.max(40, ...this.graph.nodes.map(n => n.y + 260)) + (this.graph.nodes.length ? 40 : 0);
    let prev = null, x = 40, lastImg = null;
    const made = [];
    for (const st of steps) {
      const t = this.types.get('skill:' + st.skill); if (!t) continue;
      const vals = {};
      for (const p of t.inputs) if (p.field && st.args?.[p.name] !== undefined) vals[p.name] = Array.isArray(st.args[p.name]) && p.objects ? (st.args.targetLabel && !/^\d+ objects?$/.test(st.args.targetLabel) ? st.args.targetLabel.replace(/\s*\(.*$/, '') : '') : st.args[p.name];
      const n = this.addNode(t.type, { x, y: y0 }, vals); made.push(n);
      if (prev) this.connect([prev.id, 'out'], [n.id, 'in']);
      if (t.outputs.some(o => o.name === 'image')) lastImg = n;
      prev = n; x += 300;
    }
    if (prev) {
      const out = this.addNode(lastImg ? 'out.render' : 'out.result', { x, y: y0 });
      this.connect([prev.id, 'out'], [out.id, 'in']);
      if (lastImg) this.connect([lastImg.id, 'image'], [out.id, 'image']); else this.connect([prev.id, 'result'], [out.id, 'value']);
    }
    this.render(); this.changed(); this.fit();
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
    for (const [k, list] of cols) list.forEach((n, i) => { n.x = 40 + k * 310; n.y = 40 + i * 240; });
    this.render(); this.fit();
  }

  // ---------------------------------------------------------------- drawing
  toGraph(cx, cy) { const r = this.canvas.getBoundingClientRect(), v = this.graph.view; return { x: (cx - r.left - v.x) / v.k, y: (cy - r.top - v.y) / v.k }; }
  applyView() { const v = this.graph.view; this.layer.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`; this.drawWires(); this.canvas.style.setProperty('--grid', `${24 * v.k}px`); this.canvas.style.backgroundPosition = `${v.x}px ${v.y}px`; }
  fit() {
    const ns = this.graph.nodes; if (!ns.length) { this.graph.view = { x: 40, y: 40, k: 1 }; this.applyView(); return; }
    const els = [...this.layer.children];
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const n of ns) { const el = els.find(e => e.dataset.id === n.id); const w = el?.offsetWidth || 220, h = el?.offsetHeight || 140; x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + w); y1 = Math.max(y1, n.y + h); }
    const r = this.canvas.getBoundingClientRect(), k = Math.max(0.25, Math.min(1.2, Math.min((r.width - 60) / (x1 - x0 || 1), (r.height - 60) / (y1 - y0 || 1))));
    this.graph.view = { k, x: (r.width - (x1 - x0) * k) / 2 - x0 * k, y: (r.height - (y1 - y0) * k) / 2 - y0 * k };
    this.applyView();
  }
  render() {
    this.layer.replaceChildren();
    this.$('.ag-ne-empty').hidden = this.graph.nodes.length > 0;
    for (const n of this.graph.nodes) this.layer.append(this.nodeEl(n));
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
    el.addEventListener('pointerdown', e => { if (e.target.closest('input,select,textarea,button,.ag-port')) return; if (!e.shiftKey && !this.sel.has(n.id)) this.sel = new Set([n.id]); else if (e.shiftKey) this.sel.has(n.id) ? this.sel.delete(n.id) : this.sel.add(n.id); this.layer.querySelectorAll('.ag-node').forEach(x => x.classList.toggle('sel', this.sel.has(x.dataset.id))); this.info(t, n); });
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
  showOutput(n, el = this.layer.querySelector(`.ag-node[data-id="${n.id}"]`)) {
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
    if (t.type === 'out.render' || (show && (show.data || show.passes))) { this.thumb(view, show); return; }
    if (t.type === 'out.result') { view.append(resultView(show)); return; }
    if (t.type === 'out.value' || t.type === 'out.text') { view.innerHTML = `<pre class="ag-val">${esc(valueText(show))}</pre>`; return; }
    if (o._report?.text && !t.output) view.insertAdjacentHTML('beforeend', `<p class="ag-node-rep">${esc(o._report.text).slice(0, 220)}</p>`);
    if (o.image && !t.output) this.thumb(view, o.image, true);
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
      const el = this.layer.querySelector(`.ag-node[data-id="${id}"] .ag-port[data-dir="${dir}"][data-port="${port}"]`);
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
          // pick an existing wire up from its input
          const w = this.graph.wires.find(x => x.to[0] === nid && x.to[1] === name);
          if (!w) return;
          this.graph.wires.splice(this.graph.wires.indexOf(w), 1);
          drag = { kind: 'wire', from: w.from, type: this.nodeT(w.from[0]).outputs.find(p => p.name === w.from[1]).type };
          this.render();
        } else drag = { kind: 'wire', from: [nid, name], type: port.dataset.type };
        const r = this.layer.querySelector(`.ag-node[data-id="${drag.from[0]}"] .ag-port[data-dir="out"][data-port="${drag.from[1]}"]`).getBoundingClientRect(), cr = cv.getBoundingClientRect();
        drag.a = { x: r.left + r.width / 2 - cr.left, y: r.top + r.height / 2 - cr.top };
        cv.setPointerCapture(e.pointerId);
        cv.classList.add('wiring'); cv.dataset.wiring = drag.type;
        return;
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
      else if (drag.kind === 'move') { const k = this.graph.view.k; for (const [n, x, y] of drag.start) { n.x = x + (e.clientX - drag.x) / k; n.y = y + (e.clientY - drag.y) / k; const el = this.layer.querySelector(`.ag-node[data-id="${n.id}"]`); if (el) { el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; } } this.drawWires(); }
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
      } else if (d.kind === 'move') this.changed();
      else if (d.kind === 'pan') { if (!d.moved) { this.sel.clear(); this.layer.querySelectorAll('.ag-node.sel').forEach(x => x.classList.remove('sel')); } this.changed(); }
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
