// Brain · reading. Turns a sentence into tokens the parser can read: words (with their lemma), numbers
// (digits or words: "twenty five", "two and a half", "1/2", "2.5k"), units glued or apart ("20cm", "45 °"),
// hex colours, quoted names; expands contractions ("don't" -> "do not") and corrects spelling against
// everything the agent knows (its lexicon, the program's control labels, scene object names, learned words),
// with a cheaper cost for a neighbouring key, a doubled or a swapped letter.

import { IRREGULAR, NUM_WORDS, NUM_SCALE, UNITS, KEYBOARD, NO_CORRECT, VERBS, STOP } from './lexicon.js';

const CONTRACTIONS = [
  [/\bcan['’]t\b/gi, 'can not'], [/\bwon['’]t\b/gi, 'will not'], [/\bshan['’]t\b/gi, 'shall not'], [/\blet['’]s\b/gi, 'let us'],
  [/\b(i)['’]m\b/gi, '$1 am'], [/\b(\w+)n['’]t\b/gi, '$1 not'], [/\b(\w+)['’]re\b/gi, '$1 are'], [/\b(\w+)['’]ve\b/gi, '$1 have'],
  [/\b(\w+)['’]ll\b/gi, '$1 will'], [/\b(i|you|he|she|we|they|it)['’]d\b/gi, '$1 would'],
  [/\b(it|that|what|there|here|where|who|how|this)['’]s\b/gi, '$1 is'],
];

export function normalizeText(text) {
  let s = String(text ?? '').normalize('NFKC');
  s = s.replace(/[“”„«»]/g, '"').replace(/[‘’‚]/g, "'").replace(/[–—]/g, ' - ').replace(/…/g, '...').replace(/ /g, ' ');
  for (const [rx, rep] of CONTRACTIONS) s = s.replace(rx, rep);
  return s;
}

// ------------------------------------------------------------------ tokens
// kind: word | num | punct | quote | hex | sym
const TOKEN_RX = /("([^"]{1,200})")|((?<![a-z])'([^']{1,120})'(?![a-z]))|(#[0-9a-f]{6}\b|#[0-9a-f]{3}\b)|([-+]?\d+(?:[.,]\d+)?(?:e[-+]?\d+)?(?:\/\d+)?)(\s?[%°×]|(?:cm|mm|km|ft|in|deg|px|ms|fps|m|k|s|x)(?![a-z]))?|([a-zÀ-ɏ][a-zÀ-ɏ0-9]*(?:[-'_][a-z0-9]+)*)|([.,;:!?()[\]{}=+*/<>&|~^-])|(\S)/gi;

export function tokenize(text, opt = {}) {
  const src = normalizeText(text), out = [];
  let m;
  TOKEN_RX.lastIndex = 0;
  while ((m = TOKEN_RX.exec(src))) {
    const s = m.index, e = TOKEN_RX.lastIndex;
    if (m[1]) out.push({ kind: 'quote', t: m[0], w: m[2], v: m[2], s, e });
    else if (m[3]) out.push({ kind: 'quote', t: m[0], w: m[4], v: m[4], s, e });
    else if (m[5]) out.push({ kind: 'hex', t: m[5], w: m[5].toLowerCase(), v: expandHex(m[5]), s, e });
    else if (m[6]) {
      const raw = m[6].replace(',', '.');
      let v;
      if (raw.includes('/')) { const [a, b] = raw.split('/').map(Number); v = b ? a / b : NaN; } else v = Number(raw);
      out.push({ kind: 'num', t: m[6], w: m[6], v, s, e: s + m[6].length });
      if (m[7]) { const u = m[7].trim().toLowerCase(); out.push({ kind: 'word', t: u, w: u, s: s + m[6].length, e, glued: true }); }
    } else if (m[8]) out.push({ kind: 'word', t: m[8], w: m[8].toLowerCase(), s, e });
    else if (m[9]) out.push({ kind: 'punct', t: m[9], w: m[9], s, e });
    else if (m[10]) out.push({ kind: 'sym', t: m[10], w: m[10], s, e });
  }
  for (let i = 0; i < out.length - 1; i++) {
    const a = out[i], b = out[i + 1];
    if (a.kind === 'num' && /^[234]$/.test(a.t) && b.kind === 'word' && b.w === 'd' && a.e === b.s) {
      out.splice(i, 2, { kind: 'word', t: a.t + b.t, w: a.t + 'd', s: a.s, e: b.e });
    }
  }
  if (opt.fix) {
    const eq = out.findIndex(t => t.w === '=');
    out.forEach((t, k) => { if (t.kind === 'word' && (eq < 0 || k > eq)) { t.w = t.w.replace(/'s$/, ''); const f = opt.fix(t.w); if (f && f !== t.w) { t.fixed = t.w; t.w = f; t.t = f; } } });   // (the clause's text reads the fixed word too)
  }
  joinNumberWords(out);
  out.forEach((t, i) => { t.i = i; });
  return out;
}

function expandHex(h) {
  h = h.toLowerCase();
  if (h.length === 4) h = '#' + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
  return h;
}

// "twenty five" -> 25, "two hundred and fifty" -> 250, "one and a half" -> 1.5, "two point five" -> 2.5,
// "2.5 k" stays a number with a unit k; "a hundred" -> 100. "a"/"an" alone stay words (articles).
function joinNumberWords(toks) {
  const isNumWord = t => t && t.kind === 'word' && (t.w in NUM_WORDS) && t.w !== 'a' && t.w !== 'an' && t.w !== 'none' && t.w !== 'single';
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const startsArticle = (t.w === 'a' || t.w === 'an') && toks[i + 1]?.kind === 'word' && (toks[i + 1].w in NUM_SCALE);
    if (!(isNumWord(t) || startsArticle || (t.kind === 'num' && toks[i + 1]?.w in NUM_SCALE && toks[i + 1].w !== 'k'))) continue;
    let total = 0, cur = t.kind === 'num' ? t.v : (startsArticle ? 1 : NUM_WORDS[t.w]), j = i + 1, frac = null;
    while (j < toks.length) {
      const n = toks[j];
      if (n.kind !== 'word') break;
      if (n.w in NUM_SCALE && n.w !== 'k') { const sc = NUM_SCALE[n.w]; if (sc >= 1000) { total += cur * sc; cur = 0; } else cur *= sc; j++; continue; }
      if (isNumWord(n) && !(n.w === 'pair' || n.w === 'couple' || n.w === 'dozen')) { cur += NUM_WORDS[n.w]; j++; continue; }
      if (n.w === 'and' && toks[j + 1] && (isNumWord(toks[j + 1]) || (toks[j + 1].w === 'a' && /^(half|quarter|third)$/.test(toks[j + 2]?.w || '')))) {
        if (toks[j + 1].w === 'a') { frac = { half: 0.5, quarter: 0.25, third: 1 / 3 }[toks[j + 2].w]; j += 3; break; }
        j++; continue;
      }
      if (n.w === 'point' && toks[j + 1]?.kind === 'word' && isNumWord(toks[j + 1])) {
        let digits = ''; j++;
        while (toks[j]?.kind === 'word' && isNumWord(toks[j]) && NUM_WORDS[toks[j].w] < 10) { digits += NUM_WORDS[toks[j].w]; j++; }
        frac = Number('0.' + (digits || '0'));
        break;
      }
      break;
    }
    let v = total + cur + (frac || 0);
    if (t.w === 'pair' || t.w === 'couple') v = 2;
    if (j === i + 1 && (t.w === 'pair' || t.w === 'couple') && toks[j]?.w !== 'of') continue;   // "a couple" alone: leave
    toks.splice(i, j - i, { kind: 'num', t: toks.slice(i, j).map(x => x.t).join(' '), w: String(v), v, s: t.s, e: toks[j - 1].e, words: true });
  }
}

// ------------------------------------------------------------------ lemma
// moves/moved/moving -> move, copies -> copy, chairs -> chair, boxes -> box. `known(w)` says whether a
// candidate is a real word (the vocabulary), so "making" -> "make" and not "mak".
export function lemma(word, known = () => false) {
  const w = String(word || '').toLowerCase();
  if (!w || w.length < 3) return w;
  if (IRREGULAR[w]) return IRREGULAR[w];
  if (VERBS[w] || known(w) && !/(s|ed|ing)$/.test(w)) return w;
  const tryForms = forms => { for (const f of forms) if (f && (known(f) || VERBS[f])) return f; return null; };
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('ied') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('ing') && w.length > 4) {
    const b = w.slice(0, -3);
    const r = tryForms([b, b + 'e', /(.)\1$/.test(b) ? b.slice(0, -1) : null]);
    if (r) return r;
    return /(.)\1$/.test(b) && !/(ll|ss|zz|ff)$/.test(b) ? b.slice(0, -1) : b;
  }
  if (w.endsWith('ed') && w.length > 3) {
    const b = w.slice(0, -2);
    const r = tryForms([b, w.slice(0, -1), /(.)\1$/.test(b) ? b.slice(0, -1) : null]);
    if (r) return r;
    if (w.endsWith('eed')) return w;
    return b;
  }
  if (/(sses|shes|ches|xes|zzes)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('oes') && w.length > 4) return w.slice(0, -2);
  if (w.endsWith('s') && !/(ss|us|is|ous|ics)$/.test(w) && w.length > 3) {
    const b = w.slice(0, -1);
    return b;
  }
  return w;
}

// ------------------------------------------------------------------ spelling
const KEYPOS = (() => {
  const p = {};
  KEYBOARD.forEach((row, r) => [...row].forEach((c, k) => { p[c] = [r, k + r * 0.5]; }));
  return p;
})();
function subCost(a, b) {
  if (a === b) return 0;
  const pa = KEYPOS[a], pb = KEYPOS[b];
  if (pa && pb && Math.abs(pa[0] - pb[0]) <= 1 && Math.abs(pa[1] - pb[1]) <= 1.01) return 0.55;   // neighbouring key
  if ('aeiou'.includes(a) && 'aeiou'.includes(b)) return 0.7;                                     // vowel for vowel
  return 1;
}
// weighted Damerau-Levenshtein (optimal string alignment), stops early past `max`
export function editDistance(a, b, max = 3) {
  const n = a.length, m = b.length;
  if (Math.abs(n - m) > max) return max + 1;
  let prev2 = null, prev = new Array(m + 1), cur = new Array(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    cur[0] = i;
    let rowMin = cur[0];
    for (let j = 1; j <= m; j++) {
      const ca = a[i - 1], cb = b[j - 1];
      let ins = cur[j - 1] + (j > 1 && cb === b[j - 2] ? 0.45 : 1);         // a doubled letter typed once
      let del = prev[j] + (i > 1 && ca === a[i - 2] ? 0.45 : 1);            // a letter typed twice
      let sub = prev[j - 1] + subCost(ca, cb);
      let v = Math.min(ins, del, sub);
      if (prev2 && i > 1 && j > 1 && ca === b[j - 2] && a[i - 2] === cb) v = Math.min(v, prev2[j - 2] + 0.6);   // swapped
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev; prev = cur; cur = new Array(m + 1);
  }
  return prev[m];
}

export class Vocabulary {
  constructor() { this.words = new Map(); this.byLen = new Map(); this.cache = new Map(); }
  add(word, weight = 1, source = '') {
    const w = String(word || '').toLowerCase();
    if (!/^[a-z][a-z0-9'-]{1,30}$/.test(w)) return;
    const had = this.words.get(w);
    if (had) { had.f += weight; if (source && !had.src.includes(source)) had.src.push(source); return; }
    this.words.set(w, { f: weight, src: source ? [source] : [] });
    const L = w.length;
    if (!this.byLen.has(L)) this.byLen.set(L, []);
    this.byLen.get(L).push(w);
    this.cache.clear();
  }
  addText(text, weight = 1, source = '') {
    for (const m of String(text || '').toLowerCase().matchAll(/[a-z][a-z0-9'-]{1,30}/g)) {
      const parts = m[0].split(/[-']/);
      for (const p of parts) this.add(p, weight, source);
    }
  }
  has(w) { return this.words.has(String(w || '').toLowerCase()); }
  freq(w) { return this.words.get(w)?.f || 0; }
  get size() { return this.words.size; }
  // the best known word for a typo, or null. Short words need a closer match.
  // names: the words of the open scene's objects, tried first with a little more room (“towr” → tower)
  correct(word, { names = null } = {}) {
    const w = String(word || '').toLowerCase();
    if (!w || this.has(w) || NO_CORRECT.has(w) || /\d/.test(w) || w.length < 3) return null;
    if (names?.size && w.length >= 4) {
      const room = w.length <= 4 ? 1 : w.length <= 6 ? 1.3 : 2;
      let bn = null, bs = Infinity;
      for (const c of names) {
        if (Math.abs(c.length - w.length) > 2 || c.length < 3) continue;
        if (c[0] !== w[0] && !(c[1] === w[0] && c[0] === w[1])) continue;
        const d = editDistance(w, c, room);
        if (d <= room && d < bs) { bs = d; bn = c; }
      }
      if (bn) return bn;
    }
    if (this.cache.has(w)) return this.cache.get(w);
    // (three letters: only two swapped ones, “tpo” → top)
    const max = w.length === 3 ? 0.6 : w.length <= 4 ? 0.7 : w.length <= 6 ? 1.2 : w.length <= 9 ? 2 : 2.6;
    let best = null, bestScore = Infinity;
    for (let L = w.length - 2; L <= w.length + 2; L++) {
      for (const c of this.byLen.get(L) || []) {
        if (c[0] !== w[0] && !(c[1] === w[0] && c[0] === w[1])) continue;    // the first letter is almost never wrong
        const d = editDistance(w, c, max);
        if (d > max) continue;
        const score = d - Math.min(0.4, Math.log10(1 + this.freq(c)) * 0.12);
        if (score < bestScore) { bestScore = score; best = c; }
      }
    }
    this.cache.set(w, best);
    return best;
  }
}

// ------------------------------------------------------------------ phrases
// Finds the longest dictionary phrase starting at each token (words only). dict: Map/Object of "a b c" -> value.
export function phraseAt(tokens, i, dict, maxLen = 5) {
  for (let L = Math.min(maxLen, tokens.length - i); L >= 1; L--) {
    const parts = [];
    for (let k = 0; k < L; k++) {
      const t = tokens[i + k];
      if (!t || (t.kind !== 'word' && !(t.kind === 'punct' && t.w === '-'))) { parts.length = 0; break; }
      parts.push(t.w);
    }
    if (parts.length !== L) continue;
    const key = parts.join(' ').replace(/ - /g, '-');
    const v = dict instanceof Map ? dict.get(key) : dict[key];
    if (v !== undefined) return { len: L, key, value: v };
  }
  return null;
}

// split camelCase / snake_case / kebab / digits for matching program names ("sunStrength" -> sun strength)
export function splitName(name) {
  return String(name || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Za-z])(\d)/g, '$1 $2').replace(/(\d)([A-Za-z])/g, '$1 $2')
    .replace(/[_\-.:/\\#]+/g, ' ').toLowerCase().replace(/\s+/g, ' ').trim();
}

// the content words of a text, lemmatized (for matching labels and names)
export function contentWords(text, known) {
  const out = [];
  for (const m of String(text || '').toLowerCase().matchAll(/[a-z][a-z0-9]*/g)) {
    const w = m[0];
    if (STOP.has(w) || w.length < 2) continue;
    out.push(lemma(w, known));
  }
  return out;
}

export const unitOf = w => UNITS[String(w || '').toLowerCase()] || null;

// a number shown to people: no long tails
export function fmtNum(v, digits = 2) {
  if (v == null || !Number.isFinite(+v)) return String(v);
  const n = +v;
  if (Math.abs(n) >= 1000) return Math.round(n).toLocaleString('en-US');
  return String(+n.toFixed(digits));
}
