// Brain · understanding. Reads tokens into frames: one frame per clause ("scale the chairs by 20% and
// then hide the lamps" -> two frames), each saying the act, what it acts on (noun phrases with their
// determiners, numbers, superlatives, colours, pronouns), the values (numbers with units, absolute "to"
// or relative "by", factors, adverbs of amount), directions, axes, colours, colour temperatures, times of
// day, on/off, names, the spatial relation to a second thing, the concepts it names, and a trace of how
// each part was read (shown in the chat under "How I understood it").

import * as L from './lexicon.js';
import { tokenize, lemma, phraseAt } from './language.js';

const PHRASAL = new Map(Object.entries(L.PHRASAL));
const RELATIONS = new Map(Object.entries(L.RELATIONS));
const AMOUNTS = new Map(Object.entries(L.AMOUNTS));
const TIMES = new Map(Object.entries(L.TIMES));
const KELVIN = new Map(Object.entries(L.KELVIN));
const COLORS = new Map(Object.entries(L.COLORS).map(([k, v]) => [k.replace(/_/g, ' '), v]));
const FRAMING = new Map(L.FRAMING.map(f => [f, true]));
const COMPARATIVE_PHRASES = new Map(Object.entries(L.COMPARATIVES));
const CONCEPT_PHRASES = (() => {
  const m = new Map();
  for (const [c, words] of Object.entries(L.CONCEPTS)) for (const w of words) if (!m.has(w)) m.set(w, c);
  return m;
})();
const ATTRIBUTES = new Set(['color', 'colour', 'size', 'scale', 'height', 'width', 'depth', 'length', 'position', 'location', 'rotation', 'angle', 'name', 'material', 'roughness', 'metalness', 'opacity', 'transparency', 'brightness', 'intensity', 'strength', 'temperature', 'exposure', 'texture', 'type', 'group', 'shadow', 'visibility']);
const COUNT_NOUNS = new Set(['copy', 'copies', 'duplicate', 'duplicates', 'instance', 'instances', 'clone', 'clones', 'time', 'times', 'more', 'row', 'rows']);
const SPLIT_WORDS = new Set(['then', 'afterwards', 'afterward', 'next', 'finally', 'lastly', 'later']);
const NOT_SPLIT_AFTER = new Set(['the', 'a', 'an', 'my', 'your', 'our', 'its', 'their', 'his', 'her', 'this', 'that', 'is', 'was', 'be', 'until', 'till', 'since', 'for', 'at', 'by', 'of', 'to', 'from', 'than', 'week', 'day', 'time', 'sooner']);
const LOOK_LIKE = new Set(['like', 'as']);
const NAMING = new Set(['called', 'named', 'titled', 'labelled', 'labeled']);

export function parse(text, ctx = {}) {
  const vocab = ctx.vocab, known = w => !!vocab?.has(w) || !!L.VERBS[w];
  const corrections = [];
  const fix = w => {
    if (!vocab || vocab.has(w) || L.VERBS[w] || L.IRREGULAR[w] || L.UNITS[w] || L.STOP.has(w) || ctx.isName?.(w)) return null;
    const lem0 = lemma(w, known);
    if (vocab.has(lem0) || L.VERBS[lem0]) return null;
    let f = vocab.correct(w);
    if (!f && lem0 !== w) f = vocab.correct(lem0);      // "chiars" -> "chiar" -> "chair"
    if (f) corrections.push({ from: w, to: f });
    return f;
  };
  const tokens = tokenize(text, { fix });
  for (const t of tokens) if (t.kind === 'word') t.lem = lemma(t.w, known);
  const clauses = splitClauses(tokens).map(c => readClause(c, ctx)).filter(f => f.kind !== 'empty');
  shareTargets(clauses);
  return { text, tokens, clauses, corrections };
}

// ------------------------------------------------------------------ clauses
// words that are verbs and nouns ("light", "copy", "mirror"): a verb only when a thing follows
const NOUNISH = new Set(['light', 'lights', 'name', 'color', 'colour', 'face', 'line', 'shadow', 'texture', 'view', 'look', 'title', 'group', 'size',
  'tag', 'mark', 'array', 'help', 'end', 'back', 'right', 'left', 'like', 'want', 'need', 'can', 'could', 'would', 'should', 'please', 'let', 'try',
  'know', 'think', 'go', 'check', 'drop', 'copy', 'mirror', 'frame', 'center', 'centre', 'focus', 'stop', 'start', 'play', 'run', 'cut', 'pause',
  'close', 'open', 'paint', 'store', 'test', 'design', 'profile', 'stack', 'tint', 'grade', 'set', 'snap', 'shift', 'turn', 'switch', 'walk', 'fly', 'lift', 'step', 'top', 'list', 'count', 'search', 'pick', 'spin', 'twist']);
const THING_START = new Set(['the', 'a', 'an', 'this', 'that', 'these', 'those', 'it', 'them', 'all', 'every', 'each', 'my', 'our', 'everything', 'some', 'me', 'up', 'down', 'off', 'on', 'him', 'her']);
function isVerbAt(toks, i) {
  const t = toks[i];
  if (!t || t.kind !== 'word') return false;
  if (phraseAt(toks, i, PHRASAL)) return true;
  if (!L.VERBS[t.lem] && !L.VERBS[t.w]) return false;
  if (!NOUNISH.has(t.w)) return true;
  const n = toks[i + 1];
  return !!n && (n.kind === 'num' || n.kind === 'quote' || n.kind === 'word' && THING_START.has(n.w));
}

function splitClauses(tokens) {
  const out = [];
  let cur = [];
  const push = () => { if (cur.length) out.push(cur); cur = []; };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.kind === 'punct' && /[.;!?]/.test(t.w)) { if (t.w === '?') cur.push(t); push(); continue; }
    // "then"/"next" start a new part, except as a word of the sentence: "the next training", "what comes next?"
    if (t.kind === 'word' && SPLIT_WORDS.has(t.w) && cur.length && !NOT_SPLIT_AFTER.has(cur[cur.length - 1].w) && tokens[i + 1] && tokens[i + 1].kind !== 'punct' && !(t.w === 'next' && tokens[i + 1].w === 'to')) { push(); continue; }
    if (t.kind === 'word' && t.w === 'after' && tokens[i + 1]?.w === 'that') { push(); i++; continue; }
    if ((t.kind === 'word' && (t.w === 'and' || t.w === 'also' || t.w === 'plus')) || (t.kind === 'punct' && t.w === ',')) {
      let j = i + 1;
      while (tokens[j] && tokens[j].kind === 'word' && (['then', 'also', 'please', 'and', 'just', 'now'].includes(tokens[j].w))) j++;
      if (isVerbAt(tokens, j) && cur.some(x => x.kind === 'word')) { push(); i = j - 1; continue; }
    }
    cur.push(t);
  }
  push();
  return out;
}

// a clause that needs a target and has none takes the next clause's ("scale and rotate it")
function shareTargets(frames) {
  for (let i = 0; i < frames.length - 1; i++) {
    const f = frames[i], n = frames[i + 1];
    if (f.kind === 'command' && !f.target && n.kind === 'command' && n.target && ['scale', 'rotate', 'move', 'hide', 'delete', 'select', 'duplicate', 'mirror', 'grow', 'shrink', 'raise', 'lower'].includes(f.act)) {
      f.target = n.target; f.trace.push('It acts on the same thing as the next part: ' + n.target.text + '.');
    }
  }
}

// ------------------------------------------------------------------ one clause
function readClause(toks, ctx) {
  const f = {
    kind: 'command', act: null, verb: null, negated: false, qword: null, question: false,
    target: null, object2: null, relation: null, attribute: null,
    values: [], value: null, mode: null, factor: null, amount: null, count: null, coords: null,
    dir: null, axis: null, spin: null, color: null, colorWord: null, kelvin: null, time: null, onoff: null, name: null, quote: null,
    comparatives: [], superlative: null, concepts: [], words: [], lookLike: false, text: toks.map(t => t.t).join(' '), trace: [], tokens: toks,
  };
  if (!toks.some(t => t.kind !== 'punct')) { f.kind = 'empty'; return f; }
  const whole = toks.filter(t => t.kind !== 'punct' || t.w === '?').map(t => t.w).join(' ').replace(/ \?$/, '').trim();
  if (toks.some(t => t.w === '?')) f.question = true;

  // short replies first
  const bare = whole.replace(/[!.]+$/, '').replace(/\b(please|thanks?|thank you)\b/g, '').trim();
  if (L.GREETINGS.has(whole) || L.GREETINGS.has(bare)) { f.kind = 'greeting'; f.trace.push('A greeting.'); return f; }
  if (L.THANKS.has(whole) || /^(thanks|thank you|thx|cheers)\b/.test(whole) && toks.length <= 5) { f.kind = 'thanks'; f.trace.push('A thank-you.'); return f; }
  if (L.YES.has(whole) || L.YES.has(bare)) { f.kind = 'yes'; f.trace.push('A yes.'); return f; }
  if (L.NO.has(whole) || L.NO.has(bare)) { f.kind = 'no'; f.trace.push('A no.'); return f; }

  // framing words at the start ("could you please", "I want you to")
  let i = 0;
  for (let guard = 0; guard < 6; guard++) {
    const p = phraseAt(toks, i, FRAMING, 5);
    if (!p) break;
    if (p.key === 'can you' || p.key === 'could you' || p.key === 'would you' || p.key === 'will you') {
      if (!isVerbAt(toks, i + p.len) && !(toks[i + p.len]?.w === 'please')) break;   // "can you see ..." still a command when a verb follows
    }
    i += p.len;
  }

  // questions: what / how many / where / how do I / is it / can I ...
  const q0 = toks[i]?.w, q1 = toks[i + 1]?.w;
  if (q0 && L.QUESTION_WORDS.has(q0) && !(['can', 'could', 'would', 'will'].includes(q0) && q1 === 'you' && isVerbAt(toks, i + 2))) {
    f.kind = 'question';
    if (q0 === 'how' && (q1 === 'many' || q1 === 'much')) f.qword = 'count';
    else if (q0 === 'how' && (['do', 'can', 'should', 'to', 'would', 'could'].includes(q1))) f.qword = 'howto';
    else if (q0 === 'how' && ['is', 'are', 'does'].includes(q1)) f.qword = 'how';
    else if (q0 === 'how') f.qword = 'how';
    else if (q0 === 'what' && (q1 === 'can' || q1 === 'do') && toks.some(t => t.w === 'you')) f.qword = /\b(do|can)\b.*\byou\b.*\b(do|know)\b/.test(whole) ? 'capabilities' : 'what';
    else if (['what', 'which', 'who', 'where', 'when', 'why'].includes(q0)) f.qword = q0;
    else f.qword = 'yesno';
    f.trace.push('A question (' + f.qword + ').');
    if (f.qword === 'howto') { i += 2; if (['i', 'we', 'you'].includes(toks[i]?.w)) i++; if (toks[i]?.w === 'to') i++; }
    else { i += f.qword === 'count' ? 2 : 1; }
    while (toks[i] && ['is', 'are', 'was', 'were', 'do', 'does', 'did', 'the', 'there', 'i', 'you', 'we', 'it', 'have', 'has', 'can', 'will', 'should'].includes(toks[i].w) && !isVerbAt(toks, i)) i++;
  }
  // "let x = 5", "x = 5", "remember that ..."
  const eq = toks.findIndex(t => t.w === '=');
  if (f.kind !== 'question' && eq > 0) {
    const nameToks = toks.slice(toks[0].w === 'let' || toks[0].w === 'set' ? 1 : 0, eq).filter(t => t.kind === 'word');
    if (nameToks.length && nameToks.length <= 3) {
      f.kind = 'assign'; f.name = nameToks.map(t => t.w).join('_');
      f.expr = toks.slice(eq + 1).map(t => t.t).join(' ');
      f.trace.push(`Store "${f.expr}" in the variable ${f.name}.`);
      return f;
    }
  }

  // negation before the verb
  while (toks[i] && ['do', 'not', 'never', 'dont'].includes(toks[i].w)) { if (toks[i].w !== 'do') f.negated = true; i++; }

  // the verb (or phrasal verb)
  const ph = phraseAt(toks, i, PHRASAL);
  if (ph && f.kind !== 'question') {
    f.act = ph.value; f.verb = ph.key; f.trace.push(`The act: “${ph.key}” → ${ph.value}.`);
    i += ph.len;
  } else if (toks[i] && toks[i].kind === 'word' && (L.VERBS[toks[i].lem] || L.VERBS[toks[i].w]) && (f.kind !== 'question' || f.qword === 'howto' || f.qword === 'can')) {
    const t = toks[i];
    f.act = L.VERBS[t.lem] || L.VERBS[t.w]; f.verb = t.lem;
    if (t.fixed) f.trace.push(`I read “${t.fixed}” as “${t.w}”.`);
    f.trace.push(`The act: “${t.t}” → ${f.act}.`);
    i++;
    // turn on / switch off split round the object: "turn the shadows off"
    if (['turn', 'switch', 'toggle'].includes(f.act) || f.verb === 'turn' || f.verb === 'switch') {
      const off = toks.slice(i).findIndex(x => x.w === 'off'), on = toks.slice(i).findIndex(x => x.w === 'on' && !RELATIONS.has(toks[i + toks.slice(i).indexOf(x) + 1]?.w));
      if (off >= 0) { f.act = 'disable'; f.onoff = false; toks[i + off].used = true; }
      else if (on >= 0 && (toks[i + on + 1] == null || toks[i + on + 1].kind === 'punct')) { f.act = 'enable'; f.onoff = true; toks[i + on].used = true; }
      else if (f.verb === 'turn') f.act = 'rotate';
    }
    if (f.verb === 'show' && toks[i]?.w === 'me') { f.act = 'show_me'; i++; }
  }

  // the rest: slots and noun phrases
  readSlots(toks, i, f, ctx);
  refineAct(f);
  if (!f.act && f.kind === 'command') {
    if (f.comparatives.length) { f.act = f.comparatives[0].act; f.trace.push(`No verb; “${f.comparatives[0].word}” asks to ${f.act}.`); }
    else if (f.time) { f.act = 'time'; f.trace.push('No verb; a time of day names the light.'); }
    else if (f.onoff != null) { f.act = f.onoff ? 'enable' : 'disable'; f.trace.push(`No verb; “${f.onoff ? 'on' : 'off'}” switches it.`); }
    else if (f.value || f.color) { f.act = 'set'; f.trace.push('No verb; a value to set.'); }
    else if (f.target || f.words.length) { f.act = 'find'; f.trace.push('No verb; I look for what it names.'); }
  }
  if (f.kind === 'command' && f.negated && f.act && !['disable', 'stop'].includes(f.act)) f.trace.push('Said with “not”: I will not do this, only note it.');
  return f;
}

function readSlots(toks, start, f, ctx) {
  let np = newNP(), npList = [], rel = null, afterWith = false, afterTo = false, afterBy = false, conj = false;
  const hasNP = () => np.words.length || np.pronoun || np.all || np.selected || np.count != null || np.everything || np.color || np.superlative;
  const flushNP = () => {
    if (hasNP()) {
      np.text = np.raw.join(' ');
      npList.push({ np, rel, withWord: afterWith, conj });
      conj = false;
    }
    np = newNP();
  };
  for (let i = start; i < toks.length; i++) {
    const t = toks[i];
    if (t.used) continue;
    if (t.kind === 'punct') { if (t.w === ',' && np.words.length) { flushNP(); conj = true; } continue; }
    if (t.kind === 'quote') { f.quote = t.v; if (!f.name) f.name = t.v; f.trace.push(`A name in quotes: “${t.v}”.`); continue; }
    if (t.kind === 'hex') { f.color = t.v; f.colorWord = t.t; f.trace.push(`The colour ${t.v}.`); continue; }
    if (t.kind === 'num') { i = readNumber(toks, i, f, { afterTo, afterBy, np }); afterTo = afterBy = false; continue; }
    if (t.kind !== 'word') continue;
    const w = t.w, lem = t.lem;

    // "called X" / "named X": the rest is the name
    if (NAMING.has(w) || (w === 'as' && ['rename', 'save', 'store'].includes(f.act))) {
      const rest = toks.slice(i + 1).filter(x => x.kind === 'word' || x.kind === 'num' || x.kind === 'quote').map(x => x.kind === 'quote' ? x.v : x.t);
      if (rest.length) { f.name = rest.join(' '); f.trace.push(`The name: “${f.name}”.`); break; }
    }
    // "look like" / "as if"
    if ((w === 'look' || w === 'looks' || w === 'feel') && LOOK_LIKE.has(toks[i + 1]?.w)) { f.lookLike = true; i++; continue; }
    if (w === 'like' && f.act === 'make') { f.lookLike = true; continue; }

    // times of day ("golden hour", "blue hour", "noon")
    const tm = phraseAt(toks, i, TIMES, 3);
    if (tm && !(tm.key === 'day' && toks[i - 1]?.w === 'a') && !(tm.key === 'dark' && f.comparatives.length)) {
      if (!(tm.key === 'golden' && COLORS.has(toks[i + 1]?.w)) && !(tm.key === 'light' )) {
        f.time = { ...tm.value, word: tm.key }; f.trace.push(`The time of day: ${tm.key} (${tm.value.preset}).`); i += tm.len - 1;
        if (toks[i + 1]?.w === 'time') i++;
        continue;
      }
    }
    // colour temperatures ("3000 k" is read with the number; here "warm white", "candlelight")
    const kv = phraseAt(toks, i, KELVIN, 3);
    if (kv && kv.len > 1) { f.kelvin = kv.value; f.trace.push(`A light colour of about ${kv.value} K (${kv.key}).`); i += kv.len - 1; continue; }

    // amounts ("a bit", "much", "slightly")
    const am = phraseAt(toks, i, AMOUNTS, 3);
    if (am && !(am.key === 'little' && toks[i + 1] && !COMPARATIVE_PHRASES.has(toks[i + 1].w) && f.act !== 'scale')) {
      f.amount = Math.max(f.amount || 0, am.value); f.trace.push(`How much: “${am.key}” ≈ ${Math.round(am.value * 100)} %.`); i += am.len - 1; continue;
    }
    // comparatives ("bigger", "more saturated", "warmer")
    const cp = phraseAt(toks, i, COMPARATIVE_PHRASES, 2);
    if (cp && !(cp.key === 'lower' && (i === start)) && !(cp.key === 'more' && toks[i + 1] && CONCEPT_PHRASES.has(toks[i + 1].w))) {
      if (!(['closer', 'nearer', 'further', 'farther', 'higher', 'lower'].includes(cp.key) && ['move', 'place', 'raise', 'lower'].includes(f.act))) {
        f.comparatives.push({ ...cp.value, word: cp.key }); f.trace.push(`“${cp.key}”: ${cp.value.act}${cp.value.concept ? ' ' + cp.value.concept : ''} ${cp.value.dir > 0 ? 'up' : 'down'}.`);
        i += cp.len - 1;
        if (toks[i + 1]?.w === 'than') { while (toks[i + 1] && toks[i + 1].kind !== 'punct') i++; }
        continue;
      }
    }
    if ((w === 'more' || w === 'less' || w === 'fewer') && toks[i + 1]) {
      const c = CONCEPT_PHRASES.get(toks[i + 1].w) || CONCEPT_PHRASES.get(toks[i + 1].lem);
      if (c) { f.comparatives.push({ act: 'adjust', dir: w === 'more' ? 1 : -1, concept: c, word: w + ' ' + toks[i + 1].w }); f.concepts.push(c); f.trace.push(`“${w} ${toks[i + 1].w}”: ${c} ${w === 'more' ? 'up' : 'down'}.`); i++; continue; }
    }
    // factors ("twice", "half", "double")
    if (L.FACTORS[w] != null) {
      const v = L.FACTORS[w];
      if (w === 'half' && toks[i + 1]?.w === 'a' && L.UNITS[toks[i + 2]?.w]) { f.value = { num: 0.5 * L.UNITS[toks[i + 2].w][1], unit: L.UNITS[toks[i + 2].w][0], raw: 'half a ' + toks[i + 2].w }; f.values.push(f.value); i += 2; continue; }
      if (w === 'third' && toks[i - 1]?.kind === 'num') { continue; }
      f.factor = v; f.trace.push(`A factor: ×${+v.toFixed(3)} (“${w}”).`);
      if (toks[i + 1]?.w === 'as') { i++; while (toks[i + 1] && ['big', 'large', 'small', 'tall', 'wide', 'long', 'high', 'bright', 'strong', 'much', 'many', 'as'].includes(toks[i + 1].w)) i++; }
      if (toks[i + 1]?.w === 'the' && ['size', 'height', 'width', 'scale', 'length'].includes(toks[i + 2]?.w)) i += 2;
      continue;
    }
    // ordinals ("the second chair", "the last one")
    if (L.ORDINALS[w] != null && !(w === 'second' && toks[i - 1]?.kind === 'num')) { np.ordinal = L.ORDINALS[w]; np.raw.push(t.t); continue; }
    // superlatives
    if (L.SUPERLATIVES[w]) { const [key, order] = L.SUPERLATIVES[w]; np.superlative = { key, order, word: w }; np.raw.push(t.t); f.superlative = np.superlative; continue; }
    // spin
    if (L.SPIN[w] != null) { f.spin = L.SPIN[w]; f.trace.push(`The turn: ${w}.`); continue; }
    // direction words; "to the left of X" is a relation, "left" alone a direction
    const relp = phraseAt(toks, i, RELATIONS, 5);
    if (relp && relp.len > 1 || relp && ['next', 'beside', 'onto', 'on', 'under', 'underneath', 'beneath', 'behind', 'near', 'between', 'inside', 'into', 'atop', 'against', 'opposite', 'facing', 'around', 'among', 'alongside', 'above', 'below', 'over'].includes(relp.key)) {
      const nextT = toks[i + relp.len];
      const nextIsThing = nextT && (nextT.kind === 'word' && !L.STOP.has(nextT.w) || ['the', 'a', 'an', 'this', 'that', 'it', 'them', 'my', 'each', 'all'].includes(nextT.w));
      // "move it up/above" without a thing after: a direction
      let look = i + relp.len; while (toks[look] && ['the', 'a'].includes(toks[look].w)) look++;
      const axisNext = toks[look] && L.AXES[toks[look].w] && (toks[look + 1]?.w === 'axis' || toks[look].w.length === 1);
      if (nextIsThing && !axisNext && !(relp.key === 'on' && ['enable', 'turn', 'switch'].includes(f.act)) && !(relp.key === 'over' && f.act === 'rotate')) {
        flushNP(); rel = relp.value; f.trace.push(`The place: ${relp.key} …`); i += relp.len - 1; afterWith = false; continue;
      }
      if (axisNext) { i = look - 1; continue; }
    }
    if (L.DIRECTIONS[w] && !(w === 'back' && f.act === 'restore') && !(['top', 'bottom'].includes(w) && toks[i + 1]?.w === 'of') && !(['up', 'down'].includes(w) && f.verb && PHRASAL.has(f.verb + ' ' + w))) {
      if (!(w === 'right' && ['all', 'alright'].includes(toks[i - 1]?.w))) {
        f.dir = { ...L.DIRECTIONS[w], word: w }; f.trace.push(`The direction: ${w}.`); continue;
      }
    }
    // axes ("on the x axis", "along z", "vertically")
    if (L.AXES[w] && (w.length > 1 || toks[i + 1]?.w === 'axis' || ['on', 'along', 'around', 'about', 'in', 'the'].includes(toks[i - 1]?.w))) {
      if (!['height', 'width', 'depth', 'length', 'tall', 'wide', 'deep', 'long'].includes(w) || f.values.length || f.act === 'scale' || f.comparatives.length) {
        f.axis = L.AXES[w]; f.trace.push(`The axis: ${f.axis}.`); if (toks[i + 1]?.w === 'axis') i++;
        if (['height', 'width', 'depth', 'length', 'tall', 'wide', 'deep', 'long'].includes(w)) f.dimension = w;
        continue;
      }
    }
    if (w === 'axis') continue;
    // on / off
    if ((L.ON_WORDS.has(w) || L.OFF_WORDS.has(w)) && ['on', 'off', 'enabled', 'disabled', 'true', 'false', 'yes', 'no', 'visible', 'hidden', 'none'].includes(w) && !(w === 'no' && toks[i + 1]?.kind === 'word' && !L.STOP.has(toks[i + 1].w) && f.act)) {
      if (w === 'no' && toks[i + 1]) { f.onoff = false; f.trace.push('“no …”: off.'); continue; }
      f.onoff = L.ON_WORDS.has(w); f.trace.push(`Switch: ${f.onoff ? 'on' : 'off'}.`); continue;
    }
    if (w === 'without' && toks[i + 1]) { f.onoff = false; f.trace.push('“without …”: off.'); continue; }
    // colours (with a modifier: "dark red", "pale blue")
    const cm = L.COLOR_MODS[w] && COLORS.has(toks[i + 1]?.w) ? w : null;
    const cl = phraseAt(toks, cm ? i + 1 : i, COLORS, 3);
    if (cl && !(cl.key === 'golden' && toks[i + 1]?.w === 'hour') && !['light', 'concrete', 'brick', 'glass', 'steel', 'oak', 'walnut', 'sky', 'forest', 'ocean', 'wine', 'moss', 'iron', 'chrome', 'marble', 'plaster', 'bone', 'ash', 'cherry', 'sand', 'clay', 'slate', 'pine', 'cedar', 'neon', 'candle', 'daylight', 'moonlight', 'midnight', 'rust', 'copper', 'gold'].includes(cl.key) || cl && (cm || f.act === 'paint' || toks[i - 1]?.w === 'to' && ['paint', 'change', 'make', 'set', 'color', 'colour'].some(x => f.verb === x || f.words.includes(x)) || toks[i + 1]?.w === 'color' || toks[i + 1]?.w === 'colour')) {
      let hex = cl.value;
      if (cm) hex = shade(hex, L.COLOR_MODS[cm]);
      const word = (cm ? cm + ' ' : '') + cl.key;
      // a colour inside the noun phrase filters it ("the red chairs"), after the verb's object it is the value
      if ((np.words.length === 0 && (np.det || np.all)) && !['paint', 'change', 'set'].includes(f.act) && f.verb !== 'make') { np.color = hex; np.colorWord = word; np.raw.push(word); }
      else { f.color = hex; f.colorWord = word; f.trace.push(`The colour: ${word} (${hex}).`); }
      i += cl.len - 1 + (cm ? 1 : 0);
      if (['color', 'colour'].includes(toks[i + 1]?.w)) i++;
      continue;
    }
    // "to" before a value is absolute, "by" relative
    if (w === 'to') {
      afterTo = true;
      if (['set', 'change', 'switch', 'make', 'turn', 'adjust'].includes(f.act) && toks[i + 1]?.kind === 'word') {
        const rest = [];
        let k = i + 1;
        while (toks[k] && toks[k].kind === 'word' && !['and', 'then', 'with', 'for', 'on', 'in'].includes(toks[k].w)) { if (!['the', 'a', 'an'].includes(toks[k].w)) rest.push(toks[k]); k++; }
        const isValue = rest.length && rest.length <= 4 && !rest.some(x => TIMES.has(x.w) || COLORS.has(x.w) || L.DIRECTIONS[x.w]);
        if (isValue) { f.toWords = rest.map(x => x.lem); f.toText = rest.map(x => x.t).join(' '); f.trace.push(`The value to set: “${f.toText}”.`); i = k - 1; continue; }
      }
      continue;
    }
    if (w === 'by') { afterBy = true; continue; }
    if (w === 'with' || w === 'using' || w === 'for' && f.act === 'replace') { flushNP(); afterWith = true; rel = 'with'; continue; }
    if (w === 'of' && np.words.length && ATTRIBUTES.has(np.words[np.words.length - 1])) {
      f.attribute = np.words.pop(); np.raw.pop(); f.trace.push(`The property: ${f.attribute}.`); continue;
    }
    // counted things: "3 copies" handled with the number; here "a copy"
    if ((w === 'copy' || w === 'duplicate' || w === 'clone') && ['a', 'another', 'one'].includes(toks[i - 1]?.w)) { f.count = 1; continue; }

    // noun-phrase words
    if (['the', 'a', 'an', 'this', 'that', 'these', 'those', 'my', 'our', 'your', 'some', 'another'].includes(w)) {
      if (np.words.length && !afterWith) flushNP();
      np.det = w; np.raw.push(t.t);
      if (['this', 'that'].includes(w) && (!toks[i + 1] || toks[i + 1].kind === 'punct' || ['one', 'thing', 'object'].includes(toks[i + 1].w) || L.STOP.has(toks[i + 1].w) && !['the', 'a'].includes(toks[i + 1].w))) { np.pronoun = 'one'; }
      if (['these', 'those'].includes(w) && (!toks[i + 1] || toks[i + 1].kind === 'punct' || L.STOP.has(toks[i + 1].w))) { np.pronoun = 'many'; }
      continue;
    }
    const pr = phraseAt(toks, i, L.PRONOUNS, 2);
    if (pr && !np.words.length && !(pr.key === 'that' && toks[i + 1]?.kind === 'word' && !L.STOP.has(toks[i + 1].w))) {
      np.pronoun = pr.value; np.raw.push(pr.key); i += pr.len - 1; continue;
    }
    if (L.ALL_WORDS.has(w)) { np.all = true; np.raw.push(t.t); if (w === 'everything' || w === 'everyone') np.everything = true; continue; }
    if (L.SELECTED_WORDS.has(w)) { np.selected = true; np.raw.push(t.t); continue; }
    if (w in L.VISIBLE_WORDS && (np.det || np.all || !np.words.length)) { np.visible = L.VISIBLE_WORDS[w]; np.raw.push(t.t); continue; }
    if (w === 'scene' && (np.all || np.det)) { np.scene = true; }
    // “the house and the garage”: a list of things (a new verb after “and” is a new clause already)
    if ((w === 'and' || w === 'or') && hasNP() && !L.DIRECTIONS[toks[i + 1]?.w]) { flushNP(); conj = true; continue; }
    if (w === 'me' || w === 'you' || w === 'i' || w === 'please' || w === 'there' || w === 'is' || w === 'are' || w === 'be' || w === 'and' || w === 'or' || w === 'it' && np.words.length) continue;
    if (w === 'and' || w === 'or') continue;
    // a later verb inside the clause ("make it look ...", "help me find") is kept as a word
    if (L.STOP.has(w) && !['up', 'down', 'one', 'ones'].includes(w)) continue;
    // concepts
    const cc = phraseAt(toks, i, CONCEPT_PHRASES, 3);
    if (cc) { if (!f.concepts.includes(cc.value)) f.concepts.push(cc.value); }
    if (w === 'ones' || w === 'one') { if (!np.words.length && !np.pronoun) np.pronoun = 'one'; continue; }
    np.words.push(lem); np.raw.push(t.t);
    if (!np.head || !ATTRIBUTES.has(lem)) np.head = lem;
    f.words.push(lem);
  }
  flushNP();
  // a thing after “and” / a comma joins the one before it (it keeps that one's place in the sentence)
  for (let k = npList.length - 1; k > 0; k--) {
    const it = npList[k];
    if (!it.conj) continue;
    const prev = npList[k - 1].np;
    prev.also = [...(prev.also || []), it.np, ...(it.np.also || [])]; it.np.also = null;
    prev.text = prev.text + ' and ' + it.np.text;
    npList.splice(k, 1);
  }
  // the first noun phrase is the target, a later one (after with/next to/on ...) the second thing
  const first = npList.find(x => !x.rel && !x.withWord) || npList.find(x => !x.withWord && x.rel === 'inside' && !['move', 'place'].includes(f.act)) || null;
  const second = npList.find(x => x !== first && (x.rel || x.withWord)) || npList.find(x => x !== first) || null;
  if (first) { f.target = first.np; f.trace.push(`What it acts on: ${describeNP(first.np)}.`); }
  if (second) {
    if (second.rel === 'inside' && !['move', 'place'].includes(f.act) && f.target) { f.target.within = second.np; f.trace.push(`Only those in: ${describeNP(second.np)}.`); }
    else { f.object2 = second.np; f.relation = second.rel || f.relation || (second.withWord ? 'with' : null); f.trace.push(`The second thing (${f.relation || 'with'}): ${describeNP(second.np)}.`); }
  }
  if (!f.value && f.values.length) f.value = f.values[0];
}

function readNumber(toks, i, f, { afterTo, afterBy, np }) {
  const t = toks[i];
  let v = t.v, j = i + 1, unit = null, kind = null, raw = t.t;
  // coordinates: 3 numbers in a row ("to 1, 0, 2", "(1 2 3)")
  const nums = [v]; let k = i + 1;
  while (nums.length < 3 && toks[k] && (toks[k].w === ',' || toks[k].w === ')' || toks[k].w === '(')) k++;
  while (toks[k] && toks[k].kind === 'num' && nums.length < 3) { nums.push(toks[k].v); k++; while (toks[k] && toks[k].w === ',') k++; }
  if (nums.length === 3 && toks.slice(i, k).every(x => x.kind === 'num' || x.kind === 'punct')) {
    f.coords = nums; f.mode = afterBy ? 'by' : 'to'; f.trace.push(`A position: (${nums.join(', ')}).`); return k - 1;
  }
  // unit right after (glued or a word)
  const u = toks[j];
  if (u && (u.kind === 'word' || u.kind === 'sym') && L.UNITS[u.w]) {
    if (!(u.w === 'in' && !u.glued) && !(u.w === 'm' && toks[j + 1]?.w === 'of') && !(u.w === 's' && !u.glued)) {
      [kind] = L.UNITS[u.w]; const fac = L.UNITS[u.w][1];
      if (u.w === 'pm' && v < 12) v += 12;
      if (kind === 'times' && ['duplicate', 'repeat', 'instance', 'copy'].includes(f.act)) { f.count = v; f.trace.push(`How many: ${v}.`); return j; }
      if (kind === 'times') { /* a factor, below */ }
      else v = v * fac;
      unit = u.w; raw += ' ' + u.t; j++;
    }
  }
  if (!unit && toks[i - 1] && (toks[i - 1].w === 'x' || toks[i - 1].w === '×')) kind = 'times';
  if (!unit && toks[i - 1]?.w === '#' ) kind = 'index';
  const next = toks[j];
  // counted things: "3 copies", "4 times" (with duplicate/repeat), "2 chairs"
  if (next && next.kind === 'word' && COUNT_NOUNS.has(next.w) && !unit) {
    if (next.w === 'times' && !['duplicate', 'repeat', 'instance', 'copy'].includes(f.act)) { f.factor = v; f.trace.push(`A factor: ×${v}.`); return j; }
    if (next.w === 'more' && ['duplicate', 'instance'].includes(f.act)) { f.count = v; return j; }
    f.count = v; f.countNoun = next.w; f.trace.push(`How many: ${v}.`); return j;
  }
  if (kind === 'times') { f.factor = v; f.trace.push(`A factor: ×${v}.`); return j - 1; }
  if (kind === 'percent') {
    // "20% bigger" / "by 20%" -> relative; "to 20%" -> absolute
    const val = { num: v, unit: '%', kind: 'percent', raw, mode: afterTo ? 'to' : 'by' };
    f.values.push(val); f.mode = f.mode || val.mode; f.trace.push(`A percentage: ${v} % (${val.mode}).`); return j - 1;
  }
  if (kind === 'kelvin' && v >= 1000) { f.kelvin = v; f.trace.push(`A light colour of ${v} K.`); return j - 1; }
  if (kind === 'hour' || (unit && /^(am|pm|o'clock|oclock)$/.test(unit))) { f.hour = v; f.trace.push(`The hour: ${v}:00.`); return j - 1; }
  // a bare count before a noun: "delete 2 chairs", "select the first 3"
  if (!unit && next && next.kind === 'word' && !L.STOP.has(next.w) && !L.UNITS[next.w] && !L.DIRECTIONS[next.w] && Number.isInteger(v) && v > 0 && v < 1000 && !afterTo && !afterBy) {
    np.count = v; np.raw.push(String(v)); f.trace.push(`How many of them: ${v}.`); return i;
  }
  const val = { num: v, unit: unit ? L.UNITS[unit][0] : null, kind, raw, mode: afterTo ? 'to' : afterBy ? 'by' : null };
  f.values.push(val);
  if (val.mode) f.mode = f.mode || val.mode;
  f.trace.push(`A value: ${raw}${val.unit ? ' (' + val.unit + (val.unit === 'length' ? ' → ' + +v.toFixed(4) + ' m' : '') + ')' : ''}${val.mode ? ', ' + (val.mode === 'to' ? 'set to' : 'changed by') : ''}.`);
  return j - 1;
}

// the act made exact from the words around it ("make it red" -> paint, "make 3 copies" -> duplicate)
function refineAct(f) {
  const a = f.act;
  if (a === 'make' || a === 'change' || a === 'set' || a === 'apply' || a === 'turn' || a === 'switch') {
    if (f.time && (a !== 'set' || !f.target || f.concepts.includes('time') || f.concepts.includes('light') || f.concepts.includes('sun') || f.lookLike)) { f.act = 'time'; f.trace.push('… so it changes the time of day.'); return; }
    if (a === 'make' && f.count && (f.words.some(w => ['copy', 'duplicate', 'clone', 'instance'].includes(w)) || /^(cop|dup|clon|inst)/.test(f.countNoun || ''))) { f.act = /^inst/.test(f.countNoun || '') ? 'instance' : 'duplicate'; return; }
    if (a === 'make' && f.factor && f.target) { f.act = 'scale'; f.trace.push('… a factor, so it scales.'); return; }
    if (a === 'make' && f.comparatives.length) { f.act = f.comparatives[0].act; f.trace.push(`… “make … ${f.comparatives[0].word}” → ${f.act}.`); return; }
    if (f.color && (a !== 'set' || f.attribute === 'color' || f.attribute === 'colour' || !f.concepts.length || f.target)) { f.act = 'paint'; f.trace.push('… a colour, so it paints.'); return; }
    if (a === 'turn' && (f.values.some(v => v.unit === 'angle') || f.spin || f.dir)) { f.act = 'rotate'; return; }
    if (a === 'make' && f.lookLike) { f.act = 'look'; return; }
    if ((a === 'turn' || a === 'switch') && f.onoff != null) { f.act = f.onoff ? 'enable' : 'disable'; return; }
    if (a === 'make' && f.attribute) { f.act = 'set'; return; }
    if (a === 'make' && !f.target && f.words.length) { f.act = 'create'; return; }
    if (a === 'set' && f.values.length === 0 && f.onoff != null) { f.act = f.onoff ? 'enable' : 'disable'; return; }
  }
  if (a === 'add') {
    if (f.time) { f.act = 'time'; return; }
    if (f.concepts.some(c => ['sun', 'light', 'shadow', 'fog', 'bloom', 'weather', 'dof', 'vignette', 'grain'].includes(c)) && !f.count) { f.act = 'enable'; f.trace.push('… “add” a light or an effect: switch it on.'); return; }
    if (f.values.some(v => v.mode !== 'to')) { f.act = 'increase'; return; }
    if (f.object2 && f.relation === 'inside' && /group/.test(f.object2.text)) { f.act = 'group'; return; }
  }
  if (a === 'light' || a === 'relight') { if (f.time) f.act = 'time'; else f.act = 'enable'; if (!f.concepts.includes('light')) f.concepts.push('light'); return; }
  if (a === 'grow' || a === 'double' || a === 'halve' || a === 'shrink') {
    if (a === 'double') f.factor = f.factor || 2;
    if (a === 'halve') f.factor = f.factor || 0.5;
    if (a === 'shrink' && !f.factor) f.comparatives.push({ act: 'scale', dir: -1, word: 'smaller' });
    if (a === 'grow' && !f.factor) f.comparatives.push({ act: 'scale', dir: 1, word: 'bigger' });
    if (!f.concepts.length || f.target) f.act = 'scale';
    else f.act = a === 'shrink' || a === 'halve' ? 'decrease' : 'increase';
    return;
  }
  if (a === 'raise' && !f.concepts.length) { f.act = 'move'; f.dir = f.dir || { ...L.DIRECTIONS.up, word: 'up' }; return; }
  if (a === 'lower' && !f.concepts.length) { f.act = 'move'; f.dir = f.dir || { ...L.DIRECTIONS.down, word: 'down' }; return; }
  if (a === 'raise') { f.act = 'increase'; return; }
  if (a === 'lower') { f.act = 'decrease'; return; }
  if (a === 'turnaround') { f.act = 'rotate'; f.values.push({ num: 180, unit: 'angle', raw: 'around', mode: 'by' }); f.value = f.values[0]; return; }
  if (a === 'take' && f.words.some(w => ['screenshot', 'picture', 'photo', 'shot', 'snapshot', 'render', 'image', 'capture'].includes(w))) { f.act = 'capture'; return; }
  if (a === 'place' && !f.object2 && !f.coords && f.dir) { f.act = 'move'; return; }
  if (a === 'brighten' || a === 'darken' || a === 'warm' || a === 'cool' || a === 'soften' || a === 'sharpen' || a === 'blur') {
    const map = { brighten: ['brightness', 1], darken: ['brightness', -1], warm: ['warmth', 1], cool: ['warmth', -1], soften: ['sharpness', -1], sharpen: ['sharpness', 1], blur: ['sharpness', -1] };
    const [concept, dir] = map[a];
    f.comparatives.push({ act: 'adjust', dir, concept, word: a }); f.act = 'adjust'; return;
  }
  if (a === 'show' && f.target && !f.target.words.length && !f.target.pronoun && !f.target.all) { f.act = 'show_me'; }
  if (a === 'cleanup') { f.act = 'cleanup'; }
}

function newNP() { return { words: [], raw: [], det: null, all: false, everything: false, selected: false, pronoun: null, count: null, ordinal: null, superlative: null, visible: null, color: null, head: null, scene: false }; }

export function describeNP(np) {
  if (!np) return 'nothing';
  const parts = [];
  if (np.everything) parts.push('everything');
  else if (np.all) parts.push('all');
  if (np.count != null) parts.push(np.count);
  if (np.ordinal != null) parts.push(np.ordinal === -1 ? 'the last' : '#' + np.ordinal);
  if (np.superlative) parts.push(np.superlative.word);
  if (np.selected) parts.push('selected');
  if (np.visible === true) parts.push('visible'); else if (np.visible === false) parts.push('hidden');
  if (np.colorWord) parts.push(np.colorWord);
  if (np.words.length) parts.push(np.words.join(' '));
  if (np.pronoun) parts.push('“' + np.raw.join(' ') + '” (what we just talked about)');
  if (np.within) parts.push('in ' + describeNP(np.within));
  const one = parts.join(' ') || 'it';
  return np.also?.length ? [one, ...np.also.map(describeNP)].join(' and ') : one || np.text;
}

// a colour lighter/darker/less saturated
function shade(hex, [dl, ds]) {
  let [h, s, l] = rgbToHsl(hex);
  l = Math.min(1, Math.max(0, l + dl)); s = Math.min(1, Math.max(0, s + ds));
  return hslToHex(h, s, l);
}
export function rgbToHsl(hex) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
  return [h, s, l];
}
export function hslToHex(h, s, l) {
  const f = n => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(c * 255).toString(16).padStart(2, '0'); };
  return '#' + f(0) + f(8) + f(4);
}
