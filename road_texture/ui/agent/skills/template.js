// Template skills: change the chat's Template (its node editor) by talking.
//   set      a node's value: “change the enhance node's look to golden”, “set the strength of the look node to
//            1.5”, “make the prompt say ‘render at night’”, “set the look node to airy”, “make it stronger”;
//   add      a node, wired in where it belongs (a picture node between the picture and the output, a step node
//            before the output): “add a look node”, “add an adjust node after the render”;
//   remove   nodes (the wires through them joined again): “remove the look node”, “delete the second prompt”;
//   connect  two nodes (or take their wires away): “connect the render to the look node”, “unplug the look”;
//   run, list, open the Template, and lay the last request out as nodes (“turn it into nodes”).
// A node is found by its type's name, the skill it runs, the values it holds, its place (“the second”, “the
// last”), what the conversation is about (“it” after a node change), or the node chosen in the editor. Every
// change has an undo step.

import * as L from '../lexicon.js';
import * as IO from '../image-ops.js';
import { CATEGORIES, fmt, plural } from './registry.js';
import { NODE_NOUNS, PARAM_WORDS, lookNamed } from '../domain.js';
import { senseOf, subjectNow } from '../senses.js';

const tpl = ctx => ctx?.template || null;
const wordsOf = s => String(s ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const single = w => w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
// words that say “a node” without saying which
// (“prompt” says the Template too, but it is also the Prompt node's own name)
const NODE_FILLER = new Set([...[...NODE_NOUNS].filter(w => !/^prompts?$/.test(w)), 'one', 'ones', 'box', 'block', 'step', 'thing', 'item', 'it', 'them', 'this', 'that']);
const PLACE_WORDS = new Set(['first', 'second', 'third', 'fourth', 'fifth', 'last', 'next', 'previous', 'after', 'before', 'between', 'behind', 'following', 'end', 'start']);
// other names of node types (“the output”, “the grade”, “the screenshot node”)
const EXTRA = {
  'out.render': ['output', 'viewer', 'picture', 'preview', 'display', 'result'], 'out.result': ['output', 'report', 'changes'], 'out.value': ['output', 'show'], 'out.text': ['output', 'say', 'message', 'reply'],
  prompt: ['sentence', 'instruction', 'command', 'request'], look: ['grade', 'grading', 'style', 'filter', 'preset', 'lut'], adjust: ['adjustment', 'adjustments', 'correction', 'exposure', 'contrast', 'saturation'],
  'skill:render.passes': ['render', 'screenshot', 'capture', 'snapshot', 'beauty'], 'skill:render.enhance': ['enhance', 'enhancer', 'improve'], lastrender: ['last', 'previous', 'latest'],
  blend: ['mix', 'merge', 'combine', 'overlay'], pass: ['pick', 'channel', 'aov'], stats: ['statistics', 'measure', 'histogram'], wait: ['delay', 'pause', 'sleep'], repeat: ['loop'], if: ['condition', 'branch'],
  math: ['calculate', 'calculation'], expr: ['expression', 'formula'], getvar: ['variable', 'get'], setvar: ['variable', 'store'], text: ['string'], number: ['value', 'numeric'],
};
const catName = id => CATEGORIES.find(c => c.id === id)?.name || id;

// ------------------------------------------------------------------ reading nodes
function typeWords(t) {
  const name = wordsOf(t.name).filter(w => !L.STOP.has(w));
  const id = wordsOf(t.type.replace(/^skill:/, '')).filter(w => !L.STOP.has(w) && w !== 'out');
  return { name, id, extra: EXTRA[t.type] || [], cat: wordsOf(catName(t.cat)) };
}
// a node's label for the chat: its type and the value that tells it apart (“Look (golden)”, “Prompt “render it””)
export function nodeLabel(n, t) {
  if (!t) return n.type;
  const ch = t.inputs.find(p => p.field === 'choice' && n.values?.[p.name] != null && p.name !== 'op');
  if (ch) return `${t.name} (${n.values[ch.name]})`;
  const tx = t.inputs.find(p => (p.field === 'textarea' || p.name === 'text') && n.values?.[p.name]);
  if (tx) { const v = String(n.values[tx.name]); return `${t.name} “${v.length > 28 ? v.slice(0, 26) + '…' : v}”`; }
  return t.name;
}
// the nodes in the order they run (left to right, then top to bottom)
const inOrder = g => [...g.nodes].sort((a, b) => a.x - b.x || a.y - b.y);
// how well some words name a node: 0 (not at all) … ; the input names count a little (“the look node strength”)
function nodeScore(n, t, qws) {
  if (!t || !qws.length) return 0;
  const tw = typeWords(t), vals = [];
  for (const p of t.inputs) { const v = n.values?.[p.name]; if (v != null && (p.field === 'choice' || typeof v === 'string' && v.length < 40)) vals.push(...wordsOf(v)); }
  const inputs = t.inputs.filter(p => p.type !== 'flow').flatMap(p => [p.name.toLowerCase(), ...wordsOf(p.label)]);
  let s = 0, strong = 0;
  for (const w0 of qws) {
    const w = single(w0);
    let v = 0;
    if (tw.name.includes(w) || tw.name.includes(w0)) v = 1;
    else if (tw.extra.includes(w) || tw.extra.includes(w0) || tw.id.includes(w)) v = 0.85;
    else if (vals.includes(w) || vals.includes(w0)) v = 0.75;
    else if (tw.cat.includes(w)) v = 0.35;
    else if (inputs.includes(w) || inputs.includes(w0)) v = 0.15;
    if (v >= 0.35) strong++;
    s += v;
  }
  if (!strong) return 0;
  return s / Math.sqrt(Math.max(1, tw.name.length) * 0.5 + 0.5);
}
// the words of a noun phrase that may name a node (no “node”, no articles, no place words)
function nameWords(np, drop = []) {
  if (!np) return [];
  const ws = [...(np.words || [])].map(w => String(w).toLowerCase());
  return ws.filter(w => !NODE_FILLER.has(w) && !L.STOP.has(w) && !PLACE_WORDS.has(w) && !drop.includes(w));
}
// the nodes a noun phrase names: {nodes, label, how, ask}
function findNodes(np, frame, ctx, { needInputs = null, plural: many = false, drop = [], wants = null } = {}) {
  const tp = tpl(ctx), g = tp.graph(), types = tp.types();
  if (needInputs && !needInputs.length) needInputs = null;
  const nodes = inOrder(g);
  if (!nodes.length) return { nodes: [], how: 'empty' };
  // the word that names the value set (“its strength”, “the enhance node look”) does not name the node
  const valueNames = Object.values(frame?.params || {}).map(v => String(v.word || '').toLowerCase()).filter(Boolean);
  const qws = nameWords(np, [...drop, ...valueNames]);
  const ord = np?.ordinal, raw = (np?.raw || []).map(w => String(w).toLowerCase());
  const last = raw.includes('last') || np?.superlative === 'last';
  const pick = list => {
    if (!list.length) return null;
    if (ord) return list[ord > 0 ? ord - 1 : list.length + ord] ? [list[ord > 0 ? ord - 1 : list.length + ord]] : null;
    if (last) return [list[list.length - 1]];
    if (raw.includes('first')) return [list[0]];
    return null;
  };
  const hasInputs = n => !needInputs || needInputs.some(k => (types.get(n.type)?.inputs || []).some(p => inputFor([p], k)));
  // nothing named: “it” (the node of the conversation), the node chosen in the editor, or the only one that fits
  if (!qws.length) {
    const byPlace = pick(nodes);
    if (byPlace) return { nodes: byPlace, how: 'place', label: nodeLabel(byPlace[0], types.get(byPlace[0].type)) };
    const subj = subjectNow(ctx);
    if (subj?.nodeId) { const n = nodes.find(x => x.id === subj.nodeId); if (n) return { nodes: [n], how: 'subject', label: nodeLabel(n, types.get(n.type)) }; }
    // (the node chosen in the editor counts while the Template is shown and it has the value asked for)
    const sel = tp.shown?.() ? [...(tp.editorIfMade?.()?.sel || [])].map(id => nodes.find(n => n.id === id)).filter(Boolean).filter(hasInputs) : [];
    if (sel.length === 1) return { nodes: sel, how: 'chosen', label: nodeLabel(sel[0], types.get(sel[0].type)) };
    let fits = nodes.filter(hasInputs).filter(n => !types.get(n.type)?.output);
    // (a value with no name, “… to airy”: the nodes that can take it)
    if (wants?.length && fits.length > 1) { const can = fits.filter(n => types.get(n.type) && changesFor(n, types.get(n.type), wants).length); if (can.length) fits = can; }
    if (fits.length === 1) return { nodes: fits, how: 'only', label: nodeLabel(fits[0], types.get(fits[0].type)) };
    if (many && /\b(all|every|each)\b/.test(raw.join(' '))) return { nodes, how: 'all', label: plural(nodes.length, 'node') };
    return { nodes: [], how: 'which', ask: fits.length > 1 ? askWhich(fits, types) : null };
  }
  const scored = nodes.map(n => ({ n, s: nodeScore(n, types.get(n.type), qws) + (hasInputs(n) ? 0.05 : -0.2) })).filter(x => x.s > 0.2);
  if (!scored.length) {
    // the words name a value, not a node (“set the look in the template to airy”): the one node that has it
    const inputNames = new Set([...types.values()].flatMap(t => t.inputs.filter(p => p.type !== 'flow').flatMap(p => [p.name.toLowerCase(), ...wordsOf(p.label)])));
    if (qws.every(w => inputNames.has(w) || inputNames.has(single(w)))) {
      const fits = nodes.filter(n => !types.get(n.type)?.output && (types.get(n.type)?.inputs || []).some(p => qws.some(w => p.name.toLowerCase() === single(w) || wordsOf(p.label).includes(single(w)))));
      if (fits.length === 1) return { nodes: fits, how: 'only', label: nodeLabel(fits[0], types.get(fits[0].type)) };
      if (fits.length > 1) return { nodes: [], how: 'which', ask: askWhich(fits, types) };
    }
    return { nodes: [], how: 'none', words: qws };
  }
  const best = Math.max(...scored.map(x => x.s));
  let top = scored.filter(x => x.s >= best - 0.12).map(x => x.n);
  if (many && /\b(all|every|each|both)\b/.test(raw.join(' ')) || many && qws.some(w => w !== single(w))) return { nodes: top, how: 'name', label: top.length === 1 ? nodeLabel(top[0], types.get(top[0].type)) : plural(top.length, 'node') };
  if (top.length > 1) {
    const byPlace = pick(top);
    if (byPlace) return { nodes: byPlace, how: 'name+place', label: nodeLabel(byPlace[0], types.get(byPlace[0].type)) };
    const subj = subjectNow(ctx);
    const s = subj?.nodeId && top.find(n => n.id === subj.nodeId);
    if (s) return { nodes: [s], how: 'name+subject', label: nodeLabel(s, types.get(s.type)) };
    return { nodes: top, how: 'ambiguous', ask: askWhich(top, types) };
  }
  return { nodes: top, how: 'name', label: nodeLabel(top[0], types.get(top[0].type)) };
}
function askWhich(list, types, slot = 'nodeId') {
  return { question: 'Which node do you mean?', slot, options: list.slice(0, 8).map((n, i) => ({ label: `${i + 1}. ${nodeLabel(n, types.get(n.type))}`, value: n.id })) };
}

// ------------------------------------------------------------------ values
// what a sentence asks to set, before knowing the node: [{key, num, unit, mode, text, color, factor, bool, raw}]
function wantsOf(frame, { dropWords = [] } = {}) {
  const out = [], P = frame.params || {};
  for (const [key, v] of Object.entries(P)) {
    if (v.num != null) out.push({ key, num: v.num, unit: v.unit, raw: v.raw, mode: (frame.values || []).find(x => x.num === v.num)?.mode || 'to' });
    else if (v.text) { if (dropWords.length && wordsOf(v.text).every(w => dropWords.includes(w))) continue; out.push({ key, text: v.text, raw: v.text }); }
  }
  const has = k => out.some(w => w.key === k);
  const quote = frame.quote ?? frame.name;
  if (quote && !has('text')) out.push({ key: 'text', text: quote, raw: `“${quote}”`, quoted: true });
  if (frame.toText && !out.some(w => w.text && w.text.toLowerCase() === frame.toText.toLowerCase()) && !(quote && frame.toText.includes(quote))) {
    const n = /^-?\d+(\.\d+)?\s*%?$/.test(frame.toText.trim()) ? parseFloat(frame.toText) : null;
    if (n == null) out.push({ key: null, text: frame.toText, raw: frame.toText });
  }
  for (const v of frame.values || []) if (!out.some(w => w.num === v.num) && v.unit !== 'angle') out.push({ key: null, num: v.num, unit: v.unit, raw: v.raw, mode: v.mode || 'to' });
  if (frame.color && !has('color')) out.push({ key: 'color', color: frame.color, raw: frame.colorWord || frame.color });
  if (frame.time && !out.some(w => w.text && w.text.toLowerCase().includes(String(frame.time.word).toLowerCase()))) out.push({ key: null, text: frame.time.word, raw: frame.time.word });
  if (frame.onoff != null) out.push({ key: null, bool: frame.onoff, raw: frame.onoff ? 'on' : 'off' });
  for (const c of frame.comparatives || []) if (c.dir) out.push({ key: c.concept === 'strength' || /strong|weak|intens/.test(c.word) ? 'strength' : c.concept || null, factor: c.dir > 0 ? 1.4 : 1 / 1.4, raw: c.word, word: c.word });
  if (['increase', 'decrease'].includes(frame.act) && !out.some(w => w.factor || w.num != null)) out.push({ key: null, factor: frame.act === 'increase' ? 1.4 : 1 / 1.4, raw: frame.act === 'increase' ? 'more' : 'less' });
  return out;
}
// does an input stand for a key? (“strength” → Strength, “text” → the prompt, “size” → Longest side)
function inputFor(inputs, key) {
  if (!key) return null;
  const k = String(key).toLowerCase();
  return inputs.find(p => p.type !== 'flow' && (p.name.toLowerCase() === k || PARAM_WORDS[p.name.toLowerCase()] === k || wordsOf(p.label).includes(k)
    || k === 'text' && (p.field === 'textarea' || p.name === 'text') || k === 'size' && /side|size|px/i.test(p.label || '') || k === 'color' && p.field === 'color' || k === 'value' && p.name === 'value')) || null;
}
// an option of a choice input that a text names (a look by any of its words, a pass, an op)
function optionFor(p, text) {
  const t = String(text ?? '').toLowerCase().trim(), opts = (p.options || []).map(String);
  if (!t) return null;
  const exact = opts.find(o => o.toLowerCase() === t);
  if (exact) return exact;
  if (opts.some(o => IO.LOOKS[o])) { const l = lookNamed(t) || lookNamed(t + ' look'); if (l && opts.includes(l.key)) return l.key; }
  const ws = wordsOf(t);
  return opts.find(o => ws.includes(o.toLowerCase())) || opts.find(o => o.length > 3 && ws.some(w => w.length > 3 && (o.toLowerCase().startsWith(w) || w.startsWith(o.toLowerCase())))) || null;
}
// a number for an input: a share of 100 on a small range (“150 %” on Strength 0…2 is 1.5), kept in its range
function numberFor(p, w, now) {
  let v;
  if (w.factor) { const cur = isFinite(+now) && now !== '' && now != null ? +now : (isFinite(+p.def) ? +p.def : 1); v = cur ? cur * w.factor : (w.factor > 1 ? (p.step || 0.1) : 0); }
  else if (w.mode === 'by') { const cur = isFinite(+now) ? +now : 0; v = cur + w.num; }
  else { v = +w.num; if ((w.unit === '%' || w.unit === 'percent' || p.max != null && p.max <= 2 && v > 10) && (p.max == null || p.max <= 10)) v /= 100; }
  if (p.min != null) v = Math.max(+p.min, v);
  if (p.max != null) v = Math.min(+p.max, v);
  return +(+v).toFixed(4);
}
// the changes the wants make on a node: [{p, from, to, how}]
function changesFor(n, t, wants) {
  const ins = t.inputs.filter(p => p.type !== 'flow' && p.field), done = new Set(), out = [];
  const put = (p, to, how) => { if (!p || done.has(p.name)) return false; done.add(p.name); out.push({ p, from: n.values?.[p.name], to, how }); return true; };
  // named first (“strength 1.5”, “look to golden”), then by what the value can be
  for (const w of wants.filter(x => x.key)) {
    const p = inputFor(ins, w.key);
    if (!p) continue;
    if (p.field === 'choice') { const o = optionFor(p, w.text ?? w.num); if (o != null) put(p, o, w.raw); }
    else if (p.field === 'number' && (w.num != null || w.factor)) put(p, numberFor(p, w, n.values?.[p.name]), w.raw);
    else if (p.field === 'bool') put(p, w.bool ?? !/^(off|no|false)$/i.test(String(w.text || '')), w.raw);
    else if (p.field === 'color' && w.color) put(p, w.color, w.raw);
    else if ((p.field === 'text' || p.field === 'textarea') && (w.text != null || w.num != null)) put(p, w.text ?? String(w.num), w.raw);
  }
  for (const w of wants.filter(x => !x.key)) {
    if (w.text != null) { const p = ins.find(q => q.field === 'choice' && !done.has(q.name) && optionFor(q, w.text) != null); if (p) { put(p, optionFor(p, w.text), w.raw); continue; } }
    if (w.num != null || w.factor) { const ps = ins.filter(q => q.field === 'number' && !done.has(q.name)); if (ps.length === 1 || ps.length && w.factor) { put(ps[0], numberFor(ps[0], w, n.values?.[ps[0].name]), w.raw); continue; } }
    if (w.bool != null) { const p = ins.find(q => q.field === 'bool' && !done.has(q.name)); if (p) { put(p, w.bool, w.raw); continue; } }
    if (w.text != null) { const ps = ins.filter(q => (q.field === 'text' || q.field === 'textarea') && !done.has(q.name) && !q.objects); if (ps.length === 1) put(ps[0], w.text, w.raw); }
  }
  return out;
}
const show = v => v == null || v === '' ? '—' : typeof v === 'number' ? fmt(v, 3) : typeof v === 'string' && v.length > 40 ? `“${v.slice(0, 38)}…”` : String(v);
const wiredInputs = (g, id) => new Set(g.wires.filter(w => w.to[0] === id).map(w => w.to[1]));

// ------------------------------------------------------------------ wiring helpers
const portOf = (t, dir, type) => (dir === 'in' ? t.inputs : t.outputs).find(p => p.type === type) || null;
// the node and port feeding a node's input
const feed = (g, id, port) => g.wires.find(w => w.to[0] === id && w.to[1] === port) || null;
function downstreamOf(g, id) { const out = new Set(), st = [id]; while (st.length) { const x = st.pop(); for (const w of g.wires) if (w.from[0] === x && !out.has(w.to[0])) { out.add(w.to[0]); st.push(w.to[0]); } } return out; }
// make room right of a node: the nodes after it move one column on
function makeRoom(g, after, dx = 300) {
  if (!after) return;
  const later = downstreamOf(g, after.id);
  for (const n of g.nodes) if (later.has(n.id) && n.x < after.x + dx + 40) n.x += dx;
}

const SAYS_RX = /\b(?:that|which)?\s*(?:says?|saying|reads?|reading|asks?|asking|with the (?:text|sentence|words?)|with text)\s*:?\s+(.+)$/i;
const TEMPLATE_WORDS = /\b(template|templates|nodes?|node editor|graph|node graph)\b/i;
const SET_ACTS = new Set(['enhance', 'grade', 'set', 'change', 'make', 'adjust', 'apply', 'use', 'turn', 'switch', 'increase', 'decrease', 'edit', 'update', 'look', 'time', 'paint', 'color', 'colour', 'give', 'put', 'enable', 'disable', 'rename', 'replace']);

export const templateSkills = [
  {
    id: 'template.set', name: 'Change a node', cat: 'template', acts: [...SET_ACTS],
    summary: 'Changes a value of a node of the chat’s Template: “change the enhance node’s look to golden”, “set the strength of the look node to 1.5”, “make the prompt say ‘render at night’”, “make it stronger”.',
    how: 'The node is found by its type’s name, the skill it runs, the values it holds and its place (“the second look node”); “it” is the node changed last. The value goes to the input it names (strength, look, text …) or to the one input that can take it (a look name to the Look choice, a number to the only number). A wired input keeps its wire; the value is used when the wire is taken away. Undo puts the old values back.',
    params: [],
    match(frame, ctx) {
      const tp = tpl(ctx);
      if (!tp || frame.kind === 'question') return null;
      if (senseOf(frame, ctx).sense !== 'node') return null;
      if (/^(add|insert|create)\b/i.test(frame.verb || '') || ['delete', 'connect', 'disconnect', 'run', 'open', 'show', 'show_me'].includes(frame.act)) return null;
      const g = tp.graph();
      if (!g.nodes.length) return { score: 1.2, args: { empty: true }, why: 'The Template has no nodes yet.' };
      const wants = wantsOf(frame);
      if (!wants.length) return null;
      // “the look of the enhance node”: the node is the second thing
      // (“the look in the template”: “the template” says where, not which node)
      const np = frame.object2 && (frame.object2.words || []).some(w => NODE_NOUNS.has(w)) && !(frame.target?.words || []).some(w => NODE_NOUNS.has(w)) && nameWords(frame.object2).length ? frame.object2 : frame.target;
      const r = findNodes(np, frame, ctx, { needInputs: wants.map(w => w.key).filter(Boolean), wants });
      if (r.ask) return { score: 1.85, args: { want: wants }, ask: r.ask, why: 'More than one node fits.' };
      if (!r.nodes.length) return { score: 1.1, args: { want: wants, missing: r.words || [] }, why: 'No node of the Template fits.' };
      const n = r.nodes[0], t = tp.types().get(n.type), ch = changesFor(n, t, wants);
      return { score: ch.length ? 1.95 : 1.3, args: { nodeId: n.id, want: wants }, sure: true,
        why: `The ${r.label} node (${{ subject: 'the one we talked about', chosen: 'chosen in the editor', only: 'the only one with that value', place: 'by its place', name: 'by its name', 'name+place': 'by its name and place', 'name+subject': 'by its name and what we talked about' }[r.how] || r.how}): ${ch.length ? ch.map(c => `${c.p.label || c.p.name} → ${show(c.to)}`).join(', ') : 'no value of it fits what you said'}.` };
    },
    // “… and set its strength to 1.5”: more values for the node a part before changes
    absorb(frame, args, ctx) {
      if (!args.nodeId || frame.kind === 'question' || senseOf(frame, ctx).sense !== 'node') return null;
      const valueNames = Object.values(frame.params || {}).map(v => String(v.word || '').toLowerCase());
      if (nameWords(frame.target, valueNames).length || ['delete', 'connect', 'disconnect', 'run', 'open', 'add', 'create'].includes(frame.act)) return null;
      const w = wantsOf(frame);
      if (!w.length) return null;
      return { args: { ...args, want: [...w, ...(args.want || [])] }, why: `more values for the same node (${w.map(x => x.raw).join(', ')})` };
    },
    async run(args, ctx) {
      const tp = tpl(ctx);
      if (!tp) return { ok: false, text: 'The Template is not ready.' };
      if (args.empty) return { ok: false, text: 'The Template has no nodes yet. Say “add a look node”, or press + Starter in the Template tab.', offer: { label: 'Open the Template', skill: 'template.open', args: {} } };
      const ed = tp.editor(), g = ed.graph, types = ed.types;
      if (!args.nodeId) return { ok: false, text: `I could not find ${args.missing?.length ? `a “${args.missing.join(' ')}” node` : 'that node'} in the Template. It has: ${inOrder(g).map(n => nodeLabel(n, types.get(n.type))).join(', ')}.` };
      const n = g.nodes.find(x => x.id === args.nodeId);
      if (!n) return { ok: false, text: 'That node is not in the Template any more.' };
      const t = types.get(n.type), label = nodeLabel(n, t);
      const ch = changesFor(n, t, args.want || []);
      if (!ch.length) return { ok: false, text: `I could not tell which value of the ${label} node to change. Its values: ${t.inputs.filter(p => p.field).map(p => `${p.label || p.name} ${show(n.values?.[p.name])}${p.options ? ` (${p.options.slice(0, 8).join(', ')}${p.options.length > 8 ? '…' : ''})` : ''}`).join('; ')}.`, nodeId: n.id };
      const wired = wiredInputs(g, n.id);
      for (const c of ch) n.values[c.p.name] = c.to;
      tp.touched();
      const after = nodeLabel(n, t);
      const undo = () => { const e = tp.editor(), m = e.graph.nodes.find(x => x.id === n.id); if (!m) return; for (const c of ch) { if (c.from === undefined) delete m.values[c.p.name]; else m.values[c.p.name] = c.from; } tp.touched(); };
      const note = ch.filter(c => wired.has(c.p.name)).map(c => ` (${c.p.label || c.p.name} has a wire into it: its value is used only without the wire)`).join('');
      return { text: `${label}: ${ch.map(c => `${c.p.label || c.p.name} ${show(c.from)} → ${show(c.to)}`).join(', ')}.${note}${tp.shown() ? '' : ' Open the Template to see it, or say “run the template”.'}`,
        changes: ch.map(c => ({ what: `${t.name} › ${c.p.label || c.p.name}`, from: show(c.from), to: show(c.to) })), undo, nodeId: n.id, subjectLabel: after,
        offer: { label: 'Run the template', skill: 'template.run', args: {} } };
    },
  },
  {
    id: 'template.add', name: 'Add a node', cat: 'template', anyAct: true,
    summary: 'Adds a node to the chat’s Template and wires it in: “add a look node”, “add an adjust node after the render”, “add a look node with airy at strength 1.5”.',
    how: 'The type is the one whose name fits the words best (Look, Adjust image, Prompt, a skill such as Render with passes …). A picture node goes between the picture and the output it fed (or after the node you name: “after the render”, “before the output”); a step node goes before the output in the run order. Values said with it are set on it. Undo takes it away and puts the wires back.',
    params: [],
    match(frame, ctx) {
      const tp = tpl(ctx);
      if (!tp || frame.kind === 'question') return null;
      const makeA = /^(make|build|create|give)$/.test(frame.verb || '') && /\b(a|an|new|another|one more)\s+(?:[\w-]+\s+){0,3}nodes?\b/i.test(frame.text);
      if (!(/^(add|insert|create|put|place|drop)$/.test(frame.verb || '') || makeA)) return null;
      if (!/\b(node|nodes|template|graph)\b/i.test(frame.text) && senseOf(frame, ctx).sense !== 'node') return null;
      const types = tp.types(), text = frame.text.toLowerCase();
      // the place: “after the render”, “before the output”, “between …”
      const m = /\b(after|before|behind|following|ahead of|in front of)\s+(?:the\s+|a\s+|an\s+)?(.+?)(?:\s+(?:with|at|and|set to|to)\b.*)?$/.exec(text);
      const placeWords = m ? wordsOf(m[2]).filter(w => !NODE_FILLER.has(w) && !L.STOP.has(w)) : [];
      const own = nameWords(frame.target).filter(w => !placeWords.includes(w));
      let best = null;
      for (const t of types.values()) {
        const tw = typeWords(t);
        let s = 0, hit = 0;
        for (const w0 of own) { const w = single(w0); const v = tw.name.includes(w) || tw.name.includes(w0) ? 1 : tw.extra.includes(w) || tw.id.includes(w) ? 0.85 : 0; if (v) hit++; s += v; }
        if (!hit) continue;
        s = s / Math.sqrt(Math.max(1, tw.name.length)) + (own.some(w => tw.extra.includes(single(w))) ? 0.35 : 0) + (t.type.startsWith('skill:') ? 0 : 0.1) - (own.length - hit) * 0.15;
        if (!best || s > best.s) best = { t, s };
      }
      if (!best || best.s < 0.45) return null;
      const typeWordSet = [...typeWords(best.t).name, ...typeWords(best.t).extra, ...typeWords(best.t).id, ...own];
      let wants = wantsOf(frame, { dropWords: typeWordSet }).filter(w => !(w.text && wordsOf(w.text).every(x => typeWordSet.includes(x) || placeWords.includes(x))));
      // “a prompt node that says render at night”: the words after “says” are its text, all of them
      const says = SAYS_RX.exec(frame.text);
      const textIn = best.t.inputs.find(p => p.field === 'textarea' || p.name === 'text');
      if (says && textIn) { const said = says[1].replace(/^["“'‘]+|["”'’.]+$/g, '').trim(); if (said) wants = [{ key: textIn.name, text: said, raw: `“${said}”` }]; }
      // a look named anywhere with a Look node (“add a look node with airy”)
      const look = best.t.inputs.find(p => p.field === 'choice' && (p.options || []).some(o => IO.LOOKS[o]));
      if (look && !wants.some(w => w.key === 'look')) { const l = lookNamed(text.replace(/\b(look|enhance)\s+node\b/g, ' ')); if (l && l.specific) wants.push({ key: look.name, text: l.key, raw: l.word }); }
      const where = m ? { rel: /before|ahead|front/.test(m[1]) ? 'before' : 'after', words: placeWords } : null;
      return { score: 1.95, args: { type: best.t.type, want: wants, where }, sure: true, why: `A ${best.t.name} node${where ? ` ${where.rel} the “${where.words.join(' ')}”` : ''}${wants.length ? ', with ' + wants.map(w => w.raw).join(', ') : ''}.` };
    },
    async run(args, ctx) {
      const tp = tpl(ctx);
      if (!tp) return { ok: false, text: 'The Template is not ready.' };
      const ed = tp.editor(), g = ed.graph, types = ed.types, t = types.get(args.type);
      if (!t) return { ok: false, text: 'I do not know that kind of node.' };
      const snap = tp.snapshot(), count0 = g.nodes.length;
      const nodes = inOrder(g);
      // the node it goes after / before
      let anchor = null, beforeNode = null;
      if (args.where?.words?.length) {
        const r = findNodes({ words: args.where.words, raw: args.where.words }, null, ctx);
        if (r.nodes.length) { if (args.where.rel === 'before') beforeNode = r.nodes[0]; else anchor = r.nodes[0]; }
      }
      const imgIn = portOf(t, 'in', 'image'), imgOut = portOf(t, 'out', 'image'), flowIn = portOf(t, 'in', 'flow'), flowOut = portOf(t, 'out', 'flow');
      const typeOf = (id, port, dir) => ((dir === 'out' ? types.get(g.nodes.find(n => n.id === id)?.type)?.outputs : types.get(g.nodes.find(n => n.id === id)?.type)?.inputs) || []).find(p => p.name === port)?.type;
      const imgWires = g.wires.filter(w => typeOf(w.from[0], w.from[1], 'out') === 'image');
      const flowWires = g.wires.filter(w => typeOf(w.from[0], w.from[1], 'out') === 'flow');
      const isOut = n => types.get(n.type)?.output;
      // where the picture goes in: the wire out of the anchor, the wire into the node it goes before, or the one into an output
      let wImg = null, wFlow = null;
      if (imgIn && imgOut) {
        wImg = anchor ? imgWires.find(w => w.from[0] === anchor.id) : beforeNode ? imgWires.find(w => w.to[0] === beforeNode.id) : null;
        if (!wImg && !anchor && !beforeNode) wImg = [...imgWires].reverse().find(w => isOut(g.nodes.find(n => n.id === w.to[0])) ) || imgWires[imgWires.length - 1] || null;
      }
      if (flowIn && flowOut) {
        wFlow = anchor ? flowWires.find(w => w.from[0] === anchor.id) : beforeNode ? flowWires.find(w => w.to[0] === beforeNode.id) : null;
        if (!wFlow && !anchor && !beforeNode) wFlow = flowWires.find(w => isOut(g.nodes.find(n => n.id === w.to[0]))) || null;
      }
      const prev = anchor || (wImg && g.nodes.find(n => n.id === wImg.from[0])) || (wFlow && g.nodes.find(n => n.id === wFlow.from[0])) || (beforeNode ? null : nodes.filter(n => !isOut(n)).pop()) || null;
      const at = prev ? { x: prev.x + 300, y: prev.y + (imgIn && !flowIn ? 40 : 0) } : beforeNode ? { x: beforeNode.x - 300, y: beforeNode.y } : { x: 40, y: 40 + (nodes.length ? Math.max(...nodes.map(n => n.y)) + 240 : 0) };
      if (prev) makeRoom(g, prev);
      const n = ed.addNode(t.type, at);
      const set = changesFor(n, t, args.want || []);
      for (const c of set) n.values[c.p.name] = c.to;
      const joined = [];
      const swap = (w, inP, outP) => {
        g.wires = g.wires.filter(x => x !== w);
        const okA = ed.connect(w.from, [n.id, inP.name]), okB = ed.connect([n.id, outP.name], w.to);
        if (okA && okB) joined.push(`${nodeLabel(g.nodes.find(x => x.id === w.from[0]), types.get(g.nodes.find(x => x.id === w.from[0]).type))} → ${nodeLabel(g.nodes.find(x => x.id === w.to[0]), types.get(g.nodes.find(x => x.id === w.to[0]).type))}`);
        else { if (!okA && !okB) g.wires.push(w); }
      };
      if (wImg) swap(wImg, imgIn, imgOut);
      else if (imgIn && anchor) { const o = portOf(types.get(anchor.type), 'out', 'image'); if (o && ed.connect([anchor.id, o.name], [n.id, imgIn.name])) joined.push(`${nodeLabel(anchor, types.get(anchor.type))} → it`); }
      else if (imgOut && beforeNode) { const i = portOf(types.get(beforeNode.type), 'in', 'image'); if (i && ed.connect([n.id, imgOut.name], [beforeNode.id, i.name])) joined.push(`it → ${nodeLabel(beforeNode, types.get(beforeNode.type))}`); }
      if (wFlow) swap(wFlow, flowIn, flowOut);
      else if (flowIn && prev && portOf(types.get(prev.type), 'out', 'flow') && !g.wires.some(w => w.to[0] === n.id && w.to[1] === flowIn.name)) { if (ed.connect([prev.id, portOf(types.get(prev.type), 'out', 'flow').name], [n.id, flowIn.name])) joined.push(`after ${nodeLabel(prev, types.get(prev.type))}`); }
      // a picture it makes goes to an output that has none
      if (imgOut && !g.wires.some(w => w.from[0] === n.id && w.from[1] === imgOut.name)) {
        const o = g.nodes.find(x => x.type === 'out.render' && !feed(g, x.id, 'image'));
        if (o && ed.connect([n.id, imgOut.name], [o.id, 'image'])) joined.push('its picture → Render view');
      }
      tp.touched();
      const label = nodeLabel(n, t);
      return { text: `Added a ${label} node${joined.length ? ` (${joined.join('; ')})` : ''}${set.length ? `, ${set.map(c => `${c.p.label || c.p.name} ${show(c.to)}`).join(', ')}` : ''}.${tp.shown() ? '' : ' Open the Template to see it.'}`,
        changes: [{ what: 'Template', from: plural(count0, 'node'), to: plural(g.nodes.length, 'node') }], undo: () => tp.restore(snap), nodeId: n.id, subjectLabel: label,
        offer: { label: 'Open the Template', skill: 'template.open', args: {} } };
    },
  },
  {
    id: 'template.remove', name: 'Remove a node', cat: 'template', acts: ['delete', 'clear'],
    summary: 'Takes nodes out of the chat’s Template (“remove the look node”, “delete the second prompt”, “remove all adjust nodes”); the wires through a removed node are joined again.',
    params: [],
    match(frame, ctx) {
      const tp = tpl(ctx);
      if (!tp || frame.kind === 'question' || senseOf(frame, ctx).sense !== 'node') return null;
      const g = tp.graph();
      if (!g.nodes.length) return { score: 1.2, args: { ids: [] }, why: 'The Template is empty.' };
      const raw = (frame.target?.raw || []).join(' ').toLowerCase();
      if (/\b(all|every|everything)\b/.test(raw) && !nameWords(frame.target).length) return { score: 1.9, args: { ids: g.nodes.map(n => n.id), label: 'every node' }, sure: true, why: 'Every node of the Template.' };
      const r = findNodes(frame.target, frame, ctx, { plural: true });
      if (r.ask) return { score: 1.85, args: {}, ask: { ...r.ask, slot: 'nodeId' }, why: 'More than one node fits.' };
      if (!r.nodes.length) return { score: 1.1, args: { ids: [], missing: r.words || [] }, why: 'No node fits.' };
      return { score: 1.95, args: { ids: r.nodes.map(n => n.id), label: r.label }, sure: true, why: `${r.label} (${r.how}).` };
    },
    async run(args, ctx) {
      const tp = tpl(ctx);
      const ids = args.ids?.length ? args.ids : args.nodeId ? [args.nodeId] : [];
      if (!tp || !ids.length) return { ok: false, text: args.missing?.length ? `There is no “${args.missing.join(' ')}” node in the Template.` : 'Which node? Name it (“the look node”) or choose it in the Template.' };
      const ed = tp.editor(), g = ed.graph, types = ed.types, snap = tp.snapshot(), count0 = g.nodes.length;
      const gone = new Set(ids), names = ids.map(id => g.nodes.find(n => n.id === id)).filter(Boolean).map(n => nodeLabel(n, types.get(n.type)));
      // the wires through a removed node are joined again (A → removed → B becomes A → B, by port type)
      const rejoin = [];
      for (const id of ids) {
        const ins = g.wires.filter(w => w.to[0] === id && !gone.has(w.from[0])), outs = g.wires.filter(w => w.from[0] === id && !gone.has(w.to[0]));
        for (const a of ins) {
          const ta = types.get(g.nodes.find(n => n.id === a.from[0])?.type)?.outputs.find(p => p.name === a.from[1])?.type;
          for (const b of outs) { const tb = types.get(g.nodes.find(n => n.id === id)?.type)?.outputs.find(p => p.name === b.from[1])?.type; if (ta && ta === tb) rejoin.push([a.from, b.to]); }
        }
      }
      ed.removeNodes(ids);
      for (const [from, to] of rejoin) ed.connect(from, to);
      tp.touched();
      return { text: `Removed ${names.length === 1 ? 'the ' + names[0] + ' node' : names.length + ' nodes: ' + names.join(', ')}${rejoin.length ? ' and joined the wires through it again' : ''}.`, changes: [{ what: 'Template', from: plural(count0, 'node'), to: plural(g.nodes.length, 'node') }], undo: () => tp.restore(snap) };
    },
  },
  {
    id: 'template.connect', name: 'Wire two nodes', cat: 'template', acts: ['connect', 'disconnect'],
    summary: 'Wires one node of the Template to another (“connect the render to the look node”, “wire the look’s image to the output”) or takes the wires between them away (“disconnect the look node”).',
    how: 'From the first node’s outputs to the second’s inputs, the pair with the same kind of value (a picture to a picture, the run order to the run order); a port you name (“image”, “objects”) wins. A wire that would make a loop, or join different kinds, is refused.',
    params: [],
    match(frame, ctx) {
      const tp = tpl(ctx);
      if (!tp || frame.kind === 'question') return null;
      if (frame.act !== 'connect' && frame.act !== 'disconnect') return null;
      if (/\b(google|drive|account)\b/i.test(frame.text)) return null;
      const g = tp.graph();
      if (!g.nodes.length) return { score: 1.2, args: { empty: true } };
      const portWords = ['image', 'picture', 'objects', 'flow', 'number', 'text', 'color', 'colour', 'value', 'result', 'render', 'mask'];
      const a = findNodes(frame.target, frame, ctx);
      let b = frame.object2 ? findNodes(frame.object2, frame, ctx) : null;
      // the second end is another node than the first
      if (b && a.nodes.length === 1 && b.nodes.length > 1) { const rest = b.nodes.filter(n => n.id !== a.nodes[0].id); if (rest.length === 1) b = { nodes: rest, how: 'name', label: nodeLabel(rest[0], tpl(ctx).types().get(rest[0].type)) }; }
      if (b && b.nodes.length === 1 && a.nodes.length > 1) { const rest = a.nodes.filter(n => n.id !== b.nodes[0].id); if (rest.length === 1) { a.nodes = rest; a.ask = null; a.label = nodeLabel(rest[0], tpl(ctx).types().get(rest[0].type)); } }
      if (a.ask) return { score: 1.8, args: { to: b?.nodes?.length === 1 ? b.nodes[0].id : null }, ask: { ...a.ask, slot: 'from' } };
      if (!a.nodes.length) return { score: 1.1, args: { missing: a.words || [] } };
      if (frame.act === 'disconnect') return { score: 1.95, args: { from: a.nodes[0].id, to: b?.nodes?.[0]?.id || null, off: true }, sure: true, why: `Take the wires of ${a.label}${b?.nodes?.length ? ' and ' + b.label : ''} away.` };
      if (!b || !b.nodes.length) return { score: 1.1, args: { from: a.nodes[0].id, missing: b?.words || [] }, why: 'Connect it to what?' };
      if (b.ask) return { score: 1.8, args: { from: a.nodes[0].id }, ask: { ...b.ask, slot: 'to' } };
      const fromPort = (frame.target?.words || []).find(w => portWords.includes(w)) || null, toPort = (frame.object2?.words || []).find(w => portWords.includes(w)) || null;
      return { score: 1.95, args: { from: a.nodes[0].id, to: b.nodes[0].id, fromPort, toPort }, sure: true, why: `${a.label} → ${b.label}.` };
    },
    async run(args, ctx) {
      const tp = tpl(ctx);
      if (!tp || args.empty) return { ok: false, text: 'The Template has no nodes yet.' };
      if (!args.from || !args.to && !args.off) return { ok: false, text: args.missing?.length ? `There is no “${args.missing.join(' ')}” node in the Template.` : 'Which two nodes? (“connect the render node to the look node”)' };
      const ed = tp.editor(), g = ed.graph, types = ed.types, snap = tp.snapshot();
      const A = g.nodes.find(n => n.id === args.from), B = args.to ? g.nodes.find(n => n.id === args.to) : null;
      if (!A || args.to && !B) return { ok: false, text: 'That node is not in the Template any more.' };
      const ta = types.get(A.type), tb = B && types.get(B.type), la = nodeLabel(A, ta), lb = B ? nodeLabel(B, tb) : '';
      if (args.off) {
        const before = g.wires.length;
        g.wires = g.wires.filter(w => !(w.from[0] === A.id && (!B || w.to[0] === B.id) || w.to[0] === A.id && (!B || w.from[0] === B.id)));
        const n = before - g.wires.length;
        tp.touched();
        return n ? { text: `Took ${plural(n, 'wire')} away from ${la}${B ? ' and ' + lb : ''}.`, changes: [{ what: 'Wires', from: String(before), to: String(g.wires.length) }], undo: () => tp.restore(snap) } : { ok: false, text: `${la} has no wires${B ? ' to ' + lb : ''}.` };
      }
      const alias = w => ({ picture: 'image', render: 'image', colour: 'color', result: 'any' }[w] || w);
      const outs = ta.outputs, ins = tb.inputs, pairs = [];
      for (const o of outs) for (const i of ins) {
        const same = o.type === i.type, loose = o.type === 'any' || i.type === 'any' || o.type === 'number' && i.type === 'text';
        if (!same && !loose) continue;
        let s = same ? 2 : 1;
        if (o.type === 'flow') s -= 0.5;
        if (args.fromPort && (o.name === alias(args.fromPort) || o.type === alias(args.fromPort))) s += 3;
        if (args.toPort && (i.name === alias(args.toPort) || i.type === alias(args.toPort))) s += 3;
        if (feed(g, B.id, i.name) && i.type !== 'flow') s -= 0.8;
        pairs.push({ o, i, s });
      }
      pairs.sort((a, b) => b.s - a.s);
      if (!pairs.length) return { ok: false, text: `${la} has no output that ${lb} can take.` };
      const made = [];
      for (const p of pairs) { if (ed.connect([A.id, p.o.name], [B.id, p.i.name])) { made.push(`${p.o.label || p.o.name} → ${p.i.label || p.i.name}`); break; } }
      // a picture wire between two step nodes also runs them in that order
      if (made.length && pairs[0].o.type !== 'flow') { const fo = portOf(ta, 'out', 'flow'), fi = portOf(tb, 'in', 'flow'); if (fo && fi && !g.wires.some(w => w.to[0] === B.id && w.to[1] === fi.name)) ed.connect([A.id, fo.name], [B.id, fi.name]); }
      tp.touched();
      if (!made.length) return { ok: false, text: `I could not wire ${la} to ${lb}: it would make a loop, or the wire is there already.` };
      return { text: `Wired ${la} to ${lb} (${made.join(', ')}).`, changes: [{ what: 'Wire', from: '—', to: `${la} → ${lb}` }], undo: () => tp.restore(snap), nodeId: B.id, subjectLabel: lb };
    },
  },
  {
    id: 'template.run', name: 'Run the Template', cat: 'template', acts: ['run', 'start', 'play', 'render', 'capture', 'go', 'continue', 'apply', 'make'],
    summary: 'Runs the chat’s Template: its nodes in wire order, each showing its progress.',
    params: [],
    match(frame, ctx) {
      const tp = tpl(ctx);
      if (!tp || frame.kind === 'question') return null;
      if (!['run', 'start', 'play', 'render', 'capture', 'go', 'continue', 'apply', 'make'].includes(frame.act)) return null;
      // (“run it” after a Template change: the Template)
      if (!TEMPLATE_WORDS.test(frame.text) && !(['run', 'start', 'play'].includes(frame.act) && senseOf(frame, ctx).sense === 'node')) return null;
      if (/\b(add|insert|remove|delete|connect|wire)\b/i.test(frame.text)) return null;
      return { score: ['run', 'start', 'play'].includes(frame.act) ? 1.95 : 1.6, args: {}, sure: true, why: 'Run the Template.' };
    },
    async run(args, ctx) {
      const tp = tpl(ctx);
      if (!tp) return { ok: false, text: 'The Template is not ready.' };
      const ed = tp.editor();
      if (ed.running) return { ok: false, text: 'The Template is running already.' };
      if (!ed.graph.nodes.length) return { ok: false, text: 'The Template has no nodes yet. Say “add a look node”, or press + Starter in the Template tab.' };
      const t0 = performance.now();
      await ed.run();
      const st = [...ed.state.values()], ok = st.filter(s => s.state === 'done').length, bad = st.filter(s => s.state === 'error');
      const outs = ed.graph.nodes.filter(n => ed.types.get(n.type)?.output && ed.outputs.get(n.id));
      return { ok: !bad.length || ok > 0, text: `Ran the Template: ${plural(ok, 'node')} done${bad.length ? `, ${bad.length} failed (${bad.map(b => b.error).filter(Boolean).slice(0, 2).join('; ')})` : ''} in ${((performance.now() - t0) / 1000).toFixed(1)} s.${outs.length ? ` ${plural(outs.length, 'output')} filled — see the Template tab.` : ''}`, offer: tp.shown() ? null : { label: 'Open the Template', skill: 'template.open', args: {} } };
    },
  },
  {
    id: 'template.list', name: 'What is in the Template', cat: 'template', kinds: ['question'], acts: ['list', 'show', 'show_me', 'tell', 'explain', 'count', 'find'],
    summary: 'Says which nodes the chat’s Template has, in run order, with their values and wires.',
    params: [],
    match(frame, ctx) {
      const tp = tpl(ctx);
      if (!tp || !TEMPLATE_WORDS.test(frame.text)) return null;
      const q = frame.kind === 'question' || ['list', 'count', 'tell', 'explain'].includes(frame.act);
      if (!q) return null;
      if (/\bhow (do|can|to)\b/i.test(frame.text)) return null;
      return { score: 1.7, args: {}, sure: true };
    },
    async run(args, ctx) {
      const tp = tpl(ctx), g = tp?.graph(), types = tp?.types();
      if (!g?.nodes.length) return { text: 'The Template is empty. Say “add a look node”, “turn it into nodes” after a request, or press + Starter in the Template tab.', answer: true };
      const nodes = inOrder(g);
      const lines = nodes.map((n, i) => {
        const t = types.get(n.type), wired = wiredInputs(g, n.id);
        const vals = (t?.inputs || []).filter(p => p.field && !wired.has(p.name) && n.values?.[p.name] !== undefined && n.values[p.name] !== '').slice(0, 4).map(p => `${p.label || p.name} ${show(n.values[p.name])}`);
        const from = g.wires.filter(w => w.to[0] === n.id).map(w => nodes.findIndex(x => x.id === w.from[0]) + 1).filter(k => k > 0);
        return `${i + 1}. ${t?.name || n.type}${vals.length ? ' — ' + vals.join(', ') : ''}${from.length ? ` (from ${[...new Set(from)].join(', ')})` : ''}`;
      });
      return { text: `The Template has ${plural(nodes.length, 'node')} and ${plural(g.wires.length, 'wire')}:\n${lines.join('\n')}`, answer: true };
    },
  },
  {
    id: 'template.cinemaWorkflow', name: 'Build & view grouped Cinema Pipeline in Template', cat: 'template', anyAct: true,
    acts: ['show', 'show_me', 'view', 'open', 'create', 'make', 'build', 'add', 'generate', 'put', 'lay', 'display'],
    summary: 'Builds and opens the complete Cinema Production Node Pipeline inside the Template tab, grouped by Scenario, Directing, Shooting, Rendering, Editing, Colorist, and connected to one unified Video Output node.',
    params: [{ name: 'heroName', type: 'text', label: 'Hero Building', def: '' }],
    match(frame) {
      const t = String(frame.text || '').toLowerCase();
      const hasNodeOrTpl = /\b(template|templates|nodes?|node system|node editor|node template|graph|workflow|pipeline)\b/.test(t);
      const hasCinemaTerms = /\b(cinema|cinematic|video|directing|shooting|colorist|scenario|editing|trailer|photoreal|webcodecs|all features|those changes|that change|every process)\b/.test(t);
      if (!hasNodeOrTpl || !hasCinemaTerms) return null;
      if (/\b(group|categor|organize)\b/.test(t) && !/\b(add|build|create|make|view|show|pipeline|cinema|video)\b/.test(t)) return null;
      const m = /\b(?:for|of|about|starring)\s+([a-z0-9 _-]{2,32})$/i.exec(frame.text || '');
      const heroName = m && !/\b(the|node|nodes|template|system|video)\b/i.test(m[1]) ? m[1].trim() : '';
      return { score: 2.15, args: { heroName }, sure: true, why: 'Builds the grouped Cinema Pipeline in the Template node editor and opens it.' };
    },
    async run(args, ctx) {
      const tp = tpl(ctx);
      if (!tp) return { ok: false, text: 'Template system is not available in this context.' };
      const ed = tp.editor(), snap = tp.snapshot();
      const g = ed.cinemaPipeline({ heroName: args.heroName || ctx?.memory?.own?.scenarioSpec?.heroLabel || '' });
      tp.touched();
      tp.show();
      const groupList = (g.groups || []).map(x => `${x.icon || ''} ${x.title}`).join(' → ');
      return {
        text: `Built & opened the grouped Cinema Pipeline (${g.nodes.length} nodes, ${g.wires.length} wires, ${(g.groups || []).length} process groups: ${groupList}) ending in ONE Video Output node.`,
        changes: [{ what: 'Cinema Node Pipeline', from: `${snap?.nodes?.length || 0} nodes`, to: `${g.nodes.length} nodes · ${(g.groups || []).length} groups` }],
        undo: () => tp.restore(snap),
        offer: { label: 'Open the Template', skill: 'template.open', args: {} },
      };
    },
  },
  {
    id: 'template.groupByProcess', name: 'Group template nodes by process', cat: 'template', anyAct: true,
    acts: ['group', 'categorize', 'organize', 'arrange', 'sort', 'tidy'],
    summary: 'Groups all nodes in the Template into visual Process Groups (Scenario, Directing, Shooting, Rendering, Editing, Colorist, Video Output) and connects them to one Video Output node.',
    params: [],
    match(frame, ctx) {
      if (!tpl(ctx)) return null;
      const t = String(frame.text || '').toLowerCase();
      const wantsGroup = /\b(group|categor\w+|organize|sort|bundle)\b/.test(t);
      const hasContext = /\b(process|processes|template|nodes?|node system|editing|shooting|directing|scenario|colorist|workflow)\b/.test(t);
      if (!wantsGroup || !hasContext) return null;
      return { score: 2.1, args: {}, sure: true, why: 'Organizes Template nodes into labeled Process Groups ending in Video Output.' };
    },
    async run(args, ctx) {
      const tp = tpl(ctx), ed = tp?.editor(), snap = tp?.snapshot();
      if (!ed) return { ok: false, text: 'Template system is not available.' };
      if (!ed.graph.nodes.length) {
        ed.cinemaPipeline({});
      } else {
        ed.autoGroupByProcess({ arrange: true, singleVideoOutput: true });
      }
      tp.touched();
      tp.show();
      const groups = ed.graph.groups || [];
      return {
        text: `Grouped ${ed.graph.nodes.length} nodes into ${groups.length} process groups (${groups.map(g => g.title).join(', ')}) wired to a single Video Output node.`,
        changes: [{ what: 'Process Groups', from: `${snap?.groups?.length || 0} groups`, to: `${groups.length} groups` }],
        undo: () => tp.restore(snap),
        offer: { label: 'Open the Template', skill: 'template.open', args: {} },
      };
    },
  },
  {
    id: 'template.open', name: 'Open the Template', cat: 'template', acts: ['open', 'show', 'show_me', 'go', 'switch', 'look'],
    summary: 'Shows the chat’s Template (the node editor).',
    params: [],
    match(frame, ctx) {
      if (!tpl(ctx) || frame.kind === 'question' || !TEMPLATE_WORDS.test(frame.text)) return null;
      if (!['open', 'show', 'show_me', 'go', 'switch', 'look'].includes(frame.act)) return null;
      if (/\b(as|into)\s+(a\s+)?(nodes?|template)\b/i.test(frame.text)) return null;
      return { score: 1.8, args: {}, sure: true };
    },
    async run(args, ctx) { tpl(ctx)?.show(); return { text: 'The Template is open (the Chat tab is next to it).' }; },
  },
  {
    id: 'template.fromLast', name: 'Last request as nodes', cat: 'template', anyAct: true,
    summary: 'Lays the last request out as grouped process nodes in the Template (“turn it into nodes”, “make a template from that”, “open it as nodes”).',
    params: [],
    match(frame, ctx) {
      if (!tpl(ctx) || frame.kind === 'question') return null;
      const t = frame.text.toLowerCase();
      if (!(/\b(turn|make|put|lay|convert|save|build|open|change|show)\b.*\b(as|into|to|in)\s+(a\s+)?(nodes?|template|node graph|graph)\b/.test(t) || /\b(make|build|create|save)\s+(a\s+)?(template|node graph|graph)\s+(of|from|out of|for)\b/.test(t))) return null;
      return { score: 1.95, args: {}, sure: true, why: 'The last request, step by step, as process-grouped nodes.' };
    },
    async run(args, ctx) {
      const tp = tpl(ctx), plan = ctx.memory.lastPlan;
      if (!tp || !plan?.length) return { ok: false, text: 'There is no request to lay out yet — ask me to do something first.' };
      const ed = tp.editor(), snap = tp.snapshot(), count0 = ed.graph.nodes.length;
      const n = ed.fromSteps(plan.map(s => ({ skill: s.skill, args: s.args })));
      tp.touched();
      tp.show();
      return { text: `Laid the last request out as ${plural(n, 'node')} grouped into ${(ed.graph.groups || []).length} process group(s) in the Template.`, changes: [{ what: 'Template', from: plural(count0, 'node'), to: `${plural(ed.graph.nodes.length, 'node')} · ${(ed.graph.groups || []).length} groups` }], undo: () => tp.restore(snap), offer: { label: 'Open the Template', skill: 'template.open', args: {} } };
    },
  },
];
