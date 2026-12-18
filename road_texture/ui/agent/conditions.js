// Rule-based conditions & state checks for the agent:
// 1. splitCondition(text) splits "if / when / unless ... otherwise ..."
// 2. readStatement(text, ctx) parses statements ("it is night", "the tower is taller than 10 m", "is it red?")
// 3. checkStatement(st, ctx) evaluates the parsed statement against the live program state
// Must NOT import brain.js (to avoid circular imports).

import * as L from './lexicon.js';

function rgbToHsl(hex) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
  return [h, s, l];
}

export const CHECKABLE =
  'I can check: time of day (day, night, dawn, golden hour, dark), sun or street lights (on/off), ' +
  'selection (anything selected / N selected), object exists / visible / hidden / selected, ' +
  'object colour (red, blue, green…), object size ("taller than 10 m", "bigger than the house"), ' +
  'active features (fps, heat, meshlets, walk sim), and settings/switches ("fog is on", "exposure > 1.2").';

const POLITE_RE = /(?:,?\s*\b(?:if possible|if you can|if you could|if needed|if necessary|when you are ready|when ready|if you like|if you want|if you do not mind)\b\s*,?)/gi;

const ACTION_VERBS = '(?:turn|switch|make|set|change|adjust|hide|show|isolate|select|deselect|frame|focus|zoom|orbit|pan|move|put|place|drop|snap|align|arrange|rotate|turn|spin|scale|resize|grow|shrink|delete|remove|duplicate|copy|clone|instance|array|mirror|replace|paint|color|colour|enable|disable|open|close|press|click|run|start|stop|reset|clear|undo|repeat|render|capture|save|export|add|create|give|tell|ask)';

function cleanSpaces(s) {
  return String(s || '').replace(/\s+/g, ' ').replace(/^\s*[,;]+\s*|\s*[,;]+\s*$/g, '').trim();
}

function splitElse(body) {
  // (not “anything else”, “someone else”, “what else”)
  const m = body.match(/\b(?:otherwise|or\s+else|(?<!\b(?:any|some|no|every)(?:thing|one|body|where)\s+|\bwhat\s+)else|if\s+not)\b\s*,?\s*/i);
  if (!m) return { then: cleanSpaces(body), elsePart: null };
  return {
    then: cleanSpaces(body.slice(0, m.index)),
    elsePart: cleanSpaces(body.slice(m.index + m[0].length)) || null,
  };
}

// Finds the split point in "if the house is red make it blue" when there is no comma or "then".
function splitNoComma(rest) {
  // first look for explicit " then "
  const mThen = rest.match(/\s*,?\s*\bthen\b\s+/i);
  if (mThen) return [cleanSpaces(rest.slice(0, mThen.index)), cleanSpaces(rest.slice(mThen.index + mThen[0].length))];
  // split at comma if the left side looks like a condition and right looks like an action
  const mComma = rest.match(/^([^,]+?),\s*(.+)$/);
  if (mComma) return [cleanSpaces(mComma[1]), cleanSpaces(mComma[2])];
  // no comma, no "then": scan for action verb after condition predicate
  const rx = new RegExp(`\\s+(?=${ACTION_VERBS}\\b)`, 'gi');
  let m;
  while ((m = rx.exec(rest))) {
    const left = rest.slice(0, m.index).trim();
    const right = rest.slice(m.index).trim();
    if (!left || !right) continue;
    // don't split inside "is set to", "turn on" if "turn" isn't preceded by predicate
    if (/\b(?:is|are|was|were|be|been|has|have|not|no)\s*$/i.test(left)) continue;
    // condition should at least look like a clause (has a verb/state/adj/noun before action verb)
    if (left.split(/\s+/).length >= 2) return [left, right];
  }
  return null;
}

// condition, then-part and else-part of what follows “if” (the else part is taken off first, so a comma before
// “otherwise” does not end the condition: “if the house is red make it blue, otherwise make it green”)
function condParts(body) {
  const es = splitElse(body);
  if (es.elsePart) {
    const p = splitNoComma(es.then);
    if (p && p[1]) return { cond: p[0], then: p[1], elsePart: es.elsePart };
    // nothing to do when it holds, only otherwise: “if it is night, otherwise make it night”
    if (es.then) return { cond: es.then, then: '', elsePart: es.elsePart };
  }
  const p = splitNoComma(body);
  if (!p) return null;
  const { then, elsePart } = splitElse(p[1]);
  return then ? { cond: p[0], then, elsePart } : null;
}

// “if the sun is on, turn it off”: “it” is the sun (or the lamps, the fps counter …), which is no scene object,
// so a plain switch on a pronoun is said with its name. Objects are left to the plan (it takes the condition's objects).
const COND_THINGS = /\b((?:the\s+)?(?:sun(?:light)?|street\s*(?:lamps?|lights?)|lamps|fps\s+(?:counter|meter|overlay)|frame\s+cost\s+view|frame\s*rate\s+counter|heat\s*map|meshlets|walk\s+simulation))\s+(?:is|are)\b/gi;
function subjectFor(cond, part) {
  if (!part) return part;
  const ms = [...String(cond || '').matchAll(COND_THINGS)];
  if (!ms.length) return part;
  let noun = ms[ms.length - 1][1].trim();
  if (!/^the\s/i.test(noun)) noun = 'the ' + noun;
  const rx = /^((?:turn|switch|put)\s+)(it|them)(\s+(?:on|off|back\s+on|back\s+off))$|^((?:turn|switch)\s+(?:on|off)\s+|enable\s+|disable\s+|hide\s+|show\s+)(it|them)$/i;
  const m = part.match(rx);
  if (!m) return part;
  return m[1] ? m[1] + noun + m[3] : m[4] + noun;
}

export function splitCondition(text) {
  let s = String(text || '').trim().replace(/\s*[.]+\s*$/, '').trim();
  if (!s) return null;

  // Politeness phrases like "if possible", "when ready"
  const withoutPolite = cleanSpaces(s.replace(POLITE_RE, ' '));
  if (!withoutPolite) return null;

  // Rewrites: "tell me if / whether X", "check if X", "see if X", "do you know if X" -> "is X?"
  const mAsk = withoutPolite.match(/^(?:(?:please\s+|can you\s+|could you\s+)?(?:tell me|let me know|inform me|check|see|find out|do you know))\s+(?:if|whether)\s+(.+?)\??$/i);
  if (mAsk) {
    const inner = mAsk[1].trim();
    let q = inner;
    if (!/^(is|are|do|does|did|has|have|there)\b/i.test(inner)) {
      const mBe = inner.match(/^(.+?)\s+(is|are|was|were)\s+(.+)$/i);
      const mHas = inner.match(/^(.+?)\s+(has|have)\s+(.+)$/i);
      if (mBe) q = `${mBe[2]} ${mBe[1]} ${mBe[3]}`;
      else if (mHas) q = `${mHas[2].toLowerCase() === 'has' ? 'does' : 'do'} ${mHas[1]} have ${mHas[3]}`;
      else q = `is ${inner}`;
    }
    return { rewriteQuestion: q + '?' };
  }

  // Strip leading polite/framing words before conditional splitting ("please if ...", "could you if ...", "go ahead and if ...")
  const condBody = cleanSpaces(withoutPolite.replace(/^(?:(?:please|kindly|just|ok|okay|so|now|go\s+ahead(?:\s+and)?|(?:can|could|would|will)\s+you(?:\s+please)?)\b\s*,?\s*)+/i, ''));
  if (!condBody) return null;

  // Never split real questions ("when does sun rise?", "tell me when it is night", "what is red?")
  if (/\?$/.test(condBody) || /^(?:what|which|who|whom|whose|where|why|how|is|are|does|do|did|tell me when|ask)\b/i.test(condBody)) {
    return null;
  }

  const KW = '(?:only\\s+if|as\\s+long\\s+as|provided(?:\\s+that)?|in\\s+case|whenever|unless|if|when)';

  // 1. Pre-steps before a conditional: "select the tower, then if it is taller than 10 m frame it"
  const mPre = condBody.match(new RegExp(`^(.+?)\\s*(?:[,;]\\s*(?:then\\s+|and\\s+)?|\\b(?:and\\s+then|then|and)\\s+)(${KW})\\s+(.+)$`, 'i'));
  if (mPre) {
    const pre = cleanSpaces(mPre[1]);
    const kw = mPre[2].toLowerCase();
    const body = mPre[3];
    const parts = condParts(body);
    if (parts && pre) {
      const { then, elsePart } = parts;
      if (then) {
        return {
          pre,
          cond: { text: parts.cond, negate: /^unless$/.test(kw) },
          then: subjectFor(parts.cond, then),
          else: subjectFor(parts.cond, elsePart),
        };
      }
    }
  }

  // 2. Leading conditional: "if it's night, turn the lights on" / "unless the house is red hide it otherwise frame it"
  const mLead = condBody.match(new RegExp(`^(${KW})\\s+(.+)$`, 'i'));
  if (mLead) {
    const kw = mLead[1].toLowerCase();
    const parts = condParts(mLead[2]);
    if (parts) {
      const { then, elsePart } = parts;
      if (then || elsePart) {
        return {
          pre: null,
          cond: { text: parts.cond, negate: /^unless$/.test(kw) },
          then: subjectFor(parts.cond, then),
          else: subjectFor(parts.cond, elsePart),
        };
      }
    }
  }

  // 3. Trailing conditional: "turn the lights on if it is night" / "hide the bench unless it is selected otherwise frame it"
  const mTrail = condBody.match(new RegExp(`^(.+?)\\s*,?\\s*\\b(${KW})\\b\\s+(.+)$`, 'i'));
  if (mTrail) {
    const preBody = cleanSpaces(mTrail[1]);
    const kw = mTrail[2].toLowerCase();
    const tail = mTrail[3];
    const { then: condOnly, elsePart } = splitElse(tail);
    // (“turn on the render when still”: “when still” is part of a control's name; a condition reads as one)
    const clauseLike = /\b(is|are|was|were|be|been|has|have|had|gets?|becomes?|turns?|does|do|did|can|could|will|would|i|you|we|they|it's|there's|selected|visible|hidden|night|day|dark|dawn|dusk|morning|evening|sunset|sunrise|noon|golden|ready|done|finished|not|no)\b/i.test(condOnly);
    if (preBody && condOnly && clauseLike && !/^\s*(?:to|for)\b/i.test(condOnly)) {
      return {
        pre: null,
        cond: { text: condOnly, negate: /^unless$/.test(kw) },
        then: preBody,
        else: elsePart,
      };
    }
  }

  return null;
}

// ================================================================== helpers for reading scene & colour
export function boxGap(a, b) {
  if (!a || !b) return Infinity;
  let d2 = 0;
  for (const ax of ['x', 'y', 'z']) {
    if (a.max[ax] < b.min[ax]) d2 += (b.min[ax] - a.max[ax]) ** 2;
    else if (b.max[ax] < a.min[ax]) d2 += (a.min[ax] - b.max[ax]) ** 2;
  }
  return Math.sqrt(d2);
}

export function toHex(c) {
  if (!c) return null;
  if (Array.isArray(c) && c.length >= 3) {
    const scale = c.slice(0, 3).every(v => v <= 1) && c.some(v => v > 0 && v < 1) ? 255 : 1;
    return '#' + c.slice(0, 3).map(v => Math.max(0, Math.min(255, Math.round(v * scale))).toString(16).padStart(2, '0')).join('');
  }
  const s = String(c).trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
  const m = s.match(/(\d+)\D+(\d+)\D+(\d+)/);
  if (m) return '#' + [m[1], m[2], m[3]].map(n => Math.max(0, Math.min(255, +n)).toString(16).padStart(2, '0')).join('');
  return null;
}

export function colorFamily(hex) {
  const hStr = toHex(hex);
  if (!hStr) return null;
  const [h, s, l] = rgbToHsl(hStr);
  if (l < 0.14) return 'black';
  if (s < 0.12 && l > 0.86) return 'white';
  if (s < 0.14) return 'grey';
  const deg = h * 360;
  if (deg < 70 && l > 0.72 && s < 0.65) return 'beige';
  if (deg >= 340 || deg < 15) {
    if (l > 0.72 || (s < 0.45 && l > 0.58)) return 'pink';
    if (l < 0.36 && s < 0.65) return 'brown';
    return 'red';
  }
  if (deg < 42) return l < 0.44 ? 'brown' : 'orange';
  if (deg < 70) return l < 0.42 ? 'olive' : 'yellow';
  if (deg < 165) return (deg < 90 && (s < 0.55 || l < 0.4)) ? 'olive' : 'green';
  if (deg < 200) return 'cyan';
  if (deg < 260) return 'blue';
  return deg >= 300 && l > 0.58 ? 'pink' : 'purple';
}

function hexRgb(h) {
  const n = parseInt(String(h).slice(1), 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
function rgbDist(a, b) {
  if (!a || !b) return Infinity;
  const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
  return Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db) / 3;
}

const GENERIC_NOUNS = new Set(['the', 'a', 'an', 'this', 'that', 'these', 'those', 'my', 'object', 'objects', 'thing', 'things', 'item', 'items', 'layer', 'model', 'mesh', 'scene']);

export function findLayers(phrase, ctx, opt = {}) {
  const K = ctx?.K;
  if (!K) return [];
  const all = K.layers().filter(l => l && l.id);
  const byId = new Map(all.map(l => [l.id, l]));
  const raw = String(phrase || '').toLowerCase().replace(/[?!.,'"]+$/g, '').trim();
  const clean = raw.replace(/^(?:the|a|an|this|that)\s+/i, '').trim();

  if (!clean || /^(it|them|that|this|that one|the object)$/.test(raw)) {
    const f = (ctx.planFocus?.length ? ctx.planFocus : ctx.memory?.focus || []).filter(id => byId.has(id));
    if (f.length) return f.map(id => byId.get(id)).filter(Boolean);
    const sel = (K.sceneAPI?.selectedIds || []).filter(id => byId.has(id));
    if (sel.length) return sel.map(id => byId.get(id)).filter(Boolean);
    return [];
  }
  if (/^(selected|the selected(?: objects?)?|selection)$/.test(raw)) {
    return (K.sceneAPI?.selectedIds || []).map(id => byId.get(id)).filter(Boolean);
  }
  if (/^(anything|something|objects?|things?|everything|any object)$/.test(clean)) {
    return opt.includeHidden ? all : all.filter(l => l.visible !== false);
  }
  const ws = clean.split(/[^a-z0-9]+/).filter(w => w && !GENERIC_NOUNS.has(w));
  if (!ws.length) return [];
  const scored = [];
  for (const l of all) {
    const nameL = String(l.name || '').toLowerCase();
    if (nameL === clean) { scored.push({ l, s: 2 }); continue; }
    const lw = l._agWords || nameL.split(/[^a-z0-9]+/).filter(Boolean);
    let hits = 0;
    for (const w of ws) {
      if (lw.includes(w)) hits += 1;
      else if (w.length >= 3 && lw.some(x => x.startsWith(w) || (x.length >= 3 && w.startsWith(x)))) hits += 0.6;
    }
    const s = hits / ws.length;
    if (s >= 0.6) scored.push({ l, s });
  }
  if (!scored.length) return [];
  const best = Math.max(...scored.map(x => x.s));
  return scored.filter(x => x.s >= best - 0.15).map(x => x.l);
}

export function layerSize(layer, ctx) {
  const b = ctx?.K?.boxOf?.(layer.id);
  if (!b || !ctx.K.THREE) return null;
  const sz = b.getSize(new ctx.K.THREE.Vector3());
  return {
    height: sz.y, tall: sz.y, high: sz.y,
    width: sz.x, wide: sz.x,
    depth: sz.z, length: sz.z, long: sz.z, deep: sz.z,
    size: Math.max(sz.x, sz.y, sz.z), big: Math.max(sz.x, sz.y, sz.z), large: Math.max(sz.x, sz.y, sz.z), small: Math.max(sz.x, sz.y, sz.z),
    volume: sz.x * sz.y * sz.z,
  };
}

function parseLengthNum(numStr, unitStr) {
  const v = Number(numStr);
  if (Number.isNaN(v)) return null;
  const u = (unitStr || 'm').toLowerCase();
  const entry = L.UNITS[u];
  return entry && entry[0] === 'length' ? v * entry[1] : v;
}

// ================================================================== read & check statements
function normCond(s) {
  return String(s || '')
    .replace(/[\u2018\u2019]/g, "'")   // (“it’s night”: a typed curly apostrophe)
    .trim()
    .replace(/^(?:(?:please|kindly|just|ok|okay|so|now|go\s+ahead(?:\s+and)?|(?:can|could|would|will)\s+you(?:\s+(?:please|tell\s+me))?|tell\s+me)\b\s*,?\s*)+/i, '')
    .replace(/[?!.]+$/g, '')
    // (“is it night yet?”, “is the fog on right now?”: the time words add nothing to check)
    .replace(/\s+(?:yet|already|now|right\s+now|at\s+the\s+moment|currently|at\s+present)\s*$/i, '')
    .replace(/\bcan't\b/gi, 'can not')
    .replace(/\bisn't\b/gi, 'is not')
    .replace(/\baren't\b/gi, 'are not')
    .replace(/\bdoesn't\b/gi, 'does not')
    .replace(/\bdon't\b/gi, 'do not')
    .replace(/\bhasn't\b/gi, 'has not')
    .replace(/\bhaven't\b/gi, 'have not')
    .replace(/\bit's\b/gi, 'it is')
    .replace(/\bthat's\b/gi, 'that is')
    .replace(/\bthere's\b/gi, 'there is')
    .replace(/\bcolou?r\s+is\b/gi, 'is')
    .replace(/\s+/g, ' ')
    .trim();
}

export function readStatement(text, ctx) {
  const s = normCond(text);
  if (!s) return null;

  // Compound statements ("X and Y", "X or Y") — only when each side reads cleanly
  for (const op of ['and', 'or']) {
    const rx = new RegExp(`\\s+\\b${op}\\b\\s+`, 'i');
    if (rx.test(s)) {
      const parts = s.split(rx).map(x => x.trim()).filter(Boolean);
      if (parts.length === 2) {
        const a = readStatement(parts[0], ctx);
        const b = readStatement(parts[1], ctx);
        if (a && b) return { kind: 'compound', op, a, b, text: s };
      }
    }
  }

  // Explicit leading negation in statement ("not night")
  const mLeadNot = s.match(/^not\s+(.+)$/i);
  if (mLeadNot) {
    const inner = readStatement(mLeadNot[1], ctx);
    if (inner) return { kind: 'not', inner, text: s };
  }

  // Strip leading yes/no question inversion: "is the house red" -> "the house is red", "is it night" -> "it is night",
  // "are there trees" -> "there are trees", "is there a tower" -> "there is a tower", "does the scene have a tower" -> "the scene has a tower"
  let stmt = s;
  let wasQuestion = false;
  if (/^(is|are)\s+there\b/i.test(stmt)) {
    stmt = stmt.replace(/^(is|are)\s+there\b/i, (_, v) => `there ${v.toLowerCase()}`);
    wasQuestion = true;
  } else if (/^does\s+(.+?)\s+have\s+(.+)$/i.test(stmt)) {
    stmt = stmt.replace(/^does\s+(.+?)\s+have\s+(.+)$/i, '$1 has $2');
    wasQuestion = true;
  } else if (/^do\s+(.+?)\s+have\s+(.+)$/i.test(stmt)) {
    stmt = stmt.replace(/^do\s+(.+?)\s+have\s+(.+)$/i, '$1 have $2');
    wasQuestion = true;
  } else if (/^(?:is|are)\s+(.+)$/i.test(stmt) && !/^it\s+is\b/i.test(stmt)) {
    // e.g. "is it night" / "is the garage red" / "is meshlet enabled" / "is the tower taller than the house"
    const m = stmt.match(/^(is|are)\s+(.+)$/i);
    const v = m[1].toLowerCase();
    const rest = m[2];
    if (/^(not\s+)?(?:night|day|dawn|dark|daytime|nighttime|golden(?:\s+hour)?|dusk|evening|sunset|sunrise|morning)\b/i.test(rest)) {
      stmt = `it ${v} ${rest}`;
    } else {
      // Split before predicate: "the tower taller than 10 m", "the house dark red", "the fog on", "anything selected"
      const mPred = rest.match(/^(.+?)\s+(not\s+)?((?:visible|hidden|selected|deleted|on|off|enabled|disabled|active|running|lit|dark|night|day|dawn|golden(?:\s+hour)?|taller|higher|shorter|wider|narrower|longer|deeper|bigger|larger|smaller|greater|less|above|below|over|under|equal).*)$|^(.+?)\s+(not\s+)?((?:(?:dark|light|pale|bright|deep|vivid|soft|pastel|off)\s+)?[a-z-]+)$/i);
      if (mPred) {
        if (mPred[1]) stmt = `${mPred[1]} ${v} ${mPred[2] || ''}${mPred[3]}`;
        else stmt = `${mPred[4]} ${v} ${mPred[5] || ''}${mPred[6]}`;
      } else {
        stmt = `${rest} ${v}`;
      }
    }
    wasQuestion = true;
  }

  // Inline "is not" / "are not" / "does not" normalization inside stmt
  let negate = false;
  const negMatch = stmt.match(/\b(is|are|does|do)\s+not\s+/i);
  if (negMatch) {
    negate = true;
    stmt = stmt.replace(/\b(is|are|does|do)\s+not\s+/i, (_, v) => `${v === 'does' || v === 'do' ? '' : v + ' '}`).replace(/\s+/g, ' ').trim();
  }
  const wrap = st => (negate ? { kind: 'not', inner: st, text: s } : st);

  // 1. Time of day: "it is night", "time is golden hour", "it is dark", "day", "night"
  const mTime = stmt.match(/^(?:(?:the\s+)?(?:time(?:\s+of\s+day)?|light(?:ing)?|sky|it)\s+is\s+|at\s+)?(night|nighttime|midnight|blue\s+hour|dark|day|daytime|daylight|noon|morning|afternoon|dawn|sunrise|dusk|golden(?:\s+hour)?|sunset|evening)$/i);
  if (mTime) {
    const w = mTime[1].toLowerCase();
    const expected = w === 'dark' ? ['night', 'dawn']
      : /^(night|nighttime|midnight|blue\s+hour)$/.test(w) ? ['night']
      : /^(dawn|sunrise|dusk)$/.test(w) ? ['dawn']
      : /^(golden(?:\s+hour)?|sunset|evening)$/.test(w) ? ['golden']
      : ['day'];
    return wrap({ kind: 'time', word: w, expected, text: s });
  }

  // 2. Selection checks: "something/anything is selected", "nothing is selected", "the tower is selected", "2 objects are selected"
  if (/^(?:nothing|none)\s+is\s+selected$/i.test(stmt) || /^no\s+(?:objects?|things?)\s+(?:is|are)\s+selected$/i.test(stmt)) {
    return wrap({ kind: 'selection', count: 0, cmp: '==', text: s });
  }
  if (/^(?:something|anything|(?:an?\s+)?object|there\s+is\s+(?:a\s+)?selection)\s+(?:is\s+)?selected$/i.test(stmt) || /^(?:there\s+is\s+)?a\s+selection$/i.test(stmt)) {
    return wrap({ kind: 'selection', count: 1, cmp: '>=', text: s });
  }
  const mSelN = stmt.match(/^(\d+)\s+(?:objects?|things?|items?)\s+(?:is|are)\s+selected$/i);
  if (mSelN) {
    return wrap({ kind: 'selection', count: +mSelN[1], cmp: '==', text: s });
  }

  // 3. Exists: "there is a tower", "there are trees", "the scene has a bench", "the house exists"
  const mExists = stmt.match(/^(?:there\s+(?:is|are)|(?:the\s+)?scene\s+has)\s+(?:an?\s+|any\s+|some\s+)?(.+?)(?:\s+in\s+(?:the\s+)?scene)?$/i)
    || stmt.match(/^(.+?)\s+exists?$/i);
  if (mExists && !/\bselected\b/i.test(stmt)) {
    return wrap({ kind: 'exists', target: mExists[1].trim(), text: s });
  }

  // 4. Sun & street lamps on/off
  const mLightSwitch = stmt.match(/^(?:the\s+)?(sun|sunlight|sunshine|street\s*lamps?|street\s*lights?|lamps?|lights?)\s+(?:is|are)\s+(on|off|lit|working|enabled|disabled|active)$/i);
  if (mLightSwitch) {
    const isSun = /^sun/i.test(mLightSwitch[1]);
    const wantOn = !/^(off|disabled)$/i.test(mLightSwitch[2]);
    return wrap({ kind: isSun ? 'sun' : 'lamps', wantOn, text: s });
  }

  // 5. Features: fps, heat, meshlets, walk sim
  const mFeat = stmt.match(/^(?:the\s+)?(fps(?:\s+(?:meter|counter|overlay|display))?|frame\s*rate(?:\s+counter)?|frame\s+cost(?:\s+view)?|heat(?:\s*map)?|fps\s+heat|meshlets?|nanite|walk(?:\s+sim(?:ulation)?)?|first\s*person|fps\s+walk)\s+(?:is|are)\s+(on|off|enabled|disabled|active|running)$/i);
  if (mFeat) {
    const fw = mFeat[1].toLowerCase();
    const feat = /meshlet|nanite/.test(fw) ? 'meshlets' : /heat|cost/.test(fw) ? 'heat' : /walk|first|person/.test(fw) ? 'walk' : 'fps';
    const wantOn = !/^(off|disabled)$/i.test(mFeat[2]);
    return wrap({ kind: 'feature', feat, wantOn, text: s });
  }

  // 6. Object state: "the tower is visible / hidden / selected / deleted"
  const mObjState = stmt.match(/^(.+?)\s+(?:is|are)\s+(visible|shown|hidden|invisible|selected|deleted|gone|missing)$/i);
  if (mObjState) {
    const target = mObjState[1].trim();
    const stWord = mObjState[2].toLowerCase();
    const state = /^(visible|shown)$/.test(stWord) ? 'visible' : /^(hidden|invisible)$/.test(stWord) ? 'hidden' : stWord === 'selected' ? 'selected' : 'deleted';
    if (findLayers(target, ctx, { includeHidden: true }).length || state === 'deleted' || /^(it|them|this|that)$/i.test(target)) {
      return wrap({ kind: 'objState', target, state, text: s });
    }
  }

  // 7a. Size against a number said with the measure after it: "the garage is over 5 m wide", "the tower is at least 10 m tall"
  const mSzNum = stmt.match(/^(.+?)\s+(?:is|are)\s+(over|more\s+than|above|greater\s+than|at\s+least|under|less\s+than|below|at\s+most|no\s+more\s+than)\s+([-+]?\d+(?:[.,]\d+)?)\s*([a-z]*)\s+(tall|high|wide|long|deep|big|large|across)$/i);
  if (mSzNum) {
    const left = mSzNum[1].trim(), rel = mSzNum[2].toLowerCase().replace(/\s+/g, ' ');
    const unit = L.UNITS[(mSzNum[4] || 'm').toLowerCase()];
    if ((!mSzNum[4] || (unit && unit[0] === 'length')) && (findLayers(left, ctx, { includeHidden: true }).length || /^(it|them|this|that)$/i.test(left))) {
      const w = mSzNum[5].toLowerCase();
      const dim = /^(tall|high)$/.test(w) ? 'height' : w === 'wide' ? 'width' : /^(long|deep)$/.test(w) ? 'depth' : 'size';
      const dir = /^(under|less than|below|at most|no more than)$/.test(rel) ? -1 : 1;
      const val = parseLengthNum(mSzNum[3].replace(',', '.'), mSzNum[4] || 'm');
      if (val != null) return wrap({ kind: 'objSizeNum', target: left, dim, dir, eqOk: /^(at least|at most|no more than)$/.test(rel), val, rawRight: mSzNum[3] + (mSzNum[4] ? ' ' + mSzNum[4] : ''), text: s });
    }
  }

  // 7. Size comparison: "the tower is taller than 10 m", "the tower is taller than the house", "it is bigger than 5 m"
  const mCmp = stmt.match(/^(.+?)\s+(?:is|are)\s+(taller|higher|shorter|wider|narrower|longer|deeper|bigger|larger|smaller|greater|more|above|over|less|fewer|under|below)\s+(?:than|to|as)?\s*(.+)$/i)
    || stmt.match(/^(.+?)\s*(>=|<=|==|>|<)\s*(.+)$/);
  if (mCmp) {
    const left = mCmp[1].trim();
    const rel = mCmp[2].toLowerCase();
    const right = mCmp[3].trim();
    const numM = right.match(/^([-+]?\d+(?:[.,]\d+)?)\s*([a-z%°]*)$/i);

    // First check if left is an object
    const leftLayers = findLayers(left, ctx, { includeHidden: true });
    if (leftLayers.length && /^(taller|higher|shorter|wider|narrower|longer|deeper|bigger|larger|smaller|>|<|>=|<=)$/.test(rel)) {
      const dim = /^(taller|higher|shorter)$/.test(rel) ? 'height'
        : /^(wider|narrower)$/.test(rel) ? 'width'
        : /^(longer|deeper)$/.test(rel) ? 'depth'
        : 'size';
      const dir = /^(shorter|narrower|smaller|<|<=)$/.test(rel) ? -1 : 1;
      const eqOk = /^(>=|<=)$/.test(rel);
      if (numM) {
        const val = parseLengthNum(numM[1].replace(',', '.'), numM[2]);
        if (val != null) return wrap({ kind: 'objSizeNum', target: left, dim, dir, eqOk, val, rawRight: right, text: s });
      } else {
        const rightLayers = findLayers(right, ctx, { includeHidden: true });
        if (rightLayers.length) return wrap({ kind: 'objSizeObj', target: left, other: right, dim, dir, eqOk, text: s });
      }
    }

    // Otherwise check numeric control comparison ("exposure is above 1", "exposure > 1.2")
    if (numM && ctx?.K?.controlsFor) {
      const val = parseFloat(numM[1].replace(',', '.'));
      const ws = left.toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !L.STOP.has(w));
      const res = ws.length ? ctx.K.controlsFor(ws, { limit: 1 }) : [];
      if (res.length && res[0].cover >= 0.6) {
        const dir = /^(less|fewer|under|below|smaller|<|<=)$/.test(rel) ? -1 : /^(==|=)$/.test(rel) ? 0 : 1;
        return wrap({ kind: 'ctlNum', ctlId: res[0].ctl.id, ctlLabel: res[0].ctl.label, dir, eqOk: /^(>=|<=|==|=)$/.test(rel), val, text: s });
      }
    }
  }

  // 8. Object colour: "the house is red", "the garage is dark blue", "it is red"
  const mColor = stmt.match(/^(.+?)\s+(?:is|are)\s+((?:dark|light|pale|bright|deep)?\s*[a-z]+(?:\s+[a-z]+)?)$/i);
  if (mColor) {
    const target = mColor[1].trim();
    const cw = mColor[2].trim().toLowerCase();
    const cWords = cw.split(/\s+/);
    const baseColor = L.COLORS[cw] ? cw : L.COLORS[cWords[cWords.length - 1]] ? cWords[cWords.length - 1] : null;
    if (baseColor) {
      const hex = L.COLORS[cw] || L.COLORS[baseColor];
      const layers = findLayers(target, ctx, { includeHidden: true });
      if (layers.length || /^(it|them|this|that)$/i.test(target)) {
        return wrap({ kind: 'objColor', target, colorWord: cw, colorHex: hex, text: s });
      }
    }
  }

  // 9. Switch / setting control state: "the fog is on", "shadows are off", "bloom is enabled"
  const mCtlBool = stmt.match(/^(?:the\s+)?(.+?)\s+(?:is|are)\s+(on|off|enabled|disabled|active|checked|unchecked)$/i);
  if (mCtlBool && ctx?.K?.controlsFor) {
    const ws = mCtlBool[1].toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !L.STOP.has(w));
    const res = ws.length ? ctx.K.controlsFor(ws, { limit: 1 }) : [];
    if (res.length && res[0].cover >= 0.6) {
      const wantOn = !/^(off|disabled|unchecked)$/i.test(mCtlBool[2]);
      return wrap({ kind: 'ctlBool', ctlId: res[0].ctl.id, ctlLabel: res[0].ctl.label, wantOn, text: s, wasQuestion });
    }
  }

  // 10. Value equals comparison on a control ("sun strength is 100")
  const mCtlEq = stmt.match(/^(?:the\s+)?(.+?)\s+(?:is|equals?|=)\s+([-+]?\d+(?:[.,]\d+)?)\s*(%|m|px)?$/i);
  if (mCtlEq && ctx?.K?.controlsFor) {
    const ws = mCtlEq[1].toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !L.STOP.has(w));
    const res = ws.length ? ctx.K.controlsFor(ws, { limit: 1 }) : [];
    if (res.length && res[0].cover >= 0.6) {
      return wrap({ kind: 'ctlNum', ctlId: res[0].ctl.id, ctlLabel: res[0].ctl.label, dir: 0, eqOk: true, val: parseFloat(mCtlEq[2].replace(',', '.')), text: s });
    }
  }

  return null;
}

export function checkStatement(st, ctx) {
  if (!st) return { known: false, value: false, says: 'I cannot read that condition.', ids: [] };
  const K = ctx?.K;
  const timeNow = document.querySelector('[data-time3d][aria-pressed="true"]')?.dataset.time3d || 'day';
  const timeLabel = { dawn: 'dawn', golden: 'golden hour', day: 'day', night: 'night' }[timeNow] || timeNow;

  if (st.kind === 'not') {
    const inner = checkStatement(st.inner, ctx);
    if (!inner.known) return inner;
    return { known: true, value: !inner.value, says: inner.says, ids: inner.ids };
  }

  if (st.kind === 'compound') {
    const a = checkStatement(st.a, ctx);
    const b = checkStatement(st.b, ctx);
    if (!a.known || !b.known) return { known: false, value: false, says: a.known ? b.says : a.says, ids: [...(a.ids || []), ...(b.ids || [])] };
    const value = st.op === 'and' ? (a.value && b.value) : (a.value || b.value);
    return { known: true, value, says: `${a.says}; ${b.says}`, ids: [...new Set([...(a.ids || []), ...(b.ids || [])])] };
  }

  if (st.kind === 'time') {
    const value = st.expected.includes(timeNow);
    return { known: true, value, says: `It is ${timeLabel} now`, ids: [] };
  }

  if (st.kind === 'selection') {
    const sel = (K?.sceneAPI?.selectedIds || []);
    const n = sel.length;
    const value = st.cmp === '==' ? n === st.count : n >= st.count;
    const says = n === 0 ? 'Nothing is selected' : n === 1 ? '1 object is selected' : `${n} objects are selected`;
    return { known: true, value, says, ids: sel };
  }

  if (st.kind === 'sun') {
    const ctl = K?.scanControls?.().find(c => c.id === 'sunStrength');
    const str = ctl ? Number(K.valueOf(ctl)) : 0;
    const on = str > 0 && timeNow !== 'night';
    const value = st.wantOn ? on : !on;
    const says = timeNow === 'night' ? 'It is night so the sun is off' : str > 0 ? `Sun is on (${str} %)` : 'Sun is off (0 %)';
    return { known: true, value, says, ids: [] };
  }

  if (st.kind === 'lamps') {
    const ctl = K?.scanControls?.().find(c => c.id === 'lampStrength');
    const str = ctl ? Number(K.valueOf(ctl)) : 0;
    const litTime = timeNow === 'dawn' || timeNow === 'night';
    const on = str > 0 && litTime;
    const value = st.wantOn ? on : !on;
    const says = str <= 0 ? 'Street lamps are off (0 %)'
      : !litTime ? `Street lamps are set to ${str} %, though it is ${timeLabel} so they only light at dawn and night`
      : `Street lamps are on (${str} %)`;
    return { known: true, value, says, ids: [] };
  }

  if (st.kind === 'feature') {
    let on = false, label = st.feat;
    if (st.feat === 'fps') { on = !!document.querySelector('#view3d .rta-fps'); label = 'FPS meter'; }
    else if (st.feat === 'heat') { on = !!window.rta3DHeat?.on; label = 'Frame cost view'; }
    else if (st.feat === 'meshlets') { on = !!window.rtaMeshletController?.getSettings?.()?.enabled; label = 'Meshlets'; }
    else if (st.feat === 'walk') { on = !!document.body?.hasAttribute?.('data-rta-play'); label = 'Walk simulation'; }
    return { known: true, value: st.wantOn ? on : !on, says: `${label} is ${on ? 'on' : 'off'}`, ids: [] };
  }

  if (st.kind === 'exists') {
    const ls = findLayers(st.target, ctx, { includeHidden: true });
    const value = ls.length > 0;
    return {
      known: true,
      value,
      says: value ? `${ls.map(l => l.name).join(', ')} ${ls.length === 1 ? 'is' : 'are'} in the scene` : `There is no “${st.target}” in the scene`,
      ids: ls.map(l => l.id),
    };
  }

  if (st.kind === 'objState') {
    const ls = findLayers(st.target, ctx, { includeHidden: true });
    if (st.state === 'deleted') {
      const value = ls.length === 0;
      return { known: true, value, says: value ? `“${st.target}” is not in the scene` : `${ls[0].name} is still in the scene`, ids: ls.map(l => l.id) };
    }
    if (!ls.length) return { known: false, value: false, says: `I could not find “${st.target}”`, ids: [] };
    const ids = ls.map(l => l.id);
    if (st.state === 'visible') {
      const value = ls.every(l => l.visible !== false);
      return { known: true, value, says: `${ls[0].name} is ${value ? 'visible' : 'hidden'}`, ids };
    }
    if (st.state === 'hidden') {
      const value = ls.every(l => l.visible === false);
      return { known: true, value, says: `${ls[0].name} is ${value ? 'hidden' : 'visible'}`, ids };
    }
    if (st.state === 'selected') {
      const selSet = new Set(K?.sceneAPI?.selectedIds || []);
      const value = ls.some(l => selSet.has(l.id));
      return { known: true, value, says: `${ls[0].name} is ${value ? 'selected' : 'not selected'}`, ids };
    }
  }

  if (st.kind === 'objColor') {
    const ls = findLayers(st.target, ctx, { includeHidden: true });
    if (!ls.length) return { known: false, value: false, says: `I could not find “${st.target}”`, ids: [] };
    const ids = ls.map(l => l.id);
    const raw = K?.colorOf?.(ls[0].id);
    const hex = toHex(raw);
    if (!hex) return { known: false, value: false, says: `${ls[0].name} has no colour I can read`, ids };
    const actualFam = colorFamily(hex);
    const wantFam = colorFamily(st.colorHex);
    const dist = st.colorHex ? rgbDist(hexRgb(hex), hexRgb(st.colorHex)) : Infinity;
    const value = (actualFam && wantFam && actualFam === wantFam) || dist <= 45;
    return { known: true, value, says: `${ls[0].name} is ${actualFam || hex} (${hex})`, ids, subjectLabel: ls[0].name };
  }

  if (st.kind === 'objSizeNum') {
    const ls = findLayers(st.target, ctx, { includeHidden: true });
    if (!ls.length) return { known: false, value: false, says: `I could not find “${st.target}”`, ids: [] };
    const sz = layerSize(ls[0], ctx);
    if (!sz) return { known: false, value: false, says: `I could not measure ${ls[0].name}`, ids: ls.map(l => l.id) };
    const m = sz[st.dim];
    const value = st.dir > 0 ? (st.eqOk ? m >= st.val : m > st.val) : (st.eqOk ? m <= st.val : m < st.val);
    return { known: true, value, says: `${ls[0].name} ${st.dim} is ${+m.toFixed(2)} m`, ids: ls.map(l => l.id), subjectLabel: ls[0].name };
  }

  if (st.kind === 'objSizeObj') {
    const la = findLayers(st.target, ctx, { includeHidden: true });
    const lb = findLayers(st.other, ctx, { includeHidden: true });
    if (!la.length || !lb.length) return { known: false, value: false, says: `I could not find both objects to compare`, ids: la.map(l => l.id) };
    const sa = layerSize(la[0], ctx), sb = layerSize(lb[0], ctx);
    if (!sa || !sb) return { known: false, value: false, says: `I could not measure both objects`, ids: la.map(l => l.id) };
    const cmpKey = st.dim === 'size' ? 'volume' : st.dim;
    const a = sa[cmpKey], b = sb[cmpKey];
    const value = st.dir > 0 ? (st.eqOk ? a >= b : a > b) : (st.eqOk ? a <= b : a < b);
    return {
      known: true,
      value,
      says: `${la[0].name} is ${+sa[st.dim].toFixed(2)} m and ${lb[0].name} is ${+sb[st.dim].toFixed(2)} m (${st.dim})`,
      ids: la.map(l => l.id),
      subjectLabel: la[0].name,
    };
  }

  if (st.kind === 'ctlBool') {
    const ctl = K?.scanControls?.().find(c => c.id === st.ctlId || c.label === st.ctlLabel);
    if (!ctl) return { known: false, value: false, says: `I could not find ${st.ctlLabel}`, ids: [] };
    const on = !!K.valueOf(ctl);
    return { known: true, value: st.wantOn ? on : !on, says: `${ctl.label} is ${K.displayValue(ctl)}`, ids: [] };
  }

  if (st.kind === 'ctlNum') {
    const ctl = K?.scanControls?.().find(c => c.id === st.ctlId || c.label === st.ctlLabel);
    if (!ctl) return { known: false, value: false, says: `I could not find ${st.ctlLabel}`, ids: [] };
    const v = Number(K.valueOf(ctl));
    const value = st.dir === 0 ? Math.abs(v - st.val) < 1e-4 : st.dir > 0 ? (st.eqOk ? v >= st.val : v > st.val) : (st.eqOk ? v <= st.val : v < st.val);
    return { known: true, value, says: `${ctl.label} is ${K.displayValue(ctl)} (${K.where(ctl)})`, ids: [] };
  }

  return { known: false, value: false, says: 'I cannot check that condition.', ids: [] };
}
