// Brain · knowledge. What the agent knows about the program, read from the program itself each time it
// changes: every control in every tab (label, help text, panel, range, options, current value), the
// shortcut actions, the console commands, the manual (help/manual.html, passage by passage), the code
// (GET /api/agent/code-index: every function, class, window API and route with the comment above it),
// the projects (imported scenes) and the open scene's objects. All of it is searchable by meaning: words
// are lemmatized, weighted by where they appear (a label counts more than a help text) and by how rare
// they are (tf-idf), and widened with the lexicon's concept and object synonyms.

import * as L from './lexicon.js';
import { lemma, splitName, contentWords } from './language.js';
import { baseVocabulary } from './vocab.js';

const SKIP = '#pane-agent, .rta-ss, #smartSearchBtn, #rtaShortcutsModal, .rta-ctx-menu, .rta-ctx-sub, .rta-sc-flash, .rta-bang, script, style, template, .ag-root';
const clean = t => String(t || '').replace(/\s+/g, ' ').trim();
// words of a label or a sentence as one plain phrase (“Render 4K” → “render 4k”, “3-Pane …” → “3 pane …”)
// (“3 d” / “4 k” as the tokens split them are read as 3d / 4k on both sides)
export const phraseOf = t => String(t || '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim().replace(/\b(\d+) (d|k|px|mb|gb)\b/g, '$1$2');
// a long text cut at the last sentence that fits (else at a word)
const cutAt = (t, n) => { if (t.length <= n) return t; const c = t.slice(0, n), e = Math.max(c.lastIndexOf('. '), c.lastIndexOf('; ')); return e > n * 0.5 ? c.slice(0, e + 1) : c.slice(0, c.lastIndexOf(' ')) + ' …'; };
const hasWord = t => /[A-Za-z]{2}/.test(t);
const INLINE = /^(B|I|EM|STRONG|MARK|U|SUP|SUB|ABBR|CODE|KBD|A|SPAN)$/;

function textOf(el) {
  const c = el.cloneNode(true);
  c.querySelectorAll('input,select,textarea,.mono,[id$="Val"],.rta-bang,svg,style,script').forEach(x => x.remove());
  let out = '';
  const walk = n => { for (const k of n.childNodes) { if (k.nodeType === 3) out += k.nodeValue; else if (k.nodeType === 1) { const sep = !INLINE.test(k.tagName); if (sep) out += ' '; walk(k); if (sep) out += ' '; } } };
  walk(c);
  return clean(out);
}
function panelTitle(panel) {
  const h = panel?.querySelector(':scope > .panel-h');
  if (!h) return '';
  const c = h.cloneNode(true); c.querySelectorAll('small,button,select,input,.rta-bang').forEach(x => x.remove());
  return clean(c.textContent);
}
function controlLabel(el) {
  const doc = el.ownerDocument;
  let t = '';
  if (el.id) { const l = doc.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) t = textOf(l); }
  if (!t) { const l = el.closest('label'); if (l) t = textOf(l); }
  if (!t) t = clean(el.getAttribute('aria-label'));
  if (!t) { const f = el.closest('.field'); const l = f?.querySelector(':scope > label'); if (l) t = textOf(l); }
  if (!t) { let p = el.previousElementSibling; while (p && !clean(p.textContent)) p = p.previousElementSibling; if (p && !/^(INPUT|BUTTON|SELECT)$/.test(p.tagName)) t = textOf(p); }
  if (!t) t = clean(el.getAttribute('placeholder'));
  if (!t || !hasWord(t)) {
    // only a tooltip: its first phrase, named after its panel (“Look: built-in preset”)
    const tip = clean(el.getAttribute('title') || ''), first = tip.split(/[.,:;(]\s?/)[0].replace(/^(an?|the)\s+/i, '').trim();
    const pt = panelTitle(el.closest('.panel'));
    t = first && first.length <= 40 ? (pt && !first.toLowerCase().includes(pt.toLowerCase()) ? `${pt}: ${first.charAt(0).toLowerCase() + first.slice(1)}` : first) : tip.split(/(?<=[.:])\s/)[0].slice(0, 60);
  }
  return t.length > 90 ? t.slice(0, 88) + '…' : t;
}
function buttonLabel(el) {
  let t = clean(el.getAttribute('aria-label')) || textOf(el);
  if (!hasWord(t)) t = clean(el.getAttribute('title') || '').split(/(?<=[.:])\s/)[0].slice(0, 60) || t;
  return t.length > 80 ? t.slice(0, 78) + '…' : t;
}
// can the user reach it (another tab on the way is fine, a closed window is not)
function reachable(el, memo) {
  const walk = n => {
    if (!n || n === document.body || n === document.documentElement) return true;
    if (memo.has(n)) return memo.get(n);
    let r;
    if (n.matches(SKIP)) r = false;
    else if (n.classList.contains('tabpane')) r = true;
    else if (n.classList.contains('rta-sub-off') || n.classList.contains('rta-filter-off')) r = walk(n.parentElement);
    else if (n.hidden || n.getAttribute?.('aria-hidden') === 'true' && n.getAttribute('role') === 'dialog') r = false;
    else if (getComputedStyle(n).display === 'none' && !n.classList.contains('panel-b')) r = false;
    else r = walk(n.parentElement);
    memo.set(n, r);
    return r;
  };
  return walk(el);
}
const unitFrom = text => {
  const t = String(text || '').toLowerCase();
  if (/\(m\)|metres|meters|\bm\b(?!s)/.test(t)) return 'length';
  if (/\(cm\)|centimet/.test(t)) return 'length-cm';
  if (/°|degree|angle|turn\b|rotation/.test(t)) return 'angle';
  if (/%|percent/.test(t)) return 'percent';
  if (/kelvin|\bk\b/.test(t)) return 'kelvin';
  if (/\bpx\b|pixel/.test(t)) return 'pixel';
  return null;
};

const GENERIC_UI = new Set(['set', 'setting', 'settings', 'option', 'options', 'control', 'button', 'slider', 'checkbox', 'toggle', 'switch', 'field', 'value', 'thing', 'feature', 'box']);

// the first number in a text (“+1.6 EV” → 1.6), and whether a ratio is a power of ten other than 1
function numberIn(t) { const m = String(t || '').replace(/\u2212/g, '-').match(/[-+]?\d+(?:[.,]\d+)?/); return m ? +m[0].replace(',', '.') : null; }
function isPow10(r) { if (!(r > 0)) return false; const l = Math.log10(r); return Math.abs(l - Math.round(l)) < 0.01 && Math.round(l) !== 0; }

export class Knowledge {
  constructor() {
    this.vocab = baseVocabulary();
    this.known = w => this.vocab.has(w) || !!L.VERBS[w];
    this.controls = []; this.controlsAt = 0; this.idf = new Map();
    this.manual = []; this.code = null; this.codeEntries = []; this.routes = [];
    this.commands = []; this.actions = [];
    this.projects = []; this.projectsAt = 0;
    this.sceneWords = new Set();
    // sliders that keep another unit than they show (the Look tab's Exposure: 160 shown as +1.6 EV): raw per shown, learned
    this.scales = new Map(); try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem('rta.agent.scales.v1') || '{}'))) this.scales.set(k, +v); } catch (e) { /* none kept */ }
    this.learned = { words: 0 };
  }

  async init() {
    this.scanControls(true);
    this.readCommands();
    await Promise.allSettled([this.loadManual(), this.loadProjects()]);
    this.loadCode().catch(() => {});      // big: in the background
    this.loadTraining().catch(() => {});  // what the daily training learned (phase 2)
    return this;
  }

  // ------------------------------------------------------------------ the daily training (phase 2)
  // The words of the dataset's texts join the vocabulary (spelling), and the brain can say what a word does
  // to the pictures (effects), what a category looks like and what a light study measured.
  async loadTraining(force = false) {
    if (!force && this.training && Date.now() - this.trainingAt < 60000) return this.training;
    if (this._trainingLoad) return this._trainingLoad;
    this._trainingLoad = (async () => {
      try {
        const r = await fetch('/api/agent/training/knowledge');
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const k = await r.json();
        const words = Object.entries(k.vocabulary || {});
        // a word seen in many sets weighs more for the spelling corrector, but never more than everyday English
        for (const [w, v] of words) this.vocab.add(w, Math.min(2, 0.4 + Math.log10(1 + (v?.[1] || 0)) * 0.6), 'training');
        this.effects = new Map();
        for (const e of k.effects || []) { if (!this.effects.has(e.word)) this.effects.set(e.word, []); this.effects.get(e.word).push(e); }
        for (const list of this.effects.values()) list.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
        this.trainCats = new Map();
        for (const [dn, d] of Object.entries(k.domains || {})) for (const [cn, c] of Object.entries(d.categories || {})) {
          const entry = { domain: dn, name: cn.replace(/_/g, ' '), c };
          for (const key of catKeys(cn)) if (!this.trainCats.has(key)) this.trainCats.set(key, entry);
        }
        this.trainPresets = Object.entries(k.light_presets || {}).map(([key, v]) => ({ key, ...v, words: presetWords(v.name || key) }));
        this.training = k; this.trainingAt = Date.now();
        this.learned.words = words.length;
      } catch (e) { this.training = this.training || { sets: 0 }; this.trainingAt = Date.now(); }
      finally { this._trainingLoad = null; }
      return this.training;
    })();
    return this._trainingLoad;
  }
  effectsOf(word) { return this.effects?.get(String(word || '').toLowerCase()) || []; }
  trainingCategory(word) { return this.trainCats?.get(String(word || '').toLowerCase()) || null; }
  // a light study by its words ("golden hour", "noon", "2700k"): the one with most of the words and the fewest others
  trainingPreset(text) {
    const ws = String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !['the', 'a', 'light', 'look', 'looks', 'like', 'how', 'does', 'what', 'is'].includes(w));
    if (!ws.length || !this.trainPresets?.length) return null;
    let best = null, bestS = 0;
    for (const p of this.trainPresets) {
      const hit = ws.filter(w => p.words.includes(w)).length;
      if (hit < ws.length) continue;
      const s = hit - 0.01 * p.words.length;
      if (s > bestS) { bestS = s; best = p; }
    }
    return best;
  }

  // ------------------------------------------------------------------ controls
  scanControls(force = false) {
    if (!force && performance.now() - this.controlsAt < 2500 && this.controls.length) return this.controls;
    const memo = new Map(), out = [], seen = new Set(), df = new Map();
    const ctxOf = el => {
      const pane = el.closest('.tabpane[id^="pane-"]');
      const tab = pane ? pane.id.slice(5) : '';
      const panel = panelTitle(el.closest('.panel'));
      const sub = clean(el.closest('.rta-sub')?.querySelector('.rta-sub-h')?.textContent || '');
      const win = !panel ? clean(el.closest('[role="dialog"]')?.getAttribute('aria-label')) : '';
      return { tab, panel: panel || win || (pane ? '' : 'Top bar'), sub };
    };
    const tabName = t => clean(document.querySelector(`.tabs[role="tablist"] .tab[data-tab="${t}"]`)?.textContent) || t;
    const add = (kind, el, label) => {
      if (!label || !hasWord(label)) return;
      const c = ctxOf(el);
      const key = kind + '|' + c.tab + '|' + c.panel + '|' + label + '|' + (el.id || '');
      if (seen.has(key)) return;
      seen.add(key);
      const desc = cutAt(clean(el.getAttribute('title') || el.closest('label')?.getAttribute('title') || ''), 420);
      const ctl = { kind, el, id: el.id || '', label, desc, tab: c.tab, tabName: tabName(c.tab), panel: c.panel, sub: c.sub };
      if (kind === 'range' || kind === 'number') { ctl.min = el.min !== '' ? +el.min : null; ctl.max = el.max !== '' ? +el.max : null; ctl.step = el.step && el.step !== 'any' ? +el.step : null; ctl.unit = unitFrom(label + ' ' + desc); }
      if (kind === 'select') ctl.options = [...el.options].map(o => ({ value: o.value, label: clean(o.textContent) }));
      if (kind === 'toggle') ctl.data = { ...el.dataset };
      // weighted terms
      const terms = new Map();
      const put = (text, wgt) => { for (const w of contentWords(text, this.known)) terms.set(w, Math.max(terms.get(w) || 0, wgt)); };
      put(label, 3); put(splitName(el.id), 1.4); put(c.panel, 1.1); put(c.sub, 1.1); put(desc, 0.7); put(tabName(c.tab), 0.4);
      if (ctl.options) put(ctl.options.map(o => o.label).join(' '), 0.9);
      for (const [k, v] of Object.entries(el.dataset || {})) { put(splitName(k), 0.8); put(splitName(v), 1.2); }
      ctl.terms = terms;
      ctl.labelWords = contentWords(label, this.known);
      for (const w of terms.keys()) df.set(w, (df.get(w) || 0) + 1);
      out.push(ctl);
    };
    for (const el of document.querySelectorAll('input, select, textarea')) {
      const ty = (el.type || '').toLowerCase();
      if (['hidden', 'file', 'submit', 'image', 'reset', 'password', 'search'].includes(ty) || el.closest(SKIP) || !reachable(el, memo)) continue;
      const kind = el.tagName === 'SELECT' ? 'select' : el.tagName === 'TEXTAREA' ? 'text' : ty === 'range' ? 'range' : ty === 'number' ? 'number' : ty === 'checkbox' ? 'checkbox' : ty === 'radio' ? 'radio' : ty === 'color' ? 'color' : ty === 'button' ? 'button' : 'text';
      add(kind, el, controlLabel(el));
    }
    for (const el of document.querySelectorAll('button, [role="button"], [role="switch"], [role="tab"]')) {
      if (el.matches('.panel-h, .rta-sub-h, .rta-group') || el.closest(SKIP) || !reachable(el, memo)) continue;
      const kind = el.matches('.tabs[role="tablist"] .tab') ? 'tab' : el.hasAttribute('aria-pressed') || el.getAttribute('role') === 'switch' ? 'toggle' : 'button';
      add(kind, el, buttonLabel(el));
    }
    const N = out.length || 1;
    this.idf = new Map([...df].map(([w, n]) => [w, Math.log(1 + N / n)]));
    for (const c of out) for (const w of c.terms.keys()) this.vocab.add(w, 1, 'controls');
    this.controls = out; this.controlsAt = performance.now();
    return out;
  }

  // the controls that best match some words (and concepts); kinds narrows by control type
  // the controls whose whole label is said word for word in the text (“remove last”, “render 4k”,
  // “3-pane split viewport”), the longest label first: {ctl, n (words), phrase}
  labelsSaidIn(text, kinds = null) {
    const t = ' ' + phraseOf(text) + ' ', out = [];
    for (const c of this.scanControls()) {
      if (kinds && !kinds.includes(c.kind)) continue;
      const p = phraseOf(String(c.label || '').replace(/\(.*?\)/g, ' '));
      if (p.length < 3) continue;
      if (!t.includes(' ' + p + ' ')) continue;
      // (“the render quality”: a short label said after its panel's name counts the panel's words too)
      const pp = phraseOf(String(c.panel || '').replace(/\(.*?\)|!.*$/g, ' '));
      const withPanel = pp && pp !== p && t.includes(' ' + pp + ' ' + p + ' ');
      out.push({ ctl: c, n: p.split(' ').length + (withPanel ? pp.split(' ').length : 0), phrase: p, withPanel });
    }
    return out.sort((a, b) => b.n - a.n || b.phrase.length - a.phrase.length);
  }

  controlsFor(words, { concepts = [], kinds = null, phrase = '', limit = 8 } = {}) {
    const ctls = this.scanControls();
    let q = [...new Set(words.filter(Boolean))];
    // words that name any control (“the fog setting”) say nothing about which one
    const named = q.filter(w => !GENERIC_UI.has(w));
    if (named.length) q = named;
    const expand = new Map();
    for (const w of q) expand.set(w, 1);
    for (const c of concepts) for (const w of L.CONCEPTS[c] || []) for (const x of contentWords(w, this.known)) if (!expand.has(x)) expand.set(x, 0.55);
    const ph = clean(phrase).toLowerCase();
    const res = [];
    for (const c of ctls) {
      if (kinds && !kinds.includes(c.kind)) continue;
      let s = 0, hit = 0;
      for (const [w, qw] of expand) {
        const tw = c.terms.get(w);
        if (tw) { s += tw * qw * (this.idf.get(w) || 1); if (qw === 1) hit++; }
      }
      if (!s) continue;
      if (ph && c.label.toLowerCase().includes(ph)) s *= 1.6;
      const lw = c.labelWords.length || 1;
      const cover = q.length ? hit / q.length : 0;
      const labelHit = q.filter(w => c.labelWords.includes(w)).length;
      s = s * (0.55 + cover * 0.9) * (1 + labelHit * 0.35) / Math.sqrt(1 + lw * 0.25);
      res.push({ ctl: c, score: s, cover });
    }
    res.sort((a, b) => b.score - a.score);
    return res.slice(0, limit);
  }

  valueOf(ctl) {
    const el = ctl.el;
    if (ctl.kind === 'checkbox' || ctl.kind === 'radio') return !!el.checked;
    if (ctl.kind === 'toggle') return el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-checked') === 'true';
    if (ctl.kind === 'range' || ctl.kind === 'number') return el.value === '' ? null : +el.value;
    if (ctl.kind === 'select') return el.value;
    if (ctl.kind === 'button' || ctl.kind === 'tab') return null;
    return el.value;
  }
  displayValue(ctl, v = this.valueOf(ctl)) {
    if (v == null) return '—';
    if (typeof v === 'boolean') return v ? 'on' : 'off';
    if (ctl.kind === 'select') return ctl.options?.find(o => o.value === v)?.label || String(v);
    const k = (ctl.kind === 'range' || ctl.kind === 'number') && this.scaleOf(ctl);
    if (k) return String(+(v / k).toFixed(4));
    return String(v);
  }
  // a slider's value as a person reads it: what the panel shows beside it, and its range in the same units when they are known
  valueText(ctl) {
    const sh = this.shownOf(ctl), shown = sh ? clean(sh.textContent) : '';
    const k = this.userScale(ctl), raw = this.valueOf(ctl), known = k !== 1 || !!this.scaleOf(ctl) || !sh || (raw !== 0 && numberIn(shown) === raw);
    const now = shown && numberIn(shown) != null ? shown : this.displayValue(ctl);
    const range = known && ctl.min != null && ctl.max != null ? ` (from ${+(ctl.min / k).toFixed(4)} to ${+(ctl.max / k).toFixed(4)})` : '';
    return now + range;
  }
  // the element next to a slider that shows its value (a span or output in its label, or an output beside it)
  shownOf(ctl) {
    const el = ctl.el, doc = el.ownerDocument;
    const lab = el.id ? doc.querySelector(`label[for="${CSS.escape(el.id)}"]`) : el.closest('label');
    const near = [...(lab?.querySelectorAll('span, output, b, small, .mono') || []), ...(el.parentElement?.querySelectorAll(':scope > output, :scope > .mono, :scope > span.val') || [])];
    return near.find(x => x !== el && !x.contains(el) && /\d/.test(x.textContent)) || null;
  }
  // raw value per shown value, once learned (null: the same, or not known yet)
  scaleOf(ctl) { const k = this.scales.get(ctl.id); return k && k !== 1 ? k : null; }
  // for working out a change from the current value: the learned scale, else a guess from what the slider shows now
  userScale(ctl) {
    const k = this.scaleOf(ctl); if (k) return k;
    const sh = this.shownOf(ctl), raw = this.valueOf(ctl), s = sh ? numberIn(sh.textContent) : null;
    return raw && s && isPow10(raw / s) ? raw / s : 1;
  }

  // set a control the way a person would (input + change events, or a click); returns {from, to}
  setValue(ctl, v, opt = {}) {
    const el = ctl.el, from = this.valueOf(ctl);
    // value-reset-undo.js pushes its own Ctrl+Z step for a value that changes; the agent's step already restores it,
    // so it is told the new value is where the edit began (one Ctrl+Z per change, not two)
    const fire = () => { el._rtaPrevVal = el.value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    if (ctl.kind === 'checkbox' || ctl.kind === 'radio') { if (!!el.checked !== !!v) el.click(); }
    else if (ctl.kind === 'toggle') { if (this.valueOf(ctl) !== !!v) el.click(); }
    else if (ctl.kind === 'button' || ctl.kind === 'tab') el.click();
    else if (ctl.kind === 'range' || ctl.kind === 'number') {
      const want = +v;
      if (!Number.isFinite(want)) throw new Error(`“${v}” is not a number for ${ctl.label}.`);
      const fit = x => {
        if (ctl.min != null) x = Math.max(ctl.min, x);
        if (ctl.max != null) x = Math.min(ctl.max, x);
        if (ctl.step) { const base = ctl.min ?? 0; x = base + Math.round((x - base) / ctl.step) * ctl.step; x = +x.toFixed(6); }
        return x;
      };
      // v is in the unit the slider shows (opt.raw: in its own unit, as undo gives it back)
      const k = opt.raw ? 1 : this.scaleOf(ctl) || 1;
      const n = fit(want * k);
      el.value = String(n); fire();

    } else if (ctl.kind === 'select') {
      const opt = ctl.options.find(o => o.value === v) || ctl.options.find(o => o.label.toLowerCase() === String(v).toLowerCase());
      if (!opt) throw new Error(`${ctl.label} has no choice “${v}”.`);
      el.value = opt.value; fire();
    } else { el.value = String(v); fire(); }
    return { from, to: this.valueOf(ctl) };
  }
  // setValue for a person's number, in the unit the slider shows: the first time, what the slider then shows says
  // whether it keeps another unit (the Look sliders keep hundredths: 160 is +1.6 EV), tried ×10, ×100, ×1000 and kept
  async setValueChecked(ctl, v) {
    if (!(ctl.kind === 'range' || ctl.kind === 'number') || this.scales.has(ctl.id) || !(+v)) return this.setValue(ctl, v);
    const sh = this.shownOf(ctl);
    if (!sh) return this.setValue(ctl, v);
    const want = +v, from = this.valueOf(ctl), before = sh.textContent;
    const wait = () => new Promise(r => setTimeout(r, 40));           // a panel may show the value after an await
    const shown = () => numberIn(sh.textContent);
    const close = x => { const d = (sh.textContent.match(/\d[.,](\d+)/) || [, ''])[1].length; return x != null && Math.abs(x - want) <= 0.5 * 10 ** -d + 0.01 * Math.abs(want) + 1e-9; };
    const learn = r => { this.scales.set(ctl.id, r); try { localStorage.setItem('rta.agent.scales.v1', JSON.stringify(Object.fromEntries(this.scales))); } catch (e) { /* private window */ } };
    const first = this.setValue(ctl, want, { raw: true }); await wait();
    if (sh.textContent === before && first.to !== from) return { from, to: this.valueOf(ctl) };   // it shows something else: leave it
    const s = shown();
    if (close(s)) { learn(1); return { from, to: this.valueOf(ctl) }; }
    const tries = s && first.to && isPow10(first.to / s) ? [+(first.to / s).toPrecision(6)] : [10, 100, 1000];
    for (const r of tries) {
      const t = this.setValue(ctl, want * r, { raw: true }); if (t.to === first.to) continue;
      await wait();
      if (close(shown())) { learn(r); return { from, to: this.valueOf(ctl) }; }
    }
    this.setValue(ctl, want, { raw: true });
    return { from, to: this.valueOf(ctl) };
  }
  // the select option that best matches words ("ultra", "high quality")
  optionFor(ctl, words, text = '') {
    if (!ctl.options) return null;
    const t = clean(text).toLowerCase();
    let best = null, bs = 0;
    for (const o of ctl.options) {
      const ol = o.label.toLowerCase(), ow = contentWords(o.label + ' ' + splitName(o.value), this.known);
      let s = 0;
      if (t && (ol === t || o.value.toLowerCase() === t)) s += 5;
      if (t && ol.includes(t)) s += 2;
      for (const w of words) if (ow.includes(w)) s += 1.5; else if (ow.some(x => x.startsWith(w) || w.startsWith(x) && x.length > 2)) s += 0.6;
      if (s > bs) { bs = s; best = o; }
    }
    return bs > 0 ? best : null;
  }
  where(ctl) {
    return [ctl.tabName && ctl.tabName + ' tab', ctl.panel, ctl.sub].filter(Boolean).join(' › ');
  }

  // ------------------------------------------------------------------ commands, actions
  readCommands() {
    this.actions = (window.rtaShortcuts?.listActions?.() || []).map(a => ({ ...a, words: contentWords(a.label + ' ' + a.cat + ' ' + splitName(a.id), this.known) }));
    this.commands = (window.RTA_CONSOLE_COMMANDS || []).filter(c => c.cmd).map(c => ({ ...c, words: contentWords(c.cmd + ' ' + (c.desc || '') + ' ' + (c.category || ''), this.known) }));
    for (const a of this.actions) a.words.forEach(w => this.vocab.add(w, 1, 'actions'));
    for (const c of this.commands) c.words.forEach(w => this.vocab.add(w, 1, 'commands'));
  }
  commandsFor(words, limit = 5) {
    if (!this.commands.length) this.readCommands();
    const score = (ws) => { let s = 0; for (const w of words) if (ws.includes(w)) s += 1; return s / Math.sqrt(ws.length + 1); };
    const res = [];
    for (const a of this.actions) { const s = score(a.words); if (s > 0) res.push({ kind: 'action', item: a, score: s * 1.1 }); }
    for (const c of this.commands) { const s = score(c.words); if (s > 0) res.push({ kind: 'command', item: c, score: s }); }
    return res.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  // ------------------------------------------------------------------ manual
  async loadManual() {
    const html = await (await fetch('help/manual.html', { cache: 'no-cache' })).text();
    const doc = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html');
    const out = [];
    for (const sec of doc.querySelectorAll('section[id]')) {
      const chapter = clean(sec.querySelector('h3')?.textContent);
      let sub = '';
      for (const el of sec.querySelectorAll('h4, p, li')) {
        if (el.tagName === 'H4') { sub = clean(el.textContent); continue; }
        if (el.tagName === 'P' && el.closest('li')) continue;
        const text = clean(el.textContent);
        if (text.length < 12) continue;
        const words = contentWords(chapter + ' ' + sub + ' ' + text, this.known);
        out.push({ id: sec.id, chapter, sub, text, words: new Set(words), len: words.length });
        words.forEach(w => this.vocab.add(w, 0.5, 'manual'));
      }
    }
    const df = new Map();
    for (const p of out) for (const w of p.words) df.set(w, (df.get(w) || 0) + 1);
    this.manualIdf = new Map([...df].map(([w, n]) => [w, Math.log(1 + out.length / n)]));
    this.manual = out;
  }
  manualFor(words, limit = 3) {
    const res = [];
    for (const p of this.manual) {
      let s = 0, hit = 0;
      for (const w of words) if (p.words.has(w)) { s += this.manualIdf.get(w) || 1; hit++; }
      if (!hit) continue;
      s *= (0.4 + hit / Math.max(1, words.length)) / Math.sqrt(1 + p.len / 40);
      res.push({ p, score: s });
    }
    return res.sort((a, b) => b.score - a.score).slice(0, limit);
  }

  // ------------------------------------------------------------------ code
  async loadCode() {
    const r = await fetch('/api/agent/code-index');
    if (!r.ok) throw new Error('code index ' + r.status);
    this.code = await r.json();
    const entries = [], routes = [];
    for (const f of this.code.files) {
      for (const s of f.symbols) entries.push({ kind: s.k, name: s.n, file: f.path, line: s.l, doc: s.d, words: new Set(contentWords(splitName(s.n) + ' ' + s.d, this.known)) });
      for (const a of f.apis) entries.push({ kind: 'api', name: a.n, file: f.path, line: a.l, doc: a.d, words: new Set(contentWords(splitName(a.n) + ' ' + a.d, this.known)) });
      for (const r of f.routes) { routes.push({ ...r, file: f.path }); entries.push({ kind: 'route', name: r.m + ' ' + r.p, file: f.path, line: r.l, doc: r.d || r.fn, words: new Set(contentWords(splitName(r.p) + ' ' + splitName(r.fn) + ' ' + (r.d || ''), this.known)) }); }
    }
    this.codeEntries = entries; this.routes = routes;
    return this.code;
  }
  codeFor(words, limit = 5) {
    const res = [];
    for (const e of this.codeEntries) {
      let hit = 0;
      for (const w of words) if (e.words.has(w)) hit++;
      if (!hit) continue;
      const s = hit / Math.sqrt(e.words.size + 2) * (e.doc ? 1.3 : 1) * (e.kind === 'api' ? 1.2 : 1);
      res.push({ e, score: s, hit });
    }
    return res.sort((a, b) => b.hit - a.hit || b.score - a.score).slice(0, limit);
  }

  // ------------------------------------------------------------------ projects and the scene
  async loadProjects(force = false) {
    if (!force && Date.now() - this.projectsAt < 15000 && this.projects.length) return this.projects;
    try {
      const d = await (await fetch('/api/imported-scenes')).json();
      this.projects = (d.scenes || []).map(s => ({ id: s.id, name: s.name || s.id, words: contentWords(s.name || '', this.known) }));
      this.projectsAt = Date.now();
      for (const p of this.projects) p.words.forEach(w => this.vocab.add(w, 1, 'projects'));
    } catch (e) { /* the server is not there yet */ }
    return this.projects;
  }
  get sceneAPI() { return window.rtaSceneAPI || null; }
  get scene() { return this.sceneAPI?.current || null; }
  layers() {
    const ls = this.sceneAPI?.layers || [];
    for (const l of ls) if (!l._agWords || l._agName !== l.name) {
      l._agName = l.name;
      l._agWords = contentWords(splitName(l.name) + ' ' + (l.object_group || '') + ' ' + (l.role || ''), this.known);
      l._agWords.forEach(w => { this.vocab.add(w, 1.5, 'scene'); this.sceneWords.add(w); });
    }
    return ls;
  }
  isName(w) { return this.sceneWords.has(w); }
  // the live 3D nodes of one layer copy and their world box
  nodesOf(id) {
    const out = [], world = window.rta3DView?.world;
    if (!world) return out;
    const sid = String(id);
    world.traverse(n => { if (String(n.userData?.road_object?.copy_id) === sid) out.push(n); });
    return out.filter(n => !out.some(p => p !== n && isAncestor(p, n)));
  }
  boxOf(id) {
    const THREE = this.THREE, nodes = this.nodesOf(id);
    if (!THREE || !nodes.length) return null;
    const box = new THREE.Box3();
    for (const n of nodes) { n.updateWorldMatrix(true, true); box.expandByObject(n); }
    return box.isEmpty() ? null : box;
  }
  // the average colour of a layer's materials (for "the red chairs")
  colorOf(id) {
    let r = 0, g = 0, b = 0, n = 0;
    for (const node of this.nodesOf(id)) node.traverse(o => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) if (m?.color) { r += m.color.r; g += m.color.g; b += m.color.b; n++; }
    });
    if (!n) return null;
    const f = x => Math.round(Math.pow(Math.min(1, x / n), 1 / 2.2) * 255);
    return [f(r), f(g), f(b)];
  }

  // everything the knowledge holds, counted (the Brain view)
  summary() {
    const ctls = this.scanControls();
    const kinds = {};
    for (const c of ctls) kinds[c.kind] = (kinds[c.kind] || 0) + 1;
    return {
      vocabulary: this.vocab.size, controls: ctls.length, controlKinds: kinds, actions: this.actions.length, commands: this.commands.length,
      manual: this.manual.length, chapters: new Set(this.manual.map(p => p.chapter)).size,
      code: this.code?.totals || null, languages: this.code?.languages || null, routes: this.routes.length,
      projects: this.projects.length, layers: this.layers().length, trainingSets: this.training?.sets || 0, trainingWords: this.learned.words || 0, trainingEffects: this.training?.effects?.length || 0, tabs: [...new Set(ctls.map(c => c.tabName).filter(Boolean))],
    };
  }
}

// the names a category answers to: "Light_Study" → light study, light_study; "Woods" → wood
function catKeys(name) {
  const n = String(name).toLowerCase(), sp = n.replace(/[_-]+/g, ' ').trim();
  const out = new Set([n, sp, sp.replace(/ /g, '')]);
  for (const k of [...out]) { if (k.endsWith('s') && k.length > 3) out.add(k.slice(0, -1)); else out.add(k + 's'); }
  return out;
}
// "GoldenHour_Grazing_Sunlight" → golden hour grazing sunlight (and goldenhour); "Night_Warm_Emissive_2700K" → … 2700k
function presetWords(name) {
  const parts = String(name).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const joined = String(name).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return [...new Set([...parts, ...joined])];
}

function isAncestor(p, n) { for (let x = n.parent; x; x = x.parent) if (x === p) return true; return false; }
