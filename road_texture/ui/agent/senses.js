// Brain · senses. One word can name different things in this program: “golden” is a time of day, a render
// look and a colour; “look” is a render's grade, the 3D tab's Look panel and a Template node; “it” is
// whatever the conversation is about. These rules decide, in order, what a part of a sentence is about —
//   node     the chat's Template (it names a node, the template, a wire …),
//   render   a picture the agent made (it names a render / screenshot / picture, asks to enhance or grade,
//            or says “it” right after a render — also one made by an earlier part of the same sentence),
//   view     the live 3D view's Look panel (“look preset”, “LUT”, “live look”, a preset only that panel has),
//   light    the scene's light (light, sun, sky, time of day, “at sunset”),
//   objects  things in the scene (it names them, or “it” after an object step),
// and say why, so the chat can show the reasoning (“How I understood it”). The subject — what “it” is — is
// kept per chat in Memory and, while a sentence is planned, follows the parts planned before (ctx.planSubject).

import { RENDER_NOUNS, NODE_NOUNS, LIGHT_NOUNS, LOOK_NOUNS, VIEW_LOOK_WORDS, LOOK_NAMES, PARAM_WORDS, lookNamed, looksNamed, npWords } from './domain.js';
import { LOOKS } from './image-ops.js';

const has = (text, w) => new RegExp(`(^|[^a-z])${w.replace(/ /g, '\\s+')}(?![a-z])`, 'i').test(text);
const ENHANCE_VERBS = new Set(['enhance', 'grade', 'regrade', 'retouch', 'polish', 'beautify', 'improve', 'postprocess', 'post-process']);
const ENHANCE_PHRASES = /\b(look|looking|looks)\s+(better|nicer|prettier|good|great|real|realistic|professional|amazing|cool|beautiful|more real(istic)?)\b|\bbetter[- ]looking\b|\bmake it pop\b|\b(post[- ]?process|colou?r[- ]?grade|retouch|touch up|clean up the (render|picture|image))\b/i;
const TIME_PREP = /\b(at|during|in the|by|around|before|after)\s+(golden hour|sunset|sunrise|dawn|dusk|night|nighttime|noon|midday|midnight|blue hour|magic hour|morning|evening|afternoon|daytime|twilight|daybreak|day)\b/i;
// phrases where a light word is not the scene's light: a look's name (“light and airy”, “golden light”), a
// count of times (“one more time”, “this time”), “light blue”
const NOT_LIGHT = /\b(?:(?:bright|light)\s+and\s+airy|light\s+(?:blue|green|grey|gray|red|yellow|pink|purple|brown|orange|colou?red|tone|tones|touch|look)|(?:golden|soft|warm|cool|cold|moody|dramatic|cinematic|dreamy|natural)\s+light|(?:golden|magic|blue)\s+hour|(?:one|a|this|next|last|first|every|each|same|any|some|that|another|second|third|\d+)\s+(?:more\s+)?times?|at\s+a\s+time|in\s+time|on\s+time|time\s+(?:it|this|that)|times?\s+(?:\d|two|three|four|five))\b/gi;
// the word of the scene's light a text names, or null (“the time” counts only as the time of day)
export function lightWordIn(text) {
  const t = String(text || '').toLowerCase().replace(NOT_LIGHT, ' ');
  for (const w of LIGHT_NOUNS) {
    if (w === 'time') { if (/\b(?:the\s+)?time\s+of\s+(?:the\s+)?day\b|\b(?:change|set|what|which)\s+(?:the\s+)?time\b|\btime\s+to\s+\d/.test(t)) return 'time'; continue; }
    if (w === 'hour') { if (/\b(?:the|an?|which|what)\s+hour\b/.test(t)) return 'hour'; continue; }
    if (has(t, w)) return w;
  }
  return null;
}

// the subject of the conversation now: what “it” means. {kind, label, turn, planned} | null
export function subjectNow(ctx) {
  if (ctx?.planSubject) return { ...ctx.planSubject, planned: true };
  return ctx?.memory?.subject || null;
}
export const subjectIs = (ctx, kind) => subjectNow(ctx)?.kind === kind;

// does the frame point at the subject rather than name a thing of its own? (“make it golden”, “warmer”)
// (a look's own name or a parameter word is a value, not a thing: “use the airy look with strength 1.5”)
const LOOK_WORDS1 = new Set(Object.values(LOOK_NAMES).flatMap(l => l.specific).filter(w => !w.includes(' ')));
const LOOK_WORDS_ANY = new Set(Object.values(LOOK_NAMES).flatMap(l => [...l.specific, ...l.generic]).filter(w => !w.includes(' ')));
const DEGREE = new Set(['strong', 'stronger', 'weak', 'weaker', 'intense', 'subtle', 'mild', 'heavy', 'harsh', 'gentle', 'bit', 'lot', 'little', 'much']);
const valueWord = w => LOOK_NOUNS.has(w) || LOOK_WORDS1.has(w) || DEGREE.has(w) || !!PARAM_WORDS[w] || /^\d/.test(w);
export function pointsBack(frame) {
  const t = frame.target;
  if (!t) return !frame.object2 || !frame.object2.words?.length || frame.object2.words.every(w => valueWord(w) || RENDER_NOUNS.has(w));
  if (t.pronoun && !(t.words || []).filter(w => !valueWord(w)).length) return true;
  if (t.pronoun && /\blooks?\s+(like|as|more|less)\b/.test(String(frame.text || '').toLowerCase()) && (t.words || []).every(w => valueWord(w) || LOOK_WORDS_ANY.has(w))) return true;
  // (“the render”, “the picture” point at the picture made before as much as “it” does; “the warm look” is
  // a look for what we talk about, too)
  const looky = (t.words || []).some(w => LOOK_NOUNS.has(w));
  const ws = (t.words || []).filter(w => !valueWord(w) && !RENDER_NOUNS.has(w) && !(looky && LOOK_WORDS_ANY.has(w)));
  return !ws.length && !t.all && !t.everything && !t.selected;
}

// the words of a frame (its own, its target's and its second thing's)
const frameWords = f => [...new Set([...(f.words || []), ...npWords(f.target), ...npWords(f.object2)].map(w => String(w).toLowerCase()))];

// the Look panel's own presets (3D tab › Look › Look preset), by their names
function viewLookOptions() {
  const sel = document.getElementById('lookPreset');
  if (!sel) return [];
  return [...sel.options].filter(o => o.value && o.value !== 'custom').map(o => ({ value: o.value, label: o.textContent.trim(), words: o.textContent.toLowerCase().replace(/\(.*?\)/g, ' ').split(/[^a-z0-9]+/).filter(w => w.length > 2) }));
}
// a Look panel preset the text names that is not a render look too (“warm dusk”, “faded film”, “archviz”)
export function viewLookNamed(text) {
  const t = String(text || '').toLowerCase();
  let best = null;
  for (const o of viewLookOptions()) {
    const hit = o.words.filter(w => has(t, w)).length;
    if (!hit) continue;
    const share = hit / o.words.length;
    if (!best || share > best.share || share === best.share && hit > best.hit) best = { ...o, hit, share };
  }
  return best && (best.share >= 0.99 || best.hit >= 2) ? best : null;
}

// what a part of a sentence is about: {sense, why}; kept per frame
export function senseOf(frame, ctx) {
  ctx._senses ??= new Map();
  if (ctx._senses.has(frame)) return ctx._senses.get(frame);
  const r = readSense(frame, ctx);
  ctx._senses.set(frame, r);
  return r;
}
function readSense(frame, ctx) {
  const t = String(frame.text || '').toLowerCase(), ws = frameWords(frame);
  const subj = subjectNow(ctx);
  // 1 the Template
  if (ws.some(w => NODE_NOUNS.has(w)) || /\bin the template\b|\btemplate'?s?\b/.test(t)) return { sense: 'node', why: 'It names the Template (a node).' };
  if (frame.act === 'connect' || frame.act === 'disconnect') return { sense: 'node', why: 'Wires are in the Template.' };
  // 1b right after a Template change, a node's own name with one of its values (“change enhance look golden”)
  if ((subj?.kind === 'template' || subj?.kind === 'node') && ctx.template?.graph) {
    try {
      const g = ctx.template.graph(), types = ctx.template.types();
      const names = new Set(g.nodes.flatMap(n => String(types.get(n.type)?.name || '').toLowerCase().split(/[^a-z]+/)).filter(w => w.length > 2 && !RENDER_NOUNS.has(w) && !['the', 'and', 'with', 'from', 'view'].includes(w)));
      const named = ws.find(w => names.has(w));
      if (named && ws.some(w => PARAM_WORDS[w] || LOOK_NOUNS.has(w) || w === 'strength')) return { sense: 'node', why: `“${named}” is a node of the Template we just changed.` };
    } catch (e) { /* no Template yet */ }
  }
  // 2 a picture named
  const renderWord = ws.find(w => RENDER_NOUNS.has(w));
  if (renderWord) return { sense: 'render', why: `It names a picture (“${renderWord}”).` };
  if (['capture', 'render'].includes(frame.act) || frame.verb === 'render') return { sense: 'render', why: 'It asks for a render.' };
  // 3 asked to enhance / grade
  if (ENHANCE_VERBS.has(frame.verb) || frame.act === 'enhance' || frame.act === 'grade' || ENHANCE_PHRASES.test(t)) {
    if (VIEW_LOOK_WORDS.some(w => has(t, w))) return { sense: 'view', why: 'It asks to change the live view’s Look.' };
    return { sense: 'render', why: 'Enhancing or grading is done on a render.' };
  }
  // 4 the live view's Look panel
  if (VIEW_LOOK_WORDS.some(w => has(t, w))) return { sense: 'view', why: 'It names the 3D tab’s Look panel.' };
  // 4b “make the live view black and white”: a look for the live 3D view (not a time of day, not a camera view)
  if (/\b(live (3 ?d )?view|(3 ?d )?viewport|3 ?d view)\b/.test(t) && !/\b(top|side|front|back|bottom|perspective|ortho\w*|camera|zoom|orbit|frame)\b/.test(t)) {
    const l = lookNamed(t, { generic: false });
    if ((l && !['golden', 'night', 'enhance'].includes(l.key) || viewLookNamed(t)) && !lightWordIn(t)) return { sense: 'view', why: 'It asks for a look on the live 3D view.' };
  }
  // 5 the scene's light
  const lightWord = lightWordIn(t);
  if (lightWord || TIME_PREP.test(t)) return { sense: 'light', why: lightWord ? `It names the light (“${lightWord}”).` : 'A time of day (“at …”) is the light.' };
  // 6 things of the scene named
  if (frame.target && !pointsBack(frame) && ctx.K) {
    let r = null;
    try { r = ctx.targets ? ctx.targets(frame) : null; } catch (e) { r = null; }
    if (r?.ids?.length && !['selection', 'memory', 'none'].includes(r.how)) return { sense: 'objects', why: `It names objects of the scene (${r.label}).` };
  }
  // 7 “it” / nothing named: what the conversation is about
  if (pointsBack(frame) && subj) {
    const kind = subj.kind === 'template' ? 'node' : subj.kind;
    if (['render', 'node', 'light', 'objects', 'view'].includes(kind)) return { sense: kind, why: `“${frame.target?.raw?.join(' ') || 'it'}” is ${describeSubject(subj)}${subj.planned ? ' (made by the part before)' : ''}.` };
  }
  // 8 a Look panel preset only that panel has
  const vl = viewLookNamed(t);
  if (vl && /\blooks?\b|\bpresets?\b/.test(t) && !lookNamed(t, { generic: false })) return { sense: 'view', why: `“${vl.label}” is a preset of the Look panel.` };
  return { sense: null, why: '' };
}
export function describeSubject(s) {
  if (!s) return 'nothing yet';
  if (s.kind === 'render') return `the render${s.label ? ` “${s.label}”` : ''}`;
  if (s.kind === 'node') return `the ${s.label || 'node'} node`;
  if (s.kind === 'template') return 'the Template';
  if (s.kind === 'objects') return s.label || 'the objects we talked about';
  if (s.kind === 'light') return 'the light';
  if (s.kind === 'view') return 'the view';
  if (s.kind === 'setting') return s.label ? `the setting “${s.label}”` : 'the setting';
  return s.kind;
}

// ------------------------------------------------------------------ the render look and its strength
// the look a frame asks for: from "look to X" / "X look" first, then any look named in its text
export function renderLookOf(frame) {
  const p = frame.params?.look;
  if (p?.text) {
    // (“black and white look”: the look param is only “white”, the whole name is in the text)
    const whole = lookNamed(frame.text);
    if (whole?.specific && String(whole.word).includes(String(p.text).toLowerCase().trim()) && whole.word.length > String(p.text).trim().length) return whole.key;
    const l = lookNamed(p.text) || lookNamed(p.text + ' look'); if (l) return l.key;
  }
  const l = lookNamed(frame.text);
  return l ? l.key : null;
}
// all the looks named, best first (to tell a look from a plain change such as "warmer")
export function renderLooksOf(frame) { return looksNamed(frame.text); }
// the strength a frame gives the look: "strength 1.5", "intensity 0.8", "at 150 %", "a bit" (0..2)
export function strengthOf(frame) {
  const p = frame.params?.strength;
  if (p && p.num != null) {
    // the look's strength is 0..2 (1 = as made): “1.5” as is, “150 %” / “150” a share of 100, “5” the most
    let v = +p.num;
    if (p.unit === '%' || p.unit === 'percent' || v > 10) v = v / 100;
    return { value: Math.max(0, Math.min(2, +v.toFixed(3))), how: `strength ${p.raw}` };
  }
  const t = String(frame.text || '').toLowerCase();
  // “at 50 %” with a look named (not “20 % warmer”, which is how much warmer)
  const pct = (frame.values || []).find(v => v.unit === '%' && (v.mode !== 'by' || new RegExp(`\\bat\\s+${v.num}\\s*%`).test(t)));
  if (pct && renderLookOf(frame) && !(frame.comparatives || []).length) return { value: Math.max(0, Math.min(2, pct.num / 100)), how: `${pct.num} %` };
  // “airy 1.5”, “with golden at 0.8”: a plain number right after the look's name is its strength
  const bare = (frame.values || []).find(v => !v.unit && v.num > 0 && v.num <= 2), lw = bare && lookNamed(frame.text)?.word;
  if (bare && lw && new RegExp(`\\b${lw.replace(/[^a-z ]/gi, '').replace(/ /g, '\\s+')}(?:\\s+look)?\\s+(?:at\\s+|with\\s+|of\\s+|to\\s+)?${String(bare.raw).replace(/[.]/g, '\\.')}(?![\\d.])`, 'i').test(t)) return { value: bare.num, how: `${lw} ${bare.raw}` };
  // (“improve it a bit”: how strong the look is; “a bit brighter” is how much brighter, not the look's strength)
  if (frame.amount != null && !(frame.comparatives || []).length) return { value: Math.max(0.05, Math.min(2, frame.amount / 0.3)), how: 'how much you said' };
  // (“make the colours stronger” is more colour, not a stronger look; “the shadows darker” is the shadows)
  if ((frame.target?.words || []).some(w => /^(colou?rs?|shadows?|highlights?|contrast|saturation)$/.test(w))) return null;
  const c = (frame.comparatives || []).find(x => x.concept === 'strength');
  // (“50 % stronger” is × 1.5, “20 % weaker” × 0.8)
  const by = (frame.values || []).find(v => v.unit === '%' && v.mode === 'by');
  if (c && by) return { factor: Math.max(0.05, 1 + (c.dir > 0 ? 1 : -1) * by.num / 100), how: `${by.num} % ${c.word}` };
  // (“a bit stronger” ≈ × 1.2, “a lot stronger” more)
  if (c && frame.amount != null) { const k = 1 + 0.4 * Math.max(0.25, Math.min(2, frame.amount / 0.3)); return { factor: c.dir > 0 ? k : 1 / k, how: `${c.word} (how much you said)` }; }
  if (c) return { factor: c.dir > 0 ? 1.4 : 1 / 1.4, how: c.word };
  // “less strong”, “not so intense”, “more intense”, “tone it down”
  if (/\b(less|not (so|as|that)|too)\s+(strong|intense|heavy|powerful|much)\b|\b(weaker|milder|subtler|tone (it|that|this) down|tone down|dial (it )?back)\b/.test(t)) return { factor: 1 / 1.4, how: 'weaker' };
  if (/\b(more|extra|even more)\s+(strong|intense|powerful)\b|\b(intensify|stronger|harder)\b/.test(t)) return { factor: 1.4, how: 'stronger' };
  return null;
}

export { LOOK_NAMES, LOOKS };
