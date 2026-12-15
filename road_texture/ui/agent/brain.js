// Brain · thinking. Three steps for every message, each written down so the chat can show it:
//   Understanding - the parser's frames (what each clause asks) and the spelling it fixed;
//   Brain         - for each frame: which scene objects it names (resolve), which skills could do it and how
//                   well each fits (score), the one chosen and the values it will use, or the question to ask
//                   when two readings are close or something is missing;
//   Processing    - the skills run one after another, each reporting what changed (from -> to), checked
//                   afterwards, with an undo step on the shared Ctrl+Z stack.
// Memory: each chat keeps what it was last about (focus objects, the last skill and values, variables, names
// given to things, facts). A child chat reads its parents' memory as well; a new top chat starts empty.

import * as L from './lexicon.js';
import { parse, describeNP } from './parser.js';
import { lemma, editDistance, fmtNum } from './language.js';
import { producedBy } from './domain.js';
import { subjectNow, pointsBack, describeSubject } from './senses.js';

// the scene editor saves layer edits a moment later; a step waits for the earlier ones, so two saves never race
const scenesSaved = () => Promise.resolve(window.rtaSceneAPI?.whenSaved?.()).catch(() => {});

const pluralWord = w => /(s|x|z|ch|sh)$/.test(w) ? w + 'es' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's';

// ================================================================== memory
export class Memory {
  constructor(own = {}, inherited = []) {
    this.own = Object.assign({ focus: [], focusLabel: '', last: null, variables: {}, aliases: {}, facts: [], renders: [], pending: null, turns: 0, subject: null, lastPlan: null }, own || {});
    this.inherited = inherited || [];   // parents' memories, nearest first
  }
  // what “it” is now: {kind: render|node|objects|light|view|setting, label, turn, rid?, nodeId?}
  get subject() { return this.own.subject || this.inherited.find(m => m.subject)?.subject || null; }
  set subject(v) { this.own.subject = v; }
  // the last request that did something, step by step ({skill, args, act}), for “do the same but …”
  get lastPlan() { return this.own.lastPlan?.length ? this.own.lastPlan : (this.inherited.find(m => m.lastPlan?.length)?.lastPlan || null); }
  get focus() { return this.own.focus?.length ? this.own.focus : (this.inherited.find(m => m.focus?.length)?.focus || []); }
  set focus(ids) { this.own.focus = [...new Set(ids || [])]; }
  get last() { return this.own.last || this.inherited.find(m => m.last)?.last || null; }
  set last(v) { this.own.last = v; }
  variable(name) {
    const k = String(name).toLowerCase();
    if (k in this.own.variables) return this.own.variables[k];
    for (const m of this.inherited) if (m.variables && k in m.variables) return m.variables[k];
    return undefined;
  }
  allVariables() { const out = {}; for (const m of [...this.inherited].reverse()) Object.assign(out, m.variables || {}); return Object.assign(out, this.own.variables); }
  setVariable(name, v) { this.own.variables[String(name).toLowerCase()] = v; }
  alias(name) {
    const k = String(name).toLowerCase();
    return this.own.aliases[k] || this.inherited.find(m => m.aliases?.[k])?.aliases[k] || null;
  }
  allAliases() { const out = {}; for (const m of [...this.inherited].reverse()) Object.assign(out, m.aliases || {}); return Object.assign(out, this.own.aliases); }
  facts() { return [...this.inherited.flatMap(m => m.facts || []), ...this.own.facts]; }
  toJSON() { return this.own; }
}

// ================================================================== resolving noun phrases to scene objects
const PLURAL_DETS = new Set(['these', 'those', 'some', 'all']);
function synonymGroup(w) {
  for (const [k, ws] of Object.entries(L.OBJECT_WORDS)) if (k === w || ws.includes(w)) return ws.concat(k);
  return null;
}
export function matchLayer(layer, words) {
  const lw = layer._agWords || [];
  if (!words.length) return 0;
  let total = 0, headOk = false;
  words.forEach((w, i) => {
    let s = 0;
    if (lw.includes(w)) s = 1;
    else {
      const g = synonymGroup(w);
      if (g && lw.some(x => g.includes(x))) s = 0.75;
      else if (L.TYPE_WORDS[layer.role]?.includes(w) || (layer.role === 'asset' && ['asset', 'prop', 'object', 'thing', 'item', 'model'].includes(w))) s = 0.7;
      else if (w.length >= 4 && lw.some(x => x.startsWith(w) || w.startsWith(x) && x.length >= 4)) s = 0.55;
      else if (w.length >= 5 && lw.some(x => Math.abs(x.length - w.length) <= 1 && editDistance(x, w, 1) <= 1)) s = 0.5;
    }
    if (i === words.length - 1 && s > 0) headOk = true;
    total += s;
  });
  if (!headOk && !words.slice(0, -1).some(w => lw.includes(w))) return 0;
  return total / words.length;
}

// a noun phrase that means what the steps before acted on: “it”, “them”, “the copies”, “the first one”
function refersBack(np) {
  if (!np) return false;
  const ws = np.words || [];
  if (np.pronoun && !ws.length) return true;
  if (ws.length && ws.every(w => /^(copy|copies|duplicate|duplicates|clone|clones|instance|instances|new|ones|one)$/.test(w))) return true;
  return np.ordinal != null && ws.every(w => /^(one|ones|object|objects|thing|things|item|items|them)$/.test(w));
}
export function resolveTargets(np, frame, ctx) {
  const { K, memory } = ctx;
  const all = K.layers().filter(l => l && l.id);
  const byId = new Map(all.map(l => [l.id, l]));
  const sel = (K.sceneAPI?.selectedIds || []).filter(id => byId.has(id));
  const out = (ids, how, label, extra = {}) => ({ ids: [...new Set(ids)].filter(id => byId.has(id)), how, label, ...extra });
  const visible = all.filter(l => l.visible !== false);
  if (!np) {
    if (sel.length) return out(sel, 'selection', `the ${sel.length} selected object${sel.length === 1 ? '' : 's'}`);
    const f = memory.focus.filter(id => byId.has(id));
    if (f.length) return out(f, 'memory', memory.own.focusLabel || `the ${f.length} object(s) we talked about`);
    return out([], 'none', 'nothing');
  }
  // a list (“the house and the garage”): each part on its own, then together
  if (np.also?.length) {
    const parts = [{ ...np, also: null }, ...np.also].map(p => resolveTargets(p, frame, ctx));
    const found = parts.filter(p => p.ids.length), ids = [...new Set(found.flatMap(p => p.ids))];
    if (!found.length) return out([], 'nomatch', describeNP(np), { words: parts.flatMap(p => p.words || []) });
    const missing = parts.filter(p => !p.ids.length).map(p => p.label);
    const label = found.map(p => p.label).join(' and ') + (missing.length ? ` (nothing matches ${missing.join(', ')})` : '');
    const asked = found.find(p => p.ask);
    if (asked) {
      const rest = ids.filter(id => !asked.ids.includes(id));
      return out(ids, 'ambiguous', label, { ask: { ...asked.ask, options: asked.ask.options.map(o => ({ ...o, ids: [...o.ids, ...rest], label: o.label })) } });
    }
    return out(ids, found.every(p => ['name', 'alias', 'superlative', 'ordinal'].includes(p.how)) ? 'name' : found[0].how, label);
  }
  // a name given earlier ("the lobby chairs")
  const aliasKey = np.words.join(' ');
  const al = aliasKey && memory.alias(aliasKey);
  if (al) return out(al, 'alias', `“${aliasKey}” (${al.length})`);
  if (np.pronoun === 'others') { const f = new Set(memory.focus); return out(visible.filter(l => !f.has(l.id)).map(l => l.id), 'others', 'the others'); }
  if (np.pronoun && !np.words.length) {
    // (while planning, “it” after “select the tower, …” is the tower that part will select)
    const f = (ctx.planFocus?.length ? ctx.planFocus : memory.focus).filter(id => byId.has(id));
    if (f.length) return out(f, 'memory', (ctx.planFocus?.length && ctx.planSubject?.kind === 'objects' ? ctx.planSubject.label : memory.own.focusLabel) || 'what we talked about');
    if (sel.length) return out(sel, 'selection', `the ${sel.length} selected`);
    return out([], 'none', 'nothing (nothing was talked about or selected yet)');
  }
  if (np.selected && !np.words.length) return out(sel, 'selection', `the ${sel.length} selected`);
  // “the copies”, “the new ones”: what the last step made (it is what we talk about now)
  if (np.words.length && np.words.every(w => /^(copy|copies|duplicate|duplicates|clone|clones|instance|instances|new|ones|one)$/.test(w)) && np.words.some(w => !/^(new|ones|one)$/.test(w)) && memory.own.lastMade?.length) {
    const f = memory.own.lastMade.filter(id => byId.has(id));
    if (f.length) return out(f, 'memory', `the ${f.length} ${f.length === 1 ? 'copy' : 'copies'}`);
  }
  // “the first one”, “the last one” of what we talked about (in the order it was said), else of the selection
  if (np.ordinal != null && !np.words.filter(w => !['one', 'ones', 'object', 'objects', 'thing', 'things', 'item', 'items', 'them'].includes(w)).length) {
    const f = (ctx.planFocus?.length ? ctx.planFocus : memory.focus).filter(id => byId.has(id)), from = f.length ? f : sel;
    if (from.length) {
      const id = np.ordinal === -1 ? from[from.length - 1] : from[np.ordinal - 1];
      if (!id) return out([], 'nomatch', `there is no #${np.ordinal} of the ${from.length}`);
      return out([id], 'ordinal', byId.get(id)?.name || 'that one');
    }
  }
  if ((np.everything || np.all || np.scene) && !np.words.filter(w => !['object', 'thing', 'scene', 'layer', 'item'].includes(w)).length) {
    const pool = frame?.act === 'show' ? all : visible;
    return out(pool.map(l => l.id), 'all', `all ${pool.length} objects`);
  }
  // by name, type, group
  const words = np.words.filter(w => !['object', 'objects', 'thing', 'item', 'layer', 'one', 'model', 'mesh'].includes(w) || np.words.length === 1);
  let cands = [];
  for (const l of (np.visible === false || frame?.act === 'show' ? all : all)) {
    const s = matchLayer(l, words);
    if (s >= 0.5) cands.push({ l, s });
  }
  if (!cands.length) return out([], 'nomatch', describeNP(np), { words });
  const best = Math.max(...cands.map(c => c.s));
  // an object named so wins over ones that are only alike (“house” → House, not Tower)
  cands = cands.filter(c => c.s >= (best >= 0.99 ? 0.99 : best - 0.26));
  let list = cands.map(c => c.l);
  if (np.visible === true) list = list.filter(l => l.visible !== false);
  if (np.visible === false) list = list.filter(l => l.visible === false);
  if (np.selected) { const s = new Set(sel); list = list.filter(l => s.has(l.id)); }
  if (np.color) {
    const want = hexRgb(np.color);
    const scored = list.map(l => ({ l, d: rgbDist(K.colorOf(l.id), want) })).filter(x => x.d != null);
    if (scored.length) { const md = Math.min(...scored.map(x => x.d)); list = scored.filter(x => x.d <= Math.max(md * 1.6, 70)).map(x => x.l); }
  }
  if (np.within) {
    const w = resolveTargets(np.within, null, ctx);
    if (w.ids.length) {
      const boxes = w.ids.map(id => K.boxOf(id)).filter(Boolean);
      const wset = new Set(w.ids);
      list = list.filter(l => !wset.has(l.id) && boxes.some(b => { const c = K.boxOf(l.id)?.getCenter(new K.THREE.Vector3()); return c && b.clone().expandByScalar(0.3).containsPoint(c); }));
    } else {
      const gw = np.within.words;
      list = list.filter(l => gw.some(x => (l._agWords || []).includes(x)));
    }
  }
  if (!list.length) return out([], 'nomatch', describeNP(np), { words });
  // which ones: superlative, ordinal, count
  if (np.superlative) {
    const m = metric(np.superlative.key, list, ctx);
    list = m.sort((a, b) => (a.v - b.v) * np.superlative.order).map(x => x.l);
    const n = np.count || 1;
    const nouns = n > 1 && np.words.length ? [...np.words.slice(0, -1), pluralWord(np.words[np.words.length - 1])] : np.words;
    return out(list.slice(0, n).map(l => l.id), 'superlative', `the ${n > 1 ? n + ' ' : ''}${np.superlative.word} ${nouns.join(' ')} (${list.slice(0, n).map(l => l.name).join(', ')})`);
  }
  if (np.ordinal != null) {
    list.sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
    const l = np.ordinal === -1 ? list[list.length - 1] : list[np.ordinal - 1];
    if (!l) return out([], 'nomatch', `there is no #${np.ordinal}`);
    return out([l.id], 'ordinal', l.name);
  }
  if (np.count != null && np.count < list.length) {
    const near = metric('distance', list, ctx).sort((a, b) => a.v - b.v).map(x => x.l);
    list = near.slice(0, np.count);
    return out(list.map(l => l.id), 'count', `${np.count} ${np.words.join(' ')} (the nearest)`);
  }
  const plural = np.all || np.everything || (np.count || 0) > 1 || PLURAL_DETS.has(np.det) || np.raw.some(r => /s$/i.test(r) && lemma(r.toLowerCase()) !== r.toLowerCase() && np.words.includes(lemma(r.toLowerCase())));
  if (!plural && list.length > 1) {
    const s = new Set(sel), inSel = list.filter(l => s.has(l.id));
    if (inSel.length === 1) return out([inSel[0].id], 'name+selection', inSel[0].name);
    const f = new Set(memory.focus), inF = list.filter(l => f.has(l.id));
    if (inF.length === 1) return out([inF[0].id], 'name+memory', inF[0].name);
    const near = metric('distance', list, ctx).sort((a, b) => a.v - b.v).map(x => x.l);
    return out(list.map(l => l.id), 'ambiguous', `${list.length} × ${np.words.join(' ')}`, {
      ask: { question: `I found ${list.length} objects called “${np.words.join(' ')}”. Which one?`, options: [
        { label: `All ${list.length}`, ids: list.map(l => l.id) },
        ...near.slice(0, 6).map(l => ({ label: l.name, ids: [l.id] })),
      ] },
    });
  }
  return out(list.map(l => l.id), 'name', `${list.length === 1 ? list[0].name : list.length + ' × ' + np.words.join(' ')}`);
}

function metric(key, list, ctx) {
  const { K } = ctx, cam = window.rta3DView?.camera, THREE = K.THREE;
  return list.map(l => {
    const b = K.boxOf(l.id);
    let v = 0;
    if (b && THREE) {
      const size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
      if (key === 'size') v = size.length();
      else if (key === 'height') v = size.y;
      else if (key === 'top') v = b.max.y;
      else if (key === 'width') v = Math.max(size.x, size.z);
      else if (key === 'length') v = Math.max(size.x, size.z);
      else if (key === 'distance') v = cam ? cam.position.distanceTo(c) : c.length();
      else if (key === 'screenx') v = cam ? c.clone().project(cam).x : c.x;
      else if (key === 'age') v = Number(String(l.id).replace(/\D/g, '').slice(-9)) || 0;
    } else v = key === 'distance' ? 1e9 : 0;
    return { l, v };
  });
}
const hexRgb = h => { const n = parseInt(String(h).slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
function rgbDist(a, b) { if (!a || !b) return null; const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2]; return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) / 3; }

// ================================================================== the reasoner
export class Brain {
  constructor({ K, skills }) { this.K = K; this.skills = skills; }

  understand(text) {
    const K = this.K;
    K.layers();
    return parse(text, { vocab: K.vocab, isName: w => K.isName(w) });
  }

  // all candidate readings of one frame, best first
  candidates(frame, ctx) {
    const res = [];
    for (const s of this.skills.list()) {
      if (!s.match) continue;
      if (s.acts && !s.acts.includes(frame.act) && !(frame.altActs || []).some(a => s.acts.includes(a)) && !(s.kinds || []).includes(frame.kind) && !(s.anyAct)) continue;
      let m;
      try { m = s.match(frame, ctx); } catch (e) { m = null; console.warn('agent: match of', s.id, 'failed', e); }
      if (m && m.score > 0) res.push({ skill: s, ...m });
    }
    return res.sort((a, b) => b.score - a.score);
  }

  plan(parsed, ctx) {
    const steps = [], thoughts = [];
    const mem = ctx.memory;
    ctx.parsed = parsed;      // the whole sentence, for skills that read past their own part
    ctx.planSubject = null;   // what an earlier part of this sentence will leave behind (“… and make it golden”)
    ctx.planFocus = null;     // the objects an earlier part will act on (“select the tower, make it red”)
    ctx.planned = steps;
    ctx._senses = new Map();
    for (const [i, f] of parsed.clauses.entries()) {
      ctx.frame = f; ctx.frameIndex = i; ctx._targets = new Map();
      if (f.kind === 'redo') {
        const r = this.planRedo(f, ctx, i);
        thoughts.push(...r.thoughts); steps.push(...r.steps);
        if (r.stop) break;
        continue;
      }
      if (f.kind === 'command' && f.negated && !['disable', 'stop', 'hide', 'delete'].includes(f.act)) {
        thoughts.push(`Part ${i + 1}: said with “not” — nothing to do.`);
        steps.push({ skill: this.skills.get('chat.say'), args: { text: 'Okay — I will leave that as it is.' }, frame: f, score: 1, why: 'negated' });
        continue;
      }
      // a part that only gives values to a step before it (“… and use the airy look with strength 1.5”)
      if (steps.length && f.kind === 'command') {
        const ab = this.absorbInto(steps, f, ctx);
        if (ab) { thoughts.push(`Part ${i + 1} (“${f.text}”) adds to ${ab.step.skill.name}: ${ab.why}`); continue; }
      }
      const cands = this.candidates(f, ctx);
      const top = cands[0], second = cands[1];
      const line = cands.slice(0, 4).map(c => `${c.skill.name} ${c.score.toFixed(2)}`).join(' · ');
      thoughts.push(`Part ${i + 1} (${f.kind}${f.act ? ': ' + f.act : ''}): ${line || 'no skill fits'}.`);
      if (!top || top.score < 0.3) {
        steps.push({ skill: this.skills.get('help.unknown'), args: { frame: f }, frame: f, score: 0, why: 'nothing fits' });
        continue;
      }
      if (top.ask) { steps.push({ skill: top.skill, args: top.args, frame: f, score: top.score, ask: top.ask, why: top.why }); break; }
      // two different skills almost equally good: ask which one was meant
      if (second && second.skill.id !== top.skill.id && top.score - second.score < 0.08 && top.score < 1.6 && !top.sure) {
        steps.push({ skill: top.skill, args: top.args, frame: f, score: top.score, why: top.why, ask: {
          question: `Do you mean “${top.skill.name}” or “${second.skill.name}”?`,
          options: [{ label: top.skill.name, choose: 0 }, { label: second.skill.name, choose: 1 }],
          choices: [{ skill: top.skill.id, args: top.args }, { skill: second.skill.id, args: second.args }],
        } });
        break;
      }
      if (top.why) thoughts.push('  → ' + top.why);
      for (const c of top.before || []) { const sk = this.skills.get(c.skill); if (sk) { steps.push({ skill: sk, args: c.args, frame: f, score: top.score, why: c.why }); thoughts.push(`  first: ${sk.name}${c.why ? ' — ' + c.why : ''}`); } }
      steps.push({ skill: top.skill, args: top.args, frame: f, score: top.score, why: top.why });
      for (const c of top.chain || []) { const sk = this.skills.get(c.skill); if (sk) { steps.push({ skill: sk, args: c.args, frame: f, score: top.score, why: c.why }); thoughts.push(`  then: ${sk.name}${c.why ? ' — ' + c.why : ''}`); } }
      this.notePlanned(steps, ctx);
    }
    return { steps, thoughts };
  }

  // the subject the steps planned so far leave behind, for the parts after them
  notePlanned(steps, ctx) {
    for (let k = steps.length - 1; k >= 0; k--) {
      const nodeId = steps[k].args?.nodeId || null;
      const kind = producedBy(steps[k].skill?.id, { nodeId });
      if (!kind || kind === 'setting') continue;
      const labels = { render: 'the picture made before', node: 'the node changed before', template: 'the Template', objects: steps[k].args?.targetLabel || 'the objects of the part before', light: 'the light', view: 'the view' };
      ctx.planSubject = { kind, label: labels[kind] || kind, by: steps[k].skill.id, nodeId };
      if (kind === 'objects' && steps[k].args?.ids?.length) ctx.planFocus = [...steps[k].args.ids];
      return;
    }
  }

  // a part that only adds values to a planned step: the step's skill decides (absorb), last step first
  absorbInto(steps, f, ctx, opt = {}) {
    for (let k = steps.length - 1; k >= 0; k--) {
      const st = steps[k];
      if (!st.skill) continue;
      let r = null;
      try { r = st.skill.absorb ? st.skill.absorb(f, st.args || {}, ctx, opt) : null; } catch (e) { console.warn('agent: absorb of', st.skill.id, 'failed', e); }
      if (!r && opt.redo) r = this.retarget(st, f, ctx) || this.reparam(st, f);
      if (r) { st.args = r.args; return { step: st, why: r.why || 'new values', index: k }; }
    }
    return null;
  }
  // “do the same for the tower”: a step that acted on objects acts on the newly named ones
  retarget(st, f, ctx) {
    if (!('ids' in (st.args || {})) || !f.target || pointsBack(f)) return null;
    if (f.act && !['find', 'select', 'apply', st.act].includes(f.act)) return null;
    const r = resolveTargets(f.target, f, ctx);
    if (!r.ids.length) return null;
    return { args: { ...st.args, ids: r.ids, targetLabel: r.label }, why: `now on ${r.label}` };
  }
  // a named value that is one of the step's parameters (“… with size 2048”)
  reparam(st, f) {
    const out = { ...st.args }, done = [];
    for (const p of st.skill.params || []) {
      const v = f.params?.[p.name];
      if (!v) continue;
      if (p.type === 'number' && v.num != null) { out[p.name] = v.num; done.push(`${p.label || p.name} ${v.num}`); }
      else if ((p.type === 'select' || p.type === 'choice') && v.text) { const o = (p.options || []).find(x => String(x).toLowerCase() === v.text.toLowerCase()); if (o) { out[p.name] = o; done.push(`${p.label || p.name} ${o}`); } }
      else if (p.type === 'text' && (v.text || v.num != null)) { out[p.name] = v.text ?? String(v.num); done.push(`${p.label || p.name} “${out[p.name]}”`); }
    }
    return done.length ? { args: out, why: done.join(', ') } : null;
  }

  // “do the same thing but change the look to airy”: the last request's steps again, each change given to the
  // step it belongs to (or added as a step of its own)
  planRedo(f, ctx, i) {
    const base = ctx.memory.lastPlan, thoughts = [];
    if (!base?.length) {
      const last = ctx.memory.last;
      if (last && this.skills.get(last.skill)) return { steps: [{ skill: this.skills.get(last.skill), args: { ...(last.args || {}) }, frame: f, score: 1.5, why: 'the last step again' }], thoughts: [`Part ${i + 1}: the last step again (${this.skills.get(last.skill).name}).`] };
      return { steps: [{ skill: this.skills.get('chat.say'), args: { text: 'There is nothing to do again yet — tell me what to do first.' }, frame: f, score: 1 }], thoughts: [`Part ${i + 1}: asked to repeat, but nothing was done in this chat yet.`], stop: true };
    }
    const steps = base.map(b => ({ skill: this.skills.get(b.skill), args: JSON.parse(JSON.stringify(b.args || {})), act: b.act, frame: f, score: 1.5, why: 'from the last request', redo: true })).filter(x => x.skill);
    thoughts.push(`Part ${i + 1}: the last request again — ${steps.map(x => x.skill.name).join(' → ')}${f.change ? `, changed: “${f.change}”` : ''}.`);
    const undo = f.instead ? (base.undoIds || base.flatMap(b => b.undoIds || [])) : [];
    if (f.instead && undo.length) { steps.unshift({ skill: this.skills.get('chat.undoSteps'), args: { ids: undo }, frame: f, score: 1.5, why: 'instead: the last change goes first' }); thoughts.push('  “instead”: I undo what the last request changed first.'); }
    this.notePlanned(steps, ctx);
    const touched = new Set(), added = new Set();
    for (const c of f.changes || []) {
      ctx.frame = c; ctx._targets = new Map();
      // a change with no verb of its own (“… but airy”, “moody instead”) is applied to what is done again
      if (!c.verb && (!c.act || c.act === 'find') && c.kind === 'command') { c.act = 'apply'; c.trace.push('… a change with no verb of its own: apply it to what is done again.'); }
      const ab = this.absorbInto(steps, c, ctx, { redo: true });
      if (ab) { touched.add(ab.step); thoughts.push(`  “${c.text}” → ${ab.step.skill.name}: ${ab.why}.`); continue; }
      const cands = this.candidates(c, ctx), top = cands[0];
      if (!top || top.score < 0.3) { thoughts.push(`  “${c.text}”: no step of the last request takes it, and no skill fits.`); steps.push({ skill: this.skills.get('help.unknown'), args: { frame: c }, frame: c, score: 0 }); continue; }
      for (const b of top.before || []) { const sk = this.skills.get(b.skill); if (sk) steps.push({ skill: sk, args: b.args, frame: c, score: top.score }); }
      const own = { skill: top.skill, args: top.args, frame: c, score: top.score, why: top.why, ask: top.ask };
      steps.push(own); added.add(own);
      for (const b of top.chain || []) { const sk = this.skills.get(b.skill); if (sk) steps.push({ skill: sk, args: b.args, frame: c, score: top.score }); }
      thoughts.push(`  “${c.text}” → a step of its own: ${top.skill.name} ${top.score.toFixed(2)}.`);
      this.notePlanned(steps, ctx);
    }
    // “airy instead”: only the grade changes, so the picture is not made again — the new look takes the old
    // one's place on the same picture
    const changed = [...touched, ...added];
    if (f.instead && changed.length && changed.every(st => st.skill.id === 'render.enhance')) {
      const drop = steps.filter(st => st.skill.id === 'render.passes' && !touched.has(st));
      if (drop.length) {
        for (const d of drop) steps.splice(steps.indexOf(d), 1);
        for (const st of changed) { delete st.args.fresh; delete st.args.source; }
        thoughts.push('  only the look changes: graded again from the same picture, not rendered again.');
      }
    }
    ctx.frame = f;
    return { steps, thoughts };
  }

  // a whole message: understand, plan, run (or ask). hooks: {step(i, info), log(text)}
  async respond(text, ctx, hooks = {}) {
    const t0 = performance.now();
    const mem = ctx.memory;
    mem.own.turns = (mem.own.turns || 0) + 1;
    // an answer to a question the agent asked
    if (mem.own.pending) {
      const r = this.answerPending(text, ctx);
      if (r) return this.runSteps(r.steps, ctx, hooks, { understanding: [`An answer to my question: “${text}”.`], brain: r.thoughts, t0 });
    }
    const parsed = this.understand(text);
    const understanding = [];
    if (parsed.corrections.length) understanding.push('Spelling: ' + parsed.corrections.map(c => `“${c.from}” → “${c.to}”`).join(', ') + '.');
    const subj = subjectNow(ctx);
    if (subj) understanding.push(`We were talking about ${describeSubject(subj)}.`);
    parsed.clauses.forEach((f, i) => {
      understanding.push(`Part ${i + 1}: “${f.text}”`); f.trace.forEach(t => understanding.push('  ' + t));
      for (const c of f.changes || []) { understanding.push(`  change: “${c.text}”`); c.trace.forEach(t => understanding.push('    ' + t)); }
    });
    if (!parsed.clauses.length) understanding.push('There was nothing to read.');
    const { steps, thoughts } = this.plan(parsed, ctx);
    return this.runSteps(steps, ctx, hooks, { understanding, brain: thoughts, t0, parsed });
  }

  answerPending(text, ctx) {
    const mem = ctx.memory, p = mem.own.pending;
    const t = String(text).trim().toLowerCase();
    mem.own.pending = null;
    if (L.NO.has(t)) return { steps: [{ skill: this.skills.get('chat.say'), args: { text: 'Okay, I left it.' } }], thoughts: ['You said no: nothing done.'] };
    let opt = null;
    if (typeof p.chosen === 'number') opt = p.options[p.chosen];
    if (!opt) {
      const n = parseInt(t, 10);
      if (Number.isFinite(n) && p.options[n - 1]) opt = p.options[n - 1];
      else if (/^(all|both|every|all of them|everything)\b/.test(t)) opt = p.options.find(o => /^all\b/i.test(o.label)) || p.options[0];
      else if (L.YES.has(t)) opt = p.options[0];
      else if (/^(the )?first/.test(t)) opt = p.options[0];
      else if (/^(the )?second/.test(t)) opt = p.options[1];
      else opt = p.options.find(o => o.label.toLowerCase() === t) || p.options.find(o => o.label.toLowerCase().includes(t) && t.length > 2);
    }
    if (!opt) return null;      // not an answer: read it as a new message
    const steps = [];
    if (p.choices && opt.choose != null) {
      const ch = p.choices[opt.choose];
      steps.push({ skill: this.skills.get(ch.skill), args: ch.args });
    } else {
      const sk = this.skills.get(p.skill);
      const args = { ...(p.args || {}) };
      if (opt.ids) { args.ids = opt.ids; args.targetLabel = opt.label; }
      if (opt.value !== undefined) args[p.slot || 'value'] = opt.value;
      steps.push({ skill: sk, args });
      for (const rest of p.rest || []) steps.push({ skill: this.skills.get(rest.skill), args: rest.args });
    }
    return { steps, thoughts: [`You chose “${opt.label}”.`] };
  }

  async runSteps(steps, ctx, hooks, info) {
    const mem = ctx.memory;
    const results = [], processing = [], ran = [];
    let asked = null, focusMoved = false;
    ctx.planFocus = null;      // running: “it” is what the steps really acted on
    for (const [i, st] of steps.entries()) {
      if (!st.skill) continue;
      // “select the house and the garage, then make them blue”: “them” is what the steps before it just acted on
      if (focusMoved && refersBack(st.frame?.target) && st.skill.match) {
        ctx.frame = st.frame; ctx._targets = new Map();
        try { const m = st.skill.match(st.frame, ctx); if (m?.args) { st.args = m.args; if (m.ask) st.ask = m.ask; } } catch (e) { console.warn('agent: match again', e); }
      }
      if (st.ask) {
        asked = st.ask;
        mem.own.pending = { skill: st.skill.id, args: st.args, options: st.ask.options, choices: st.ask.choices, slot: st.ask.slot, rest: steps.slice(i + 1).filter(x => x.skill).map(x => ({ skill: x.skill.id, args: x.args })) };
        processing.push(`Waiting for your answer: ${st.ask.question}`);
        break;
      }
      const t1 = performance.now();
      hooks.step?.(i, { name: st.skill.name, state: 'running' });
      try {
        await scenesSaved();
        const r = await st.skill.run(st.args || {}, ctx) || {};
        r.ms = Math.round(performance.now() - t1);
        results.push({ skill: st.skill.id, name: st.skill.name, ok: r.ok !== false, ...r });
        processing.push(`${st.skill.name}: ${r.text || 'done'} (${r.ms} ms)`);
        if (r.verify) { const v = await r.verify(); processing.push(v === true ? '  checked: as asked.' : '  check: ' + v); }
        if (r.focus?.length) { mem.focus = r.focus; mem.own.focusLabel = r.focusLabel || (/^(what we talked about|the \d+ selected|nothing)/.test(st.args?.targetLabel || '') ? '' : st.args?.targetLabel) || ''; focusMoved = true; }
        // (what a step made, for “the copies” later)
        if (r.focus?.length && /^object\.(duplicate|instance|array|add|create|import)/.test(st.skill?.id || '')) mem.own.lastMade = [...r.focus];
        let undoId = null;
        if (r.undo) undoId = ctx.pushUndo(r.undo, st.skill.name);
        if (st.skill.remember !== false && r.ok !== false) mem.last = { skill: st.skill.id, args: sanitizeArgs(st.args) };
        // what “it” is from now on
        // (a changed setting is kept on its own: “render it, set the exposure to 1, then make it golden” is the render)
        const kind = r.ok !== false ? producedBy(st.skill.id, r) : null;
        if (kind === 'setting') mem.own.lastSetting = { label: st.args?.label || '', controlId: st.args?.controlId || null, turn: mem.own.turns || 0 };
        else if (kind) mem.subject = { kind, turn: mem.own.turns || 0, label: r.subjectLabel || r.image?.label || (kind === 'objects' ? r.focusLabel || st.args?.targetLabel || '' : ''), rid: r.image?.rid || null, nodeId: r.nodeId || null };
        if (st.skill.remember !== false && r.ok !== false && !/^(help|info|chat)\./.test(st.skill.id)) {
          const args = sanitizeArgs(r.replayArgs || st.args);
          // an enhance of a render made earlier in this request reads the new render when done again
          if (st.skill.id === 'render.enhance' && ran.some(x => x.rid)) delete args.source;
          ran.push({ skill: st.skill.id, args, act: st.frame?.act || st.act || null, undoIds: undoId ? [undoId] : [], rid: r.image?.rid || null });
        }
        hooks.step?.(i, { name: st.skill.name, state: r.ok === false ? 'error' : 'done', result: r });
        if (r.ask) { asked = r.ask; mem.own.pending = { skill: r.ask.skill || st.skill.id, args: r.ask.args || st.args, options: r.ask.options, slot: r.ask.slot, rest: [] }; break; }
      } catch (e) {
        console.error('agent skill', st.skill.id, e);
        results.push({ skill: st.skill.id, name: st.skill.name, ok: false, text: e.message || String(e), error: true });
        processing.push(`${st.skill.name}: failed — ${e.message || e}`);
        hooks.step?.(i, { name: st.skill.name, state: 'error', error: e.message });
        break;
      }
    }
    // the request as done, for “do the same thing but …” (questions and plain replies leave the last one)
    if (ran.length) { mem.own.lastPlan = ran.map(({ rid, ...x }) => x); processing.push(`Kept as the last request: ${ran.map(x => this.skills.get(x.skill)?.name || x.skill).join(' → ')}.`); }
    const ms = Math.round(performance.now() - (info.t0 || performance.now()));
    processing.push(`All in ${ms} ms.`);
    return { results, ask: asked, thoughts: { understanding: info.understanding || [], brain: info.brain || [], processing }, ms, parsed: info.parsed || null, steps };
  }
}

function sanitizeArgs(a) {
  const out = {};
  for (const [k, v] of Object.entries(a || {})) {
    if (k === 'frame' || typeof v === 'function') continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 30) continue;
    out[k] = v;
  }
  return out;
}

// ================================================================== scoring helpers for skills
// how well a frame's words and concepts fit a skill: 0..1
export function wordFit(frame, words = [], concepts = []) {
  const fw = new Set([...(frame.words || []), ...(frame.target?.words || []), ...(frame.object2?.words || [])]);
  let s = 0;
  for (const w of words) if (fw.has(w)) s += 0.35;
  for (const c of concepts) if ((frame.concepts || []).includes(c)) s += 0.4;
  return Math.min(1, s);
}
// the relative change a frame asks for: "a bit" -> 0.15, "20%" -> 0.2, "twice" -> factor 2 ...
export function changeOf(frame, { base = 0.25, dir = null } = {}) {
  const pct = frame.values.find(v => v.unit === '%');
  const d = dir ?? (frame.comparatives[0]?.dir ?? (['decrease', 'shrink', 'darken', 'cool'].includes(frame.act) ? -1 : 1));
  if (frame.factor) return { factor: frame.factor, how: `×${fmtNum(frame.factor, 3)}` };
  if (pct) {
    if (pct.mode === 'to') return { absolutePct: pct.num, how: `to ${pct.num} %` };
    return { factor: 1 + d * pct.num / 100, how: `${d > 0 ? '+' : '−'}${pct.num} %` };
  }
  const a = frame.amount ?? base;
  return { factor: d > 0 ? 1 + a : 1 / (1 + a), how: `${d > 0 ? '+' : '−'}${Math.round(a * 100)} %${frame.amount == null ? ' (my default for “' + (frame.comparatives[0]?.word || frame.act) + '”)' : ''}` };
}
export function numberOf(frame, kind = null) {
  const v = frame.values.find(x => !kind || x.unit === kind || (kind === 'plain' && !x.unit)) || null;
  return v;
}
