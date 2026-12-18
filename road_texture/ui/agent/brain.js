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
import { readStatement, checkStatement, CHECKABLE, boxGap as boxGapOf } from './conditions.js';
import { SemanticBank, computeConfidence, HypothesisReplyGenerator, CONFIDENCE_THRESHOLD } from './semantic_memory.js';

// “it” as the parser writes it, for a change read about the objects a step acted on
const newPronounNP = () => ({ words: [], raw: ['it'], det: null, all: false, everything: false, selected: false, pronoun: 'one', count: null, ordinal: null, superlative: null, visible: null, color: null, head: null, scene: false });

// the scene editor saves layer edits a moment later; a step waits for the earlier ones, so two saves never race
const scenesSaved = () => Promise.resolve(typeof window !== 'undefined' ? window.rtaSceneAPI?.whenSaved?.() : null).catch(() => {});

const pluralWord = w => /(s|x|z|ch|sh)$/.test(w) ? w + 'es' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's';

// ================================================================== memory
// the video skills that plan one camera path each: several of them asked in one request make one
// video of several shots (joinShots → video.shoot.sequence in skills/cinema_video.js)
export const SHOT_SKILLS = new Set(['video.shoot.orbit', 'video.shoot.dolly', 'video.shoot.crane', 'video.shoot.spiral', 'video.shoot.vertigo', 'video.shoot.hero', 'video.shoot.street', 'video.shoot.flyover', 'video.shoot.walkthrough']);
const MANY_VIDEOS = /\b(?:two|2|three|3|four|4|five|5|several|multiple|separate|different|many)\s+(?:\w+\s+){0,2}videos\b|\bvideos\b|\banother video\b|\bseparate(?:ly)?\b|\beach (?:as|in) (?:a|its own) video\b/i;
const FROM_ABOVE = /\b(?:from (?:up|above|the top|overhead|the sky)|looking down|top[- ]?down|top view|overhead|straight down)\b/i;
const RES_ORDER = ['720p', '1080p', '1440p', '4k'];
// the shot kinds a part can name (“an orbit, a crane shot and an aerial shot”), each its skill
const SHOT_KINDS = [
  [/\b(?:vertigo|dolly[- ]zoom)\b/i, 'video.shoot.vertigo'],
  [/\b(?:orbit(?:s|ing|ed)?|turntable|360)\b/i, 'video.shoot.orbit'],
  [/\b(?:crane|jib)\b/i, 'video.shoot.crane'],
  [/\b(?:aerial|arial|flyover|fly[- ]over|flythrough|fly[- ]through|drone|bird'?s?[- ]?eye)\b/i, 'video.shoot.flyover'],
  [/\b(?:dolly(?![- ]zoom)|push[- ]in|pull[- ]out|truck(?:ing)? shot)\b/i, 'video.shoot.dolly'],
  [/\b(?:spiral|corkscrew)\b/i, 'video.shoot.spiral'],
  [/\b(?:walk[- ]?through|steadicam)\b/i, 'video.shoot.walkthrough'],
];

export const HISTORY_WINDOW = 50;
export const FOCUS_WINDOW = 12;

export class Memory {
  constructor(own = {}, inherited = [], longMemory = null) {
    this.own = Object.assign({
      focus: [], focusLabel: '', focusStack: [],
      last: null, variables: {}, aliases: {}, facts: [], renders: [], semanticBank: [],
      pending: null, turns: 0, subject: null, lastPlan: null, history: [],
    }, own || {});
    if (!Array.isArray(this.own.focusStack)) this.own.focusStack = [];
    if (!Array.isArray(this.own.history)) this.own.history = [];
    if (!Array.isArray(this.own.semanticBank)) this.own.semanticBank = [];
    this.inherited = inherited || [];   // parents' memories, nearest first
    this.long = longMemory || null;     // { system, projects, getProject(), recordEvent(ev) }
  }
  setLong(longMemory) { this.long = longMemory || null; }
  _project() { return this.long?.getProject?.() || null; }
  _projMem(pid) {
    if (!this.long?.projects) return null;
    const id = pid || this._project()?.id;
    return id ? (this.long.projects[id] || null) : null;
  }
  _emit(ev) { try { this.long?.recordEvent?.(ev); } catch {} }

  semanticBank() {
    const merged = [];
    const byKey = new Map();
    const sources = [
      ...(this.long?.system?.semanticMeanings || []),
      ...this.inherited.slice().reverse().flatMap(m => m.semanticBank || []),
      ...(this.own.semanticBank || []),
    ];
    for (const raw of sources) {
      if (!raw || !raw.skillId) continue;
      const key = raw.id || `${raw.skillId}|${raw.utterance}`;
      byKey.set(key, raw);
    }
    merged.push(...byKey.values());
    return new SemanticBank(merged);
  }
  learnMeaning({ utterance, frame = null, skillId, skillName = '', label = '', args = {}, known = null } = {}) {
    const bank = new SemanticBank(this.own.semanticBank || []);
    const saved = bank.learn({ utterance, frame, skillId, skillName, label, args, known });
    if (!saved) return null;
    this.own.semanticBank = bank.toJSON();
    if (this.long?.system) {
      if (!Array.isArray(this.long.system.semanticMeanings)) this.long.system.semanticMeanings = [];
      const arr = this.long.system.semanticMeanings;
      const idx = arr.findIndex(x => x && (x.id === saved.id || (x.skillId === saved.skillId && x.utterance === saved.utterance)));
      if (idx >= 0) arr[idx] = saved;
      else arr.push(saved);
      if (arr.length > 160) arr.splice(0, arr.length - 160);
    }
    const p = this._project();
    this._emit({ kind: 'semanticMeaning', entry: saved, projectId: p?.id, projectName: p?.name });
    return saved;
  }
  forgetMeaning(query = '') {
    const bank = new SemanticBank(this.own.semanticBank || []);
    const removedOwn = bank.forget(query);
    this.own.semanticBank = bank.toJSON();
    let removedSys = 0;
    if (Array.isArray(this.long?.system?.semanticMeanings)) {
      const sb = new SemanticBank(this.long.system.semanticMeanings);
      removedSys = sb.forget(query);
      this.long.system.semanticMeanings = sb.toJSON();
    }
    this._emit({ kind: 'forgetSemanticMeaning', match: query });
    return Math.max(removedOwn, removedSys);
  }
  learnedMeanings() { return this.semanticBank().entries; }

  get userName() {
    return this.own.userName
      || this.inherited.find(m => m.userName)?.userName
      || this.long?.system?.userName
      || null;
  }
  set userName(v) {
    const clean = String(v || '').trim() || null;
    this.own.userName = clean;
    if (this.long?.system) this.long.system.userName = clean;
    this._emit({ kind: 'userName', value: clean });
  }

  // what “it” is now: {kind: render|node|objects|light|view|setting, label, turn, rid?, nodeId?}
  get subject() { return this.own.subject || this.inherited.find(m => m.subject)?.subject || null; }
  set subject(v) { this.own.subject = v; }
  // the last request that did something, step by step ({skill, args, act}), for “do the same but …”
  get lastPlan() { return this.own.lastPlan?.length ? this.own.lastPlan : (this.inherited.find(m => m.lastPlan?.length)?.lastPlan || null); }
  get focus() { return this.own.focus?.length ? this.own.focus : (this.inherited.find(m => m.focus?.length)?.focus || []); }
  set focus(ids) {
    const uniq = [...new Set(ids || [])];
    this.own.focus = uniq;
    if (uniq.length) {
      const top = this.own.focusStack[this.own.focusStack.length - 1];
      if (!top || top.ids.join(',') !== uniq.join(',')) {
        this.own.focusStack.push({ ids: uniq, label: this.own.focusLabel || '', turn: this.own.turns || 0 });
        if (this.own.focusStack.length > FOCUS_WINDOW) this.own.focusStack = this.own.focusStack.slice(-FOCUS_WINDOW);
      }
    }
  }
  get last() { return this.own.last || this.inherited.find(m => m.last)?.last || null; }
  set last(v) { this.own.last = v; }

  variable(name) {
    const k = String(name).toLowerCase();
    if (k in this.own.variables) return this.own.variables[k];
    for (const m of this.inherited) if (m.variables && k in m.variables) return m.variables[k];
    const pm = this._projMem();
    if (pm?.variables && k in pm.variables) return pm.variables[k];
    if (this.long?.system?.variables && k in this.long.system.variables) return this.long.system.variables[k];
    return undefined;
  }
  allVariables() {
    const out = {};
    Object.assign(out, this.long?.system?.variables || {});
    Object.assign(out, this._projMem()?.variables || {});
    for (const m of [...this.inherited].reverse()) Object.assign(out, m.variables || {});
    return Object.assign(out, this.own.variables);
  }
  setVariable(name, v, { scope = null } = {}) {
    const k = String(name).toLowerCase();
    this.own.variables[k] = v;
    const p = this._project();
    const useScope = scope || (p ? 'project' : 'system');
    if (useScope === 'system' && this.long?.system) {
      this.long.system.variables = this.long.system.variables || {};
      this.long.system.variables[k] = v;
      this._emit({ kind: 'variable', scope: 'system', name: k, value: v });
    } else if (useScope === 'project' && p) {
      this._emit({ kind: 'variable', scope: 'project', projectId: p.id, projectName: p.name, name: k, value: v });
    }
  }

  alias(name) {
    const k = String(name).toLowerCase();
    return this.own.aliases[k]
      || this.inherited.find(m => m.aliases?.[k])?.aliases[k]
      || this._projMem()?.aliases?.[k]
      || null;
  }
  allAliases() {
    const out = {};
    Object.assign(out, this._projMem()?.aliases || {});
    for (const m of [...this.inherited].reverse()) Object.assign(out, m.aliases || {});
    return Object.assign(out, this.own.aliases);
  }
  setAlias(name, ids) {
    const k = String(name).toLowerCase();
    const list = [...(ids || [])];
    this.own.aliases[k] = list;
    const p = this._project();
    if (p) this._emit({ kind: 'alias', projectId: p.id, projectName: p.name, name: k, ids: list });
  }

  systemFacts() { return (this.long?.system?.facts || []).map(f => typeof f === 'string' ? f : f?.text).filter(Boolean); }
  projectFacts(pid = null) { return (this._projMem(pid)?.facts || []).map(f => typeof f === 'string' ? f : f?.text).filter(Boolean); }
  facts() {
    const seen = new Set(), out = [];
    for (const s of [...this.systemFacts(), ...this.projectFacts(), ...this.inherited.flatMap(m => m.facts || []), ...this.own.facts]) {
      if (!seen.has(s)) { seen.add(s); out.push(s); }
    }
    return out;
  }
  addFact(text, { scope = null } = {}) {
    const t = String(text || '').trim();
    if (!t) return;
    if (!this.own.facts.includes(t)) this.own.facts.push(t);
    const p = this._project();
    const targetScope = scope || (p ? 'project' : 'system');
    this._emit({ kind: 'fact', scope: targetScope, projectId: p?.id, projectName: p?.name, text: t });
  }

  recentActions(pid = null) {
    if (pid) return this._projMem(pid)?.recentActions || [];
    const p = this._project();
    const projActs = p ? (this._projMem(p.id)?.recentActions || []) : [];
    const sysActs = this.long?.system?.recentActions || [];
    return projActs.length ? projActs : sysActs;
  }
  recentTopics() { return this.long?.system?.topics || []; }
  allProjects() { return Object.values(this.long?.projects || {}); }
  findProject(q) {
    const list = this.allProjects();
    if (!q) return this._projMem();
    const low = String(q).toLowerCase().trim();
    return list.find(p => String(p.id).toLowerCase() === low || String(p.name).toLowerCase() === low)
      || list.find(p => String(p.name).toLowerCase().includes(low))
      || null;
  }

  recordTurn({ user = '', results = [], steps = [] } = {}) {
    const summary = results.map(r => r.text).filter(Boolean).join(' ').slice(0, 260);
    const skillIds = steps.filter(s => s.skill?.id).map(s => s.skill.id);
    const p = this._project();
    const entry = { turn: this.own.turns || 0, user: String(user || '').slice(0, 240), reply: summary, skills: skillIds, projectId: p?.id || null, ts: Date.now() / 1000 };
    if (entry.user) {
      this.own.history.push(entry);
      if (this.own.history.length > HISTORY_WINDOW) this.own.history = this.own.history.slice(-HISTORY_WINDOW);
      this._emit({ kind: 'topic', user: entry.user, reply: summary, projectId: p?.id, projectName: p?.name });
    }
    const mutated = results.some(r => r.ok !== false && r.skill && !/^(chat|help|info|var\.list|memory\.recall|memory\.forget)\b/.test(r.skill) && (!r.answer || r.changes?.length));
    if (mutated && summary) {
      this._emit({ kind: 'action', skill: skillIds[0] || '', summary: `${entry.user} → ${summary}`, projectId: p?.id, projectName: p?.name });
    }
  }

  contextStats() {
    const p = this._project();
    const pm = this._projMem();
    return {
      chatTurns: this.own.turns || 0,
      historyWindow: HISTORY_WINDOW,
      recentTurnsStored: (this.own.history || []).length,
      focusWindow: FOCUS_WINDOW,
      maxLineageDepth: 64,
      maxChatMB: 24,
      lineageChats: (this.inherited?.length || 0) + 1,
      systemFacts: this.systemFacts().length,
      systemActions: (this.long?.system?.recentActions || []).length,
      systemTopics: (this.long?.system?.topics || []).length,
      semanticMeanings: this.learnedMeanings().length,
      projectsRemembered: this.allProjects().length,
      activeProjectName: p?.name || null,
      projectFacts: pm ? (pm.facts || []).length : 0,
      projectAliases: pm ? Object.keys(pm.aliases || {}).length : 0,
      projectActions: pm ? (pm.recentActions || []).length : 0,
    };
  }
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
  // “everything except the house”: what the rest names, without what is left out. A left-out part that
  // matches nothing stops it (“delete everything except the hosue” must never delete everything)
  if (np.except) {
    const base = resolveTargets({ ...np, except: null }, frame, ctx);
    if (base.ask || !base.ids.length) return base;
    const isOrdOnly = np.except.ordinal != null && !np.except.words.filter(w => !['one', 'ones', 'object', 'objects', 'thing', 'things', 'item', 'items', 'them'].includes(w)).length;
    const ex = isOrdOnly ? (() => {
      const ordered = base.ids.map(id => byId.get(id)).filter(Boolean).sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
      const n = Math.max(1, np.except.count || 1);
      const pick = np.except.ordinal === -1 ? ordered.slice(-n) : ordered.slice(np.except.ordinal - 1, np.except.ordinal - 1 + n);
      return pick.length ? out(pick.map(l => l.id), 'ordinal', pick.map(l => l.name).join(', ')) : out([], 'nomatch', `there is no #${np.except.ordinal} in ${base.label}`);
    })() : resolveTargets(np.except, frame, ctx);
    if (!ex.ids.length) return out([], 'nomatch', `${base.label} except ${describeNP(np.except)} — nothing matches “${describeNP(np.except)}”, so I leave it`, { words: ex.words });
    const drop = new Set(ex.ids), ids = base.ids.filter(id => !drop.has(id));
    if (!ids.length) return out([], 'nomatch', `nothing is left of ${base.label} without ${ex.label}`);
    return out(ids, base.how === 'all' ? 'all-except' : base.how, `${ids.length === 1 ? byId.get(ids[0])?.name || '1 object' : ids.length + ' objects'} (${base.label} except ${ex.label})`);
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
  // “the first one”, “the last one” of what we talked about (when multiple were talked about/selected), else fall through to the scene
  if (np.ordinal != null && !np.every && !np.words.some(w => /^(object|objects|thing|things|item|items|layer|layers|model|models|mesh|meshes)$/.test(w)) && !np.words.filter(w => !['one', 'ones', 'them'].includes(w)).length) {
    const f = (ctx.planFocus?.length ? ctx.planFocus : memory.focus).filter(id => byId.has(id)), from = f.length ? f : sel;
    const need = Math.max(1, np.count || 1);
    if (from.length > 1 && from.length >= need) {
      if (need > 1) {
        const pick = np.ordinal === -1 ? from.slice(-need) : from.slice(np.ordinal - 1, np.ordinal - 1 + need);
        if (!pick.length) return out([], 'nomatch', `there is no #${np.ordinal} of the ${from.length}`);
        return out(pick, 'ordinal', `${pick.length} of them`);
      }
      const id = np.ordinal === -1 ? from[from.length - 1] : from[np.ordinal - 1];
      if (!id) return out([], 'nomatch', `there is no #${np.ordinal} of the ${from.length}`);
      return out([id], 'ordinal', byId.get(id)?.name || 'that one');
    }
  }
  if ((np.everything || np.all || np.scene) && !np.every && !np.near && !np.within && !np.words.filter(w => !['object', 'thing', 'scene', 'layer', 'item'].includes(w)).length) {
    const pool = frame?.act === 'show' ? all : visible;
    return out(pool.map(l => l.id), 'all', `all ${pool.length} objects`);
  }
  // by name, type, group
  const words = np.words.filter(w => !['object', 'objects', 'thing', 'item', 'layer', 'one', 'model', 'mesh'].includes(w) || np.words.length === 1);
  let cands = [];
  // “the biggest object”, “the 3 nearest things”, “the first one”, “every second object”: any visible object
  const isGenericWord = w => /^(object|objects|thing|things|item|items|one|ones|layer|layers|model|models|mesh|meshes)$/.test(w);
  const anyThing = (np.words.length && np.words.every(isGenericWord) && (np.superlative || np.count != null || np.ordinal != null || np.every != null || np.near != null || np.within != null || np.color || np.visible != null))
    || (!np.words.length && !np.pronoun && (np.ordinal != null || np.every != null || np.near != null || np.superlative));
  if (anyThing) cands = (np.visible === false ? all : visible).map(l => ({ l, s: 1 }));
  else for (const l of all) {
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
  if (np.near) {
    const ref = resolveTargets(np.near.np, frame, ctx);
    if (!ref.ids.length) return out([], 'nomatch', `nothing matches “${describeNP(np.near.np)}”`);
    const refSet = new Set(ref.ids);
    const boxes = ref.ids.map(id => K.boxOf(id)).filter(Boolean);
    const boxGap = (a, b) => {
      let d2 = 0;
      for (const ax of ['x', 'y', 'z']) {
        if (a.max[ax] < b.min[ax]) d2 += (b.min[ax] - a.max[ax]) ** 2;
        else if (b.max[ax] < a.min[ax]) d2 += (a.min[ax] - b.max[ax]) ** 2;
      }
      return Math.sqrt(d2);
    };
    const maxDistFor = b => {
      if (np.near.dist != null) return np.near.dist;
      // (from its footprint: a tall, thin tower does not reach further than a low one of the same size on the ground)
      const sz = b.getSize(new K.THREE.Vector3()), maxSide = Math.max(sz.x, sz.z) || sz.y;
      return np.near.rel === 'beside' ? Math.max(1, 0.25 * maxSide) : Math.min(25, Math.max(2, 0.6 * maxSide));
    };
    list = list.filter(l => {
      if (refSet.has(l.id)) return false;
      const lb = K.boxOf(l.id);
      return lb && boxes.some(b => boxGap(lb, b) <= maxDistFor(b));
    });
    if (!list.length) {
      const relStr = np.near.dist != null ? `within ${np.near.dist} m of` : np.near.rel === 'beside' ? 'next to' : 'near';
      return out([], 'nomatch', `nothing is ${relStr} ${ref.label}`);
    }
  }
  if (!list.length) return out([], 'nomatch', describeNP(np), { words });
  // which ones: every N-th, superlative, ordinal, count
  if (np.every && np.every > 1) {
    const pts = list.map(l => { const c = K.boxOf(l.id)?.getCenter(new K.THREE.Vector3()); return { l, x: c?.x || 0, z: c?.z || 0 }; });
    const xs = pts.map(p => p.x), zs = pts.map(p => p.z);
    const spanX = Math.max(...xs) - Math.min(...xs), spanZ = Math.max(...zs) - Math.min(...zs);
    const cmpName = (a, b) => String(a.l.name).localeCompare(String(b.l.name), undefined, { numeric: true });
    pts.sort((a, b) => (spanX >= spanZ ? (a.x - b.x || a.z - b.z) : (a.z - b.z || a.x - b.x)) || cmpName(a, b));
    const pick = pts.filter((_, i) => i % np.every === 0).map(p => p.l);
    const ord = n => n === 2 ? '2nd' : n === 3 ? '3rd' : n + 'th';
    return out(pick.map(l => l.id), 'every', `every ${ord(np.every)} of ${list.length} (${pick.map(l => l.name).join(', ')})`);
  }
  if (np.superlative?.from) {
    // nearest to / farthest from another thing: the gap between their boxes (then their centres); the thing itself
    // and, for “closest”, what it stands on (the ground under it) are left out
    const ref = resolveTargets(np.superlative.from, frame, ctx);
    if (!ref.ids.length) return out([], 'nomatch', `nothing matches “${describeNP(np.superlative.from)}”`);
    const rs = new Set(ref.ids), rb = ref.ids.map(id => K.boxOf(id)).filter(Boolean);
    const V = () => new K.THREE.Vector3();
    const under = b => rb.some(r => b.max.y <= r.min.y + 0.05 && b.min.x <= r.min.x && b.max.x >= r.max.x && b.min.z <= r.min.z && b.max.z >= r.max.z);
    let pool = list.filter(l => !rs.has(l.id) && K.boxOf(l.id));
    if (np.superlative.order > 0 && rb.length) { const notUnder = pool.filter(l => !under(K.boxOf(l.id))); if (notUnder.length) pool = notUnder; }
    if (!pool.length || !rb.length) return out([], 'nomatch', `nothing else to compare with ${ref.label}`);
    const scored = pool.map(l => {
      const b = K.boxOf(l.id), c = b.getCenter(V());
      return { l, gap: Math.min(...rb.map(r => boxGapOf(b, r))), cd: Math.min(...rb.map(r => r.getCenter(V()).distanceTo(c))) };
    }).sort((a, b) => ((a.gap - b.gap) || (a.cd - b.cd)) * np.superlative.order);
    const n = np.count || 1, pick = scored.slice(0, n).map(x => x.l);
    const nouns = n > 1 && np.words.length ? [...np.words.slice(0, -1), pluralWord(np.words[np.words.length - 1])] : np.words;
    return out(pick.map(l => l.id), 'superlative', `the ${n > 1 ? n + ' ' : ''}${np.superlative.word} ${nouns.join(' ')} ${np.superlative.order > 0 ? 'to' : 'from'} ${ref.label} (${pick.map(l => l.name).join(', ')})`);
  }
  if (np.superlative) {
    const m = metric(np.superlative.key, list, ctx);
    list = m.sort((a, b) => (a.v - b.v) * np.superlative.order).map(x => x.l);
    const n = np.count || 1;
    const nouns = n > 1 && np.words.length ? [...np.words.slice(0, -1), pluralWord(np.words[np.words.length - 1])] : np.words;
    return out(list.slice(0, n).map(l => l.id), 'superlative', `the ${n > 1 ? n + ' ' : ''}${np.superlative.word} ${nouns.join(' ')} (${list.slice(0, n).map(l => l.name).join(', ')})`);
  }
  if (np.ordinal != null) {
    list.sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
    const n = Math.max(1, np.count || 1);
    if (n > 1) {
      const pick = np.ordinal === -1 ? list.slice(-n) : list.slice(np.ordinal - 1, np.ordinal - 1 + n);
      if (!pick.length) return out([], 'nomatch', `there is no #${np.ordinal}`);
      return out(pick.map(l => l.id), 'ordinal', `${np.ordinal === -1 ? 'the last ' : 'the first '}${pick.length} (${pick.map(l => l.name).join(', ')})`);
    }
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
    return parse(text, { vocab: K.vocab, isName: w => K.isName(w), names: K.sceneWords });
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
    const bank = typeof ctx?.memory?.semanticBank === 'function' ? ctx.memory.semanticBank() : null;
    if (bank && bank.size()) {
      const bankMatches = bank.recallByMeaning(frame.raw || frame.text || '', frame, ctx);
      for (const bm of bankMatches) {
        const sk = this.skills.get(bm.skillId);
        if (!sk) continue;
        const existing = res.find(r => r.skill.id === sk.id);
        if (existing) {
          if (bm.score > existing.score) {
            existing.score = bm.score;
            existing.sure = existing.sure || bm.sure;
            existing.args = { ...bm.args, ...existing.args };
            existing.why = bm.why;
          }
          existing.semanticMatch = bm;
        } else {
          res.push({ skill: sk, score: bm.score, sure: bm.sure, args: bm.args, why: bm.why, semanticMatch: bm });
        }
      }
    }
    return res.sort((a, b) => b.score - a.score);
  }

  plan(parsed, ctx) {
    const steps = [], thoughts = [];
    const mem = ctx.memory;
    const cond = parsed.condition || null;
    let gateInserted = false, preBranchSnap = null, lastBranch = null;
    ctx.parsed = parsed;      // the whole sentence, for skills that read past their own part
    ctx.planSubject = null;   // what an earlier part of this sentence will leave behind (“… and make it golden”)
    ctx.planFocus = null;     // the objects an earlier part will act on (“select the tower, make it red”)
    ctx.planned = steps;
    ctx._senses = new Map();
    const insertGate = () => {
      if (!cond || gateInserted) return true;
      gateInserted = true;
      preBranchSnap = { focus: ctx.planFocus ? [...ctx.planFocus] : null, subject: ctx.planSubject ? { ...ctx.planSubject } : null };
      const st = readStatement(cond.text, ctx);
      if (!st) {
        thoughts.push(`Condition “${cond.text}” could not be read.`);
        steps.length = 0;
        steps.push({ skill: this.skills.get('chat.say'), args: { text: `I can’t check “${cond.text}” yet, so I did nothing.\n${CHECKABLE}` }, frame: null, score: 1, why: 'unreadable condition' });
        return false;
      }
      const preview = checkStatement(st, ctx);
      if (preview.ids?.length && !ctx.planFocus?.length) {
        ctx.planFocus = [...preview.ids];
        ctx.planSubject = { kind: 'objects', label: preview.subjectLabel || 'it' };
        preBranchSnap = { focus: [...ctx.planFocus], subject: { ...ctx.planSubject } };
      }
      const whenSk = this.skills.get('chat.when');
      if (whenSk) {
        thoughts.push(`Condition (${cond.negate ? 'unless' : 'if'}): ${cond.text}.`);
        steps.push({ skill: whenSk, args: { cond, st }, gateId: 'gate0', frame: null, score: 1, why: `check: ${cond.text}` });
      }
      return true;
    };
    for (const [i, f] of parsed.clauses.entries()) {
      if (cond && !gateInserted && i >= (cond.at || 0)) {
        if (!insertGate()) return { steps, thoughts };
      }
      if (f.branch && lastBranch && f.branch !== lastBranch && preBranchSnap) {
        ctx.planFocus = preBranchSnap.focus ? [...preBranchSnap.focus] : null;
        ctx.planSubject = preBranchSnap.subject ? { ...preBranchSnap.subject } : null;
      }
      lastBranch = f.branch || lastBranch;
      const gate = f.branch && gateInserted ? { id: 'gate0', branch: f.branch } : null;
      ctx.frame = f; ctx.frameIndex = i; ctx.clauses = parsed.clauses; ctx._targets = new Map();
      if (f.kind === 'redo') {
        const r = this.planRedo(f, ctx, i);
        for (const s of r.steps) if (gate) s.gate = gate;
        thoughts.push(...r.thoughts); steps.push(...r.steps);
        if (r.stop) break;
        continue;
      }
      if (f.kind === 'command' && f.negated && !['disable', 'stop'].includes(f.act)) {
        thoughts.push(`Part ${i + 1}: said with “not” — nothing to do.`);
        steps.push({ skill: this.skills.get('chat.say'), args: { text: 'Okay — I will leave that as it is.' }, frame: f, score: 1, why: 'negated', gate });
        continue;
      }
      // a part that only gives values to a step before it (“… and use the airy look with strength 1.5”)
      if (steps.length && f.kind === 'command' && (!f.branch || steps[steps.length - 1]?.gate?.branch === f.branch)) {
        const ab = this.absorbInto(steps, f, ctx);
        if (ab) { thoughts.push(`Part ${i + 1} (“${f.text}”) adds to ${ab.step.skill.name}: ${ab.why}`); continue; }
      }
      const cands = this.candidates(f, ctx);
      const top = cands[0];
      const bankMatches = cands.filter(c => c.semanticMatch).map(c => c.semanticMatch);
      const conf = computeConfidence({ rawCands: cands, frame: f, text: f.raw || f.text, bankMatches, ctx });
      const line = cands.slice(0, 4).map(c => `${c.skill.name} ${c.score.toFixed(2)}`).join(' · ');
      thoughts.push(`Part ${i + 1} (${f.kind}${f.act ? ': ' + f.act : ''}): ${line || 'no skill fits'} · confidence ${Math.round(conf.confidence * 100)}% (${conf.reason}).`);
      if (top?.ask) {
        steps.push({ skill: top.skill, args: top.args, frame: f, score: top.score, confidence: Number(conf.confidence.toFixed(2)), ask: top.ask, why: top.why, gate });
        break;
      }
      if (conf.needsDisambiguation) {
        const gen = HypothesisReplyGenerator.generate({
          text: f.raw || f.text || '',
          frame: f,
          rawCands: cands,
          bankMatches,
          ctx,
          confidence: conf.confidence,
        });
        thoughts.push(`  Confidence <= ${Math.round(CONFIDENCE_THRESHOLD * 100)}%: evaluated ${gen.allEvaluated.length} meanings; top 3 guesses: ${gen.options.map(o => o.label).join(' | ')}.`);
        const firstSkill = this.skills.get(gen.choices[0]?.skill) || top?.skill || this.skills.get('help.unknown');
        steps.push({
          skill: firstSkill,
          args: gen.choices[0]?.args || top?.args || { frame: f },
          frame: f,
          score: top?.score || 0.35,
          confidence: Number(conf.confidence.toFixed(2)),
          why: conf.reason,
          gate,
          ask: {
            question: gen.question,
            options: gen.options,
            choices: gen.choices,
            learnMeaning: {
              utterance: (parsed.clauses.length === 1 && parsed.text) ? parsed.text : (f.raw || f.text || ''),
              frame: { text: f.text, raw: f.raw, act: f.act, kind: f.kind, target: f.target, colors: f.colors, values: f.values, time: f.time, direction: f.direction },
              meaning: gen.meaning,
              confidence: conf.confidence,
            },
          },
        });
        break;
      }
      if (!top || top.score < 0.3) {
        steps.push({ skill: this.skills.get('help.unknown'), args: { frame: f }, frame: f, score: 0, why: 'nothing fits', gate });
        continue;
      }
      if (top.why) thoughts.push('  → ' + top.why);
      for (const c of top.before || []) { const sk = this.skills.get(c.skill); if (sk) { steps.push({ skill: sk, args: c.args, frame: f, score: top.score, why: c.why, gate }); thoughts.push(`  first: ${sk.name}${c.why ? ' — ' + c.why : ''}`); } }
      steps.push({ skill: top.skill, args: top.args, frame: f, score: top.score, confidence: Number(conf.confidence.toFixed(2)), why: top.why, gate });
      for (const c of top.chain || []) { const sk = this.skills.get(c.skill); if (sk) { steps.push({ skill: sk, args: c.args, frame: f, score: top.score, why: c.why, gate }); thoughts.push(`  then: ${sk.name}${c.why ? ' — ' + c.why : ''}`); } }
      this.notePlanned(steps, ctx);
    }
    if (cond && !gateInserted) insertGate();
    this.joinShots(steps, parsed, thoughts, ctx);
    return { steps, thoughts };
  }

  // One request asking for one video with several shots (“a video orbiting the house and some aerial
  // shots”) gets one video: the shot steps next to each other become one video.shoot.sequence step.
  // Asked for several videos (“two videos”, “separate”, “another video”) each stays its own.
  joinShots(steps, parsed, thoughts, ctx) {
    const seq = this.skills.get('video.shoot.sequence');
    const text = String(parsed?.text || '');
    if (!seq) return;
    // a shot step whose part names several shot kinds becomes one step per kind, in the order said
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      if (!SHOT_SKILLS.has(st.skill?.id) || st.ask) continue;
      const said = String(st.frame?.text || '');
      const kinds = SHOT_KINDS.map(([rx, id]) => ({ id, at: said.search(rx) })).filter(k => k.at >= 0);
      // a dolly zoom is not also a dolly; one kind each
      const ids = [...new Map(kinds.sort((a, b) => a.at - b.at).map(k => [k.id, k])).values()].filter(k => !(k.id === 'video.shoot.dolly' && kinds.some(x => x.id === 'video.shoot.vertigo')));
      if (ids.length < 2) continue;
      const base = { targetIds: st.args?.targetIds || [], heroLabel: st.args?.heroLabel || '', resolution: st.args?.resolution || '720p', aspect: st.args?.aspect || '16:9', fps: st.args?.fps || 30 };
      const made = ids.map(({ id }) => {
        const sk = this.skills.get(id);
        if (!sk) return null;
        if (sk.id === st.skill.id) return { ...st };
        let m = null;
        try { m = sk.match(st.frame, { ...ctx, frame: st.frame }); } catch (e) { m = null; }
        return { skill: sk, args: { ...base, ...(m?.args || {}) }, frame: st.frame, score: st.score, confidence: st.confidence, gate: st.gate, why: m?.why || sk.name };
      }).filter(Boolean);
      if (made.length < 2) continue;
      steps.splice(i, 1, ...made);
      thoughts.push(`The part “${said}” names ${made.length} shots: ${made.map(x => x.skill.name).join(', ')}.`);
      i += made.length - 1;
    }
    if (MANY_VIDEOS.test(text)) return;
    for (let i = 0; i < steps.length; i++) {
      const isShot = st => st && SHOT_SKILLS.has(st.skill?.id) && !st.ask;
      if (!isShot(steps[i])) continue;
      let j = i;
      while (isShot(steps[j + 1]) && (steps[j + 1].gate?.branch || '') === (steps[i].gate?.branch || '')) j++;
      if (j === i) continue;
      const run = steps.slice(i, j + 1), first = run[0];
      const withTargets = run.find(st => st.args?.targetIds?.length);
      const shots = run.map(st => {
        const args = { ...(st.args || {}) };
        // a cut of a longer video: half a turn unless a full one was asked for
        if (st.skill.id === 'video.shoot.orbit' && !/\b360\b|full (?:turn|circle|orbit)/i.test(st.frame?.text || '')) args.sweepDeg = Math.min(args.sweepDeg || 180, 180);
        return { skill: st.skill.id, name: st.skill.name, args };
      });
      const res = run.map(st => st.args?.resolution).filter(r => RES_ORDER.includes(r)).sort((a, b) => RES_ORDER.indexOf(b) - RES_ORDER.indexOf(a))[0] || '720p';
      const args = {
        shots,
        fromAbove: FROM_ABOVE.test(text) && !run.some(st => st.skill.id === 'video.shoot.crane'),
        targetIds: withTargets?.args.targetIds || [],
        heroLabel: withTargets?.args.heroLabel || '',
        resolution: res,
        aspect: first.args?.aspect || '16:9',
        fps: Math.max(...run.map(st => Number(st.args?.fps) || 30)),
      };
      const names = shots.map(x => x.name).concat(args.fromAbove ? ['a shot from above'] : []);
      // a length said for the video (“a 12 second video”) is shared among its shots
      const sec = /\b(\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?)\b/i.exec(text), min = /\b(\d+(?:\.\d+)?)\s*(?:mins?|minutes?)\b/i.exec(text);
      const total = sec ? parseFloat(sec[1]) : min ? 60 * parseFloat(min[1]) : 0;
      if (total > 0) args.duration = Math.max(1.5, total / names.length);
      steps.splice(i, run.length, { skill: seq, args, frame: first.frame, score: first.score, confidence: first.confidence, gate: first.gate, why: `One video of ${names.length} shots: ${names.join(' → ')}.` });
      thoughts.push(`One video asked for: its ${names.length} shots are recorded as one video (${names.join(', ')}).`);
    }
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
      if (!r && opt.redo) r = this.retarget(st, f, ctx) || this.reparam(st, f) || this.rematch(st, f, ctx);
      if (r) { st.args = r.args; return { step: st, why: r.why || 'new values', index: k }; }
    }
    return null;
  }
  // “make it red instead” after “make the house blue”: the step's own skill reads the change as if it were said
  // with the step's verb about the step's objects; the values it reads take the old ones' place (one step, not
  // a second one). Only when the change really changes a value of the step — never just to swallow it.
  rematch(st, f, ctx) {
    const sk = st.skill;
    if (!sk?.match || sk.remember === false || /^(help|info|chat)\./.test(sk.id)) return null;
    if (f.target && !pointsBack(f)) return null;            // named objects: retarget's work
    const act = f.verb ? f.act : (st.act || sk.acts?.[0] || f.act);
    if (sk.acts && !sk.anyAct && !sk.acts.includes(act) && !(f.verb && (f.altActs || []).some(a => sk.acts.includes(a)))) return null;
    const hasIds = Array.isArray(st.args?.ids) && st.args.ids.length;
    const g = { ...f, act, target: f.target || (hasIds ? { ...newPronounNP() } : null) };
    const v = this.valuesOf(st, g, ctx, hasIds ? st.args.ids : null);
    if (!v) return null;
    const args = { ...st.args, ...v.values };
    return { args, why: 'now ' + v.moved.map(k => `${k} ${typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]}`).join(', ') };
  }
  // the values a step's own skill reads from a change (on the objects given), only those the change itself
  // says: a value the skill would also give for no words at all (“no amount = 25 %”) is its default, not
  // the change's, and does not count. → {values, moved} or null
  valuesOf(st, g, ctx, ids) {
    const sk = st.skill, SAME = new Set(['ids', 'targetLabel', 'how', 'why', 'where', 'label', 'missing']);
    const blank = { ...g, values: [], comparatives: [], color: null, colorWord: null, complement: null, params: {}, time: null, words: [], amount: null, factor: null, quote: null, toWords: [], toText: null, count: null, mode: null, dimension: null, axis: null, text: g.verb || g.act || '' };
    const keepFocus = ctx.planFocus;
    let m = null, b = null;
    try {
      if (ids) ctx.planFocus = [...ids];
      ctx._targets = new Map(); m = sk.match(g, ctx);
      ctx._targets = new Map(); try { b = sk.match(blank, ctx); } catch { b = null; }
    } catch (e) { m = null; console.warn('agent: reading a change with', sk.id, 'failed', e); }
    finally { ctx.planFocus = keepFocus; ctx._targets = new Map(); }
    if (!m || !(m.score >= 0.5) || m.ask || !m.args) return null;
    const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
    const moved = Object.keys(m.args).filter(k => !SAME.has(k) && m.args[k] != null && !same(m.args[k], st.args?.[k]) && !(b?.args && same(m.args[k], b.args[k])));
    if (!moved.length) return null;
    const values = {};
    for (const k of moved) values[k] = m.args[k];
    // (a value that goes with a moved one: the colour's word with the colour)
    for (const k of Object.keys(m.args)) if (!SAME.has(k) && !(k in values) && moved.some(x => k.startsWith(x) || x.startsWith(k.replace(/Word$/, '')))) values[k] = m.args[k];
    return { values, moved };
  }
  // “do the same for the tower”: a step that acted on objects acts on the newly named ones
  retarget(st, f, ctx) {
    if (!('ids' in (st.args || {})) || !f.target || pointsBack(f)) return null;
    // (a change with no verb of its own may carry the act its words gave: “… but green” → paint)
    if (f.act && !['find', 'select', 'apply', st.act].includes(f.act) && !(!f.verb && (st.skill.acts || []).includes(f.act))) return null;
    const r = resolveTargets(f.target, f, ctx);
    if (!r.ids.length) return null;
    const args = { ...st.args, ids: r.ids, targetLabel: r.label };
    // “make the garage red instead”: the new objects, and the values the change says for them
    const act = f.verb ? f.act : st.act;
    let more = '';
    if (st.skill.match && act && (!st.skill.acts || st.skill.anyAct || st.skill.acts.includes(act))) {
      const v = this.valuesOf(st, { ...f, act }, ctx, null);
      if (v) { Object.assign(args, v.values); more = ', ' + v.moved.map(k => `${k} ${typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]}`).join(', '); }
    }
    return { args, why: `now on ${r.label}${more}` };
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
    const steps = base.map(b => ({ skill: this.skills.get(b.skill), args: JSON.parse(JSON.stringify(b.args || {})), act: b.act, frame: f, score: 1.5, why: 'from the last request', redo: true, undoIds: b.undoIds || [] })).filter(x => x.skill);
    thoughts.push(`Part ${i + 1}: the last request again — ${steps.map(x => x.skill.name).join(' → ')}${f.change ? `, changed: “${f.change}”` : ''}.`);
    const undo = f.instead ? (base.undoIds || base.flatMap(b => b.undoIds || [])) : [];
    if (f.instead && undo.length) { steps.unshift({ skill: this.skills.get('chat.undoSteps'), args: { ids: undo }, frame: f, score: 1.5, why: 'instead: the last change goes first' }); thoughts.push('  “instead”: I undo what the last request changed first.'); }
    this.notePlanned(steps, ctx);
    const touched = new Set(), added = new Set();
    for (let c of f.changes || []) {
      ctx.frame = c; ctx._targets = new Map();
      // a change with no verb of its own (“… but airy”, “moody instead”) is applied to what is done again
      if (!c.verb && (!c.act || c.act === 'find') && c.kind === 'command') { c.act = 'apply'; c.trace.push('… a change with no verb of its own: apply it to what is done again.'); }
      const ab = this.absorbInto(steps, c, ctx, { redo: true });
      if (ab) { touched.add(ab.step); thoughts.push(`  “${c.text}” → ${ab.step.skill.name}: ${ab.why}.`); this.notePlanned(steps, ctx); continue; }
      let cands = this.candidates(c, ctx);
      // a change with no verb and no objects of its own (“glossy instead”) is about the objects done again
      if (!c.verb && (!c.target || pointsBack(c) || !resolveTargets(c.target, c, ctx).ids?.length) && steps.some(s => s.redo && s.args?.ids?.length)) {
        // (read again as “make it …”, so its words are what the objects should be: “glossy” → make it glossy)
        const re = this.understand(`make it ${c.text}`).clauses[0];
        const c2 = re ? { ...re, trace: [...(re.trace || []), '… about the objects of the last request.'] } : null;
        const alt = c2 ? (ctx.frame = c2, ctx._targets = new Map(), this.candidates(c2, ctx)) : [];
        if (alt[0] && alt[0].score >= 0.5 && (!cands[0] || alt[0].score > cands[0].score)) { cands = alt; c = c2; }
        else { ctx.frame = c; ctx._targets = new Map(); }
      }
      const top = cands[0];
      if (!top || top.score < 0.3) { thoughts.push(`  “${c.text}”: no step of the last request takes it, and no skill fits.`); steps.push({ skill: this.skills.get('help.unknown'), args: { frame: c }, frame: c, score: 0 }); continue; }
      for (const b of top.before || []) { const sk = this.skills.get(b.skill); if (sk) steps.push({ skill: sk, args: b.args, frame: c, score: top.score }); }
      const own = { skill: top.skill, args: top.args, frame: c, score: top.score, why: top.why, ask: top.ask };
      steps.push(own); added.add(own);
      for (const b of top.chain || []) { const sk = this.skills.get(b.skill); if (sk) steps.push({ skill: sk, args: b.args, frame: c, score: top.score }); }
      thoughts.push(`  “${c.text}” → a step of its own: ${top.skill.name} ${top.score.toFixed(2)}.`);
      this.notePlanned(steps, ctx);
    }
    // “glossy instead” (after “make it blue”): the new step takes the place of the undone step of its kind,
    // which is not done again; steps of other kinds (select, frame) stay
    if (f.instead && added.size && !touched.size) {
      const cats = new Set([...added].map(st => st.skill.cat));
      const drop = steps.filter(st => st.redo && st.undoIds?.length && cats.has(st.skill.cat));
      if (drop.length) {
        for (const d of drop) steps.splice(steps.indexOf(d), 1);
        thoughts.push(`  “instead”: ${drop.map(d => d.skill.name).join(', ')} is not done again — the new step takes its place.`);
      }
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
    this.notePlanned(steps, ctx);   // (“… for the garage then frame it”: “it” is the garage now)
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
    return this.runSteps(steps, ctx, hooks, { understanding, brain: thoughts, t0, parsed, userText: text });
  }

  answerPending(text, ctx) {
    const mem = ctx.memory, p = mem.own.pending;
    const raw = String(text).trim();
    const t = raw.toLowerCase();
    mem.own.pending = null;
    if (L.NO.has(t)) return { steps: [{ skill: this.skills.get('chat.say'), args: { text: 'Okay, I left it.' } }], thoughts: ['You said no: nothing done.'] };
    let opt = null;
    if (typeof p.chosen === 'number') opt = p.options[p.chosen];
    if (!opt) {
      const n = parseInt(t, 10);
      if (Number.isFinite(n) && p.options[n - 1]) opt = p.options[n - 1];
      else if (/^(all|both|every|all of them|everything)\b/.test(t)) opt = p.options.find(o => /^all\b/i.test(o.label)) || p.options[0];
      else if (L.YES.has(t)) opt = p.options[0];
      else if (/^(the )?first(\s+one)?$/.test(t)) opt = p.options[0];
      else if (/^(the )?second(\s+one)?$/.test(t)) opt = p.options[1];
      else if (/^(the )?(third|last)(\s+one)?$/.test(t)) opt = p.options[2] || p.options[p.options.length - 1];
      else opt = p.options.find(o => (o.cleanLabel || o.label).toLowerCase() === t || o.label.toLowerCase() === t)
        || p.options.find(o => t.length > 2 && ((o.cleanLabel || o.label).toLowerCase().includes(t) || t.includes((o.cleanLabel || o.label).toLowerCase())));
    }
    if (!opt) {
      // If user answered with a direct correction ("no, make it golden hour" / "i meant ..."), train semantic bank on it!
      if (p.learnMeaning?.utterance) {
        const cleaned = raw.replace(/^(?:no,?\s*|nope,?\s*|actually,?\s*|i\s+meant\s+|do\s+this\s+instead:\s*)/i, '').trim();
        if (cleaned) {
          const clarified = this.plan(this.understand(cleaned), ctx);
          const first = clarified.steps?.find(s => s.skill && !s.ask && s.skill.id !== 'help.unknown' && s.skill.id !== 'chat.say');
          if (first && typeof mem.learnMeaning === 'function') {
            const saved = mem.learnMeaning({
              utterance: p.learnMeaning.utterance,
              frame: p.learnMeaning.frame,
              skillId: first.skill.id,
              skillName: first.skill.name,
              label: first.skill.name,
              args: first.args,
              known: this.K?.known,
            });
            const extraThought = saved
              ? [`Learned semantic meaning: “${p.learnMeaning.utterance}” ≈ ${first.skill.name} [${saved.meaning.concepts.slice(0, 5).join(', ')}].`]
              : [];
            return { steps: clarified.steps, thoughts: [...clarified.thoughts, ...extraThought] };
          }
        }
      }
      return null;      // not an answer: read it as a new message
    }
    const steps = [];
    const thoughts = [`You chose “${opt.cleanLabel || opt.label}”.`];
    if (p.choices && opt.choose != null) {
      const ch = p.choices[opt.choose];
      const chosenSkill = this.skills.get(ch.skill);
      steps.push({ skill: chosenSkill, args: ch.args });
      if (p.learnMeaning?.utterance && ch.skill && typeof mem.learnMeaning === 'function') {
        const saved = mem.learnMeaning({
          utterance: p.learnMeaning.utterance,
          frame: p.learnMeaning.frame,
          skillId: ch.skill,
          skillName: chosenSkill?.name || ch.skillName || ch.skill,
          label: ch.label || opt.cleanLabel || opt.label,
          args: ch.args,
          known: this.K?.known,
        });
        if (saved) {
          thoughts.push(`Learned semantic meaning: “${p.learnMeaning.utterance}” ≈ ${chosenSkill?.name || ch.skill} (concepts: ${saved.meaning.concepts.slice(0, 5).join(', ') || 'lexical'}).`);
        }
      }
    } else {
      const sk = this.skills.get(p.skill);
      const args = { ...(p.args || {}) };
      if (opt.ids) { args.ids = opt.ids; args.targetLabel = opt.label; }
      if (opt.value !== undefined) args[p.slot || 'value'] = opt.value;
      steps.push({ skill: sk, args });
      for (const rest of p.rest || []) steps.push({ skill: this.skills.get(rest.skill), args: rest.args });
    }
    return { steps, thoughts };
  }

  async runSteps(steps, ctx, hooks, info) {
    const mem = ctx.memory;
    const results = [], processing = [], ran = [], gates = new Map();
    let asked = null, focusMoved = false;
    ctx.planFocus = null;      // running: “it” is what the steps really acted on
    for (const [i, st] of steps.entries()) {
      if (!st.skill) continue;
      if (st.gate && gates.get(st.gate.id) !== st.gate.branch) {
        processing.push(`Skipped (${st.skill.name}): condition was not met.`);
        hooks.step?.(i, { name: st.skill.name, state: 'skipped' });
        continue;
      }
      // “select the house and the garage, then make them blue”: “them” is what the steps before it just acted on
      if (focusMoved && refersBack(st.frame?.target) && st.skill.match) {
        ctx.frame = st.frame; ctx._targets = new Map();
        try { const m = st.skill.match(st.frame, ctx); if (m?.args) { st.args = m.args; if (m.ask) st.ask = m.ask; } } catch (e) { console.warn('agent: match again', e); }
      }
      if (st.ask) {
        asked = st.ask;
        mem.own.pending = {
          skill: st.skill.id,
          args: st.args,
          options: st.ask.options,
          choices: st.ask.choices,
          slot: st.ask.slot,
          learnMeaning: st.ask.learnMeaning || null,
          rest: steps.slice(i + 1).filter(x => x.skill).map(x => ({ skill: x.skill.id, args: x.args })),
        };
        processing.push(`Waiting for your answer: ${st.ask.question}`);
        break;
      }
      const t1 = performance.now();
      hooks.step?.(i, { name: st.skill.name, state: 'running' });
      try {
        await scenesSaved();
        const r = await st.skill.run(st.args || {}, ctx) || {};
        r.ms = Math.round(performance.now() - t1);
        if (st.gateId) gates.set(st.gateId, r.ok === false ? '__none__' : (r.branch || 'then'));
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
    mem.recordTurn?.({ user: info.userText || '', results, steps });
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
