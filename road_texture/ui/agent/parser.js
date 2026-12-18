// Brain · understanding. Reads tokens into frames: one frame per clause ("scale the chairs by 20% and
// then hide the lamps" -> two frames), each saying the act, what it acts on (noun phrases with their
// determiners, numbers, superlatives, colours, pronouns), the values (numbers with units, absolute "to"
// or relative "by", factors, adverbs of amount), directions, axes, colours, colour temperatures, times of
// day, on/off, names, the spatial relation to a second thing, the concepts it names, and a trace of how
// each part was read (shown in the chat under "How I understood it").

import * as L from './lexicon.js';
import { tokenize, lemma, phraseAt } from './language.js';
import { PARAM_WORDS, RENDER_NOUNS, NODE_NOUNS, LOOK_NOUNS, COMPLEMENT_ADJ, redoOf, npWords, looksNamed } from './domain.js';
import { splitCondition } from './conditions.js';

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

// simple English said the way many people say it, put the way the rules read it: “more big” → “bigger”,
// “more stronger” → “stronger”, “enhance node change to airy” → “change the enhance node to airy”,
// “i don't like it, make it cinematic” → “make it cinematic”
const MORE_ADJ = { big: 'bigger', small: 'smaller', high: 'higher', tall: 'taller', large: 'larger', wide: 'wider', long: 'longer', low: 'lower', short: 'shorter', bright: 'brighter', dark: 'darker', warm: 'warmer', cold: 'colder', cool: 'cooler', strong: 'stronger', weak: 'weaker', soft: 'softer', sharp: 'sharper', close: 'closer', near: 'nearer', far: 'further', fast: 'faster', slow: 'slower', thick: 'thicker', thin: 'thinner', heavy: 'heavier', dim: 'dimmer', light: 'lighter', deep: 'deeper', rich: 'richer', glossy: 'glossier', shiny: 'shinier', rough: 'rougher', smooth: 'smoother', clear: 'clearer', crisp: 'crisper' };
const LESS_ADJ = { big: 'smaller', high: 'lower', tall: 'shorter', large: 'smaller', wide: 'narrower', long: 'shorter', bright: 'darker', dark: 'brighter', warm: 'cooler', strong: 'weaker' };
const ER_WORDS = new Set(Object.values(MORE_ADJ).concat(['narrower', 'better', 'worse', 'nicer', 'prettier']));
export function plainEnglish(text) {
  let t = String(text || ''), notes = [];
  const sub = (rx, fn) => { t = t.replace(rx, (...m) => { const to = typeof fn === 'function' ? fn(...m) : fn; if (to !== m[0]) notes.push({ from: m[0].trim(), to: String(to).trim() || '(left out)' }); return to; }); };
  // a feeling before the request (“i don't like it, make it …”, “hmm ok,”) says nothing to do
  sub(/^\s*(?:(?:hmm+|ok(?:ay)?|well|oh|so|ah)[,.!]?\s+)*(?:i\s+(?:do\s+not|don'?t|dont)\s+(?:like|love|want)\s+(?:it|this|that|the\s+\w+)|(?:it|this|that)\s+(?:is|looks)\s+(?:not\s+good|bad|ugly|wrong|not\s+right))\s*[,.!;:-]*\s*(?:so\s+|but\s+|please\s+)?(?=\w)/i, '');
  // “more stronger” → “stronger” (said twice)
  sub(/\b(more|much more)\s+([a-z]+er)\b/gi, (m, a, w) => ER_WORDS.has(w.toLowerCase()) ? w : m);
  // “more big” → “bigger”, “less big” → “smaller” (not “more light” about a scene: “add more light”)
  sub(/\b(more|less)\s+([a-z]+)\b/gi, (m, a, w, off, all) => {
    const lw = w.toLowerCase(), more = a.toLowerCase() === 'more';
    if (lw === 'light' && !/\b(it|them|this|that|picture|render|image|screenshot)\s*$/i.test(all.slice(0, off))) return m;
    const to = more ? MORE_ADJ[lw] : LESS_ADJ[lw];
    // (not before a noun: “more light bulbs”, “more big trees” stay)
    return to && !/^\s+(?:trees?|bulbs?|lamps?|buildings?|houses?|copies|objects?)\b/i.test(all.slice(off + m.length)) ? to : m;
  });
  // “enhance node change to airy”, “look node set to golden”: the node named first, then the verb
  sub(/^\s*(?:the\s+)?([a-z]+(?:\s+[a-z]+)?)\s+(node|nodes)\s+(change|set|make|switch|turn)\s+(?:it\s+|its\s+\w+\s+)?(to|into)\s+/i, (m, n, nd, v, to) => `${v} the ${n} ${nd} ${to} `);
  // a clock time “14:30”, “7:45 pm” → hours (“14.5 h”) when it is said as a time (not a ratio “1:10”)
  sub(/(^|\b(?:time|at|to|around|about|until|till|by|it'?s|clock)\s+)([01]?\d|2[0-3]):([0-5]\d)\s*(am|pm|a\.m\.|p\.m\.)?(?![\d:])/gi, (m, lead, hh, mm, ap, off, all) => {
    const timeSaid = /\b(time|hour|clock|sun|sunlight|light|lighting|morning|afternoon|evening|night|day)\b/i.test(all) || ap || /^(?:\s*(?:at|time)\s+)?$/i.test(all.slice(0, off) + lead) || !lead.trim();
    if (!timeSaid) return m;
    let h = +hh + (+mm) / 60;
    if (ap && /^p/i.test(ap) && +hh < 12) h += 12;
    if (ap && /^a/i.test(ap) && +hh === 12) h -= 12;
    return `${lead}${+h.toFixed(3)} h`;
  });
  // clock words: "half past five", "quarter to seven", "ten past six", "twenty to nine" -> hours
  {
    const CW_NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, 'twenty five': 25, 'twenty-five': 25, thirty: 30, noon: 12, midnight: 0 };
    const parseNum = w => /^\d+$/.test(w) ? +w : CW_NUM[w.toLowerCase()];
    const minRx = '((?:half|quarter|five|ten|fifteen|twenty(?:[-\\s]five)?|[1-5]?\\d)(?:\\s+minutes?)?)';
    const hrRx = '(midnight|noon|twelve|eleven|ten|nine|eight|seven|six|five|four|three|two|one|1[0-2]|0?[1-9]|2[0-3])';
    const clockRx = new RegExp(`\\b${minRx}\\s+(past|to)\\s+${hrRx}(?![.,]\\d)(?:\\s*(am|pm|a\\.m\\.|p\\.m\\.))?(?:\\s+(?:in\\s+the\\s+)?(morning|afternoon|evening|night))?\\b`, 'gi');
    sub(clockRx, (m, minS, dir, hrS, ap, tod, off, all) => {
      const mc = minS.replace(/\s+minutes?$/i, '').trim().toLowerCase();
      const mins = mc === 'half' ? 30 : mc === 'quarter' ? 15 : parseNum(mc);
      let hr = parseNum(hrS);
      if (mins == null || mins < 0 || mins > 59 || hr == null || hr > 23) return m;
      const explicitWord = /^(half|quarter)$/i.test(mc) || /\bminutes?\b/i.test(minS);
      if (dir.toLowerCase() === 'to' && !explicitWord) {
        if (/\bfrom\s*$/i.test(all.slice(0, off))) return m;
        const looksTime = /\b(time|hour|clock|sun|sunlight|light|lighting|at|around|about|until|till|by|be|set|morning|afternoon|evening|night|day)\b/i.test(all) || ap || tod || !/^\d+$/.test(hrS);
        if (!looksTime) return m;
        // (“set the dash 2 to 9”: two plain numbers are a value, not “2 minutes to 9”, unless the clock is named)
        if (/^\d+$/.test(mc) && /^\d+$/.test(hrS) && !ap && !tod && !/\b(time|hour|clock|sun|sunlight|o'?clock)\b/i.test(all)) return m;
      }
      const hasAp = ap || tod;
      const wantPm = ap ? /^p/i.test(ap) : tod && /^(afternoon|evening|night)$/i.test(tod);
      const wantAm = ap ? /^a/i.test(ap) : tod && /^morning$/i.test(tod);
      if (hr >= 1 && hr <= 12) {
        if (hasAp) { if (wantPm && hr < 12) hr += 12; else if (wantAm && hr === 12) hr = 0; }
        else if (!/^(noon|midnight)$/i.test(hrS) && hr <= 6) hr += 12;
      }
      if (/^midnight$/i.test(hrS) && dir.toLowerCase() === 'to') hr = 24;
      const h = ((hr + (dir.toLowerCase() === 'to' ? -mins : mins) / 60) % 24 + 24) % 24;
      return `${+h.toFixed(3)} h`;
    });
  }
  // polite "go ahead and ...", "tell me, is it night?", "can you tell me how tall...", "can you tell me hide the bench" -> strip leading framing
  sub(/^\s*(?:(?:please|(?:can|could|would)\s+you)\s+(?:please\s+)?)?go\s+ahead\s+(?:and\s+)?/i, () => '');
  sub(/^\s*(?:(?:please|can\s+you|could\s+you|would\s+you)\s+)*tell\s+me\s*,?\s+(?=(?:is|are|was|were|do|does|did|has|have|what|which|who|where|why|how|distance)\b)/i, () => '');
  sub(/^\s*(?:can|could|would)\s+you\s+(?:please\s+)?tell\s+me\s*,?\s+(?=(?:select|hide|show|frame|open|close|save|paint|make|set|turn|switch|move|rotate|scale|delete|drop|place)\b)/i, () => '');
  // “i want a render of the view”, “i'd like a screenshot”: give me one
  sub(/^\s*(?:i\s+(?:want|need|would\s+like)|i'?d\s+like|can\s+i\s+(?:get|have)|could\s+i\s+(?:get|have)|may\s+i\s+have)\s+(a|an|another|one|some)\s+(?=(?:new\s+|fresh\s+|quick\s+)?(?:render|screenshot|picture|photo|image|snapshot|shot)\b)/i, (m, det) => `give me ${det} `);
  // “show only the tower”, “show me only the trees”, “only show the house” → “isolate …” (the others hidden)
  sub(/(^|[.;!?]\s*|\b(?:then|and|also|please)\s+)(?:show|display|keep|leave)\s+(?:me\s+)?only\s+(?!(?:the\s+)?(?:selected|selection)\b)(?=[a-z])/gi, (m, lead) => `${lead}isolate `);
  sub(/(^|[.;!?]\s*|\b(?:then|and|also|please)\s+)only\s+show\s+(?:me\s+)?(?!(?:the\s+)?(?:selected|selection)\b)(?=[a-z])/gi, (m, lead) => `${lead}isolate `);
  // “the garage should not cast shadows” → “turn off the garage's shadow” (a wish about an object: its switch)
  sub(/^\s*((?:the|this|that|these|those|my|all(?:\s+the)?)\s+[a-z0-9 ]+?)\s+(?:should|must|shall|will|can|do(?:es)?)\s*(n[o']?t\s+|never\s+)?cast\s+(?:any\s+|a\s+|their\s+|its\s+)?shadows?\s*[.!]?\s*$/i,
    (m, np, not) => `turn ${not ? 'off' : 'on'} ${np.trim()} shadow`);
  // “widen the view”, “narrow it a bit” → “make the view wider”, “make it narrower a bit” (as a verb at the
  // start of a part only: “a narrow road” stays)
  sub(/(^|[.;!?,]\s*|\b(?:then|and|also|please)\s+)(widen|broaden|narrow)\s+((?:the|this|that|a|an|my)\s+[a-z0-9 ]*?[a-z0-9]|it|them|this|that)(?=\s*(?:$|[.;!?,]|\b(?:then|and|to|by|a\s+bit|a\s+little|slightly|please)\b))/gi,
    (m, lead, v, np) => `${lead}make ${np} ${/^narrow$/i.test(v) ? 'narrower' : 'wider'}`);
  return { text: t, notes };
}

// Stage 1: strip outer polite framing before conditional splitting while keeping "tell me / see if|whether ..." intact
export function stripPoliteLead(text) {
  let s = String(text || '').trim();
  s = s.replace(/^\s*(?:(?:please|kindly|just|ok|okay|so|now)\b\s*,?\s*)+(?=\S)/i, '');   // (whole words: not “sort”, “nowhere”, “justify”)
  s = s.replace(/^\s*(?:(?:please|(?:can|could|would)\s+you)\s+(?:please\s+)?)?go\s+ahead\s+(?:and\s+)?/i, '');
  s = s.replace(/^\s*(?:can|could|would|will)\s+you\s+(?:please\s+)?(?!(?:tell\s+me|see)\s+(?:if|whether)\b)/i, '');
  return s.trim() || String(text || '').trim();
}

export function parse(text, ctx = {}) {
  const vocab = ctx.vocab, known = w => !!vocab?.has(w) || !!L.VERBS[w];
  const corrections = [];
  const said = text;
  // Stage 1–2: strip leading politeness framing once at top depth, then split conditionals ("if / when / unless ... otherwise ...")
  if (!ctx.depth) {
    text = stripPoliteLead(text);
    const condSplit = splitCondition(text);
    if (condSplit?.rewriteQuestion) {
      text = condSplit.rewriteQuestion;
    } else if (condSplit?.cond) {
      const subPre = condSplit.pre ? parse(condSplit.pre, { ...ctx, depth: (ctx.depth || 0) + 1 }) : null;
      const subThen = parse(condSplit.then, { ...ctx, depth: (ctx.depth || 0) + 1 });
      const subElse = condSplit.else ? parse(condSplit.else, { ...ctx, depth: (ctx.depth || 0) + 1 }) : null;
      const preC = subPre?.clauses || [];
      const thenC = (subThen?.clauses || []).map(f => ({ ...f, branch: 'then' }));
      const elseC = (subElse?.clauses || []).map(f => ({ ...f, branch: 'else' }));
      return {
        text: said,
        read: text,
        tokens: [...(subPre?.tokens || []), ...(subThen?.tokens || []), ...(subElse?.tokens || [])],
        clauses: [...preC, ...thenC, ...elseC],
        corrections: [...(subPre?.corrections || []), ...(subThen?.corrections || []), ...(subElse?.corrections || [])],
        condition: { text: condSplit.cond.text, negate: condSplit.cond.negate, at: preC.length, thenText: condSplit.then, elseText: condSplit.else, elseCount: elseC.length },
      };
    }
  }
  // Stage 3: plain English normalizations (clock words, comparatives, "show only", "widen/narrow")
  { const pe = plainEnglish(text); if (pe.notes.length) { text = pe.text; for (const n of pe.notes) corrections.push(n); } }
  const fix = w => {
    if (!vocab || vocab.has(w) || L.VERBS[w] || L.IRREGULAR[w] || L.UNITS[w] || L.STOP.has(w) || ctx.isName?.(w)) return null;
    const lem0 = lemma(w, known);
    if (vocab.has(lem0) || L.VERBS[lem0]) return null;
    let f = vocab.correct(w, { names: ctx.names });
    if (!f && lem0 !== w) f = vocab.correct(lem0, { names: ctx.names });      // "chiars" -> "chiar" -> "chair"
    if (f) corrections.push({ from: w, to: f });
    return f;
  };
  const tokens = tokenize(text, { fix });
  for (const t of tokens) if (t.kind === 'word') t.lem = lemma(t.w, known);
  const clauses = splitClauses(tokens).map(c => readClause(c, ctx)).filter(f => f.kind !== 'empty');
  shareTargets(clauses);
  // a part that asks to do the last thing again reads its change as parts of their own ("… but change the look to airy")
  for (const f of clauses) if (f.kind === 'redo' && f.change) {
    // (“for the tower but green”, “for the tower but make it glossy”: two changes; not “all but the house” = except)
    const pieces = String(f.change).split(/\s*,?\s+but\s+(?:also\s+)?/i).filter(x => x.trim());
    const joinBack = pieces.length > 1 && pieces.slice(0, -1).some(x => /\b(all|every\w*|any\w*|nothing|none|each)\s*$/i.test(x));
    f.changes = [];
    for (const piece of joinBack ? [f.change] : pieces) {
      const sub = parse(piece, { ...ctx, depth: (ctx.depth || 0) + 1 });
      if ((ctx.depth || 0) < 2) f.changes.push(...sub.clauses);
      corrections.push(...sub.corrections);
    }
  }
  return { text: said, read: text, tokens, clauses, corrections };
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

const SEQ_LEAD = new Set(['first', 'firstly', 'finally', 'lastly', 'afterwards', 'afterward', 'second', 'secondly', 'third', 'thirdly']);
function splitClauses(tokens) {
  const out = [];
  let cur = [];
  const push = () => { if (cur.length) out.push(cur); cur = []; };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.kind === 'punct' && /[.;!?]/.test(t.w)) { if (t.w === '?') cur.push(t); push(); continue; }
    // “first select the garage, then …”, “finally render it”: a word that only says the order, before a verb
    if (t.kind === 'word' && SEQ_LEAD.has(t.w) && !cur.some(x => x.kind === 'word' && !['and', 'then', 'now', 'please'].includes(x.w))) {
      let j = i + 1;
      if (t.w === 'first' && tokens[j]?.w === 'of' && tokens[j + 1]?.w === 'all') j += 2;
      if (tokens[j]?.kind === 'punct' && tokens[j].w === ',') j++;
      if (isVerbAt(tokens, j)) { i = j - 1; continue; }
    }
    // "do the same but …": the rest is the change, kept in one part
    if (cur.length === 0 && redoOf(tokens.slice(i).map(x => x.t).join(' ').split(/\s*(?:\bthen\b|;|\.(?!\d))\s*/)[0])) {
      let j = i;
      while (j < tokens.length && !(tokens[j].kind === 'punct' && /[.;!?]/.test(tokens[j].w)) && !(tokens[j].kind === 'word' && tokens[j].w === 'then' && j > i)) j++;
      cur = tokens.slice(i, j); push(); i = j - 1; continue;
    }
    // "make the garage glossy and the house red": the verb left out after "and" is copied into the new part
    if ((t.kind === 'word' && t.w === 'and') || (t.kind === 'punct' && t.w === ',')) {
      const verb = gapVerb(cur, tokens, i + 1);
      if (verb) { push(); cur = verb.map(x => ({ ...x, copied: true })); continue; }
    }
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

// a word that is a value after a thing: a colour, a number, a finish, a comparative, on/off, "to …" / "by …"
const VALUE_ADJ = new Set(['glossy', 'shiny', 'matte', 'rough', 'smooth', 'metallic', 'chrome', 'glass', 'transparent', 'translucent', 'opaque', 'visible', 'hidden', 'invisible', 'on', 'off', 'golden', 'wooden', 'satin', 'polished']);
function isValueAt(toks, k) {
  const x = toks[k];
  if (!x) return false;
  if (x.kind === 'num' || x.kind === 'hex') return true;
  if (x.kind !== 'word') return false;
  if ((x.w === 'to' || x.w === 'by') && toks[k + 1] && (toks[k + 1].kind === 'num' || toks[k + 1].kind === 'word' && !['the', 'a', 'an'].includes(toks[k + 1].w))) return true;
  return VALUE_ADJ.has(x.w) || COLORS.has(x.w) || COMPARATIVE_PHRASES.has(x.w);
}
// the verb tokens to copy into the part after "and" when that part is "[the] thing value" and the part before
// was "verb [the] thing value"; null when the verb is not left out
function gapVerb(cur, toks, j) {
  let v = 0;
  while (cur[v] && cur[v].kind === 'word' && ['please', 'now', 'also', 'and', 'then', 'just'].includes(cur[v].w)) v++;
  if (!isVerbAt(cur, v) && !(cur[v] && cur[v].kind === 'word' && (L.VERBS[cur[v].lem] || L.VERBS[cur[v].w]))) return null;
  const ph = phraseAt(cur, v, PHRASAL);
  const vlen = ph && ph.len <= 2 ? ph.len : 1;
  // before "and": a thing then a value
  let k = v + vlen, thing = false;
  while (cur[k] && cur[k].kind === 'word' && ['the', 'a', 'an', 'my', 'this', 'that', 'these', 'those', 'all'].includes(cur[k].w)) k++;
  while (cur[k] && cur[k].kind === 'word' && !isValueAt(cur, k) && !L.STOP.has(cur[k].w) || cur[k]?.kind === 'word' && ['it', 'them'].includes(cur[k].w)) { thing = true; k++; }
  if (!thing || !cur.slice(k).some((_, q) => isValueAt(cur, k + q))) return null;
  // after "and": [the] 1-3 words then a value, then the end or another "and"
  let m = j, det = false;
  while (toks[m] && toks[m].kind === 'word' && ['the', 'a', 'an', 'my', 'this', 'that', 'these', 'those', 'all', 'its'].includes(toks[m].w)) { m++; det = true; }
  let n = 0;
  while (toks[m] && toks[m].kind === 'word' && !isValueAt(toks, m) && !L.STOP.has(toks[m].w) && !isVerbAt(toks, m) && n < 4) { m++; n++; }
  if (!n || !isValueAt(toks, m)) return null;
  if (!det && n === 1 && COLORS.has(toks[m - 1].w)) return null;
  return cur.slice(v, v + vlen);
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
// a clause that is only a look's name with “look” / “style” … (“moody look”, “a black and white look”)
// (“photoreal with the server”: a look's own name, and how to make it)
function lookOnly(text) {
  let t = ' ' + String(text || '').toLowerCase().replace(/[^a-z& ]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  const hits = looksNamed(t);
  const noun = / (looks?|style|grade|filter|vibe|mood|feel|tone|effect) $/.test(t);
  if (!noun && !hits.some(h => h.specific)) return false;
  for (const h of hits.sort((a, b) => (b.end - b.at) - (a.end - a.at))) t = t.replace(' ' + h.word + ' ', ' ');
  return t.split(' ').filter(w => w && !['a', 'an', 'the', 'some', 'more', 'very', 'really', 'nice', 'little', 'bit', 'of', 'with', 'using', 'server', 'neural', 'ai', 'please'].includes(w) && !LOOK_NOUNS.has(w)).length === 0;
}

function readClause(toks, ctx) {
  const f = {
    kind: 'command', act: null, verb: null, negated: false, qword: null, question: false,
    target: null, object2: null, relation: null, attribute: null,
    values: [], value: null, mode: null, factor: null, amount: null, count: null, coords: null,
    dir: null, axis: null, spin: null, color: null, colorWord: null, kelvin: null, time: null, onoff: null, name: null, quote: null,
    comparatives: [], superlative: null, concepts: [], words: [], lookLike: false, params: {}, text: toks.map(t => t.t).join(' '), trace: [], tokens: toks,
  };
  if (!toks.some(t => t.kind !== 'punct')) { f.kind = 'empty'; return f; }
  const whole = toks.filter(t => t.kind !== 'punct' || t.w === '?').map(t => t.w).join(' ').replace(/ \?$/, '').trim();
  if (toks.some(t => t.w === '?')) f.question = true;

  // "do the same thing but …", "again with …", "airy instead": the last request again, with a change
  const redo = redoOf(toks.filter(t => !t.copied).map(t => t.t).join(' '));
  if (redo) { f.kind = 'redo'; f.change = redo.change; f.instead = !!redo.instead; f.changes = []; f.trace.push(`Do the last request again${redo.change ? `, changed: “${redo.change}”` : ''}.`); return f; }

  // short replies first
  const bare = whole.replace(/[!.]+$/, '').replace(/\b(please|thanks?|thank you)\b/g, '').replace(/[\s,]+(there|again|agent|friend|buddy|mate|everyone|all|you)$/, '').trim();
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
      const nv = toks[i + p.len], nv1 = toks[i + p.len + 1];
      const looksCmdVerb = nv && L.VERBS[nv.lem || nv.w] && !['be', 'have', 'do', 'can', 'will', 'would', 'could', 'should', 'see', 'tell'].includes(nv.w) && nv1?.kind === 'word';
      if (!isVerbAt(toks, i + p.len) && !(nv?.w === 'please') && !looksCmdVerb) break;   // "can you see ..." still a command when a verb follows
    }
    i += p.len;
  }

  // questions: what / how many / where / how do I / is it / can I ...
  const q0 = toks[i]?.w, q1 = toks[i + 1]?.w;
  if (q0 && L.QUESTION_WORDS.has(q0) && !(['can', 'could', 'would', 'will'].includes(q0) && q1 === 'you' && isVerbAt(toks, i + 2)) && !(q0 === 'do' && ['not', 'never', 'dont'].includes(q1))) {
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
  } else if (f.question && /^(?:distance|gap|space)\s+(?:between|from)\b/i.test(toks.slice(i).map(t => t.w).join(' '))) {
    f.kind = 'question'; f.qword = 'how'; f.trace.push('A question (distance).');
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
  readParams(toks, f);
  refineAct(f);
  if (!f.act && f.kind === 'command') {
    if (f.comparatives.length) { f.act = f.comparatives[0].act; f.trace.push(`No verb; “${f.comparatives[0].word}” asks to ${f.act}.`); }
    else if (f.time || f.hour != null) { f.act = 'time'; f.trace.push('No verb; a time of day names the light.'); }
    else if (f.onoff != null) { f.act = f.onoff ? 'enable' : 'disable'; f.trace.push(`No verb; “${f.onoff ? 'on' : 'off'}” switches it.`); }
    else if (f.value || f.color || (f.kelvin && f.target)) { f.act = 'set'; f.trace.push('No verb; a value to set.'); }
    else if (/^(?:the\s+|a\s+)?(?:top|front|back|rear|left|right|side|bird'?s?[- ]?eye|plan|iso(?:metric)?|three[- ]quarter|ortho(?:graphic)?|perspective)\s+(?:view|camera|projection)$/i.test(String(f.text || '').trim().replace(/[.!?]+$/, ''))) { f.act = 'look'; f.trace.push('No verb; a view by its name (“top view”): look that way.'); }
    else if (/\bsun(light)?\b/i.test(f.text || '') && /\b(from|in|at|to(wards?)?)\s+the\s+(north|south|east|west)|\b(higher|lower|overhead)\b/i.test(f.text || '')) { f.act = 'set'; f.trace.push('No verb; where the sun is: set it so.'); }
    else if (f.target && /\b(glows?|glowing)\b/i.test(f.text || '')) { f.act = 'make'; f.trace.push('No verb; it should glow: make it so.'); }
    else if (lookOnly(f.text)) { f.act = 'make'; f.trace.push('No verb; a look by its name (“moody look”): make it look so.'); }
    else if (f.target || f.words.length) { f.act = 'find'; f.trace.push('No verb; I look for what it names.'); }
  }
  if (f.kind === 'command' && f.negated && f.act && !['disable', 'stop'].includes(f.act)) f.trace.push('Said with “not”: I will not do this, only note it.');
  return f;
}

function readSlots(toks, start, f, ctx) {
  let np = newNP(), npList = [], rel = null, relDist = null, afterWith = false, afterTo = false, afterBy = false, conj = false, except = false;
  const hasNP = () => np.words.length || np.pronoun || np.all || np.selected || np.count != null || np.everything || np.color || np.superlative || (np.ordinal != null && np.det) || np.every != null;
  const flushNP = () => {
    if (hasNP()) {
      np.text = np.raw.join(' ');
      npList.push({ np, rel, dist: relDist, withWord: afterWith, conj, except: except && !conj });
      conj = false; except = false; relDist = null;
    }
    np = newNP();
  };
  for (let i = start; i < toks.length; i++) {
    const t = toks[i];
    if (t.used) continue;
    if (t.kind === 'punct') { if (t.w === ',' && np.words.length) { flushNP(); conj = true; } continue; }
    if (t.kind === 'quote') { f.quote = t.v; if (!f.name) f.name = t.v; f.trace.push(`A name in quotes: “${t.v}”.`); continue; }
    if (t.kind === 'hex') { f.color = t.v; f.colorWord = t.t; f.trace.push(`The colour ${t.v}.`); continue; }
    if (t.kind === 'num') {
      // "every 2nd object", "every 3rd chair"
      if (np.all && (toks[i - 1]?.w === 'every' || toks[i - 1]?.w === 'each') && Number.isInteger(t.v) && t.v > 1 && /^(st|nd|rd|th)$/.test(toks[i + 1]?.w || '')) {
        np.every = t.v; np.raw.push(t.t + toks[i + 1].t); i++; continue;
      }
      // "the first one" / "the tallest one" -> skip "one" token after ordinal or superlative
      if (t.v === 1 && t.words && /^one$/i.test(t.t) && (np.ordinal != null || np.superlative)) { np.raw.push(t.t); continue; }
      // "the first two" / "the last three" (ordinal + count even with no noun after)
      if (np.ordinal != null && Number.isInteger(t.v) && t.v >= 2 && t.v < 1000 && !L.UNITS[toks[i + 1]?.w] && !afterTo && !afterBy) {
        np.count = t.v; np.raw.push(t.t); f.trace.push(`How many of them: ${t.v}.`); continue;
      }
      i = readNumber(toks, i, f, { afterTo, afterBy, np }); afterTo = afterBy = false; continue;
    }
    if (t.kind !== 'word') continue;
    const w = t.w, lem = t.lem;

    // "called X" / "named X": the rest is the name
    if (NAMING.has(w) || (w === 'as' && ['rename', 'save', 'store'].includes(f.act)) || ((w === 'to' || w === 'into') && f.act === 'rename' && np.words.length + (np.pronoun ? 1 : 0) + npList.length > 0)) {
      const rest = toks.slice(i + 1).filter(x => x.kind === 'word' || x.kind === 'num' || x.kind === 'quote').map(x => x.kind === 'quote' ? x.v : x.t);
      if (rest.length) { f.name = rest.join(' '); f.trace.push(`The name: “${f.name}”.`); break; }
    }
    // "look like" / "as if"
    if ((w === 'look' || w === 'looks' || w === 'feel') && LOOK_LIKE.has(toks[i + 1]?.w)) { f.lookLike = true; i++; continue; }
    if (w === 'like' && f.act === 'make') { f.lookLike = true; continue; }

    // times of day ("golden hour", "blue hour", "noon")
    const tm = phraseAt(toks, i, TIMES, 3);
    if (tm && !(tm.key === 'day' && toks[i - 1]?.w === 'a') && !(tm.key === 'dark' && (f.comparatives.length || COLORS.has(toks[i + 1]?.w)))) {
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
    // (“the third object”, “every third tree”: an ordinal, not a factor of a third)
    if (L.FACTORS[w] != null && !(w === 'third' && /^(the|every|each|this|that|my|our)$/.test(toks[i - 1]?.w || ''))) {
      const v = L.FACTORS[w];
      if (w === 'half' && toks[i + 1]?.w === 'a' && L.UNITS[toks[i + 2]?.w]) { f.value = { num: 0.5 * L.UNITS[toks[i + 2].w][1], unit: L.UNITS[toks[i + 2].w][0], raw: 'half a ' + toks[i + 2].w }; f.values.push(f.value); i += 2; continue; }
      if (w === 'third' && toks[i - 1]?.kind === 'num') { continue; }
      // (“duplicate the tower twice”: how many copies)
      if (['duplicate', 'repeat', 'instance', 'copy'].includes(f.act) && ['twice', 'thrice', 'double', 'triple'].includes(w)) { f.count = v; f.trace.push(`How many: ${v} (“${w}”).`); continue; }
      f.factor = v; f.trace.push(`A factor: ×${+v.toFixed(3)} (“${w}”).`);
      if (toks[i + 1]?.w === 'as') { i++; while (toks[i + 1] && ['big', 'large', 'small', 'tall', 'wide', 'long', 'high', 'bright', 'strong', 'much', 'many', 'as'].includes(toks[i + 1].w)) i++; }
      if (toks[i + 1]?.w === 'the' && ['size', 'height', 'width', 'scale', 'length'].includes(toks[i + 2]?.w)) i += 2;
      continue;
    }
    // "every second object" / "every other object"
    if (np.all && (toks[i - 1]?.w === 'every' || toks[i - 1]?.w === 'each')) {
      if (L.ORDINALS[w] != null && L.ORDINALS[w] > 1) { np.every = L.ORDINALS[w]; np.raw.push(t.t); continue; }
      if (w === 'other' && toks[i + 1]?.w !== 'than') { np.every = 2; np.raw.push(t.t); continue; }
    }
    // ordinals ("the second chair", "the last one")
    if (L.ORDINALS[w] != null && !(w === 'second' && toks[i - 1]?.kind === 'num')) { np.ordinal = L.ORDINALS[w]; np.raw.push(t.t); continue; }
    // superlatives
    if (L.SUPERLATIVES[w]) { const [key, order] = L.SUPERLATIVES[w]; np.superlative = { key, order, word: w }; np.raw.push(t.t); f.superlative = np.superlative; continue; }
    // spin
    if (L.SPIN[w] != null) { f.spin = L.SPIN[w]; f.trace.push(`The turn: ${w}.`); continue; }
    // "within 10 m of X" / "within 5 ft from X" -> near filter with exact distance
    if (w === 'within' && toks[i + 1]?.kind === 'num') {
      let dist = toks[i + 1].v, k = i + 2;
      if (toks[k] && (toks[k].kind === 'word' || toks[k].kind === 'sym') && L.UNITS[toks[k].w]?.[0] === 'length') {
        dist *= L.UNITS[toks[k].w][1]; k++;
      }
      if (toks[k]?.w === 'of' || toks[k]?.w === 'from') {
        flushNP(); rel = 'near'; relDist = +dist.toFixed(4); f.nearDist = relDist; afterWith = false;
        f.trace.push(`Within ${relDist} m of …`); i = k; continue;
      }
    }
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
    // (“skip hidden objects”, “turn on hidden line view”: “hidden” / “visible” inside a name, or after “turn on / off”
    // has said the switch, describes the next word; it is no switch of its own)
    const describes = (w === 'hidden' || w === 'visible') && (f.onoff != null || np.words.length > 0 && toks[i + 1]?.kind === 'word' && !L.STOP.has(toks[i + 1].w));
    if (!describes && (L.ON_WORDS.has(w) || L.OFF_WORDS.has(w)) && ['on', 'off', 'enabled', 'disabled', 'true', 'false', 'yes', 'no', 'visible', 'hidden', 'none'].includes(w) && !(w === 'no' && toks[i + 1]?.kind === 'word' && !L.STOP.has(toks[i + 1].w) && f.act)) {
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
    // “everything except the house”, “all but the tower”, “the buildings apart from the garage”: what is left out
    {
      const two = (w === 'apart' && toks[i + 1]?.w === 'from') || (w === 'other' && toks[i + 1]?.w === 'than');
      const lastAll = !hasNP() && npList.length && npList[npList.length - 1].np.all;
      if ((w === 'except' || w === 'excluding' || w === 'exclude' || two || w === 'but' && (np.all || lastAll)) && (hasNP() || lastAll)) {
        flushNP(); except = true;
        if (two) i++;
        if (toks[i + 1]?.w === 'for') i++;
        continue;
      }
    }
    // “the house and the garage”: a list of things (a new verb after “and” is a new clause already)
    if ((w === 'and' || w === 'or') && hasNP() && !L.DIRECTIONS[toks[i + 1]?.w]) { flushNP(); conj = true; continue; }
    if (w === 'me' || w === 'you' || w === 'i' || w === 'please' || w === 'there' || w === 'is' || w === 'are' || w === 'be' || w === 'and' || w === 'or' || w === 'it' && np.words.length) continue;
    if (w === 'and' || w === 'or') continue;
    // a later verb inside the clause ("make it look ...", "help me find") is kept as a word
    if (L.STOP.has(w) && !['up', 'down', 'one', 'ones'].includes(w)) continue;
    // concepts
    const cc = phraseAt(toks, i, CONCEPT_PHRASES, 3);
    if (cc) { if (!f.concepts.includes(cc.value)) f.concepts.push(cc.value); }
    if (w === 'ones' || w === 'one') {
      if (np.ordinal != null || np.superlative) { np.raw.push(t.t); continue; }
      if (!np.words.length && !np.pronoun) np.pronoun = 'one';
      continue;
    }
    // “make it glossy”: after “it” a word that says how it is describes it (kept as a word of the clause)
    if (np.pronoun && !np.words.length && (COMPLEMENT_ADJ.has(w) || COMPLEMENT_ADJ.has(lem)) && !['these', 'those'].includes(np.det)) {
      f.words.push(lem); (f.complement ||= []).push(lem);
      if (!f.trace.some(x => x.startsWith('How it should be'))) f.trace.push(`How it should be: “${t.t}”.`);
      continue;
    }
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
  // what is left out goes with the thing before it (“everything except the house and the garage”)
  for (let k = npList.length - 1; k > 0; k--) {
    const it = npList[k];
    if (!it.except) continue;
    const prev = npList[k - 1].np;
    prev.except = it.np; prev.text = prev.text + ' except ' + it.np.text;
    f.trace.push(`Left out: ${describeNP(it.np)}.`);
    npList.splice(k, 1);
  }
  // the first noun phrase is the target, a later one (after with/next to/on ...) the second thing
  const PLACE_ACTS = new Set(['move', 'place', 'put', 'bring', 'align', 'arrange', 'drop', 'snap', 'duplicate', 'instance', 'copy', 'add', 'create', 'import', 'array', 'mirror', 'replace']);
  const first = npList.find(x => !x.rel && !x.withWord) || npList.find(x => !x.withWord && x.rel === 'inside' && !['move', 'place'].includes(f.act)) || null;
  const second = npList.find(x => x !== first && (x.rel || x.withWord)) || npList.find(x => x !== first) || null;
  if (first) { f.target = first.np; f.trace.push(`What it acts on: ${describeNP(first.np)}.`); }
  if (second) {
    if (second.rel === 'inside' && !['move', 'place'].includes(f.act) && f.target) { f.target.within = second.np; f.trace.push(`Only those in: ${describeNP(second.np)}.`); }
    else if ((second.rel === 'near' || second.rel === 'beside') && !PLACE_ACTS.has(f.act) && f.target) {
      f.target.near = { np: second.np, rel: second.rel, dist: second.dist ?? f.nearDist ?? null };
      f.trace.push(`Only those ${second.dist != null ? 'within ' + second.dist + ' m of ' : second.rel === 'beside' ? 'next to ' : 'near '}${describeNP(second.np)}.`);
    }
    else { f.object2 = second.np; f.relation = second.rel || f.relation || (second.withWord ? 'with' : null); f.trace.push(`The second thing (${f.relation || 'with'}): ${describeNP(second.np)}.`); }
  }
  // “the object closest to the tower”, “the tree farthest from the house”: nearest to that thing, not to the camera
  if (f.target?.superlative?.key === 'distance' && f.object2 && !PLACE_ACTS.has(f.act) && f.target !== f.object2) {
    f.target.superlative = { ...f.target.superlative, from: f.object2 };
    f.superlative = f.target.superlative;
    f.trace.push(`${f.target.superlative.word} to: ${describeNP(f.object2)}.`);
    f.object2 = null; f.relation = null;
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
  if (kind === 'hour' || (unit && /^(am|pm|o'clock|oclock)$/.test(unit))) { f.hour = v; f.trace.push(`The hour: ${Math.floor(v)}:${String(Math.round((v % 1) * 60)).padStart(2, '0')}.`); return j - 1; }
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

// named parameters: "strength 1.5", "with a strength of 150 %", "1.5 strength", "the look to airy", "airy look",
// "size 4k", "the prompt to 'make it red'" -> f.params[key] = {num, unit, raw} | {words, text} | {text (quoted)}
const PARAM_JOIN = new Set(['of', 'to', 'at', '=', ':', 'is', 'be', 'equal', 'equals', 'as', 'around', 'about', 'approximately', 'roughly', 'set']);
const PARAM_END = new Set(['and', 'then', 'with', 'using', 'for', 'on', 'in', 'at', 'by', 'but', 'please', 'instead', 'node', 'nodes', 'template']);
function readParams(toks, f) {
  const P = {};
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.kind !== 'word') continue;
    const key = PARAM_WORDS[t.w] || PARAM_WORDS[t.lem];
    if (!key || P[key]) continue;
    // the clause's own verb is not a value's name (“grade the picture …”, “filter the chairs”)
    if ((t.w === f.verb || t.lem === f.verb) && toks.slice(0, i).every(x => x.kind !== 'word' || L.STOP.has(x.w))) continue;
    let j = i + 1;
    while (toks[j] && toks[j].kind === 'word' && (PARAM_JOIN.has(toks[j].w) || ['a', 'an', 'the'].includes(toks[j].w))) j++;
    let v = toks[j];
    // "<param> of the <thing> to <value>": "of" names whose it is, the value comes after "to"
    if (toks[i + 1]?.w === 'of' && v && v.kind !== 'num' && v.kind !== 'quote') {
      const q = toks.findIndex((x, n) => n > j && x.kind === 'word' && x.w === 'to');
      if (q < 0 || !toks[q + 1]) continue;
      j = q + 1; while (toks[j] && toks[j].kind === 'word' && ['a', 'an', 'the'].includes(toks[j].w)) j++;
      v = toks[j];
      if (!v) continue;
    }
    if (v?.kind === 'num') {
      const u = toks[j + 1], unit = u && (u.kind === 'word' || u.kind === 'sym') && L.UNITS[u.w] && !(u.w === 'in' && !u.glued) ? u.w : null;
      const val = { num: v.v, unit, raw: v.t + (unit ? (u.glued ? '' : ' ') + u.t : ''), word: t.w };
      // a look is named, not counted: “the vintage look at 50 %” is how strong it is
      if (key !== 'look') { P[key] = val; continue; }
      if (!P.strength) P.strength = { ...val, word: 'strength' };
    }
    if (v?.kind === 'quote') { P[key] = { text: v.v, word: t.w, quoted: true }; continue; }
    if (j > i + 1 && v?.kind === 'word') {
      const ws = [];
      let k = j;
      while (toks[k] && toks[k].kind === 'word' && !PARAM_END.has(toks[k].w) && !(PARAM_WORDS[toks[k].w] && ws.length) && ws.length < 5) { ws.push(toks[k]); k++; }
      if (ws.length && !ws.every(x => L.STOP.has(x.w))) { P[key] = { words: ws.map(x => x.w), text: ws.map(x => x.t).join(' '), word: t.w }; continue; }
    }
    // a number just before: "1.5 strength", "4k resolution"
    let b = i - 1;
    if (v?.kind === 'num' && key === 'look') b = -1;
    if (toks[b] && toks[b].kind === 'word' && L.UNITS[toks[b].w] && toks[b - 1]?.kind === 'num') b--;
    if (toks[b]?.kind === 'num' && !(key === 'count' || key === 'times')) { P[key] = { num: toks[b].v, unit: toks[b + 1] !== t ? toks[b + 1].w : null, raw: toks.slice(b, i).map(x => x.t).join(''), word: t.w, before: true }; continue; }
    // words just before a look word: "airy look", "a golden hour style"
    if (key === 'look') {
      const ws = [];
      let k = i - 1;
      while (toks[k] && toks[k].kind === 'word' && !L.STOP.has(toks[k].w) && !PARAM_WORDS[toks[k].w] && !PARAM_END.has(toks[k].w) && !L.VERBS[toks[k].w] && !L.VERBS[toks[k].lem]
        && !COMPARATIVE_PHRASES.has(toks[k].w) && !/ing$/.test(toks[k].w) && ws.length < 3) { ws.unshift(toks[k]); k--; }
      if (ws.length) P[key] = { words: ws.map(x => x.w), text: ws.map(x => x.t).join(' '), word: t.w, before: true };
    }
  }
  f.params = P;
  const keys = Object.keys(P);
  if (keys.length) f.trace.push('Named values: ' + keys.map(k => `${k} = ${P[k].raw ?? P[k].text}`).join(', ') + '.');
}

// does a frame name a thing that is not the scene's light (a picture, a node, a look)? then a time word is its value
function namesNotLight(f) {
  const ws = [...npWords(f.target), ...npWords(f.object2), ...f.words];
  return ws.some(w => RENDER_NOUNS.has(w) || NODE_NOUNS.has(w) || LOOK_NOUNS.has(w));
}

// the act made exact from the words around it ("make it red" -> paint, "make 3 copies" -> duplicate)
function refineAct(f) {
  // “turn it black and white”, “turn the house red”: “turn” with no angle and no direction is “make”
  if (f.act === 'rotate' && f.verb === 'turn' && !f.values.some(v => v.unit === 'angle') && !f.spin && !f.dir && !/\b(around|round|left|right|over|away|back|into)\b/.test(f.text || '')
    && (f.color || f.complement || f.time || /\b(black and white|b ?& ?w|monochrome|gr[ae]yscale|sepia)\b/.test(f.text || ''))) {
    f.act = 'make'; f.trace.push('… “turn it …” with no angle: make it so.');
  }
  // “select nothing” / “select none”: clear the selection
  if (f.act === 'select' && f.target && !f.target.words.filter(w => !/^(noth|nothing|none|no)$/.test(w)).length && (f.target.raw || []).some(w => /^(nothing|none)$/i.test(w))) { f.act = 'deselect'; f.target = null; f.trace.push('… nothing to select: clear the selection.'); return; }
  // “drop the garage to the ground” / “drop it down”: let it fall, not delete it
  if (f.act === 'delete' && f.verb === 'drop' && /\b(ground|floor|terrain|down|land|fall)\b/.test(f.text || '')) { f.act = 'drop'; f.trace.push('… “drop” onto the ground: let it fall.'); return; }
  // “focus on the house”, “zoom to the tower”: the thing after “on” / “to” is what to look at
  if (['frame', 'zoom', 'zoomin'].includes(f.act) && !f.target && f.object2) { f.target = f.object2; f.object2 = null; f.relation = null; }
  // “make the garage invisible” / “make it visible again”: hide or show it
  if (['make', 'set', 'turn', 'get'].includes(f.act) && f.target) {
    // (the word after the thing, not before it: “make the hidden garage red” paints)
    const np = f.target, vm = /\s(invisible|visible|hidden|unseen)(\s+again)?\s*[.!]?\s*$/i.exec(' ' + String(f.text || ''));
    if (vm && !f.color && !f.values.length && (np.visible != null || f.onoff != null || (f.complement || []).includes(vm[1].toLowerCase()))) {
      const vis = vm[1].toLowerCase();
      if (new RegExp('\\b' + vis + '\\b', 'i').test(String(np.text || ''))) np.visible = null;
      f.onoff = null; np.text = String(np.text || '').replace(/\s*\b(invisible|visible|hidden|unseen)(\s+again)?\s*$/i, '');
      f.act = vis === 'visible' ? 'show' : 'hide'; f.trace.push(`… “${vis}”: ${f.act} it.`); return;
    }
  }
  const a = f.act;
  if (a === 'make' || a === 'change' || a === 'set' || a === 'apply' || a === 'turn' || a === 'switch') {
    if (f.time && namesNotLight(f)) { f.trace.push(`“${f.time.word}” is the value for ${describeNP(f.target)}, not the time of day.`); }
    else if ((f.time || (f.hour != null && f.target)) && (a !== 'set' || !f.target || f.concepts.includes('time') || f.concepts.includes('light') || f.concepts.includes('sun') || f.lookLike)) { f.altActs = [a]; f.act = 'time'; f.trace.push('… so it changes the time of day.'); return; }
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
    // (“add a prompt node that says render at night”: the time is the node's words)
    if (f.time && !f.words.some(w => /^(node|nodes|template|prompt|prompts)$/.test(w))) { f.act = 'time'; return; }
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
  // “give me a render”, “get me a screenshot of the view”: a new picture (not “give the render a warm look”)
  if (['give', 'get'].includes(f.verb) && f.target && ['a', 'an', 'another', 'one', 'some'].includes(f.target.det) && f.target.words.length && f.target.words.every(w => ['screenshot', 'picture', 'photo', 'shot', 'snapshot', 'render', 'image', 'capture', 'new', 'fresh', 'quick'].includes(w))) { f.act = 'capture'; f.trace.push('… a new picture: take it.'); return; }
  if (a === 'place' && !f.object2 && !f.coords && f.dir) { f.act = 'move'; return; }
  if (a === 'brighten' || a === 'darken' || a === 'warm' || a === 'cool' || a === 'soften' || a === 'sharpen' || a === 'blur') {
    const map = { brighten: ['brightness', 1], darken: ['brightness', -1], warm: ['warmth', 1], cool: ['warmth', -1], soften: ['sharpness', -1], sharpen: ['sharpness', 1], blur: ['sharpness', -1] };
    const [concept, dir] = map[a];
    f.comparatives.push({ act: 'adjust', dir, concept, word: a }); f.act = 'adjust'; return;
  }
  if (a === 'show' && f.target && !f.target.words.length && !f.target.pronoun && !f.target.all && f.target.ordinal == null && !f.target.every && !f.target.near && !f.target.superlative) { f.act = 'show_me'; }
  if (a === 'cleanup') { f.act = 'cleanup'; }
}

function newNP() { return { words: [], raw: [], det: null, all: false, everything: false, selected: false, pronoun: null, count: null, ordinal: null, every: null, superlative: null, visible: null, color: null, head: null, scene: false }; }

export function describeNP(np) {
  if (!np) return 'nothing';
  const parts = [];
  if (np.every) parts.push(`every ${np.every}${np.every === 2 ? 'nd' : np.every === 3 ? 'rd' : 'th'}`);
  else if (np.everything) parts.push('everything');
  else if (np.all) parts.push('all');
  if (np.ordinal != null) parts.push(np.ordinal === -1 ? 'the last' : '#' + np.ordinal);
  if (np.count != null) parts.push(np.count);
  if (np.superlative) parts.push(np.superlative.word);
  if (np.selected) parts.push('selected');
  if (np.visible === true) parts.push('visible'); else if (np.visible === false) parts.push('hidden');
  if (np.colorWord) parts.push(np.colorWord);
  if (np.words.length) parts.push(np.words.join(' '));
  if (np.pronoun) parts.push('“' + np.raw.join(' ') + '” (what we just talked about)');
  if (np.within) parts.push('in ' + describeNP(np.within));
  if (np.near) parts.push((np.near.dist != null ? `within ${np.near.dist} m of ` : np.near.rel === 'beside' ? 'next to ' : 'near ') + describeNP(np.near.np));
  const one = parts.join(' ') || 'it';
  const said = np.also?.length ? [one, ...np.also.map(describeNP)].join(' and ') : one || np.text;
  return np.except ? `${said} except ${describeNP(np.except)}` : said;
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
