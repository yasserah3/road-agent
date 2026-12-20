// Semantic Disambiguation & Adaptive Meaning Bank (Brain · Assistant Memory).
// When the agent's confidence in understanding a request is not above 80% (<= 0.80),
// HypothesisReplyGenerator builds >3 ranked candidate interpretations across:
//   1. Learned Semantic Meaning Bank entries (matched by concept & intent meaning, not exact words),
//   2. Rule/parser candidates from all registered skills,
//   3. Semantic profile matching over every skill's name/summary/acts/parameters,
//   4. Known program controls & commands,
// and picks ONLY the top 3 highest-confidence options as clickable/selectable guesses.
// Selecting an option runs it immediately AND trains SemanticBank with the extracted meaning
// signature so future differently-worded paraphrases with the same meaning resolve automatically.

import { STOP, VERBS } from './lexicon.js';
import { lemma, contentWords, splitName } from './language.js';

export const CONFIDENCE_THRESHOLD = 0.80;

// ------------------------------------------------------------------ Semantic Concept Graph
// Maps everyday English words, metaphors, cinema/3D slang, lighting, editing, and studio terms
// onto canonical semantic concept tags so different wordings with the same meaning converge.
export const CONCEPT_CLUSTERS = {
  // Lighting & exposure
  brighten: ['bright', 'brighten', 'brighter', 'brightness', 'luminous', 'illuminate', 'illumination', 'lighten', 'lighter', 'glow', 'radiant', 'radiance', 'exposure', 'ev', 'overexpose', 'sunny', 'daylight', 'lit', 'shine', 'pop'],
  darken: ['dark', 'darken', 'darker', 'darkness', 'dim', 'dimmer', 'moody', 'moodiness', 'underexpose', 'gloomy', 'shadowy', 'shade', 'lowkey', 'nighttime'],
  warmth: ['warm', 'warmer', 'warmth', 'golden', 'amber', 'sunset', 'sunrise', 'dawn', 'dusk', 'twilight', 'orange', 'cozy', 'coziness', 'honey', 'candlelight', 'kelvin'],
  coolness: ['cool', 'cooler', 'coolness', 'cold', 'icy', 'blue', 'bluish', 'moonlight', 'moonlit', 'crisp', 'winter', 'cyan', 'arctic'],
  lighting_time: ['morning', 'noon', 'midday', 'afternoon', 'evening', 'night', 'midnight', 'dawn', 'dusk', 'sunset', 'sunrise', 'twilight', 'golden', 'overcast', 'sky', 'sun', 'timeofday', 'atmosphere', 'vibe', 'ambience', 'ambiance'],
  shadows: ['shadow', 'shadows', 'lumen', 'ssgi', 'gtao', 'ssr', 'occlusion', 'ao', 'contact', 'bounce', 'gi', 'indirect', 'reflection', 'reflections', 'raytrace', 'depth'],
  fog_weather: ['fog', 'haze', 'mist', 'misty', 'foggy', 'smog', 'clouds', 'cloudy', 'weather', 'visibility', 'atmospheric'],
  lamps: ['lamp', 'lamps', 'streetlight', 'streetlights', 'lantern', 'bulb', 'headlight', 'neon', 'fixture', 'emissive'],

  // Cinema, camera & video
  video_shoot: ['video', 'clip', 'movie', 'film', 'cinema', 'cinematic', 'reel', 'trailer', 'teaser', 'promo', 'commercial', 'showcase', 'montage', 'footage', 'shoot', 'record', 'capture', 'Sequence', 'sequence', 'documentary', 'flythrough', 'walkthrough', 'driveby', 'orbit', 'turntable', 'hero'],
  video_edit: ['edit', 'cut', 'trim', 'splice', 'split', 'pace', 'pacing', 'speed', 'slowmo', 'slow', 'fast', 'timelapse', 'fade', 'dissolve', 'transition', 'title', 'caption', 'subtitle', 'overlay', 'soundtrack', 'audio', 'mute', 'reverse', 'stabilize'],
  color_grade: ['grade', 'grading', 'lut', 'teal', 'noir', 'monochrome', 'sepia', 'vivid', 'punchy', 'filmic', 'saturation', 'saturate', 'contrast', 'vibrance', 'vibrant', 'tone', 'colorist', 'palette', 'tint', 'hue', 'vignette', 'grain', 'bloom', 'glare'],
  camera_optics: ['camera', 'lens', 'focal', 'fov', 'mm', 'bokeh', 'blur', 'dof', 'focus', 'rack', 'aperture', 'fstop', 'shallow', 'telephoto', 'wide', 'anamorphic', 'tilt', 'pan', 'dolly', 'crane', 'tracking', 'frame', 'framing', 'shot', 'angle', 'viewpoint'],
  camera_nav: ['zoom', 'closer', 'farther', 'orbit', 'rotate', 'look', 'view', 'top', 'front', 'side', 'ortho', 'orthographic', 'perspective', 'birdseye', 'aerial', 'walk', 'fly', 'follow'],

  // Rendering & output
  render_still: ['render', 'snapshot', 'screenshot', 'picture', 'photo', 'photograph', 'still', 'frame', 'pathtrace', 'pathtracer', 'photoreal', 'photorealistic', 'beauty', 'passes', 'hd', '4k', 'uhd', 'preview'],
  export_out: ['export', 'save', 'download', 'publish', 'share', 'package', 'bundle', 'zip', 'html', 'glb', 'gltf', 'obj', 'stl', 'pc', 'disk', 'computer', 'content', 'system'],

  // Scene objects & transforms
  object_select: ['select', 'pick', 'choose', 'grab', 'highlight', 'mark', 'target', 'deselect', 'unselect'],
  object_delete: ['delete', 'remove', 'erase', 'trash', 'destroy', 'kill', 'nuke', 'zap', 'ditch', 'drop', 'rid', 'wipe', 'clean', 'cleanup', 'clutter', 'purge', 'discard'],
  object_visibility: ['hide', 'conceal', 'vanish', 'invisible', 'mute_obj', 'show', 'unhide', 'reveal', 'appear', 'visible', 'solo', 'isolate'],
  object_duplicate: ['duplicate', 'copy', 'clone', 'replicate', 'instance', 'spawn', 'repeat', 'array', 'multiply', 'more_of'],
  object_move: ['move', 'shift', 'nudge', 'slide', 'translate', 'push', 'pull', 'relocate', 'place', 'put', 'position', 'lift', 'raise', 'lower', 'elevate', 'sink', 'drop_down', 'snap', 'align', 'stack', 'arrange'],
  object_rotate: ['rotate', 'turn', 'spin', 'twist', 'flip', 'mirror', 'orient', 'face', 'angle', 'tilt_obj'],
  object_scale: ['scale', 'resize', 'grow', 'bigger', 'larger', 'enlarge', 'expand', 'giant', 'tall', 'taller', 'shrink', 'smaller', 'tiny', 'mini', 'reduce_size', 'wide', 'wider', 'narrow', 'narrower', 'stretch', 'double', 'halve'],
  object_create: ['create', 'make', 'build', 'generate', 'add', 'insert', 'construct', 'place_new', 'produce', 'whip'],
  object_paint: ['paint', 'color', 'colour', 'tint', 'dye', 'recolor', 'shader', 'material', 'texture', 'glossy', 'matte', 'shiny', 'rough', 'metallic', 'metal', 'glass', 'wood', 'brick', 'concrete', 'stone', 'asphalt'],

  // Spatial, inspection, optimization, UI & history
  inspect_info: ['inspect', 'explain', 'describe', 'what', 'which', 'how', 'status', 'info', 'details', 'count', 'many', 'list', 'measure', 'distance', 'tall', 'big', 'overlap', 'floating', 'audit', 'diagnose', 'check'],
  performance: ['fast', 'faster', 'optimize', 'optimise', 'fps', 'lag', 'slow', 'heavy', 'freeze', 'speedup', 'lightweight', 'meshlet', 'lod', 'cache', 'bake', 'blosm'],
  history_undo: ['undo', 'revert', 'back', 'mistake', 'oops', 'cancel', 'redo', 'again', 'repeat'],
  memory_ops: ['remember', 'memorize', 'memorise', 'forget', 'recall', 'memory', 'fact', 'alias', 'meaning', 'learned', 'learn', 'teach', 'training', 'train', 'dataset'],
  template_nodes: ['node', 'nodes', 'template', 'graph', 'wire', 'connect', 'flow', 'workflow', 'pipeline', 'group', 'scenario'],
  interface_ui: ['tab', 'panel', 'slider', 'shortcut', 'shortcuts', 'hotkey', 'preset', 'settings', 'preference', 'reset', 'help', 'capabilities'],
  casual_social: ['hello', 'hi', 'hey', 'morning', 'night', 'bye', 'thanks', 'thank', 'joke', 'laugh', 'funny', 'fact', 'coin', 'dice', 'flip', 'dance', 'wink', 'wave', 'sleep', 'trick', 'feel', 'name', 'clever', 'smart'],

  // Magnitude & modifiers
  increase_mod: ['up', 'more', 'boost', 'crank', 'pump', 'increase', 'raise', 'higher', 'extra', 'much', 'max', 'amplify', 'intensify', 'stronger', 'heavy_mod'],
  decrease_mod: ['down', 'less', 'lower', 'tone', 'reduce', 'decrease', 'weaken', 'soften', 'subtle', 'gentle', 'mild', 'minimal', 'faint', 'lessen'],
};

const WORD_TO_CONCEPTS = new Map();
for (const [concept, words] of Object.entries(CONCEPT_CLUSTERS)) {
  for (const rawWord of words) {
    const w = rawWord.toLowerCase().replace(/_(?:obj|mod)$/, '');
    if (!WORD_TO_CONCEPTS.has(w)) WORD_TO_CONCEPTS.set(w, new Set());
    WORD_TO_CONCEPTS.get(w).add(concept);
  }
}

const TARGET_ROLE_WORDS = {
  object: new Set(['object', 'objects', 'mesh', 'meshes', 'building', 'buildings', 'tower', 'house', 'villa', 'garage', 'slab', 'wall', 'roof', 'floor', 'box', 'cube', 'sphere', 'cylinder', 'cone', 'car', 'cars', 'tree', 'trees', 'lamp', 'lamps', 'chair', 'table', 'bench', 'door', 'gate', 'road', 'street']),
  camera: new Set(['camera', 'lens', 'view', 'viewport', 'angle', 'shot', 'framing', 'perspective', 'ortho']),
  light: new Set(['light', 'lights', 'sun', 'sky', 'shadow', 'shadows', 'exposure', 'brightness', 'atmosphere', 'mood']),
  video: new Set(['video', 'clip', 'movie', 'film', 'trailer', 'teaser', 'reel', 'montage', 'footage', 'timeline', 'grade']),
  scene: new Set(['scene', 'world', 'project', 'everything', 'city', 'map', 'area', 'environment']),
  selection: new Set(['it', 'this', 'that', 'them', 'those', 'selected', 'selection', 'current']),
  ui: new Set(['tab', 'panel', 'slider', 'control', 'button', 'shortcut', 'hotkey', 'node', 'template']),
};

// Action/command cue pattern for detecting requests even when expressed with informal/novel phrasing
const REQUEST_CUE_RE = /\b(make|set|do|give|put|turn|add|create|build|change|fix|get|show|open|save|export|render|shoot|edit|color|colour|grade|light|brighten|darken|hide|delete|remove|clear|clean|whip|crank|pump|tweak|adjust|boost|cut|drop|kick|nuke|zap|trash|spruce|jazz|dial|ramp|apply|use|switch|toggle|move|shift|rotate|scale|resize|duplicate|clone|select|pick|find|check|measure|undo|redo|help|please|can you|could you|would you)\b/i;

const ACTION_EXCLUDE_SKILLS = new Set(['chat.say', 'chat.when', 'chat.undoSteps', 'help.unknown']);

// Friendly synonyms / paraphrases per VERB act
const ACT_TO_CONCEPT = {
  select: 'object_select', deselect: 'object_select',
  delete: 'object_delete', clear: 'object_delete', cleanup: 'object_delete',
  hide: 'object_visibility', show: 'object_visibility', isolate: 'object_visibility',
  duplicate: 'object_duplicate', instance: 'object_duplicate',
  move: 'object_move', place: 'object_move', raise: 'object_move', lower: 'object_move', align: 'object_move', arrange: 'object_move',
  rotate: 'object_rotate', turnaround: 'object_rotate', mirror: 'object_rotate', face: 'object_rotate',
  scale: 'object_scale', grow: 'object_scale', shrink: 'object_scale', double: 'object_scale', halve: 'object_scale',
  create: 'object_create', generate: 'object_create', add: 'object_create',
  paint: 'object_paint',
  brighten: 'brighten', darken: 'darken', warm: 'warmth', cool: 'coolness', light: 'lighting_time', relight: 'lighting_time',
  render: 'render_still', capture: 'render_still',
  record: 'video_shoot', dolly: 'camera_optics', crane: 'camera_optics', aim: 'camera_optics',
  trim: 'video_edit', split: 'video_edit', speed: 'video_edit', fade: 'video_edit', mute: 'video_edit', unmute: 'video_edit', reverse: 'video_edit',
  grade: 'color_grade', enhance: 'color_grade', blur: 'camera_optics',
  export: 'export_out', save: 'export_out',
  undo: 'history_undo', redo: 'history_undo', restore: 'history_undo',
  store: 'memory_ops', remember: 'memory_ops', learn: 'memory_ops', train: 'memory_ops',
  connect: 'template_nodes', disconnect: 'template_nodes', assemble: 'template_nodes',
  analyze: 'inspect_info', audit: 'inspect_info', measure: 'inspect_info', find: 'inspect_info', list: 'inspect_info', count: 'inspect_info', explain: 'inspect_info',
  optimize: 'performance',
  zoom: 'camera_nav', zoomin: 'camera_nav', zoomout: 'camera_nav', orbit: 'camera_nav', frame: 'camera_nav',
  increase: 'increase_mod', decrease: 'decrease_mod',
};

function cleanTokens(text, known = null) {
  const isKnown = typeof known === 'function' ? known : () => false;
  const words = [];
  const rawWords = [];
  for (const m of String(text || '').toLowerCase().matchAll(/[a-z][a-z0-9]*/g)) {
    const w = m[0];
    if (w.length < 2) continue;
    rawWords.push(w);
    if (STOP.has(w)) continue;
    words.push(lemma(w, isKnown));
  }
  return { rawWords, words };
}

function detectTargetRole(rawWords, frame) {
  const counts = {};
  for (const w of rawWords) {
    for (const [role, set] of Object.entries(TARGET_ROLE_WORDS)) {
      if (set.has(w)) counts[role] = (counts[role] || 0) + 1;
    }
  }
  if (frame?.target?.words?.length) {
    for (const w of frame.target.words) {
      for (const [role, set] of Object.entries(TARGET_ROLE_WORDS)) {
        if (set.has(String(w).toLowerCase())) counts[role] = (counts[role] || 0) + 2;
      }
    }
  }
  let best = null, bestN = 0;
  for (const [role, n] of Object.entries(counts)) {
    if (n > bestN) { best = role; bestN = n; }
  }
  return best;
}

/**
 * Extracts a canonical, word-order-independent Semantic Meaning Signature from text/frame.
 */
export function extractMeaning(text, frame = null, known = null) {
  const src = String(text || frame?.raw || frame?.text || '').trim();
  const { rawWords, words } = cleanTokens(src, known);
  const conceptWeights = Object.create(null);

  const addConcept = (c, w = 1) => {
    if (!c) return;
    conceptWeights[c] = (conceptWeights[c] || 0) + w;
  };

  for (const rw of rawWords) {
    const cs = WORD_TO_CONCEPTS.get(rw);
    if (cs) for (const c of cs) addConcept(c, 1.2);
  }
  for (const lw of words) {
    const cs = WORD_TO_CONCEPTS.get(lw);
    if (cs) for (const c of cs) addConcept(c, 1.0);
    // Morphological root match for close inflections/derivations (e.g. "cinematically" -> "cinema", "brightening" -> "brighten")
    if (!cs && lw.length >= 5) {
      for (const [key, cset] of WORD_TO_CONCEPTS) {
        const minL = Math.min(key.length, lw.length), maxL = Math.max(key.length, lw.length);
        if (key.length >= 5 && (minL / maxL) >= 0.70 && (lw.startsWith(key) || key.startsWith(lw))) {
          for (const c of cset) addConcept(c, 0.7);
        }
      }
    }
  }

  const act = (frame?.verb ? frame?.act : (frame?.act && frame.act !== 'find' ? frame.act : null)) || null;
  if (act && ACT_TO_CONCEPT[act]) addConcept(ACT_TO_CONCEPT[act], 1.4);
  if (frame?.time) addConcept('lighting_time', 1.4);
  if (frame?.colors?.length) addConcept('object_paint', 0.9);
  if (frame?.direction) addConcept('object_move', 0.8);
  if (frame?.kind === 'question') addConcept('inspect_info', 0.6);

  // Detect informal multi-word idioms that carry clear semantic meaning
  const low = src.toLowerCase();
  if (/\b(make|let|help)\s+(it|this|things?|colors?|the\s+\w+)\s+pop\b/.test(low)) {
    addConcept('color_grade', 1.8); addConcept('brighten', 1.0);
  }
  if (/\b(get\s+rid\s+of|wipe\s+out|clear\s+away|throw\s+out|clean\s+up)\b/.test(low)) {
    addConcept('object_delete', 1.8);
  }
  if (/\b(crank\s+up|dial\s+up|bump\s+up|pump\s+up|turn\s+up|boost\s+up)\b/.test(low)) {
    addConcept('increase_mod', 1.6);
  }
  if (/\b(tone\s+down|dial\s+down|dial\s+back|turn\s+down|calm\s+down|cut\s+back)\b/.test(low)) {
    addConcept('decrease_mod', 1.6);
  }
  if (/\b(whip\s+up|put\s+together|cook\s+up|spin\s+up)\b/.test(low)) {
    addConcept('object_create', 1.2); addConcept('video_shoot', 0.9);
  }
  if (/\b(shallow\s+depth|blur\s+(?:the\s+)?background|out\s+of\s+focus|cinematic\s+focus)\b/.test(low)) {
    addConcept('camera_optics', 2.0);
  }
  if (/\b(golden\s+hour|magic\s+hour|sunset\s+vibe|warm\s+evening|late\s+afternoon)\b/.test(low)) {
    addConcept('lighting_time', 1.8); addConcept('warmth', 1.8);
  }

  const concepts = Object.entries(conceptWeights)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k);
  const uniqueLemmas = [...new Set(words)];
  const targetRole = detectTargetRole(rawWords, frame);

  return {
    text: src,
    concepts,
    conceptWeights,
    lemmas: uniqueLemmas,
    act,
    targetRole,
    hasRequestCue: REQUEST_CUE_RE.test(low),
  };
}

function diceBigrams(a, b) {
  const s1 = String(a || '').toLowerCase(), s2 = String(b || '').toLowerCase();
  if (s1 === s2) return 1;
  if (s1.length < 2 || s2.length < 2) return 0;
  const g1 = new Map();
  for (let i = 0; i < s1.length - 1; i++) {
    const bg = s1.slice(i, i + 2);
    g1.set(bg, (g1.get(bg) || 0) + 1);
  }
  let hits = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    const bg = s2.slice(i, i + 2);
    const n = g1.get(bg) || 0;
    if (n > 0) { g1.set(bg, n - 1); hits++; }
  }
  return (2 * hits) / ((s1.length - 1) + (s2.length - 1));
}

function fuzzyWordMatch(w1, w2) {
  if (w1 === w2) return 1;
  if (WORD_TO_CONCEPTS.has(w1) && WORD_TO_CONCEPTS.has(w2)) {
    const s1 = WORD_TO_CONCEPTS.get(w1), s2 = WORD_TO_CONCEPTS.get(w2);
    for (const c of s1) if (s2.has(c)) return 0.78;
  }
  if (w1.length >= 4 && w2.length >= 4 && (w1.startsWith(w2) || w2.startsWith(w1))) return 0.8;
  const d = diceBigrams(w1, w2);
  return d >= 0.72 ? d * 0.75 : 0;
}

/**
 * Compares two Semantic Meaning Signatures (0..1). Focused on meaning/concepts rather than
 * word-by-word string identity.
 */
export function meaningSimilarity(sigA, sigB) {
  if (!sigA || !sigB) return 0;
  const ca = new Set(sigA.concepts || []), cb = new Set(sigB.concepts || []);
  let conceptSim = 0;
  if (ca.size && cb.size) {
    let weightedHit = 0, weightedTotal = 0;
    const allC = new Set([...ca, ...cb]);
    for (const c of allC) {
      const wa = sigA.conceptWeights?.[c] ?? (ca.has(c) ? 1 : 0);
      const wb = sigB.conceptWeights?.[c] ?? (cb.has(c) ? 1 : 0);
      weightedTotal += Math.max(wa, wb);
      if (wa > 0 && wb > 0) weightedHit += Math.min(wa, wb) * 0.6 + Math.max(wa, wb) * 0.4;
    }
    const rawJaccard = [...ca].filter(c => cb.has(c)).length / allC.size;
    const covA = [...ca].filter(c => cb.has(c)).length / ca.size;
    const covB = [...cb].filter(c => ca.has(c)).length / cb.size;
    const maxCov = Math.max(covA, covB), minCov = Math.min(covA, covB);
    conceptSim = Math.min(1, Math.max(
      weightedTotal ? weightedHit / weightedTotal : 0,
      rawJaccard * 0.38 + maxCov * 0.44 + minCov * 0.18
    ));
  }

  const la = sigA.lemmas || [], lb = sigB.lemmas || [];
  let lemmaSim = 0;
  if (la.length && lb.length) {
    let sumA = 0;
    for (const wa of la) {
      let best = 0;
      for (const wb of lb) best = Math.max(best, fuzzyWordMatch(wa, wb));
      sumA += best;
    }
    let sumB = 0;
    for (const wb of lb) {
      let best = 0;
      for (const wa of la) best = Math.max(best, fuzzyWordMatch(wb, wa));
      sumB += best;
    }
    lemmaSim = (sumA / la.length + sumB / lb.length) / 2;
  }

  const actBonus = (sigA.act && sigB.act && sigA.act === sigB.act) ? 1 : 0;
  const roleBonus = (sigA.targetRole && sigB.targetRole && sigA.targetRole === sigB.targetRole) ? 1 : 0;

  let sim = conceptSim * 0.56 + lemmaSim * 0.30 + actBonus * 0.08 + roleBonus * 0.06;
  // Strong boost when core semantic concepts align cleanly despite completely different phrasing
  if (ca.size && cb.size && conceptSim >= 0.72) {
    sim = Math.max(sim, 0.72 + conceptSim * 0.22 + roleBonus * 0.04);
  }
  return Math.max(0, Math.min(1, sim));
}

// ------------------------------------------------------------------ Persistent Semantic Meaning Bank
export class SemanticBank {
  constructor(initial = []) {
    this.entries = [];
    if (Array.isArray(initial)) this.load(initial);
  }

  load(arr = []) {
    this.entries = [];
    for (const raw of arr || []) {
      if (!raw || !raw.skillId) continue;
      const meaning = raw.meaning && typeof raw.meaning === 'object'
        ? raw.meaning
        : extractMeaning(raw.utterance || raw.sample || '');
      this.entries.push({
        id: raw.id || `sm_${this.entries.length + 1}_${Math.random().toString(36).slice(2, 6)}`,
        utterance: String(raw.utterance || ''),
        samples: Array.isArray(raw.samples) ? raw.samples.slice(-8) : [String(raw.utterance || '')].filter(Boolean),
        skillId: String(raw.skillId),
        skillName: String(raw.skillName || raw.skillId),
        label: String(raw.label || raw.skillName || raw.skillId),
        args: raw.args && typeof raw.args === 'object' ? JSON.parse(JSON.stringify(raw.args)) : {},
        meaning: {
          concepts: [...new Set(meaning.concepts || [])],
          conceptWeights: meaning.conceptWeights || {},
          lemmas: [...new Set(meaning.lemmas || [])],
          act: meaning.act || null,
          targetRole: meaning.targetRole || null,
        },
        hits: Number(raw.hits || 1),
        confidence: Number(raw.confidence || 0.86),
        ts: Number(raw.ts || Date.now()),
      });
    }
    return this;
  }

  toJSON() {
    return this.entries.slice(-160).map(e => ({
      id: e.id,
      utterance: e.utterance,
      samples: e.samples,
      skillId: e.skillId,
      skillName: e.skillName,
      label: e.label,
      args: e.args,
      meaning: e.meaning,
      hits: e.hits,
      confidence: e.confidence,
      ts: e.ts,
    }));
  }

  size() { return this.entries.length; }

  /**
   * Analyzes what the user said vs. the option they selected and saves/reinforces the
   * semantic meaning pattern in the bank.
   */
  learn({ utterance, frame = null, skillId, skillName = '', label = '', args = {}, known = null } = {}) {
    if (!skillId || ACTION_EXCLUDE_SKILLS.has(skillId)) return null;
    const text = String(utterance || frame?.raw || frame?.text || '').trim();
    if (!text) return null;
    const sig = extractMeaning(text, frame, known);
    const cleanArgs = {};
    for (const [k, v] of Object.entries(args || {})) {
      if (v === undefined || typeof v === 'function') continue;
      if (k === 'frame' || k === 'target') continue; // target resolves fresh at recall time
      try { cleanArgs[k] = JSON.parse(JSON.stringify(v)); } catch {}
    }

    // Merge with an existing entry for the same skill if their semantic meaning is very close
    let bestExisting = null, bestSim = 0;
    for (const entry of this.entries) {
      if (entry.skillId !== skillId) continue;
      const s = meaningSimilarity(sig, entry.meaning);
      if (s > bestSim) { bestSim = s; bestExisting = entry; }
    }

    if (bestExisting && bestSim >= 0.72) {
      bestExisting.hits += 1;
      bestExisting.confidence = Math.min(0.99, Math.max(bestExisting.confidence, 0.86) + 0.04);
      bestExisting.ts = Date.now();
      if (!bestExisting.samples.some(x => x.toLowerCase() === text.toLowerCase())) {
        bestExisting.samples.push(text);
        if (bestExisting.samples.length > 8) bestExisting.samples.shift();
      }
      // Enrich union of concepts/lemmas slightly so future paraphrases generalize even better
      bestExisting.meaning.concepts = [...new Set([...bestExisting.meaning.concepts, ...sig.concepts])].slice(0, 24);
      bestExisting.meaning.lemmas = [...new Set([...bestExisting.meaning.lemmas, ...sig.lemmas])].slice(0, 24);
      for (const [c, w] of Object.entries(sig.conceptWeights || {})) {
        bestExisting.meaning.conceptWeights[c] = Math.max(bestExisting.meaning.conceptWeights[c] || 0, w);
      }
      if (Object.keys(cleanArgs).length) bestExisting.args = { ...bestExisting.args, ...cleanArgs };
      return bestExisting;
    }

    const entry = {
      id: `sm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      utterance: text,
      samples: [text],
      skillId: String(skillId),
      skillName: String(skillName || skillId),
      label: String(label || skillName || skillId),
      args: cleanArgs,
      meaning: {
        concepts: sig.concepts,
        conceptWeights: sig.conceptWeights,
        lemmas: sig.lemmas,
        act: sig.act,
        targetRole: sig.targetRole,
      },
      hits: 1,
      confidence: 0.88,
      ts: Date.now(),
    };
    this.entries.push(entry);
    if (this.entries.length > 160) this.entries.shift();
    return entry;
  }

  forget(query = '') {
    const q = String(query || '').trim().toLowerCase();
    if (!q || q === 'all' || q === 'everything') {
      const n = this.entries.length;
      this.entries = [];
      return n;
    }
    const before = this.entries.length;
    this.entries = this.entries.filter(e =>
      !e.utterance.toLowerCase().includes(q)
      && !e.label.toLowerCase().includes(q)
      && !e.skillId.toLowerCase().includes(q)
      && !(e.samples || []).some(s => s.toLowerCase().includes(q))
    );
    return before - this.entries.length;
  }

  /**
   * Finds learned meanings matching the semantic meaning of `text` / `frame`,
   * and re-synthesizes arguments (fresh targets/values) for the current sentence.
   */
  recallByMeaning(text, frame = null, ctx = null) {
    if (!this.entries.length) return [];
    const sig = extractMeaning(text, frame, ctx?.K?.known);
    const matches = [];
    for (const entry of this.entries) {
      const sim = meaningSimilarity(sig, entry.meaning);
      if (sim < 0.42) continue;
      const hitBoost = Math.min(0.08, (entry.hits - 1) * 0.025);
      const confidence = Math.min(0.98, sim * 0.88 + 0.16 + hitBoost);
      const args = synthesizeLearnedArgs(entry, frame, ctx);
      matches.push({
        entry,
        similarity: sim,
        confidence,
        score: 0.9 + sim * 1.15 + hitBoost * 2,
        sure: sim >= 0.64,
        skillId: entry.skillId,
        label: entry.label,
        args,
        why: `Learned meaning match (${Math.round(sim * 100)}% similar to “${entry.utterance}” → ${entry.skillName}).`,
      });
    }
    matches.sort((a, b) => b.confidence - a.confidence || b.similarity - a.similarity);
    return matches;
  }
}

function synthesizeLearnedArgs(entry, frame, ctx) {
  const args = { ...(entry.args || {}) };
  if (frame?.target) {
    args.target = frame.target;
    if (ctx && typeof ctx.targets === 'function') {
      try {
        const res = ctx.targets(frame);
        if (res?.ids?.length) args.ids = res.ids;
      } catch {}
    }
  }
  if (frame?.colors?.length && ('color' in args || 'hex' in args || entry.skillId.includes('color') || entry.skillId.includes('paint'))) {
    args.color = frame.colors[0].hex || frame.colors[0].name;
  }
  if (frame?.values?.length) {
    const v = frame.values[0];
    if ('value' in args) args.value = v.num;
    if ('amount' in args) args.amount = v.num;
    if ('factor' in args && v.unit === '%') args.factor = 1 + (v.num / 100);
  }
  if (frame?.time?.preset && entry.skillId === 'light.time') {
    args.preset = frame.time.preset;
  }
  return args;
}

// ------------------------------------------------------------------ Confidence Calibrator
/**
 * Converts Brain candidates + semantic bank hits into a unified confidence score in [0, 1].
 * Any score <= CONFIDENCE_THRESHOLD (0.80 = 80%) indicates uncertainty requiring 3 guesses.
 */
export function computeConfidence({ rawCands = [], frame = null, text = '', bankMatches = [], ctx = null } = {}) {
  const cleanText = String(text || frame?.raw || frame?.text || '').trim();
  const top = rawCands[0] || null;
  const second = rawCands[1] || null;
  const bestBank = bankMatches[0] || null;

  if (!cleanText) return { confidence: 1, reason: 'empty', needsDisambiguation: false };

  // Pure learned memory hit with strong semantic similarity crosses > 80% immediately!
  if (bestBank && bestBank.similarity >= 0.64 && (!top || top.skill.id === bestBank.skillId || !top.sure)) {
    const conf = Math.min(0.98, Math.max(0.84, bestBank.confidence));
    return { confidence: conf, reason: 'learned semantic memory', needsDisambiguation: false, source: 'bank' };
  }

  if (!top || top.score < 0.30) {
    const bestSim = bestBank ? bestBank.confidence * 0.8 : 0.25;
    return {
      confidence: Math.min(0.74, Math.max(0.18, bestSim)),
      reason: 'no direct skill match above threshold',
      needsDisambiguation: true,
      source: 'none',
    };
  }

  // Handle open casual fallback from chat.conversation:
  // If user is making pure small talk ("the rain outside sounds very peaceful today") with zero
  // studio/task cues and no plausible skill hypothesis, let chat.conversation answer warmly.
  // If the sentence looks like a request/action or touches domain concepts, treat as <=80% uncertain!
  if (top.skill.id === 'chat.conversation' && top.args?.intent === 'casual_fallback') {
    const sig = extractMeaning(cleanText, frame, ctx?.K?.known);
    const hasActionIntent = sig.hasRequestCue
      || sig.targetRole !== null
      || sig.concepts.some(c => c !== 'casual_social' && c !== 'increase_mod' && c !== 'decrease_mod');
    if (!hasActionIntent && !bestBank) {
      return { confidence: 0.86, reason: 'pure casual conversation', needsDisambiguation: false, source: 'chat' };
    }
    return {
      confidence: bestBank ? Math.min(0.78, bestBank.confidence) : 0.44,
      reason: 'open phrasing with possible task intent',
      needsDisambiguation: true,
      source: 'fallback_ambiguous',
    };
  }

  // Competing distinct skills with tight margin and not strictly sure
  const margin = second && second.skill.id !== top.skill.id ? (top.score - second.score) : 1.0;
  if (second && second.skill.id !== top.skill.id && margin < 0.16 && top.score < 1.65 && !top.sure) {
    const conf = Math.max(0.45, Math.min(0.76, 0.52 + margin * 1.2));
    return { confidence: conf, reason: `close match (${top.skill.name} vs ${second.skill.name})`, needsDisambiguation: true, source: 'tie' };
  }

  // High-certainty deterministic skill match
  if (top.sure && top.score >= 1.15) {
    const conf = Math.min(0.99, 0.84 + Math.min(0.15, (top.score - 1.15) * 0.14));
    return { confidence: conf, reason: 'deterministic match', needsDisambiguation: false, source: 'rule' };
  }

  // Medium/unmarked sureness: compute smooth score -> confidence curve
  // Scores >= 1.35 without tight competition clear 80%; scores < 1.15 stay <= 80%
  const rawConf = 0.35 + (top.score * 0.36) + Math.min(0.12, Math.max(0, margin) * 0.25) - (top.ask ? 0.15 : 0);
  const conf = Math.max(0.20, Math.min(0.96, rawConf));
  return {
    confidence: conf,
    reason: conf <= CONFIDENCE_THRESHOLD ? `low confidence (${Math.round(conf * 100)}%)` : 'confident rule match',
    needsDisambiguation: conf <= CONFIDENCE_THRESHOLD,
    source: 'scored',
  };
}

// ------------------------------------------------------------------ Semantic Skill Profiler
const skillProfileCache = new WeakMap();

function getSkillProfile(skill) {
  if (skillProfileCache.has(skill)) return skillProfileCache.get(skill);
  const desc = [
    skill.name || '',
    skill.cat || '',
    (skill.acts || []).join(' '),
    skill.summary || '',
    (skill.params || []).map(p => `${p.label || p.name} ${(p.options || []).join(' ')}`).join(' '),
  ].join(' ');
  const sig = extractMeaning(desc, { act: skill.acts?.[0] || null });
  const prof = { skill, sig, catWords: splitName(skill.cat || '').split(' ') };
  skillProfileCache.set(skill, prof);
  return prof;
}

function buildHumanGuessLabel(skill, args, extraHint = '') {
  if (!skill) return extraHint || 'Run action';
  let detail = '';
  if (args?.preset) detail = `: ${args.preset}`;
  else if (args?.label) detail = `: ${args.label}`;
  else if (args?.name && typeof args.name === 'string') detail = `: ${args.name}`;
  else if (args?.color && typeof args.color === 'string') detail = `: ${args.color}`;
  else if (args?.mode && typeof args.mode === 'string') detail = `: ${args.mode}`;
  else if (args?.tab && typeof args.tab === 'string') detail = `: ${args.tab}`;
  return `${skill.name}${detail}`;
}

function defaultArgsForSkill(skill, frame) {
  const args = {};
  if (frame) args.frame = frame;
  if (frame?.target) args.target = frame.target;
  const wantsColor = (skill.params || []).some(p => /colou?r|tint|hex/i.test(p.name)) || /\b(paint|colou?r|tint)\b/i.test(`${skill.id || ''} ${skill.name || ''}`);
  if (frame?.colors?.length && wantsColor) args.color = frame.colors[0].hex || frame.colors[0].name;
  for (const p of skill.params || []) {
    if (p.def !== undefined && !(p.name in args)) args[p.name] = p.def;
  }
  if (frame?.values?.length) {
    const numP = (skill.params || []).find(p => p.type === 'number');
    if (numP) args[numP.name] = frame.values[0].num;
  }
  if (frame?.time?.preset && skill.id === 'light.time') args.preset = frame.time.preset;
  return args;
}

// ------------------------------------------------------------------ Reply & Top-3 Guess Generator
export const HypothesisReplyGenerator = {
  /**
   * Generates >3 ranked interpretations across rule matches, learned SemanticBank,
   * full semantic skill profiles, and known controls, then returns the top 3 highest-confidence
   * guesses with a Gemini-style clarifying reply.
   */
  generate({ text, frame = null, rawCands = [], bankMatches = [], ctx = null, confidence = 0.5 } = {}) {
    const sig = extractMeaning(text, frame, ctx?.K?.known);
    const pool = new Map(); // key -> hypothesis

    const pushHyp = (hyp) => {
      if (!hyp?.skill || ACTION_EXCLUDE_SKILLS.has(hyp.skill.id)) return;
      const key = `${hyp.skill.id}|${hyp.label}`;
      const prev = pool.get(key);
      if (!prev || hyp.confidence > prev.confidence) {
        pool.set(key, hyp);
      }
    };

    // 1. Learned Semantic Bank hypotheses
    for (const bm of bankMatches.slice(0, 4)) {
      const sk = ctx?.skills?.get(bm.skillId);
      if (!sk) continue;
      pushHyp({
        skill: sk,
        skillId: sk.id,
        args: bm.args || defaultArgsForSkill(sk, frame),
        label: bm.label || buildHumanGuessLabel(sk, bm.args),
        why: bm.why,
        confidence: Math.min(0.80, Math.max(0.40, bm.confidence)),
        source: 'semantic_memory',
      });
    }

    // 2. Existing rule-matched candidates
    for (const c of rawCands.slice(0, 6)) {
      if (!c?.skill || ACTION_EXCLUDE_SKILLS.has(c.skill.id)) continue;
      if (c.skill.id === 'chat.conversation' && c.args?.intent === 'casual_fallback') continue;
      const normConf = Math.max(0.32, Math.min(0.79, 0.28 + c.score * 0.32));
      pushHyp({
        skill: c.skill,
        skillId: c.skill.id,
        args: c.args || {},
        label: buildHumanGuessLabel(c.skill, c.args),
        why: c.why || c.skill.summary || '',
        confidence: normConf,
        source: 'rule_candidate',
      });
    }

    // 3. Semantic concept/meaning scan over ALL registered skills
    const allSkills = ctx?.skills?.list ? ctx.skills.list() : [];
    for (const sk of allSkills) {
      if (!sk || ACTION_EXCLUDE_SKILLS.has(sk.id)) continue;
      if (sk.id === 'chat.conversation') continue;
      const prof = getSkillProfile(sk);
      const sim = meaningSimilarity(sig, prof.sig);
      if (sim < 0.14) continue;
      let args = null, ruleScore = 0;
      if (typeof sk.match === 'function' && frame) {
        try {
          const m = sk.match(frame, ctx);
          if (m && typeof m === 'object') { args = m.args; ruleScore = m.score || 0; }
        } catch {}
      }
      if (!args) args = defaultArgsForSkill(sk, frame);
      const hypConf = Math.min(0.79, Math.max(0.24, 0.20 + sim * 0.56 + ruleScore * 0.08));
      pushHyp({
        skill: sk,
        skillId: sk.id,
        args,
        label: buildHumanGuessLabel(sk, args),
        why: `Meaning similarity (${Math.round(sim * 100)}%) to ${sk.name}`,
        confidence: hypConf,
        source: 'semantic_profile',
      });
    }

    // 4. Known UI controls from Knowledge
    if (ctx?.K?.controlsFor && sig.lemmas.length) {
      try {
        const ctls = ctx.K.controlsFor(sig.lemmas, { concepts: sig.concepts, limit: 3 }) || [];
        const ctlSet = ctx.skills?.get('control.set');
        const ctlInfo = ctx.skills?.get('control.info');
        for (const hit of ctls) {
          const sk = (frame?.kind === 'question' && ctlInfo) ? ctlInfo : (ctlSet || ctlInfo);
          if (!sk) continue;
          const args = { controlId: hit.ctl.id, label: hit.ctl.label };
          if (frame?.values?.[0]) args.value = frame.values[0].num;
          pushHyp({
            skill: sk,
            skillId: sk.id,
            args,
            label: `${sk.id === 'control.info' ? 'Check' : 'Adjust'} “${hit.ctl.label}”`,
            why: `Matched UI control ${hit.ctl.label}`,
            confidence: Math.min(0.77, 0.34 + (hit.score || 0.5) * 0.30),
            source: 'control_match',
          });
        }
      } catch {}
    }

    // Sort all evaluated hypotheses (>3 possible) descending by confidence, deduplicating per skillId
    const bySkill = new Map();
    for (const h of [...pool.values()].sort((a, b) => b.confidence - a.confidence)) {
      if (!bySkill.has(h.skillId)) bySkill.set(h.skillId, h);
    }
    const allRanked = [...bySkill.values()].sort((a, b) => b.confidence - a.confidence);

    // Ensure smart helpful options if fewer than 3 concrete matches were scored (e.g. completely novel wording)
    const fallbackIds = ['info.scene', 'help.capabilities', 'chat.conversation'];
    for (const fid of fallbackIds) {
      if (allRanked.length >= 3) break;
      if (allRanked.some(h => h.skillId === fid)) continue;
      const sk = ctx?.skills?.get(fid);
      if (!sk) continue;
      const args = fid === 'chat.conversation' ? { intent: 'casual_fallback', arg: text } : {};
      const lbl = fid === 'info.scene'
        ? 'Inspect what is in the scene'
        : fid === 'help.capabilities'
          ? 'Show what Road Agent can do'
          : 'Just chat / reply conversationally';
      allRanked.push({
        skill: sk,
        skillId: sk.id,
        args,
        label: lbl,
        why: 'Helpful fallback option',
        confidence: Math.max(0.18, 0.28 - allRanked.length * 0.04),
        source: 'fallback',
      });
    }

    const top3 = allRanked.slice(0, 3);
    const pct = Math.round(Math.max(10, Math.min(80, confidence * 100)));
    const options = top3.map((h, idx) => ({
      label: `${h.label} (${Math.round(h.confidence * 100)}%)`,
      cleanLabel: h.label,
      choose: idx,
      confidence: Number(h.confidence.toFixed(2)),
    }));
    const choices = top3.map(h => ({
      skill: h.skillId,
      skillName: h.skill.name,
      label: h.label,
      args: h.args || {},
      confidence: Number(h.confidence.toFixed(2)),
    }));

    return {
      question: this.formatClarificationReply(text, pct, top3.length),
      options,
      choices,
      allEvaluated: allRanked.slice(0, 8).map(h => ({
        skillId: h.skillId,
        label: h.label,
        confidence: Number(h.confidence.toFixed(2)),
        source: h.source,
      })),
      meaning: sig,
      confidencePct: pct,
    };
  },

  formatClarificationReply(text, pct, count) {
    const snippet = String(text || '').trim().slice(0, 64);
    const openers = [
      `I’m about ${pct}% sure what you meant by “${snippet}”.`,
      `My confidence is ${pct}% for “${snippet}”.`,
      `I want to make sure I get “${snippet}” right (${pct}% confident).`,
    ];
    const h = [...snippet].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const opener = openers[h % openers.length];
    return `${opener} Pick the closest of these ${count} guesses and I’ll run it and learn its meaning for next time:`;
  },
};
